from typing import Optional
from pydantic import BaseModel
from app.schemas.exam import ExamSentenceAdmin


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


class AdminAIUsageGroup(BaseModel):
    """Gemini API calls, distinct users, token usage and estimated cost of one group."""
    key: Optional[str] = None
    calls: int
    success_calls: int
    failed_calls: int
    users: int
    prompt_tokens: int
    cached_tokens: int
    output_tokens: int
    thoughts_tokens: int
    estimated_cost_usd: float


class AdminAIPricing(BaseModel):
    """Per-million-token USD prices used for cost estimates."""
    input_per_1m_usd: float
    cached_input_per_1m_usd: float
    output_per_1m_usd: float


class AdminAIStatsResponse(BaseModel):
    """System-wide Gemini API call counts, estimated cost and usage per user tier and per action within the
    requested time window."""
    days: Optional[int] = None
    total_calls: int
    success_calls: int
    failed_calls: int
    estimated_cost_usd: float
    pricing: AdminAIPricing
    by_tier: list[AdminAIUsageGroup]
    by_action: list[AdminAIUsageGroup]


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


class AdminExamItem(BaseModel):
    """Summary of an exam for the admin exam management table."""
    id: str
    title: str
    topic: str
    difficulty: str
    sentence_count: int
    is_published: bool
    source: str
    room_count: int
    created_at: Optional[str] = None


class AdminExamListResponse(BaseModel):
    """Paginated list of exams for the admin exam management table."""
    total: int
    page: int
    limit: int
    items: list[AdminExamItem]


class AdminExamDetailResponse(AdminExamItem):
    """Full exam content including context passage and sentences with reference translations."""
    context_text: str
    sentences: list[ExamSentenceAdmin]


class UpdateExamPublishPayload(BaseModel):
    """Payload to publish or unpublish an exam."""
    is_published: bool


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
    "AdminExamItem",
    "AdminExamListResponse",
    "AdminExamDetailResponse",
    "UpdateExamPublishPayload",
]
