import datetime
import logging
import uuid
from typing import Any

from arq import cron, func
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.battles.services import BattleService, get_evaluation_lock_key
from app.ai.client import gemini_client
from app.api.admin.admin import run_admin_exam_generation
from app.api.admin.writing import AI_GUIDE_FAILED_MESSAGE, run_admin_writing_guide
from app.api.learn_writing.services import DRAFT_FEEDBACK_FAILED_MESSAGE, GUIDE_FAILED_MESSAGE, LearnWritingService
from app.api.writing.reveal_services import REWRITE_FAILED_MESSAGE, SAMPLE_ANSWER_FAILED_MESSAGE, WritingRevealService
from app.api.rooms.services import RoomService
from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.logging import setup_logging
from app.api.writing.grading_service import WritingGradingService
from app.core.queue import (
    EVALUATE_BATTLE_JOB_NAME,
    EVALUATE_WRITING_JOB_NAME,
    RUN_AI_TASK_JOB_NAME,
    enqueue_evaluation,
    get_arq_redis_settings,
    set_arq_pool,
)
from app.core.redis import redis_client
from app.models.room import Room
from app.core.exceptions import AI_GENERATION_FAILED_MESSAGE
from app.services.ai_tasks import (
    AI_TASK_KIND_ADMIN_EXAM_GENERATE,
    AI_TASK_KIND_ADMIN_WRITING_GUIDE,
    AI_TASK_KIND_LEARN_GUIDE,
    AI_TASK_KIND_ROOM_CREATE,
    AI_TASK_KIND_WRITING_DRAFT_FEEDBACK,
    AI_TASK_KIND_WRITING_REWRITE,
    AI_TASK_KIND_WRITING_SAMPLE_ANSWER,
    AITaskHandler,
    run_ai_task,
)

logger = logging.getLogger("engbattle.worker")

AI_TASK_JOB_MAX_TRIES = 2
EVALUATION_EXHAUSTED_MESSAGE = "Đã thử lại nhiều lần nhưng không thể chấm điểm AI."

AI_TASK_HANDLERS: dict[str, AITaskHandler] = {
    AI_TASK_KIND_ROOM_CREATE: AITaskHandler(
        run=RoomService.run_ai_room_creation, failure_message=AI_GENERATION_FAILED_MESSAGE
    ),
    AI_TASK_KIND_ADMIN_EXAM_GENERATE: AITaskHandler(
        run=run_admin_exam_generation, failure_message=AI_GENERATION_FAILED_MESSAGE
    ),
    AI_TASK_KIND_ADMIN_WRITING_GUIDE: AITaskHandler(run=run_admin_writing_guide, failure_message=AI_GUIDE_FAILED_MESSAGE),
    AI_TASK_KIND_LEARN_GUIDE: AITaskHandler(run=LearnWritingService.run_guide, failure_message=GUIDE_FAILED_MESSAGE),
    AI_TASK_KIND_WRITING_REWRITE: AITaskHandler(
        run=WritingRevealService.run_rewrite, failure_message=REWRITE_FAILED_MESSAGE
    ),
    AI_TASK_KIND_WRITING_SAMPLE_ANSWER: AITaskHandler(
        run=WritingRevealService.run_sample_answer, failure_message=SAMPLE_ANSWER_FAILED_MESSAGE
    ),
    AI_TASK_KIND_WRITING_DRAFT_FEEDBACK: AITaskHandler(
        run=LearnWritingService.run_draft_feedback,
        failure_message=DRAFT_FEEDBACK_FAILED_MESSAGE,
        release=LearnWritingService.release_draft_feedback,
    ),
}


def get_cron_minutes(interval_seconds: int) -> set[int]:
    """
    Convert a cron interval in seconds into the set of minutes of the hour on which to run.

    Parameters:
        interval_seconds: Interval between runs; must be a whole number of minutes dividing 60.

    Returns:
        Set of minute values from 0 to 59.

    Raises:
        ValueError: When the interval is not a whole number of minutes dividing 60.
    """
    interval_minutes, remainder = divmod(interval_seconds, 60)
    if remainder or interval_minutes <= 0 or 60 % interval_minutes:
        raise ValueError(
            f"stale_room_cron_interval_seconds={interval_seconds} must be a whole number of minutes dividing 60."
        )
    return set(range(0, 60, interval_minutes))


async def evaluate_battle_job(ctx: dict[str, Any], room_id: str) -> None:
    """
    Run AI evaluation of a room in an isolated database session.

    Parameters:
        ctx: ARQ job context.
        room_id: Identifier of the room to evaluate.
    """
    async with AsyncSessionLocal() as session:
        await BattleService.run_evaluation(session, uuid.UUID(room_id))


