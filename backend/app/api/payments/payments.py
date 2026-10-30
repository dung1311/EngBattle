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
from app.services.vietqr import VietQRService
from app.schemas.payment import (
    PaymentPlanItem,
    CreatePaymentOrderRequest,
    PaymentOrderResponse,
    PaymentOrderStatusResponse,
)

logger = logging.getLogger("engbattle.api.payments")

ORDER_CODE_MAX_ATTEMPTS = 5

payment_router = APIRouter(prefix="/v1/payments", tags=["Payments"])

PLANS_DEFINITION: dict[str, dict[str, Any]] = {
    "pro_1m": {
        "id": "pro_1m",
        "name": "Gói PRO 1 Tháng",
        "duration_days": 30,
        "price": settings.plan_price_pro_1m,
        "original_price": 39000,
        "discount_percent": 0,
        "is_popular": False,
        "is_best_value": False,
        "features": [
            "Không giới hạn số trận đấu mỗi ngày",
            "Tự do tạo phòng VIP (độ khó B1-C2, 5-20 câu)",
            "AI phân tích chuyên sâu & giải thích ngữ pháp",
            "Huy hiệu PRO Hoàng Gia ánh kim nổi bật",
        ],
    },
    "pro_6m": {
        "id": "pro_6m",
        "name": "Gói PRO 6 Tháng",
        "duration_days": 180,
        "price": settings.plan_price_pro_6m,
        "original_price": 234000,
        "discount_percent": 15,
        "is_popular": True,
        "is_best_value": False,
        "features": [
            "Toàn bộ đặc quyền của Gói PRO",
            "Thời hạn 180 ngày học tập & thi đấu",
            "Tiết kiệm 15% so với gói tháng",
            "Ưu tiên gợi ý collocation & từ vựng bản xứ",
        ],
    },
    "pro_1y": {
        "id": "pro_1y",
        "name": "Gói PRO 1 Năm",
        "duration_days": 365,
        "price": settings.plan_price_pro_1y,
        "original_price": 468000,
        "discount_percent": 20,
        "is_popular": False,
        "is_best_value": True,
        "features": [
            "Toàn bộ đặc quyền của Gói PRO trọn năm",
            "Thời hạn 365 ngày không lo gián đoạn",
            "Tiết kiệm gần 20% chi phí",
            "Trải nghiệm sớm các tính năng thi đấu mới",
        ],
    },
}


for _plan in PLANS_DEFINITION.values():
    _plan["daily_cost"] = _plan["price"] // _plan["duration_days"] // 10 * 10


@payment_router.get("/plans", response_model=list[PaymentPlanItem])
async def get_payment_plans() -> list[PaymentPlanItem]:
    """Retrieve all available PRO subscription pricing tiers."""
    return [PaymentPlanItem(**item) for item in PLANS_DEFINITION.values()]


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
    plan = PLANS_DEFINITION.get(payload.plan_id)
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
