import datetime
from typing import Any
from pydantic import BaseModel, Field, field_validator
from app.core.config import settings
from app.utils.date import parse_dd_mm_yyyy

VALID_GENDERS = {"Nam", "Nữ", "Khác", "nam", "nữ", "khác", "nu", "male", "female", "other"}


class UpdateProfileRequest(BaseModel):
    """Payload schema for updating user profile fields."""
    display_name: str | None = Field(default=None, min_length=2, max_length=50)
    gender: str | None = Field(default=None, max_length=20)
    birth_date: datetime.date | None = None
    avatar_url: str | None = Field(default=None, max_length=500)

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, v: str | None) -> str | None:
        """Validate and strip display name."""
        if v is not None:
            cleaned = v.strip()
            if not cleaned:
                raise ValueError("Tên hiển thị không được để trống.")
            if len(cleaned) < 2 or len(cleaned) > 50:
                raise ValueError("Tên hiển thị phải có độ dài từ 2 đến 50 ký tự.")
            return cleaned
        return v

    @field_validator("gender")
    @classmethod
    def validate_gender(cls, v: str | None) -> str | None:
        """Validate and map gender string to canonical value."""
        if v is not None:
            cleaned = v.strip()
            if not cleaned:
                raise ValueError("Giới tính không được để trống.")
            if cleaned.lower() not in {g.lower() for g in VALID_GENDERS}:
                raise ValueError("Giới tính không hợp lệ. Vui lòng chọn Nam, Nữ hoặc Khác.")
            mapping = {
                "nam": "Nam", "male": "Nam",
                "nữ": "Nữ", "nu": "Nữ", "female": "Nữ",
                "khác": "Khác", "khac": "Khác", "other": "Khác"
            }
            return mapping.get(cleaned.lower(), cleaned)
        return v

    @field_validator("birth_date", mode="before")
    @classmethod
    def validate_birth_date(cls, v: Any) -> datetime.date | None:
        """Parse birth date input to datetime.date object."""
        return parse_dd_mm_yyyy(v)

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, v: str | None) -> str | None:
        """
        Strip whitespace, normalize blank avatar url to None, and restrict it to the configured avatar host.

        Raises:
            ValueError: When the URL does not start with the configured avatar URL prefix.
        """
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not cleaned.startswith(settings.avatar_url_prefix):
            raise ValueError("Ảnh đại diện không hợp lệ. Vui lòng chọn ảnh từ danh sách có sẵn.")
        return cleaned


class QuotaDetail(BaseModel):
    """Schema for individual feature daily usage and limits."""
    feature: str
    name: str
    used: int
    limit: int
    remaining: int
    is_unlimited: bool


class UserQuotasResponse(BaseModel):
    """Schema for daily feature quotas status response with the configured room size limits."""
    tier: str
    is_pro: bool
    tier_expires_at: datetime.datetime | None = None
    reset_at: str = "00:00:00 (UTC+7)"
    quotas: list[QuotaDetail]
    room_min_players: int
    room_free_max_players: int
    room_pro_max_players: int


