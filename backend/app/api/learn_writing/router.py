import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.config import DEFAULT_TEMPERATURE_EVAL, DEFAULT_TEMPERATURE_GEN
from app.ai.key_pool import gemini_key_pool
from app.ai.services import AISettingsService, WritingImageFetchError
from app.api.writing.attempt_responses import attempt_detail_fields, attempt_item_fields, build_attempt_answer
from app.api.writing.attempt_services import WritingAttemptService
from app.api.writing.reveal_services import WritingRevealService
from app.core.config import settings
from app.core.constants import (
    WRITING_ATTEMPT_STATUS_PATTERN,
    WRITING_EXAM_TYPE_PATTERN,
    WRITING_MODE_PRACTICE,
    WRITING_TASK_TYPE_PATTERN,
)
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.limiter import limiter
from app.core.permissions import WRITING_PRACTICE_QUOTA_FEATURE
from app.models.user import User
from app.models.writing import WritingAttempt, WritingPrompt
from app.schemas.learn_writing import (
    DraftFeedbackPayload,
    DraftFeedbackResponse,
    LearnAttemptDetail,
    LearnAttemptItem,
    LearnAttemptListResponse,
    LearnGuideResponse,
    LearnPromptItem,
    LearnPromptListResponse,
    LearnTopicItem,
    LearnWritingMetaResponse,
    StartLearnAttemptPayload,
    UpdateAttemptLevelPayload,
)
from app.schemas.writing import WritingTopicRef
from app.schemas.writing_attempt import (
    SaveAnswerPayload,
    SubmitAttemptPayload,
    WritingAttemptAnswer,
    WritingCorrectionResult,
    WritingRewriteResponse,
    WritingSampleAnswerResponse,
)
from .services import LearnWritingService

logger = logging.getLogger("engbattle.api.learn_writing")

learn_writing_router = APIRouter(prefix="/v1/learn-writing", tags=["Learn Writing"])

GUIDE_FAILED_MESSAGE = "AI chưa soạn được gợi ý. Vui lòng thử lại sau."
GUIDE_IMAGE_FAILED_MESSAGE = "Không tải được ảnh của đề để soạn gợi ý. Vui lòng thử lại sau."
DRAFT_FEEDBACK_FAILED_MESSAGE = "AI chưa nhận xét được bản nháp. Lượt gợi ý chưa bị trừ, vui lòng thử lại sau."


