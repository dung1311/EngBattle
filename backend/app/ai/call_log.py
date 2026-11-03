import logging
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal, Optional, get_args

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.database import AsyncSessionLocal
from app.models.ai_api_log import AIApiLog
from app.models.user import User

from .gemini_types import UsageMetadata

if TYPE_CHECKING:
    from .schemas import AIModelPrice

logger = logging.getLogger("engbattle.ai.call_log")

AIActionType = Literal[
    "evaluation",
    "exam_generation",
    "writing_guide_generation",
    "writing_grading",
    "writing_rewrite",
    "writing_draft_feedback",
]
AICallStatus = Literal["success", "failed"]
AIStatsWindowDays = Literal[1, 7, 30]
AI_STATS_WINDOW_DAYS: tuple[int, ...] = get_args(AIStatsWindowDays)
AIUserTier = Literal["free", "pro", "admin", "system"]

AI_CALL_SUCCESS: AICallStatus = "success"
AI_CALL_FAILED: AICallStatus = "failed"
AI_TIER_SYSTEM: AIUserTier = "system"
TOKENS_PER_PRICE_UNIT = 1_000_000
UNKNOWN_MODEL_LABEL = "(không rõ model)"


@dataclass(frozen=True)
class AIUsageOwner:
    """User an AI request is made for, with the tier at request time."""

    user_id: uuid.UUID
    tier: AIUserTier


@dataclass(frozen=True)
class AIUsageGroup:
    """Aggregated AI requests and token usage of one group."""

    key: Optional[str]
    calls: int
    success_calls: int
    failed_calls: int
    users: int
    prompt_tokens: int
    cached_tokens: int
    output_tokens: int
    thoughts_tokens: int
    estimated_cost_usd: float


_ai_usage_owner: ContextVar[Optional[AIUsageOwner]] = ContextVar("ai_usage_owner", default=None)


def ai_usage_owner_from_user(user: User) -> AIUsageOwner:
    """
    Build the usage owner of a user from its role and current tier.

    Parameters:
        user: User the AI request is made for.

    Returns:
        The usage owner.
    """
    if user.role == "admin":
        tier: AIUserTier = "admin"
    elif user.is_pro:
        tier = "pro"
    else:
        tier = "free"
    return AIUsageOwner(user_id=user.id, tier=tier)


@contextmanager
def ai_usage_scope(user: User) -> Iterator[None]:
    """
    Attribute every AI request recorded inside the block, including tasks spawned from it, to a user.

    Parameters:
        user: User the AI requests are made for.
    """
    token = _ai_usage_owner.set(ai_usage_owner_from_user(user))
    try:
        yield
    finally:
        _ai_usage_owner.reset(token)


def estimate_cost_usd(
    price: "AIModelPrice", prompt_tokens: int, cached_tokens: int, output_tokens: int, thoughts_tokens: int
) -> float:
    """
    Estimate the USD cost of token usage of one model from its per-million-token prices.

    Parameters:
        price: Prices of the model the tokens were used with.
        prompt_tokens: Input tokens, including cached input tokens.
        cached_tokens: Cached input tokens.
        output_tokens: Response tokens.
        thoughts_tokens: Thinking tokens, priced as output.

    Returns:
        Estimated cost in USD.
    """
    return (
        max(prompt_tokens - cached_tokens, 0) * price.input_per_1m_usd
        + cached_tokens * price.cached_input_per_1m_usd
        + (output_tokens + thoughts_tokens) * price.output_per_1m_usd
    ) / TOKENS_PER_PRICE_UNIT


async def record_ai_call(
    action_type: AIActionType,
    status: AICallStatus,
    model: str,
    usage: Optional[UsageMetadata],
) -> None:
    """
    Persist one Gemini HTTP request with its model, owner from the current usage scope and token usage, in its own
    database session and transaction.

    Database errors are written to the server log and not propagated to the caller.

    Parameters:
        action_type: AI task that issued the request.
        status: Outcome of the request.
        model: Gemini model ID the request was sent to.
        usage: Token usage reported by Gemini, or None when the response carried none.
    """
    owner = _ai_usage_owner.get()
    log = AIApiLog(
        action_type=action_type,
        status=status,
        model=model,
        user_id=owner.user_id if owner else None,
        user_tier=owner.tier if owner else AI_TIER_SYSTEM,
        prompt_tokens=usage.prompt_token_count if usage else None,
        output_tokens=usage.candidates_token_count if usage else None,
        thoughts_tokens=usage.thoughts_token_count if usage else None,
        cached_tokens=usage.cached_content_token_count if usage else None,
        total_tokens=usage.total_token_count if usage else None,
    )
    try:
        async with AsyncSessionLocal() as session:
            session.add(log)
            await session.commit()
    except (SQLAlchemyError, OSError):
        logger.exception("Failed to record AI API call (action=%s, status=%s).", action_type, status)


