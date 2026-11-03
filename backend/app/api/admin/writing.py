import logging
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.call_log import ai_usage_scope
from app.ai.config import DEFAULT_TEMPERATURE_GEN
from app.ai.key_pool import gemini_key_pool
from app.ai.services import AISettingsService, AIWritingGuideGeneratorService, WritingImageFetchError
from app.api.writing.admin_attempt_services import WritingAdminAttemptService
from app.api.writing.services import (
    WritingPromptService,
    WritingTestService,
    WritingTopicService,
    ensure_target_level,
    get_writing_target_levels,
)
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_STATUS_PATTERN,
    WRITING_EXAM_TYPES,
    WRITING_EXAM_TYPE_PATTERN,
    WRITING_MODE_PATTERN,
    WRITING_MODE_PRACTICE,
    WRITING_TASK_TYPE_PATTERN,
    WRITING_TEST_STRUCTURE,
)
from app.core.database import get_db
from app.core.limiter import limiter
from app.core.permissions import require_admin
from app.models.user import User
from app.models.writing import WritingAttempt, WritingPrompt, WritingTest, WritingTopic
from app.schemas.writing import (
    AdminWritingPromptDetail,
    AdminWritingPromptItem,
    AdminWritingPromptListResponse,
    AdminWritingTestDetail,
    AdminWritingTestItem,
    AdminWritingTestListResponse,
    AdminWritingTestSlot,
    CreateWritingPromptPayload,
    CreateWritingTestPayload,
    CreateWritingTopicPayload,
    GenerateWritingGuidePayload,
    UpdateWritingPromptPayload,
    UpdateWritingPromptPublishPayload,
    UpdateWritingTestPayload,
    UpdateWritingTestPublishPayload,
    UpdateWritingTopicPayload,
    WritingGuidePayload,
    WritingImageUploadSignatureResponse,
    WritingTargetLevelsResponse,
    WritingTopicItem,
    WritingTopicRef,
)
from app.schemas.writing_admin_attempt import (
    AdminRegradeFailedResponse,
    AdminWritingAnswerDetail,
    AdminWritingAttemptCounters,
    AdminWritingAttemptDetail,
    AdminWritingAttemptItem,
    AdminWritingAttemptListResponse,
    AdminWritingAttemptUser,
    ToeicLevelRule,
)
from app.schemas.writing_attempt import WritingAnswerFullResult, WritingPromptSnapshot
from app.schemas.ai_task import AITaskResponse
from app.services.ai_tasks import AI_TASK_KIND_ADMIN_WRITING_GUIDE, submit_ai_task
from app.services.cloudinary import build_writing_image_upload_signature

logger = logging.getLogger("engbattle.api.admin.writing")

admin_writing_router = APIRouter(prefix="/v1/admin/writing", tags=["Admin Writing"])

AI_GUIDE_FAILED_MESSAGE = "Sinh gợi ý bằng AI thất bại. Vui lòng thử lại sau."
AI_GUIDE_IMAGE_FAILED_MESSAGE = "Không tải được ảnh của đề để gửi cho AI. Vui lòng kiểm tra ảnh rồi thử lại."


def _build_topic_item(topic: WritingTopic, prompt_count: int) -> WritingTopicItem:
    """
    Map a writing topic and its prompt count to the topic response schema.

    Parameters:
        topic: Writing topic entity.
        prompt_count: Number of non-deleted prompts using the topic.

    Returns:
        WritingTopicItem response.
    """
    return WritingTopicItem(
        id=topic.id,
        exam_type=topic.exam_type,
        slug=topic.slug,
        name=topic.name,
        prompt_count=prompt_count,
        created_at=topic.created_at,
    )


