import { apiClient } from "../../lib/apiClient";
import type {
    AdminStats,
    AdminAISettings,
    UpdateAdminAISettingsPayload,
    GenerateExamResponse,
    RetryPendingResponse,
} from "./types";

export const adminApi = {
    /**
     * Fetch high-level aggregated statistics for the Admin dashboard.
     */
    async getStats(): Promise<AdminStats> {
        const response = await apiClient.get<AdminStats>("/v1/admin/stats");
        return response.data;
    },

    /**
     * Fetch current AI model and masked API keys configuration.
     */
    async getAISettings(): Promise<AdminAISettings> {
        const response = await apiClient.get<AdminAISettings>("/v1/admin/ai-settings");
        return response.data;
    },

    /**
     * Update AI configuration (model name, API keys, temperature).
     */
    async updateAISettings(payload: UpdateAdminAISettingsPayload): Promise<AdminAISettings> {
        const response = await apiClient.put<AdminAISettings>("/v1/admin/ai-settings", payload);
        return response.data;
    },

    /**
     * Delete an AI API key by its index from the key pool.
     */
    async deleteAIKey(keyIndex: number): Promise<AdminAISettings> {
        const response = await apiClient.delete<AdminAISettings>(
            `/v1/admin/ai-settings/keys/${keyIndex}`
        );
        return response.data;
    },

    /**
     * Trigger on-demand AI translation exam generation.
     */
    async generateExam(params: {
        topic: string;
        difficulty?: string;
        sentence_count?: number;
        save_to_db?: boolean;
    }): Promise<GenerateExamResponse> {
        const response = await apiClient.post<GenerateExamResponse>(
            "/v1/admin/exams/generate",
            null,
            {
                params: {
                    topic: params.topic,
                    difficulty: params.difficulty || "B2",
                    sentence_count: params.sentence_count || 5,
                    save_to_db: params.save_to_db ?? true,
                },
                timeout: 120000,
            }
        );
        return response.data;
    },

    /**
     * Retry evaluation for all rooms in pending_evaluation status.
     */
    async retryPendingEvaluations(): Promise<RetryPendingResponse> {
        const response = await apiClient.post<RetryPendingResponse>(
            "/v1/admin/battles/retry-pending",
            null,
            {
                timeout: 120000,
            }
        );
        return response.data;
    },

    /**
     * Retry evaluation for a single room.
     */
    async retrySingleRoomEvaluation(roomId: string): Promise<{
        success: boolean;
        room_id: string;
        room_code: string;
        status: string;
        message: string;
    }> {
        const response = await apiClient.post<{
            success: boolean;
            room_id: string;
            room_code: string;
            status: string;
            message: string;
        }>(
            `/v1/admin/rooms/${roomId}/retry-eval`,
            null,
            {
                timeout: 120000,
            }
        );
        return response.data;
    },

    /**
     * Get paginated and filtered list of users.
     */
    async getUsers(params?: {
        page?: number;
        limit?: number;
        search?: string;
        tier?: string;
        role?: string;
        is_active?: boolean;
    }) {
        const response = await apiClient.get<{
            total: number;
            page: number;
            limit: number;
            items: import("./types").AdminUserItem[];
        }>("/v1/admin/users", { params });
        return response.data;
    },

    /**
     * Get detailed profile and activity of a user.
     */
    async getUserDetail(userId: string) {
        const response = await apiClient.get<import("./types").AdminUserDetailResponse>(
            `/v1/admin/users/${userId}`
        );
        return response.data;
    },

    /**
     * Activate or deactivate a user account.
     */
    async updateUserStatus(userId: string, isActive: boolean) {
        const response = await apiClient.patch<{
            success: boolean;
            user_id: string;
            is_active: boolean;
            message: string;
        }>(`/v1/admin/users/${userId}/status`, { is_active: isActive });
        return response.data;
    },

    /**
     * Promote or demote a user role.
     */
    async updateUserRole(userId: string, role: "admin" | "user") {
        const response = await apiClient.patch<{
            success: boolean;
            user_id: string;
            role: string;
            message: string;
        }>(`/v1/admin/users/${userId}/role`, { role });
        return response.data;
    },

    /**
     * Grant or revoke PRO membership tier for a user.
     */
    async updateUserTier(userId: string, tier: "free" | "pro", days?: number | null) {
        const response = await apiClient.patch<{
            success: boolean;
            user_id: string;
            tier: string;
            tier_expires_at: string | null;
            is_pro: boolean;
            message: string;
        }>(`/v1/admin/users/${userId}/tier`, { tier, days });
        return response.data;
    },

    /**
     * Get paginated list of rooms for battle monitoring.
     */
    async getRooms(params?: {
        page?: number;
        limit?: number;
        status?: string;
    }) {
        const response = await apiClient.get<import("./types").AdminRoomListResponse>(
            "/v1/admin/rooms",
            { params }
        );
        return response.data;
    },
};

