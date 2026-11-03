from pydantic import BaseModel, Field
from typing import Optional


class PaymentPlanItem(BaseModel):
    """Schema for subscription plan definition and pricing."""
    id: str
    name: str
    duration_days: int
    price: int
    original_price: int
    discount_percent: int
    is_popular: bool = False
    is_best_value: bool = False
    features: list[str] = Field(default_factory=list)


class TierComparisonRow(BaseModel):
    """Schema for one Free vs PRO feature comparison row; a None tier value means the feature is not included."""
    key: str
    label: str
    free: Optional[str] = None
    pro: Optional[str] = None


class CreatePaymentOrderRequest(BaseModel):
    """Payload schema to create a new payment order."""
    plan_id: str = Field(..., description="Selected plan: 'pro_1m', 'pro_6m', or 'pro_1y'")


class PaymentOrderResponse(BaseModel):
    """Authoritative server-side payment order response with VietQR data."""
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
    """Order status response for polling and user transfer confirmation."""
    order_code: str
    status: str
    plan_name: str
    amount: int
    completed_at: Optional[str] = None
    expires_at: str
    message: Optional[str] = None


class UserOrderSummary(BaseModel):
    """A payment order of the current user as shown in the order status views."""
    order_code: str
    status: str
    plan_name: str
    duration_days: int
    amount: int
    created_at: str
    transfer_confirmed_at: Optional[str] = None


class UserOrdersResponse(BaseModel):
    """The current user's order waiting for approval and latest rejected order not yet acknowledged."""
    pending: Optional[UserOrderSummary] = None
    rejected: Optional[UserOrderSummary] = None


class AdminPaymentOrderItem(BaseModel):
    """Admin representation of a payment order."""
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
    """Paginated list of payment orders for administrative portal."""
    total: int
    page: int
    limit: int
    items: list[AdminPaymentOrderItem]


class AdminVietQRConfigPayload(BaseModel):
    """Request payload to update VietQR credentials and bank destination."""
    client_id: Optional[str] = None
    api_key: Optional[str] = None
    clear_client_id: bool = False
    clear_api_key: bool = False
    bank_bin: str
    bank_name: str
    account_no: str
    account_name: str
    template: Optional[str] = "compact2"


class AdminVietQRConfigResponse(BaseModel):
    """Response containing masked VietQR configuration."""
    client_id_masked: str
    api_key_masked: str
    bank_bin: str
    bank_name: str
    account_no: str
    account_name: str
    template: str