def _build_prompt_item(prompt: WritingPrompt, is_done: bool) -> LearnPromptItem:
    """
    Map a published prompt with its topic loaded to the learner prompt schema.

    Parameters:
        prompt: Writing prompt entity with topic loaded.
        is_done: Whether the learner has submitted an answer to the prompt.

    Returns:
        LearnPromptItem.
    """
    return LearnPromptItem(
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


async def _build_attempt_detail(attempt: WritingAttempt, user: User) -> LearnAttemptDetail:
    """
    Map a practice attempt with answers loaded to the practice detail schema.

    Parameters:
        attempt: Practice attempt entity with answers loaded.
        user: Learner owning the attempt, used for tier-dependent limits.

    Returns:
        LearnAttemptDetail.
    """
    return LearnAttemptDetail(
        **attempt_detail_fields(attempt),
        target_level=attempt.target_level,
        draft_feedback_limit=await LearnWritingService.get_draft_feedback_limit(user),
        draft_feedback_daily_remaining=await LearnWritingService.get_draft_feedback_daily_remaining(user),
    )


def _build_attempt_item(attempt: WritingAttempt) -> LearnAttemptItem:
    """
    Map a practice attempt with answers loaded to the practice history item schema.

    Parameters:
        attempt: Practice attempt entity with answers loaded.

    Returns:
        LearnAttemptItem with the maximum score of its single answer.
    """
    first_answer = attempt.answers[0] if attempt.answers else None
    return LearnAttemptItem(
        **attempt_item_fields(attempt),
        target_level=attempt.target_level,
        max_score=(
            float(first_answer.max_score) if first_answer is not None and first_answer.max_score is not None else None
        ),
    )


@learn_writing_router.get("/meta", response_model=LearnWritingMetaResponse)
async def get_learn_writing_meta(
    current_user: User = Depends(get_current_user),
) -> LearnWritingMetaResponse:
    """Return target levels and per-task recommended time and minimum words."""
    return LearnWritingService.get_meta()


@learn_writing_router.get("/topics", response_model=list[LearnTopicItem])
async def list_learn_topics(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[LearnTopicItem]:
    """List topics of an exam type that have published prompts."""
    rows = await LearnWritingService.list_topics(db, exam_type)
    return [
        LearnTopicItem(id=topic.id, slug=topic.slug, name=topic.name, prompt_count=count)
        for topic, count in rows
    ]


@learn_writing_router.get("/prompts/suggestion", response_model=LearnPromptItem)
async def suggest_learn_prompt(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    task_type: str = Query(..., pattern=WRITING_TASK_TYPE_PATTERN),
    exclude_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnPromptItem:
    """
    Suggest a random published prompt the learner has not submitted, or any published prompt when all were submitted.

    Raises:
        HTTPException: 404 when no prompt is published for the task type; 422 when the task type does not belong
            to the exam type.
    """
    prompt = await LearnWritingService.suggest_prompt(db, current_user, exam_type, task_type, exclude_id)
    done_ids = await LearnWritingService.done_prompt_ids(db, current_user.id, [prompt.id])
    return _build_prompt_item(prompt, prompt.id in done_ids)


@learn_writing_router.get("/prompts", response_model=LearnPromptListResponse)
async def list_learn_prompts(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    task_type: str | None = Query(default=None, pattern=WRITING_TASK_TYPE_PATTERN),
    topic_id: uuid.UUID | None = None,
    search: str | None = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.writing_learner_page_size_max),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnPromptListResponse:
    """List published prompts of the prompt bank with the learner's done markers."""
    prompts, total = await LearnWritingService.list_prompts(db, exam_type, task_type, topic_id, search, page, limit)
    done_ids = await LearnWritingService.done_prompt_ids(db, current_user.id, [p.id for p in prompts])
    return LearnPromptListResponse(
        total=total,
        page=page,
        limit=limit,
        items=[_build_prompt_item(p, p.id in done_ids) for p in prompts],
    )


@learn_writing_router.post("/attempts", response_model=LearnAttemptDetail)
async def start_learn_attempt(
    payload: StartLearnAttemptPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnAttemptDetail:
    """
    Start a practice attempt on a prompt, or resume the learner's in-progress attempt of the prompt.

    Raises:
        HTTPException: 404 when the prompt is unavailable; 422 when the target level is invalid.
    """
    attempt = await LearnWritingService.start_attempt(db, current_user, payload)
    return await _build_attempt_detail(attempt, current_user)


@learn_writing_router.get("/attempts", response_model=LearnAttemptListResponse)
async def list_learn_attempts(
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    attempt_status: str | None = Query(default=None, alias="status", pattern=WRITING_ATTEMPT_STATUS_PATTERN),
    date_from: datetime | None = None,
    search: str | None = Query(default=None, max_length=255),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.writing_learner_page_size_max),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnAttemptListResponse:
    """List the learner's practice history with filters and pagination."""
    attempts, total = await WritingAttemptService.list_attempts(
        db=db,
        user=current_user,
        mode=WRITING_MODE_PRACTICE,
        exam_type=exam_type,
        attempt_status=attempt_status,
        date_from=date_from,
        search=search,
        page=page,
        limit=limit,
    )
    return LearnAttemptListResponse(
        total=total,
        page=page,
        limit=limit,
        items=[_build_attempt_item(a) for a in attempts],
    )


@learn_writing_router.get("/attempts/{attempt_id}", response_model=LearnAttemptDetail)
async def get_learn_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnAttemptDetail:
    """
    Return a practice attempt of the learner with its answers.

    Raises:
        HTTPException: 404 when the practice attempt is not found.
    """
    attempt = await WritingAttemptService.get_attempt(db, current_user, attempt_id, WRITING_MODE_PRACTICE)
    return await _build_attempt_detail(attempt, current_user)


@learn_writing_router.patch("/attempts/{attempt_id}/target-level", response_model=LearnAttemptDetail)
async def update_learn_attempt_target_level(
    attempt_id: uuid.UUID,
    payload: UpdateAttemptLevelPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnAttemptDetail:
    """
    Change the target level of an in-progress practice attempt.

    Raises:
        HTTPException: 404 when the practice attempt is not found; 409 when it is not in progress; 422 when the
            target level is invalid.
    """
    attempt = await LearnWritingService.update_target_level(db, current_user, attempt_id, payload.target_level)
    return await _build_attempt_detail(attempt, current_user)


@learn_writing_router.get("/attempts/{attempt_id}/guide", response_model=LearnGuideResponse)
@limiter.limit(settings.rate_limit_writing_learner_guide)
async def get_learn_attempt_guide(
    request: Request,
    attempt_id: uuid.UUID,
    target_level: str = Query(..., min_length=1, max_length=10),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnGuideResponse:
    """
    Return the practice hints of the attempt prompt for a target level, generating and caching them with AI when
    missing.

    Raises:
        HTTPException: 404 when the practice attempt is not found; 409 when its prompt was removed; 422 when the
            target level is invalid; 502 when the prompt image cannot be downloaded; 500 when AI generation fails.
    """
    await gemini_key_pool.ensure_synced(db)
    raw_settings = await AISettingsService.get_raw_settings(db)
    try:
        guide = await LearnWritingService.get_guide(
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
    return LearnGuideResponse(
        target_level=guide.target_level,
        outline=guide.outline,
        vocabulary=guide.vocabulary,
        structures=guide.structures,
    )


@learn_writing_router.put("/attempts/{attempt_id}/answers/{order_index}", response_model=WritingAttemptAnswer)
async def save_learn_answer(
    attempt_id: uuid.UUID,
    order_index: int,
    payload: SaveAnswerPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WritingAttemptAnswer:
    """
    Save the server draft of a practice answer; available to Pro learners only.

    Raises:
        HTTPException: 403 for non-Pro learners; 404 when the practice attempt or answer is not found; 409 when
            the attempt is closed.
    """
    answer = await WritingAttemptService.save_answer(
        db, current_user, attempt_id, WRITING_MODE_PRACTICE, order_index, payload.content
    )
    return build_attempt_answer(answer)


@learn_writing_router.post("/attempts/{attempt_id}/answers/{order_index}/feedback", response_model=DraftFeedbackResponse)
@limiter.limit(settings.rate_limit_writing_draft_feedback)
async def request_learn_draft_feedback(
    request: Request,
    attempt_id: uuid.UUID,
    order_index: int,
    payload: DraftFeedbackPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DraftFeedbackResponse:
    """
    Give AI next-step suggestions and the main errors of a practice draft, consuming one of the answer's requests
    and one of the user's daily requests.

    Raises:
        HTTPException: 404 when the practice attempt or answer is not found; 409 when it is not in progress;
            422 when the draft is too short; 429 when the request limit is reached; 502 when the prompt image cannot
            be downloaded; 500 when AI fails.
    """
    await gemini_key_pool.ensure_synced(db)
    raw_settings = await AISettingsService.get_raw_settings(db)
    try:
        feedback, hint_count, daily_remaining = await LearnWritingService.request_draft_feedback(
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
        hint_count=hint_count,
        daily_remaining=daily_remaining,
    )


@learn_writing_router.post("/attempts/{attempt_id}/submit", response_model=LearnAttemptDetail)
async def submit_learn_attempt(
    attempt_id: uuid.UUID,
    payload: SubmitAttemptPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnAttemptDetail:
    """
    Submit a practice attempt, consuming one practice quota, and queue its grading.

    Raises:
        HTTPException: 404 when the practice attempt or an answer is not found; 409 when the attempt is closed;
            422 when the answer is empty; 429 when the practice quota is exhausted.
    """
    attempt = await WritingAttemptService.submit_attempt(
        db, current_user, attempt_id, WRITING_MODE_PRACTICE, payload.answers, WRITING_PRACTICE_QUOTA_FEATURE
    )
    return await _build_attempt_detail(attempt, current_user)


@learn_writing_router.post("/attempts/{attempt_id}/regrade", response_model=LearnAttemptDetail)
@limiter.limit(settings.rate_limit_writing_regrade)
async def regrade_learn_attempt(
    request: Request,
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LearnAttemptDetail:
    """
    Queue a failed practice attempt for grading again without consuming quota.

    Raises:
        HTTPException: 404 when the practice attempt is not found; 409 when its grading has not failed.
    """
    attempt = await WritingAttemptService.regrade_attempt(db, current_user, attempt_id, WRITING_MODE_PRACTICE)
    return await _build_attempt_detail(attempt, current_user)


@learn_writing_router.post("/attempts/{attempt_id}/abandon", status_code=status.HTTP_204_NO_CONTENT)
async def abandon_learn_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """
    Abandon an in-progress practice attempt.

    Raises:
        HTTPException: 404 when the practice attempt is not found; 409 when it is not in progress.
    """
    await WritingAttemptService.abandon_attempt(db, current_user, attempt_id, WRITING_MODE_PRACTICE)


@learn_writing_router.post("/attempts/{attempt_id}/answers/{order_index}/rewrite", response_model=WritingRewriteResponse)
@limiter.limit(settings.rate_limit_writing_reveal)
async def reveal_learn_rewrite(
    request: Request,
    attempt_id: uuid.UUID,
    order_index: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WritingRewriteResponse:
    """
    Return the rewrite of a graded practice answer at the feedback level, generating it with AI on first request;
    available to Pro learners only.

    Raises:
        HTTPException: 403 for non-Pro learners; 404 when the practice attempt or answer is not found; 409 when the
            attempt is not graded, the answer is empty or a generation is running; 502 when the prompt image cannot
            be downloaded; 500 when AI fails.
    """
    return await WritingRevealService.reveal_rewrite(db, current_user, attempt_id, WRITING_MODE_PRACTICE, order_index)


@learn_writing_router.post("/attempts/{attempt_id}/answers/{order_index}/sample-answer", response_model=WritingSampleAnswerResponse)
@limiter.limit(settings.rate_limit_writing_reveal)
async def reveal_learn_sample_answer(
    request: Request,
    attempt_id: uuid.UUID,
    order_index: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WritingSampleAnswerResponse:
    """
    Return the sample answer of a graded practice answer prompt at the feedback level, generating it with AI when the
    prompt guide has none.

    Raises:
        HTTPException: 404 when the practice attempt or answer is not found; 409 when the attempt is not graded, the
            answer is empty, its prompt was deleted or a generation is running; 502 when the prompt image cannot be
            downloaded; 500 when AI fails.
    """
    return await WritingRevealService.reveal_sample_answer(db, current_user, attempt_id, WRITING_MODE_PRACTICE, order_index)
