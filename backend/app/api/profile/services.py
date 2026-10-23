from datetime import datetime, timezone, timedelta
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.permissions import get_user_quota_status
from app.models.user import User
from app.schemas.auth import UpdateProfileRequest, UserResponse
from app.schemas.profile import QuotaDetail, UserQuotasResponse

# System standard quota definitions
SYSTEM_QUOTAS = [
    {
        "feature_key": "match_play",
        "name": "Đấu trận xếp hạng",
        "free_limit": 5,
        "pro_limit": None, # Unlimited
    },
    {
        "feature_key": "ai_vocab_assist",
        "name": "Giải thích & Gợi ý từ vựng AI",
        "free_limit": 10,
        "pro_limit": None, # Unlimited
    },
    {
        "feature_key": "vip_custom_room",
        "name": "Tạo phòng đấu giải riêng (VIP)",
        "free_limit": 0, # Pro Exclusive
        "pro_limit": None, # Unlimited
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
        """Retrieve daily usage counts and limits across features for current user."""
        quotas: list[QuotaDetail] = []
        for q in SYSTEM_QUOTAS:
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
        )

    async def upgrade_pro(self, user: User, days: int = 30) -> User:
        """Activate or extend Pro subscription for user."""
        now = datetime.now(timezone.utc)
        if user.is_pro and user.tier_expires_at and user.tier_expires_at > now:
            user.tier_expires_at = user.tier_expires_at + timedelta(days=days)
        else:
            user.tier = "pro"
            user.tier_expires_at = now + timedelta(days=days)

        await self.db.commit()
        await self.db.refresh(user)
        return user


def get_profile_service(db: AsyncSession = Depends(get_db)) -> ProfileService:
    """Dependency injector for ProfileService."""
    return ProfileService(db)
