import re
import uuid
import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator, field_serializer
from app.utils.date import format_dd_mm_yyyy


class UserRegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=100)

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 bytes.")
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Mật khẩu phải chứa ít nhất một chữ cái và một chữ số.")
        return v

class VerifyOtpRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    password: str = Field(min_length=1, max_length=100)

    @field_validator("password")
    @classmethod
    def validate_password_byte_length(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 bytes.")
        return v

class ResendOtpRequest(BaseModel):
    email: EmailStr

class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=100)

    @field_validator("password")
    @classmethod
    def validate_password_byte_length(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 bytes.")
        return v

class GoogleAuthRequest(BaseModel):
    id_token: str

class GoogleConfigResponse(BaseModel):
    client_id: str

class RefreshTokenRequest(BaseModel):
    refresh_token: str | None = None

class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    display_name: str | None = None
    gender: str | None = None
    birth_date: datetime.date | None = None
    avatar_initials: str
    avatar_url: str | None = None
    role: str = "user"
    tier: str = "free"
    is_pro: bool = False
    tier_expires_at: datetime.datetime | None = None
    is_active: bool
    is_verified: bool
    created_at: datetime.datetime

    @field_serializer("birth_date")
    def serialize_birth_date(self, v: datetime.date | None) -> str | None:
        return format_dd_mm_yyyy(v)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
    refresh_token: str | None = None

class MessageResponse(BaseModel):
    message: str

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class VerifyResetOtpRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")

class VerifyResetOtpResponse(BaseModel):
    reset_token: str
    message: str = "Xác thực mã OTP thành công."

class ResetPasswordRequest(BaseModel):
    reset_token: str | None = None
    email: EmailStr | None = None
    otp: str | None = Field(default=None, min_length=6, max_length=6, pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=100)

    @field_validator("new_password")
    @classmethod
    def validate_new_password_strength(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Mật khẩu không được vượt quá 72 bytes.")
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Mật khẩu phải chứa ít nhất một chữ cái và một chữ số.")
        return v

    @model_validator(mode="after")
    def check_token_or_otp(self):
        if not self.reset_token and not (self.email and self.otp):
            raise ValueError("Yêu cầu cung cấp reset_token hoặc email và mã OTP.")
        return self