def _build_prompt_item(prompt: WritingPrompt, test_count: int) -> AdminWritingPromptItem:
    """
    Map a writing prompt with its topic and guides loaded to the admin table item schema.

    Parameters:
        prompt: Writing prompt entity with topic and guides loaded.
        test_count: Number of non-deleted mock tests containing the prompt.

    Returns:
        AdminWritingPromptItem including the content still missing for publishing.
    """
    return AdminWritingPromptItem(
        id=prompt.id,
        exam_type=prompt.exam_type,
        task_type=prompt.task_type,
        topic=WritingTopicRef.model_validate(prompt.topic),
        title=prompt.title,
        image_url=prompt.image_url,
        is_published=prompt.is_published,
        complete_levels=WritingPromptService.complete_levels(prompt),
        missing_publish_fields=WritingPromptService.missing_publish_fields(prompt),
        test_count=test_count,
        created_at=prompt.created_at,
        updated_at=prompt.updated_at,
    )


def _build_prompt_detail(prompt: WritingPrompt, test_count: int) -> AdminWritingPromptDetail:
    """
    Map a writing prompt with its topic and guides loaded to the admin editor detail schema.

    Parameters:
        prompt: Writing prompt entity with topic and guides loaded.
        test_count: Number of non-deleted mock tests containing the prompt.

    Returns:
        AdminWritingPromptDetail with the full prompt content and guides in configured level order.
    """
    level_order = {level: index for index, level in enumerate(get_writing_target_levels(prompt.exam_type))}
    guides = sorted(prompt.guides, key=lambda g: level_order.get(g.target_level, len(level_order)))
    return AdminWritingPromptDetail(
        **_build_prompt_item(prompt, test_count).model_dump(),
        prompt_text=prompt.prompt_text,
        required_words=prompt.required_words,
        guides=[WritingGuidePayload.model_validate(g, from_attributes=True) for g in guides],
    )


async def _prompt_test_count(db: AsyncSession, prompt: WritingPrompt) -> int:
    """
    Count the non-deleted mock tests containing one prompt.

    Parameters:
        db: Database session.
        prompt: Writing prompt entity.

    Returns:
        Number of non-deleted mock tests containing the prompt.
    """
    counts = await WritingPromptService.count_tests_by_prompt(db, [prompt.id])
    return counts[prompt.id]


def _build_test_item(test: WritingTest, filled_slots: int) -> AdminWritingTestItem:
    """
    Map a mock test and its filled slot count to the admin table item schema.

    Parameters:
        test: Writing test entity.
        filled_slots: Number of slots with an assigned prompt.

    Returns:
        AdminWritingTestItem with the slot totals and duration of the exam type.
    """
    return AdminWritingTestItem(
        id=test.id,
        exam_type=test.exam_type,
        title=test.title,
        is_published=test.is_published,
        filled_slots=filled_slots,
        total_slots=len(WRITING_TEST_STRUCTURE[test.exam_type]),
        duration_minutes=WritingTestService.get_duration_minutes(test.exam_type),
        created_at=test.created_at,
        updated_at=test.updated_at,
    )


async def _build_test_detail(db: AsyncSession, test: WritingTest) -> AdminWritingTestDetail:
    """
    Map a mock test with items, prompts and topics loaded to the admin detail schema with every slot.

    Parameters:
        db: Database session.
        test: Writing test entity with items, prompts and topics loaded.

    Returns:
        AdminWritingTestDetail listing every slot of the exam structure, empty slots with prompt None.
    """
    items_by_order = {item.order_index: item for item in test.items}
    test_counts = await WritingPromptService.count_tests_by_prompt(db, [item.prompt_id for item in test.items])
    slots: list[AdminWritingTestSlot] = []
    for index, task_type in enumerate(WRITING_TEST_STRUCTURE[test.exam_type], start=1):
        item = items_by_order.get(index)
        slots.append(
            AdminWritingTestSlot(
                order_index=index,
                task_type=task_type,
                prompt=_build_prompt_item(item.prompt, test_counts[item.prompt_id]) if item else None,
            )
        )
    return AdminWritingTestDetail(**_build_test_item(test, len(test.items)).model_dump(), slots=slots)


@admin_writing_router.post("/images/signature", response_model=WritingImageUploadSignatureResponse)
async def create_writing_image_upload_signature(
    admin: User = Depends(require_admin()),
) -> WritingImageUploadSignatureResponse:
    """
    Issue signed parameters for a direct browser upload of one writing prompt image to Cloudinary.

    Raises:
        HTTPException: 503 when Cloudinary credentials are not configured.
    """
    return WritingImageUploadSignatureResponse(**build_writing_image_upload_signature())


