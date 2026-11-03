import logging
import uuid
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.call_log import ai_usage_scope
from app.ai.config import DEFAULT_TEMPERATURE_EVAL, DEFAULT_TEMPERATURE_GEN
from app.ai.key_pool import gemini_key_pool
from app.ai.prompts.writing_guide import format_target_level
from app.ai.schemas import WritingGradeCorrectionAIItem
from app.ai.services import AISettingsService, AIWritingGraderService, WritingImageFetchError, fetch_writing_image
from app.core.config import settings
from app.core.constants import WRITING_ATTEMPT_GRADED
from app.core.redis import get_redis
from app.models.user import User
from app.models.writing import WritingAnswer, WritingAttempt
from app.schemas.ai_task import AITaskResponse
from app.schemas.writing_attempt import WritingRewriteResponse, WritingSampleAnswerResponse
from app.services.ai_tasks import (
    AI_TASK_KIND_WRITING_REWRITE,
    AI_TASK_KIND_WRITING_SAMPLE_ANSWER,
    build_succeeded_ai_task,
    submit_ai_task,
)
from .attempt_services import WritingAttemptService, ensure_prompt_guide

logger = logging.getLogger(__name__)

REVEAL_KIND_REWRITE = "rewrite"
REVEAL_KIND_SAMPLE_ANSWER = "sample_answer"

REWRITE_PRO_ONLY_MESSAGE = "Bài viết lại theo ý của bạn chỉ dành cho tài khoản PRO."
NOT_GRADED_MESSAGE = "Bài làm chưa được chấm xong."
EMPTY_ANSWER_MESSAGE = "Câu này chưa có bài làm được chấm."
REVEAL_IN_PROGRESS_MESSAGE = "Đang tạo nội dung, vui lòng chờ trong giây lát."
PROMPT_REMOVED_MESSAGE = "Đề bài gốc không còn tồn tại nên không thể xem bài mẫu."
IMAGE_FAILED_MESSAGE = "Không tải được ảnh của đề. Vui lòng thử lại sau."
REWRITE_FAILED_MESSAGE = "AI chưa viết lại được bài. Vui lòng thử lại sau."
SAMPLE_ANSWER_FAILED_MESSAGE = "AI chưa soạn được bài mẫu. Vui lòng thử lại sau."


def get_reveal_lock_key(attempt_id: uuid.UUID, order_index: int, kind: str) -> str:
    """
    Build the Redis lock key guarding one reveal generation.

    Parameters:
        attempt_id: Attempt identifier.
        order_index: 1-based answer index.
        kind: REVEAL_KIND_REWRITE or REVEAL_KIND_SAMPLE_ANSWER.

    Returns:
        The Redis lock key string.
    """
    return f"lock:writing_reveal:{attempt_id}:{order_index}:{kind}"


