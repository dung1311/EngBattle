import logging
from datetime import UTC, datetime, timedelta
from typing import Literal, get_args

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.models.ai_api_log import AIApiLog

logger = logging.getLogger("engbattle.ai.call_log")

AIActionType = Literal["evaluation", "exam_generation", "writing_guide_generation", "writing_grading", "writing_draft_feedback"]
AICallStatus = Literal["success", "failed"]
AIStatsWindowDays = Literal[1, 7, 30]
AI_STATS_WINDOW_DAYS: tuple[int, ...] = get_args(AIStatsWindowDays)

AI_CALL_SUCCESS: AICallStatus = "success"
AI_CALL_FAILED: AICallStatus = "failed"


async def record_ai_call(action_type: AIActionType, status: AICallStatus) -> None:
    """
    Persist one Gemini HTTP request in its own database session and transaction.

    Database errors are written to the server log and not propagated to the caller.

    Parameters:
        action_type: AI task that issued the request.
        status: Outcome of the request.
    """
    try:
        async with AsyncSessionLocal() as session:
            session.add(AIApiLog(action_type=action_type, status=status))
            await session.commit()
    except (SQLAlchemyError, OSError):
        logger.exception("Failed to record AI API call (action=%s, status=%s).", action_type, status)


async def get_ai_call_stats(db: AsyncSession, days: int | None) -> tuple[int, int, int]:
    """
    Count recorded Gemini HTTP requests, optionally limited to a rolling time window.

    Parameters:
        db: Database session.
        days: Size of the rolling window in days ending now; None counts all records.

    Returns:
        A tuple of (total_calls, success_calls, failed_calls).
    """
    stmt = select(
        func.count(AIApiLog.id),
        func.count(AIApiLog.id).filter(AIApiLog.status == AI_CALL_SUCCESS),
        func.count(AIApiLog.id).filter(AIApiLog.status == AI_CALL_FAILED),
    )
    if days is not None:
        stmt = stmt.where(AIApiLog.created_at >= datetime.now(UTC) - timedelta(days=days))

    total, success, failed = (await db.execute(stmt)).one()
    return total, success, failed
