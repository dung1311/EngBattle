import uuid
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.permissions import check_user_ai_exam_quota, deduct_user_ai_exam_quota
from app.models.user import User
from app.schemas.exam import (
    ExamSummary,
    ExamDetail,
    ExamTopicSummary,
    CreateExamRequest,
)
from app.ai.key_pool import gemini_key_pool
from app.ai.services.settings_service import AISettingsService
from app.ai.services.exam_generator import AIExamGeneratorService
from .services import ExamService

exam_router = APIRouter(prefix="/exams", tags=["Exams & Materials"])

@exam_router.get("/topics", response_model=list[ExamTopicSummary])
async def list_exam_topics(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ExamTopicSummary]:
    """Get all available topics with count of active exams."""
    return await ExamService.get_topics_summary(db)

@exam_router.get("", response_model=list[ExamSummary])
@exam_router.get("/", response_model=list[ExamSummary], include_in_schema=False)
async def list_exams(
    topic: str | None = Query(default=None, description="Lọc theo chủ đề"),
    difficulty: str | None = Query(default=None, description="Lọc theo độ khó (easy/medium/hard)"),
    search: str | None = Query(default=None, description="Tìm kiếm theo tiêu đề"),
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
    topic: str | None = Query(default=None, description="Chủ đề mong muốn"),
    difficulty: str | None = Query(default=None, description="Độ khó mong muốn"),
    sentence_count: int | None = Query(default=None, description="Số câu mong muốn"),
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
    exam = await ExamService.get_exam_by_id(db, exam_id)
    return ExamDetail.model_validate(exam)

@exam_router.post("", response_model=ExamDetail, status_code=status.HTTP_201_CREATED)
async def create_exam(
    payload: CreateExamRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExamDetail:
    """Create a new exam passage with sentences (Admin only)."""
    if current_user.role != "admin":
        from fastapi import HTTPException
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ quản trị viên (Admin) mới có quyền tạo đề thi mới.",
        )
    exam = await ExamService.create_exam(db, payload, current_user)
    return ExamDetail.model_validate(exam)


@exam_router.post("/generate", response_model=ExamDetail, status_code=status.HTTP_201_CREATED)
async def generate_exam_user(
    topic: str = Query(..., min_length=2, max_length=200, description="Chủ đề bài thi muốn AI tạo"),
    difficulty: str = Query(default="B2", description="Độ khó (A2, B1, B2, C1, C2)"),
    sentence_count: int = Query(default=5, ge=3, le=20, description="Số câu trong đề thi"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ExamDetail:
    """Generate a custom exam using Gemini AI (PRO users only, max 5 successful/day)."""
    # 1. Check PRO tier and daily quota (5 successful/day)
    await check_user_ai_exam_quota(current_user)

    # 2. Sync keys and AI settings
    if gemini_key_pool.key_count == 0:
        await AISettingsService.sync_key_pool_from_db(db)

    raw_settings = await AISettingsService.get_raw_settings(db)
    model_name = raw_settings.get("model_name") or None
    temp_gen = float(raw_settings.get("temperature_gen", 0.7))

    try:
        generated = await AIExamGeneratorService.generate_exam(
            topic=topic.strip(),
            difficulty=difficulty.strip(),
            sentence_count=sentence_count,
            model=model_name,
            temperature=temp_gen,
        )

        exam = await AIExamGeneratorService.save_exam_to_db(
            db=db,
            generated=generated,
            creator_id=current_user.id,
        )

        # Deduct quota ONLY after generation & save succeeds
        await deduct_user_ai_exam_quota(current_user.id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Sinh đề bằng AI thất bại: {str(e)}",
        )

    # Load with sentences for response serialization
    exam_with_sentences = await ExamService.get_exam_by_id(db, exam.id)
    return ExamDetail.model_validate(exam_with_sentences)

