import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select, true, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.call_log import ai_usage_scope
from app.ai.config import DEFAULT_TEMPERATURE_EVAL, DEFAULT_TEMPERATURE_GEN
from app.ai.key_pool import gemini_key_pool
from app.ai.prompts.writing_guide import format_target_level
from app.ai.services import AISettingsService, AIWritingGraderService, WritingImageFetchError, fetch_writing_image
from app.api.writing.attempt_services import (
    WritingAttemptService,
    build_prompt_snapshot,
    ensure_prompt_guide,
    find_complete_prompt_guide,
)
from app.api.writing.services import ensure_target_level, get_writing_target_levels
from app.core.config import settings
from app.utils.text import count_words
from app.core.permissions import (
    WRITING_DRAFT_FEEDBACK_QUOTA_FEATURE,
    get_user_quota_status,
    reserve_writing_quota,
)
from app.services.ai_tasks import (
    AI_TASK_KIND_LEARN_GUIDE,
    AI_TASK_KIND_WRITING_DRAFT_FEEDBACK,
    build_succeeded_ai_task,
    submit_ai_task,
)
from app.services.plan_settings import get_plan_settings
from app.core.constants import (
    WRITING_ATTEMPT_IN_PROGRESS,
    WRITING_ATTEMPT_SUBMITTED_STATUSES,
    WRITING_DRAFT_FEEDBACK_HISTORY_SIZE,
    WRITING_EXAM_TYPES,
    WRITING_MODE_PRACTICE,
    WRITING_TASK_TYPES_BY_EXAM,
)
from app.models.user import User
from app.models.writing import WritingAnswer, WritingAttempt, WritingPrompt, WritingPromptGuide, WritingTopic
from app.schemas.ai_task import AITaskResponse
from app.schemas.writing_attempt import WritingCorrectionResult
from app.schemas.learn_writing import (
    DraftFeedbackResponse,
    LearnGuideResponse,
    LearnWritingExamMeta,
    LearnWritingMetaResponse,
    LearnWritingTaskMeta,
    StartLearnAttemptPayload,
)

logger = logging.getLogger(__name__)

PROMPT_UNAVAILABLE_MESSAGE = "Câu hỏi không tồn tại hoặc chưa được mở cho người học."
GUIDE_FAILED_MESSAGE = "AI chưa soạn được gợi ý. Vui lòng thử lại sau."
GUIDE_IMAGE_FAILED_MESSAGE = "Không tải được ảnh của đề để soạn gợi ý. Vui lòng thử lại sau."
DRAFT_FEEDBACK_FAILED_MESSAGE = "AI chưa nhận xét được bản nháp. Lượt gợi ý chưa bị trừ, vui lòng thử lại sau."


def _published_prompt_filters(exam_type: str, task_type: Optional[str]) -> list[Any]:
    """
    Build filters selecting published, non-deleted prompts.

    Parameters:
        exam_type: Exam type key.
        task_type: Task type key, or None for every task type.

    Returns:
        SQLAlchemy filter expressions.
    """
    filters: list[Any] = [
        WritingPrompt.exam_type == exam_type,
        WritingPrompt.is_published.is_(True),
        WritingPrompt.deleted_at.is_(None),
    ]
    if task_type:
        filters.append(WritingPrompt.task_type == task_type)
    return filters


