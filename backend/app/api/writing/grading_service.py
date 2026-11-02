import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.client import AIServiceException
from app.ai.config import DEFAULT_TEMPERATURE_EVAL, DEFAULT_TEMPERATURE_GEN
from app.ai.gemini_types import InlineData
from app.ai.key_pool import gemini_key_pool
from app.ai.prompts.writing_guide import format_target_level
from app.ai.schemas import WritingGradeAIResponse
from app.ai.services import AISettingsService, AIWritingGraderService, fetch_writing_image
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_FAILED,
    WRITING_ATTEMPT_GRADED,
    WRITING_ATTEMPT_GRADING,
    WRITING_ATTEMPT_SUBMITTED,
    WRITING_EXAM_IELTS,
    WRITING_IELTS_BAND_MAX,
    WRITING_IELTS_CRITERIA_BY_TASK,
    WRITING_IELTS_CRITERION_LABELS,
    WRITING_MODE_MOCK,
    WRITING_TOEIC_CRITERIA_BY_TASK,
    WRITING_TOEIC_CRITERION_LABELS,
    WRITING_TOEIC_MAX_SCORE_BY_TASK,
)
from app.core.queue import enqueue_writing_evaluation
from app.core.redis import get_redis, redis_client
from app.models.writing import WritingAnswer, WritingAttempt
from .attempt_services import ensure_prompt_guide
from .scoring import (
    ielts_task_band,
    ielts_writing_band,
    select_feedback_level,
    to_decimal,
    toeic_scaled_score,
)
from .services import get_writing_target_levels

logger = logging.getLogger("engbattle.writing.grading")

STUCK_GRADING_EXHAUSTED_ERROR = "Grading stalled repeatedly and reached the maximum number of attempts."
EMPTY_ANSWER_SUMMARY = "Câu này bỏ trống nên được 0 điểm."


def get_writing_evaluation_lock_key(attempt_id: uuid.UUID) -> str:
    """
    Build the Redis key of the distributed grading lock of a writing attempt.

    Parameters:
        attempt_id: Attempt identifier.

    Returns:
        The Redis lock key string.
    """
    return f"lock:writing_eval:{attempt_id}"


def _validate_grade(task_type: str, result: WritingGradeAIResponse) -> tuple[float, float, list[dict[str, Any]]]:
    """
    Validate AI grading output against the task rubric and compute the answer score.

    Parameters:
        task_type: Task type key.
        result: AI grading output.

    Returns:
        A tuple of (score, max_score, criteria items with labels in rubric order).

    Raises:
        AIServiceException: When criterion keys or scores fall outside the rubric.
    """
    if task_type in WRITING_IELTS_CRITERIA_BY_TASK:
        keys = WRITING_IELTS_CRITERIA_BY_TASK[task_type]
        labels = WRITING_IELTS_CRITERION_LABELS
    else:
        keys = WRITING_TOEIC_CRITERIA_BY_TASK[task_type]
        labels = WRITING_TOEIC_CRITERION_LABELS
    by_key = {item.key: item for item in result.criteria}
    if set(by_key) != set(keys):
        raise AIServiceException(f"AI criteria keys {sorted(by_key)} do not match rubric {list(keys)}.")

    criteria = [
        {
            "key": key,
            "label": labels[key],
            "score": by_key[key].score,
            "strengths": by_key[key].strengths,
            "weaknesses": by_key[key].weaknesses,
        }
        for key in keys
    ]
    if task_type in WRITING_IELTS_CRITERIA_BY_TASK:
        scores = [by_key[key].score for key in keys]
        if any(s is None or not 0 <= s <= WRITING_IELTS_BAND_MAX for s in scores):
            raise AIServiceException(f"AI IELTS criterion bands out of range: {scores}.")
        return ielts_task_band([float(s) for s in scores if s is not None]), float(WRITING_IELTS_BAND_MAX), criteria

    max_score = WRITING_TOEIC_MAX_SCORE_BY_TASK[task_type]
    if result.score is None or not 0 <= result.score <= max_score:
        raise AIServiceException(f"AI TOEIC rating {result.score} outside 0-{max_score}.")
    for item in criteria:
        item["score"] = None
    return float(result.score), float(max_score), criteria


