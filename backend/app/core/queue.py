import uuid
from typing import Optional

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings

from app.core.config import settings

EVALUATE_BATTLE_JOB_NAME = "evaluate_battle_job"
EVALUATE_WRITING_JOB_NAME = "evaluate_writing_job"
RUN_AI_TASK_JOB_NAME = "run_ai_task_job"

_arq_pool: Optional[ArqRedis] = None


def get_arq_redis_settings() -> RedisSettings:
    """
    Build ARQ Redis connection settings from application settings.

    Returns:
        RedisSettings pointing at the configured Redis instance.
    """
    return RedisSettings.from_dsn(settings.redis_url)


async def init_arq_pool() -> None:
    """
    Create the process-wide ARQ connection pool.

    Raises:
        redis.exceptions.ConnectionError: When Redis is unreachable after ARQ connection retries.
    """
    global _arq_pool
    _arq_pool = await create_pool(get_arq_redis_settings())


def set_arq_pool(pool: ArqRedis) -> None:
    """
    Register an existing ARQ connection pool as the process-wide pool.

    Parameters:
        pool: ARQ Redis connection to use for enqueuing.
    """
    global _arq_pool
    _arq_pool = pool


async def close_arq_pool() -> None:
    """Close and unregister the process-wide ARQ connection pool."""
    global _arq_pool
    if _arq_pool is not None:
        await _arq_pool.aclose()
        _arq_pool = None


async def enqueue_evaluation(room_id: uuid.UUID) -> None:
    """
    Enqueue an AI evaluation job for a room with a unique job ID per attempt.

    Parameters:
        room_id: Identifier of the room to evaluate.

    Raises:
        RuntimeError: When the ARQ pool has not been initialized.
    """
    if _arq_pool is None:
        raise RuntimeError("ARQ pool is not initialized.")
    await _arq_pool.enqueue_job(
        EVALUATE_BATTLE_JOB_NAME,
        str(room_id),
        _job_id=f"eval:{room_id}:{uuid.uuid4().hex[:8]}",
    )


async def enqueue_writing_evaluation(attempt_id: uuid.UUID, defer_seconds: int = 0) -> None:
    """
    Enqueue an AI grading job for a writing attempt with a unique job ID per attempt.

    Parameters:
        attempt_id: Identifier of the writing attempt to grade.
        defer_seconds: Delay before the job may start.

    Raises:
        RuntimeError: When the ARQ pool has not been initialized.
    """
    if _arq_pool is None:
        raise RuntimeError("ARQ pool is not initialized.")
    await _arq_pool.enqueue_job(
        EVALUATE_WRITING_JOB_NAME,
        str(attempt_id),
        _job_id=f"writing_eval:{attempt_id}:{uuid.uuid4().hex[:8]}",
        _defer_by=defer_seconds or None,
    )


async def enqueue_ai_task(task_id: str) -> None:
    """
    Enqueue the job running one AI task.

    Parameters:
        task_id: Identifier of the stored AI task.

    Raises:
        RuntimeError: When the ARQ pool has not been initialized.
    """
    if _arq_pool is None:
        raise RuntimeError("ARQ pool is not initialized.")
    await _arq_pool.enqueue_job(RUN_AI_TASK_JOB_NAME, task_id, _job_id=f"ai_task:{task_id}")
