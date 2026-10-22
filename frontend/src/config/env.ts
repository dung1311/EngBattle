export const getApiBaseUrl = (): string => {
    return import.meta.env.VITE_API_BASE_URL || "http://localhost:8080/api";
};

export const env = {
    API_BASE_URL: getApiBaseUrl(),
};
