import datetime
from pydantic import BaseModel, Field
from app.schemas.auth import UserResponse, UpdateProfileRequest, MessageResponse

class QuotaDetail(BaseModel):
    feature: str
    name: str
    used: int
    limit: int
    remaining: int
    is_unlimited: bool

class UserQuotasResponse(BaseModel):
    tier: str
    is_pro: bool
    tier_expires_at: datetime.datetime | None = None
    reset_at: str = "00:00:00 (UTC+7)"
    quotas: list[QuotaDetail]

class UpgradeProRequest(BaseModel):
    days: int = Field(default=30, ge=1, le=365, description="Số ngày nâng cấp Pro (mặc định 30 ngày)")

class DemoFeatureResponse(BaseModel):
    message: str
    quota: dict | None = None
    user_tier: str
