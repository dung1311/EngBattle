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

async def reset_otp_attempts(email: str, purpose: str = "register") -> None:
    """Delete failed OTP attempt counter."""
    await redis_client.delete(f"otp_attempts:{purpose}:{email}")


# -------------------------------------------------------------
# Refresh Token Whitelist & Revocation Helpers
# -------------------------------------------------------------
async def store_refresh_token(user_id: str, jti: str, expire_seconds: int) -> None:
    await redis_client.set(f"refresh:{user_id}:{jti}", "valid", ex=expire_seconds)

async def is_refresh_token_valid(user_id: str, jti: str) -> bool:
    val = await redis_client.get(f"refresh:{user_id}:{jti}")
    return val == "valid"

async def revoke_refresh_token(user_id: str, jti: str) -> None:
    await redis_client.delete(f"refresh:{user_id}:{jti}")

async def revoke_all_user_refresh_tokens(user_id: str) -> None:
    keys = []
    async for key in redis_client.scan_iter(f"refresh:{user_id}:*"):
        keys.append(key)
    if keys:
        await redis_client.delete(*keys)
