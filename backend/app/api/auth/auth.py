from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from app.core.config import settings
from app.core.limiter import limiter
from app.schemas.auth import (
    ForgotPasswordRequest,
    GoogleAuthRequest,
    GoogleConfigResponse,
    MessageResponse,
    RefreshTokenRequest,
    ResetPasswordRequest,
    ResendOtpRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
    VerifyOtpRequest,
    VerifyResetOtpRequest,
    VerifyResetOtpResponse,
)
from app.core.deps import get_current_user
from app.models.user import User
from .services import AuthService, get_auth_service

auth_router = APIRouter(prefix="/auth", tags=["Authentication"])

def set_refresh_cookie(response: Response, refresh_token: str) -> None:
    """Set secure, HttpOnly cookie for Refresh Token."""
    is_production = settings.app_environment.upper() == "PRODUCTION"
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=is_production,
        samesite="lax",
        max_age=settings.jwt_refresh_token_expired_days * 86400,
        path="/api/auth",
    )

def clear_refresh_cookie(response: Response) -> None:
    """Delete HttpOnly Refresh Token cookie."""
    is_production = settings.app_environment.upper() == "PRODUCTION"
    response.delete_cookie(
        key="refresh_token",
        path="/api/auth",
        httponly=True,
        secure=is_production,
        samesite="lax",
    )


@auth_router.get("/google/config", response_model=GoogleConfigResponse)
async def get_google_config() -> GoogleConfigResponse:
    """Return public Google Client ID for frontend GIS initialization."""
    return GoogleConfigResponse(client_id=settings.google_client_id)


@auth_router.post("/google", response_model=TokenResponse)
@limiter.limit("10/minute")
async def google_login(
    request: Request,
    response: Response,
    payload: GoogleAuthRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Authenticate or register user with Google ID token, setting HttpOnly refresh cookie."""
    token_response = await auth_service.login_with_google(payload.id_token)
    if token_response.refresh_token:
        set_refresh_cookie(response, token_response.refresh_token)
    return token_response


@auth_router.post("/register", status_code=status.HTTP_201_CREATED, response_model=MessageResponse)
@limiter.limit("5/minute")
async def register(
    request: Request,
    payload: UserRegisterRequest,
    background_tasks: BackgroundTasks,
    auth_service: AuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Register account with email verification OTP sent via background task."""
    return await auth_service.register(payload, background_tasks)


@auth_router.post("/verify-otp", response_model=TokenResponse)
@limiter.limit("10/minute")
async def verify_otp(
    request: Request,
    response: Response,
    payload: VerifyOtpRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Verify 6-digit OTP code, activate account, and set HttpOnly refresh cookie."""
    token_response = await auth_service.verify_otp(payload)
    if token_response.refresh_token:
        set_refresh_cookie(response, token_response.refresh_token)
    return token_response


@auth_router.post("/resend-otp", response_model=MessageResponse)
@limiter.limit("3/minute")
async def resend_otp(
    request: Request,
    payload: ResendOtpRequest,
    background_tasks: BackgroundTasks,
    auth_service: AuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Resend OTP email if cooldown has elapsed."""
    return await auth_service.resend_otp(payload, background_tasks)


@auth_router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(
    request: Request,
    response: Response,
    payload: UserLoginRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Login with email & password, setting HttpOnly refresh cookie."""
    token_response = await auth_service.login(payload)
    if token_response.refresh_token:
        set_refresh_cookie(response, token_response.refresh_token)
    return token_response


@auth_router.post("/refresh", response_model=TokenResponse)
@limiter.limit("30/minute")
async def refresh_token(
    request: Request,
    response: Response,
    payload: RefreshTokenRequest | None = None,
    auth_service: AuthService = Depends(get_auth_service),
) -> TokenResponse:
    """Rotate refresh token (read from HttpOnly cookie or body)."""
    cookie_token = request.cookies.get("refresh_token")
    raw_token = cookie_token or (payload.refresh_token if payload else None)

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token_response = await auth_service.refresh_token(raw_token)
    if token_response.refresh_token:
        set_refresh_cookie(response, token_response.refresh_token)
    return token_response


@auth_router.post("/logout", response_model=MessageResponse)
async def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    payload: RefreshTokenRequest | None = None,
    auth_service: AuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Revoke refresh token session and clear HttpOnly cookie."""
    cookie_token = request.cookies.get("refresh_token")
    raw_token = cookie_token or (payload.refresh_token if payload else None)
    clear_refresh_cookie(response)
    return await auth_service.logout(str(current_user.id), raw_token)


@auth_router.get("/me", response_model=UserResponse)
async def me(
    current_user: User = Depends(get_current_user)
) -> UserResponse:
    """Get profile of currently authenticated user."""
    return UserResponse.model_validate(current_user)


@auth_router.patch("/profile", response_model=UserResponse)
async def update_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    auth_service: AuthService = Depends(get_auth_service),
) -> UserResponse:
    """Update user profile fields (display_name, gender, birth_date, avatar_url)."""
    user = await auth_service.update_profile(current_user, payload)
    return UserResponse.model_validate(user)


@auth_router.post("/forgot-password", response_model=MessageResponse)
@limiter.limit("5/minute")
async def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    auth_service: AuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Send OTP verification code to reset password."""
    return await auth_service.forgot_password(payload, background_tasks)


@auth_router.post("/verify-reset-otp", response_model=VerifyResetOtpResponse)
@limiter.limit("5/minute")
async def verify_reset_otp(
    request: Request,
    payload: VerifyResetOtpRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> VerifyResetOtpResponse:
    """Verify OTP code for password reset and issue temporary reset token."""
    return await auth_service.verify_reset_otp(payload)


@auth_router.post("/reset-password", response_model=MessageResponse)
@limiter.limit("5/minute")
async def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    auth_service: AuthService = Depends(get_auth_service),
) -> MessageResponse:
    """Verify reset token (or OTP) and set new password, revoking old refresh tokens."""
    return await auth_service.reset_password(payload)


