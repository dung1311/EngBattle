from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import ROOM_MIN_PLAYERS
from app.core.database import get_db
from app.core.permissions import (
    WRITING_DRAFT_FEEDBACK_QUOTA_FEATURE,
    WRITING_MOCK_QUOTA_FEATURE,
    WRITING_PRACTICE_QUOTA_FEATURE,
    get_user_quota_status,
)
from app.models.user import User
from app.services.plan_settings import get_plan_settings
from app.schemas.plan_settings import PlanSettings
from app.schemas.profile import QuotaDetail, UserQuotasResponse, UpdateProfileRequest


def _build_system_quotas(plan: PlanSettings) -> list[dict]:
    """
    Build the daily feature quota definitions from the configured plan limits.

    Parameters:
        plan: Configured plan limits.

    Returns:
        Quota definitions with feature_key, name, free_limit and pro_limit (None means unlimited).
    """
    return [
        {
            "feature_key": "match_play",
            "name": "Lượt thi đấu trong ngày",
            "free_limit": plan.free_match_daily_limit,
            "pro_limit": None,
        },
        {
            "feature_key": "ai_exam_gen",
            "name": "Tạo đề bằng AI",
            "free_limit": plan.ai_exam_gen_free_daily_limit,
            "pro_limit": plan.ai_exam_gen_pro_daily_limit,
        },
        {
            "feature_key": WRITING_PRACTICE_QUOTA_FEATURE,
            "name": "Lượt chấm bài luyện Writing",
            "free_limit": plan.writing_practice_free_daily_limit,
            "pro_limit": plan.writing_practice_pro_daily_limit,
        },
        {
            "feature_key": WRITING_MOCK_QUOTA_FEATURE,
            "name": "Lượt thi thử Writing",
            "free_limit": plan.writing_mock_free_daily_limit,
            "pro_limit": plan.writing_mock_pro_daily_limit,
        },
        {
            "feature_key": WRITING_DRAFT_FEEDBACK_QUOTA_FEATURE,
            "name": "Lượt xin gợi ý khi viết",
            "free_limit": plan.writing_draft_feedback_free_daily_limit,
            "pro_limit": plan.writing_draft_feedback_pro_daily_limit,
        },
    ]


class ProfileService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def update_profile(self, user: User, payload: UpdateProfileRequest) -> User:
        """Update user profile fields (display_name, gender, birth_date, avatar_url)."""
        if payload.display_name is not None:
            user.display_name = payload.display_name.strip()
        if payload.gender is not None:
            user.gender = payload.gender
        if payload.birth_date is not None:
            user.birth_date = payload.birth_date
        if payload.avatar_url is not None:
            user.avatar_url = payload.avatar_url

        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def get_daily_quotas(self, user: User) -> UserQuotasResponse:
        """Retrieve daily usage counts and limits across features and the room size limits for current user."""
        plan = await get_plan_settings()
        quotas: list[QuotaDetail] = []
        for q in _build_system_quotas(plan):
            info = await get_user_quota_status(
                user=user,
                feature_key=q["feature_key"],
                feature_name=q["name"],
                free_limit=q["free_limit"],
                pro_limit=q["pro_limit"],
            )
            quotas.append(QuotaDetail(**info))

        return UserQuotasResponse(
            tier=user.tier,
            is_pro=user.is_pro,
            tier_expires_at=user.tier_expires_at,
            reset_at="00:00:00 (UTC+7)",
            quotas=quotas,
            room_min_players=ROOM_MIN_PLAYERS,
            room_free_max_players=plan.room_free_max_players,
            room_pro_max_players=plan.room_pro_max_players,
        )


def get_profile_service(db: AsyncSession = Depends(get_db)) -> ProfileService:
    """Dependency injector for ProfileService."""
    return ProfileService(db)
