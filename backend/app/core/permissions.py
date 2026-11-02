import uuid
from typing import Callable
from fastapi import Depends, HTTPException, status

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.redis import redis_client
from app.models.user import User
from app.utils.date import (
    get_vietnam_today_str,
    get_seconds_until_midnight_vn,
)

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

def require_admin() -> Callable:
    """
    FastAPI dependency guard that checks if the authenticated user has the admin role.
    Raises HTTP 403 Forbidden if user is not an admin.
    """
    async def admin_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chức năng này yêu cầu quyền quản trị viên (Admin).",
            )
        return current_user

    return admin_checker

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



async def check_user_match_quota(user: User) -> None:
    """
    Check if the user has remaining match quota for today.
    Raises HTTPException 429 if a free user has reached the 5-match daily limit.
    PRO users are unlimited.
    """
    if user.is_pro:
        return

    val = await redis_client.get(get_match_quota_key(user.id))
    used_count = int(val) if val else 0

    if used_count >= settings.free_match_daily_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Bạn đã sử dụng hết {settings.free_match_daily_limit} lượt thi đấu miễn phí hôm nay. Vui lòng nâng cấp tài khoản PRO để thi đấu không giới hạn.",
        )

def get_match_quota_key(user_id: str | uuid.UUID) -> str:
    """
    Build the Redis key holding today's match play count of a user.

    Parameters:
        user_id: User identifier.

    Returns:
        The Redis key string.
    """
    return f"quota:match_play:{user_id}:{get_vietnam_today_str()}"


_reserve_quota_script = redis_client.register_script(
    """
    local limit = tonumber(ARGV[1])
    local ttl = tonumber(ARGV[2])
    local exceeded = {}
    for i, key in ipairs(KEYS) do
        if tonumber(redis.call('GET', key) or '0') >= limit then
            table.insert(exceeded, i)
        end
    end
    if #exceeded > 0 then
        return exceeded
    end
    for _, key in ipairs(KEYS) do
        if redis.call('INCR', key) == 1 then
            redis.call('EXPIRE', key, ttl)
        end
    end
    return exceeded
    """
)

_release_quota_script = redis_client.register_script(
    """
    for _, key in ipairs(KEYS) do
        if redis.call('DECR', key) <= 0 then
            redis.call('DEL', key)
        end
    end
    return 1
    """
)


async def reserve_match_quota(user_ids: list[uuid.UUID]) -> tuple[list[str], list[uuid.UUID]]:
    """
    Atomically increment today's match quota for all given users, or for none of them.

    Parameters:
        user_ids: Identifiers of non-PRO users entering a match.

    Returns:
        A tuple of (incremented Redis keys, user IDs over the daily limit).
        When the second element is non-empty, no counter was incremented.
    """
    if not user_ids:
        return [], []
    keys = [get_match_quota_key(uid) for uid in user_ids]
    exceeded_positions = await _reserve_quota_script(
        keys=keys,
        args=[settings.free_match_daily_limit, get_seconds_until_midnight_vn()],
    )
    if exceeded_positions:
        return [], [user_ids[int(pos) - 1] for pos in exceeded_positions]
    return keys, []


async def release_quota(keys: list[str]) -> None:
    """
    Atomically decrement quota counters previously incremented by a reserve function.

    Parameters:
        keys: Redis keys returned by reserve_match_quota or reserve_ai_exam_quota.
    """
    if keys:
        await _release_quota_script(keys=keys)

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



def get_ai_exam_quota_key(user_id: str | uuid.UUID) -> str:
    """
    Build the Redis key holding today's AI exam generation count of a user.

    Parameters:
        user_id: User identifier.

    Returns:
        The Redis key string.
    """
    return f"quota:ai_exam_gen:{user_id}:{get_vietnam_today_str()}"


async def reserve_ai_exam_quota(user: User) -> str:
    """
    Atomically reserve one AI exam generation from the user's daily quota.

    Parameters:
        user: User requesting an AI-generated exam.

    Returns:
        The incremented Redis key, to be passed to release_quota when generation fails.

    Raises:
        HTTPException: 429 when the daily limit of the user's tier is reached.
    """
    daily_limit = (
        settings.ai_exam_gen_pro_daily_limit if user.is_pro else settings.ai_exam_gen_free_daily_limit
    )
    key = get_ai_exam_quota_key(user.id)
    exceeded_positions = await _reserve_quota_script(
        keys=[key],
        args=[daily_limit, get_seconds_until_midnight_vn()],
    )
    if exceeded_positions:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Bạn đã sử dụng hết hạn mức {daily_limit} lượt tạo đề bằng AI hôm nay. Vui lòng quay lại vào ngày mai.",
        )
    return key



WRITING_PRACTICE_QUOTA_FEATURE = "writing_practice"
WRITING_MOCK_QUOTA_FEATURE = "writing_mock"


async def reserve_writing_quota(user: User, feature_key: str) -> str:
    """
    Atomically reserve one writing practice submission or mock test start from the user's daily quota.

    Parameters:
        user: Learner consuming the quota.
        feature_key: WRITING_PRACTICE_QUOTA_FEATURE or WRITING_MOCK_QUOTA_FEATURE.

    Returns:
        The incremented Redis key, to be passed to release_quota when the operation fails.

    Raises:
        HTTPException: 429 when the daily limit of the user's tier is reached.
        KeyError: When the feature key is not a writing quota feature.
    """
    limits = {
        WRITING_PRACTICE_QUOTA_FEATURE: (
            settings.writing_practice_free_daily_limit,
            settings.writing_practice_pro_daily_limit,
            "lượt chấm bài luyện Writing",
        ),
        WRITING_MOCK_QUOTA_FEATURE: (
            settings.writing_mock_free_daily_limit,
            settings.writing_mock_pro_daily_limit,
            "lượt thi thử Writing",
        ),
    }
    free_limit, pro_limit, label = limits[feature_key]
    daily_limit = pro_limit if user.is_pro else free_limit
    key = f"quota:{feature_key}:{user.id}:{get_vietnam_today_str()}"
    exceeded_positions = await _reserve_quota_script(
        keys=[key],
        args=[daily_limit, get_seconds_until_midnight_vn()],
    )
    if exceeded_positions:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Bạn đã dùng hết {daily_limit} {label} hôm nay. Vui lòng quay lại vào ngày mai hoặc nâng cấp PRO.",
        )
    return key