async def evaluate_writing_job(ctx: dict[str, Any], attempt_id: str) -> None:
    """
    Run AI grading of a writing attempt in an isolated database session.

    Parameters:
        ctx: ARQ job context.
        attempt_id: Identifier of the writing attempt to grade.
    """
    async with AsyncSessionLocal() as session:
        await WritingGradingService.run_grading(session, uuid.UUID(attempt_id))


async def run_ai_task_job(ctx: dict[str, Any], task_id: str) -> None:
    """
    Run a stored AI task with the handler registered for its kind.

    Parameters:
        ctx: ARQ job context.
        task_id: Identifier of the AI task.
    """
    await run_ai_task(task_id, AI_TASK_HANDLERS)


async def recover_stuck_evaluations(db: AsyncSession) -> None:
    """
    Re-enqueue evaluating or pending_evaluation rooms idle longer than the evaluation lock TTL.

    Rooms whose evaluation lock is still held are skipped. Rooms that reached the maximum number of
    attempts are moved to pending_evaluation with an exhausted-retries error instead.

    Parameters:
        db: Active database session.
    """
    now = datetime.datetime.now(datetime.timezone.utc)
    idle_threshold = now - datetime.timedelta(seconds=settings.evaluation_lock_ttl_seconds)
    stmt = select(Room).where(
        Room.status.in_(("evaluating", "pending_evaluation")),
        Room.updated_at < idle_threshold,
        or_(
            Room.evaluation_attempts < settings.evaluation_max_attempts,
            Room.evaluation_error.is_distinct_from(EVALUATION_EXHAUSTED_MESSAGE),
        ),
    )
    rooms = (await db.execute(stmt)).scalars().all()

    rooms_to_enqueue: list[uuid.UUID] = []
    for room in rooms:
        if await redis_client.exists(get_evaluation_lock_key(room.id)):
            continue
        if room.evaluation_attempts < settings.evaluation_max_attempts:
            room.updated_at = now
            rooms_to_enqueue.append(room.id)
        else:
            room.status = "pending_evaluation"
            room.evaluation_error = EVALUATION_EXHAUSTED_MESSAGE
            logger.error(
                "Room %s reached %d evaluation attempts; automatic recovery stopped.",
                room.room_code,
                room.evaluation_attempts,
            )

    await db.commit()
    for room_id in rooms_to_enqueue:
        await enqueue_evaluation(room_id)
    if rooms_to_enqueue:
        logger.warning("Re-enqueued evaluation for %d stuck rooms.", len(rooms_to_enqueue))


async def recover_rooms_job(ctx: dict[str, Any]) -> None:
    """
    Periodic job that cleans up stale rooms and recovers stuck battle evaluations and writing gradings.

    Parameters:
        ctx: ARQ job context.
    """
    async with AsyncSessionLocal() as session:
        await RoomService.cleanup_stale_rooms(session)
        await recover_stuck_evaluations(session)
        await WritingGradingService.recover_stuck_gradings(session)


async def startup(ctx: dict[str, Any]) -> None:
    """
    Configure JSON logging and register the worker Redis connection as the enqueue pool.

    Parameters:
        ctx: ARQ worker context.
    """
    setup_logging(debug_mode=settings.debug_mode)
    logging.getLogger("arq").handlers.clear()
    set_arq_pool(ctx["redis"])


async def shutdown(ctx: dict[str, Any]) -> None:
    """
    Release database, Redis, and Gemini HTTP resources owned by the worker process.

    Parameters:
        ctx: ARQ worker context.
    """
    await gemini_client.aclose()
    await redis_client.aclose()
    await engine.dispose()


class WorkerSettings:
    """ARQ worker configuration for battle evaluation, writing grading, AI tasks and periodic maintenance."""

    functions = [
        func(
            evaluate_battle_job,
            name=EVALUATE_BATTLE_JOB_NAME,
            timeout=settings.evaluation_job_timeout_seconds,
            max_tries=1,
        ),
        func(
            evaluate_writing_job,
            name=EVALUATE_WRITING_JOB_NAME,
            timeout=settings.writing_evaluation_job_timeout_seconds,
            max_tries=1,
        ),
        func(
            run_ai_task_job,
            name=RUN_AI_TASK_JOB_NAME,
            timeout=settings.ai_task_job_timeout_seconds,
            max_tries=AI_TASK_JOB_MAX_TRIES,
        ),
    ]
    cron_jobs = [
        cron(
            recover_rooms_job,
            minute=get_cron_minutes(settings.stale_room_cron_interval_seconds),
            second=0,
            max_tries=1,
        )
    ]
    redis_settings = get_arq_redis_settings()
    job_timeout = settings.evaluation_job_timeout_seconds
    keep_result = 0
    max_jobs = settings.worker_max_jobs
    max_tries = 1
    on_startup = startup
    on_shutdown = shutdown
