import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.redis import redis_client
from app.models.setting import SystemSetting
from app.schemas.plan_settings import PlanSettings

logger = logging.getLogger("engbattle.services.plan_settings")

PLAN_SETTINGS_DB_KEY = "plan_settings"
PLAN_SETTINGS_CACHE_KEY = "cache:plan_settings"
PLAN_SETTINGS_DESCRIPTION = "Free/PRO usage limits and PRO plan prices"


async def get_plan_settings() -> PlanSettings:
    """
    Return the plan settings from the Redis cache, loading and caching the database row on a cache miss.

    When the database row is missing, logs a warning and returns the default values without caching them.

    Returns:
        The plan settings.

    Raises:
        pydantic.ValidationError: When the cached or stored value does not match PlanSettings.
    """
    cached = await redis_client.get(PLAN_SETTINGS_CACHE_KEY)
    if cached:
        return PlanSettings.model_validate_json(cached)

    async with AsyncSessionLocal() as session:
        row = (
            await session.execute(select(SystemSetting).where(SystemSetting.key == PLAN_SETTINGS_DB_KEY))
        ).scalar_one_or_none()
    if row is None:
        logger.warning("System setting '%s' is missing; using default plan settings.", PLAN_SETTINGS_DB_KEY)
        return PlanSettings()

    plan_settings = PlanSettings.model_validate(row.value)
    await redis_client.set(
        PLAN_SETTINGS_CACHE_KEY,
        plan_settings.model_dump_json(),
        ex=settings.plan_settings_cache_ttl_seconds,
    )
    return plan_settings


async def update_plan_settings(db: AsyncSession, payload: PlanSettings) -> PlanSettings:
    """
    Store the plan settings in the database and clear the cache.

    Parameters:
        db: Database session.
        payload: Validated plan settings.

    Returns:
        The stored plan settings.
    """
    row = (
        await db.execute(select(SystemSetting).where(SystemSetting.key == PLAN_SETTINGS_DB_KEY))
    ).scalar_one_or_none()
    if row is None:
        row = SystemSetting(key=PLAN_SETTINGS_DB_KEY, description=PLAN_SETTINGS_DESCRIPTION)
        db.add(row)
    row.value = payload.model_dump()
    await db.commit()
    await redis_client.delete(PLAN_SETTINGS_CACHE_KEY)
    return payload
