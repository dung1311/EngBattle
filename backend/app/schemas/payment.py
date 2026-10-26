from pydantic import BaseModel, Field
from typing import Optional


class PaymentPlanItem(BaseModel):
    id: str
    name: str
    duration_days: int
    price: int
    original_price: int
    discount_percent: int
    daily_cost: int
    is_popular: bool = False
    is_best_value: bool = False
    features: list[str] = Field(default_factory=list)


class CreatePaymentOrderRequest(BaseModel):
    plan_id: str = Field(..., description="Selected plan: 'pro_1m', 'pro_6m', or 'pro_1y'")


class PaymentOrderResponse(BaseModel):
    order_code: str
    plan_id: str
    plan_name: str
    duration_days: int
    amount: int
    bank_bin: str
    bank_name: str
    bank_account_no: str
    bank_account_name: str
    transfer_content: str
    qr_data_url: Optional[str] = None
    qr_code_text: Optional[str] = None
    status: str
    expires_at: str
    created_at: str


class PaymentOrderStatusResponse(BaseModel):
    order_code: str
    status: str
    plan_name: str
    amount: int
    completed_at: Optional[str] = None
    expires_at: str
    message: Optional[str] = None


class AdminPaymentOrderItem(BaseModel):
    id: str
    order_code: str
    user_id: str
    user_email: str
    user_display_name: Optional[str] = None
    plan_id: str
    plan_name: str
    duration_days: int
    amount: int
    bank_account_no: str
    transfer_content: str
    status: str
    expires_at: str
    completed_at: Optional[str] = None
    created_at: str


class AdminPaymentOrderListResponse(BaseModel):
    total: int
    page: int
    limit: int
    items: list[AdminPaymentOrderItem]


class AdminVietQRConfigPayload(BaseModel):
    client_id: Optional[str] = None
    api_key: Optional[str] = None
    bank_bin: str
    bank_name: str
    account_no: str
    account_name: str
    template: Optional[str] = "compact2"


class AdminVietQRConfigResponse(BaseModel):
    client_id_masked: str
    api_key_masked: str
    bank_bin: str
    bank_name: str
    account_no: str
    account_name: str
    template: str
