from .health import health_router
from .auth.auth import auth_router
from .profile.profile import profile_router
from .exams.exams import exam_router
from .rooms.rooms import room_router
from .battles.battles import battle_router, battle_history_router
from .admin.admin import admin_router
from .admin.writing import admin_writing_router
from .payments.payments import payment_router
from .learn_writing.router import learn_writing_router
from .mock_writing.router import mock_writing_router
from .ai_tasks.router import ai_task_router

__all__ = [
    "health_router",
    "auth_router",
    "profile_router",
    "exam_router",
    "room_router",
    "battle_router",
    "battle_history_router",
    "admin_router",
    "admin_writing_router",
    "payment_router",
    "learn_writing_router",
    "mock_writing_router",
    "ai_task_router",
]


