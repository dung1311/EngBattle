from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.battle import (
    BattleExamResponse,
    SubmitSentenceRequest,
    BattleProgressResponse,
    BattleResultResponse,
    BattleHistoryListResponse,
)
from .services import BattleService

battle_router = APIRouter(prefix="/rooms/{room_code}/battle", tags=["Battle & AI Evaluation"])
battle_history_router = APIRouter(prefix="/battles", tags=["Battle History"])

@battle_router.get("/exam", response_model=BattleExamResponse)
async def get_battle_exam(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BattleExamResponse:
    """Retrieve full passage context and ordered sentences once match begins."""
    return await BattleService.get_battle_exam(db, current_user, room_code)

@battle_router.post("/submit-sentence")
async def submit_sentence(
    room_code: str,
    payload: SubmitSentenceRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """
    Submit player translation for sentence k.
    Triggers AI Evaluation automatically when all participants submit their final sentence.
    """
    return await BattleService.submit_sentence(db, current_user, room_code, payload)

@battle_router.get("/progress", response_model=BattleProgressResponse)
async def get_battle_progress(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BattleProgressResponse:
    """Fetch real-time translation progress of all participants in the room."""
    return await BattleService.get_progress(db, current_user, room_code)

@battle_router.get("/result", response_model=BattleResultResponse)
async def get_battle_result(
    room_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BattleResultResponse:
    """
    Retrieve comprehensive AI evaluation results across 4 dimensions:
    Accuracy, Grammar, Vocabulary, and Naturalness.
    """
    return await BattleService.get_results(db, current_user, room_code)


@battle_history_router.get("/history", response_model=BattleHistoryListResponse)
async def get_battle_history(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    filter: str | None = Query(default="all"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> BattleHistoryListResponse:
    """Retrieve paginated battle history for the authenticated user."""
    return await BattleService.get_battle_history(
        db=db,
        user=current_user,
        page=page,
        limit=limit,
        result_filter=filter,
    )
