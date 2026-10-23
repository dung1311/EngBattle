from fastapi.routing import APIRouter
from sqlalchemy import text
from pydantic import BaseModel

from app.core.database import engine
from app.core.redis import redis_client

class ServiceHealth(BaseModel):
    postgres: str
    redis: str

class HealthResponse(BaseModel):
    status: str
    services: ServiceHealth

health_router = APIRouter()

@health_router.get("/health", tags=["System"], response_model=HealthResponse)
async def healthcheck() -> dict:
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
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        health_status["services"]["postgres"] = "connected"
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["services"]["postgres"] = f"error: {e}"

    # Check Redis
    try:
        ping_result = await redis_client.ping()
        health_status["services"]["redis"] = "connected" if ping_result else "unreachable"
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["services"]["redis"] = f"error: {e}"

    return health_status
