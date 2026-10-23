import re
import secrets
import uuid
from fastapi import BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.constants import get_random_default_avatar
from app.core.database import get_db
from app.core.redis import (
    acquire_redis_lock,
    delete_otp,
    get_otp,
    is_otp_cooldown_active,
    is_refresh_token_valid,
    revoke_all_user_refresh_tokens,
    revoke_refresh_token,
    set_otp,
    set_otp_cooldown,
    store_refresh_token,
)
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordRequest,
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
from app.utils.email import send_forgot_password_otp_email, send_otp_email


class AuthService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def register(
        self,
        payload: UserRegisterRequest,
        background_tasks: BackgroundTasks,
    ) -> MessageResponse:
        """Register a new user account with unique username, email & OTP verification."""
        clean_email = payload.email.lower().strip()
        clean_username = payload.username.lower().strip()

        # Step 1: Distributed Redis Lock to prevent duplicate concurrent registration
        async with acquire_redis_lock(f"lock:register:{clean_email}", timeout=10):
            # Check if username is already taken by an active user
            stmt_u = select(User).where(User.username == clean_username)
            res_u = await self.db.execute(stmt_u)
            existing_username_user = res_u.scalar_one_or_none()

            if existing_username_user and existing_username_user.email != clean_email:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Tên người dùng này đã được sử dụng.",
                )

            # Check existing user by email in DB
            stmt = select(User).where(User.email == clean_email)
            result = await self.db.execute(stmt)
            existing_user = result.scalar_one_or_none()

            if existing_user:
                if existing_user.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Tài khoản email đã được đăng ký. Vui lòng đăng nhập để sử dụng.",
                    )
                # If unverified account exists, update username, display_name, password and re-issue OTP
                existing_user.username = clean_username
                existing_user.display_name = payload.username.strip()
                existing_user.hashed_password = hash_password(payload.password)
                if not existing_user.avatar_url:
                    existing_user.avatar_url = get_random_default_avatar()
                await self.db.commit()
            else:
                new_user = User(
                    username=clean_username,
                    display_name=payload.username.strip(),
                    email=clean_email,
                    avatar_url=get_random_default_avatar(),
                    hashed_password=hash_password(payload.password),
                    is_active=False,
                )
                try:
                    self.db.add(new_user)
                    await self.db.commit()
                except IntegrityError:
                    await self.db.rollback()
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Email hoặc tên người dùng đã được đăng ký.",
                    )

            # Step 2: Generate 6-digit numeric OTP and store in Redis with TTL
            otp = f"{secrets.randbelow(900000) + 100000}"
            await set_otp(
                clean_email,
                otp,
                expire_seconds=settings.otp_expired_minutes * 60,
            )
            await set_otp_cooldown(
                clean_email,
                cooldown_seconds=settings.otp_resend_cooldown_seconds,
            )

            # Step 3: Send OTP email asynchronously via BackgroundTasks
            background_tasks.add_task(send_otp_email, clean_email, otp)

            return MessageResponse(
                message=f"Mã OTP đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản."
            )

    async def verify_otp(self, payload: VerifyOtpRequest) -> TokenResponse:
        """Verify OTP, activate user account, and issue token pair."""
        clean_email = payload.email.lower().strip()

        saved_otp = await get_otp(clean_email)
        if not saved_otp or saved_otp != payload.otp:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mã OTP không chính xác hoặc đã hết hạn.",
            )

        stmt = select(User).where(User.email == clean_email)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )

        # Activate user account
        user.is_active = True
        await self.db.commit()
        await self.db.refresh(user)

        # Delete consumed OTP
        await delete_otp(clean_email)

        # Issue Access Token + Refresh Token
        access_token = create_access_token(str(user.id))
        refresh_token, jti, expire_seconds = create_refresh_token(str(user.id))
        await store_refresh_token(str(user.id), jti, expire_seconds)

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            user=UserResponse.model_validate(user),
        )

    async def resend_otp(
        self,
        payload: ResendOtpRequest,
        background_tasks: BackgroundTasks,
    ) -> MessageResponse:
        """Resend OTP if within cooldown policy."""
        clean_email = payload.email.lower().strip()

        if await is_otp_cooldown_active(clean_email):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Vui lòng đợi {settings.otp_resend_cooldown_seconds} giây trước khi gửi lại mã OTP.",
            )

        stmt = select(User).where(User.email == clean_email)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản email này.",
            )

        if user.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tài khoản này đã được kích hoạt. Bạn có thể đăng nhập ngay.",
            )

        otp = f"{secrets.randbelow(900000) + 100000}"
        await set_otp(
            clean_email,
            otp,
            expire_seconds=settings.otp_expired_minutes * 60,
        )
        await set_otp_cooldown(
            clean_email,
            cooldown_seconds=settings.otp_resend_cooldown_seconds,
        )
        background_tasks.add_task(send_otp_email, clean_email, otp)

        return MessageResponse(
            message=f"Mã OTP mới đã được gửi đến {clean_email}."
        )

    async def login(self, payload: UserLoginRequest) -> TokenResponse:
        """Authenticate user, verify active status, and generate token pair."""
        clean_email = payload.email.lower().strip()

        stmt = select(User).where(User.email == clean_email)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        if not user or not user.hashed_password or not verify_password(payload.password, user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email hoặc mật khẩu không đúng.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản chưa được kích hoạt. Vui lòng xác thực email.",
            )

        access_token = create_access_token(str(user.id))
        refresh_token, jti, expire_seconds = create_refresh_token(str(user.id))
        await store_refresh_token(str(user.id), jti, expire_seconds)

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            user=UserResponse.model_validate(user),
        )

    async def refresh_token(self, refresh_token_str: str) -> TokenResponse:
        """Validate refresh token, check whitelist/revocation, and rotate token."""
        token_data = decode_token(refresh_token_str)
        if not token_data or token_data.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        user_id_str = token_data.get("sub")
        jti = token_data.get("jti")
        if not user_id_str or not jti:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Check if JTI is in Redis whitelist
        if not await is_refresh_token_valid(user_id_str, jti):
            await revoke_all_user_refresh_tokens(user_id_str)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Phiên làm việc đã hết hiệu lực vì lý do bảo mật. Vui lòng đăng nhập lại.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Invalidate current refresh token (Token Rotation)
        await revoke_refresh_token(user_id_str, jti)

        try:
            user_uuid = uuid.UUID(user_id_str)
        except (ValueError, TypeError) as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.",
            ) from exc

        stmt = select(User).where(User.id == user_uuid)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Tài khoản không tồn tại hoặc đã bị khóa.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Issue new token pair
        new_access = create_access_token(str(user.id))
        new_refresh, new_jti, expire_seconds = create_refresh_token(str(user.id))
        await store_refresh_token(str(user.id), new_jti, expire_seconds)

        return TokenResponse(
            access_token=new_access,
            refresh_token=new_refresh,
            token_type="bearer",
            user=UserResponse.model_validate(user),
        )

    async def update_profile(self, user: User, payload: UpdateProfileRequest) -> User:
        """Update user profile fields (display_name, gender, birth_date, avatar_url)."""
        if payload.display_name is not None:
            user.display_name = payload.display_name.strip()
        if payload.gender is not None:
            user.gender = payload.gender
        if payload.birth_date is not None:
            user.birth_date = payload.birth_date
        if payload.avatar_url is not None:
            user.avatar_url = payload.avatar_url

        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def login_with_google(self, id_token_str: str) -> TokenResponse:
        """Authenticate or register user via Google ID Token."""
        from google.oauth2 import id_token as google_id_token
        from google.auth.transport import requests as google_requests

        if not settings.google_client_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Tính năng Đăng nhập bằng Google hiện chưa khả dụng. Vui lòng thử lại sau.",
            )

        try:
            id_info = google_id_token.verify_oauth2_token(
                id_token_str,
                google_requests.Request(),
                settings.google_client_id,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mã xác thực Google không hợp lệ hoặc đã hết hạn.",
            ) from exc

        google_id = id_info.get("sub")
        email = (id_info.get("email") or "").lower().strip()
        full_name = id_info.get("name")
        avatar_url = id_info.get("picture")

        if not email or not google_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể lấy thông tin email hoặc định danh từ Google.",
            )

        # 1. Check if user with this google_id already exists
        stmt = select(User).where(User.google_id == google_id)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        # 2. If not found by google_id, check if user exists by email (link accounts)
        if not user:
            stmt = select(User).where(User.email == email)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()
            if user:
                user.google_id = google_id
                if not user.display_name and full_name:
                    user.display_name = full_name
                if not user.avatar_url:
                    user.avatar_url = avatar_url or get_random_default_avatar()
                user.is_active = True
                await self.db.commit()
                await self.db.refresh(user)

        # 3. If user still does not exist, create new user
        if not user:
            base_username = re.sub(r'[^a-zA-Z0-9_]', '_', email.split('@')[0])[:20]
            candidate_username = base_username
            stmt_check = select(User).where(User.username == candidate_username)
            res_check = await self.db.execute(stmt_check)
            if res_check.scalar_one_or_none():
                candidate_username = f"{base_username}_{secrets.randbelow(9000) + 1000}"

            user = User(
                username=candidate_username,
                display_name=full_name or candidate_username,
                email=email,
                google_id=google_id,
                avatar_url=avatar_url or get_random_default_avatar(),
                is_active=True,
                hashed_password=None,
            )
            self.db.add(user)
            await self.db.commit()
            await self.db.refresh(user)

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản này đã bị khóa hoặc vô hiệu hóa.",
            )

        access_token = create_access_token(str(user.id))
        refresh_token, jti, expire_seconds = create_refresh_token(str(user.id))
        await store_refresh_token(str(user.id), jti, expire_seconds)

        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            user=UserResponse.model_validate(user),
        )

    async def forgot_password(
        self,
        payload: ForgotPasswordRequest,
        background_tasks: BackgroundTasks,
    ) -> MessageResponse:
        """Issue password reset OTP to registered email."""
        clean_email = payload.email.lower().strip()

        async with acquire_redis_lock(f"lock:forgot_password:{clean_email}", timeout=10):
            # Check if user exists
            stmt = select(User).where(User.email == clean_email)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()

            if not user:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Không tìm thấy tài khoản nào liên kết với email này.",
                )

            if not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Tài khoản chưa được kích hoạt. Vui lòng hoàn tất xác thực đăng ký trước.",
                )

            if not user.hashed_password and user.google_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Tài khoản này được đăng ký qua Google. Vui lòng sử dụng Đăng nhập bằng Google.",
                )

            # Check cooldown
            if await is_otp_cooldown_active(clean_email, purpose="forgot_password"):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Vui lòng đợi 60 giây trước khi yêu cầu mã OTP mới.",
                )

            # Generate 6-digit OTP
            otp = f"{secrets.randbelow(900000) + 100000}"
            await set_otp(
                clean_email,
                otp,
                expire_seconds=settings.otp_expired_minutes * 60,
                purpose="forgot_password",
            )
            await set_otp_cooldown(
                clean_email,
                cooldown_seconds=settings.otp_resend_cooldown_seconds,
                purpose="forgot_password",
            )

            # Send email via background task
            background_tasks.add_task(send_forgot_password_otp_email, clean_email, otp)

            return MessageResponse(
                message="Mã xác thực đặt lại mật khẩu đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư."
            )

    async def verify_reset_otp(
        self,
        payload: VerifyResetOtpRequest,
    ) -> VerifyResetOtpResponse:
        """Verify password reset OTP and issue short-lived password reset token."""
        clean_email = payload.email.lower().strip()

        async with acquire_redis_lock(f"lock:forgot_password:{clean_email}", timeout=10):
            # Check user exists
            stmt = select(User).where(User.email == clean_email)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()

            if not user or not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Không tìm thấy tài khoản hợp lệ liên kết với email này.",
                )

            stored_otp = await get_otp(clean_email, purpose="forgot_password")
            if not stored_otp or str(stored_otp) != payload.otp.strip():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Mã OTP không chính xác hoặc đã hết hạn.",
                )

            # Consume OTP
            await delete_otp(clean_email, purpose="forgot_password")

            # Generate 15-minute reset token
            reset_token = create_password_reset_token(str(user.id), clean_email)

            return VerifyResetOtpResponse(
                reset_token=reset_token,
                message="Xác thực mã OTP thành công. Vui lòng thiết lập mật khẩu mới.",
            )

    async def reset_password(
        self,
        payload: ResetPasswordRequest,
    ) -> MessageResponse:
        """Verify reset token or OTP, then update password and revoke old sessions."""
        user = None

        if payload.reset_token:
            token_data = decode_token(payload.reset_token)
            if not token_data or token_data.get("type") != "password_reset":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng thực hiện lại.",
                )

            user_id_str = token_data.get("sub")
            try:
                user_uuid = uuid.UUID(user_id_str)
            except (ValueError, TypeError) as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Phiên đặt lại mật khẩu không hợp lệ. Vui lòng thực hiện lại từ đầu.",
                ) from exc

            stmt = select(User).where(User.id == user_uuid)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()

            if not user or not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Không tìm thấy tài khoản hợp lệ.",
                )
        else:
            clean_email = str(payload.email).lower().strip()
            async with acquire_redis_lock(f"lock:forgot_password:{clean_email}", timeout=10):
                stored_otp = await get_otp(clean_email, purpose="forgot_password")
                if not stored_otp or str(stored_otp) != (payload.otp or "").strip():
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Mã OTP không chính xác hoặc đã hết hạn.",
                    )

                stmt = select(User).where(User.email == clean_email)
                result = await self.db.execute(stmt)
                user = result.scalar_one_or_none()

                if not user or not user.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Không tìm thấy tài khoản hợp lệ.",
                    )

                await delete_otp(clean_email, purpose="forgot_password")

        # Update password
        user.hashed_password = hash_password(payload.new_password)
        await self.db.commit()

        # Revoke all existing refresh tokens for security
        await revoke_all_user_refresh_tokens(str(user.id))

        return MessageResponse(
            message="Đặt lại mật khẩu thành công! Vui lòng đăng nhập với mật khẩu mới."
        )

    async def logout(self, user_id: str, refresh_token_str: str | None = None) -> MessageResponse:
        """Revoke refresh token on logout."""
        if refresh_token_str:
            token_data = decode_token(refresh_token_str)
            if token_data and token_data.get("jti"):
                await revoke_refresh_token(user_id, token_data["jti"])
        else:
            await revoke_all_user_refresh_tokens(user_id)

        return MessageResponse(message="Đăng xuất thành công.")


def get_auth_service(db: AsyncSession = Depends(get_db)) -> AuthService:
    """Dependency injector for AuthService."""
    return AuthService(db)
