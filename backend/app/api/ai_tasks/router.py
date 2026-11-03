from fastapi import APIRouter, Depends, Path

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.limiter import enforce_key_rate_limit
from app.models.user import User
from app.schemas.ai_task import AITaskResponse
from app.services.ai_tasks import get_owned_ai_task

ai_task_router = APIRouter(prefix="/v1/ai-tasks", tags=["AI Tasks"])

AI_TASK_POLL_RATE_LIMIT_SCOPE = "ai_task_poll"


@ai_task_router.get("/{task_id}", response_model=AITaskResponse)
async def get_ai_task_status(
    task_id: str = Path(..., min_length=32, max_length=32, pattern=r"^[0-9a-f]{32}$"),
    current_user: User = Depends(get_current_user),
) -> AITaskResponse:
    """
    Return the state of an AI task submitted by the current user.

    Raises:
        HTTPException: 429 when the user exceeds the poll rate limit;
            404 when the task does not exist, has expired or belongs to another user.
    """
    enforce_key_rate_limit(settings.rate_limit_ai_task_poll, AI_TASK_POLL_RATE_LIMIT_SCOPE, str(current_user.id))
    return await get_owned_ai_task(task_id, current_user)
