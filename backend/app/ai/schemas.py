from typing import Optional
from pydantic import BaseModel, Field


class SentenceEvaluationAIResponse(BaseModel):
    """Structured evaluation output for a single translated sentence."""
    sentence_index: Optional[int] = None
    score: float = Field(..., description="Overall score out of 100")
    accuracy_score: float = Field(..., description="Accuracy score out of 100")
    grammar_score: float = Field(..., description="Grammar score out of 100")
    vocabulary_score: float = Field(..., description="Vocabulary score out of 100")
    naturalness_score: float = Field(..., description="Naturalness score out of 100")
    ai_suggestion: str = Field(..., description="Optimal native English translation suggested by AI")
    feedback: str = Field(..., description="Detailed constructive feedback in Vietnamese explaining strengths, errors, and fixes")


class GeneratedSentenceSchema(BaseModel):
    """Schema for each sentence extracted from the generated context story."""
    order_index: int = Field(..., description="0-based sequence index")
    content_vi: str = Field(..., description="Vietnamese sentence from the context story")
    reference_translations: list[str] = Field(..., description="2-3 accurate natural English reference translations")
    key_vocabulary: list[str] = Field(default_factory=list, description="3-5 key vocabulary, collocations or idioms")
    hint: Optional[str] = Field(None, description="Grammar or vocabulary hint for translation")


class ExamGenerationAIResponse(BaseModel):
    """Structured output for complete exam generation."""
    title: str = Field(..., description="Engaging title of the reading/battle exam")
    topic: str = Field(..., description="Topic of the exam")
    difficulty: str = Field(..., description="Difficulty level, e.g., B1, B2, C1")
    context_text: str = Field(..., description="Complete cohesive story/article in Vietnamese")
    sentences: list[GeneratedSentenceSchema] = Field(..., description="List of segmented sentences for translation")


class AdminAISettingsResponse(BaseModel):
    """Response model for Admin AI settings view."""
    model_name: str
    key_count: int
    api_keys_masked: list[str]
    temperature_eval: float
    temperature_gen: float
    updated_at: Optional[str] = None


class UpdateAdminAISettingsPayload(BaseModel):
    """Payload model for updating Admin AI settings."""
    model_name: Optional[str] = None
    api_keys: Optional[list[str]] = None
    temperature_eval: Optional[float] = None
    temperature_gen: Optional[float] = None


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


