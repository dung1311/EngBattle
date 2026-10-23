import { apiClient } from "../../../lib/apiClient";
import type {
    BattleExam,
    SubmitSentencePayload,
    BattleProgress,
    BattleResult,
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
    ): Promise<{ success: boolean; is_completed: boolean; all_completed?: boolean }> => {
        const response = await apiClient.post<{
            success: boolean;
            is_completed: boolean;
            all_completed?: boolean;
        }>(`/rooms/${roomCode.toUpperCase()}/battle/submit-sentence`, payload);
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
};
