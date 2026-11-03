import secrets
import logging
from datetime import datetime, timezone, timedelta
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update

from app.core.config import settings
from app.core.database import get_db
from app.core.limiter import limiter
from app.core.permissions import get_current_user
from app.models.user import User
from app.models.payment import PaymentOrder
from app.services.plan_settings import get_plan_settings
from app.services.vietqr import VietQRService
from app.schemas.payment import (
    PaymentPlanItem,
    CreatePaymentOrderRequest,
    PaymentOrderResponse,
    PaymentOrderStatusResponse,
    TierComparisonRow,
    UserOrderSummary,
    UserOrdersResponse,
)
from app.schemas.plan_settings import PlanSettings

logger = logging.getLogger("engbattle.api.payments")

ORDER_CODE_MAX_ATTEMPTS = 5

payment_router = APIRouter(prefix="/v1/payments", tags=["Payments"])

PLAN_SPECS: list[dict[str, Any]] = [
    {"id": "pro_1m", "name": "Gói PRO 1 Tháng", "months": 1, "duration_days": 30, "price_field": "plan_price_pro_1m", "is_popular": False, "is_best_value": False},
    {"id": "pro_6m", "name": "Gói PRO 6 Tháng", "months": 6, "duration_days": 180, "price_field": "plan_price_pro_6m", "is_popular": True, "is_best_value": False},
    {"id": "pro_1y", "name": "Gói PRO 1 Năm", "months": 12, "duration_days": 365, "price_field": "plan_price_pro_1y", "is_popular": False, "is_best_value": True},
]


def _build_plan(spec: dict[str, Any], plan_settings: PlanSettings) -> dict[str, Any]:
    """
    Build a plan definition with its configured price, monthly-equivalent original price, discount and feature list.

    Parameters:
        spec: Plan specification from PLAN_SPECS.
        plan_settings: Configured plan prices.

    Returns:
        Plan definition matching PaymentPlanItem fields.
    """
    price = getattr(plan_settings, spec["price_field"])
    original_price = plan_settings.plan_price_pro_1m * spec["months"]
    discount_percent = max(0, round((1 - price / original_price) * 100))
    features = [f"Thời hạn {spec['duration_days']} ngày"]
    if discount_percent > 0:
        features.append(f"Tiết kiệm {discount_percent}% so với gói tháng")
    return {
        "id": spec["id"],
        "name": spec["name"],
        "duration_days": spec["duration_days"],
        "price": price,
        "original_price": original_price,
        "discount_percent": discount_percent,
        "is_popular": spec["is_popular"],
        "is_best_value": spec["is_best_value"],
        "features": features,
    }


async def get_plans_definition() -> dict[str, dict[str, Any]]:
    """
    Build every plan definition from the configured plan prices.

    Returns:
        Plan definitions keyed by plan ID.
    """
    plan_settings = await get_plan_settings()
    return {spec["id"]: _build_plan(spec, plan_settings) for spec in PLAN_SPECS}


def _build_tier_comparison(plan: PlanSettings) -> list[TierComparisonRow]:
    """
    Build the Free vs PRO comparison rows from the configured limits.

    Parameters:
        plan: Configured plan limits.

    Returns:
        Comparison rows; a None value means the tier does not include the feature.
    """
    unlimited = "Không giới hạn"
    return [
        TierComparisonRow(key="match_play", label="Trận battle mỗi ngày", free=str(plan.free_match_daily_limit), pro=unlimited),
        TierComparisonRow(
            key="room_players",
            label="Số người chơi trong phòng tự tạo",
            free=f"Tối đa {plan.room_free_max_players}",
            pro=f"Tối đa {plan.room_pro_max_players}",
        ),
        TierComparisonRow(
            key="ai_exam_gen",
            label="Tạo đề bằng AI mỗi ngày",
            free=str(plan.ai_exam_gen_free_daily_limit),
            pro=str(plan.ai_exam_gen_pro_daily_limit),
        ),
        TierComparisonRow(
            key="writing_practice",
            label="Chấm bài luyện Writing mỗi ngày",
            free=str(plan.writing_practice_free_daily_limit),
            pro=str(plan.writing_practice_pro_daily_limit),
        ),
        TierComparisonRow(
            key="writing_mock",
            label="Thi thử Writing mỗi ngày",
            free=str(plan.writing_mock_free_daily_limit),
            pro=str(plan.writing_mock_pro_daily_limit),
        ),
        TierComparisonRow(
            key="writing_draft_feedback_per_answer",
            label="Số lần gợi ý khi viết trong một bài",
            free=str(plan.writing_draft_feedback_free_limit),
            pro=str(plan.writing_draft_feedback_pro_limit),
        ),
        TierComparisonRow(
            key="writing_draft_feedback_daily",
            label="Số lần gợi ý khi viết trong một ngày",
            free=str(plan.writing_draft_feedback_free_daily_limit),
            pro=str(plan.writing_draft_feedback_pro_daily_limit),
        ),
        TierComparisonRow(key="writing_rewrite", label="Triển khai bài dựa trên ý tưởng của bạn", free=None, pro="Có"),
        TierComparisonRow(
            key="writing_cloud_draft",
            label="Lưu bài đang làm dở trên hệ thống (không lo mất bài khi đổi thiết bị)",
            free=None,
            pro="Có",
        ),
    ]


