import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.prompts.writing_guide import format_target_level
from app.ai.schemas import WritingDraftFeedbackAIResponse
from app.ai.services import AIWritingGraderService, AIWritingGuideGeneratorService, fetch_writing_image
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_ABANDONED,
    WRITING_ATTEMPT_EXPIRED,
    WRITING_ATTEMPT_FAILED,
    WRITING_ATTEMPT_IN_PROGRESS,
    WRITING_ATTEMPT_SUBMITTED,
    WRITING_ATTEMPT_SUBMITTED_STATUSES,
    WRITING_EXAM_TYPES,
    WRITING_MODE_MOCK,
    WRITING_MODE_PRACTICE,
    WRITING_TASK_TYPES_BY_EXAM,
    WRITING_TEST_STRUCTURE,
)
from app.core.queue import enqueue_writing_evaluation
from app.core.permissions import (
    WRITING_MOCK_QUOTA_FEATURE,
    WRITING_PRACTICE_QUOTA_FEATURE,
    release_quota,
    reserve_writing_quota,
)
from app.models.user import User
from app.models.writing import (
    WritingAnswer,
    WritingAttempt,
    WritingPrompt,
    WritingPromptGuide,
    WritingTest,
    WritingTestItem,
    WritingTopic,
)
from app.schemas.writing import WritingGuideContent
from app.schemas.writing_learner import (
    StartWritingAttemptPayload,
    SubmitAnswerItem,
    WritingExamMeta,
    WritingLearnerMetaResponse,
    WritingTaskMeta,
)
from .services import WritingTestService, ensure_target_level, get_writing_target_levels

ATTEMPT_NOT_FOUND_MESSAGE = "Không tìm thấy bài làm."
PROMPT_UNAVAILABLE_MESSAGE = "Câu hỏi không tồn tại hoặc chưa được mở cho người học."
TEST_UNAVAILABLE_MESSAGE = "Đề thi thử không tồn tại hoặc chưa được mở cho người học."
ATTEMPT_CLOSED_MESSAGE = "Bài làm đã kết thúc nên không thể thay đổi."
DEADLINE_PASSED_MESSAGE = "Đã hết thời gian làm bài thi thử."
WORD_PATTERN = re.compile(r"\S+")


def count_words(text: str) -> int:
    """
    Count whitespace-separated words of a text.

    Parameters:
        text: Answer text.

    Returns:
        Number of words.
    """
    return len(WORD_PATTERN.findall(text))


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


