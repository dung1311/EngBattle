import { apiClient } from "../../../lib/apiClient";
import type {
    PaymentPlan,
    PaymentOrder,
    PaymentOrderStatus,
    TierComparisonRow,
    UserOrdersResponse,
    AdminPaymentOrderListResponse,
    AdminVietQRConfig,
    UpdateAdminVietQRConfigPayload,
} from "../types";

export const paymentApi = {
    /**
     * Retrieve all available subscription plans.
     */
    getPlans: async (): Promise<PaymentPlan[]> => {
        const res = await apiClient.get<PaymentPlan[]>("/v1/payments/plans");
        return res.data;
    },

    /**
     * Retrieve the Free vs PRO feature comparison rows.
     */
    getTierComparison: async (): Promise<TierComparisonRow[]> => {
        const res = await apiClient.get<TierComparisonRow[]>("/v1/payments/tier-comparison");
        return res.data;
    },

    /**
     * Retrieve the current user's order waiting for approval and latest unacknowledged rejected order.
     */
    getMyOrders: async (): Promise<UserOrdersResponse> => {
        const res = await apiClient.get<UserOrdersResponse>("/v1/payments/orders/me");
        return res.data;
    },

    /**
     * Mark the rejection notice of a cancelled order as seen.
     *
     * @param orderCode - Code of the rejected order
     */
    acknowledgeRejection: async (orderCode: string): Promise<void> => {
        await apiClient.post(`/v1/payments/orders/${orderCode}/acknowledge-rejection`);
    },

    /**
     * Create a new payment order and generate a VietQR code.
     */
    createOrder: async (planId: string): Promise<PaymentOrder> => {
        const res = await apiClient.post<PaymentOrder>("/v1/payments/create-order", {
            plan_id: planId,
        });
        return res.data;
    },

    /**
     * Check status of an order.
     */
    getOrderStatus: async (orderCode: string): Promise<PaymentOrderStatus> => {
        const res = await apiClient.get<PaymentOrderStatus>(`/v1/payments/orders/${orderCode}/status`);
        return res.data;
    },

    /**
     * Confirm transfer (user clicked "Tôi đã chuyển khoản").
     */
    confirmTransfer: async (orderCode: string): Promise<PaymentOrderStatus> => {
        const res = await apiClient.post<PaymentOrderStatus>(
            `/v1/payments/orders/${orderCode}/confirm-transfer`
        );
        return res.data;
    },

    // -------------------------------------------------------------------------
    // Admin Payment APIs
    // -------------------------------------------------------------------------

    getAdminOrders: async (
        page: number = 1,
        limit: number = 20,
        search?: string,
        status?: string
    ): Promise<AdminPaymentOrderListResponse> => {
        const params: Record<string, string | number> = { page, limit };
        if (search) params.search = search;
        if (status) params.status = status;
        const res = await apiClient.get<AdminPaymentOrderListResponse>("/v1/admin/payments/orders", {
            params,
        });
        return res.data;
    },

    approveOrder: async (orderId: string): Promise<{ success: boolean; message: string }> => {
        const res = await apiClient.post<{ success: boolean; message: string }>(
            `/v1/admin/payments/orders/${orderId}/approve`
        );
        return res.data;
    },

    cancelOrder: async (orderId: string): Promise<{ success: boolean; message: string }> => {
        const res = await apiClient.post<{ success: boolean; message: string }>(
            `/v1/admin/payments/orders/${orderId}/cancel`
        );
        return res.data;
    },

    getVietQRSettings: async (): Promise<AdminVietQRConfig> => {
        const res = await apiClient.get<AdminVietQRConfig>("/v1/admin/payments/vietqr-settings");
        return res.data;
    },

    updateVietQRSettings: async (payload: UpdateAdminVietQRConfigPayload): Promise<AdminVietQRConfig> => {
        const res = await apiClient.put<AdminVietQRConfig>("/v1/admin/payments/vietqr-settings", payload);
        return res.data;
    },
};
