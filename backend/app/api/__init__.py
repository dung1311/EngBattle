from .health import health_router
from .auth.auth import auth_router

__all__ = [
    "health_router",
    "auth_router",
]

