from fastapi import APIRouter, Depends
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.auth import UserResponse
from app.schemas.profile import (
    UpdateProfileRequest,
    UserQuotasResponse,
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
