import { apiClient } from "../../lib/apiClient";
import { WRITING_GUIDE_TIMEOUT_MS } from "./writingLearnerConstants";
import type {
    DraftFeedback,
    LearnerAnswer,
    LearnerAttemptDetail,
    LearnerAttemptItem,
    LearnerAttemptListParams,
    LearnerAttemptListResponse,
    LearnerGuide,
    LearnerPromptItem,
    LearnerPromptListParams,
    LearnerPromptListResponse,
    LearnerTestItem,
    LearnerTopicItem,
    StartWritingAttemptPayload,
    WritingExamType,
    WritingLearnerMeta,
    WritingTaskType,
} from "./writingLearnerTypes";

const BASE_PATH = "/v1/writing";

export const writingLearnerApi = {
    /**
     * Fetch target levels, mock test durations and per-task timing and word requirements.
     *
     * @returns Learner writing configuration
     */
    async getMeta(): Promise<WritingLearnerMeta> {
        const response = await apiClient.get<WritingLearnerMeta>(`${BASE_PATH}/meta`);
        return response.data;
    },

    /**
     * Fetch topics of an exam type that have published prompts.
     *
     * @param examType - Exam type
     * @returns Topics with published prompt counts
     */
    async getTopics(examType: WritingExamType): Promise<LearnerTopicItem[]> {
        const response = await apiClient.get<LearnerTopicItem[]>(`${BASE_PATH}/topics`, { params: { exam_type: examType } });
        return response.data;
    },

    /**
     * Fetch a suggested prompt of a task type.
     *
     * @param examType - Exam type
     * @param taskType - Task type
     * @param excludeId - Prompt to skip
     * @returns Suggested prompt
     */
    async getSuggestion(examType: WritingExamType, taskType: WritingTaskType, excludeId?: string): Promise<LearnerPromptItem> {
        const response = await apiClient.get<LearnerPromptItem>(`${BASE_PATH}/prompts/suggestion`, {
            params: { exam_type: examType, task_type: taskType, exclude_id: excludeId },
        });
        return response.data;
    },

    /**
     * Fetch a page of the prompt bank.
     *
     * @param params - Filters and pagination
     * @returns Paginated prompts
     */
    async getPrompts(params: LearnerPromptListParams): Promise<LearnerPromptListResponse> {
        const response = await apiClient.get<LearnerPromptListResponse>(`${BASE_PATH}/prompts`, { params });
        return response.data;
    },

    /**
     * Fetch published mock tests of an exam type.
     *
     * @param examType - Exam type
     * @returns Mock tests
     */
    async getTests(examType: WritingExamType): Promise<LearnerTestItem[]> {
        const response = await apiClient.get<LearnerTestItem[]>(`${BASE_PATH}/tests`, { params: { exam_type: examType } });
        return response.data;
    },

    /**
     * Start or resume an attempt.
     *
     * @param payload - Mode with prompt and level, or test
     * @returns Attempt detail
     */
    async startAttempt(payload: StartWritingAttemptPayload): Promise<LearnerAttemptDetail> {
        const response = await apiClient.post<LearnerAttemptDetail>(`${BASE_PATH}/attempts`, payload);
        return response.data;
    },

    /**
     * Fetch an attempt with its answers.
     *
     * @param attemptId - Attempt identifier
     * @returns Attempt detail
     */
    async getAttempt(attemptId: string): Promise<LearnerAttemptDetail> {
        const response = await apiClient.get<LearnerAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}`);
        return response.data;
    },

    /**
     * Change the target level of a practice attempt.
     *
     * @param attemptId - Attempt identifier
     * @param targetLevel - New target level
     * @returns Updated attempt detail
     */
    async updateTargetLevel(attemptId: string, targetLevel: string): Promise<LearnerAttemptDetail> {
        const response = await apiClient.patch<LearnerAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}/target-level`, {
            target_level: targetLevel,
        });
        return response.data;
    },

    /**
     * Fetch the practice hints of an attempt for a target level; may wait for AI generation.
     *
     * @param attemptId - Practice attempt identifier
     * @param targetLevel - Target level
     * @returns Hints without the sample answer
     */
    async getGuide(attemptId: string, targetLevel: string): Promise<LearnerGuide> {
        const response = await apiClient.get<LearnerGuide>(`${BASE_PATH}/attempts/${attemptId}/guide`, {
            params: { target_level: targetLevel },
            timeout: WRITING_GUIDE_TIMEOUT_MS,
        });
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
    async saveAnswer(attemptId: string, orderIndex: number, content: string): Promise<LearnerAnswer> {
        const response = await apiClient.put<LearnerAnswer>(`${BASE_PATH}/attempts/${attemptId}/answers/${orderIndex}`, {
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
    async submitAttempt(attemptId: string, answers: Array<{ order_index: number; content: string }>): Promise<LearnerAttemptDetail> {
        const response = await apiClient.post<LearnerAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}/submit`, { answers });
        return response.data;
    },

    /**
     * Ask AI for next-step suggestions on the current practice draft; may wait for AI.
     *
     * @param attemptId - Practice attempt identifier
     * @param orderIndex - 1-based answer index
     * @param content - Current draft
     * @returns Suggestions, main issues and remaining requests
     */
    async requestDraftFeedback(attemptId: string, orderIndex: number, content: string): Promise<DraftFeedback> {
        const response = await apiClient.post<DraftFeedback>(
            `${BASE_PATH}/attempts/${attemptId}/answers/${orderIndex}/feedback`,
            { content },
            { timeout: WRITING_GUIDE_TIMEOUT_MS }
        );
        return response.data;
    },

    /**
     * Queue a failed attempt for grading again.
     *
     * @param attemptId - Attempt identifier
     * @returns Attempt detail
     */
    async regradeAttempt(attemptId: string): Promise<LearnerAttemptDetail> {
        const response = await apiClient.post<LearnerAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}/regrade`);
        return response.data;
    },

    /**
     * Abandon an in-progress attempt.
     *
     * @param attemptId - Attempt identifier
     */
    async abandonAttempt(attemptId: string): Promise<void> {
        await apiClient.post(`${BASE_PATH}/attempts/${attemptId}/abandon`);
    },

    /**
     * Fetch the learner's most recent in-progress or submitted attempts.
     *
     * @returns Attempt summaries
     */
    async getContinueAttempts(): Promise<LearnerAttemptItem[]> {
        const response = await apiClient.get<LearnerAttemptItem[]>(`${BASE_PATH}/attempts/continue`);
        return response.data;
    },

    /**
     * Fetch a page of the learner's attempt history.
     *
     * @param params - Filters and pagination
     * @returns Paginated attempts with counts
     */
    async getAttempts(params: LearnerAttemptListParams): Promise<LearnerAttemptListResponse> {
        const response = await apiClient.get<LearnerAttemptListResponse>(`${BASE_PATH}/attempts`, { params });
        return response.data;
    },
};
