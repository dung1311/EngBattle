import axios from "axios";
import { apiClient } from "../../../lib/apiClient";
import { WRITING_AI_GUIDE_TIMEOUT_MS, WRITING_IMAGE_UPLOAD_TIMEOUT_MS } from "./writingConstants";
import type {
    AdminRegradeFailedResult,
    AdminWritingAttemptDetail,
    AdminWritingAttemptListParams,
    AdminWritingAttemptListResponse,
    ToeicLevelRule,
    AdminWritingTestDetail,
    AdminWritingTestListParams,
    AdminWritingTestListResponse,
    CreateWritingTestPayload,
    UpdateWritingTestPayload,
    AdminWritingPromptDetail,
    AdminWritingPromptItem,
    AdminWritingPromptListParams,
    AdminWritingPromptListResponse,
    CreateWritingPromptPayload,
    CreateWritingTopicPayload,
    GenerateWritingGuidePayload,
    UpdateWritingTopicPayload,
    WritingGuide,
    WritingTargetLevelsResponse,
    WritingExamType,
    WritingImageUploadSignature,
    WritingPromptContentPayload,
    WritingTopicItem,
} from "./writingTypes";

const BASE_PATH = "/v1/admin/writing";

interface CloudinaryUploadResponse {
    secure_url: string;
}

