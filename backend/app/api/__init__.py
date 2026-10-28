from .health import health_router
from .auth.auth import auth_router
from .profile.profile import profile_router
from .exams.exams import exam_router
from .rooms.rooms import room_router
from .battles.battles import battle_router, battle_history_router
from .admin.admin import admin_router
from .payments.payments import payment_router

__all__ = [
    "health_router",
    "auth_router",
    "profile_router",
    "exam_router",
    "room_router",
    "battle_router",
    "battle_history_router",
    "admin_router",
    "payment_router",
]


