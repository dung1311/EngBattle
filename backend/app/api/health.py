from fastapi.routing import APIRouter
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text
import redis.asyncio as aioredis
from pydantic import BaseModel

from app.core import settings

class ServiceHealth(BaseModel):
    postgres: str
    redis: str

class HealthResponse(BaseModel):
    status: str
    services: ServiceHealth

health_router = APIRouter()

@health_router.get("/health", tags=["System"], response_model=HealthResponse)
async def healthcheck() -> dict[str, str]:
    """Check API Health"""
    health_status = {
        "status": "healthy",
        "services": {
            "postgres": "healthy",
            "redis": "healthy"
        }
    }

    # Check Postgres
    try:
        engine = create_async_engine(settings.database_url)
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        health_status["services"]["postgres"] = "connected"
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["services"]["postgres"] = f"error: {e}"

    # Check Redis
    try:
        r = aioredis.from_url(url=settings.redis_url)
        ping_result = await r.ping()
        health_status["services"]["redis"] = "connected" if ping_result else "unreachable"
        await r.close()
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["services"]["redis"] = f"error: {e}"

    return health_status