@payment_router.get("/plans", response_model=list[PaymentPlanItem])
async def get_payment_plans() -> list[PaymentPlanItem]:
    """Retrieve all available PRO subscription pricing tiers."""
    return [PaymentPlanItem(**item) for item in (await get_plans_definition()).values()]


@payment_router.get("/tier-comparison", response_model=list[TierComparisonRow])
async def get_tier_comparison() -> list[TierComparisonRow]:
    """Retrieve the Free vs PRO feature comparison built from the configured limits."""
    return _build_tier_comparison(await get_plan_settings())


@payment_router.post("/create-order", response_model=PaymentOrderResponse)
@limiter.limit(settings.rate_limit_create_order)
async def create_payment_order(
    request: Request,
    payload: CreatePaymentOrderRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaymentOrderResponse:
    """
    Creates a secure payment order and generates an authoritative VietQR code server-side.
    Guarantees bank account immutability and protects credentials.
    """
    if current_user.has_permanent_pro:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Tài khoản của bạn đã có PRO vĩnh viễn.",
        )

    plan = (await get_plans_definition()).get(payload.plan_id)
    if not plan:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Gói dịch vụ '{payload.plan_id}' không tồn tại. Vui lòng chọn gói hợp lệ.",
        )

    # Generate a unique order code with 'EB' prefix and 8 random hex characters (e.g. EB4F89A1C2)
    order_code = ""
    for _ in range(ORDER_CODE_MAX_ATTEMPTS):
        candidate_code = f"EB{secrets.token_hex(4).upper()}"
        stmt = select(PaymentOrder.id).where(PaymentOrder.order_code == candidate_code)
        if (await db.execute(stmt)).scalar_one_or_none() is None:
            order_code = candidate_code
            break

    if not order_code:
        raise RuntimeError(f"Could not generate a unique order code after {ORDER_CODE_MAX_ATTEMPTS} attempts.")

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.payment_order_expire_minutes)

    # Generate VietQR server-side (raises ValueError if bank account not configured)
    try:
        qr_info = await VietQRService.generate_qr(
            db=db,
            amount=plan["price"],
            order_code=order_code,
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(err),
        )

    order = PaymentOrder(
        order_code=order_code,
        user_id=current_user.id,
        plan_id=plan["id"],
        plan_name=plan["name"],
        duration_days=plan["duration_days"],
        amount=plan["price"],
        bank_bin=qr_info["bank_bin"],
        bank_account_no=qr_info["account_no"],
        bank_account_name=qr_info["account_name"],
        transfer_content=order_code,
        qr_data_url=qr_info.get("qr_data_url"),
        qr_code_text=qr_info.get("qr_code_text"),
        status="pending",
        expires_at=expires_at,
    )

    db.add(order)
    await db.commit()
    await db.refresh(order)

    return PaymentOrderResponse(
        order_code=order.order_code,
        plan_id=order.plan_id,
        plan_name=order.plan_name,
        duration_days=order.duration_days,
        amount=order.amount,
        bank_bin=order.bank_bin,
        bank_name=qr_info.get("bank_name", "Ngân hàng thụ hưởng"),
        bank_account_no=order.bank_account_no,
        bank_account_name=order.bank_account_name,
        transfer_content=order.transfer_content,
        qr_data_url=order.qr_data_url,
        qr_code_text=order.qr_code_text,
        status=order.status,
        expires_at=order.expires_at.isoformat(),
        created_at=order.created_at.isoformat(),
    )


def _to_user_order_summary(order: PaymentOrder) -> UserOrderSummary:
    """
    Map a payment order to the user order summary schema.

    Parameters:
        order: Payment order.

    Returns:
        UserOrderSummary.
    """
    return UserOrderSummary(
        order_code=order.order_code,
        status=order.status,
        plan_name=order.plan_name,
        duration_days=order.duration_days,
        amount=order.amount,
        created_at=order.created_at.isoformat(),
        transfer_confirmed_at=order.transfer_confirmed_at.isoformat() if order.transfer_confirmed_at else None,
    )


