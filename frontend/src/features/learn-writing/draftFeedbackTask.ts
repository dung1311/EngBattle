import { AITaskFailedError, getAITask, waitForAITask, type AITask } from "../../lib/aiTask";
import { isTransientRequestError } from "../../lib/httpErrors";
import type { DraftFeedback } from "./learnWritingTypes";

const PENDING_DRAFT_FEEDBACK_KEY_PREFIX = "learn-writing:draft-feedback-task:";

export interface PendingDraftFeedback {
    taskId: string;
    orderIndex: number;
}

const getPendingKey = (attemptId: string) => `${PENDING_DRAFT_FEEDBACK_KEY_PREFIX}${attemptId}`;

/**
 * Check whether an error ends the wait for a draft feedback task for good.
 *
 * @param error - Error thrown while fetching or waiting for the task
 * @returns False for transient request errors and for the client-side wait timeout; true otherwise
 */
const isFinalTaskError = (error: unknown): boolean => {
    if (error instanceof AITaskFailedError) return error.statusCode !== null;
    return !isTransientRequestError(error);
};

/**
 * Remove the stored pending task of an attempt when an error ends the wait for good.
 *
 * @param attemptId - Practice attempt identifier
 * @param error - Error thrown while fetching or waiting for the task
 */
const forgetPendingOnFinalError = (attemptId: string, error: unknown): void => {
    if (isFinalTaskError(error)) sessionStorage.removeItem(getPendingKey(attemptId));
};

/**
 * Read the draft feedback task still awaited for a practice attempt in this browser tab.
 *
 * @param attemptId - Practice attempt identifier
 * @returns The pending task, or null when none is stored
 */
export function getPendingDraftFeedback(attemptId: string): PendingDraftFeedback | null {
    const raw = sessionStorage.getItem(getPendingKey(attemptId));
    return raw ? (JSON.parse(raw) as PendingDraftFeedback) : null;
}

/**
 * Wait for a submitted draft feedback task, remembering it in session storage until it succeeds, fails,
 * or the task can no longer be fetched. The task stays remembered after transient errors and the wait timeout.
 *
 * @param attemptId - Practice attempt identifier
 * @param orderIndex - 1-based answer index
 * @param task - Task state returned on submission
 * @returns The draft feedback
 * @throws AITaskFailedError when the task fails or exceeds the maximum wait
 */
export async function awaitDraftFeedbackTask(
    attemptId: string,
    orderIndex: number,
    task: AITask<DraftFeedback>
): Promise<DraftFeedback> {
    const pending: PendingDraftFeedback = { taskId: task.task_id, orderIndex };
    sessionStorage.setItem(getPendingKey(attemptId), JSON.stringify(pending));
    try {
        const feedback = await waitForAITask(task);
        sessionStorage.removeItem(getPendingKey(attemptId));
        return feedback;
    } catch (error) {
        forgetPendingOnFinalError(attemptId, error);
        throw error;
    }
}

/**
 * Resume waiting for the draft feedback task stored for a practice attempt.
 *
 * @param attemptId - Practice attempt identifier
 * @param pending - Pending task read with getPendingDraftFeedback
 * @returns The draft feedback
 * @throws AITaskFailedError when the task fails or exceeds the maximum wait; an API error when the task cannot be fetched
 */
export async function resumeDraftFeedbackTask(attemptId: string, pending: PendingDraftFeedback): Promise<DraftFeedback> {
    let task: AITask<DraftFeedback>;
    try {
        task = await getAITask<DraftFeedback>(pending.taskId);
    } catch (error) {
        forgetPendingOnFinalError(attemptId, error);
        throw error;
    }
    return awaitDraftFeedbackTask(attemptId, pending.orderIndex, task);
}
