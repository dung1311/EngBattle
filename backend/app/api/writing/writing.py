import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.config import DEFAULT_TEMPERATURE_EVAL, DEFAULT_TEMPERATURE_GEN
from app.ai.key_pool import gemini_key_pool
from app.ai.services import AISettingsService, WritingImageFetchError
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_FAILED,
    WRITING_ATTEMPT_STATUS_PATTERN,
    WRITING_MODE_PRACTICE,
    WRITING_EXAM_TYPE_PATTERN,
    WRITING_MODE_PATTERN,
    WRITING_TASK_TYPE_PATTERN,
    WRITING_TEST_STRUCTURE,
)
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.limiter import limiter
from app.models.user import User
from app.models.writing import WritingAnswer, WritingAttempt, WritingPrompt
from app.schemas.writing import WritingTopicRef
from app.schemas.writing_learner import (
    LearnerAnswer,
    LearnerAttemptDetail,
    LearnerAttemptItem,
    LearnerAttemptListResponse,
    LearnerAttemptStats,
    LearnerGuideResponse,
    LearnerPromptItem,
    LearnerPromptListResponse,
    LearnerTestItem,
    LearnerTopicItem,
    SaveAnswerPayload,
    StartWritingAttemptPayload,
    SubmitAttemptPayload,
    UpdateAttemptLevelPayload,
    WritingAnswerResult,
    WritingCorrectionResult,
    DraftFeedbackPayload,
    DraftFeedbackResponse,
    WritingLearnerMetaResponse,
    WritingPromptSnapshot,
)
from .learner_services import WritingLearnerService
from .services import WritingTestService

logger = logging.getLogger("engbattle.api.writing")

writing_router = APIRouter(prefix="/v1/writing", tags=["Writing"])

GUIDE_FAILED_MESSAGE = "AI chưa soạn được gợi ý. Vui lòng thử lại sau."
GUIDE_IMAGE_FAILED_MESSAGE = "Không tải được ảnh của đề để soạn gợi ý. Vui lòng thử lại sau."
GRADING_FAILED_MESSAGE = "AI chưa chấm được bài sau nhiều lần thử. Bạn có thể bấm \"Chấm lại\"."
DRAFT_FEEDBACK_FAILED_MESSAGE = "AI chưa nhận xét được bản nháp. Lượt gợi ý chưa bị trừ, vui lòng thử lại sau."


def _build_prompt_item(prompt: WritingPrompt, is_done: bool) -> LearnerPromptItem:
    """
    Map a published prompt with its topic loaded to the learner prompt schema.

    Parameters:
        prompt: Writing prompt entity with topic loaded.
        is_done: Whether the learner has submitted an answer to the prompt.

    Returns:
        LearnerPromptItem.
    """
    return LearnerPromptItem(
        id=prompt.id,
        exam_type=prompt.exam_type,
        task_type=prompt.task_type,
        title=prompt.title,
        topic=WritingTopicRef.model_validate(prompt.topic),
        prompt_text=prompt.prompt_text,
        image_url=prompt.image_url,
        required_words=prompt.required_words,
        is_done=is_done,
    )


def _build_answer(answer: WritingAnswer) -> LearnerAnswer:
    """
    Map an answer to the learner answer schema with its task timing and word requirements.

    Parameters:
        answer: Writing answer entity.

    Returns:
        LearnerAnswer.
    """
    return LearnerAnswer(
        order_index=answer.order_index,
        task_type=answer.task_type,
        prompt=WritingPromptSnapshot.model_validate(answer.prompt_snapshot),
        content=answer.content,
        word_count=answer.word_count,
        saved_at=answer.saved_at,
        recommended_minutes=settings.writing_task_recommended_minutes.get(answer.task_type),
        min_words=settings.writing_task_min_words.get(answer.task_type),
        score=float(answer.score) if answer.score is not None else None,
        max_score=float(answer.max_score) if answer.max_score is not None else None,
        result=WritingAnswerResult.model_validate(answer.ai_result) if answer.ai_result else None,
        hint_count=answer.hint_count,
    )


