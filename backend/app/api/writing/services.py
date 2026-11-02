import uuid
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.constants import (
    WRITING_IMAGE_TASK_TYPES,
    WRITING_PUBLISH_FIELD_IMAGE,
    WRITING_PUBLISH_FIELD_REQUIRED_WORDS,
    WRITING_REQUIRED_WORDS_COUNT,
    WRITING_REQUIRED_WORDS_TASK_TYPES,
    WRITING_EXAM_IELTS,
    WRITING_EXAM_TOEIC,
    WRITING_TASK_TYPES_BY_EXAM,
    WRITING_TEST_STRUCTURE,
)
from app.core.config import settings
from app.models.user import User
from app.models.writing import WritingPrompt, WritingPromptGuide, WritingTest, WritingTestItem, WritingTopic
from app.schemas.writing import (
    CreateWritingPromptPayload,
    CreateWritingTestPayload,
    CreateWritingTopicPayload,
    UpdateWritingPromptPayload,
    UpdateWritingTestPayload,
    UpdateWritingTopicPayload,
    WritingTestItemPayload,
    WritingGuideContent,
    WritingGuidePayload,
    WritingPromptContentPayload,
)

TOPIC_NOT_FOUND_MESSAGE = "Không tìm thấy chủ đề writing."
PROMPT_NOT_FOUND_MESSAGE = "Không tìm thấy câu hỏi writing."
TOPIC_SLUG_CONFLICT_MESSAGE = "Mã chủ đề đã tồn tại trong kỳ thi này."
TEST_NOT_FOUND_MESSAGE = "Không tìm thấy đề thi thử writing."
PUBLISH_FIELD_LABELS: dict[str, str] = {
    WRITING_PUBLISH_FIELD_IMAGE: "ảnh",
    WRITING_PUBLISH_FIELD_REQUIRED_WORDS: "từ bắt buộc",
}


def get_writing_target_levels(exam_type: str) -> list[str]:
    """
    Return the configured target levels of an exam type.

    Parameters:
        exam_type: Exam type key.

    Returns:
        Target level labels in ascending order.
    """
    levels = {
        WRITING_EXAM_IELTS: settings.writing_ielts_target_levels,
        WRITING_EXAM_TOEIC: settings.writing_toeic_target_levels,
    }
    return list(levels[exam_type])


def ensure_target_level(exam_type: str, target_level: str) -> None:
    """
    Ensure a target level is configured for an exam type.

    Parameters:
        exam_type: Exam type key.
        target_level: Target level label.

    Raises:
        HTTPException: 422 when the target level is not configured for the exam type.
    """
    levels = get_writing_target_levels(exam_type)
    if target_level not in levels:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Mức band không hợp lệ. Chỉ chấp nhận: {', '.join(levels)}.",
        )