class WritingRevealService:
    """On-demand rewrite and sample answer of graded writing answers."""

    @staticmethod
    async def _load_graded_answer(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str, order_index: int
    ) -> tuple[WritingAttempt, WritingAnswer, str]:
        """
        Load a graded non-empty answer of the learner with the attempt feedback level.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.

        Returns:
            Tuple of (attempt, answer, feedback level).

        Raises:
            HTTPException: 404 when the attempt or answer is not found; 409 when the attempt is not graded or the
                answer has no graded content.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, mode)
        if attempt.status != WRITING_ATTEMPT_GRADED or attempt.feedback_level is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NOT_GRADED_MESSAGE)
        answer = WritingAttemptService.find_answer(attempt, order_index)
        if answer.word_count == 0 or answer.ai_result is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=EMPTY_ANSWER_MESSAGE)
        return attempt, answer, attempt.feedback_level

    @staticmethod
    async def _acquire_lock(attempt_id: uuid.UUID, order_index: int, kind: str) -> str:
        """
        Acquire the reveal generation lock of one answer.

        Parameters:
            attempt_id: Attempt identifier.
            order_index: 1-based answer index.
            kind: REVEAL_KIND_REWRITE or REVEAL_KIND_SAMPLE_ANSWER.

        Returns:
            The acquired lock key.

        Raises:
            HTTPException: 409 when the same content is already being generated.
        """
        lock_key = get_reveal_lock_key(attempt_id, order_index, kind)
        redis = await get_redis()
        if not await redis.set(lock_key, "1", nx=True, ex=settings.writing_reveal_lock_ttl_seconds):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=REVEAL_IN_PROGRESS_MESSAGE)
        return lock_key

    @staticmethod
    async def _submit_locked_task(
        user: User, attempt_id: uuid.UUID, mode: str, order_index: int, reveal_kind: str, task_kind: str
    ) -> AITaskResponse:
        """
        Acquire the reveal lock of an answer and submit the AI task generating it; the lock is released by the task
        or, when the submission fails, immediately.

        Parameters:
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.
            reveal_kind: REVEAL_KIND_REWRITE or REVEAL_KIND_SAMPLE_ANSWER.
            task_kind: AI task kind.

        Returns:
            The queued task state.

        Raises:
            HTTPException: 409 when the same content is already being generated.
        """
        lock_key = await WritingRevealService._acquire_lock(attempt_id, order_index, reveal_kind)
        try:
            return await submit_ai_task(
                kind=task_kind,
                owner=user,
                params={
                    "attempt_id": str(attempt_id),
                    "mode": mode,
                    "order_index": order_index,
                    "lock_key": lock_key,
                },
            )
        except BaseException:
            redis = await get_redis()
            await redis.delete(lock_key)
            raise

    @staticmethod
    async def submit_rewrite(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str, order_index: int
    ) -> AITaskResponse:
        """
        Return the stored rewrite of a graded answer as a succeeded task, or submit the AI task generating it;
        available to Pro learners only.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.

        Returns:
            The task state; its result is a WritingRewriteResponse.

        Raises:
            HTTPException: 403 for non-Pro learners; 404 when the attempt or answer is not found; 409 when the
                attempt is not graded, the answer is empty or a generation is running.
        """
        if not user.is_pro:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=REWRITE_PRO_ONLY_MESSAGE)
        _, answer, level = await WritingRevealService._load_graded_answer(db, user, attempt_id, mode, order_index)
        stored: Optional[str] = answer.ai_result.get(REVEAL_KIND_REWRITE)
        if stored:
            return build_succeeded_ai_task(
                AI_TASK_KIND_WRITING_REWRITE, WritingRewriteResponse(rewrite=stored, level=level).model_dump(mode="json")
            )
        return await WritingRevealService._submit_locked_task(
            user, attempt_id, mode, order_index, REVEAL_KIND_REWRITE, AI_TASK_KIND_WRITING_REWRITE
        )

    @staticmethod
    async def run_rewrite(db: AsyncSession, user: User, params: dict[str, Any]) -> dict[str, Any]:
        """
        Generate and store the rewrite of a graded answer at the feedback level; runs in the worker as the rewrite
        task and releases the reveal lock when done.

        Parameters:
            db: Database session.
            user: Learner.
            params: Task parameters stored by submit_rewrite.

        Returns:
            The WritingRewriteResponse as JSON-compatible data.

        Raises:
            HTTPException: 403, 404 or 409 from the reveal checks; 502 when the prompt image cannot be downloaded.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI fails.
        """
        redis = await get_redis()
        try:
            attempt, answer, level = await WritingRevealService._load_graded_answer(
                db, user, uuid.UUID(params["attempt_id"]), params["mode"], params["order_index"]
            )
            stored: Optional[str] = answer.ai_result.get(REVEAL_KIND_REWRITE)
            if stored:
                return WritingRewriteResponse(rewrite=stored, level=level).model_dump(mode="json")
            await gemini_key_pool.ensure_synced(db)
            raw_settings = await AISettingsService.get_raw_settings(db)
            await db.commit()  # Release the pooled connection before the AI call
            snapshot = answer.prompt_snapshot
            image_url = snapshot.get("image_url")
            try:
                image = await fetch_writing_image(image_url) if image_url else None
            except WritingImageFetchError as exc:
                logger.warning("Writing prompt image download failed for rewrite: %s", exc)
                raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=IMAGE_FAILED_MESSAGE) from exc
            with ai_usage_scope(user):
                rewrite = await AIWritingGraderService.rewrite_answer(
                    task_type=answer.task_type,
                    prompt_text=snapshot["prompt_text"],
                    required_words=snapshot.get("required_words"),
                    image=image,
                    answer_text=answer.content,
                    min_words=settings.writing_task_min_words.get(answer.task_type),
                    rewrite_level_label=format_target_level(attempt.exam_type, level),
                    corrections=[
                        WritingGradeCorrectionAIItem.model_validate(item)
                        for item in answer.ai_result["corrections"]
                    ],
                    criterion_weaknesses=[
                        (item["label"], item["weaknesses"]) for item in answer.ai_result["criteria"]
                    ],
                    temperature=float(raw_settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL)),
                )
            await db.refresh(answer)
            answer.ai_result = {**answer.ai_result, REVEAL_KIND_REWRITE: rewrite}
            await db.commit()
            return WritingRewriteResponse(rewrite=rewrite, level=level).model_dump(mode="json")
        finally:
            await redis.delete(params["lock_key"])

    @staticmethod
    async def submit_sample_answer(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str, order_index: int
    ) -> AITaskResponse:
        """
        Return the stored sample answer of a graded answer as a succeeded task, or submit the AI task taking it from
        the prompt guide (generated and cached with AI when missing).

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.

        Returns:
            The task state; its result is a WritingSampleAnswerResponse.

        Raises:
            HTTPException: 404 when the attempt or answer is not found; 409 when the attempt is not graded, the answer
                is empty, its prompt was deleted or a generation is running.
        """
        _, answer, level = await WritingRevealService._load_graded_answer(db, user, attempt_id, mode, order_index)
        stored: Optional[str] = answer.ai_result.get(REVEAL_KIND_SAMPLE_ANSWER)
        if stored:
            return build_succeeded_ai_task(
                AI_TASK_KIND_WRITING_SAMPLE_ANSWER,
                WritingSampleAnswerResponse(sample_answer=stored, level=level).model_dump(mode="json"),
            )
        if answer.prompt_id is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=PROMPT_REMOVED_MESSAGE)
        return await WritingRevealService._submit_locked_task(
            user, attempt_id, mode, order_index, REVEAL_KIND_SAMPLE_ANSWER, AI_TASK_KIND_WRITING_SAMPLE_ANSWER
        )

    @staticmethod
    async def run_sample_answer(db: AsyncSession, user: User, params: dict[str, Any]) -> dict[str, Any]:
        """
        Take the sample answer of a graded answer from the prompt guide at the feedback level, generating the guide
        with AI when missing, and store it on the answer; runs in the worker as the sample answer task and releases
        the reveal lock when done.

        Parameters:
            db: Database session.
            user: Learner.
            params: Task parameters stored by submit_sample_answer.

        Returns:
            The WritingSampleAnswerResponse as JSON-compatible data.

        Raises:
            HTTPException: 404 or 409 from the reveal checks or the guide lock; 502 when the prompt image cannot be
                downloaded.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI fails.
        """
        redis = await get_redis()
        try:
            attempt, answer, level = await WritingRevealService._load_graded_answer(
                db, user, uuid.UUID(params["attempt_id"]), params["mode"], params["order_index"]
            )
            stored: Optional[str] = answer.ai_result.get(REVEAL_KIND_SAMPLE_ANSWER)
            if stored:
                return WritingSampleAnswerResponse(sample_answer=stored, level=level).model_dump(mode="json")
            if answer.prompt_id is None:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=PROMPT_REMOVED_MESSAGE)
            await gemini_key_pool.ensure_synced(db)
            raw_settings = await AISettingsService.get_raw_settings(db)
            try:
                with ai_usage_scope(user):
                    guide = await ensure_prompt_guide(
                        db=db,
                        prompt_id=answer.prompt_id,
                        exam_type=attempt.exam_type,
                        task_type=answer.task_type,
                        snapshot=answer.prompt_snapshot,
                        target_level=level,
                        temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
                    )
            except WritingImageFetchError as exc:
                logger.warning("Writing prompt image download failed for sample answer: %s", exc)
                raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=IMAGE_FAILED_MESSAGE) from exc
            sample_answer = guide.sample_answer
            await db.refresh(answer)
            answer.ai_result = {**answer.ai_result, REVEAL_KIND_SAMPLE_ANSWER: sample_answer}
            await db.commit()
            return WritingSampleAnswerResponse(sample_answer=sample_answer, level=level).model_dump(mode="json")
        finally:
            await redis.delete(params["lock_key"])
