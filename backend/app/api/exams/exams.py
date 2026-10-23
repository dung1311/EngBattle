import uuid
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.exam import (
    ExamSummary,
    ExamDetail,
    ExamTopicSummary,
    CreateExamRequest,
)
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
