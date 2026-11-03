import asyncio
import logging
import uuid
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Mapping, Optional, Sequence

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.permissions import release_quota
from app.core.queue import enqueue_ai_task
from app.core.redis import get_redis
from app.models.user import User
from app.schemas.ai_task import AITaskError, AITaskRecord, AITaskResponse

logger = logging.getLogger("engbattle.ai_tasks")

AI_TASK_KEY_PREFIX = "ai_task:"
AI_TASK_KIND_ROOM_CREATE = "room_create"
AI_TASK_KIND_ADMIN_EXAM_GENERATE = "admin_exam_generate"
AI_TASK_KIND_ADMIN_WRITING_GUIDE = "admin_writing_guide"
AI_TASK_KIND_LEARN_GUIDE = "learn_guide"
AI_TASK_KIND_WRITING_REWRITE = "writing_rewrite"
AI_TASK_KIND_WRITING_SAMPLE_ANSWER = "writing_sample_answer"
AI_TASK_KIND_WRITING_DRAFT_FEEDBACK = "writing_draft_feedback"
AI_TASK_QUOTA_KEYS_PARAM = "quota_keys"
AI_TASK_TIMEOUT_MESSAGE = "AI phản hồi quá lâu. Vui lòng thử lại sau ít phút."
AI_TASK_OWNER_MISSING_MESSAGE = "Không tìm thấy tài khoản yêu cầu tác vụ AI."
AI_TASK_UNSUPPORTED_MESSAGE = "Hệ thống chưa hỗ trợ tác vụ AI này. Vui lòng thử lại sau."
AI_TASK_NOT_FOUND_MESSAGE = "Không tìm thấy tác vụ AI hoặc tác vụ đã hết hạn."
AI_TASK_INTERRUPTED_MESSAGE = "Tác vụ AI bị gián đoạn. Vui lòng thử lại."


class AITaskChargedError(HTTPException):
    """User-facing task failure that keeps the quota and other reservations of the task consumed."""


@dataclass(frozen=True)
class AITaskHandler:
    """
    Worker-side implementation of one AI task kind.

    Attributes:
        run: Coroutine receiving a database session, the task owner and the task parameters, returning a
            JSON-serializable result; raises HTTPException for user-facing failures.
        failure_message: Message stored when the task fails with an unexpected error.
        release: Optional coroutine receiving a database session and the task parameters, undoing reservations
            other than the quota keys when the task fails.
    """

    run: Callable[[AsyncSession, User, dict[str, Any]], Awaitable[Any]]
    failure_message: str
    release: Optional[Callable[[AsyncSession, dict[str, Any]], Awaitable[None]]] = None


def get_ai_task_key(task_id: str) -> str:
    """
    Build the Redis key of an AI task.

    Parameters:
        task_id: Task identifier.

    Returns:
        The Redis key string.
    """
    return f"{AI_TASK_KEY_PREFIX}{task_id}"


async def save_ai_task(task: AITaskRecord) -> None:
    """
    Store an AI task in Redis with the configured TTL.

    Parameters:
        task: Task to store.
    """
    redis = await get_redis()
    await redis.set(get_ai_task_key(task.task_id), task.model_dump_json(), ex=settings.ai_task_ttl_seconds)


async def get_ai_task(task_id: str) -> Optional[AITaskRecord]:
    """
    Load an AI task from Redis.

    Parameters:
        task_id: Task identifier.

    Returns:
        The task, or None when it does not exist or has expired.
    """
    redis = await get_redis()
    raw = await redis.get(get_ai_task_key(task_id))
    return AITaskRecord.model_validate_json(raw) if raw else None


async def submit_ai_task(
    kind: str,
    owner: User,
    params: dict[str, Any],
    quota_keys: Sequence[Optional[str]] = (),
) -> AITaskResponse:
    """
    Store a queued AI task and enqueue the job running it; on enqueue failure the task is removed and the quota
    keys are released.

    Parameters:
        kind: Task kind registered in the worker handlers.
        owner: User submitting the task.
        params: JSON-serializable handler parameters.
        quota_keys: Quota keys reserved for the task, released when the task fails.

    Returns:
        The queued task state.

    Raises:
        RedisError, RuntimeError: When the task cannot be stored or enqueued.
    """
    task = AITaskRecord(
        task_id=uuid.uuid4().hex,
        kind=kind,
        status="queued",
        owner_id=str(owner.id),
        params={**params, AI_TASK_QUOTA_KEYS_PARAM: list(quota_keys)},
    )
    try:
        await save_ai_task(task)
        await enqueue_ai_task(task.task_id)
    except BaseException:
        await release_quota(quota_keys)
        redis = await get_redis()
        await redis.delete(get_ai_task_key(task.task_id))
        raise
    return task.to_response()