def _build_attempt_detail(attempt: WritingAttempt, user: User) -> LearnerAttemptDetail:
    """
    Map an attempt with answers loaded to the learner detail schema including the current server time.

    Parameters:
        attempt: Writing attempt entity with answers loaded.
        user: Learner owning the attempt, used for tier-dependent limits.

    Returns:
        LearnerAttemptDetail.
    """
    return LearnerAttemptDetail(
        id=attempt.id,
        mode=attempt.mode,
        exam_type=attempt.exam_type,
        title=attempt.title,
        target_level=attempt.target_level,
        status=attempt.status,
        started_at=attempt.started_at,
        deadline_at=attempt.deadline_at,
        submitted_at=attempt.submitted_at,
        server_now=datetime.now(timezone.utc),
        overall_score=float(attempt.overall_score) if attempt.overall_score is not None else None,
        feedback_level=attempt.feedback_level,
        evaluation_error=GRADING_FAILED_MESSAGE if attempt.status == WRITING_ATTEMPT_FAILED else None,
        graded_at=attempt.graded_at,
        draft_feedback_limit=WritingLearnerService.get_draft_feedback_limit(user),
        answers=[_build_answer(a) for a in attempt.answers],
    )


def _build_attempt_item(attempt: WritingAttempt) -> LearnerAttemptItem:
    """
    Map an attempt with answers loaded to the history item schema.

    Parameters:
        attempt: Writing attempt entity with answers loaded.

    Returns:
        LearnerAttemptItem with task types and total word count.
    """
    return LearnerAttemptItem(
        id=attempt.id,
        mode=attempt.mode,
        exam_type=attempt.exam_type,
        title=attempt.title,
        task_types=[a.task_type for a in attempt.answers],
        target_level=attempt.target_level,
        status=attempt.status,
        started_at=attempt.started_at,
        deadline_at=attempt.deadline_at,
        submitted_at=attempt.submitted_at,
        updated_at=attempt.updated_at,
        total_words=sum(a.word_count for a in attempt.answers),
        overall_score=float(attempt.overall_score) if attempt.overall_score is not None else None,
        max_score=(
            float(attempt.answers[0].max_score)
            if attempt.mode == WRITING_MODE_PRACTICE and attempt.answers and attempt.answers[0].max_score is not None
            else None
        ),
    )


@writing_router.get("/meta", response_model=WritingLearnerMetaResponse)
async def get_writing_meta(
    current_user: User = Depends(get_current_user),
) -> WritingLearnerMetaResponse:
    """Return target levels, mock test durations and per-task recommended time and minimum words."""
    return WritingLearnerService.get_meta()


