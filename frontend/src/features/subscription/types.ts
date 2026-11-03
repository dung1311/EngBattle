export interface PaymentPlan {
    id: string;
    name: string;
    duration_days: number;
    price: number;
    original_price: number;
    discount_percent: number;
    is_popular: boolean;
    is_best_value: boolean;
    features: string[];
}

export interface TierComparisonRow {
    key: string;
    label: string;
    free: string | null;
    pro: string | null;
}

export interface UserOrderSummary {
    order_code: string;
    status: PaymentOrder["status"];
    plan_name: string;
    duration_days: number;
    amount: number;
    created_at: string;
    transfer_confirmed_at: string | null;
}

export interface UserOrdersResponse {
    pending: UserOrderSummary | null;
    rejected: UserOrderSummary | null;
}

export interface PaymentOrder {
    order_code: string;
    plan_id: string;
    plan_name: string;
    duration_days: number;
    amount: number;
    bank_bin: string;
    bank_name: string;
    bank_account_no: string;
    bank_account_name: string;
    transfer_content: string;
    qr_data_url: string | null;
    qr_code_text: string | null;
    status: "pending" | "waiting_approval" | "completed" | "cancelled" | "expired";
    expires_at: string;
    created_at: string;
}

export interface PaymentOrderStatus {
    order_code: string;
    status: "pending" | "waiting_approval" | "completed" | "cancelled" | "expired";
    plan_name: string;
    amount: number;
    completed_at: string | null;
    expires_at: string;
    message?: string | null;
}

export interface AdminPaymentOrderItem {
    id: string;
    order_code: string;
    user_id: string;
    user_email: string;
    user_display_name: string | null;
    plan_id: string;
    plan_name: string;
    duration_days: number;
    amount: number;
    bank_account_no: string;
    transfer_content: string;
    status: "pending" | "waiting_approval" | "completed" | "cancelled" | "expired";
    expires_at: string;
    completed_at: string | null;
    created_at: string;
}

export interface AdminPaymentOrderListResponse {
    total: number;
    page: number;
    limit: number;
    items: AdminPaymentOrderItem[];
}

export interface AdminVietQRConfig {
    client_id_masked: string;
    api_key_masked: string;
    bank_bin: string;
    bank_name: string;
    account_no: string;
    account_name: string;
    template: string;
}

export interface UpdateAdminVietQRConfigPayload {
    client_id?: string;
    api_key?: string;
    clear_client_id?: boolean;
    clear_api_key?: boolean;
    bank_bin: string;
    bank_name: string;
    account_no: string;
    account_name: string;
    template?: string;
}