class WritingTopicService:
    """Admin operations on writing topics."""

    @staticmethod
    async def list_topics(db: AsyncSession, exam_type: str | None) -> list[tuple[WritingTopic, int]]:
        """
        List writing topics with the number of non-deleted prompts using each topic.

        Parameters:
            db: Database session.
            exam_type: Exam type filter; None lists topics of every exam type.

        Returns:
            List of (topic, prompt_count) pairs ordered by exam type then name.
        """
        prompt_counts = (
            select(WritingPrompt.topic_id, func.count(WritingPrompt.id).label("prompt_count"))
            .where(WritingPrompt.deleted_at.is_(None))
            .group_by(WritingPrompt.topic_id)
            .subquery()
        )
        stmt = (
            select(WritingTopic, func.coalesce(prompt_counts.c.prompt_count, 0))
            .outerjoin(prompt_counts, prompt_counts.c.topic_id == WritingTopic.id)
            .order_by(WritingTopic.exam_type.asc(), WritingTopic.name.asc())
        )
        if exam_type:
            stmt = stmt.where(WritingTopic.exam_type == exam_type)
        rows = (await db.execute(stmt)).all()
        return [(topic, int(count)) for topic, count in rows]

    @staticmethod
    async def count_topic_prompts(db: AsyncSession, topic_id: uuid.UUID) -> int:
        """
        Count non-deleted prompts using a topic.

        Parameters:
            db: Database session.
            topic_id: Topic identifier.

        Returns:
            Number of non-deleted prompts referencing the topic.
        """
        stmt = select(func.count(WritingPrompt.id)).where(
            WritingPrompt.topic_id == topic_id,
            WritingPrompt.deleted_at.is_(None),
        )
        return (await db.execute(stmt)).scalar_one()

    @staticmethod
    async def get_topic_for_update(db: AsyncSession, topic_id: uuid.UUID) -> WritingTopic:
        """
        Load and row-lock a writing topic.

        Parameters:
            db: Database session.
            topic_id: Topic identifier.

        Returns:
            The locked topic.

        Raises:
            HTTPException: 404 when the topic does not exist.
        """
        stmt = select(WritingTopic).where(WritingTopic.id == topic_id).with_for_update()
        topic = (await db.execute(stmt)).scalars().first()
        if not topic:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TOPIC_NOT_FOUND_MESSAGE)
        return topic

    @staticmethod
    async def _commit_topic(db: AsyncSession, topic: WritingTopic) -> WritingTopic:
        """
        Commit pending topic changes and refresh the topic.

        Parameters:
            db: Database session.
            topic: Topic with pending changes.

        Returns:
            The refreshed topic.

        Raises:
            HTTPException: 409 when the (exam_type, slug) pair already exists.
        """
        try:
            await db.commit()
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=TOPIC_SLUG_CONFLICT_MESSAGE) from exc
        await db.refresh(topic)
        return topic

    @staticmethod
    async def create_topic(db: AsyncSession, payload: CreateWritingTopicPayload) -> WritingTopic:
        """
        Create a writing topic.

        Parameters:
            db: Database session.
            payload: Topic exam type, slug and name.

        Returns:
            The created topic.

        Raises:
            HTTPException: 409 when the slug already exists for the exam type.
        """
        topic = WritingTopic(exam_type=payload.exam_type, slug=payload.slug, name=payload.name)
        db.add(topic)
        return await WritingTopicService._commit_topic(db, topic)

    @staticmethod
    async def update_topic(
        db: AsyncSession,
        topic_id: uuid.UUID,
        payload: UpdateWritingTopicPayload,
    ) -> WritingTopic:
        """
        Update the slug and name of a writing topic.

        Parameters:
            db: Database session.
            topic_id: Topic identifier.
            payload: New slug and name.

        Returns:
            The updated topic.

        Raises:
            HTTPException: 404 when the topic does not exist; 409 when the slug already exists for the exam type.
        """
        topic = await WritingTopicService.get_topic_for_update(db, topic_id)
        topic.slug = payload.slug
        topic.name = payload.name
        return await WritingTopicService._commit_topic(db, topic)

    @staticmethod
    async def delete_topic(db: AsyncSession, topic_id: uuid.UUID) -> None:
        """
        Delete a writing topic that no prompt references, including soft-deleted prompts.

        Parameters:
            db: Database session.
            topic_id: Topic identifier.

        Raises:
            HTTPException: 404 when the topic does not exist; 409 when any prompt references the topic.
        """
        await WritingTopicService.get_topic_for_update(db, topic_id)
        stmt = select(func.count(WritingPrompt.id)).where(WritingPrompt.topic_id == topic_id)
        reference_count = (await db.execute(stmt)).scalar_one()
        if reference_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Chủ đề đang được {reference_count} câu hỏi tham chiếu (kể cả câu hỏi đã xóa) nên không thể xóa."
                ),
            )
        await db.execute(delete(WritingTopic).where(WritingTopic.id == topic_id))
        await db.commit()