@writing_router.get("/topics", response_model=list[LearnerTopicItem])
async def list_learner_topics(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[LearnerTopicItem]:
    """List topics of an exam type that have published prompts."""
    rows = await WritingLearnerService.list_topics(db, exam_type)
    return [
        LearnerTopicItem(id=topic.id, slug=topic.slug, name=topic.name, prompt_count=count)
        for topic, count in rows
    ]


@writing_router.get("/prompts/suggestion", response_model=LearnerPromptItem)
async def suggest_writing_prompt(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    task_type: str = Query(..., pattern=WRITING_TASK_TYPE_PATTERN),
    exclude_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerPromptItem:
    """
    Suggest a random published prompt the learner has not submitted, or any published prompt when all were submitted.

    Raises:
        HTTPException: 404 when no prompt is published for the task type; 422 when the task type does not belong
            to the exam type.
    """
    prompt = await WritingLearnerService.suggest_prompt(db, current_user, exam_type, task_type, exclude_id)
    done_ids = await WritingLearnerService.done_prompt_ids(db, current_user.id, [prompt.id])
    return _build_prompt_item(prompt, prompt.id in done_ids)


@writing_router.get("/prompts", response_model=LearnerPromptListResponse)
async def list_learner_prompts(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    task_type: str | None = Query(default=None, pattern=WRITING_TASK_TYPE_PATTERN),
    topic_id: uuid.UUID | None = None,
    search: str | None = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.writing_learner_page_size_max),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerPromptListResponse:
    """List published prompts of the prompt bank with the learner's done markers."""
    prompts, total = await WritingLearnerService.list_prompts(db, exam_type, task_type, topic_id, search, page, limit)
    done_ids = await WritingLearnerService.done_prompt_ids(db, current_user.id, [p.id for p in prompts])
    return LearnerPromptListResponse(
        total=total,
        page=page,
        limit=limit,
        items=[_build_prompt_item(p, p.id in done_ids) for p in prompts],
    )


@writing_router.get("/tests", response_model=list[LearnerTestItem])
async def list_learner_tests(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[LearnerTestItem]:
    """List published mock tests of an exam type with the learner's done markers."""
    rows = await WritingLearnerService.list_tests(db, current_user, exam_type)
    return [
        LearnerTestItem(
            id=test.id,
            exam_type=test.exam_type,
            title=test.title,
            total_slots=len(WRITING_TEST_STRUCTURE[test.exam_type]),
            duration_minutes=WritingTestService.get_duration_minutes(test.exam_type),
            is_done=is_done,
        )
        for test, is_done in rows
    ]


@writing_router.post("/attempts", response_model=LearnerAttemptDetail)
async def start_writing_attempt(
    payload: StartWritingAttemptPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAttemptDetail:
    """
    Start a practice or mock attempt, or resume the learner's in-progress attempt of the same prompt or test.

    Raises:
        HTTPException: 404 when the prompt or test is unavailable; 409 when another mock test is in progress;
            422 when the target level is invalid; 429 when the mock test quota is exhausted.
    """
    attempt_id = await WritingLearnerService.start_attempt(db, current_user, payload)
    attempt = await WritingLearnerService.get_attempt(db, current_user, attempt_id)
    return _build_attempt_detail(attempt, current_user)


@writing_router.get("/attempts/continue", response_model=list[LearnerAttemptItem])
async def list_continue_attempts(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[LearnerAttemptItem]:
    """List the learner's most recently updated in-progress or submitted attempts."""
    attempts = await WritingLearnerService.list_continue_attempts(db, current_user, settings.writing_continue_list_size)
    return [_build_attempt_item(a) for a in attempts]


@writing_router.get("/attempts", response_model=LearnerAttemptListResponse)
async def list_writing_attempts(
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    mode: str | None = Query(default=None, pattern=WRITING_MODE_PATTERN),
    attempt_status: str | None = Query(default=None, alias="status", pattern=WRITING_ATTEMPT_STATUS_PATTERN),
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    search: str | None = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.writing_learner_page_size_max),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAttemptListResponse:
    """List the learner's attempt history with filters, pagination and per-mode counts."""
    attempts, total, stats = await WritingLearnerService.list_attempts(
        db=db,
        user=current_user,
        exam_type=exam_type,
        mode=mode,
        attempt_status=attempt_status,
        date_from=date_from,
        date_to=date_to,
        search=search,
        page=page,
        limit=limit,
    )
    return LearnerAttemptListResponse(
        total=total,
        page=page,
        limit=limit,
        stats=LearnerAttemptStats(**stats),
        items=[_build_attempt_item(a) for a in attempts],
    )


@writing_router.get("/attempts/{attempt_id}", response_model=LearnerAttemptDetail)
async def get_writing_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAttemptDetail:
    """
    Return an attempt of the learner with its answers, expiring it first when its deadline has passed.

    Raises:
        HTTPException: 404 when the attempt is not found.
    """
    attempt = await WritingLearnerService.get_attempt(db, current_user, attempt_id)
    return _build_attempt_detail(attempt, current_user)


@writing_router.patch("/attempts/{attempt_id}/target-level", response_model=LearnerAttemptDetail)
async def update_writing_attempt_target_level(
    attempt_id: uuid.UUID,
    payload: UpdateAttemptLevelPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAttemptDetail:
    """
    Change the target level of an in-progress practice attempt.

    Raises:
        HTTPException: 404 when the attempt is not found; 409 when it is not an in-progress practice attempt;
            422 when the target level is invalid.
    """
    attempt = await WritingLearnerService.update_target_level(db, current_user, attempt_id, payload.target_level)
    return _build_attempt_detail(attempt, current_user)


@writing_router.get("/attempts/{attempt_id}/guide", response_model=LearnerGuideResponse)
@limiter.limit(settings.rate_limit_writing_learner_guide)
async def get_writing_attempt_guide(
    request: Request,
    attempt_id: uuid.UUID,
    target_level: str = Query(..., min_length=1, max_length=10),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerGuideResponse:
    """
    Return the practice hints of the attempt prompt for a target level, generating and caching them with AI when
    missing.

    Raises:
        HTTPException: 404 when the attempt is not found; 409 when it is not a practice attempt; 422 when the
            target level is invalid; 502 when the prompt image cannot be downloaded; 500 when AI generation fails.
    """
    await gemini_key_pool.ensure_synced(db)
    raw_settings = await AISettingsService.get_raw_settings(db)
    try:
        guide = await WritingLearnerService.get_practice_guide(
            db=db,
            user=current_user,
            attempt_id=attempt_id,
            target_level=target_level,
            model=raw_settings.get("model_name") or None,
            temperature=float(raw_settings.get("temperature_gen", DEFAULT_TEMPERATURE_GEN)),
        )
    except WritingImageFetchError as exc:
        logger.warning("Writing prompt image download failed for learner guide: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=GUIDE_IMAGE_FAILED_MESSAGE) from exc
    except (HTTPException, RedisError):
        raise
    except Exception as exc:
        logger.exception("Learner writing guide generation failed.")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=GUIDE_FAILED_MESSAGE) from exc
    return LearnerGuideResponse(
        target_level=guide.target_level,
        outline=guide.outline,
        vocabulary=guide.vocabulary,
        structures=guide.structures,
    )


@writing_router.put("/attempts/{attempt_id}/answers/{order_index}", response_model=LearnerAnswer)
async def save_writing_answer(
    attempt_id: uuid.UUID,
    order_index: int,
    payload: SaveAnswerPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAnswer:
    """
    Save the server draft of one answer; available to Pro learners only.

    Raises:
        HTTPException: 403 for non-Pro learners; 404 when the attempt or answer is not found; 409 when the attempt
            is closed or past its deadline.
    """
    answer = await WritingLearnerService.save_answer(db, current_user, attempt_id, order_index, payload.content)
    return _build_answer(answer)


@writing_router.post("/attempts/{attempt_id}/submit", response_model=LearnerAttemptDetail)
async def submit_writing_attempt(
    attempt_id: uuid.UUID,
    payload: SubmitAttemptPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAttemptDetail:
    """
    Submit an attempt with the final content of its answers.

    Raises:
        HTTPException: 404 when the attempt or an answer is not found; 409 when the attempt is closed or past its
            deadline; 422 when every answer is empty; 429 when the practice quota is exhausted.
    """
    attempt = await WritingLearnerService.submit_attempt(db, current_user, attempt_id, payload.answers)
    return _build_attempt_detail(attempt, current_user)


@writing_router.post("/attempts/{attempt_id}/abandon", status_code=status.HTTP_204_NO_CONTENT)
async def abandon_writing_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """
    Abandon an in-progress attempt without refunding quota.

    Raises:
        HTTPException: 404 when the attempt is not found; 409 when it is not in progress.
    """
    await WritingLearnerService.abandon_attempt(db, current_user, attempt_id)


@writing_router.post("/attempts/{attempt_id}/regrade", response_model=LearnerAttemptDetail)
@limiter.limit(settings.rate_limit_writing_regrade)
async def regrade_writing_attempt(
    request: Request,
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnerAttemptDetail:
    """
    Queue a failed attempt for grading again without consuming quota.

    Raises:
        HTTPException: 404 when the attempt is not found; 409 when its grading has not failed.
    """
    attempt = await WritingLearnerService.regrade_attempt(db, current_user, attempt_id)
    return _build_attempt_detail(attempt, current_user)


@writing_router.post("/attempts/{attempt_id}/answers/{order_index}/feedback", response_model=DraftFeedbackResponse)
@limiter.limit(settings.rate_limit_writing_draft_feedback)
async def request_writing_draft_feedback(
    request: Request,
    attempt_id: uuid.UUID,
    order_index: int,
    payload: DraftFeedbackPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DraftFeedbackResponse:
    """
    Give AI next-step suggestions and the main errors of a practice draft, consuming one of the answer's requests.

    Raises:
        HTTPException: 404 when the attempt or answer is not found; 409 when it is not an in-progress practice
            attempt; 422 when the draft is too short; 429 when the request limit is reached; 502 when the prompt
            image cannot be downloaded; 500 when AI fails.
    """
    await gemini_key_pool.ensure_synced(db)
    raw_settings = await AISettingsService.get_raw_settings(db)
    try:
        feedback, remaining = await WritingLearnerService.request_draft_feedback(
            db=db,
            user=current_user,
            attempt_id=attempt_id,
            order_index=order_index,
            content=payload.content,
            model=raw_settings.get("model_name") or None,
            temperature=float(raw_settings.get("temperature_eval", DEFAULT_TEMPERATURE_EVAL)),
        )
    except WritingImageFetchError as exc:
        logger.warning("Writing prompt image download failed for draft feedback: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=GUIDE_IMAGE_FAILED_MESSAGE) from exc
    except (HTTPException, RedisError):
        raise
    except Exception as exc:
        logger.exception("Writing draft feedback failed.")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=DRAFT_FEEDBACK_FAILED_MESSAGE) from exc
    return DraftFeedbackResponse(
        suggestions=feedback.suggestions,
        issues=[WritingCorrectionResult.model_validate(issue.model_dump()) for issue in feedback.issues],
        remaining=remaining,
        limit=WritingLearnerService.get_draft_feedback_limit(current_user),
    )
