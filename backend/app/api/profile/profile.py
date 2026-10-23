from fastapi import APIRouter, Depends, Request
from app.core.deps import get_current_user
from app.core.limiter import limiter
from app.core.permissions import require_tier, check_daily_quota
from app.models.user import User
from app.schemas.auth import UserResponse
from app.schemas.profile import (
    UpdateProfileRequest,
    UserQuotasResponse,
    UpgradeProRequest,
    DemoFeatureResponse,
)
from .services import ProfileService, get_profile_service

profile_router = APIRouter(prefix="/profile", tags=["Profile & Membership"])


@profile_router.get("/me", response_model=UserResponse)
async def get_my_profile(
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    """Get profile and membership status of currently authenticated user."""
    return UserResponse.model_validate(current_user)


@profile_router.patch("", response_model=UserResponse)
@profile_router.patch("/", response_model=UserResponse, include_in_schema=False)
async def update_my_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    profile_service: ProfileService = Depends(get_profile_service),
) -> UserResponse:
    """Update profile fields (display_name, gender, birth_date, avatar_url)."""
    user = await profile_service.update_profile(current_user, payload)
    return UserResponse.model_validate(user)


@profile_router.get("/quotas", response_model=UserQuotasResponse)
async def get_my_quotas(
    current_user: User = Depends(get_current_user),
    profile_service: ProfileService = Depends(get_profile_service),
) -> UserQuotasResponse:
    """Get daily usage limits and remaining quota across features."""
    return await profile_service.get_daily_quotas(current_user)


@profile_router.post("/upgrade-pro", response_model=UserResponse)
@limiter.limit("5/minute")
async def upgrade_to_pro(
    request: Request,
    payload: UpgradeProRequest = UpgradeProRequest(),
    current_user: User = Depends(get_current_user),
    profile_service: ProfileService = Depends(get_profile_service),
) -> UserResponse:
    """Activate or extend Pro membership (support testing & payment webhook)."""
    user = await profile_service.upgrade_pro(current_user, days=payload.days)
    return UserResponse.model_validate(user)


# -------------------------------------------------------------
# Demo Feature Gating Endpoints (Verification & Integration)
# -------------------------------------------------------------
@profile_router.post("/demo-match", response_model=DemoFeatureResponse)
async def demo_play_match(
    current_user: User = Depends(get_current_user),
    quota_info: dict = Depends(check_daily_quota("match_play", free_limit=5)),
) -> DemoFeatureResponse:
    """
    Demo feature limited to 5 games/day for Free users, Unlimited for Pro users.
    Throws 429 when quota exceeded.
    """
    if quota_info.get("is_unlimited"):
        msg = f"Đấu trận thành công! Bạn đang dùng tài khoản PRO (Không giới hạn số lượt)."
    else:
        msg = f"Đấu trận thành công! Bạn đã dùng {quota_info['used']}/{quota_info['limit']} lượt hôm nay. Còn lại {quota_info['remaining']} lượt."

    return DemoFeatureResponse(
        message=msg,
        quota=quota_info,
        user_tier=current_user.tier,
    )


@profile_router.post("/demo-vip-feature", response_model=DemoFeatureResponse)
async def demo_vip_exclusive_feature(
    current_user: User = Depends(require_tier("pro")),
) -> DemoFeatureResponse:
    """
    Demo feature exclusive to Pro users only.
    Throws 403 Forbidden for Free users.
    """
    return DemoFeatureResponse(
        message="Truy cập phòng đấu VIP thành công! Bạn có toàn quyền sử dụng tính năng cao cấp này.",
        quota=None,
        user_tier=current_user.tier,
    )
