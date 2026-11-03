import { apiClient } from "../../lib/apiClient";
import type {
    AdminAIStats,
    AdminExamDetail,
    AdminExamItem,
    AdminExamListResponse,
    AdminExamSource,
    AdminAIStatsWindowDays,
    AdminStats,
    AdminAISettings,
    PlanSettings,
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
     * Fetch system-wide Gemini API call counts.
     *
     * @param days - Rolling window in days (1, 7 or 30); null counts all recorded calls
     * @returns Total, successful and failed call counts
     */
    async getAIStats(days: AdminAIStatsWindowDays | null): Promise<AdminAIStats> {
        const response = await apiClient.get<AdminAIStats>("/v1/admin/ai-stats", {
            params: { days: days ?? undefined },
        });
        return response.data;
    },

    /**
     * Fetch the Free/PRO usage limits and PRO plan prices.
     */
    async getPlanSettings(): Promise<PlanSettings> {
        const response = await apiClient.get<PlanSettings>("/v1/admin/plan-settings");
        return response.data;
    },

    /**
     * Replace the Free/PRO usage limits and PRO plan prices.
     *
     * @param payload - Complete plan settings
     * @returns The stored plan settings
     */
    async updatePlanSettings(payload: PlanSettings): Promise<PlanSettings> {
        const response = await apiClient.put<PlanSettings>("/v1/admin/plan-settings", payload);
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
        difficulty: string;
        sentence_count: number;
        save_to_db: boolean;
    }): Promise<GenerateExamResponse> {
        const response = await apiClient.post<GenerateExamResponse>(
            "/v1/admin/exams/generate",
            null,
            {
                params: {
                    topic: params.topic,
                    difficulty: params.difficulty,
                    sentence_count: params.sentence_count,
                    save_to_db: params.save_to_db,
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

    /**
     * Get a paginated, filtered list of exams of every publish state.
     *
     * @param params - Pagination and filter options; source accepts several exam sources
     * @returns Exam items with room usage counts and the total match count
     */
    async getExams(params: {
        page: number;
        limit: number;
        search?: string;
        difficulty?: string;
        topic?: string;
        is_published?: boolean;
        source?: AdminExamSource[];
    }): Promise<AdminExamListResponse> {
        const response = await apiClient.get<AdminExamListResponse>("/v1/admin/exams", {
            params,
            paramsSerializer: { indexes: null },
        });
        return response.data;
    },

    /**
     * Get the full content of an exam including reference translations.
     *
     * @param examId - Exam identifier
     * @returns Exam detail with context passage and sentences
     */
    async getExamDetail(examId: string): Promise<AdminExamDetail> {
        const response = await apiClient.get<AdminExamDetail>(`/v1/admin/exams/${examId}`);
        return response.data;
    },

    /**
     * Publish or unpublish an exam.
     *
     * @param examId - Exam identifier
     * @param isPublished - Target publish state
     * @returns The updated exam item
     */
    async updateExamPublish(examId: string, isPublished: boolean): Promise<AdminExamItem> {
        const response = await apiClient.patch<AdminExamItem>(`/v1/admin/exams/${examId}`, {
            is_published: isPublished,
        });
        return response.data;
    },

    /**
     * Delete an unpublished exam that no room uses.
     *
     * @param examId - Exam identifier
     */
    async deleteExam(examId: string): Promise<void> {
        await apiClient.delete(`/v1/admin/exams/${examId}`);
    },
};
