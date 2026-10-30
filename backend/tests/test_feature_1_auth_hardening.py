"""
Comprehensive test suite for Feature 1: User Account Integrity & Auth Hardening.
Tests schema byte limits, security hashing, is_verified vs is_active separation,
Google login linking security, OTP brute-force protection, and email enumeration defense.
"""
import asyncio
import sys
import os
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from datetime import datetime, timezone
import uuid

# Ensure backend directory is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from pydantic import ValidationError
from fastapi import HTTPException

from app.schemas.auth import (
    UserRegisterRequest,
    UserLoginRequest,
    ResetPasswordRequest,
    UserResponse,
    MessageResponse,
    VerifyOtpRequest,
    ResendOtpRequest,
    ForgotPasswordRequest,
    VerifyResetOtpRequest,
)
from app.schemas.admin import AdminUserItem, AdminUserDetailResponse
from app.core.security import (
    hash_password,
    verify_password,
    async_hash_password,
    async_verify_password,
)
from app.models.user import User
from app.api.auth.services import AuthService


class TestFeature1Schemas(unittest.TestCase):
    """Test Pydantic schemas for byte length constraints and is_verified fields."""

    def test_register_password_72_bytes_limit(self):
        """Verify register password accepts <= 72 bytes and rejects > 72 bytes UTF-8."""
        # 70 bytes: should succeed
        valid_pwd = "A1" + "a" * 68
        req = UserRegisterRequest(email="test@example.com", password=valid_pwd)
        self.assertEqual(req.password, valid_pwd)

        # > 72 bytes (73 characters ascii = 73 bytes): should fail with validation error
        invalid_pwd = "A1" + "a" * 71
        with self.assertRaises(ValidationError) as ctx:
            UserRegisterRequest(email="test@example.com", password=invalid_pwd)
        self.assertIn("72 bytes", str(ctx.exception))

        # Multi-byte Vietnamese test: "MậtKhẩuTiếngViệt" has 2-3 bytes per accented char
        # Each 'ậ', 'ế', 'ệ' takes 3 bytes in UTF-8
        vn_pwd_long = "MậtKhẩuBảoMậtRấtCaoChoNgườiDùngViệtNam2026!" * 2
        self.assertGreater(len(vn_pwd_long.encode("utf-8")), 72)
        with self.assertRaises(ValidationError) as ctx:
            UserRegisterRequest(email="test@example.com", password=vn_pwd_long)
        self.assertIn("72 bytes", str(ctx.exception))

    def test_login_password_72_bytes_limit(self):
        """Verify login password rejects > 72 bytes."""
        invalid_pwd = "A" * 73
        with self.assertRaises(ValidationError) as ctx:
            UserLoginRequest(email="test@example.com", password=invalid_pwd)
        self.assertIn("72 bytes", str(ctx.exception))

    def test_reset_password_72_bytes_limit(self):
        """Verify reset password rejects > 72 bytes."""
        invalid_pwd = "A1" + "a" * 71
        with self.assertRaises(ValidationError) as ctx:
            ResetPasswordRequest(
                reset_token="dummy_token",
                new_password=invalid_pwd,
            )
        self.assertIn("72 bytes", str(ctx.exception))

    def test_user_response_has_is_verified(self):
        """Verify UserResponse includes both is_active and is_verified."""
        now = "2026-10-30T10:00:00"
        data = {
            "id": uuid.uuid4(),
            "email": "user@example.com",
            "avatar_initials": "US",
            "is_active": True,
            "is_verified": True,
            "created_at": now,
        }
        resp = UserResponse(**data)
        self.assertTrue(resp.is_active)
        self.assertTrue(resp.is_verified)

        # Ensure is_verified is strictly required (omitting raises ValidationError)
        missing_data = data.copy()
        del missing_data["is_verified"]
        with self.assertRaises(ValidationError):
            UserResponse(**missing_data)

    def test_admin_schemas_include_is_verified(self):
        """Verify Admin user items include is_verified and require it."""
        item = AdminUserItem(
            id=str(uuid.uuid4()),
            email="admin@example.com",
            role="admin",
            tier="pro",
            is_pro=True,
            is_active=True,
            is_verified=True,
        )
        self.assertTrue(item.is_verified)

        # Omitting is_verified from AdminUserItem must raise ValidationError
        with self.assertRaises(ValidationError):
            AdminUserItem(
                id=str(uuid.uuid4()),
                email="admin@example.com",
                role="admin",
                tier="pro",
                is_pro=True,
                is_active=True,
            )

        detail = AdminUserDetailResponse(
            id=str(uuid.uuid4()),
            email="admin@example.com",
            role="admin",
            tier="pro",
            is_pro=True,
            is_active=True,
            is_verified=True,
        )
        self.assertTrue(detail.is_verified)

        with self.assertRaises(ValidationError):
            AdminUserDetailResponse(
                id=str(uuid.uuid4()),
                email="admin@example.com",
                role="admin",
                tier="pro",
                is_pro=True,
                is_active=True,
            )