class WritingPromptService:
    """Admin operations on the writing prompt bank."""

    @staticmethod
    def validate_task_rules(
        exam_type: str,
        task_type: str,
        image_url: str | None,
        required_words: list[str] | None,
    ) -> None:
        """
        Validate fields whose presence depends on the exam type and task type.

        Parameters:
            exam_type: Exam type key.
            task_type: Task type key.
            image_url: Prompt image URL or None.
            required_words: Required words or None.

        Raises:
            HTTPException: 422 when the task type does not belong to the exam type, when an image or required
                words are given for a task type that does not use them, or when the required word count is wrong.
        """
        if task_type not in WRITING_TASK_TYPES_BY_EXAM[exam_type]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Dạng câu hỏi không thuộc kỳ thi đã chọn.",
            )
        if image_url is not None and task_type not in WRITING_IMAGE_TASK_TYPES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Dạng câu hỏi này không sử dụng ảnh.",
            )
        if required_words is not None:
            if task_type not in WRITING_REQUIRED_WORDS_TASK_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Dạng câu hỏi này không sử dụng từ bắt buộc.",
                )
            if len(required_words) != WRITING_REQUIRED_WORDS_COUNT:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Cần đúng {WRITING_REQUIRED_WORDS_COUNT} từ bắt buộc.",
                )

    @staticmethod
    async def _ensure_topic_matches(db: AsyncSession, topic_id: uuid.UUID, exam_type: str) -> None:
        """
        Ensure a topic exists and belongs to the exam type.

        Parameters:
            db: Database session.
            topic_id: Topic identifier.
            exam_type: Exam type key of the prompt.

        Raises:
            HTTPException: 404 when the topic does not exist; 422 when the topic belongs to another exam type.
        """
        topic = await db.get(WritingTopic, topic_id)
        if not topic:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TOPIC_NOT_FOUND_MESSAGE)
        if topic.exam_type != exam_type:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Chủ đề không thuộc kỳ thi của câu hỏi.",
            )

    @staticmethod
    def complete_levels(prompt: WritingPrompt) -> list[str]:
        """
        List the target levels whose guide is complete.

        Parameters:
            prompt: Writing prompt with guides loaded.

        Returns:
            Complete target levels in configured order.
        """
        complete = {
            guide.target_level
            for guide in prompt.guides
            if WritingGuideContent.model_validate(guide, from_attributes=True).is_complete()
        }
        return [level for level in get_writing_target_levels(prompt.exam_type) if level in complete]

    @staticmethod
    def missing_publish_fields(prompt: WritingPrompt) -> list[str]:
        """
        List the content still missing before a prompt can be published.

        Parameters:
            prompt: Writing prompt with guides loaded.

        Returns:
            Keys of missing content among "image" and "required_words"; empty when publishable.
        """
        missing: list[str] = []
        if prompt.task_type in WRITING_IMAGE_TASK_TYPES and not prompt.image_url:
            missing.append(WRITING_PUBLISH_FIELD_IMAGE)
        if prompt.task_type in WRITING_REQUIRED_WORDS_TASK_TYPES and not prompt.required_words:
            missing.append(WRITING_PUBLISH_FIELD_REQUIRED_WORDS)
        return missing

    @staticmethod
    def _ensure_publishable(prompt: WritingPrompt) -> None:
        """
        Ensure a prompt has every content required for publishing.

        Parameters:
            prompt: Writing prompt.

        Raises:
            HTTPException: 422 listing the missing content.
        """
        missing = WritingPromptService.missing_publish_fields(prompt)
        if missing:
            labels = ", ".join(PUBLISH_FIELD_LABELS[field] for field in missing)
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Chưa thể publish câu hỏi. Còn thiếu: {labels}.",
            )

    @staticmethod
    def _apply_content(prompt: WritingPrompt, payload: WritingPromptContentPayload) -> None:
        """
        Copy editable content fields from a payload onto a prompt.

        Parameters:
            prompt: Writing prompt to modify.
            payload: Validated content payload.
        """
        prompt.topic_id = payload.topic_id
        prompt.title = payload.title
        prompt.prompt_text = payload.prompt_text
        prompt.image_url = payload.image_url
        prompt.required_words = payload.required_words
        WritingPromptService._apply_guides(prompt, payload.guides)

    @staticmethod
    def _validate_guides(exam_type: str, guides: list[WritingGuidePayload]) -> None:
        """
        Validate the target levels of prompt guides.

        Parameters:
            exam_type: Exam type key of the prompt.
            guides: Guides of the payload.

        Raises:
            HTTPException: 422 when a level is not configured for the exam type or appears twice.
        """
        seen: set[str] = set()
        for guide in guides:
            ensure_target_level(exam_type, guide.target_level)
            if guide.target_level in seen:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Mức band {guide.target_level} bị khai báo nhiều lần.",
                )
            seen.add(guide.target_level)

    @staticmethod
    def _apply_guides(prompt: WritingPrompt, guides: list[WritingGuidePayload]) -> None:
        """
        Replace the guides of a prompt, updating existing levels in place.

        Parameters:
            prompt: Writing prompt with guides loaded.
            guides: Validated guides; levels absent from the list are removed.
        """
        existing = {guide.target_level: guide for guide in prompt.guides}
        updated: list[WritingPromptGuide] = []
        for payload in guides:
            guide = existing.get(payload.target_level) or WritingPromptGuide(target_level=payload.target_level)
            guide.outline = payload.outline
            guide.vocabulary = payload.vocabulary
            guide.structures = payload.structures
            guide.sample_answer = payload.sample_answer
            updated.append(guide)
        prompt.guides = updated

    @staticmethod
    async def get_prompt(db: AsyncSession, prompt_id: uuid.UUID) -> WritingPrompt:
        """
        Load a non-deleted writing prompt with its topic.

        Parameters:
            db: Database session.
            prompt_id: Prompt identifier.

        Returns:
            The prompt with its topic loaded.

        Raises:
            HTTPException: 404 when the prompt does not exist or is soft-deleted.
        """
        stmt = (
            select(WritingPrompt)
            .options(selectinload(WritingPrompt.topic), selectinload(WritingPrompt.guides))
            .where(WritingPrompt.id == prompt_id, WritingPrompt.deleted_at.is_(None))
            .execution_options(populate_existing=True)
        )
        prompt = (await db.execute(stmt)).scalars().first()
        if not prompt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=PROMPT_NOT_FOUND_MESSAGE)
        return prompt

    @staticmethod
    async def get_prompt_for_update(db: AsyncSession, prompt_id: uuid.UUID) -> WritingPrompt:
        """
        Load and row-lock a non-deleted writing prompt.

        Parameters:
            db: Database session.
            prompt_id: Prompt identifier.

        Returns:
            The locked prompt.

        Raises:
            HTTPException: 404 when the prompt does not exist or is soft-deleted.
        """
        stmt = (
            select(WritingPrompt)
            .options(selectinload(WritingPrompt.guides))
            .where(WritingPrompt.id == prompt_id, WritingPrompt.deleted_at.is_(None))
            .with_for_update()
        )
        prompt = (await db.execute(stmt)).scalars().first()
        if not prompt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=PROMPT_NOT_FOUND_MESSAGE)
        return prompt

    @staticmethod
    async def list_prompts(
        db: AsyncSession,
        page: int,
        limit: int,
        exam_type: str | None,
        task_type: str | None,
        topic_id: uuid.UUID | None,
        is_published: bool | None,
        search: str | None,
    ) -> tuple[list[WritingPrompt], int, dict[str, int]]:
        """
        List non-deleted writing prompts for the admin table with per-task-type counts.

        Parameters:
            db: Database session.
            page: 1-based page number.
            limit: Page size.
            exam_type: Exact exam type key.
            task_type: Exact task type key.
            topic_id: Topic identifier.
            is_published: Publish state filter.
            search: Case-insensitive substring of the prompt title.

        Returns:
            A tuple of (prompts with topics loaded, newest first; total matching prompts; number of prompts per
            task type matching every filter except task_type).
        """
        filters = [WritingPrompt.deleted_at.is_(None)]
        if exam_type:
            filters.append(WritingPrompt.exam_type == exam_type)
        if topic_id:
            filters.append(WritingPrompt.topic_id == topic_id)
        if is_published is not None:
            filters.append(WritingPrompt.is_published.is_(is_published))
        if search and search.strip():
            filters.append(WritingPrompt.title.ilike(f"%{search.strip()}%"))

        count_rows = (
            await db.execute(
                select(WritingPrompt.task_type, func.count(WritingPrompt.id))
                .where(*filters)
                .group_by(WritingPrompt.task_type)
            )
        ).all()
        task_type_counts = {row_task_type: int(count) for row_task_type, count in count_rows}

        if task_type:
            filters.append(WritingPrompt.task_type == task_type)
        total = (await db.execute(select(func.count(WritingPrompt.id)).where(*filters))).scalar_one()
        stmt = (
            select(WritingPrompt)
            .options(selectinload(WritingPrompt.topic), selectinload(WritingPrompt.guides))
            .where(*filters)
            .order_by(WritingPrompt.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        prompts = list((await db.execute(stmt)).scalars().all())
        return prompts, total, task_type_counts

    @staticmethod
    async def create_prompt(
        db: AsyncSession,
        payload: CreateWritingPromptPayload,
        creator: User,
    ) -> WritingPrompt:
        """
        Create an unpublished writing prompt.

        Parameters:
            db: Database session.
            payload: Prompt exam type, task type and content.
            creator: Admin creating the prompt.

        Returns:
            The created prompt with its topic loaded.

        Raises:
            HTTPException: 404 when the topic does not exist; 422 when task-type rules, topic exam type or guide
                levels fail.
        """
        WritingPromptService.validate_task_rules(
            payload.exam_type, payload.task_type, payload.image_url, payload.required_words
        )
        await WritingPromptService._ensure_topic_matches(db, payload.topic_id, payload.exam_type)
        WritingPromptService._validate_guides(payload.exam_type, payload.guides)
        prompt = WritingPrompt(
            exam_type=payload.exam_type,
            task_type=payload.task_type,
            is_published=False,
            created_by_id=creator.id,
        )
        WritingPromptService._apply_content(prompt, payload)
        db.add(prompt)
        await db.commit()
        return await WritingPromptService.get_prompt(db, prompt.id)

    @staticmethod
    async def update_prompt(
        db: AsyncSession,
        prompt_id: uuid.UUID,
        payload: UpdateWritingPromptPayload,
    ) -> WritingPrompt:
        """
        Replace the editable content of a writing prompt; exam type and task type are immutable.

        Parameters:
            db: Database session.
            prompt_id: Prompt identifier.
            payload: New prompt content.

        Returns:
            The updated prompt with its topic loaded.

        Raises:
            HTTPException: 404 when the prompt or topic does not exist; 422 when task-type rules, topic exam type or
                guide levels fail, or when a published prompt would lose content required for publishing.
        """
        prompt = await WritingPromptService.get_prompt_for_update(db, prompt_id)
        WritingPromptService.validate_task_rules(
            prompt.exam_type, prompt.task_type, payload.image_url, payload.required_words
        )
        await WritingPromptService._ensure_topic_matches(db, payload.topic_id, prompt.exam_type)
        WritingPromptService._validate_guides(prompt.exam_type, payload.guides)
        WritingPromptService._apply_content(prompt, payload)
        if prompt.is_published:
            WritingPromptService._ensure_publishable(prompt)
        await db.commit()
        return await WritingPromptService.get_prompt(db, prompt_id)

    @staticmethod
    async def count_tests_by_prompt(db: AsyncSession, prompt_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
        """
        Count the non-deleted mock tests containing each prompt.

        Parameters:
            db: Database session.
            prompt_ids: Prompt identifiers.

        Returns:
            Mapping of prompt identifier to test count; prompts in no test map to 0.
        """
        if not prompt_ids:
            return {}
        stmt = (
            select(WritingTestItem.prompt_id, func.count(WritingTestItem.id))
            .join(WritingTest, WritingTest.id == WritingTestItem.test_id)
            .where(WritingTestItem.prompt_id.in_(prompt_ids), WritingTest.deleted_at.is_(None))
            .group_by(WritingTestItem.prompt_id)
        )
        counts = {prompt_id: int(count) for prompt_id, count in (await db.execute(stmt)).all()}
        return {prompt_id: counts.get(prompt_id, 0) for prompt_id in prompt_ids}

    @staticmethod
    async def _ensure_not_in_published_test(db: AsyncSession, prompt_id: uuid.UUID, action_label: str) -> None:
        """
        Ensure a prompt is not part of any published, non-deleted mock test.

        Parameters:
            db: Database session.
            prompt_id: Prompt identifier.
            action_label: Vietnamese verb of the blocked action used in the error message.

        Raises:
            HTTPException: 409 when a published mock test contains the prompt.
        """
        stmt = (
            select(func.count(WritingTestItem.id))
            .join(WritingTest, WritingTest.id == WritingTestItem.test_id)
            .where(
                WritingTestItem.prompt_id == prompt_id,
                WritingTest.is_published.is_(True),
                WritingTest.deleted_at.is_(None),
            )
        )
        published_test_count = (await db.execute(stmt)).scalar_one()
        if published_test_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Câu hỏi đang nằm trong {published_test_count} đề thi thử đã publish nên không thể {action_label}. "
                    "Vui lòng unpublish các đề đó trước."
                ),
            )

    @staticmethod
    async def set_published(db: AsyncSession, prompt_id: uuid.UUID, is_published: bool) -> WritingPrompt:
        """
        Publish or unpublish a writing prompt.

        Parameters:
            db: Database session.
            prompt_id: Prompt identifier.
            is_published: Target publish state.

        Returns:
            The updated prompt with its topic loaded.

        Raises:
            HTTPException: 404 when the prompt does not exist; 409 when unpublishing a prompt of a published mock
                test; 422 when publishing a prompt with missing content.
        """
        prompt = await WritingPromptService.get_prompt_for_update(db, prompt_id)
        if is_published:
            WritingPromptService._ensure_publishable(prompt)
        else:
            await WritingPromptService._ensure_not_in_published_test(db, prompt_id, "unpublish")
        prompt.is_published = is_published
        await db.commit()
        return await WritingPromptService.get_prompt(db, prompt_id)

    @staticmethod
    async def soft_delete_prompt(db: AsyncSession, prompt_id: uuid.UUID) -> None:
        """
        Soft-delete a writing prompt, unpublish it and remove it from unpublished mock tests.

        Parameters:
            db: Database session.
            prompt_id: Prompt identifier.

        Raises:
            HTTPException: 404 when the prompt does not exist or is already soft-deleted; 409 when a published mock
                test contains the prompt.
        """
        prompt = await WritingPromptService.get_prompt_for_update(db, prompt_id)
        await WritingPromptService._ensure_not_in_published_test(db, prompt_id, "xóa")
        await db.execute(delete(WritingTestItem).where(WritingTestItem.prompt_id == prompt_id))
        prompt.is_published = False
        prompt.deleted_at = datetime.now(timezone.utc)
        await db.commit()


class WritingTestService:
    """Admin operations on writing mock tests."""

    @staticmethod
    def get_duration_minutes(exam_type: str) -> int:
        """
        Return the configured mock test duration of an exam type.

        Parameters:
            exam_type: Exam type key.

        Returns:
            Duration in minutes.
        """
        durations = {
            WRITING_EXAM_IELTS: settings.writing_ielts_test_duration_minutes,
            WRITING_EXAM_TOEIC: settings.writing_toeic_test_duration_minutes,
        }
        return durations[exam_type]

    @staticmethod
    async def get_test(db: AsyncSession, test_id: uuid.UUID) -> WritingTest:
        """
        Load a non-deleted mock test with its items, prompts and prompt topics.

        Parameters:
            db: Database session.
            test_id: Test identifier.

        Returns:
            The test with items loaded in slot order.

        Raises:
            HTTPException: 404 when the test does not exist or is soft-deleted.
        """
        stmt = (
            select(WritingTest)
            .options(
                selectinload(WritingTest.items)
                .selectinload(WritingTestItem.prompt)
                .options(selectinload(WritingPrompt.topic), selectinload(WritingPrompt.guides))
            )
            .where(WritingTest.id == test_id, WritingTest.deleted_at.is_(None))
            .execution_options(populate_existing=True)
        )
        test = (await db.execute(stmt)).scalars().first()
        if not test:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEST_NOT_FOUND_MESSAGE)
        return test

    @staticmethod
    async def get_test_for_update(db: AsyncSession, test_id: uuid.UUID) -> WritingTest:
        """
        Load and row-lock a non-deleted mock test with its items.

        Parameters:
            db: Database session.
            test_id: Test identifier.

        Returns:
            The locked test.

        Raises:
            HTTPException: 404 when the test does not exist or is soft-deleted.
        """
        stmt = (
            select(WritingTest)
            .options(selectinload(WritingTest.items))
            .where(WritingTest.id == test_id, WritingTest.deleted_at.is_(None))
            .with_for_update()
        )
        test = (await db.execute(stmt)).scalars().first()
        if not test:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TEST_NOT_FOUND_MESSAGE)
        return test

    @staticmethod
    async def _validate_items(
        db: AsyncSession,
        exam_type: str,
        items: list[WritingTestItemPayload],
    ) -> dict[int, uuid.UUID]:
        """
        Validate slot assignments against the exam structure and the assigned prompts.

        Parameters:
            db: Database session.
            exam_type: Exam type key of the test.
            items: Slot assignments.

        Returns:
            Mapping of slot order index to prompt identifier.

        Raises:
            HTTPException: 422 when a slot index is outside the structure, a slot or prompt is used twice, or a
                prompt is missing, deleted, unpublished, of another exam type or of the wrong task type.
        """
        structure = WRITING_TEST_STRUCTURE[exam_type]
        assignments: dict[int, uuid.UUID] = {}
        for item in items:
            if item.order_index > len(structure):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Đề {exam_type.upper()} chỉ có {len(structure)} câu.",
                )
            if item.order_index in assignments:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Câu số {item.order_index} được gán nhiều lần.",
                )
            if item.prompt_id in assignments.values():
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Một câu hỏi không được xuất hiện hai lần trong cùng một đề.",
                )
            assignments[item.order_index] = item.prompt_id

        if not assignments:
            return assignments
        stmt = select(WritingPrompt).where(
            WritingPrompt.id.in_(list(assignments.values())),
            WritingPrompt.deleted_at.is_(None),
        )
        prompts = {p.id: p for p in (await db.execute(stmt)).scalars().all()}
        for order_index, prompt_id in assignments.items():
            prompt = prompts.get(prompt_id)
            if prompt is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Câu số {order_index}: câu hỏi không tồn tại hoặc đã bị xóa.",
                )
            if prompt.exam_type != exam_type or prompt.task_type != structure[order_index - 1]:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Câu số {order_index}: câu hỏi không đúng dạng của vị trí này.",
                )
            if not prompt.is_published:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Câu số {order_index}: chỉ được dùng câu hỏi đã publish.",
                )
        return assignments

    @staticmethod
    async def _replace_items(db: AsyncSession, test_id: uuid.UUID, assignments: dict[int, uuid.UUID]) -> None:
        """
        Replace every slot assignment of a test.

        Parameters:
            db: Database session.
            test_id: Test identifier.
            assignments: Mapping of slot order index to prompt identifier.
        """
        await db.execute(delete(WritingTestItem).where(WritingTestItem.test_id == test_id))
        for order_index, prompt_id in assignments.items():
            db.add(WritingTestItem(test_id=test_id, prompt_id=prompt_id, order_index=order_index))

    @staticmethod
    async def list_tests(
        db: AsyncSession,
        page: int,
        limit: int,
        exam_type: str | None,
        is_published: bool | None,
        search: str | None,
    ) -> tuple[list[tuple[WritingTest, int]], int]:
        """
        List non-deleted mock tests with their number of filled slots.

        Parameters:
            db: Database session.
            page: 1-based page number.
            limit: Page size.
            exam_type: Exact exam type key.
            is_published: Publish state filter.
            search: Case-insensitive substring of the test title.

        Returns:
            A tuple of (list of (test, filled_slot_count) pairs, newest first; total matching tests).
        """
        filters = [WritingTest.deleted_at.is_(None)]
        if exam_type:
            filters.append(WritingTest.exam_type == exam_type)
        if is_published is not None:
            filters.append(WritingTest.is_published.is_(is_published))
        if search and search.strip():
            filters.append(WritingTest.title.ilike(f"%{search.strip()}%"))

        total = (await db.execute(select(func.count(WritingTest.id)).where(*filters))).scalar_one()
        item_counts = (
            select(WritingTestItem.test_id, func.count(WritingTestItem.id).label("item_count"))
            .group_by(WritingTestItem.test_id)
            .subquery()
        )
        stmt = (
            select(WritingTest, func.coalesce(item_counts.c.item_count, 0))
            .outerjoin(item_counts, item_counts.c.test_id == WritingTest.id)
            .where(*filters)
            .order_by(WritingTest.created_at.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()
        return [(test, int(count)) for test, count in rows], total

    @staticmethod
    async def create_test(db: AsyncSession, payload: CreateWritingTestPayload, creator: User) -> WritingTest:
        """
        Create an unpublished mock test with optional partial slot assignments.

        Parameters:
            db: Database session.
            payload: Exam type, title and slot assignments.
            creator: Admin creating the test.

        Returns:
            The created test with items, prompts and topics loaded.

        Raises:
            HTTPException: 422 when a slot assignment is invalid.
        """
        assignments = await WritingTestService._validate_items(db, payload.exam_type, payload.items)
        test = WritingTest(
            exam_type=payload.exam_type,
            title=payload.title,
            is_published=False,
            created_by_id=creator.id,
        )
        db.add(test)
        await db.flush()
        await WritingTestService._replace_items(db, test.id, assignments)
        await db.commit()
        return await WritingTestService.get_test(db, test.id)

    @staticmethod
    async def update_test(db: AsyncSession, test_id: uuid.UUID, payload: UpdateWritingTestPayload) -> WritingTest:
        """
        Update the title and slot assignments of a mock test; a published test accepts only title changes.

        Parameters:
            db: Database session.
            test_id: Test identifier.
            payload: New title and slot assignments.

        Returns:
            The updated test with items, prompts and topics loaded.

        Raises:
            HTTPException: 404 when the test does not exist; 409 when slot assignments of a published test change;
                422 when a slot assignment is invalid.
        """
        test = await WritingTestService.get_test_for_update(db, test_id)
        current = {item.order_index: item.prompt_id for item in test.items}
        requested = {item.order_index: item.prompt_id for item in payload.items}
        test.title = payload.title
        if test.is_published:
            if requested != current or len(requested) != len(payload.items):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Đề đang được publish nên chỉ sửa được tiêu đề. Vui lòng unpublish trước khi đổi câu hỏi.",
                )
        else:
            assignments = await WritingTestService._validate_items(db, test.exam_type, payload.items)
            await WritingTestService._replace_items(db, test.id, assignments)
        await db.commit()
        return await WritingTestService.get_test(db, test_id)

    @staticmethod
    async def set_published(db: AsyncSession, test_id: uuid.UUID, is_published: bool) -> WritingTest:
        """
        Publish or unpublish a mock test.

        Parameters:
            db: Database session.
            test_id: Test identifier.
            is_published: Target publish state.

        Returns:
            The updated test with items, prompts and topics loaded.

        Raises:
            HTTPException: 404 when the test does not exist; 422 when publishing a test with empty slots or with a
                prompt that is no longer valid for its slot.
        """
        test = await WritingTestService.get_test_for_update(db, test_id)
        if is_published:
            structure = WRITING_TEST_STRUCTURE[test.exam_type]
            if len(test.items) < len(structure):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Chưa thể publish. Đề mới ghép {len(test.items)}/{len(structure)} câu.",
                )
            await WritingTestService._validate_items(
                db,
                test.exam_type,
                [WritingTestItemPayload(order_index=i.order_index, prompt_id=i.prompt_id) for i in test.items],
            )
        test.is_published = is_published
        await db.commit()
        return await WritingTestService.get_test(db, test_id)

    @staticmethod
    async def soft_delete_test(db: AsyncSession, test_id: uuid.UUID) -> None:
        """
        Soft-delete an unpublished mock test.

        Parameters:
            db: Database session.
            test_id: Test identifier.

        Raises:
            HTTPException: 404 when the test does not exist; 409 when the test is published.
        """
        test = await WritingTestService.get_test_for_update(db, test_id)
        if test.is_published:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Đề đang được publish. Vui lòng unpublish trước khi xóa.",
            )
        test.deleted_at = datetime.now(timezone.utc)
        await db.commit()
