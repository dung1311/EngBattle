from typing import Optional
from pydantic import BaseModel


class AdminRecentRoomItem(BaseModel):
    """Summary of a recently created room for admin monitor."""
    id: str
    room_code: str
    name: str
    status: str
    sentence_count: int
    participant_count: int
    created_at: Optional[str] = None
    evaluation_error: Optional[str] = None


class AdminStatsResponse(BaseModel):
    """Aggregated application overview statistics for Admin dashboard."""
    total_users: int
    pro_users_count: int
    free_users_count: int
    total_exams: int
    total_rooms: int
    active_rooms_count: int
    pending_rooms_count: int
    recent_rooms: list[AdminRecentRoomItem]
    ai_status: dict


class AdminUserItem(BaseModel):
    """Summary of a user for admin table view."""
    id: str
    email: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    role: str
    tier: str
    is_pro: bool
    is_active: bool
    is_verified: bool
    created_at: Optional[str] = None


class AdminUserListResponse(BaseModel):
    """Paginated list of users for Admin dashboard."""
    total: int
    page: int
    limit: int
    items: list[AdminUserItem]


class AdminUserDetailResponse(BaseModel):
    """Detailed user profile for admin inspection modal."""
    id: str
    email: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    role: str
    tier: str
    is_pro: bool
    is_active: bool
    is_verified: bool
    gender: Optional[str] = None
    birth_date: Optional[str] = None
    tier_expires_at: Optional[str] = None
    is_google_linked: bool = False
    has_password: bool = False
    battles_count: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class UpdateUserStatusPayload(BaseModel):
    """Payload to activate or deactivate a user account."""
    is_active: bool


class UpdateUserRolePayload(BaseModel):
    """Payload to promote or demote a user's system role."""
    role: str


class UpdateUserTierPayload(BaseModel):
    """Payload to grant or revoke user PRO tier."""
    tier: str  # "free" | "pro"
    days: int | None = None  # None = permanent or custom days


class AdminRoomListResponse(BaseModel):
    """Paginated list of battle rooms for Admin dashboard."""
    total: int
    page: int
    limit: int
    items: list[AdminRecentRoomItem]


__all__ = [
    "AdminRecentRoomItem",
    "AdminStatsResponse",
    "AdminUserItem",
    "AdminUserListResponse",
    "AdminUserDetailResponse",
    "UpdateUserStatusPayload",
    "UpdateUserRolePayload",
    "UpdateUserTierPayload",
    "AdminRoomListResponse",
]
