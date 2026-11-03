from fastapi import HTTPException, status
from limits import parse
from starlette.requests import Request
from slowapi import Limiter
from app.core.config import settings
from app.core.exceptions import RATE_LIMIT_EXCEEDED_MESSAGE

def get_real_client_ip(request: Request) -> str:
    """
    Extracts client IP address using X-Real-IP header or direct client host.
    Header X-Forwarded-For is omitted from evaluation.
    """
    real_ip = request.headers.get("X-Real-IP")
    if real_ip:
        return real_ip.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "127.0.0.1"

limiter = Limiter(
    key_func=get_real_client_ip,
    storage_uri=settings.redis_url
)

def enforce_key_rate_limit(limit_value: str, scope: str, key: str) -> None:
    """
    Consume one hit of a named rate limit for an arbitrary key.

    Parameters:
        limit_value: Rate limit expression such as "5/minute".
        scope: Namespace identifier of the limited action.
        key: Identifier the limit is counted for, such as a client IP or a user ID.

    Raises:
        HTTPException: 429 when the limit is exceeded.
    """
    if not limiter.enabled:
        return
    if not limiter.limiter.hit(parse(limit_value), scope, key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=RATE_LIMIT_EXCEEDED_MESSAGE,
        )

def enforce_rate_limit(request: Request, limit_value: str, scope: str) -> None:
    """
    Consume one hit of a named rate limit for the client IP of the request.

    Parameters:
        request: Incoming HTTP request.
        limit_value: Rate limit expression such as "5/minute".
        scope: Namespace identifier of the limited action.

    Raises:
        HTTPException: 429 when the limit is exceeded.
    """
    enforce_key_rate_limit(limit_value, scope, get_real_client_ip(request))
