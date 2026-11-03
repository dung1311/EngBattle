import asyncio
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.services import AIWritingGuideGeneratorService
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_ABANDONED,
    WRITING_ATTEMPT_EXPIRED,
    WRITING_ATTEMPT_FAILED,
    WRITING_ATTEMPT_IN_PROGRESS,
    WRITING_ATTEMPT_SUBMITTED,
    WRITING_MODE_MOCK,
)
from app.core.permissions import release_quota, reserve_writing_quota
from app.core.queue import enqueue_writing_evaluation
from app.core.redis import get_redis
from app.utils.text import count_words
from app.models.user import User
from app.models.writing import WritingAnswer, WritingAttempt, WritingPrompt, WritingPromptGuide
from app.schemas.writing import WritingGuideContent
from app.schemas.writing_attempt import SubmitAnswerItem

ATTEMPT_NOT_FOUND_MESSAGE = "Không tìm thấy bài làm."
ATTEMPT_CLOSED_MESSAGE = "Bài làm đã kết thúc nên không thể thay đổi."
DEADLINE_PASSED_MESSAGE = "Đã hết thời gian làm bài thi thử."
GUIDE_IN_PROGRESS_MESSAGE = "Gợi ý cho đề này đang được tạo, vui lòng thử lại sau ít phút."
def build_prompt_snapshot(prompt: WritingPrompt) -> dict[str, Any]:
    """
    Freeze the learner-visible content of a prompt.

    Parameters:
        prompt: Writing prompt with topic loaded.

    Returns:
        Snapshot dictionary with title, topic name, prompt text, image URL and required words.
    """
    return {
        "title": prompt.title,
        "topic_name": prompt.topic.name,
        "prompt_text": prompt.prompt_text,
        "image_url": prompt.image_url,
        "required_words": prompt.required_words,
    }


async def find_prompt_guide(db: AsyncSession, prompt_id: uuid.UUID, target_level: str) -> Optional[WritingPromptGuide]:
    """
    Load the guide of a prompt for a target level.

    Parameters:
        db: Database session.
        prompt_id: Prompt identifier.
        target_level: Target level.

    Returns:
        The guide, or None.
    """
    stmt = (
        select(WritingPromptGuide)
        .where(WritingPromptGuide.prompt_id == prompt_id, WritingPromptGuide.target_level == target_level)
        .execution_options(populate_existing=True)
    )
    return (await db.execute(stmt)).scalars().first()


def get_guide_lock_key(prompt_id: uuid.UUID, target_level: str) -> str:
    """
    Build the Redis lock key guarding the AI generation of one prompt guide.

    Parameters:
        prompt_id: Prompt identifier.
        target_level: Target level.

    Returns:
        The Redis lock key string.
    """
    return f"lock:writing_guide:{prompt_id}:{target_level}"


async def find_complete_prompt_guide(
    db: AsyncSession, prompt_id: uuid.UUID, target_level: str
) -> Optional[WritingPromptGuide]:
    """
    Load the guide of a prompt for a target level when all of its content is present.

    Parameters:
        db: Database session.
        prompt_id: Prompt identifier.
        target_level: Target level.

    Returns:
        The complete guide, or None when it is missing or incomplete.
    """
    guide = await find_prompt_guide(db, prompt_id, target_level)
    if guide and WritingGuideContent.model_validate(guide, from_attributes=True).is_complete():
        return guide
    return None


async def wait_for_prompt_guide(db: AsyncSession, prompt_id: uuid.UUID, target_level: str) -> WritingPromptGuide:
    """
    Wait until the request holding the guide generation lock releases it, then load the stored guide.

    Parameters:
        db: Database session.
        prompt_id: Prompt identifier.
        target_level: Target level.

    Returns:
        The complete guide stored by the lock holder.

    Raises:
        HTTPException: 409 when the lock is still held after the configured wait or no complete guide was stored.
    """
    redis = await get_redis()
    lock_key = get_guide_lock_key(prompt_id, target_level)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + settings.writing_guide_lock_wait_seconds
    while await redis.exists(lock_key):
        if loop.time() >= deadline:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=GUIDE_IN_PROGRESS_MESSAGE)
        await asyncio.sleep(settings.writing_guide_lock_poll_seconds)
    guide = await find_complete_prompt_guide(db, prompt_id, target_level)
    if guide is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=GUIDE_IN_PROGRESS_MESSAGE)
    return guide


