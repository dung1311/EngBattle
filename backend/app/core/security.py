import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt

from app.core import settings

def hash_password(password: str) -> str:
    pwd_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str | None) -> bool:
    if not hashed_password:
        return False
    return bcrypt.checkpw(
        password=plain_password.encode('utf-8'),
        hashed_password=hashed_password.encode('utf-8')
    )

def create_access_token(user_id: str, extra_data: dict | None = None) -> str:
    """Generate short-lived JWT access token."""
    payload = (extra_data or {}).copy()
    now = datetime.now(timezone.utc)
    expired_time = now + timedelta(minutes=settings.jwt_access_token_expired_minutes)
    payload.update(
        {
            "sub": str(user_id),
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

def create_refresh_token(user_id: str) -> tuple[str, str, int]:
    """
    Generate long-lived JWT refresh token with unique jti.
    Returns (token_string, jti, expire_seconds).
    """
    jti = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    expire_seconds = settings.jwt_refresh_token_expired_days * 86400
    expired_time = now + timedelta(seconds=expire_seconds)
    payload = {
        "sub": str(user_id),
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

def create_password_reset_token(user_id: str, email: str) -> str:
    """Generate short-lived (15 minutes) JWT password reset token."""
    now = datetime.now(timezone.utc)
    expired_time = now + timedelta(minutes=15)
    payload = {
        "sub": str(user_id),
        "email": email,
        "type": "password_reset",
        "exp": expired_time,
        "iat": now,
    }
    return jwt.encode(
        algorithm=settings.jwt_algorithm,
        payload=payload,
        key=settings.jwt_secret_key,
    )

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

def decode_access_token(token: str) -> dict | None:
    """Alias for backwards compatibility."""
    return decode_token(token)

