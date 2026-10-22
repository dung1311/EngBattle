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

def create_access_token(data: dict) -> str:
    payload = data.copy()
    now = datetime.now(timezone.utc)
    expired_time = now + timedelta(minutes=settings.jwt_access_token_expired_minutes)
    payload.update(
        {
            "exp": expired_time,
            "iat": now
        }
    )
    return jwt.encode(
        algorithm=settings.jwt_algorithm,
        payload=payload,
        key=settings.jwt_secret_key
    )

def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(jwt=token, algorithms=[settings.jwt_algorithm], key=settings.jwt_secret_key)
        return payload
    except jwt.PyJWTError:
        return None