class WritingGradingService:
    """Background grading of submitted writing attempts."""

    @staticmethod
    async def _load_attempt(db: AsyncSession, attempt_id: uuid.UUID) -> Optional[WritingAttempt]:
        """
        Load an attempt with its answers, bypassing the identity map.

        Parameters:
            db: Database session.
            attempt_id: Attempt identifier.

        Returns:
            The attempt, or None.
        """
        stmt = (
            select(WritingAttempt)
            .options(selectinload(WritingAttempt.answers))
            .where(WritingAttempt.id == attempt_id)
            .execution_options(populate_existing=True)
        )
        return (await db.execute(stmt)).scalars().first()

    @staticmethod
    async def _fetch_images(answers: list[WritingAnswer]) -> dict[int, Optional[InlineData]]:
        """
        Download the prompt images of answers that have one.

        Parameters:
            answers: Answers to grade.

        Returns:
            Inline image per answer order index, None for answers without an image.

        Raises:
            WritingImageFetchError: When an image cannot be downloaded.
        """
        images: dict[int, Optional[InlineData]] = {}
        for answer in answers:
            image_url = answer.prompt_snapshot.get("image_url")
            images[answer.order_index] = await fetch_writing_image(image_url) if image_url else None
        return images

    @staticmethod
    async def _grade_answers(
        db: AsyncSession,
        attempt: WritingAttempt,
        model: Optional[str],
        temperature: float,
    ) -> None:
        """
        Grade every ungraded answer, storing each successful result before raising the first failure.

        Parameters:
            db: Database session.
            attempt: Attempt with answers loaded.
            model: Gemini model override.
            temperature: Sampling temperature.

        Raises:
            Exception: The first grading failure, after successful results are committed.
        """
        pending = [a for a in attempt.answers if a.score is None]
        for answer in [a for a in pending if a.word_count == 0]:
            answer.score = to_decimal(0.0)
            answer.max_score = to_decimal(
                float(WRITING_IELTS_BAND_MAX)
                if attempt.exam_type == WRITING_EXAM_IELTS
                else float(WRITING_TOEIC_MAX_SCORE_BY_TASK[answer.task_type])
            )
            answer.ai_result = {"criteria": [], "summary": EMPTY_ANSWER_SUMMARY, "corrections": [], "rewrite": None}
        to_grade = [a for a in pending if a.word_count > 0]
        if not to_grade:
            await db.commit()
            return

        images = await WritingGradingService._fetch_images(to_grade)
        rewrite_label = (
            format_target_level(attempt.exam_type, attempt.target_level)
            if attempt.mode != WRITING_MODE_MOCK and attempt.target_level
            else None
        )
        semaphore = asyncio.Semaphore(settings.writing_grading_concurrency)

        async def grade(answer: WritingAnswer) -> WritingGradeAIResponse:
            async with semaphore:
                snapshot = answer.prompt_snapshot
                return await AIWritingGraderService.grade_answer(
                    task_type=answer.task_type,
                    prompt_text=snapshot["prompt_text"],
                    required_words=snapshot.get("required_words"),
                    image=images[answer.order_index],
                    answer_text=answer.content,
                    word_count=answer.word_count,
                    min_words=settings.writing_task_min_words.get(answer.task_type),
                    rewrite_level_label=rewrite_label,
                    model=model,
                    temperature=temperature,
                )

        outcomes = await asyncio.gather(*(grade(a) for a in to_grade), return_exceptions=True)
        first_error: Optional[BaseException] = None
        for answer, outcome in zip(to_grade, outcomes):
            try:
                if isinstance(outcome, BaseException):
                    raise outcome
                score, max_score, criteria = _validate_grade(answer.task_type, outcome)
            except Exception as exc:
                first_error = first_error or exc
                continue
            answer.score = to_decimal(score)
            answer.max_score = to_decimal(max_score)
            answer.ai_result = {
                "criteria": criteria,
                "summary": outcome.summary,
                "corrections": [c.model_dump() for c in outcome.corrections],
                "rewrite": outcome.rewrite if rewrite_label else None,
            }
        await db.commit()
        if first_error is not None:
            raise first_error

    @staticmethod
    def _compute_overall(attempt: WritingAttempt) -> float:
        """
        Compute the overall score of a fully graded attempt.

        Parameters:
            attempt: Attempt with every answer scored.

        Returns:
            Practice: the answer score. Mock IELTS: Writing band. Mock TOEIC: estimated scaled score.
        """
        if attempt.mode != WRITING_MODE_MOCK:
            return float(attempt.answers[0].score or 0)
        if attempt.exam_type == WRITING_EXAM_IELTS:
            return ielts_writing_band({a.task_type: float(a.score or 0) for a in attempt.answers})
        ratings: dict[str, list[float]] = {}
        for answer in attempt.answers:
            ratings.setdefault(answer.task_type, []).append(float(answer.score or 0))
        return float(toeic_scaled_score(ratings))

    @staticmethod
    async def _complete_feedback(
        db: AsyncSession,
        attempt: WritingAttempt,
        feedback_level: str,
        model: Optional[str],
        eval_temperature: float,
        gen_temperature: float,
    ) -> None:
        """
        Add missing rewrites (mock tests) and sample answers at the feedback level to every non-empty answer.

        Parameters:
            db: Database session.
            attempt: Graded attempt with answers loaded.
            feedback_level: Target level of the rewrite and sample answer.
            model: Gemini model override.
            eval_temperature: Sampling temperature of rewrites.
            gen_temperature: Sampling temperature of sample answer generation.

        Raises:
            WritingImageFetchError, AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException:
                When a rewrite or sample answer cannot be produced.
        """
        level_label = format_target_level(attempt.exam_type, feedback_level)
        for answer in attempt.answers:
            if answer.word_count == 0 or answer.ai_result is None:
                continue
            result = dict(answer.ai_result)
            if not result.get("rewrite"):
                snapshot = answer.prompt_snapshot
                image_url = snapshot.get("image_url")
                result["rewrite"] = await AIWritingGraderService.rewrite_answer(
                    task_type=answer.task_type,
                    prompt_text=snapshot["prompt_text"],
                    required_words=snapshot.get("required_words"),
                    image=await fetch_writing_image(image_url) if image_url else None,
                    answer_text=answer.content,
                    rewrite_level_label=level_label,
                    model=model,
                    temperature=eval_temperature,
                )
            if not result.get("sample_answer") and answer.prompt_id is not None:
                guide = await ensure_prompt_guide(
                    db=db,
                    prompt_id=answer.prompt_id,
                    exam_type=attempt.exam_type,
                    task_type=answer.task_type,
                    snapshot=answer.prompt_snapshot,
                    target_level=feedback_level,
                    model=model,
                    temperature=gen_temperature,
                )
                result["sample_answer"] = guide.sample_answer
            result["rewrite_level"] = feedback_level
            answer.ai_result = result
            await db.commit()

    @staticmethod
    async def run_grading(db: AsyncSession, attempt_id: uuid.UUID) -> None:
        """
        Grade a submitted writing attempt under a distributed lock, retrying with a delay until the configured
        maximum number of attempts, then marking it failed.

        Parameters:
            db: Database session.
            attempt_id: Attempt identifier.
        """
        lock_key = get_writing_evaluation_lock_key(attempt_id)
        redis = await get_redis()
        if not await redis.set(lock_key, "1", nx=True, ex=settings.writing_evaluation_lock_ttl_seconds):
            logger.info("Writing attempt %s is already being graded.", attempt_id)
            return
        try:
            attempt = await WritingGradingService._load_attempt(db, attempt_id)
            if attempt is None or attempt.status not in (WRITING_ATTEMPT_SUBMITTED, WRITING_ATTEMPT_GRADING):
                return
            attempt.status = WRITING_ATTEMPT_GRADING
            attempt.evaluation_attempts += 1
            await db.commit()

            try:
                await gemini_key_pool.ensure_synced(db)
                raw_settings = await AISettingsService.get_raw_settings(db)
                model = raw_settings.get("model_name") or None
                eval_temperature = float(raw_settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL))
                gen_temperature = float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN))

                await WritingGradingService._grade_answers(db, attempt, model, eval_temperature)
                overall = WritingGradingService._compute_overall(attempt)
                feedback_level = (
                    attempt.target_level
                    if attempt.mode != WRITING_MODE_MOCK and attempt.target_level
                    else select_feedback_level(
                        get_writing_target_levels(attempt.exam_type), attempt.exam_type, overall
                    )
                )
                await WritingGradingService._complete_feedback(
                    db, attempt, feedback_level, model, eval_temperature, gen_temperature
                )
                attempt.overall_score = to_decimal(overall)
                attempt.feedback_level = feedback_level
                attempt.status = WRITING_ATTEMPT_GRADED
                attempt.graded_at = datetime.now(timezone.utc)
                attempt.evaluation_error = None
                await db.commit()
            except Exception as exc:
                logger.exception("Writing grading failed for attempt %s.", attempt_id)
                await db.rollback()
                await WritingGradingService._handle_failure(db, attempt_id, exc)
        finally:
            await redis.delete(lock_key)

    @staticmethod
    async def _handle_failure(db: AsyncSession, attempt_id: uuid.UUID, exc: Exception) -> None:
        """
        Record the technical cause of a grading failure, re-enqueue with a delay while attempts remain, otherwise mark
        the attempt failed.

        Parameters:
            db: Database session.
            attempt_id: Attempt identifier.
            exc: Failure cause.
        """
        attempt = await WritingGradingService._load_attempt(db, attempt_id)
        if attempt is None:
            return
        attempt.evaluation_error = f"{type(exc).__name__}: {exc}"[:1000]
        if attempt.evaluation_attempts < settings.evaluation_max_attempts:
            attempt.status = WRITING_ATTEMPT_SUBMITTED
            await db.commit()
            await enqueue_writing_evaluation(attempt_id, settings.writing_evaluation_retry_delay_seconds)
            return
        attempt.status = WRITING_ATTEMPT_FAILED
        await db.commit()

    @staticmethod
    async def recover_stuck_gradings(db: AsyncSession) -> None:
        """
        Re-enqueue submitted or grading attempts idle longer than the grading lock TTL whose lock is free, or mark
        them failed when the maximum number of attempts is reached.

        Parameters:
            db: Database session.
        """
        now = datetime.now(timezone.utc)
        threshold = now - timedelta(seconds=settings.writing_evaluation_lock_ttl_seconds)
        stmt = select(WritingAttempt).where(
            WritingAttempt.status.in_((WRITING_ATTEMPT_SUBMITTED, WRITING_ATTEMPT_GRADING)),
            WritingAttempt.updated_at < threshold,
        )
        attempts = (await db.execute(stmt)).scalars().all()
        to_enqueue: list[uuid.UUID] = []
        for attempt in attempts:
            if await redis_client.exists(get_writing_evaluation_lock_key(attempt.id)):
                continue
            if attempt.evaluation_attempts < settings.evaluation_max_attempts:
                attempt.status = WRITING_ATTEMPT_SUBMITTED
                attempt.updated_at = now
                to_enqueue.append(attempt.id)
            else:
                attempt.status = WRITING_ATTEMPT_FAILED
                attempt.evaluation_error = STUCK_GRADING_EXHAUSTED_ERROR
        await db.commit()
        for attempt_id in to_enqueue:
            await enqueue_writing_evaluation(attempt_id)
        if to_enqueue:
            logger.warning("Re-enqueued grading of %d stuck writing attempts.", len(to_enqueue))
