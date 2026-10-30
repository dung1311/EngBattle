from starlette.requests import Request
from slowapi import Limiter
from app.core.config import settings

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
