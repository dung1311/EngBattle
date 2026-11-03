import axios from "axios";

/**
 * Check whether a failed API request may succeed when repeated.
 *
 * @param error - Error thrown by the request
 * @returns True for network errors, timeouts, 429 and 5xx responses
 */
export const isTransientRequestError = (error: unknown): boolean => {
    if (!axios.isAxiosError(error)) return false;
    const status = error.response?.status;
    return status === undefined || status === 429 || status >= 500;
};
