from datetime import datetime, timezone, timedelta
from typing import Callable
from fastapi import Depends, HTTPException, status

from app.core.deps import get_current_user
from app.core.redis import redis_client
from app.models.user import User

VIETNAM_TZ = timezone(timedelta(hours=7))

def get_vietnam_now() -> datetime:
    """Get current datetime in Vietnam timezone (UTC+7)."""
    return datetime.now(VIETNAM_TZ)

def get_vietnam_today_str() -> str:
    """Get current date string YYYY-MM-DD in Vietnam timezone."""
    return get_vietnam_now().strftime("%Y-%m-%d")

def get_seconds_until_midnight_vn() -> int:
    """Calculate remaining seconds until 23:59:59 tonight in Vietnam timezone."""
    now = get_vietnam_now()
    midnight = now.replace(hour=23, minute=59, second=59, microsecond=999999)
    diff = int((midnight - now).total_seconds())
    return max(diff, 60)

def require_tier(required_tier: str = "pro") -> Callable:
    """
    FastAPI dependency guard that checks if the authenticated user has the required tier.
    Raises HTTP 403 Forbidden if user is on Free tier or Pro has expired.
    """
    async def tier_checker(current_user: User = Depends(get_current_user)) -> User:
        if required_tier == "pro" and not current_user.is_pro:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chức năng này chỉ dành cho tài khoản Pro. Vui lòng nâng cấp để trải nghiệm.",
            )
        return current_user

    return tier_checker

def check_daily_quota(
    feature_key: str,
    free_limit: int,
    pro_limit: int | None = None,
) -> Callable:
    """
    FastAPI dependency guard that increments and enforces daily usage quotas via Redis.
    Free users are restricted to free_limit per day.
    Pro users are unlimited if pro_limit is None, or limited to pro_limit per day.
    Counters automatically expire at midnight (Vietnam time UTC+7).
    """
    async def quota_checker(current_user: User = Depends(get_current_user)) -> dict:
        is_pro = current_user.is_pro

        # Pro users with unlimited access
        if is_pro and pro_limit is None:
            return {
                "feature": feature_key,
                "used": 0,
                "limit": -1,
                "remaining": -1,
                "is_unlimited": True,
            }

        limit = pro_limit if is_pro else free_limit
        today_str = get_vietnam_today_str()
        redis_key = f"quota:{feature_key}:{current_user.id}:{today_str}"

        # Atomic increment in Redis
        used_count = await redis_client.incr(redis_key)
        if used_count == 1:
            seconds_left = get_seconds_until_midnight_vn()
            await redis_client.expire(redis_key, seconds_left)

        if used_count > limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Bạn đã sử dụng hết hạn mức {limit} lượt/ngày cho tính năng này. Hãy nâng cấp tài khoản Pro để sử dụng không giới hạn.",
            )

        remaining = max(0, limit - used_count)
        return {
            "feature": feature_key,
            "used": used_count,
            "limit": limit,
            "remaining": remaining,
            "is_unlimited": False,
        }

    return quota_checker

async def get_user_quota_status(
    user: User,
    feature_key: str,
    feature_name: str,
    free_limit: int,
    pro_limit: int | None = None,
) -> dict:
    """
    Read current daily quota usage without incrementing the counter.
    Used by profile quota query endpoints.
    """
    is_pro = user.is_pro

    if is_pro and pro_limit is None:
        return {
            "feature": feature_key,
            "name": feature_name,
            "used": 0,
            "limit": -1,
            "remaining": -1,
            "is_unlimited": True,
        }

    limit = pro_limit if is_pro else free_limit
    today_str = get_vietnam_today_str()
    redis_key = f"quota:{feature_key}:{user.id}:{today_str}"

    val = await redis_client.get(redis_key)
    used_count = int(val) if val else 0
    remaining = max(0, limit - used_count)

    return {
        "feature": feature_key,
        "name": feature_name,
        "used": used_count,
        "limit": limit,
        "remaining": remaining,
        "is_unlimited": False,
    }
