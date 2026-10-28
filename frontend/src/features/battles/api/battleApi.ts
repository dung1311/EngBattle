import { apiClient } from "../../../lib/apiClient";
import type {
    BattleExam,
    SubmitSentencePayload,
    SubmitSentenceResponse,
    BattleProgress,
    BattleResult,
    BattleHistoryListResponse,
} from "../types";

export const battleApi = {
    /**
     * Retrieve the full passage context and sentences once match begins.
     */
    getBattleExam: async (roomCode: string): Promise<BattleExam> => {
        const response = await apiClient.get<BattleExam>(
            `/rooms/${roomCode.toUpperCase()}/battle/exam`
        );
        return response.data;
    },

    /**
     * Submit translation for an individual sentence.
     */
    submitSentence: async (
        roomCode: string,
        payload: SubmitSentencePayload
    ): Promise<SubmitSentenceResponse> => {
        const response = await apiClient.post<SubmitSentenceResponse>(
            `/rooms/${roomCode.toUpperCase()}/battle/submit-sentence`,
            payload
        );
        return response.data;
    },

    /**
     * Fetch real-time translation progress of all participants in the room.
     */
    getBattleProgress: async (roomCode: string): Promise<BattleProgress> => {
        const response = await apiClient.get<BattleProgress>(
            `/rooms/${roomCode.toUpperCase()}/battle/progress`
        );
        return response.data;
    },

    /**
     * Fetch AI grading and evaluation results when match completes.
     */
    getBattleResult: async (roomCode: string): Promise<BattleResult> => {
        const response = await apiClient.get<BattleResult>(
            `/rooms/${roomCode.toUpperCase()}/battle/result`
        );
        return response.data;
    },

    /**
     * Retrieve paginated battle history for the authenticated user.
     */
    getBattleHistory: async (params?: {
        page?: number;
        limit?: number;
        filter?: string;
    }): Promise<BattleHistoryListResponse> => {
        const response = await apiClient.get<BattleHistoryListResponse>(
            "/battles/history",
            {
                params: {
                    page: params?.page ?? 1,
                    limit: params?.limit ?? 10,
                    filter: params?.filter ?? "all",
                },
            }
        );
        return response.data;
    },
};