def build_succeeded_ai_task(kind: str, result: Any) -> AITaskResponse:
    """
    Build the state of a task whose result is already available, without storing or running it.

    Parameters:
        kind: Task kind.
        result: JSON-serializable result.

    Returns:
        A succeeded task state.
    """
    return AITaskResponse(task_id=uuid.uuid4().hex, kind=kind, status="succeeded", result=result)


async def get_owned_ai_task(task_id: str, user: User) -> AITaskResponse:
    """
    Return the public state of an AI task owned by the user.

    Parameters:
        task_id: Task identifier.
        user: Requesting user.

    Returns:
        The task state.

    Raises:
        HTTPException: 404 when the task does not exist, has expired or belongs to another user.
    """
    task = await get_ai_task(task_id)
    if task is None or task.owner_id != str(user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=AI_TASK_NOT_FOUND_MESSAGE)
    return task.to_response()


async def _fail_ai_task(
    task: AITaskRecord,
    handler: AITaskHandler,
    status_code: int,
    detail: str,
    release_reservations: bool = True,
) -> None:
    """
    Store a task as failed, releasing its reservations unless they stay consumed.

    Parameters:
        task: Running task.
        handler: Handler of the task kind.
        status_code: HTTP status code describing the failure.
        detail: User-facing error message.
        release_reservations: Whether to release the quota keys and the handler reservations.
    """
    if release_reservations:
        await release_quota(task.params.get(AI_TASK_QUOTA_KEYS_PARAM, []))
        if handler.release is not None:
            async with AsyncSessionLocal() as db:
                await handler.release(db, task.params)
    task.status = "failed"
    task.error = AITaskError(status_code=status_code, detail=detail)
    await save_ai_task(task)


async def run_ai_task(task_id: str, handlers: Mapping[str, AITaskHandler]) -> None:
    """
    Run a stored AI task with the handler of its kind and store its result or error.

    A task already succeeded or failed is skipped. A task still marked running was interrupted by a worker stop;
    it is stored as failed with its reservations released, without running the handler again.

    Parameters:
        task_id: Task identifier.
        handlers: Handlers by task kind.

    Raises:
        asyncio.CancelledError: Re-raised after the task is stored as failed when the job is cancelled.
    """
    task = await get_ai_task(task_id)
    if task is None:
        logger.warning("AI task %s expired before it ran.", task_id)
        return
    if task.status in ("succeeded", "failed"):
        logger.info("AI task %s already finished with status %s.", task_id, task.status)
        return
    handler = handlers.get(task.kind)
    if handler is None:
        logger.error("AI task %s has no handler for kind %s.", task_id, task.kind)
        await release_quota(task.params.get(AI_TASK_QUOTA_KEYS_PARAM, []))
        task.status = "failed"
        task.error = AITaskError(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=AI_TASK_UNSUPPORTED_MESSAGE)
        await save_ai_task(task)
        return
    if task.status == "running":
        logger.error("AI task %s (%s) was interrupted by a worker stop.", task_id, task.kind)
        await _fail_ai_task(task, handler, status.HTTP_500_INTERNAL_SERVER_ERROR, AI_TASK_INTERRUPTED_MESSAGE)
        return
    task.status = "running"
    await save_ai_task(task)
    try:
        async with AsyncSessionLocal() as db:
            owner = await db.get(User, uuid.UUID(task.owner_id))
            if owner is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=AI_TASK_OWNER_MISSING_MESSAGE)
            result = await handler.run(db, owner, task.params)
    except asyncio.CancelledError:
        logger.error("AI task %s (%s) was cancelled by the job timeout.", task_id, task.kind)
        await _fail_ai_task(task, handler, status.HTTP_504_GATEWAY_TIMEOUT, AI_TASK_TIMEOUT_MESSAGE)
        raise
    except AITaskChargedError as exc:
        await _fail_ai_task(task, handler, exc.status_code, str(exc.detail), release_reservations=False)
        return
    except HTTPException as exc:
        await _fail_ai_task(task, handler, exc.status_code, str(exc.detail))
        return
    except Exception:
        logger.exception("AI task %s (%s) failed.", task_id, task.kind)
        await _fail_ai_task(task, handler, status.HTTP_500_INTERNAL_SERVER_ERROR, handler.failure_message)
        return
    task.status = "succeeded"
    task.result = result
    await save_ai_task(task)