@payment_router.get("/orders/me", response_model=UserOrdersResponse)
async def get_my_orders(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOrdersResponse:
    """Return the current user's latest order waiting for approval and latest rejected order not yet acknowledged."""
    pending = (
        await db.execute(
            select(PaymentOrder)
            .where(PaymentOrder.user_id == current_user.id, PaymentOrder.status == "waiting_approval")
            .order_by(PaymentOrder.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    rejected = (
        await db.execute(
            select(PaymentOrder)
            .where(
                PaymentOrder.user_id == current_user.id,
                PaymentOrder.status == "cancelled",
                PaymentOrder.rejection_seen_at.is_(None),
            )
            .order_by(PaymentOrder.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    return UserOrdersResponse(
        pending=_to_user_order_summary(pending) if pending else None,
        rejected=_to_user_order_summary(rejected) if rejected else None,
    )


@payment_router.post("/orders/{order_code}/acknowledge-rejection", status_code=status.HTTP_204_NO_CONTENT)
async def acknowledge_order_rejection(
    order_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """
    Mark the rejection notice of the current user's cancelled order as seen.

    Raises:
        HTTPException: 404 when the order is not found or not owned by the user; 409 when it is not cancelled.
    """
    order = (
        await db.execute(
            select(PaymentOrder).where(
                PaymentOrder.order_code == order_code,
                PaymentOrder.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đơn hàng.")
    if order.status != "cancelled":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Đơn hàng này không bị từ chối.")
    if order.rejection_seen_at is None:
        order.rejection_seen_at = datetime.now(timezone.utc)
        await db.commit()


@payment_router.get("/orders/{order_code}/status", response_model=PaymentOrderStatusResponse)
async def check_order_status(
    order_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaymentOrderStatusResponse:
    """Check payment status of an order."""
    stmt = select(PaymentOrder).where(PaymentOrder.order_code == order_code)
    res = await db.execute(stmt)
    order = res.scalar_one_or_none()

    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy đơn hàng thanh toán.",
        )

    # Permission check: user can only see their own orders unless admin
    if order.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền truy cập đơn hàng này.",
        )

    # Auto expire pending orders past their expiry time
    now = datetime.now(timezone.utc)
    if order.status == "pending" and order.expires_at < now:
        await db.execute(
            update(PaymentOrder)
            .where(PaymentOrder.id == order.id, PaymentOrder.status == "pending")
            .values(status="expired")
        )
        await db.commit()
        await db.refresh(order)

    return PaymentOrderStatusResponse(
        order_code=order.order_code,
        status=order.status,
        plan_name=order.plan_name,
        amount=order.amount,
        completed_at=order.completed_at.isoformat() if order.completed_at else None,
        expires_at=order.expires_at.isoformat(),
    )


@payment_router.post("/orders/{order_code}/confirm-transfer", response_model=PaymentOrderStatusResponse)
async def confirm_transfer(
    order_code: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaymentOrderStatusResponse:
    """
    Called when user clicks 'Tôi đã chuyển khoản'.
    Marks order as 'waiting_approval' and returns the thank-you notice.
    """
    stmt = (
        select(PaymentOrder)
        .where(PaymentOrder.order_code == order_code)
        .with_for_update(of=PaymentOrder)
    )
    res = await db.execute(stmt)
    order = res.scalar_one_or_none()

    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy đơn hàng.",
        )

    if order.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền cập nhật đơn hàng này.",
        )

    now = datetime.now(timezone.utc)
    if order.status == "expired" or (order.status == "pending" and order.expires_at < now):
        order.status = "expired"
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Đơn hàng đã hết hạn thanh toán (quá {settings.payment_order_expire_minutes} phút). Vui lòng tạo đơn hàng mới.",
        )

    if order.status == "pending":
        order.status = "waiting_approval"
        order.transfer_confirmed_at = now
        await db.commit()

    confirmation_message = (
        "Cảm ơn bạn đã ủng hộ EngBattle! Đơn hàng của bạn sẽ được kiểm tra và duyệt trong vòng 12h."
    )

    return PaymentOrderStatusResponse(
        order_code=order.order_code,
        status=order.status,
        plan_name=order.plan_name,
        amount=order.amount,
        completed_at=order.completed_at.isoformat() if order.completed_at else None,
        expires_at=order.expires_at.isoformat(),
        message=confirmation_message,
    )
