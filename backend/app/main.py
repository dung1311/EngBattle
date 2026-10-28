import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.limiter import limiter
from app.core.exceptions import setup_exception_handlers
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

logger = logging.getLogger("engbattle")

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs" if settings.debug_mode else None,
    redoc_url="/redoc" if settings.debug_mode else None,
    openapi_url="/openapi.json" if settings.debug_mode else None,
)

@app.on_event("startup")
async def startup_event():
    try:
        from app.core.database import AsyncSessionLocal
        from app.ai.services import AISettingsService
        async with AsyncSessionLocal() as db:
            await AISettingsService.sync_key_pool_from_db(db)
    except Exception as e:
        logger.warning("Could not sync AI settings on startup: %s", e)

app.state.limiter = limiter

# Setup centralized enterprise exception handlers (422 Pydantic validation, 429 rate limit, 500 error)
setup_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(auth_router, prefix="/api")
app.include_router(profile_router, prefix="/api")
app.include_router(exam_router, prefix="/api")
app.include_router(room_router, prefix="/api")
app.include_router(battle_router, prefix="/api")
app.include_router(battle_history_router, prefix="/api")
app.include_router(admin_router, prefix="/api")
app.include_router(payment_router, prefix="/api")

