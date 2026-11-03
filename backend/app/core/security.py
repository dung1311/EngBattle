import secrets
import uuid
from datetime import datetime, timezone, timedelta
from functools import lru_cache
import bcrypt
import jwt
from starlette.concurrency import run_in_threadpool

from app.core import settings

def hash_password(password: str) -> str:
    """Generate bcrypt hash for password string."""
    pwd_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')

async def async_hash_password(password: str) -> str:
    """Execute password hashing in worker thread pool."""
    return await run_in_threadpool(hash_password, password)

def verify_password(plain_password: str, hashed_password: str | None) -> bool:
    """Verify plain password against hashed password."""
    if not hashed_password:
        return False
    return bcrypt.checkpw(
        password=plain_password.encode('utf-8'),
        hashed_password=hashed_password.encode('utf-8')
    )

async def async_verify_password(plain_password: str, hashed_password: str | None) -> bool:
    """Execute password verification in worker thread pool."""
    if not hashed_password:
        return False
    return await run_in_threadpool(verify_password, plain_password, hashed_password)

@lru_cache(maxsize=1)
def _get_dummy_password_hash() -> str:
    """Return a bcrypt hash of a random secret, generated once per process."""
    return hash_password(secrets.token_urlsafe(16))


async def async_verify_password_constant_time(plain_password: str, hashed_password: str | None) -> bool:
    """
    Verify a password in the worker thread pool, always performing one bcrypt check.

    Parameters:
        plain_password: Password supplied by the client.
        hashed_password: Stored bcrypt hash, or None when the account is missing or has no password.

    Returns:
        True when the password matches the stored hash; False otherwise, including when no hash is given.
    """
    if not hashed_password:
        await run_in_threadpool(verify_password, plain_password, _get_dummy_password_hash())
        return False
    return await run_in_threadpool(verify_password, plain_password, hashed_password)

def create_access_token(user_id: str, token_version: int, extra_data: dict | None = None) -> str:
    """
    Generate short-lived JWT access token.

    Parameters:
        user_id: Owner user identifier.
        token_version: Current token version of the user, stored in the "ver" claim.
        extra_data: Additional claims merged into the payload.

    Returns:
        The encoded access token.
    """
    payload = (extra_data or {}).copy()
    now = datetime.now(timezone.utc)
    expired_time = now + timedelta(minutes=settings.jwt_access_token_expired_minutes)
    payload.update(
        {
            "sub": str(user_id),
            "ver": token_version,
            "type": "access",
            "exp": expired_time,
            "iat": now,
        }
    )
    return jwt.encode(
        algorithm=settings.jwt_algorithm,
        payload=payload,
        key=settings.jwt_secret_key,
    )

def create_refresh_token(user_id: str, token_version: int) -> tuple[str, str, int]:
    """
    Generate long-lived JWT refresh token with unique jti.

    Parameters:
        user_id: Owner user identifier.
        token_version: Current token version of the user, stored in the "ver" claim.

    Returns:
        A tuple of (encoded token, token identifier, lifetime in seconds).
    """
    jti = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    expire_seconds = settings.jwt_refresh_token_expired_days * 86400
    expired_time = now + timedelta(seconds=expire_seconds)
    payload = {
        "sub": str(user_id),
        "ver": token_version,
        "jti": jti,
        "type": "refresh",
        "exp": expired_time,
        "iat": now,
    }
    token = jwt.encode(
        algorithm=settings.jwt_algorithm,
        payload=payload,
        key=settings.jwt_secret_key,
    )
    return token, jti, expire_seconds

def create_password_reset_token(user_id: str, email: str) -> tuple[str, str, int]:
    """
    Generate a short-lived single-use JWT password reset token.

    Parameters:
        user_id: Owner user identifier.
        email: Owner email address.

    Returns:
        A tuple of (encoded token, token identifier, lifetime in seconds).
    """
    now = datetime.now(timezone.utc)
    expire_seconds = settings.jwt_password_reset_token_expired_minutes * 60
    jti = uuid.uuid4().hex
    payload = {
        "sub": str(user_id),
        "email": email,
        "jti": jti,
        "type": "password_reset",
        "exp": now + timedelta(seconds=expire_seconds),
        "iat": now,
    }
    token = jwt.encode(
        algorithm=settings.jwt_algorithm,
        payload=payload,
        key=settings.jwt_secret_key,
    )
    return token, jti, expire_seconds

def is_token_version_current(payload: dict, token_version: int) -> bool:
    """
    Check whether a decoded access or refresh token was issued for the current token version of its user.

    Parameters:
        payload: Decoded JWT payload.
        token_version: Current token version of the user.

    Returns:
        True when the "ver" claim is an integer equal to token_version; False when it differs or is missing.
    """
    version = payload.get("ver")
    return type(version) is int and version == token_version

def decode_token(token: str) -> dict | None:
    """Decode and validate signature/expiration of any JWT token."""
    try:
        payload = jwt.decode(
            jwt=token,
            algorithms=[settings.jwt_algorithm],
            key=settings.jwt_secret_key
        )
        return payload
    except jwt.PyJWTError:
        return None

