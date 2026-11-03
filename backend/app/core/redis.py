from contextlib import asynccontextmanager
from typing import AsyncGenerator
from fastapi import HTTPException, status
import logging
import redis.asyncio as aioredis
from redis.exceptions import LockError
from app.core.config import settings

logger = logging.getLogger("engbattle.redis")

redis_client = aioredis.from_url(
    settings.redis_url,
    decode_responses=True,
    encoding="utf-8"
)

async def get_redis() -> aioredis.Redis:
    return redis_client

@asynccontextmanager
async def acquire_redis_lock(
    lock_name: str,
    timeout: int = 10,
    blocking_timeout: float = 0.5
) -> AsyncGenerator[None, None]:
    """
    Acquires a distributed Redis lock.
    Raises HTTPException 429 if unable to acquire within blocking_timeout.
    """
    lock = redis_client.lock(
        name=lock_name,
        timeout=timeout,
        blocking=True,
        blocking_timeout=blocking_timeout
    )
    acquired = await lock.acquire()
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Hệ thống đang xử lý yêu cầu cho tài khoản này. Vui lòng đợi trong giây lát."
        )
    try:
        yield
    finally:
        try:
            await lock.release()
        except LockError as release_err:
            logger.warning("Redis lock %s expired before release: %s", lock_name, release_err)


# -------------------------------------------------------------
# OTP Helpers
# -------------------------------------------------------------
async def set_otp(email: str, otp: str, expire_seconds: int = 300, purpose: str = "register") -> None:
    await redis_client.set(f"otp:{purpose}:{email}", otp, ex=expire_seconds)

async def get_otp(email: str, purpose: str = "register") -> str | None | bytes:
    return await redis_client.get(f"otp:{purpose}:{email}")

async def delete_otp(email: str, purpose: str = "register") -> None:
    await redis_client.delete(f"otp:{purpose}:{email}")

async def set_otp_cooldown(email: str, cooldown_seconds: int = 60, purpose: str = "register") -> None:
    await redis_client.set(f"otp:cooldown:{purpose}:{email}", "active", ex=cooldown_seconds)

async def is_otp_cooldown_active(email: str, purpose: str = "register") -> bool:
    val = await redis_client.get(f"otp:cooldown:{purpose}:{email}")
    return val is not None

async def increment_otp_attempts(email: str, purpose: str = "register", expire_seconds: int = 300) -> int:
    """Increment failed OTP attempt count and set TTL."""
    key = f"otp_attempts:{purpose}:{email}"
    attempts = await redis_client.incr(key)
    if attempts == 1:
        await redis_client.expire(key, expire_seconds)
    return attempts

async def increment_otp_issue_count(email: str, purpose: str, window_seconds: int) -> tuple[int, int]:
    """
    Increment the number of OTPs issued to an email within a fixed time window.

    Parameters:
        email: Recipient address.
        purpose: OTP purpose key.
        window_seconds: Length of the counting window, started by the first issue.

    Returns:
        Tuple of the issue count in the current window and the remaining window seconds.
    """
    key = f"otp_issues:{purpose}:{email}"
    count = await redis_client.incr(key)
    if count == 1:
        await redis_client.expire(key, window_seconds)
    ttl = await redis_client.ttl(key)
    return count, max(ttl, 0)

async def reset_otp_attempts(email: str, purpose: str = "register") -> None:
    """Delete failed OTP attempt counter."""
    await redis_client.delete(f"otp_attempts:{purpose}:{email}")


# -------------------------------------------------------------
# Refresh Token Whitelist & Revocation Helpers
# -------------------------------------------------------------
async def store_refresh_token(user_id: str, jti: str, expire_seconds: int) -> None:
    await redis_client.set(f"refresh:{user_id}:{jti}", "valid", ex=expire_seconds)

REFRESH_TOKEN_ROTATED = "rotated"
REFRESH_TOKEN_MISSING = "missing"
REFRESH_TOKEN_VALID = "valid"

_rotate_refresh_token_script = redis_client.register_script(
    """
    local value = redis.call('GET', KEYS[1])
    if value == 'valid' then
        redis.call('SET', KEYS[1], 'rotated', 'EX', tonumber(ARGV[1]))
        return 'valid'
    end
    if value == 'rotated' then
        return 'rotated'
    end
    return 'missing'
    """
)


async def rotate_refresh_token(user_id: str, jti: str) -> str:
    """
    Atomically consume a whitelisted refresh token, keeping it as rotated for the reuse grace period.

    Parameters:
        user_id: Owner user identifier.
        jti: Refresh token identifier.

    Returns:
        REFRESH_TOKEN_VALID when the token was valid and is now rotated,
        REFRESH_TOKEN_ROTATED when it was already rotated within the grace period,
        REFRESH_TOKEN_MISSING when it is unknown, revoked, or past the grace period.
    """
    return await _rotate_refresh_token_script(
        keys=[f"refresh:{user_id}:{jti}"],
        args=[settings.refresh_token_reuse_grace_seconds],
    )

async def revoke_refresh_token(user_id: str, jti: str) -> None:
    await redis_client.delete(f"refresh:{user_id}:{jti}")

async def store_password_reset_token(jti: str, user_id: str, expire_seconds: int) -> None:
    """
    Whitelist a password reset token identifier until it expires.

    Parameters:
        jti: Password reset token identifier.
        user_id: Owner user identifier.
        expire_seconds: Lifetime of the whitelist entry in seconds.
    """
    await redis_client.set(f"pwd_reset:{jti}", user_id, ex=expire_seconds)


async def consume_password_reset_token(jti: str) -> bool:
    """
    Atomically remove a password reset token identifier from the whitelist.

    Parameters:
        jti: Password reset token identifier.

    Returns:
        True when the token was whitelisted and is now consumed, False otherwise.
    """
    return await redis_client.delete(f"pwd_reset:{jti}") == 1


async def revoke_all_user_refresh_tokens(user_id: str) -> None:
    keys = []
    async for key in redis_client.scan_iter(f"refresh:{user_id}:*"):
        keys.append(key)
    if keys:
        await redis_client.delete(*keys)
