import { apiClient } from "../../lib/apiClient";
import { createWritingAttemptApi } from "../writing-shared/writingAttemptApi";
import type { WritingExamType } from "../writing-shared/writingSharedTypes";
import type {
    MockAttemptDetail,
    MockAttemptItem,
    MockAttemptListParams,
    MockAttemptListResponse,
    MockTestItem,
    MockWritingMeta,
} from "./mockWritingTypes";

const BASE_PATH = "/v1/mock-writing";

export const mockWritingApi = {
    ...createWritingAttemptApi<MockAttemptDetail>(BASE_PATH),

    /**
     * Fetch the mock test duration per exam type and the submission grace period.
     *
     * @returns Mock writing configuration
     */
    async getMeta(): Promise<MockWritingMeta> {
        const response = await apiClient.get<MockWritingMeta>(`${BASE_PATH}/meta`);
        return response.data;
    },

    /**
     * Fetch published mock tests of an exam type with the learner's statistics.
     *
     * @param examType - Exam type
     * @returns Mock tests
     */
    async getTests(examType: WritingExamType): Promise<MockTestItem[]> {
        const response = await apiClient.get<MockTestItem[]>(`${BASE_PATH}/tests`, { params: { exam_type: examType } });
        return response.data;
    },

    /**
     * Start or resume a mock test attempt.
     *
     * @param testId - Mock test identifier
     * @returns Attempt detail
     */
    async startAttempt(testId: string): Promise<MockAttemptDetail> {
        const response = await apiClient.post<MockAttemptDetail>(`${BASE_PATH}/attempts`, { test_id: testId });
        return response.data;
    },

    /**
     * Fetch the learner's in-progress mock test attempt.
     *
     * @returns The in-progress attempt, or null when there is none
     */
    async getActiveAttempt(): Promise<MockAttemptItem | null> {
        const response = await apiClient.get<MockAttemptItem | null>(`${BASE_PATH}/attempts/active`);
        return response.data;
    },

    /**
     * Fetch a page of the learner's mock test history.
     *
     * @param params - Exam type filter and pagination
     * @returns Paginated mock test attempts
     */
    async getAttempts(params: MockAttemptListParams): Promise<MockAttemptListResponse> {
        const response = await apiClient.get<MockAttemptListResponse>(`${BASE_PATH}/attempts`, { params });
        return response.data;
    },
};