@admin_writing_router.get("/target-levels", response_model=WritingTargetLevelsResponse)
async def list_writing_target_levels(
    admin: User = Depends(require_admin()),
) -> WritingTargetLevelsResponse:
    """Return the configured target levels of every exam type."""
    return WritingTargetLevelsResponse(
        levels={exam_type: get_writing_target_levels(exam_type) for exam_type in WRITING_EXAM_TYPES}
    )


@admin_writing_router.post(
    "/prompts/ai-guide", response_model=AITaskResponse, status_code=status.HTTP_202_ACCEPTED
)
@limiter.limit(settings.rate_limit_ai_writing_guide)
async def generate_writing_prompt_guide(
    request: Request,
    payload: GenerateWritingGuidePayload,
    admin: User = Depends(require_admin()),
) -> AITaskResponse:
    """
    Submit an AI task generating hints and a sample answer of a writing prompt for one target level without saving
    them; the task result is a WritingGuidePayload.

    Raises:
        HTTPException: 422 when task-type rules or the target level fail.
    """
    WritingPromptService.validate_task_rules(
        payload.exam_type, payload.task_type, payload.image_url, payload.required_words
    )
    ensure_target_level(payload.exam_type, payload.target_level)
    return await submit_ai_task(
        kind=AI_TASK_KIND_ADMIN_WRITING_GUIDE, owner=admin, params=payload.model_dump(mode="json")
    )


