import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8080/api";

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
            const refreshResponse = await axios.post<{
                access_token: string;
            }>(
                `${API_BASE_URL}/auth/refresh`,
                {},
                { withCredentials: true }
            );

            const newAccessToken = refreshResponse.data.access_token;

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
            // Clear expired session
            localStorage.removeItem("access_token");
            localStorage.removeItem("user");
            sessionStorage.removeItem("access_token");
            sessionStorage.removeItem("user");
            return Promise.reject(refreshErr);
        } finally {
            isRefreshing = false;
        }
    }
);

/**
 * Extracts a user-friendly error message from an API error or unknown error.
 */
export function getErrorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
        const detail = error.response?.data?.detail;
        if (typeof detail === "string") {
            return detail.replace(/^(Value error|Assertion failed),\s*/i, "");
        }
        if (Array.isArray(detail) && detail.length > 0) {
            const firstErr = detail[0];
            const msg = typeof firstErr === "string" ? firstErr : firstErr?.msg || "";
            if (msg) {
                return msg.replace(/^(Value error|Assertion failed),\s*/i, "");
            }
        }
        if (error.response?.data?.message) {
            return String(error.response.data.message);
        }
        if (error.response?.status === 429) {
            return "Bạn đã gửi yêu cầu quá nhanh. Vui lòng đợi trong giây lát rồi thử lại.";
        }
        if (error.response?.status === 500) {
            return "Hệ thống đang bận hoặc gặp sự cố gián đoạn. Vui lòng thử lại sau giây lát.";
        }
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
