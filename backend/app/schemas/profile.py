import datetime
from typing import Any
from pydantic import BaseModel, Field, field_validator
from app.utils.date import parse_dd_mm_yyyy

class UpdateProfileRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=50)
    gender: str | None = Field(default=None, max_length=20)
    birth_date: datetime.date | None = None
    avatar_url: str | None = Field(default=None, max_length=500)

    @field_validator("birth_date", mode="before")
    @classmethod
    def validate_birth_date(cls, v: Any) -> datetime.date | None:
        return parse_dd_mm_yyyy(v)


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