async def run_admin_writing_guide(db: AsyncSession, admin: User, params: dict[str, Any]) -> dict[str, Any]:
    """
    Generate hints and a sample answer of a writing prompt for one target level; runs in the worker as the admin
    writing guide task.

    Parameters:
        db: Database session.
        admin: Admin who submitted the task.
        params: GenerateWritingGuidePayload data.

    Returns:
        The WritingGuidePayload as JSON-compatible data.

    Raises:
        HTTPException: 502 when the prompt image cannot be downloaded.
        AINoKeyConfiguredException, AIQuotaExceededException, AIServiceException: When AI generation fails.
    """
    payload = GenerateWritingGuidePayload.model_validate(params)
    await gemini_key_pool.ensure_synced(db)
    raw_settings = await AISettingsService.get_raw_settings(db)
    await db.commit()  # Release the pooled connection before the AI call
    try:
        with ai_usage_scope(admin):
            generated = await AIWritingGuideGeneratorService.generate_guide(
                exam_type=payload.exam_type,
                task_type=payload.task_type,
                prompt_text=payload.prompt_text,
                image_url=payload.image_url,
                required_words=payload.required_words,
                target_level=payload.target_level,
                temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
            )
    except WritingImageFetchError as exc:
        logger.warning("Writing prompt image download failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=AI_GUIDE_IMAGE_FAILED_MESSAGE) from exc
    return WritingGuidePayload(target_level=payload.target_level, **generated.model_dump()).model_dump(mode="json")


@admin_writing_router.get("/topics", response_model=list[WritingTopicItem])
async def list_writing_topics(
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> list[WritingTopicItem]:
    """List writing topics with their non-deleted prompt counts, optionally filtered by exam type."""
    rows = await WritingTopicService.list_topics(db, exam_type)
    return [_build_topic_item(topic, count) for topic, count in rows]


@admin_writing_router.post("/topics", response_model=WritingTopicItem, status_code=status.HTTP_201_CREATED)
async def create_writing_topic(
    payload: CreateWritingTopicPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> WritingTopicItem:
    """
    Create a writing topic.

    Raises:
        HTTPException: 409 when the slug already exists for the exam type.
    """
    topic = await WritingTopicService.create_topic(db, payload)
    return _build_topic_item(topic, 0)


@admin_writing_router.put("/topics/{topic_id}", response_model=WritingTopicItem)
async def update_writing_topic(
    topic_id: uuid.UUID,
    payload: UpdateWritingTopicPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> WritingTopicItem:
    """
    Update the slug and name of a writing topic.

    Raises:
        HTTPException: 404 when the topic does not exist; 409 when the slug already exists for the exam type.
    """
    topic = await WritingTopicService.update_topic(db, topic_id, payload)
    prompt_count = await WritingTopicService.count_topic_prompts(db, topic.id)
    return _build_topic_item(topic, prompt_count)


@admin_writing_router.delete("/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_writing_topic(
    topic_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> None:
    """
    Delete a writing topic that no prompt references.

    Raises:
        HTTPException: 404 when the topic does not exist; 409 when any prompt references the topic.
    """
    await WritingTopicService.delete_topic(db, topic_id)


@admin_writing_router.get("/prompts", response_model=AdminWritingPromptListResponse)
async def list_writing_prompts(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    task_type: str | None = Query(default=None, pattern=WRITING_TASK_TYPE_PATTERN),
    topic_id: uuid.UUID | None = None,
    is_published: bool | None = None,
    search: str | None = Query(default=None, max_length=255),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingPromptListResponse:
    """List non-deleted writing prompts with filters, pagination and per-task-type counts, newest first."""
    prompts, total, task_type_counts = await WritingPromptService.list_prompts(
        db=db,
        page=page,
        limit=limit,
        exam_type=exam_type,
        task_type=task_type,
        topic_id=topic_id,
        is_published=is_published,
        search=search,
    )
    test_counts = await WritingPromptService.count_tests_by_prompt(db, [p.id for p in prompts])
    return AdminWritingPromptListResponse(
        total=total,
        page=page,
        limit=limit,
        task_type_counts=task_type_counts,
        items=[_build_prompt_item(p, test_counts[p.id]) for p in prompts],
    )


@admin_writing_router.post("/prompts", response_model=AdminWritingPromptDetail, status_code=status.HTTP_201_CREATED)
async def create_writing_prompt(
    payload: CreateWritingPromptPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingPromptDetail:
    """
    Create an unpublished writing prompt.

    Raises:
        HTTPException: 404 when the topic does not exist; 422 when task-type rules or topic exam type fail.
    """
    prompt = await WritingPromptService.create_prompt(db, payload, admin)
    return _build_prompt_detail(prompt, 0)


@admin_writing_router.get("/prompts/{prompt_id}", response_model=AdminWritingPromptDetail)
async def get_writing_prompt(
    prompt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingPromptDetail:
    """
    Return the full content of a non-deleted writing prompt.

    Raises:
        HTTPException: 404 when the prompt does not exist or is soft-deleted.
    """
    prompt = await WritingPromptService.get_prompt(db, prompt_id)
    return _build_prompt_detail(prompt, await _prompt_test_count(db, prompt))


@admin_writing_router.put("/prompts/{prompt_id}", response_model=AdminWritingPromptDetail)
async def update_writing_prompt(
    prompt_id: uuid.UUID,
    payload: UpdateWritingPromptPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingPromptDetail:
    """
    Replace the editable content of a writing prompt.

    Raises:
        HTTPException: 404 when the prompt or topic does not exist; 422 when validation fails or a published
            prompt would lose content required for publishing.
    """
    prompt = await WritingPromptService.update_prompt(db, prompt_id, payload)
    return _build_prompt_detail(prompt, await _prompt_test_count(db, prompt))


@admin_writing_router.patch("/prompts/{prompt_id}/publish", response_model=AdminWritingPromptItem)
async def update_writing_prompt_publish_state(
    prompt_id: uuid.UUID,
    payload: UpdateWritingPromptPublishPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingPromptItem:
    """
    Publish or unpublish a writing prompt.

    Raises:
        HTTPException: 404 when the prompt does not exist; 409 when unpublishing a prompt of a published mock
            test; 422 when publishing a prompt with missing content.
    """
    prompt = await WritingPromptService.set_published(db, prompt_id, payload.is_published)
    return _build_prompt_item(prompt, await _prompt_test_count(db, prompt))


@admin_writing_router.delete("/prompts/{prompt_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_writing_prompt(
    prompt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> None:
    """
    Soft-delete and unpublish a writing prompt and remove it from unpublished mock tests.

    Raises:
        HTTPException: 404 when the prompt does not exist or is already soft-deleted; 409 when a published mock
            test contains the prompt.
    """
    await WritingPromptService.soft_delete_prompt(db, prompt_id)


@admin_writing_router.get("/tests", response_model=AdminWritingTestListResponse)
async def list_writing_tests(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    is_published: bool | None = None,
    search: str | None = Query(default=None, max_length=255),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingTestListResponse:
    """List non-deleted mock tests with filters, pagination and filled slot counts, newest first."""
    rows, total = await WritingTestService.list_tests(
        db=db,
        page=page,
        limit=limit,
        exam_type=exam_type,
        is_published=is_published,
        search=search,
    )
    return AdminWritingTestListResponse(
        total=total,
        page=page,
        limit=limit,
        items=[_build_test_item(test, filled) for test, filled in rows],
    )


@admin_writing_router.post("/tests", response_model=AdminWritingTestDetail, status_code=status.HTTP_201_CREATED)
async def create_writing_test(
    payload: CreateWritingTestPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingTestDetail:
    """
    Create an unpublished mock test with optional partial slot assignments.

    Raises:
        HTTPException: 422 when a slot assignment is invalid.
    """
    test = await WritingTestService.create_test(db, payload, admin)
    return await _build_test_detail(db, test)


@admin_writing_router.get("/tests/{test_id}", response_model=AdminWritingTestDetail)
async def get_writing_test(
    test_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingTestDetail:
    """
    Return a non-deleted mock test with every slot of its exam structure.

    Raises:
        HTTPException: 404 when the test does not exist or is soft-deleted.
    """
    test = await WritingTestService.get_test(db, test_id)
    return await _build_test_detail(db, test)


@admin_writing_router.put("/tests/{test_id}", response_model=AdminWritingTestDetail)
async def update_writing_test(
    test_id: uuid.UUID,
    payload: UpdateWritingTestPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingTestDetail:
    """
    Update the title and slot assignments of a mock test; a published test accepts only title changes.

    Raises:
        HTTPException: 404 when the test does not exist; 409 when slot assignments of a published test change;
            422 when a slot assignment is invalid.
    """
    test = await WritingTestService.update_test(db, test_id, payload)
    return await _build_test_detail(db, test)


@admin_writing_router.patch("/tests/{test_id}/publish", response_model=AdminWritingTestDetail)
async def update_writing_test_publish_state(
    test_id: uuid.UUID,
    payload: UpdateWritingTestPublishPayload,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingTestDetail:
    """
    Publish or unpublish a mock test.

    Raises:
        HTTPException: 404 when the test does not exist; 422 when publishing a test with empty or invalid slots.
    """
    test = await WritingTestService.set_published(db, test_id, payload.is_published)
    return await _build_test_detail(db, test)


@admin_writing_router.delete("/tests/{test_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_writing_test(
    test_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> None:
    """
    Soft-delete an unpublished mock test.

    Raises:
        HTTPException: 404 when the test does not exist; 409 when the test is published.
    """
    await WritingTestService.soft_delete_test(db, test_id)



def _build_attempt_item(attempt: WritingAttempt, user: User) -> AdminWritingAttemptItem:
    """
    Map an attempt with answers loaded and its learner to the admin table item schema.

    Parameters:
        attempt: Writing attempt entity with answers loaded.
        user: Learner owning the attempt.

    Returns:
        AdminWritingAttemptItem.
    """
    first_answer = attempt.answers[0] if attempt.answers else None
    return AdminWritingAttemptItem(
        id=attempt.id,
        user=AdminWritingAttemptUser(id=user.id, email=user.email, display_name=user.display_name),
        mode=attempt.mode,
        exam_type=attempt.exam_type,
        title=attempt.title,
        status=attempt.status,
        target_level=attempt.target_level,
        overall_score=float(attempt.overall_score) if attempt.overall_score is not None else None,
        max_score=(
            float(first_answer.max_score)
            if attempt.mode == WRITING_MODE_PRACTICE and first_answer and first_answer.max_score is not None
            else None
        ),
        evaluation_attempts=attempt.evaluation_attempts,
        evaluation_error=attempt.evaluation_error,
        total_words=sum(a.word_count for a in attempt.answers),
        started_at=attempt.started_at,
        submitted_at=attempt.submitted_at,
        graded_at=attempt.graded_at,
        updated_at=attempt.updated_at,
    )


def _build_attempt_detail(attempt: WritingAttempt, user: User) -> AdminWritingAttemptDetail:
    """
    Map an attempt with answers loaded and its learner to the admin detail schema.

    Parameters:
        attempt: Writing attempt entity with answers loaded.
        user: Learner owning the attempt.

    Returns:
        AdminWritingAttemptDetail with every answer and its grading result.
    """
    return AdminWritingAttemptDetail(
        **_build_attempt_item(attempt, user).model_dump(),
        feedback_level=attempt.feedback_level,
        answers=[
            AdminWritingAnswerDetail(
                order_index=a.order_index,
                task_type=a.task_type,
                prompt=WritingPromptSnapshot.model_validate(a.prompt_snapshot),
                content=a.content,
                word_count=a.word_count,
                score=float(a.score) if a.score is not None else None,
                max_score=float(a.max_score) if a.max_score is not None else None,
                hint_count=a.hint_count,
                result=WritingAnswerFullResult.model_validate(a.ai_result) if a.ai_result else None,
            )
            for a in attempt.answers
        ],
    )


@admin_writing_router.get("/attempts", response_model=AdminWritingAttemptListResponse)
async def list_writing_attempts(
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    mode: str | None = Query(default=None, pattern=WRITING_MODE_PATTERN),
    attempt_status: str | None = Query(default=None, alias="status", pattern=WRITING_ATTEMPT_STATUS_PATTERN),
    search: str | None = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.admin_max_page_size),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingAttemptListResponse:
    """List learner attempts with filters, pagination and grading counters of the exam type."""
    rows, total, counters = await WritingAdminAttemptService.list_attempts(
        db, exam_type, mode, attempt_status, search, page, limit
    )
    return AdminWritingAttemptListResponse(
        total=total,
        page=page,
        limit=limit,
        counters=AdminWritingAttemptCounters(**counters),
        items=[_build_attempt_item(attempt, user) for attempt, user in rows],
    )


@admin_writing_router.post("/attempts/regrade-failed", response_model=AdminRegradeFailedResponse)
async def regrade_failed_writing_attempts(
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminRegradeFailedResponse:
    """Queue every failed attempt, optionally of one exam type, for grading again."""
    queued = await WritingAdminAttemptService.regrade_failed_attempts(db, exam_type)
    return AdminRegradeFailedResponse(queued=queued)


@admin_writing_router.get("/attempts/{attempt_id}", response_model=AdminWritingAttemptDetail)
async def get_writing_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingAttemptDetail:
    """
    Return an attempt with its learner, answers, grading results and technical grading error.

    Raises:
        HTTPException: 404 when the attempt does not exist.
    """
    attempt, user = await WritingAdminAttemptService.get_attempt(db, attempt_id)
    return _build_attempt_detail(attempt, user)


@admin_writing_router.post("/attempts/{attempt_id}/regrade", response_model=AdminWritingAttemptDetail)
async def regrade_writing_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin()),
) -> AdminWritingAttemptDetail:
    """
    Queue a failed attempt for grading again with a fresh retry budget.

    Raises:
        HTTPException: 404 when the attempt does not exist; 409 when its grading has not failed.
    """
    attempt, user = await WritingAdminAttemptService.regrade_attempt(db, attempt_id)
    return _build_attempt_detail(attempt, user)


@admin_writing_router.get("/toeic-level-rules", response_model=list[ToeicLevelRule])
async def list_toeic_level_rules(
    admin: User = Depends(require_admin()),
) -> list[ToeicLevelRule]:
    """Return the configured TOEIC proficiency level rules used for estimated scaled scores, highest level first."""
    return [ToeicLevelRule(**rule) for rule in settings.writing_toeic_level_rules]
