import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.writing.attempt_responses import attempt_detail_fields, attempt_item_fields, build_attempt_answer
from app.api.writing.attempt_services import WritingAttemptService
from app.api.writing.reveal_services import WritingRevealService
from app.api.writing.services import WritingTestService
from app.core.config import settings
from app.core.constants import WRITING_EXAM_TYPE_PATTERN, WRITING_MODE_MOCK, WRITING_TEST_STRUCTURE
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.limiter import limiter
from app.models.user import User
from app.models.writing import WritingAttempt
from app.schemas.mock_writing import (
    StartMockAttemptPayload,
    MockAttemptDetail,
    MockAttemptItem,
    MockAttemptListResponse,
    MockTestItem,
    MockWritingMetaResponse,
)
from app.schemas.writing_attempt import (
    SaveAnswerPayload,
    SubmitAttemptPayload,
    WritingAttemptAnswer,
    WritingRewriteResponse,
    WritingSampleAnswerResponse,
)
from .services import MockWritingService

mock_writing_router = APIRouter(prefix="/v1/mock-writing", tags=["Mock Writing"])


def _build_attempt_detail(attempt: WritingAttempt) -> MockAttemptDetail:
    """
    Map a mock test attempt with answers loaded to the mock test detail schema including the current server time.

    Parameters:
        attempt: Mock test attempt entity with answers loaded.

    Returns:
        MockAttemptDetail.
    """
    return MockAttemptDetail(
        **attempt_detail_fields(attempt),
        deadline_at=attempt.deadline_at,
        server_now=datetime.now(timezone.utc),
    )


def _build_attempt_item(attempt: WritingAttempt) -> MockAttemptItem:
    """
    Map a mock test attempt with answers loaded to the mock test history item schema.

    Parameters:
        attempt: Mock test attempt entity with answers loaded.

    Returns:
        MockAttemptItem.
    """
    return MockAttemptItem(**attempt_item_fields(attempt), deadline_at=attempt.deadline_at)


@mock_writing_router.get("/meta", response_model=MockWritingMetaResponse)
async def get_mock_writing_meta(
    current_user: User = Depends(get_current_user),
) -> MockWritingMetaResponse:
    """Return the mock test duration per exam type and the submission grace period."""
    return MockWritingService.get_meta()


