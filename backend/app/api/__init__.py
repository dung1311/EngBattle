from .health import health_router
from .auth.auth import auth_router
from .profile.profile import profile_router

__all__ = [
    "health_router",
    "auth_router",
    "profile_router",
]


