import logging
import uuid
from fastapi import APIRouter, Depends, Query, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from redis.exceptions import RedisError
from app.ai.call_log import ai_usage_scope
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import AI_GENERATION_FAILED_MESSAGE, format_exam_topic_rejected_message
from app.core.limiter import limiter
from app.core.deps import get_current_user
from app.core.constants import EXAM_DIFFICULTY_PATTERN, EXAM_DIFFICULTY_SENTENCE_COUNTS
from app.core.permissions import release_quota, reserve_ai_exam_quota
from app.models.user import User
from app.schemas.exam import (
    ExamSummary,
    ExamDetail,
    ExamTopicSummary,
    CreateExamRequest,
)
from app.ai.key_pool import gemini_key_pool
from app.ai.services.settings_service import AISettingsService
from app.ai.services.exam_generator import AIExamGeneratorService, ExamTopicRejectedError
from .services import ExamService, exam_source_for_creator

logger = logging.getLogger("engbattle.exams")

exam_router = APIRouter(prefix="/exams", tags=["Exams & Materials"])

@exam_router.get("/topics", response_model=list[ExamTopicSummary])
async def list_exam_topics(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ExamTopicSummary]:
    """Get the distinct topics of published exams with their exam counts."""
    return await ExamService.get_topics_summary(db)

@exam_router.get("", response_model=list[ExamSummary])
@exam_router.get("/", response_model=list[ExamSummary], include_in_schema=False)
async def list_exams(
    topic: str | None = Query(default=None, description="Filter by topic"),
    difficulty: str | None = Query(default=None, description="Filter by difficulty level"),
    search: str | None = Query(default=None, description="Search by exam title"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ExamSummary]:
    """List available exams with optional filtering."""
    exams = await ExamService.get_exams(
        db=db,
        topic=topic,
        difficulty=difficulty,
        search=search,
        limit=limit,
        offset=offset,
    )
    return [ExamSummary.model_validate(e) for e in exams]

@exam_router.get("/random", response_model=ExamDetail)
async def get_random_exam(
    topic: str | None = Query(default=None, description="Target exam topic"),
    difficulty: str | None = Query(default=None, description="Target difficulty level"),
    sentence_count: int | None = Query(default=None, description="Target sentence count"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExamDetail:
    """Randomly select an exam based on desired criteria."""
    exam = await ExamService.get_random_exam(
        db=db,
        topic=topic,
        difficulty=difficulty,
        target_sentences=sentence_count,
    )
    return ExamDetail.model_validate(exam)

@exam_router.get("/{exam_id}", response_model=ExamDetail)
async def get_exam_detail(
    exam_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExamDetail:
    """Get full context passage and ordered sentences of a specific exam."""
    exam = await ExamService.get_exam_with_sentences(db, exam_id, published_only=True)
    return ExamDetail.model_validate(exam)

@exam_router.post("", response_model=ExamDetail, status_code=status.HTTP_201_CREATED)
async def create_exam(
    payload: CreateExamRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExamDetail:
    """Create a new exam passage with sentences (Admin only)."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ quản trị viên (Admin) mới có quyền tạo đề thi mới.",
        )
    exam = await ExamService.create_exam(db, payload, current_user)
    return ExamDetail.model_validate(exam)


@exam_router.post("/generate", response_model=ExamDetail, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.rate_limit_ai_generate_room)
async def generate_exam_user(
    request: Request,
    topic: str = Query(..., min_length=2, max_length=200, description="Topic for AI exam generation"),
    difficulty: str = Query(
        ...,
        pattern=EXAM_DIFFICULTY_PATTERN,
        description="Difficulty level (easy, medium, hard); determines the sentence count",
    ),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExamDetail:
    """Generate a custom exam using Gemini AI, limited by the per-tier daily AI exam quota."""
    # Reserve one AI generation from the user's daily quota
    quota_key = await reserve_ai_exam_quota(current_user)

    try:
        await gemini_key_pool.ensure_synced(db)
        raw_settings = await AISettingsService.get_raw_settings(db)
        temp_gen = float(raw_settings.get("temperature_gen", 0.7))

        with ai_usage_scope(current_user):
            generated = await AIExamGeneratorService.generate_exam(
                topic=topic.strip(),
                difficulty=difficulty,
                sentence_count=EXAM_DIFFICULTY_SENTENCE_COUNTS[difficulty],
                temperature=temp_gen,
            )

        exam = await AIExamGeneratorService.save_exam_to_db(
            db=db,
            generated=generated,
            difficulty=difficulty,
            source=exam_source_for_creator(current_user),
            creator_id=current_user.id,
        )
    except Exception as exc:
        await release_quota([quota_key])
        if isinstance(exc, (HTTPException, RedisError)):
            raise
        if isinstance(exc, ExamTopicRejectedError):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=format_exam_topic_rejected_message(exc.reason),
            ) from exc
        logger.exception("AI exam generation failed for user %s.", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=AI_GENERATION_FAILED_MESSAGE,
        ) from exc

    # Load with sentences for response serialization
    exam_with_sentences = await ExamService.get_exam_with_sentences(db, exam.id, published_only=False)
    return ExamDetail.model_validate(exam_with_sentences)

