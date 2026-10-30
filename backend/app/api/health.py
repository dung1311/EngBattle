import logging
from fastapi import APIRouter, Response, status
from sqlalchemy import text
from pydantic import BaseModel

from app.core.database import engine
from app.core.redis import redis_client

logger = logging.getLogger(__name__)

class ServiceHealth(BaseModel):
    postgres: str
    redis: str

class HealthResponse(BaseModel):
    status: str
    services: ServiceHealth

health_router = APIRouter()

@health_router.get("/health", tags=["System"], response_model=HealthResponse)
async def healthcheck(response: Response) -> dict:
    """
    Performs health checks on database and cache connections.
    """
    health_status = {
        "status": "healthy",
        "services": {
            "postgres": "connected",
            "redis": "connected",
        }
    }

    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception as e:
        logger.error("Health check failed for PostgreSQL: %s", str(e), exc_info=True)
        health_status["services"]["postgres"] = "unhealthy"
        health_status["status"] = "unhealthy"

    try:
        ping_result = await redis_client.ping()
        if not ping_result:
            health_status["services"]["redis"] = "unhealthy"
            health_status["status"] = "unhealthy"
    except Exception as e:
        logger.error("Health check failed for Redis: %s", str(e), exc_info=True)
        health_status["services"]["redis"] = "unhealthy"
        health_status["status"] = "unhealthy"

    if health_status["status"] != "healthy":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return health_status