class LearnWritingService:
    """Practice operations: browsing prompts, practice attempts, hints and draft feedback."""

    @staticmethod
    def get_meta() -> LearnWritingMetaResponse:
        """
        Build the practice configuration of every exam type.

        Returns:
            Target levels and per-task recommended time and minimum words.
        """
        return LearnWritingMetaResponse(
            exams=[
                LearnWritingExamMeta(
                    exam_type=exam_type,
                    target_levels=get_writing_target_levels(exam_type),
                    tasks=[
                        LearnWritingTaskMeta(
                            task_type=task_type,
                            recommended_minutes=settings.writing_task_recommended_minutes.get(task_type),
                            min_words=settings.writing_task_min_words.get(task_type),
                        )
                        for task_type in WRITING_TASK_TYPES_BY_EXAM[exam_type]
                    ],
                )
                for exam_type in WRITING_EXAM_TYPES
            ]
        )

    @staticmethod
    async def list_topics(db: AsyncSession, exam_type: str) -> list[tuple[WritingTopic, int]]:
        """
        List topics of an exam type that have published prompts.

        Parameters:
            db: Database session.
            exam_type: Exam type key.

        Returns:
            List of (topic, published_prompt_count) pairs ordered by name.
        """
        stmt = (
            select(WritingTopic, func.count(WritingPrompt.id))
            .join(WritingPrompt, WritingPrompt.topic_id == WritingTopic.id)
            .where(*_published_prompt_filters(exam_type, None))
            .group_by(WritingTopic.id)
            .order_by(WritingTopic.name.asc())
        )
        return [(topic, int(count)) for topic, count in (await db.execute(stmt)).all()]

    @staticmethod
    async def done_prompt_ids(db: AsyncSession, user_id: uuid.UUID, prompt_ids: list[uuid.UUID]) -> set[uuid.UUID]:
        """
        Find prompts the learner has answered in a submitted attempt.

        Parameters:
            db: Database session.
            user_id: Learner identifier.
            prompt_ids: Candidate prompt identifiers.

        Returns:
            Identifiers of prompts answered in at least one submitted attempt.
        """
        if not prompt_ids:
            return set()
        stmt = (
            select(WritingAnswer.prompt_id)
            .join(WritingAttempt, WritingAttempt.id == WritingAnswer.attempt_id)
            .where(
                WritingAttempt.user_id == user_id,
                WritingAttempt.status.in_(WRITING_ATTEMPT_SUBMITTED_STATUSES),
                WritingAnswer.prompt_id.in_(prompt_ids),
            )
            .distinct()
        )
        return {row for row in (await db.execute(stmt)).scalars().all()}

    @staticmethod
    async def suggest_prompt(
        db: AsyncSession,
        user: User,
        exam_type: str,
        task_type: str,
        exclude_id: Optional[uuid.UUID],
    ) -> WritingPrompt:
        """
        Pick a random published prompt the learner has not submitted yet; when every prompt was submitted, pick
        among all published prompts of the task type.

        Parameters:
            db: Database session.
            user: Learner.
            exam_type: Exam type key.
            task_type: Task type key of the exam type.
            exclude_id: Prompt to skip, used by the "change prompt" action; ignored when it is the only prompt.

        Returns:
            The selected prompt with topic loaded.

        Raises:
            HTTPException: 422 when the task type does not belong to the exam type; 404 when no prompt is published.
        """
        if task_type not in WRITING_TASK_TYPES_BY_EXAM[exam_type]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Dạng câu hỏi không thuộc kỳ thi đã chọn.",
            )
        submitted_prompt_ids = (
            select(WritingAnswer.prompt_id)
            .join(WritingAttempt, WritingAttempt.id == WritingAnswer.attempt_id)
            .where(
                WritingAttempt.user_id == user.id,
                WritingAttempt.status.in_(WRITING_ATTEMPT_SUBMITTED_STATUSES),
                WritingAnswer.prompt_id.is_not(None),
            )
        )
        base_filters = _published_prompt_filters(exam_type, task_type)
        exclude_filters = [WritingPrompt.id != exclude_id] if exclude_id else []
        candidate_filter_sets = [
            [*base_filters, *exclude_filters, WritingPrompt.id.not_in(submitted_prompt_ids)],
            [*base_filters, *exclude_filters],
            base_filters,
        ]
        for filters in candidate_filter_sets:
            stmt = (
                select(WritingPrompt)
                .options(selectinload(WritingPrompt.topic))
                .where(*filters)
                .order_by(func.random())
                .limit(1)
            )
            prompt = (await db.execute(stmt)).scalars().first()
            if prompt:
                return prompt
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chưa có câu hỏi nào cho dạng bài này.",
        )

    @staticmethod
    async def list_prompts(
        db: AsyncSession,
        exam_type: str,
        task_type: Optional[str],
        topic_id: Optional[uuid.UUID],
        search: Optional[str],
        page: int,
        limit: int,
    ) -> tuple[list[WritingPrompt], int]:
        """
        List published prompts of the prompt bank.

        Parameters:
            db: Database session.
            exam_type: Exam type key.
            task_type: Task type filter.
            topic_id: Topic filter.
            search: Case-insensitive substring of the title.
            page: 1-based page number.
            limit: Page size.

        Returns:
            A tuple of (prompts with topics loaded, newest first; total matching prompts).
        """
        filters = _published_prompt_filters(exam_type, task_type)
        if topic_id:
            filters.append(WritingPrompt.topic_id == topic_id)
        if search and search.strip():
            filters.append(WritingPrompt.title.ilike(f"%{search.strip()}%"))
        total = (await db.execute(select(func.count(WritingPrompt.id)).where(*filters))).scalar_one()
        stmt = (
            select(WritingPrompt)
            .options(selectinload(WritingPrompt.topic))
            .where(*filters)
            .order_by(WritingPrompt.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        return list((await db.execute(stmt)).scalars().all()), total

    @staticmethod
    async def start_attempt(db: AsyncSession, user: User, payload: StartLearnAttemptPayload) -> WritingAttempt:
        """
        Start a practice attempt on one prompt, or return the learner's in-progress attempt of the prompt.

        Parameters:
            db: Database session.
            user: Learner.
            payload: Prompt and target level.

        Returns:
            The started or resumed attempt with answers loaded.

        Raises:
            HTTPException: 404 when the prompt is unavailable; 422 when the target level is invalid.
        """
        stmt = (
            select(WritingPrompt)
            .options(selectinload(WritingPrompt.topic))
            .where(
                WritingPrompt.id == payload.prompt_id,
                WritingPrompt.is_published.is_(True),
                WritingPrompt.deleted_at.is_(None),
            )
        )
        prompt = (await db.execute(stmt)).scalars().first()
        if not prompt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=PROMPT_UNAVAILABLE_MESSAGE)
        ensure_target_level(prompt.exam_type, payload.target_level)

        existing = await WritingAttemptService.find_active_attempt(db, user, WRITING_MODE_PRACTICE, prompt.id)
        if existing:
            return existing

        attempt = WritingAttempt(
            user_id=user.id,
            mode=WRITING_MODE_PRACTICE,
            exam_type=prompt.exam_type,
            prompt_id=prompt.id,
            title=prompt.title,
            target_level=payload.target_level,
            status=WRITING_ATTEMPT_IN_PROGRESS,
            started_at=datetime.now(timezone.utc),
        )
        attempt.answers = [
            WritingAnswer(
                order_index=1,
                prompt_id=prompt.id,
                task_type=prompt.task_type,
                prompt_snapshot=build_prompt_snapshot(prompt),
                content="",
                word_count=0,
            )
        ]
        db.add(attempt)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            existing = await WritingAttemptService.find_active_attempt(db, user, WRITING_MODE_PRACTICE, prompt.id)
            if existing is None:
                raise
            return existing
        return await WritingAttemptService.get_attempt(db, user, attempt.id, WRITING_MODE_PRACTICE)

    @staticmethod
    async def update_target_level(db: AsyncSession, user: User, attempt_id: uuid.UUID, target_level: str) -> WritingAttempt:
        """
        Change the target level of an in-progress practice attempt.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            target_level: New target level.

        Returns:
            The updated attempt with answers loaded.

        Raises:
            HTTPException: 404 when the practice attempt is not found; 409 when it is not in progress; 422 when the
                target level is invalid.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, WRITING_MODE_PRACTICE, for_update=True)
        WritingAttemptService.ensure_in_progress(attempt)
        ensure_target_level(attempt.exam_type, target_level)
        attempt.target_level = target_level
        await db.commit()
        return await WritingAttemptService.get_attempt(db, user, attempt_id, WRITING_MODE_PRACTICE)

    @staticmethod
    async def _load_guide_attempt(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, target_level: str
    ) -> WritingAttempt:
        """
        Load a practice attempt whose prompt still exists and check the requested guide level.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Practice attempt identifier.
            target_level: Target level.

        Returns:
            The practice attempt.

        Raises:
            HTTPException: 404 when the practice attempt is not found; 409 when its prompt was removed; 422 when the
                target level is invalid.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, WRITING_MODE_PRACTICE)
        if attempt.prompt_id is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Gợi ý chỉ có ở bài luyện tập của câu hỏi còn tồn tại.",
            )
        ensure_target_level(attempt.exam_type, target_level)
        return attempt

    @staticmethod
    def build_guide_response(guide: WritingPromptGuide) -> dict[str, Any]:
        """
        Build the learner view of a guide, without its sample answer.

        Parameters:
            guide: Complete prompt guide.

        Returns:
            The LearnGuideResponse as JSON-compatible data.
        """
        return LearnGuideResponse(
            target_level=guide.target_level,
            outline=guide.outline,
            vocabulary=guide.vocabulary,
            structures=guide.structures,
        ).model_dump(mode="json")

    @staticmethod
    async def submit_guide(
        db: AsyncSession, user: User, attempt_id: uuid.UUID, target_level: str
    ) -> AITaskResponse:
        """
        Return the cached guide of a practice attempt prompt as a succeeded task, or submit the AI task generating
        and caching it.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Practice attempt identifier.
            target_level: Target level.

        Returns:
            The task state; its result is a LearnGuideResponse.

        Raises:
            HTTPException: 404 when the practice attempt is not found; 409 when its prompt was removed; 422 when the
                target level is invalid.
        """
        attempt = await LearnWritingService._load_guide_attempt(db, user, attempt_id, target_level)
        guide = await find_complete_prompt_guide(db, attempt.prompt_id, target_level)
        if guide:
            return build_succeeded_ai_task(AI_TASK_KIND_LEARN_GUIDE, LearnWritingService.build_guide_response(guide))
        return await submit_ai_task(
            kind=AI_TASK_KIND_LEARN_GUIDE,
            owner=user,
            params={"attempt_id": str(attempt_id), "target_level": target_level},
        )

    @staticmethod
    async def run_guide(db: AsyncSession, user: User, params: dict[str, Any]) -> dict[str, Any]:
        """
        Return the guide of a practice attempt prompt, generating and caching it with AI when no complete guide
        exists; runs in the worker as the learner guide task.

        Parameters:
            db: Database session.
            user: Learner.
            params: Task parameters stored by submit_guide.

        Returns:
            The LearnGuideResponse as JSON-compatible data.

        Raises:
            HTTPException: 404, 409 or 422 from the attempt checks or the guide lock; 502 when the prompt image cannot
                be downloaded.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
        """
        target_level = params["target_level"]
        attempt = await LearnWritingService._load_guide_attempt(
            db, user, uuid.UUID(params["attempt_id"]), target_level
        )
        await gemini_key_pool.ensure_synced(db)
        raw_settings = await AISettingsService.get_raw_settings(db)
        answer = attempt.answers[0]
        try:
            with ai_usage_scope(user):
                guide = await ensure_prompt_guide(
                    db=db,
                    prompt_id=attempt.prompt_id,
                    exam_type=attempt.exam_type,
                    task_type=answer.task_type,
                    snapshot=answer.prompt_snapshot,
                    target_level=target_level,
                    temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
                )
        except WritingImageFetchError as exc:
            logger.warning("Writing prompt image download failed for learner guide: %s", exc)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=GUIDE_IMAGE_FAILED_MESSAGE) from exc
        return LearnWritingService.build_guide_response(guide)

    @staticmethod
    async def get_draft_feedback_limit(user: User) -> Optional[int]:
        """
        Return the number of draft feedback requests allowed per practice answer for the user's tier.

        Parameters:
            user: Learner.

        Returns:
            Maximum number of draft feedback requests, or None for admins, who are not limited.
        """
        if user.is_admin:
            return None
        plan = await get_plan_settings()
        return plan.writing_draft_feedback_pro_limit if user.is_pro else plan.writing_draft_feedback_free_limit

    @staticmethod
    async def get_draft_feedback_daily_remaining(user: User) -> Optional[int]:
        """
        Return the number of draft feedback requests the user can still make today.

        Parameters:
            user: Learner.

        Returns:
            Remaining draft feedback requests for today, or None for admins, who are not limited.
        """
        if user.is_admin:
            return None
        plan = await get_plan_settings()
        status_info = await get_user_quota_status(
            user=user,
            feature_key=WRITING_DRAFT_FEEDBACK_QUOTA_FEATURE,
            feature_name="",
            free_limit=plan.writing_draft_feedback_free_daily_limit,
            pro_limit=plan.writing_draft_feedback_pro_daily_limit,
        )
        return status_info["remaining"]

    @staticmethod
    async def _release_hint(db: AsyncSession, answer_id: uuid.UUID) -> None:
        """
        Return one reserved draft feedback request to a practice answer.

        Parameters:
            db: Database session.
            answer_id: Practice answer identifier.
        """
        await db.execute(
            update(WritingAnswer)
            .where(WritingAnswer.id == answer_id, WritingAnswer.hint_count > 0)
            .values(hint_count=WritingAnswer.hint_count - 1)
        )
        await db.commit()

    @staticmethod
    async def submit_draft_feedback(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        order_index: int,
        content: str,
    ) -> AITaskResponse:
        """
        Reserve one draft feedback request of a practice answer and one of the user's daily requests, then submit
        the AI task giving next-step suggestions and the main errors of the draft; the reservations are returned
        when the task fails.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Practice attempt identifier.
            order_index: 1-based answer index.
            content: Current draft sent by the client.

        Returns:
            The queued task state; its result is a DraftFeedbackResponse.

        Raises:
            HTTPException: 404 when the practice attempt or answer is not found; 409 when it is not in progress or
                has no target level; 422 when the draft is shorter than the configured minimum; 429 when the
                answer's request limit or the user's daily limit is reached.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, WRITING_MODE_PRACTICE)
        WritingAttemptService.ensure_in_progress(attempt)
        if attempt.target_level is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Bài luyện tập chưa có band mục tiêu.")
        answer = WritingAttemptService.find_answer(attempt, order_index)
        word_count = count_words(content)
        if word_count < settings.writing_draft_feedback_min_words:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Hãy viết ít nhất {settings.writing_draft_feedback_min_words} từ rồi xin gợi ý.",
            )

        limit = await LearnWritingService.get_draft_feedback_limit(user)
        within_limit = WritingAnswer.hint_count < limit if limit is not None else true()
        reserved = (
            await db.execute(
                update(WritingAnswer)
                .where(WritingAnswer.id == answer.id, within_limit)
                .values(hint_count=WritingAnswer.hint_count + 1)
                .returning(WritingAnswer.hint_count)
            )
        ).scalar_one_or_none()
        await db.commit()
        if reserved is None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Bạn đã dùng hết {limit} lượt xin gợi ý cho bài này.",
            )
        try:
            daily_key = await reserve_writing_quota(user, WRITING_DRAFT_FEEDBACK_QUOTA_FEATURE)
            return await submit_ai_task(
                kind=AI_TASK_KIND_WRITING_DRAFT_FEEDBACK,
                owner=user,
                params={
                    "attempt_id": str(attempt_id),
                    "order_index": order_index,
                    "answer_id": str(answer.id),
                    "content": content,
                    "word_count": word_count,
                    "hint_count": reserved,
                },
                quota_keys=[daily_key],
            )
        except BaseException:
            await LearnWritingService._release_hint(db, answer.id)
            raise

    @staticmethod
    async def run_draft_feedback(db: AsyncSession, user: User, params: dict[str, Any]) -> dict[str, Any]:
        """
        Give AI next-step suggestions and the main errors of a practice draft and append the suggestions to the
        answer history; runs in the worker as the draft feedback task.

        Parameters:
            db: Database session.
            user: Learner.
            params: Task parameters stored by submit_draft_feedback.

        Returns:
            The DraftFeedbackResponse as JSON-compatible data.

        Raises:
            HTTPException: 404 when the practice attempt or answer is not found; 502 when the prompt image cannot be
                downloaded.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI fails.
        """
        attempt = await WritingAttemptService.get_attempt(
            db, user, uuid.UUID(params["attempt_id"]), WRITING_MODE_PRACTICE
        )
        answer = WritingAttemptService.find_answer(attempt, params["order_index"])
        await gemini_key_pool.ensure_synced(db)
        raw_settings = await AISettingsService.get_raw_settings(db)
        await db.commit()  # Release the pooled connection before the AI call
        snapshot = answer.prompt_snapshot
        image_url = snapshot.get("image_url")
        try:
            image = await fetch_writing_image(image_url) if image_url else None
        except WritingImageFetchError as exc:
            logger.warning("Writing prompt image download failed for draft feedback: %s", exc)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=GUIDE_IMAGE_FAILED_MESSAGE) from exc
        with ai_usage_scope(user):
            feedback = await AIWritingGraderService.give_draft_feedback(
                task_type=answer.task_type,
                prompt_text=snapshot["prompt_text"],
                required_words=snapshot.get("required_words"),
                image=image,
                draft_text=params["content"],
                word_count=params["word_count"],
                min_words=settings.writing_task_min_words.get(answer.task_type),
                target_level_label=format_target_level(attempt.exam_type, attempt.target_level),
                previous_suggestions=list(answer.draft_feedback_history),
                temperature=float(raw_settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL)),
            )
        await db.refresh(answer)
        answer.draft_feedback_history = [*answer.draft_feedback_history, *feedback.suggestions][
            -WRITING_DRAFT_FEEDBACK_HISTORY_SIZE:
        ]
        await db.commit()
        return DraftFeedbackResponse(
            suggestions=feedback.suggestions,
            issues=[WritingCorrectionResult.model_validate(issue.model_dump()) for issue in feedback.issues],
            hint_count=params["hint_count"],
            daily_remaining=await LearnWritingService.get_draft_feedback_daily_remaining(user),
        ).model_dump(mode="json")

    @staticmethod
    async def release_draft_feedback(db: AsyncSession, params: dict[str, Any]) -> None:
        """
        Return the draft feedback request reserved for a failed draft feedback task to its practice answer.

        Parameters:
            db: Database session.
            params: Task parameters stored by submit_draft_feedback.
        """
        await LearnWritingService._release_hint(db, uuid.UUID(params["answer_id"]))
