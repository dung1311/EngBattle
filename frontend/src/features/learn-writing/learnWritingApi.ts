import { apiClient } from "../../lib/apiClient";
import { createWritingAttemptApi } from "../writing-shared/writingAttemptApi";
import type { WritingExamType, WritingTaskType } from "../writing-shared/writingSharedTypes";
import { LEARN_WRITING_AI_TIMEOUT_MS } from "./learnWritingConstants";
import type {
    DraftFeedback,
    LearnAttemptDetail,
    LearnAttemptItem,
    LearnAttemptListParams,
    LearnAttemptListResponse,
    LearnGuide,
    LearnPromptItem,
    LearnPromptListParams,
    LearnPromptListResponse,
    LearnTopicItem,
    LearnWritingMeta,
    StartLearnAttemptPayload,
} from "./learnWritingTypes";

const BASE_PATH = "/v1/learn-writing";

export const learnWritingApi = {
    ...createWritingAttemptApi<LearnAttemptDetail>(BASE_PATH),

    /**
     * Fetch target levels and per-task timing and word requirements.
     *
     * @returns Practice writing configuration
     */
    async getMeta(): Promise<LearnWritingMeta> {
        const response = await apiClient.get<LearnWritingMeta>(`${BASE_PATH}/meta`);
        return response.data;
    },

    /**
     * Fetch topics of an exam type that have published prompts.
     *
     * @param examType - Exam type
     * @returns Topics with published prompt counts
     */
    async getTopics(examType: WritingExamType): Promise<LearnTopicItem[]> {
        const response = await apiClient.get<LearnTopicItem[]>(`${BASE_PATH}/topics`, { params: { exam_type: examType } });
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
    async getSuggestion(examType: WritingExamType, taskType: WritingTaskType, excludeId?: string): Promise<LearnPromptItem> {
        const response = await apiClient.get<LearnPromptItem>(`${BASE_PATH}/prompts/suggestion`, {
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
    async getPrompts(params: LearnPromptListParams): Promise<LearnPromptListResponse> {
        const response = await apiClient.get<LearnPromptListResponse>(`${BASE_PATH}/prompts`, { params });
        return response.data;
    },

    /**
     * Start or resume a practice attempt on a prompt.
     *
     * @param payload - Prompt and target level
     * @returns Attempt detail
     */
    async startAttempt(payload: StartLearnAttemptPayload): Promise<LearnAttemptDetail> {
        const response = await apiClient.post<LearnAttemptDetail>(`${BASE_PATH}/attempts`, payload);
        return response.data;
    },

    /**
     * Change the target level of a practice attempt.
     *
     * @param attemptId - Attempt identifier
     * @param targetLevel - New target level
     * @returns Updated attempt detail
     */
    async updateTargetLevel(attemptId: string, targetLevel: string): Promise<LearnAttemptDetail> {
        const response = await apiClient.patch<LearnAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}/target-level`, {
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
    async getGuide(attemptId: string, targetLevel: string): Promise<LearnGuide> {
        const response = await apiClient.get<LearnGuide>(`${BASE_PATH}/attempts/${attemptId}/guide`, {
            params: { target_level: targetLevel },
            timeout: LEARN_WRITING_AI_TIMEOUT_MS,
        });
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
            { timeout: LEARN_WRITING_AI_TIMEOUT_MS }
        );
        return response.data;
    },

    /**
     * Fetch the learner's most recent in-progress or submitted practice attempts.
     *
     * @returns Attempt summaries
     */
    async getContinueAttempts(): Promise<LearnAttemptItem[]> {
        const response = await apiClient.get<LearnAttemptItem[]>(`${BASE_PATH}/attempts/continue`);
        return response.data;
    },

    /**
     * Fetch a page of the learner's practice history.
     *
     * @param params - Filters and pagination
     * @returns Paginated practice attempts
     */
    async getAttempts(params: LearnAttemptListParams): Promise<LearnAttemptListResponse> {
        const response = await apiClient.get<LearnAttemptListResponse>(`${BASE_PATH}/attempts`, { params });
        return response.data;
    },
};
