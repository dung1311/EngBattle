import { apiClient } from "./apiClient";
import { isTransientRequestError } from "./httpErrors";
import {
    AI_TASK_MAX_WAIT_MS,
    AI_TASK_POLL_INTERVAL_MS,
    AI_TASK_POLL_MAX_BACKOFF_MS,
    AI_TASK_TIMEOUT_MESSAGE,
} from "../constants/aiTask";

export type AITaskStatus = "queued" | "running" | "succeeded" | "failed";

export interface AITaskErrorInfo {
    status_code: number;
    detail: string;
}

export interface AITask<T> {
    task_id: string;
    kind: string;
    status: AITaskStatus;
    result: T | null;
    error: AITaskErrorInfo | null;
}

/**
 * Error raised when an AI task fails or does not finish within the maximum wait.
 *
 * @param message - User-facing error message
 * @param statusCode - HTTP status code describing the failure, or null when the wait timed out
 */
export class AITaskFailedError extends Error {
    readonly statusCode: number | null;

    constructor(message: string, statusCode: number | null) {
        super(message);
        this.name = "AITaskFailedError";
        this.statusCode = statusCode;
    }
}

/**
 * Fetch the current state of an AI task submitted by the current user.
 *
 * @param taskId - Task identifier
 * @returns The task state
 */
export async function getAITask<T>(taskId: string): Promise<AITask<T>> {
    const response = await apiClient.get<AITask<T>>(`/v1/ai-tasks/${taskId}`);
    return response.data;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Poll an AI task until it succeeds or fails.
 * Transient poll errors are retried with exponential backoff until the maximum wait.
 *
 * @param task - Task state returned when the task was submitted
 * @returns The task result
 * @throws AITaskFailedError when the task fails or exceeds the maximum wait
 * @throws The poll request error when it is not transient
 */
export async function waitForAITask<T>(task: AITask<T>): Promise<T> {
    const deadline = Date.now() + AI_TASK_MAX_WAIT_MS;
    let current = task;
    let consecutiveErrors = 0;
    while (current.status !== "succeeded") {
        if (current.status === "failed") {
            throw new AITaskFailedError(
                current.error?.detail ?? AI_TASK_TIMEOUT_MESSAGE,
                current.error?.status_code ?? null
            );
        }
        if (Date.now() >= deadline) {
            throw new AITaskFailedError(AI_TASK_TIMEOUT_MESSAGE, null);
        }
        await sleep(Math.min(AI_TASK_POLL_MAX_BACKOFF_MS, AI_TASK_POLL_INTERVAL_MS * 2 ** consecutiveErrors));
        try {
            current = await getAITask<T>(current.task_id);
            consecutiveErrors = 0;
        } catch (error) {
            if (!isTransientRequestError(error)) throw error;
            consecutiveErrors += 1;
        }
    }
    return current.result as T;
}
