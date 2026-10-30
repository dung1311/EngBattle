import secrets
import uuid
from fastapi import BackgroundTasks, Depends, HTTPException, status
from starlette.concurrency import run_in_threadpool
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
    increment_otp_attempts,
    is_otp_cooldown_active,
    is_refresh_token_valid,
    reset_otp_attempts,
    revoke_all_user_refresh_tokens,
    revoke_refresh_token,
    set_otp,
    set_otp_cooldown,
    store_refresh_token,
)
from app.core.security import (
    async_hash_password,
    async_verify_password,
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    decode_token,
)
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    MessageResponse,
    ResetPasswordRequest,
    ResendOtpRequest,
    TokenResponse,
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
        """Register a new user account with email & OTP verification."""
        clean_email = payload.email.lower().strip()
        default_display_name = clean_email.split('@')[0]

        # Acquire distributed lock for registration
        async with acquire_redis_lock(f"lock:register:{clean_email}", timeout=10):
            stmt = select(User).where(User.email == clean_email)
            result = await self.db.execute(stmt)
            existing_user = result.scalar_one_or_none()

            if existing_user:
                if not existing_user.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
                    )
                if existing_user.is_verified:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Tài khoản email đã được đăng ký. Vui lòng đăng nhập để sử dụng.",
                    )
                # Update credentials for unverified user
                if not existing_user.display_name:
                    existing_user.display_name = default_display_name
                existing_user.hashed_password = await async_hash_password(payload.password)
                if not existing_user.avatar_url:
                    existing_user.avatar_url = get_random_default_avatar()
                await self.db.commit()
            else:
                hashed = await async_hash_password(payload.password)
                new_user = User(
                    display_name=default_display_name,
                    email=clean_email,
                    avatar_url=get_random_default_avatar(),
                    hashed_password=hashed,
                    is_active=True,
                    is_verified=False,
                )
                try:
                    self.db.add(new_user)
                    await self.db.commit()
                except IntegrityError:
                    await self.db.rollback()
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Email đã được đăng ký.",
                    )

            # Generate numeric OTP and store in Redis
            otp = f"{secrets.randbelow(900000) + 100000}"
            await set_otp(
                clean_email,
                otp,
                expire_seconds=settings.otp_expired_minutes * 60,
                purpose="register",
            )
            await set_otp_cooldown(
                clean_email,
                cooldown_seconds=settings.otp_resend_cooldown_seconds,
                purpose="register",
            )
            await reset_otp_attempts(clean_email, purpose="register")

            # Schedule OTP email delivery
            background_tasks.add_task(send_otp_email, clean_email, otp)

            return MessageResponse(
                message=f"Mã OTP đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản."
            )

    async def verify_otp(self, payload: VerifyOtpRequest) -> TokenResponse:
        """Verify OTP, activate user account, and issue token pair."""
        clean_email = payload.email.lower().strip()

        # Increment attempt counter first (atomic INCR on Redis)
        attempts = await increment_otp_attempts(
            clean_email,
            purpose="register",
            expire_seconds=settings.otp_expired_minutes * 60,
        )
        if attempts > settings.otp_max_failed_attempts:
            await delete_otp(clean_email, purpose="register")
            await reset_otp_attempts(clean_email, purpose="register")
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Bạn đã nhập sai mã OTP quá {settings.otp_max_failed_attempts} lần. Mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới.",
            )

        saved_otp = await get_otp(clean_email, purpose="register")
        if not saved_otp or str(saved_otp) != payload.otp.strip():
            if attempts == settings.otp_max_failed_attempts:
                await delete_otp(clean_email, purpose="register")
                await reset_otp_attempts(clean_email, purpose="register")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Bạn đã nhập sai mã OTP quá {settings.otp_max_failed_attempts} lần. Mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Mã OTP không chính xác hoặc đã hết hạn. Bạn còn {settings.otp_max_failed_attempts - attempts} lần thử.",
            )

        stmt = select(User).where(User.email == clean_email)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy tài khoản người dùng.",
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
            )

        # Mark user as verified
        user.is_verified = True
        await self.db.commit()
        await self.db.refresh(user)

        # Delete consumed OTP and reset attempt counter
        await delete_otp(clean_email, purpose="register")
        await reset_otp_attempts(clean_email, purpose="register")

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

        if await is_otp_cooldown_active(clean_email, purpose="register"):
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

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
            )

        if user.is_verified:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tài khoản này đã được kích hoạt. Bạn có thể đăng nhập ngay.",
            )

        otp = f"{secrets.randbelow(900000) + 100000}"
        await set_otp(
            clean_email,
            otp,
            expire_seconds=settings.otp_expired_minutes * 60,
            purpose="register",
        )
        await set_otp_cooldown(
            clean_email,
            cooldown_seconds=settings.otp_resend_cooldown_seconds,
            purpose="register",
        )
        await reset_otp_attempts(clean_email, purpose="register")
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

        password_valid = await async_verify_password(payload.password, user.hashed_password) if user else False
        if not user or not user.hashed_password or not password_valid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email hoặc mật khẩu không đúng.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
            )

        if not user.is_verified:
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

        # Verify token identifier against Redis whitelist
        if not await is_refresh_token_valid(user_id_str, jti):
            await revoke_all_user_refresh_tokens(user_id_str)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Phiên làm việc đã hết hiệu lực vì lý do bảo mật. Vui lòng đăng nhập lại.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Revoke existing refresh token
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

        if not user.is_verified:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản chưa được kích hoạt. Vui lòng xác thực email.",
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
            id_info = await run_in_threadpool(
                google_id_token.verify_oauth2_token,
                id_token_str,
                google_requests.Request(),
                settings.google_client_id,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mã xác thực Google không hợp lệ hoặc đã hết hạn.",
            ) from exc

        if not id_info.get("email_verified"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email Google của bạn chưa được xác thực. Vui lòng xác thực email với Google trước.",
            )

        google_id = id_info.get("sub")
        email = (id_info.get("email") or "").lower().strip()
        full_name = id_info.get("name")

        if not email or not google_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể lấy thông tin email hoặc định danh từ Google.",
            )

        # Query user by Google identifier
        stmt = select(User).where(User.google_id == google_id)
        result = await self.db.execute(stmt)
        user = result.scalar_one_or_none()

        # Query user by email to link account
        if not user:
            stmt = select(User).where(User.email == email)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()
            if user:
                if not user.is_active:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
                    )
                user.google_id = google_id
                if not user.display_name and full_name:
                    user.display_name = full_name
                # Assign default random avatar
                if not user.avatar_url or "googleusercontent.com" in user.avatar_url:
                    user.avatar_url = get_random_default_avatar()
                if not user.is_verified:
                    user.is_verified = True
                    user.hashed_password = None
                await self.db.commit()
                await self.db.refresh(user)

        # Create new user record
        if not user:
            user = User(
                display_name=full_name or email.split('@')[0],
                email=email,
                google_id=google_id,
                avatar_url=get_random_default_avatar(),
                is_active=True,
                is_verified=True,
                hashed_password=None,
            )
            self.db.add(user)
            await self.db.commit()
            await self.db.refresh(user)
        else:
            if not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
                )
            # Assign default random avatar
            if not user.avatar_url or "googleusercontent.com" in user.avatar_url:
                user.avatar_url = get_random_default_avatar()
                await self.db.commit()
                await self.db.refresh(user)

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
        generic_response = MessageResponse(
            message="Nếu email này tồn tại trong hệ thống và hợp lệ, mã xác thực đã được gửi đến hộp thư của bạn."
        )

        async with acquire_redis_lock(f"lock:forgot_password:{clean_email}", timeout=10):
            # Enforce uniform cooldown for all requests regardless of user existence to prevent enumeration
            if await is_otp_cooldown_active(clean_email, purpose="forgot_password"):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Vui lòng đợi {settings.otp_resend_cooldown_seconds} giây trước khi yêu cầu mã OTP mới.",
                )

            await set_otp_cooldown(
                clean_email,
                cooldown_seconds=settings.otp_resend_cooldown_seconds,
                purpose="forgot_password",
            )

            # Check if user exists
            stmt = select(User).where(User.email == clean_email)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()

            # Prevent user enumeration: return identical message if account is missing, inactive, unverified, or google-only
            if not user or not user.is_active or not user.is_verified or not user.hashed_password:
                return generic_response

            # Generate 6-digit OTP
            otp = f"{secrets.randbelow(900000) + 100000}"
            await set_otp(
                clean_email,
                otp,
                expire_seconds=settings.otp_expired_minutes * 60,
                purpose="forgot_password",
            )
            await reset_otp_attempts(clean_email, purpose="forgot_password")

            # Send email via background task
            background_tasks.add_task(send_forgot_password_otp_email, clean_email, otp)

            return generic_response

    async def verify_reset_otp(
        self,
        payload: VerifyResetOtpRequest,
    ) -> VerifyResetOtpResponse:
        """Verify password reset OTP and issue short-lived password reset token."""
        clean_email = payload.email.lower().strip()

        async with acquire_redis_lock(f"lock:forgot_password:{clean_email}", timeout=10):
            # Increment attempt counter first (atomic INCR on Redis)
            attempts = await increment_otp_attempts(
                clean_email,
                purpose="forgot_password",
                expire_seconds=settings.otp_expired_minutes * 60,
            )
            if attempts > settings.otp_max_failed_attempts:
                await delete_otp(clean_email, purpose="forgot_password")
                await reset_otp_attempts(clean_email, purpose="forgot_password")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Bạn đã nhập sai mã OTP quá {settings.otp_max_failed_attempts} lần. Mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới.",
                )

            stored_otp = await get_otp(clean_email, purpose="forgot_password")
            if not stored_otp or str(stored_otp) != payload.otp.strip():
                if attempts == settings.otp_max_failed_attempts:
                    await delete_otp(clean_email, purpose="forgot_password")
                    await reset_otp_attempts(clean_email, purpose="forgot_password")
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Bạn đã nhập sai mã OTP quá {settings.otp_max_failed_attempts} lần. Mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới.",
                    )
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Mã OTP không chính xác hoặc đã hết hạn. Bạn còn {settings.otp_max_failed_attempts - attempts} lần thử.",
                )

            # OTP is confirmed valid! Now check user existence and active status
            stmt = select(User).where(User.email == clean_email)
            result = await self.db.execute(stmt)
            user = result.scalar_one_or_none()

            if not user or not user.is_active or not user.is_verified:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Tài khoản không hợp lệ hoặc đã bị khóa.",
                )

            # Consume OTP and reset attempt counter
            await delete_otp(clean_email, purpose="forgot_password")
            await reset_otp_attempts(clean_email, purpose="forgot_password")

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

            if not user:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Không tìm thấy tài khoản hợp lệ.",
                )

            if not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Tài khoản của bạn đã bị khóa bởi quản trị viên.",
                )
            if not user.is_verified:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Tài khoản chưa được kích hoạt. Vui lòng xác thực email.",
                )
        else:
            clean_email = str(payload.email).lower().strip()
            async with acquire_redis_lock(f"lock:forgot_password:{clean_email}", timeout=10):
                attempts = await increment_otp_attempts(
                    clean_email,
                    purpose="forgot_password",
                    expire_seconds=settings.otp_expired_minutes * 60,
                )
                if attempts > settings.otp_max_failed_attempts:
                    await delete_otp(clean_email, purpose="forgot_password")
                    await reset_otp_attempts(clean_email, purpose="forgot_password")
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Bạn đã nhập sai mã OTP quá {settings.otp_max_failed_attempts} lần. Mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới.",
                    )

                stored_otp = await get_otp(clean_email, purpose="forgot_password")
                if not stored_otp or str(stored_otp) != (payload.otp or "").strip():
                    if attempts == settings.otp_max_failed_attempts:
                        await delete_otp(clean_email, purpose="forgot_password")
                        await reset_otp_attempts(clean_email, purpose="forgot_password")
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Bạn đã nhập sai mã OTP quá {settings.otp_max_failed_attempts} lần. Mã OTP đã bị vô hiệu hóa. Vui lòng yêu cầu gửi lại mã mới.",
                        )
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Mã OTP không chính xác hoặc đã hết hạn. Bạn còn {settings.otp_max_failed_attempts - attempts} lần thử.",
                    )

                # OTP is verified! Now check user in database
                stmt = select(User).where(User.email == clean_email)
                result = await self.db.execute(stmt)
                user = result.scalar_one_or_none()

                if not user or not user.is_active or not user.is_verified:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Tài khoản không hợp lệ hoặc đã bị khóa.",
                    )

                await delete_otp(clean_email, purpose="forgot_password")
                await reset_otp_attempts(clean_email, purpose="forgot_password")

        # Update password
        user.hashed_password = await async_hash_password(payload.new_password)
        await self.db.commit()

        # Revoke all active user refresh tokens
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