def _window_filter(days: int | None) -> list[ColumnElement[bool]]:
    """
    Build the created_at filter of a rolling time window.

    Parameters:
        days: Size of the rolling window in days ending now; None means no limit.

    Returns:
        The filter conditions.
    """
    if days is None:
        return []
    return [AIApiLog.created_at >= datetime.now(UTC) - timedelta(days=days)]


async def get_ai_call_stats(db: AsyncSession, days: int | None) -> tuple[int, int, int]:
    """
    Count recorded Gemini HTTP requests, optionally limited to a rolling time window.

    Parameters:
        db: Database session.
        days: Size of the rolling window in days ending now; None counts all records.

    Returns:
        A tuple of (total_calls, success_calls, failed_calls).
    """
    stmt = select(
        func.count(AIApiLog.id),
        func.count(AIApiLog.id).filter(AIApiLog.status == AI_CALL_SUCCESS),
        func.count(AIApiLog.id).filter(AIApiLog.status == AI_CALL_FAILED),
    ).where(*_window_filter(days))

    total, success, failed = (await db.execute(stmt)).one()
    return total, success, failed


async def get_ai_usage_breakdown(
    db: AsyncSession, days: int | None, group_by: ColumnElement, pricing: dict[str, "AIModelPrice"]
) -> tuple[list[AIUsageGroup], set[str]]:
    """
    Aggregate recorded Gemini HTTP requests and token usage per group, optionally limited to a rolling time window,
    estimating each group's cost from the price of the model of every request.

    Parameters:
        db: Database session.
        days: Size of the rolling window in days ending now; None aggregates all records.
        group_by: AIApiLog column to group by.
        pricing: Per-million-token prices per model ID.

    Returns:
        A tuple of (groups ordered by estimated cost, highest first; models that used tokens but have no price, whose
        tokens are left out of the estimated cost).
    """
    totals_stmt = (
        select(
            group_by,
            func.count(AIApiLog.id),
            func.count(AIApiLog.id).filter(AIApiLog.status == AI_CALL_SUCCESS),
            func.count(AIApiLog.id).filter(AIApiLog.status == AI_CALL_FAILED),
            func.count(func.distinct(AIApiLog.user_id)),
            func.coalesce(func.sum(AIApiLog.prompt_tokens), 0),
            func.coalesce(func.sum(AIApiLog.cached_tokens), 0),
            func.coalesce(func.sum(AIApiLog.output_tokens), 0),
            func.coalesce(func.sum(AIApiLog.thoughts_tokens), 0),
        )
        .where(*_window_filter(days))
        .group_by(group_by)
    )
    cost_stmt = (
        select(
            group_by,
            AIApiLog.model,
            func.coalesce(func.sum(AIApiLog.prompt_tokens), 0),
            func.coalesce(func.sum(AIApiLog.cached_tokens), 0),
            func.coalesce(func.sum(AIApiLog.output_tokens), 0),
            func.coalesce(func.sum(AIApiLog.thoughts_tokens), 0),
        )
        .where(*_window_filter(days))
        .group_by(group_by, AIApiLog.model)
    )
    cost_by_key: dict[Any, float] = {}
    unpriced_models: set[str] = set()
    for key, model, prompt, cached, output, thoughts in (await db.execute(cost_stmt)).all():
        if prompt + cached + output + thoughts == 0:
            continue
        price = pricing.get(model) if model else None
        if price is None:
            unpriced_models.add(model or UNKNOWN_MODEL_LABEL)
            continue
        cost_by_key[key] = cost_by_key.get(key, 0.0) + estimate_cost_usd(price, prompt, cached, output, thoughts)

    groups = [
        AIUsageGroup(
            key=key,
            calls=calls,
            success_calls=success,
            failed_calls=failed,
            users=users,
            prompt_tokens=prompt,
            cached_tokens=cached,
            output_tokens=output,
            thoughts_tokens=thoughts,
            estimated_cost_usd=cost_by_key.get(key, 0.0),
        )
        for key, calls, success, failed, users, prompt, cached, output, thoughts in (await db.execute(totals_stmt)).all()
    ]
    return sorted(groups, key=lambda g: g.estimated_cost_usd, reverse=True), unpriced_models
