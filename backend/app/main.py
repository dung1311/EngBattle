import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.limiter import limiter
from app.core.exceptions import setup_exception_handlers
from app.core.logging import setup_logging, RequestIDMiddleware
from app.api import (
    health_router,
    auth_router,
    profile_router,
    exam_router,
    room_router,
    battle_router,
    battle_history_router,
    admin_router,
    payment_router,
)

setup_logging(debug_mode=settings.debug_mode)
logger = logging.getLogger("engbattle")

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Manages application startup and shutdown lifecycles including database and cache resources.
    """
    try:
        from app.core.database import AsyncSessionLocal
        from app.ai.services import AISettingsService
        async with AsyncSessionLocal() as db:
            await AISettingsService.sync_key_pool_from_db(db)
    except Exception as e:
        logger.warning("Could not sync AI settings on startup: %s", e)

    try:
        import arq
        from arq.connections import RedisSettings
        app.state.arq_pool = await arq.create_pool(
            RedisSettings(host=settings.redis_host, port=settings.redis_port, database=settings.redis_db)
        )
    except ImportError:
        app.state.arq_pool = None
    except Exception as e:
        logger.warning("Could not initialize ARQ pool on startup: %s", e)
        app.state.arq_pool = None

    yield

    if getattr(app.state, "arq_pool", None) is not None:
        try:
            await app.state.arq_pool.close()
        except Exception as e:
            logger.warning("Error closing ARQ pool on shutdown: %s", e)

    try:
        from app.core.redis import redis_client
        await redis_client.aclose()
    except Exception as e:
        logger.warning("Error closing Redis client on shutdown: %s", e)

    try:
        from app.core.database import engine
        await engine.dispose()
    except Exception as e:
        logger.warning("Error disposing database engine on shutdown: %s", e)

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs" if settings.debug_mode else None,
    redoc_url="/redoc" if settings.debug_mode else None,
    openapi_url="/openapi.json" if settings.debug_mode else None,
    lifespan=lifespan,
)

app.state.limiter = limiter

setup_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RequestIDMiddleware)

app.include_router(health_router)
app.include_router(auth_router, prefix="/api")
app.include_router(profile_router, prefix="/api")
app.include_router(exam_router, prefix="/api")
app.include_router(room_router, prefix="/api")
app.include_router(battle_router, prefix="/api")
app.include_router(battle_history_router, prefix="/api")
app.include_router(admin_router, prefix="/api")
app.include_router(payment_router, prefix="/api")
