import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const API_BASE_URL: string = import.meta.env.VITE_API_URL;

export const apiClient = axios.create({
    baseURL: API_BASE_URL,
    timeout: 10000,
    withCredentials: true, // Send and receive HttpOnly cookies across origins
    headers: {
        "Content-Type": "application/json",
    },
});

// Helper to retrieve access token from memory / storage
const getAccessToken = (): string | null => {
    return sessionStorage.getItem("access_token") || localStorage.getItem("access_token");
};

// Request interceptor to attach access token if available
apiClient.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        const token = getAccessToken();
        if (token && config.headers && !config.headers.Authorization) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

const REFRESH_CONFLICT_RETRY_DELAY_MS = 1000;
const SESSION_EXPIRED_STATUSES = [401, 403];

export const AUTH_EXPIRED_EVENT = "auth:expired";

// Remove stored tokens and user, then notify listeners that the session has expired
const expireSession = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("user");
    sessionStorage.removeItem("access_token");
    sessionStorage.removeItem("user");
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
};

// Call refresh endpoint; retry once when another tab rotated the shared refresh cookie first (409)
const requestTokenRefresh = async (): Promise<string> => {
    try {
        const response = await axios.post<{ access_token: string }>(
            `${API_BASE_URL}/auth/refresh`,
            {},
            { withCredentials: true }
        );
        return response.data.access_token;
    } catch (err) {
        if (!axios.isAxiosError(err) || err.response?.status !== 409) {
            throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, REFRESH_CONFLICT_RETRY_DELAY_MS));
        const retryResponse = await axios.post<{ access_token: string }>(
            `${API_BASE_URL}/auth/refresh`,
            {},
            { withCredentials: true }
        );
        return retryResponse.data.access_token;
    }
};

// Handling Silent Refresh on 401
let isRefreshing = false;
let failedQueue: Array<{
    resolve: (token: string) => void;
    reject: (error: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
    failedQueue.forEach((prom) => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve(token as string);
        }
    });
    failedQueue = [];
};

apiClient.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
        const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

        // If error is not 401 or request is already a retry or is an auth endpoint itself
        if (
            error.response?.status !== 401 ||
            !originalRequest ||
            originalRequest._retry ||
            originalRequest.url?.includes("/auth/login") ||
            originalRequest.url?.includes("/auth/refresh") ||
            originalRequest.url?.includes("/auth/register")
        ) {
            return Promise.reject(error);
        }

        if (isRefreshing) {
            return new Promise((resolve, reject) => {
                failedQueue.push({
                    resolve: (token: string) => {
                        if (originalRequest.headers) {
                            originalRequest.headers.Authorization = `Bearer ${token}`;
                        }
                        resolve(apiClient(originalRequest));
                    },
                    reject: (err: unknown) => {
                        reject(err);
                    },
                });
            });
        }

        originalRequest._retry = true;
        isRefreshing = true;

        try {
            // Trigger refresh endpoint - browser automatically sends HttpOnly refresh_token cookie
            const newAccessToken = await requestTokenRefresh();

            // Update storage
            if (localStorage.getItem("access_token")) {
                localStorage.setItem("access_token", newAccessToken);
            } else {
                sessionStorage.setItem("access_token", newAccessToken);
            }

            processQueue(null, newAccessToken);

            if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
            }

            return apiClient(originalRequest);
        } catch (refreshErr) {
            processQueue(refreshErr, null);
            // Expire the stored session when the refresh endpoint rejects the refresh token
            const refreshStatus = axios.isAxiosError(refreshErr) ? refreshErr.response?.status : undefined;
            if (refreshStatus !== undefined && SESSION_EXPIRED_STATUSES.includes(refreshStatus)) {
                expireSession();
            }
            return Promise.reject(refreshErr);
        } finally {
            isRefreshing = false;
        }
    }
);

/**
 * Extracts a user-friendly error message from an API error or unknown error.
 * Prioritizes custom response message, detail string, or first structured error item.
 */
export function getErrorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
        // 1. Structured message property from custom API response
        if (error.response?.data?.message) {
            return String(error.response.data.message);
        }

        // 2. Detail property (string from HTTPException)
        const detail = error.response?.data?.detail;
        if (typeof detail === "string") {
            return detail.replace(/^(Value error|Assertion failed),\s*/i, "");
        }

        // 3. Detail array (structured validation error items)
        if (Array.isArray(detail) && detail.length > 0) {
            const firstErr = detail[0];
            const msg =
                typeof firstErr === "string"
                    ? firstErr
                    : firstErr?.message || firstErr?.msg || "";
            if (msg) {
                return String(msg).replace(/^(Value error|Assertion failed),\s*/i, "");
            }
        }

        // 4. Status code fallback defaults
        if (error.response?.status === 429) {
            return "Bạn đã gửi yêu cầu quá nhanh. Vui lòng đợi trong giây lát rồi thử lại.";
        }
        if (error.response?.status === 500) {
            return "Hệ thống đang bận hoặc gặp sự cố gián đoạn. Vui lòng thử lại sau giây lát.";
        }

        // 5. Network errors
        if (error.code === "ECONNABORTED" || error.message?.includes("timeout")) {
            return "Kết nối mạng quá thời gian chờ. Vui lòng kiểm tra lại đường truyền internet.";
        }
        if (error.message === "Network Error") {
            return "Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại đường truyền internet.";
        }
        if (error.message) {
            return error.message;
        }
    }
    if (error instanceof Error) {
        return error.message;
    }
    return "Đã xảy ra lỗi không xác định. Vui lòng thử lại.";
}

/**
 * Extracts a key-value map of field validation errors ({ [fieldName]: errorMessage })
 * from a 422 Unprocessable Entity API response.
 */
export function getFieldErrors(error: unknown): Record<string, string> {
    if (axios.isAxiosError(error)) {
        // Direct errors dictionary: { [field]: message }
        if (error.response?.data?.errors && typeof error.response.data.errors === "object") {
            return error.response.data.errors as Record<string, string>;
        }

        // Structured detail list: [{ field: "email", message: "..." }]
        const detail = error.response?.data?.detail;
        if (Array.isArray(detail)) {
            const map: Record<string, string> = {};
            for (const item of detail) {
                if (item && typeof item === "object") {
                    const fieldName = item.field || (Array.isArray(item.loc) ? item.loc.slice(1).join(".") : null);
                    const msg = item.message || item.msg;
                    if (fieldName && msg && !map[fieldName]) {
                        map[fieldName] = String(msg).replace(/^(Value error|Assertion failed),\s*/i, "");
                    }
                }
            }
            return map;
        }
    }
    return {};
}