async def ensure_prompt_guide(
    db: AsyncSession,
    prompt_id: uuid.UUID,
    exam_type: str,
    task_type: str,
    snapshot: dict[str, Any],
    target_level: str,
    model: Optional[str],
    temperature: float,
) -> WritingPromptGuide:
    """
    Return the complete cached guide of a prompt for a target level, generating it with AI from the prompt snapshot
    and caching it when missing or incomplete.

    Parameters:
        db: Database session.
        prompt_id: Prompt identifier.
        exam_type: Exam type key.
        task_type: Task type key.
        snapshot: Prompt snapshot with prompt_text, image_url and required_words.
        target_level: Target level.
        model: Gemini model override.
        temperature: Sampling temperature.

    Returns:
        A complete guide.

    Raises:
        WritingImageFetchError: When the prompt image cannot be downloaded.
        AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
    """
    guide = await find_prompt_guide(db, prompt_id, target_level)
    if guide and WritingGuideContent.model_validate(guide, from_attributes=True).is_complete():
        return guide

    generated = await AIWritingGuideGeneratorService.generate_guide(
        exam_type=exam_type,
        task_type=task_type,
        prompt_text=snapshot["prompt_text"],
        image_url=snapshot.get("image_url"),
        required_words=snapshot.get("required_words"),
        target_level=target_level,
        model=model,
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


class WritingLearnerService:
    """Learner operations: browsing prompts and tests, attempts, drafts, submission and history."""

    @staticmethod
    def get_meta() -> WritingLearnerMetaResponse:
        """
        Build the learner-facing configuration of every exam type.

        Returns:
            Target levels, mock test duration and per-task recommended time and minimum words.
        """
        exams = [
            WritingExamMeta(
                exam_type=exam_type,
                target_levels=get_writing_target_levels(exam_type),
                test_duration_minutes=WritingTestService.get_duration_minutes(exam_type),
                tasks=[
                    WritingTaskMeta(
                        task_type=task_type,
                        recommended_minutes=settings.writing_task_recommended_minutes.get(task_type),
                        min_words=settings.writing_task_min_words.get(task_type),
                    )
                    for task_type in WRITING_TASK_TYPES_BY_EXAM[exam_type]
                ],
            )
            for exam_type in WRITING_EXAM_TYPES
        ]
        return WritingLearnerMetaResponse(exams=exams, submit_grace_seconds=settings.writing_submit_grace_seconds)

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
    async def list_tests(db: AsyncSession, user: User, exam_type: str) -> list[tuple[WritingTest, bool]]:
        """
        List published mock tests of an exam type.

        Parameters:
            db: Database session.
            user: Learner.
            exam_type: Exam type key.

        Returns:
            List of (test, is_done) pairs, newest first; is_done is True when the learner submitted the test.
        """
        stmt = (
            select(WritingTest)
            .where(
                WritingTest.exam_type == exam_type,
                WritingTest.is_published.is_(True),
                WritingTest.deleted_at.is_(None),
            )
            .order_by(WritingTest.created_at.desc())
        )
        tests = list((await db.execute(stmt)).scalars().all())
        done_stmt = select(WritingAttempt.test_id).where(
            WritingAttempt.user_id == user.id,
            WritingAttempt.status.in_(WRITING_ATTEMPT_SUBMITTED_STATUSES),
            WritingAttempt.test_id.in_([t.id for t in tests]),
        )
        done_ids = set((await db.execute(done_stmt)).scalars().all()) if tests else set()
        return [(test, test.id in done_ids) for test in tests]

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
                WritingAttempt.deadline_at < WritingLearnerService._expiry_cutoff(),
            )
            .values(status=WRITING_ATTEMPT_EXPIRED)
        )
        await db.commit()

    @staticmethod
    async def get_attempt(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        for_update: bool = False,
    ) -> WritingAttempt:
        """
        Load an attempt of the learner with its answers, expiring it first when overdue.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            for_update: Whether to row-lock the attempt.

        Returns:
            The attempt with answers loaded.

        Raises:
            HTTPException: 404 when the attempt does not exist or belongs to another user.
        """
        await WritingLearnerService.expire_overdue_attempts(db, user.id)
        stmt = (
            select(WritingAttempt)
            .options(selectinload(WritingAttempt.answers))
            .where(WritingAttempt.id == attempt_id, WritingAttempt.user_id == user.id)
            .execution_options(populate_existing=True)
        )
        if for_update:
            stmt = stmt.with_for_update()
        attempt = (await db.execute(stmt)).scalars().first()
        if not attempt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=ATTEMPT_NOT_FOUND_MESSAGE)
        return attempt

    @staticmethod
    def _ensure_in_progress(attempt: WritingAttempt) -> None:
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
    async def _find_active_attempt(db: AsyncSession, user: User, mode: str, prompt_id: Optional[uuid.UUID]) -> Optional[WritingAttempt]:
        """
        Find the learner's in-progress attempt of a mode, scoped to a prompt for practice.

        Parameters:
            db: Database session.
            user: Learner.
            mode: Attempt mode.
            prompt_id: Prompt identifier for practice; ignored for mock.

        Returns:
            The in-progress attempt, or None.
        """
        filters = [
            WritingAttempt.user_id == user.id,
            WritingAttempt.mode == mode,
            WritingAttempt.status == WRITING_ATTEMPT_IN_PROGRESS,
        ]
        if mode == WRITING_MODE_PRACTICE:
            filters.append(WritingAttempt.prompt_id == prompt_id)
        return (await db.execute(select(WritingAttempt).where(*filters))).scalars().first()

    @staticmethod
    async def start_attempt(db: AsyncSession, user: User, payload: StartWritingAttemptPayload) -> uuid.UUID:
        """
        Start a practice or mock attempt, or return the learner's in-progress attempt of the same prompt or test.

        Parameters:
            db: Database session.
            user: Learner.
            payload: Mode with prompt and target level for practice, or test for mock.

        Returns:
            Identifier of the started or resumed attempt.

        Raises:
            HTTPException: 404 when the prompt or test is unavailable; 409 when another mock test is in progress;
                422 when the target level is invalid; 429 when the mock test quota is exhausted.
        """
        await WritingLearnerService.expire_overdue_attempts(db, user.id)
        if payload.mode == WRITING_MODE_PRACTICE:
            return await WritingLearnerService._start_practice(db, user, payload)
        return await WritingLearnerService._start_mock(db, user, payload)

    @staticmethod
    async def _start_practice(db: AsyncSession, user: User, payload: StartWritingAttemptPayload) -> uuid.UUID:
        """
        Start or resume a practice attempt on one prompt.

        Parameters:
            db: Database session.
            user: Learner.
            payload: Practice payload with prompt_id and target_level.

        Returns:
            Identifier of the attempt.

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

        existing = await WritingLearnerService._find_active_attempt(db, user, WRITING_MODE_PRACTICE, prompt.id)
        if existing:
            return existing.id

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
            existing = await WritingLearnerService._find_active_attempt(db, user, WRITING_MODE_PRACTICE, prompt.id)
            if existing is None:
                raise
            return existing.id
        return attempt.id

    @staticmethod
    async def _start_mock(db: AsyncSession, user: User, payload: StartWritingAttemptPayload) -> uuid.UUID:
        """
        Start or resume a mock test attempt, reserving one mock test quota for a new attempt.

        Parameters:
            db: Database session.
            user: Learner.
            payload: Mock payload with test_id.

        Returns:
            Identifier of the attempt.

        Raises:
            HTTPException: 404 when the test is unavailable; 409 when another mock test is in progress;
                429 when the mock test quota is exhausted.
        """
        existing = await WritingLearnerService._find_active_attempt(db, user, WRITING_MODE_MOCK, None)
        if existing:
            if existing.test_id == payload.test_id:
                return existing.id
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f'Bạn đang làm đề thi thử "{existing.title}". Hãy nộp hoặc bỏ bài đó trước khi bắt đầu đề khác.',
            )

        stmt = (
            select(WritingTest)
            .options(
                selectinload(WritingTest.items)
                .selectinload(WritingTestItem.prompt)
                .selectinload(WritingPrompt.topic)
            )
            .where(
                WritingTest.id == payload.test_id,
                WritingTest.is_published.is_(True),
                WritingTest.deleted_at.is_(None),
            )
        )
        test = (await db.execute(stmt)).scalars().first()
        if not test or len(test.items) != len(WRITING_TEST_STRUCTURE[test.exam_type]):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEST_UNAVAILABLE_MESSAGE)

        quota_key = await reserve_writing_quota(user, WRITING_MOCK_QUOTA_FEATURE)
        try:
            now = datetime.now(timezone.utc)
            attempt = WritingAttempt(
                user_id=user.id,
                mode=WRITING_MODE_MOCK,
                exam_type=test.exam_type,
                test_id=test.id,
                title=test.title,
                status=WRITING_ATTEMPT_IN_PROGRESS,
                started_at=now,
                deadline_at=now + timedelta(minutes=WritingTestService.get_duration_minutes(test.exam_type)),
            )
            attempt.answers = [
                WritingAnswer(
                    order_index=item.order_index,
                    prompt_id=item.prompt_id,
                    task_type=item.prompt.task_type,
                    prompt_snapshot=build_prompt_snapshot(item.prompt),
                    content="",
                    word_count=0,
                )
                for item in test.items
            ]
            db.add(attempt)
            await db.commit()
        except IntegrityError:
            await db.rollback()
            await release_quota([quota_key])
            existing = await WritingLearnerService._find_active_attempt(db, user, WRITING_MODE_MOCK, None)
            if existing is None or existing.test_id != payload.test_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Bạn đang có một đề thi thử khác chưa hoàn thành.",
                )
            return existing.id
        except Exception:
            await db.rollback()
            await release_quota([quota_key])
            raise
        return attempt.id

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
            HTTPException: 404 when the attempt is not found; 409 when it is not an in-progress practice attempt;
                422 when the target level is invalid.
        """
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id, for_update=True)
        WritingLearnerService._ensure_in_progress(attempt)
        if attempt.mode != WRITING_MODE_PRACTICE:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Chỉ bài luyện tập mới có band mục tiêu.")
        ensure_target_level(attempt.exam_type, target_level)
        attempt.target_level = target_level
        await db.commit()
        return await WritingLearnerService.get_attempt(db, user, attempt_id)

    @staticmethod
    async def get_practice_guide(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        target_level: str,
        model: Optional[str],
        temperature: float,
    ) -> WritingPromptGuide:
        """
        Return the cached guide of a practice attempt prompt for a target level, generating and caching it with AI
        when no complete guide exists.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Practice attempt identifier.
            target_level: Target level.
            model: Gemini model override.
            temperature: Sampling temperature.

        Returns:
            A complete guide.

        Raises:
            HTTPException: 404 when the attempt is not found; 409 when it is not a practice attempt or its prompt
                was removed; 422 when the target level is invalid.
            WritingImageFetchError: When the prompt image cannot be downloaded.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
        """
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id)
        if attempt.mode != WRITING_MODE_PRACTICE or attempt.prompt_id is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Gợi ý chỉ có ở bài luyện tập của câu hỏi còn tồn tại.",
            )
        ensure_target_level(attempt.exam_type, target_level)
        answer = attempt.answers[0]
        return await ensure_prompt_guide(
            db=db,
            prompt_id=attempt.prompt_id,
            exam_type=attempt.exam_type,
            task_type=answer.task_type,
            snapshot=answer.prompt_snapshot,
            target_level=target_level,
            model=model,
            temperature=temperature,
        )

    @staticmethod
    def _ensure_before_deadline(attempt: WritingAttempt) -> None:
        """
        Ensure a mock attempt is still within its deadline plus grace period.

        Parameters:
            attempt: Writing attempt.

        Raises:
            HTTPException: 409 when the deadline and grace period have passed.
        """
        if attempt.deadline_at is not None and attempt.deadline_at < WritingLearnerService._expiry_cutoff():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DEADLINE_PASSED_MESSAGE)

    @staticmethod
    def _find_answer(attempt: WritingAttempt, order_index: int) -> WritingAnswer:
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
    async def save_answer(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        order_index: int,
        content: str,
    ) -> WritingAnswer:
        """
        Save the server draft of one answer; available to Pro learners only.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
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
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id, for_update=True)
        WritingLearnerService._ensure_in_progress(attempt)
        WritingLearnerService._ensure_before_deadline(attempt)
        answer = WritingLearnerService._find_answer(attempt, order_index)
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
        answers: list[SubmitAnswerItem],
    ) -> WritingAttempt:
        """
        Submit an attempt with the final content of its answers and enqueue its grading; a practice submission
        consumes one practice quota.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.
            answers: Final content per answer; answers not listed keep their server content.

        Returns:
            The submitted attempt with answers loaded.

        Raises:
            HTTPException: 404 when the attempt or an answer is not found; 409 when the attempt is closed or past
                its deadline; 422 when every answer is empty; 429 when the practice quota is exhausted.
            RuntimeError: When the grading queue is not initialized.
        """
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id, for_update=True)
        WritingLearnerService._ensure_in_progress(attempt)
        WritingLearnerService._ensure_before_deadline(attempt)
        now = datetime.now(timezone.utc)
        for item in answers:
            answer = WritingLearnerService._find_answer(attempt, item.order_index)
            answer.content = item.content
            answer.word_count = count_words(item.content)
            answer.saved_at = now
        if all(answer.word_count == 0 for answer in attempt.answers):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Bài làm đang trống. Hãy viết trước khi nộp.",
            )

        quota_keys: list[str] = []
        if attempt.mode == WRITING_MODE_PRACTICE:
            quota_keys.append(await reserve_writing_quota(user, WRITING_PRACTICE_QUOTA_FEATURE))
        attempt.status = WRITING_ATTEMPT_SUBMITTED
        attempt.submitted_at = now
        try:
            await db.commit()
        except Exception:
            await db.rollback()
            await release_quota(quota_keys)
            raise
        await enqueue_writing_evaluation(attempt.id)
        return await WritingLearnerService.get_attempt(db, user, attempt_id)

    @staticmethod
    def get_draft_feedback_limit(user: User) -> int:
        """
        Return the number of draft feedback requests allowed per practice answer for the user's tier.

        Parameters:
            user: Learner.

        Returns:
            Maximum number of draft feedback requests.
        """
        return settings.writing_draft_feedback_pro_limit if user.is_pro else settings.writing_draft_feedback_free_limit

    @staticmethod
    async def request_draft_feedback(
        db: AsyncSession,
        user: User,
        attempt_id: uuid.UUID,
        order_index: int,
        content: str,
        model: Optional[str],
        temperature: float,
    ) -> tuple[WritingDraftFeedbackAIResponse, int]:
        """
        Reserve one draft feedback request of a practice answer, ask AI for next-step suggestions on the draft, and
        return the reservation when AI fails.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Practice attempt identifier.
            order_index: 1-based answer index.
            content: Current draft sent by the client.
            model: Gemini model override.
            temperature: Sampling temperature.

        Returns:
            A tuple of (AI feedback, remaining requests for the answer).

        Raises:
            HTTPException: 404 when the attempt or answer is not found; 409 when it is not an in-progress practice
                attempt; 422 when the draft is shorter than the configured minimum; 429 when the answer's request
                limit is reached.
            WritingImageFetchError: When the prompt image cannot be downloaded.
            AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI fails.
        """
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id)
        WritingLearnerService._ensure_in_progress(attempt)
        if attempt.mode != WRITING_MODE_PRACTICE or attempt.target_level is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Chỉ bài luyện tập mới xin gợi ý được.")
        answer = WritingLearnerService._find_answer(attempt, order_index)
        word_count = count_words(content)
        if word_count < settings.writing_draft_feedback_min_words:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Hãy viết ít nhất {settings.writing_draft_feedback_min_words} từ rồi xin gợi ý.",
            )

        limit = WritingLearnerService.get_draft_feedback_limit(user)
        reserved = (
            await db.execute(
                update(WritingAnswer)
                .where(WritingAnswer.id == answer.id, WritingAnswer.hint_count < limit)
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

        snapshot = answer.prompt_snapshot
        try:
            image_url = snapshot.get("image_url")
            feedback = await AIWritingGraderService.give_draft_feedback(
                task_type=answer.task_type,
                prompt_text=snapshot["prompt_text"],
                required_words=snapshot.get("required_words"),
                image=await fetch_writing_image(image_url) if image_url else None,
                draft_text=content,
                word_count=word_count,
                min_words=settings.writing_task_min_words.get(answer.task_type),
                target_level_label=format_target_level(attempt.exam_type, attempt.target_level),
                model=model,
                temperature=temperature,
            )
        except Exception:
            await db.execute(
                update(WritingAnswer)
                .where(WritingAnswer.id == answer.id, WritingAnswer.hint_count > 0)
                .values(hint_count=WritingAnswer.hint_count - 1)
            )
            await db.commit()
            raise
        return feedback, limit - reserved

    @staticmethod
    async def regrade_attempt(db: AsyncSession, user: User, attempt_id: uuid.UUID) -> WritingAttempt:
        """
        Reset a failed attempt to submitted with a fresh retry budget and enqueue its grading without quota.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.

        Returns:
            The attempt with answers loaded.

        Raises:
            HTTPException: 404 when the attempt is not found; 409 when its grading has not failed.
            RuntimeError: When the grading queue is not initialized.
        """
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id, for_update=True)
        if attempt.status != WRITING_ATTEMPT_FAILED:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Chỉ chấm lại được bài chấm lỗi.")
        attempt.status = WRITING_ATTEMPT_SUBMITTED
        attempt.evaluation_attempts = 0
        attempt.evaluation_error = None
        await db.commit()
        await enqueue_writing_evaluation(attempt.id)
        return await WritingLearnerService.get_attempt(db, user, attempt_id)

    @staticmethod
    async def abandon_attempt(db: AsyncSession, user: User, attempt_id: uuid.UUID) -> None:
        """
        Abandon an in-progress attempt without refunding quota.

        Parameters:
            db: Database session.
            user: Learner.
            attempt_id: Attempt identifier.

        Raises:
            HTTPException: 404 when the attempt is not found; 409 when it is not in progress.
        """
        attempt = await WritingLearnerService.get_attempt(db, user, attempt_id, for_update=True)
        WritingLearnerService._ensure_in_progress(attempt)
        attempt.status = WRITING_ATTEMPT_ABANDONED
        await db.commit()

    @staticmethod
    async def list_attempts(
        db: AsyncSession,
        user: User,
        exam_type: Optional[str],
        mode: Optional[str],
        attempt_status: Optional[str],
        date_from: Optional[datetime],
        date_to: Optional[datetime],
        search: Optional[str],
        page: int,
        limit: int,
    ) -> tuple[list[WritingAttempt], int, dict[str, int]]:
        """
        List the learner's attempts, excluding abandoned ones unless requested, with counts per mode.

        Parameters:
            db: Database session.
            user: Learner.
            exam_type: Exam type filter.
            mode: Mode filter.
            attempt_status: Status filter; None lists every status except abandoned.
            date_from: Inclusive lower bound of the start time.
            date_to: Exclusive upper bound of the start time.
            search: Case-insensitive substring of the title.
            page: 1-based page number.
            limit: Page size.

        Returns:
            A tuple of (attempts with answers loaded, most recently updated first; total matching attempts;
            counts {"total", "practice", "mock"} matching every filter except mode).
        """
        await WritingLearnerService.expire_overdue_attempts(db, user.id)
        filters: list[Any] = [WritingAttempt.user_id == user.id]
        if attempt_status:
            filters.append(WritingAttempt.status == attempt_status)
        else:
            filters.append(WritingAttempt.status != WRITING_ATTEMPT_ABANDONED)
        if exam_type:
            filters.append(WritingAttempt.exam_type == exam_type)
        if date_from:
            filters.append(WritingAttempt.started_at >= date_from)
        if date_to:
            filters.append(WritingAttempt.started_at < date_to)
        if search and search.strip():
            filters.append(WritingAttempt.title.ilike(f"%{search.strip()}%"))

        stats_row = (
            await db.execute(
                select(
                    func.count(WritingAttempt.id),
                    func.count(case((WritingAttempt.mode == WRITING_MODE_PRACTICE, 1))),
                    func.count(case((WritingAttempt.mode == WRITING_MODE_MOCK, 1))),
                ).where(*filters)
            )
        ).one()
        stats = {"total": int(stats_row[0]), "practice": int(stats_row[1]), "mock": int(stats_row[2])}

        if mode:
            filters.append(WritingAttempt.mode == mode)
        total = (await db.execute(select(func.count(WritingAttempt.id)).where(*filters))).scalar_one()
        stmt = (
            select(WritingAttempt)
            .options(selectinload(WritingAttempt.answers))
            .where(and_(*filters))
            .order_by(WritingAttempt.updated_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        attempts = list((await db.execute(stmt)).scalars().all())
        return attempts, total, stats

    @staticmethod
    async def list_continue_attempts(db: AsyncSession, user: User, limit: int) -> list[WritingAttempt]:
        """
        List the learner's most recently updated in-progress or submitted attempts.

        Parameters:
            db: Database session.
            user: Learner.
            limit: Maximum number of attempts.

        Returns:
            Attempts with answers loaded, most recently updated first.
        """
        await WritingLearnerService.expire_overdue_attempts(db, user.id)
        stmt = (
            select(WritingAttempt)
            .options(selectinload(WritingAttempt.answers))
            .where(
                WritingAttempt.user_id == user.id,
                WritingAttempt.status.in_((WRITING_ATTEMPT_IN_PROGRESS, *WRITING_ATTEMPT_SUBMITTED_STATUSES)),
            )
            .order_by(WritingAttempt.updated_at.desc())
            .limit(limit)
        )
        return list((await db.execute(stmt)).scalars().all())
