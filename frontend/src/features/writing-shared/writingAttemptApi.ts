import { apiClient } from "../../lib/apiClient";
import { WRITING_REVEAL_TIMEOUT_MS } from "./writingSharedConstants";
import type {
    WritingAttemptAnswer,
    WritingAttemptDetailBase,
    WritingRewriteReveal,
    WritingSampleAnswerReveal,
    WritingSubmitAnswer,
} from "./writingSharedTypes";

export interface WritingAttemptApi<TDetail extends WritingAttemptDetailBase> {
    getAttempt(attemptId: string): Promise<TDetail>;
    saveAnswer(attemptId: string, orderIndex: number, content: string): Promise<WritingAttemptAnswer>;
    submitAttempt(attemptId: string, answers: WritingSubmitAnswer[]): Promise<TDetail>;
    regradeAttempt(attemptId: string): Promise<TDetail>;
    abandonAttempt(attemptId: string): Promise<void>;
    revealRewrite(attemptId: string, orderIndex: number): Promise<WritingRewriteReveal>;
    revealSampleAnswer(attemptId: string, orderIndex: number): Promise<WritingSampleAnswerReveal>;
}

/**
 * Builds the attempt operations of one writing mode API.
 *
 * @param basePath - API base path of the mode, such as "/v1/learn-writing"
 * @returns Attempt operations bound to the base path
 */
export function createWritingAttemptApi<TDetail extends WritingAttemptDetailBase>(basePath: string): WritingAttemptApi<TDetail> {
    return {
        /**
         * Fetch an attempt with its answers.
         *
         * @param attemptId - Attempt identifier
         * @returns Attempt detail
         */
        async getAttempt(attemptId: string): Promise<TDetail> {
            const response = await apiClient.get<TDetail>(`${basePath}/attempts/${attemptId}`);
            return response.data;
        },

        /**
         * Save the server draft of one answer (Pro only).
         *
         * @param attemptId - Attempt identifier
         * @param orderIndex - 1-based answer index
         * @param content - Draft content
         * @returns Saved answer
         */
        async saveAnswer(attemptId: string, orderIndex: number, content: string): Promise<WritingAttemptAnswer> {
            const response = await apiClient.put<WritingAttemptAnswer>(`${basePath}/attempts/${attemptId}/answers/${orderIndex}`, {
                content,
            });
            return response.data;
        },

        /**
         * Submit an attempt with the final content of its answers.
         *
         * @param attemptId - Attempt identifier
         * @param answers - Final content per answer
         * @returns Submitted attempt detail
         */
        async submitAttempt(attemptId: string, answers: WritingSubmitAnswer[]): Promise<TDetail> {
            const response = await apiClient.post<TDetail>(`${basePath}/attempts/${attemptId}/submit`, { answers });
            return response.data;
        },

        /**
         * Queue a failed attempt for grading again.
         *
         * @param attemptId - Attempt identifier
         * @returns Attempt detail
         */
        async regradeAttempt(attemptId: string): Promise<TDetail> {
            const response = await apiClient.post<TDetail>(`${basePath}/attempts/${attemptId}/regrade`);
            return response.data;
        },

        /**
         * Abandon an in-progress attempt.
         *
         * @param attemptId - Attempt identifier
         */
        async abandonAttempt(attemptId: string): Promise<void> {
            await apiClient.post(`${basePath}/attempts/${attemptId}/abandon`);
        },

        /**
         * Fetch the rewrite of a graded answer at the feedback level (Pro only); may wait for AI on first request.
         *
         * @param attemptId - Attempt identifier
         * @param orderIndex - 1-based answer index
         * @returns Rewrite and its level
         */
        async revealRewrite(attemptId: string, orderIndex: number): Promise<WritingRewriteReveal> {
            const response = await apiClient.post<WritingRewriteReveal>(
                `${basePath}/attempts/${attemptId}/answers/${orderIndex}/rewrite`,
                undefined,
                { timeout: WRITING_REVEAL_TIMEOUT_MS }
            );
            return response.data;
        },

        /**
         * Fetch the sample answer of a graded answer prompt at the feedback level; may wait for AI on first request.
         *
         * @param attemptId - Attempt identifier
         * @param orderIndex - 1-based answer index
         * @returns Sample answer and its level
         */
        async revealSampleAnswer(attemptId: string, orderIndex: number): Promise<WritingSampleAnswerReveal> {
            const response = await apiClient.post<WritingSampleAnswerReveal>(
                `${basePath}/attempts/${attemptId}/answers/${orderIndex}/sample-answer`,
                undefined,
                { timeout: WRITING_REVEAL_TIMEOUT_MS }
            );
            return response.data;
        },
    };
}