async def ensure_prompt_guide(
    db: AsyncSession,
    prompt_id: uuid.UUID,
    exam_type: str,
    task_type: str,
    snapshot: dict[str, Any],
    target_level: str,
    temperature: float,
) -> WritingPromptGuide:
    """
    Return the complete cached guide of a prompt for a target level, generating it with AI from the prompt snapshot
    and caching it when missing or incomplete. Commits the session before waiting or generating, and lets only one
    request per prompt and level generate while the others wait for it.

    Parameters:
        db: Database session.
        prompt_id: Prompt identifier.
        exam_type: Exam type key.
        task_type: Task type key.
        snapshot: Prompt snapshot with prompt_text, image_url and required_words.
        target_level: Target level.
        temperature: Sampling temperature.

    Returns:
        A complete guide.

    Raises:
        HTTPException: 409 when another request is generating the guide and does not store it within the wait.
        WritingImageFetchError: When the prompt image cannot be downloaded.
        AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
    """
    guide = await find_complete_prompt_guide(db, prompt_id, target_level)
    if guide:
        return guide
    await db.commit()  # Release the pooled connection before waiting or calling AI

    redis = await get_redis()
    lock_key = get_guide_lock_key(prompt_id, target_level)
    if not await redis.set(lock_key, "1", nx=True, ex=settings.writing_guide_lock_ttl_seconds):
        return await wait_for_prompt_guide(db, prompt_id, target_level)
    try:
        guide = await find_complete_prompt_guide(db, prompt_id, target_level)
        if guide:
            return guide
        await db.commit()  # Release the pooled connection before the AI call
        generated = await AIWritingGuideGeneratorService.generate_guide(
            exam_type=exam_type,
            task_type=task_type,
            prompt_text=snapshot["prompt_text"],
            image_url=snapshot.get("image_url"),
            required_words=snapshot.get("required_words"),
            target_level=target_level,
            temperature=temperature,
        )
        guide = await find_prompt_guide(db, prompt_id, target_level)
        if guide is None:
            guide = WritingPromptGuide(prompt_id=prompt_id, target_level=target_level)
            db.add(guide)
        guide.outline = generated.outline
        guide.vocabulary = generated.vocabulary
        guide.structures = generated.structures
        guide.sample_answer = generated.sample_answer
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            cached = await find_prompt_guide(db, prompt_id, target_level)
            if cached is None:
                raise
            return cached
        return guide
    finally:
        await redis.delete(lock_key)

    generated = await AIWritingGuideGeneratorService.generate_guide(
        exam_type=exam_type,
        task_type=task_type,
        prompt_text=snapshot["prompt_text"],
        image_url=snapshot.get("image_url"),
        required_words=snapshot.get("required_words"),
        target_level=target_level,
        temperature=temperature,
    )
    guide = await find_prompt_guide(db, prompt_id, target_level)
    if guide is None:
        guide = WritingPromptGuide(prompt_id=prompt_id, target_level=target_level)
        db.add(guide)
    guide.outline = generated.outline
    guide.vocabulary = generated.vocabulary
    guide.structures = generated.structures
    guide.sample_answer = generated.sample_answer
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        cached = await find_prompt_guide(db, prompt_id, target_level)
        if cached is None:
            raise
        return cached
    return guide


