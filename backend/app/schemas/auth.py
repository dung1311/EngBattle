import re
import uuid
import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator, field_serializer

class UserRegisterRequest(BaseModel):
    username: str
    email: EmailStr
    password: str = Field(min_length=8, max_length=100)

    @field_validator("username")
    @classmethod
    def validate_username_format(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 3 or len(v) > 30:
            raise ValueError("Tên đăng nhập phải có từ 3 đến 30 ký tự.")
        if not re.match(r"^[a-zA-Z0-9_]+$", v):
            raise ValueError("Tên đăng nhập chỉ được chứa chữ cái, số và dấu gạch dưới (_).")
        return v

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Mật khẩu phải chứa ít nhất một chữ cái và một chữ số.")
        return v

class VerifyOtpRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")

class ResendOtpRequest(BaseModel):
    email: EmailStr

class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=100)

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
    username: str | None = None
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
    created_at: datetime.datetime

    @field_serializer("birth_date")
    def serialize_birth_date(self, v: datetime.date | None) -> str | None:
        if v:
            return v.strftime("%d/%m/%Y")
        return None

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
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Mật khẩu phải chứa ít nhất một chữ cái và một chữ số.")
        return v

    @model_validator(mode="after")
    def check_token_or_otp(self):
        if not self.reset_token and not (self.email and self.otp):
            raise ValueError("Yêu cầu cung cấp reset_token hoặc email và mã OTP.")
        return self