class TestFeature1Security(unittest.IsolatedAsyncioTestCase):
    """Test async password hashing and verification offloaded to thread pool."""

    async def test_async_password_hashing_and_verification(self):
        """Verify async_hash_password and async_verify_password."""
        raw = "SecurePassword123!"
        hashed = await async_hash_password(raw)
        self.assertTrue(hashed.startswith("$2b$") or hashed.startswith("$2a$"))

        is_valid = await async_verify_password(raw, hashed)
        self.assertTrue(is_valid)

        is_invalid = await async_verify_password("WrongPassword123!", hashed)
        self.assertFalse(is_invalid)

        self.assertFalse(await async_verify_password(raw, None))


class TestFeature1AuthService(unittest.IsolatedAsyncioTestCase):
    """Test AuthService methods for security hardening and is_verified separation."""

    def setUp(self):
        self.mock_db = AsyncMock()
        self.service = AuthService(self.mock_db)

    @patch("app.api.auth.services.run_in_threadpool")
    async def test_google_login_rejects_unverified_email(self, mock_run_pool):
        """Verify Google login raises 400 when email_verified is False."""
        mock_run_pool.return_value = {
            "sub": "google-123",
            "email": "victim@gmail.com",
            "email_verified": False,
            "name": "Victim",
        }
        with patch("app.core.config.settings.google_client_id", "google-client-id"):
            with self.assertRaises(HTTPException) as ctx:
                await self.service.login_with_google("fake-id-token")
            self.assertEqual(ctx.exception.status_code, 400)
            self.assertIn("chưa được xác thực", ctx.exception.detail)

    @patch("app.api.auth.services.run_in_threadpool")
    async def test_google_login_clears_attacker_password_on_unverified_account(self, mock_run_pool):
        """Verify Google login clears hashed_password when linking unverified account."""
        mock_run_pool.return_value = {
            "sub": "google-victim-123",
            "email": "victim@gmail.com",
            "email_verified": True,
            "name": "Victim User",
        }
        # Mock user found by email: unverified account created by attacker
        unverified_user = User(
            id=uuid.uuid4(),
            email="victim@gmail.com",
            hashed_password="attacker_password_hash",
            role="user",
            tier="free",
            is_active=True,
            is_verified=False,
            google_id=None,
            created_at=datetime.now(timezone.utc),
        )

        # 1st query by google_id: None, 2nd query by email: unverified_user
        mock_res_none = MagicMock()
        mock_res_none.scalar_one_or_none.return_value = None

        mock_res_user = MagicMock()
        mock_res_user.scalar_one_or_none.return_value = unverified_user

        self.mock_db.execute.side_effect = [mock_res_none, mock_res_user]

        with patch("app.core.config.settings.google_client_id", "google-client-id"):
            with patch("app.api.auth.services.create_access_token", return_value="access_token"):
                with patch("app.api.auth.services.create_refresh_token", return_value=("refresh_token", "jti", 3600)):
                    with patch("app.api.auth.services.store_refresh_token", new_callable=AsyncMock):
                        resp = await self.service.login_with_google("fake-id-token")

        # Assert: attacker password cleared and is_verified set to True
        self.assertIsNone(unverified_user.hashed_password)
        self.assertTrue(unverified_user.is_verified)
        self.assertEqual(unverified_user.google_id, "google-victim-123")
        self.assertEqual(resp.access_token, "access_token")

    @patch("app.api.auth.services.run_in_threadpool")
    async def test_google_login_preserves_password_on_verified_account(self, mock_run_pool):
        """Verify Google login keeps existing password when user is already verified."""
        mock_run_pool.return_value = {
            "sub": "google-user-456",
            "email": "user@gmail.com",
            "email_verified": True,
            "name": "Legit User",
        }
        legit_user = User(
            id=uuid.uuid4(),
            email="user@gmail.com",
            hashed_password="legit_password_hash",
            role="user",
            tier="free",
            is_active=True,
            is_verified=True,
            google_id=None,
            created_at=datetime.now(timezone.utc),
        )

        mock_res_none = MagicMock()
        mock_res_none.scalar_one_or_none.return_value = None

        mock_res_user = MagicMock()
        mock_res_user.scalar_one_or_none.return_value = legit_user

        self.mock_db.execute.side_effect = [mock_res_none, mock_res_user]

        with patch("app.core.config.settings.google_client_id", "google-client-id"):
            with patch("app.api.auth.services.create_access_token", return_value="access_token"):
                with patch("app.api.auth.services.create_refresh_token", return_value=("refresh_token", "jti", 3600)):
                    with patch("app.api.auth.services.store_refresh_token", new_callable=AsyncMock):
                        await self.service.login_with_google("fake-id-token")

        # Password must be preserved
        self.assertEqual(legit_user.hashed_password, "legit_password_hash")
        self.assertEqual(legit_user.google_id, "google-user-456")

    @patch("app.api.auth.services.run_in_threadpool")
    async def test_google_login_blocks_banned_user(self, mock_run_pool):
        """Verify Google login raises 403 when user is banned (is_active=False)."""
        mock_run_pool.return_value = {
            "sub": "google-banned-789",
            "email": "banned@gmail.com",
            "email_verified": True,
            "name": "Banned User",
        }
        banned_user = User(
            id=uuid.uuid4(),
            email="banned@gmail.com",
            is_active=False,
            is_verified=True,
            google_id="google-banned-789",
        )
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = banned_user
        self.mock_db.execute.return_value = mock_res

        with patch("app.core.config.settings.google_client_id", "google-client-id"):
            with self.assertRaises(HTTPException) as ctx:
                await self.service.login_with_google("fake-id-token")
            self.assertEqual(ctx.exception.status_code, 403)
            self.assertIn("bị khóa", ctx.exception.detail)

    async def test_login_differentiates_banned_vs_unverified(self):
        """Verify login returns 403 with distinct details for banned vs unverified users."""
        hashed = hash_password("ValidPassword123")

        # Case A: Banned user
        banned_user = User(
            id=uuid.uuid4(),
            email="banned@example.com",
            hashed_password=hashed,
            is_active=False,
            is_verified=True,
        )
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = banned_user
        self.mock_db.execute.return_value = mock_res

        with self.assertRaises(HTTPException) as ctx:
            await self.service.login(UserLoginRequest(email="banned@example.com", password="ValidPassword123"))
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("bị khóa", ctx.exception.detail)

        # Case B: Unverified user
        unverified_user = User(
            id=uuid.uuid4(),
            email="unverified@example.com",
            hashed_password=hashed,
            is_active=True,
            is_verified=False,
        )
        mock_res.scalar_one_or_none.return_value = unverified_user
        self.mock_db.execute.return_value = mock_res

        with self.assertRaises(HTTPException) as ctx:
            await self.service.login(UserLoginRequest(email="unverified@example.com", password="ValidPassword123"))
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("chưa được kích hoạt", ctx.exception.detail)

    @patch("app.api.auth.services.acquire_redis_lock")
    @patch("app.api.auth.services.set_otp", new_callable=AsyncMock)
    @patch("app.api.auth.services.set_otp_cooldown", new_callable=AsyncMock)
    @patch("app.api.auth.services.reset_otp_attempts", new_callable=AsyncMock)
    async def test_register_allows_unverified_user_reregistration(
        self, mock_reset_attempts, mock_set_cooldown, mock_set_otp, mock_lock
    ):
        """Verify unverified user can re-register to update password and resend OTP without 400 error."""
        mock_lock.return_value.__aenter__.return_value = None
        mock_lock.return_value.__aexit__.return_value = None

        existing_unverified = User(
            id=uuid.uuid4(),
            email="pending@example.com",
            display_name="old_display",
            hashed_password="old_hash",
            is_active=True,
            is_verified=False,
        )
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = existing_unverified
        self.mock_db.execute.return_value = mock_res

        bg_tasks = MagicMock()
        payload = UserRegisterRequest(email="pending@example.com", password="NewPassword123")
        res = await self.service.register(payload, bg_tasks)

        self.assertIn("Mã OTP đã được gửi", res.message)
        mock_reset_attempts.assert_called_once_with("pending@example.com", purpose="register")

    @patch("app.api.auth.services.get_otp", new_callable=AsyncMock)
    @patch("app.api.auth.services.increment_otp_attempts", new_callable=AsyncMock)
    @patch("app.api.auth.services.delete_otp", new_callable=AsyncMock)
    @patch("app.api.auth.services.reset_otp_attempts", new_callable=AsyncMock)
    async def test_verify_otp_invalidates_after_5_failed_attempts(
        self, mock_reset_attempts, mock_del_otp, mock_incr_attempts, mock_get_otp
    ):
        """Verify entering wrong OTP 5 times deletes OTP and locks out verification."""
        mock_get_otp.return_value = "123456"
        mock_incr_attempts.return_value = 5  # Reached max 5 failed attempts

        payload = VerifyOtpRequest(email="test@example.com", otp="999999")
        with self.assertRaises(HTTPException) as ctx:
            await self.service.verify_otp(payload)

        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("quá 5 lần", ctx.exception.detail)
        mock_del_otp.assert_called_once_with("test@example.com", purpose="register")
        mock_reset_attempts.assert_called_once_with("test@example.com", purpose="register")

    @patch("app.api.auth.services.get_otp", new_callable=AsyncMock)
    @patch("app.api.auth.services.increment_otp_attempts", new_callable=AsyncMock)
    @patch("app.api.auth.services.delete_otp", new_callable=AsyncMock)
    @patch("app.api.auth.services.reset_otp_attempts", new_callable=AsyncMock)
    async def test_verify_otp_increments_before_comparing_and_blocks_burst(
        self, mock_reset_attempts, mock_del_otp, mock_incr_attempts, mock_get_otp
    ):
        """Verify INCR runs before OTP comparison, blocking concurrent guesses immediately."""
        # Simulated scenario: 6th concurrent guess
        mock_incr_attempts.return_value = 6
        payload = VerifyOtpRequest(email="test@example.com", otp="999999")

        with self.assertRaises(HTTPException) as ctx:
            await self.service.verify_otp(payload)

        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("quá 5 lần", ctx.exception.detail)
        # Crucial: get_otp must NOT be evaluated when attempts > 5
        mock_get_otp.assert_not_called()
        mock_del_otp.assert_called_once_with("test@example.com", purpose="register")

    @patch("app.api.auth.services.acquire_redis_lock")
    @patch("app.api.auth.services.is_otp_cooldown_active", new_callable=AsyncMock)
    @patch("app.api.auth.services.set_otp_cooldown", new_callable=AsyncMock)
    async def test_forgot_password_prevents_email_enumeration_and_cooldown_timing(
        self, mock_set_cooldown, mock_is_cooldown, mock_lock
    ):
        """Verify forgot-password returns generic message and enforces uniform cooldown for unknown emails."""
        mock_lock.return_value.__aenter__.return_value = None
        mock_lock.return_value.__aexit__.return_value = None

        mock_is_cooldown.return_value = False
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = None
        self.mock_db.execute.return_value = mock_res

        bg_tasks = MagicMock()
        res1 = await self.service.forgot_password(ForgotPasswordRequest(email="unknown@example.com"), bg_tasks)
        self.assertIn("Nếu email này tồn tại", res1.message)
        # Cooldown must be set even for unknown emails to eliminate enumeration
        mock_set_cooldown.assert_called_once_with(
            "unknown@example.com",
            cooldown_seconds=60,
            purpose="forgot_password",
        )

        # Call again within cooldown window -> 429 must be raised regardless of account existence
        mock_is_cooldown.return_value = True
        with self.assertRaises(HTTPException) as ctx:
            await self.service.forgot_password(ForgotPasswordRequest(email="unknown@example.com"), bg_tasks)
        self.assertEqual(ctx.exception.status_code, 429)

    @patch("app.api.auth.services.acquire_redis_lock")
    @patch("app.api.auth.services.increment_otp_attempts", new_callable=AsyncMock)
    @patch("app.api.auth.services.get_otp", new_callable=AsyncMock)
    async def test_verify_reset_otp_does_not_leak_user_existence(
        self, mock_get_otp, mock_incr_attempts, mock_lock
    ):
        """Verify verify_reset_otp checks OTP first and returns 400 for incorrect OTP without querying DB."""
        mock_lock.return_value.__aenter__.return_value = None
        mock_lock.return_value.__aexit__.return_value = None

        mock_incr_attempts.return_value = 1
        mock_get_otp.return_value = None  # No OTP generated

        payload = VerifyResetOtpRequest(email="any_email@example.com", otp="111111")
        with self.assertRaises(HTTPException) as ctx:
            await self.service.verify_reset_otp(payload)

        # Must return 400 (not 404!), preventing user enumeration
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("không chính xác", ctx.exception.detail)
        # Database query must NOT have been executed
        self.mock_db.execute.assert_not_called()

    @patch("app.api.auth.services.decode_token")
    @patch("app.api.auth.services.is_refresh_token_valid", new_callable=AsyncMock)
    @patch("app.api.auth.services.revoke_refresh_token", new_callable=AsyncMock)
    async def test_refresh_token_requires_verified_user(
        self, mock_revoke, mock_is_valid, mock_decode
    ):
        """Verify refresh_token blocks unverified user with 403."""
        user_id = uuid.uuid4()
        mock_decode.return_value = {
            "sub": str(user_id),
            "jti": "jti-123",
            "type": "refresh",
        }
        mock_is_valid.return_value = True

        unverified_user = User(
            id=user_id,
            email="unverified@example.com",
            is_active=True,
            is_verified=False,
            role="user",
            tier="free",
        )
        mock_res = MagicMock()
        mock_res.scalar_one_or_none.return_value = unverified_user
        self.mock_db.execute.return_value = mock_res

        with self.assertRaises(HTTPException) as ctx:
            await self.service.refresh_token("valid-refresh-token")

        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("chưa được kích hoạt", ctx.exception.detail)


if __name__ == "__main__":
    unittest.main()