class WritingAttemptService:
    """Attempt operations shared by practice and mock tests, each scoped to one attempt mode."""

    @staticmethod
    def _expiry_cutoff() -> datetime:
        """
        Return the deadline before which in-progress mock attempts are expired.

        Returns:
            Current time minus the submission grace period.
        """
        return datetime.now(timezone.utc) - timedelta(seconds=settings.writing_submit_grace_seconds)

    @staticmethod
    async def expire_overdue_attempts(db: AsyncSession, user_id: uuid.UUID) -> None:
        """
        Mark the learner's in-progress mock attempts past their deadline and grace period as expired.

        Parameters:
            db: Database session.
            user_id: Learner identifier.
        """
        await db.execute(
            update(WritingAttempt)
            .where(
                WritingAttempt.user_id == user_id,
                WritingAttempt.mode == WRITING_MODE_MOCK,
                WritingAttempt.status == WRITING_ATTEMPT_IN_PROGRESS,
                WritingAttempt.deadline_at < WritingAttemptService._expiry_cutoff(),
            )
            .values(status=WRITING_ATTEMPT_EXPIRED)
        )
        await db.commit()

    @staticmethod
    async def get_attempt(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        mode: str,
        for_update: bool = False,
    ) -> WritingAttempt:
        """
        Load an attempt of the learner in a mode with its answers, expiring overdue mock attempts first.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            for_update: Whether to row-lock the attempt.

        Returns:
            The attempt with answers loaded.

        Raises:
            HTTPException: 404 when the attempt does not exist, belongs to another user or has another mode.
        """
        await WritingAttemptService.expire_overdue_attempts(db, user.id)
        stmt = (
            select(WritingAttempt)
            .options(selectinload(WritingAttempt.answers))
            .where(
                WritingAttempt.id == attempt_id,
                WritingAttempt.user_id == user.id,
                WritingAttempt.mode == mode,
            )
            .execution_options(populate_existing=True)
        )
        if for_update:
            stmt = stmt.with_for_update()
        attempt = (await db.execute(stmt)).scalars().first()
        if not attempt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=ATTEMPT_NOT_FOUND_MESSAGE)
        return attempt

    @staticmethod
    def ensure_in_progress(attempt: WritingAttempt) -> None:
        """
        Ensure an attempt can still be modified.

        Parameters:
            attempt: Writing attempt.

        Raises:
            HTTPException: 409 when the attempt is not in progress.
        """
        if attempt.status != WRITING_ATTEMPT_IN_PROGRESS:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ATTEMPT_CLOSED_MESSAGE)

    @staticmethod
    def _ensure_before_deadline(attempt: WritingAttempt) -> None:
        """
        Ensure an attempt with a deadline is still within its deadline plus grace period.

        Parameters:
            attempt: Writing attempt.

        Raises:
            HTTPException: 409 when the deadline and grace period have passed.
        """
        if attempt.deadline_at is not None and attempt.deadline_at < WritingAttemptService._expiry_cutoff():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DEADLINE_PASSED_MESSAGE)

    @staticmethod
    def find_answer(attempt: WritingAttempt, order_index: int) -> WritingAnswer:
        """
        Return the answer of an attempt at an order index.

        Parameters:
            attempt: Writing attempt with answers loaded.
            order_index: 1-based answer index.

        Returns:
            The answer.

        Raises:
            HTTPException: 404 when the attempt has no answer at the index.
        """
        for answer in attempt.answers:
            if answer.order_index == order_index:
                return answer
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Bài làm không có câu số {order_index}.")

    @staticmethod
    async def find_active_attempt(
        db: AsyncSession,
        user: User,
        mode: str,
        prompt_id: Optional[uuid.UUID] = None,
    ) -> Optional[WritingAttempt]:
        """
        Find the learner's in-progress attempt of a mode, optionally scoped to a prompt.

        Parameters:
            db: Database session.
            user: Learner.
            mode: Attempt mode.
            prompt_id: Prompt identifier filter, or None for any prompt.

        Returns:
            The in-progress attempt with answers loaded, or None.
        """
        filters = [
            WritingAttempt.user_id == user.id,
            WritingAttempt.mode == mode,
            WritingAttempt.status == WRITING_ATTEMPT_IN_PROGRESS,
        ]
        if prompt_id is not None:
            filters.append(WritingAttempt.prompt_id == prompt_id)
        stmt = select(WritingAttempt).options(selectinload(WritingAttempt.answers)).where(*filters)
        return (await db.execute(stmt)).scalars().first()

    @staticmethod
    async def save_answer(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        mode: str,
        order_index: int,
        content: str,
    ) -> WritingAnswer:
        """
        Save the server draft of one answer; available to Pro learners only.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            order_index: 1-based answer index.
            content: Draft content.

        Returns:
            The saved answer.

        Raises:
            HTTPException: 403 for non-Pro learners; 404 when the attempt or answer is not found; 409 when the
                attempt is closed or past its deadline.
        """
        if not user.is_pro:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Lưu bản nháp lên tài khoản chỉ dành cho tài khoản PRO. Bản nháp vẫn được lưu trên thiết bị này.",
            )
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, mode, for_update=True)
        WritingAttemptService.ensure_in_progress(attempt)
        WritingAttemptService._ensure_before_deadline(attempt)
        answer = WritingAttemptService.find_answer(attempt, order_index)
        answer.content = content
        answer.word_count = count_words(content)
        answer.saved_at = datetime.now(timezone.utc)
        attempt.updated_at = answer.saved_at
        await db.commit()
        return answer

    @staticmethod
    async def submit_attempt(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        mode: str,
        answers: list[SubmitAnswerItem],
        quota_feature: Optional[str],
    ) -> WritingAttempt:
        """
        Submit an attempt with the final content of its answers and enqueue its grading, optionally consuming one
        daily quota.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.
            answers: Final content per answer; answers not listed keep their server content.
            quota_feature: Quota feature key consumed by the submission, or None.

        Returns:
            The submitted attempt with answers loaded.

        Raises:
            HTTPException: 404 when the attempt or an answer is not found; 409 when the attempt is closed or past
                its deadline; 422 when every answer is empty; 429 when the quota is exhausted.
            RuntimeError: When the grading queue is not initialized.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, mode, for_update=True)
        WritingAttemptService.ensure_in_progress(attempt)
        WritingAttemptService._ensure_before_deadline(attempt)
        now = datetime.now(timezone.utc)
        for item in answers:
            answer = WritingAttemptService.find_answer(attempt, item.order_index)
            answer.content = item.content
            answer.word_count = count_words(item.content)
            answer.saved_at = now
        if all(answer.word_count == 0 for answer in attempt.answers):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Bài làm đang trống. Hãy viết trước khi nộp.",
            )

        quota_keys: list[Optional[str]] = []
        if quota_feature is not None:
            quota_keys.append(await reserve_writing_quota(user, quota_feature))
        attempt.status = WRITING_ATTEMPT_SUBMITTED
        attempt.submitted_at = now
        try:
            await db.commit()
        except Exception:
            await db.rollback()
            await release_quota(quota_keys)
            raise
        await enqueue_writing_evaluation(attempt.id)
        return await WritingAttemptService.get_attempt(db, user, attempt_id, mode)

    @staticmethod
    async def regrade_attempt(db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str) -> WritingAttempt:
        """
        Reset a failed attempt to submitted with a fresh retry budget and enqueue its grading without quota.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.

        Returns:
            The attempt with answers loaded.

        Raises:
            HTTPException: 404 when the attempt is not found; 409 when its grading has not failed.
            RuntimeError: When the grading queue is not initialized.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, mode, for_update=True)
        if attempt.status != WRITING_ATTEMPT_FAILED:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Chỉ chấm lại được bài chấm lỗi.")
        attempt.status = WRITING_ATTEMPT_SUBMITTED
        attempt.evaluation_attempts = 0
        attempt.evaluation_error = None
        await db.commit()
        await enqueue_writing_evaluation(attempt.id)
        return await WritingAttemptService.get_attempt(db, user, attempt_id, mode)

    @staticmethod
    async def abandon_attempt(db: AsyncSession, user: User, attempt_id: uuid.UUID, mode: str) -> None:
        """
        Abandon an in-progress attempt without refunding quota.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            mode: Attempt mode the attempt must have.

        Raises:
            HTTPException: 404 when the attempt is not found; 409 when it is not in progress.
        """
        attempt = await WritingAttemptService.get_attempt(db, user, attempt_id, mode, for_update=True)
        WritingAttemptService.ensure_in_progress(attempt)
        attempt.status = WRITING_ATTEMPT_ABANDONED
        await db.commit()

    @staticmethod
    async def list_attempts(
        db: AsyncSession,
        user: User,
        mode: str,
        exam_type: Optional[str],
        attempt_status: Optional[str],
        date_from: Optional[datetime],
        search: Optional[str],
        page: int,
        limit: int,
    ) -> tuple[list[WritingAttempt], int]:
        """
        List the learner's attempts of a mode, excluding abandoned ones unless requested.

        Parameters:
            db: Database session.
            user: Learner.
            mode: Attempt mode.
            exam_type: Exam type filter.
            attempt_status: Status filter; None lists every status except abandoned.
            date_from: Inclusive lower bound of the start time.
            search: Case-insensitive substring of the title.
            page: 1-based page number.
            limit: Page size.

        Returns:
            A tuple of (attempts with answers loaded, most recently updated first; total matching attempts).
        """
        await WritingAttemptService.expire_overdue_attempts(db, user.id)
        filters: list[Any] = [WritingAttempt.user_id == user.id, WritingAttempt.mode == mode]
        if attempt_status:
            filters.append(WritingAttempt.status == attempt_status)
        else:
            filters.append(WritingAttempt.status != WRITING_ATTEMPT_ABANDONED)
        if exam_type:
            filters.append(WritingAttempt.exam_type == exam_type)
        if date_from:
            filters.append(WritingAttempt.started_at >= date_from)
        if search and search.strip():
            filters.append(WritingAttempt.title.ilike(f"%{search.strip()}%"))

        total = (await db.execute(select(func.count(WritingAttempt.id)).where(*filters))).scalar_one()
        stmt = (
            select(WritingAttempt)
            .options(selectinload(WritingAttempt.answers))
            .where(*filters)
            .order_by(WritingAttempt.updated_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        return list((await db.execute(stmt)).scalars().all()), total