@mock_writing_router.get("/tests", response_model=list[MockTestItem])
async def list_mock_tests(
    exam_type: str = Query(..., pattern=WRITING_EXAM_TYPE_PATTERN),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[MockTestItem]:
    """List published mock tests of an exam type with the learner's submission count and best score per test."""
    rows = await MockWritingService.list_tests(db, current_user, exam_type)
    return [
        MockTestItem(
            id=test.id,
            exam_type=test.exam_type,
            title=test.title,
            total_slots=len(WRITING_TEST_STRUCTURE[test.exam_type]),
            duration_minutes=WritingTestService.get_duration_minutes(test.exam_type),
            attempt_count=attempt_count,
            best_score=best_score,
        )
        for test, attempt_count, best_score in rows
    ]


@mock_writing_router.post("/attempts", response_model=MockAttemptDetail)
async def start_mock_attempt(
    payload: StartMockAttemptPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MockAttemptDetail:
    """
    Start a mock test attempt, or resume the learner's in-progress attempt of the same test.

    Raises:
        HTTPException: 404 when the test is unavailable; 409 when another mock test is in progress;
            429 when the mock test quota is exhausted.
    """
    attempt = await MockWritingService.start_attempt(db, current_user, payload)
    return _build_attempt_detail(attempt)


@mock_writing_router.get("/attempts/active", response_model=Optional[MockAttemptItem])
async def get_active_mock_attempt(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Optional[MockAttemptItem]:
    """Return the learner's in-progress mock test attempt, or null when there is none."""
    attempt = await MockWritingService.get_active_attempt(db, current_user)
    return _build_attempt_item(attempt) if attempt else None


@mock_writing_router.get("/attempts", response_model=MockAttemptListResponse)
async def list_mock_attempts(
    exam_type: str | None = Query(default=None, pattern=WRITING_EXAM_TYPE_PATTERN),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=settings.writing_learner_page_size_max),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MockAttemptListResponse:
    """List the learner's mock test history with pagination."""
    attempts, total = await WritingAttemptService.list_attempts(
        db=db,
        user=current_user,
        mode=WRITING_MODE_MOCK,
        exam_type=exam_type,
        attempt_status=None,
        date_from=None,
        search=None,
        page=page,
        limit=limit,
    )
    return MockAttemptListResponse(
        total=total,
        page=page,
        limit=limit,
        items=[_build_attempt_item(a) for a in attempts],
    )


@mock_writing_router.get("/attempts/{attempt_id}", response_model=MockAttemptDetail)
async def get_mock_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MockAttemptDetail:
    """
    Return a mock test attempt of the learner with its answers, expiring it first when its deadline has passed.

    Raises:
        HTTPException: 404 when the mock test attempt is not found.
    """
    attempt = await WritingAttemptService.get_attempt(db, current_user, attempt_id, WRITING_MODE_MOCK)
    return _build_attempt_detail(attempt)


@mock_writing_router.put("/attempts/{attempt_id}/answers/{order_index}", response_model=WritingAttemptAnswer)
async def save_mock_answer(
    attempt_id: uuid.UUID,
    order_index: int,
    payload: SaveAnswerPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WritingAttemptAnswer:
    """
    Save the server draft of one mock test answer; available to Pro learners only.

    Raises:
        HTTPException: 403 for non-Pro learners; 404 when the mock test attempt or answer is not found; 409 when
            the attempt is closed or past its deadline.
    """
    answer = await WritingAttemptService.save_answer(
        db, current_user, attempt_id, WRITING_MODE_MOCK, order_index, payload.content
    )
    return build_attempt_answer(answer)


@mock_writing_router.post("/attempts/{attempt_id}/submit", response_model=MockAttemptDetail)
async def submit_mock_attempt(
    attempt_id: uuid.UUID,
    payload: SubmitAttemptPayload,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MockAttemptDetail:
    """
    Submit a mock test attempt with the final content of its answers and queue its grading.

    Raises:
        HTTPException: 404 when the mock test attempt or an answer is not found; 409 when the attempt is closed or
            past its deadline; 422 when every answer is empty.
    """
    attempt = await WritingAttemptService.submit_attempt(
        db, current_user, attempt_id, WRITING_MODE_MOCK, payload.answers, None
    )
    return _build_attempt_detail(attempt)


@mock_writing_router.post("/attempts/{attempt_id}/regrade", response_model=MockAttemptDetail)
@limiter.limit(settings.rate_limit_writing_regrade)
async def regrade_mock_attempt(
    request: Request,
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> MockAttemptDetail:
    """
    Queue a failed mock test attempt for grading again without consuming quota.

    Raises:
        HTTPException: 404 when the mock test attempt is not found; 409 when its grading has not failed.
    """
    attempt = await WritingAttemptService.regrade_attempt(db, current_user, attempt_id, WRITING_MODE_MOCK)
    return _build_attempt_detail(attempt)


@mock_writing_router.post("/attempts/{attempt_id}/abandon", status_code=status.HTTP_204_NO_CONTENT)
async def abandon_mock_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """
    Abandon an in-progress mock test attempt without refunding quota.

    Raises:
        HTTPException: 404 when the mock test attempt is not found; 409 when it is not in progress.
    """
    await WritingAttemptService.abandon_attempt(db, current_user, attempt_id, WRITING_MODE_MOCK)


@mock_writing_router.post("/attempts/{attempt_id}/answers/{order_index}/rewrite", response_model=WritingRewriteResponse)
@limiter.limit(settings.rate_limit_writing_reveal)
async def reveal_mock_rewrite(
    request: Request,
    attempt_id: uuid.UUID,
    order_index: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WritingRewriteResponse:
    """
    Return the rewrite of a graded mock test answer at the feedback level, generating it with AI on first request;
    available to Pro learners only.

    Raises:
        HTTPException: 403 for non-Pro learners; 404 when the mock test attempt or answer is not found; 409 when the
            attempt is not graded, the answer is empty or a generation is running; 502 when the prompt image cannot
            be downloaded; 500 when AI fails.
    """
    return await WritingRevealService.reveal_rewrite(db, current_user, attempt_id, WRITING_MODE_MOCK, order_index)


@mock_writing_router.post("/attempts/{attempt_id}/answers/{order_index}/sample-answer", response_model=WritingSampleAnswerResponse)
@limiter.limit(settings.rate_limit_writing_reveal)
async def reveal_mock_sample_answer(
    request: Request,
    attempt_id: uuid.UUID,
    order_index: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> WritingSampleAnswerResponse:
    """
    Return the sample answer of a graded mock test answer prompt at the feedback level, generating it with AI when the
    prompt guide has none.

    Raises:
        HTTPException: 404 when the mock test attempt or answer is not found; 409 when the attempt is not graded, the
            answer is empty, its prompt was deleted or a generation is running; 502 when the prompt image cannot be
            downloaded; 500 when AI fails.
    """
    return await WritingRevealService.reveal_sample_answer(db, current_user, attempt_id, WRITING_MODE_MOCK, order_index)