export const writingAdminApi = {
    /**
     * Fetch the configured target levels of every exam type.
     *
     * @returns Target levels keyed by exam type
     */
    async getTargetLevels(): Promise<WritingTargetLevelsResponse> {
        const response = await apiClient.get<WritingTargetLevelsResponse>(`${BASE_PATH}/target-levels`);
        return response.data;
    },

    /**
     * Generate hints and a sample answer of a prompt for one target level without saving them.
     *
     * @param payload - Prompt content and target level
     * @returns Generated guide
     */
    async generateGuide(payload: GenerateWritingGuidePayload): Promise<WritingGuide> {
        const response = await apiClient.post<WritingGuide>(`${BASE_PATH}/prompts/ai-guide`, payload, {
            timeout: WRITING_AI_GUIDE_TIMEOUT_MS,
        });
        return response.data;
    },

    /**
     * Fetch writing topics with their prompt counts.
     *
     * @param examType - Exam type filter; undefined fetches every exam type
     * @returns Topics ordered by exam type then name
     */
    async getTopics(examType?: WritingExamType): Promise<WritingTopicItem[]> {
        const response = await apiClient.get<WritingTopicItem[]>(`${BASE_PATH}/topics`, {
            params: { exam_type: examType },
        });
        return response.data;
    },

    /**
     * Create a writing topic.
     *
     * @param payload - Exam type, slug and name
     * @returns Created topic
     */
    async createTopic(payload: CreateWritingTopicPayload): Promise<WritingTopicItem> {
        const response = await apiClient.post<WritingTopicItem>(`${BASE_PATH}/topics`, payload);
        return response.data;
    },

    /**
     * Update the slug and name of a writing topic.
     *
     * @param topicId - Topic identifier
     * @param payload - New slug and name
     * @returns Updated topic
     */
    async updateTopic(topicId: string, payload: UpdateWritingTopicPayload): Promise<WritingTopicItem> {
        const response = await apiClient.put<WritingTopicItem>(`${BASE_PATH}/topics/${topicId}`, payload);
        return response.data;
    },

    /**
     * Delete a writing topic that no prompt references.
     *
     * @param topicId - Topic identifier
     */
    async deleteTopic(topicId: string): Promise<void> {
        await apiClient.delete(`${BASE_PATH}/topics/${topicId}`);
    },

    /**
     * Fetch a page of non-deleted writing prompts with per-task-type counts.
     *
     * @param params - Pagination and filters
     * @returns Paginated prompt list
     */
    async getPrompts(params: AdminWritingPromptListParams): Promise<AdminWritingPromptListResponse> {
        const response = await apiClient.get<AdminWritingPromptListResponse>(`${BASE_PATH}/prompts`, { params });
        return response.data;
    },

    /**
     * Fetch the full content of a writing prompt.
     *
     * @param promptId - Prompt identifier
     * @returns Prompt detail
     */
    async getPrompt(promptId: string): Promise<AdminWritingPromptDetail> {
        const response = await apiClient.get<AdminWritingPromptDetail>(`${BASE_PATH}/prompts/${promptId}`);
        return response.data;
    },

    /**
     * Create an unpublished writing prompt.
     *
     * @param payload - Exam type, task type and content
     * @returns Created prompt detail
     */
    async createPrompt(payload: CreateWritingPromptPayload): Promise<AdminWritingPromptDetail> {
        const response = await apiClient.post<AdminWritingPromptDetail>(`${BASE_PATH}/prompts`, payload);
        return response.data;
    },

    /**
     * Replace the editable content of a writing prompt.
     *
     * @param promptId - Prompt identifier
     * @param payload - New content
     * @returns Updated prompt detail
     */
    async updatePrompt(promptId: string, payload: WritingPromptContentPayload): Promise<AdminWritingPromptDetail> {
        const response = await apiClient.put<AdminWritingPromptDetail>(`${BASE_PATH}/prompts/${promptId}`, payload);
        return response.data;
    },

    /**
     * Publish or unpublish a writing prompt.
     *
     * @param promptId - Prompt identifier
     * @param isPublished - Target publish state
     * @returns Updated prompt item
     */
    async setPromptPublished(promptId: string, isPublished: boolean): Promise<AdminWritingPromptItem> {
        const response = await apiClient.patch<AdminWritingPromptItem>(`${BASE_PATH}/prompts/${promptId}/publish`, {
            is_published: isPublished,
        });
        return response.data;
    },

    /**
     * Soft-delete a writing prompt.
     *
     * @param promptId - Prompt identifier
     */
    async deletePrompt(promptId: string): Promise<void> {
        await apiClient.delete(`${BASE_PATH}/prompts/${promptId}`);
    },

    /**
     * Fetch a page of non-deleted mock tests.
     *
     * @param params - Pagination and filters
     * @returns Paginated mock test list
     */
    async getTests(params: AdminWritingTestListParams): Promise<AdminWritingTestListResponse> {
        const response = await apiClient.get<AdminWritingTestListResponse>(`${BASE_PATH}/tests`, { params });
        return response.data;
    },

    /**
     * Fetch a mock test with every slot of its exam structure.
     *
     * @param testId - Test identifier
     * @returns Test detail
     */
    async getTest(testId: string): Promise<AdminWritingTestDetail> {
        const response = await apiClient.get<AdminWritingTestDetail>(`${BASE_PATH}/tests/${testId}`);
        return response.data;
    },

    /**
     * Create an unpublished mock test.
     *
     * @param payload - Exam type, title and slot assignments
     * @returns Created test detail
     */
    async createTest(payload: CreateWritingTestPayload): Promise<AdminWritingTestDetail> {
        const response = await apiClient.post<AdminWritingTestDetail>(`${BASE_PATH}/tests`, payload);
        return response.data;
    },

    /**
     * Update the title and slot assignments of a mock test.
     *
     * @param testId - Test identifier
     * @param payload - New title and slot assignments
     * @returns Updated test detail
     */
    async updateTest(testId: string, payload: UpdateWritingTestPayload): Promise<AdminWritingTestDetail> {
        const response = await apiClient.put<AdminWritingTestDetail>(`${BASE_PATH}/tests/${testId}`, payload);
        return response.data;
    },

    /**
     * Publish or unpublish a mock test.
     *
     * @param testId - Test identifier
     * @param isPublished - Target publish state
     * @returns Updated test detail
     */
    async setTestPublished(testId: string, isPublished: boolean): Promise<AdminWritingTestDetail> {
        const response = await apiClient.patch<AdminWritingTestDetail>(`${BASE_PATH}/tests/${testId}/publish`, {
            is_published: isPublished,
        });
        return response.data;
    },

    /**
     * Soft-delete an unpublished mock test.
     *
     * @param testId - Test identifier
     */
    async deleteTest(testId: string): Promise<void> {
        await apiClient.delete(`${BASE_PATH}/tests/${testId}`);
    },

    /**
     * Fetch a page of learner attempts with grading counters.
     *
     * @param params - Filters and pagination
     * @returns Paginated attempts
     */
    async getAttempts(params: AdminWritingAttemptListParams): Promise<AdminWritingAttemptListResponse> {
        const response = await apiClient.get<AdminWritingAttemptListResponse>(`${BASE_PATH}/attempts`, { params });
        return response.data;
    },

    /**
     * Fetch an attempt with its answers, grading results and technical error.
     *
     * @param attemptId - Attempt identifier
     * @returns Attempt detail
     */
    async getAttempt(attemptId: string): Promise<AdminWritingAttemptDetail> {
        const response = await apiClient.get<AdminWritingAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}`);
        return response.data;
    },

    /**
     * Queue a failed attempt for grading again.
     *
     * @param attemptId - Attempt identifier
     * @returns Attempt detail
     */
    async regradeAttempt(attemptId: string): Promise<AdminWritingAttemptDetail> {
        const response = await apiClient.post<AdminWritingAttemptDetail>(`${BASE_PATH}/attempts/${attemptId}/regrade`);
        return response.data;
    },

    /**
     * Queue every failed attempt of an exam type for grading again.
     *
     * @param examType - Exam type
     * @returns Number of queued attempts
     */
    async regradeFailedAttempts(examType: WritingExamType): Promise<AdminRegradeFailedResult> {
        const response = await apiClient.post<AdminRegradeFailedResult>(`${BASE_PATH}/attempts/regrade-failed`, null, {
            params: { exam_type: examType },
        });
        return response.data;
    },

    /**
     * Fetch the configured TOEIC proficiency level rules.
     *
     * @returns Rules, highest level first
     */
    async getToeicLevelRules(): Promise<ToeicLevelRule[]> {
        const response = await apiClient.get<ToeicLevelRule[]>(`${BASE_PATH}/toeic-level-rules`);
        return response.data;
    },

    /**
     * Fetch signed parameters for one direct image upload to Cloudinary.
     *
     * @returns Upload URL, signed parameters, allowed formats and maximum file size
     */
    async getImageUploadSignature(): Promise<WritingImageUploadSignature> {
        const response = await apiClient.post<WritingImageUploadSignature>(`${BASE_PATH}/images/signature`);
        return response.data;
    },

    /**
     * Upload an image file directly to Cloudinary with signed parameters.
     *
     * @param file - Image file
     * @param signature - Signed parameters from getImageUploadSignature
     * @param onProgress - Callback receiving the upload percentage from 0 to 100
     * @returns Secure delivery URL of the uploaded image
     * @throws AxiosError when Cloudinary rejects the upload or the network fails
     */
    async uploadImageToCloudinary(
        file: File,
        signature: WritingImageUploadSignature,
        onProgress: (percent: number) => void
    ): Promise<string> {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("api_key", signature.api_key);
        formData.append("timestamp", String(signature.timestamp));
        formData.append("signature", signature.signature);
        formData.append("folder", signature.folder);
        formData.append("allowed_formats", signature.allowed_formats);
        const response = await axios.post<CloudinaryUploadResponse>(signature.upload_url, formData, {
            timeout: WRITING_IMAGE_UPLOAD_TIMEOUT_MS,
            onUploadProgress: (event) => {
                if (event.total) {
                    onProgress(Math.round((event.loaded / event.total) * 100));
                }
            },
        });
        return response.data.secure_url;
    },
};
