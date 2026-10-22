import { apiClient } from "../../../lib/apiClient";
import type {
    UserRegisterRequest,
    UserLoginRequest,
    User,
    TokenResponse
} from "../types";

export const authApi = {
    register: async (data: UserRegisterRequest): Promise<User> => {
        const response = await apiClient.post<User>("/auth/register", data);
        return response.data;
    },

    login: async (data: UserLoginRequest): Promise<TokenResponse> => {
        const response = await apiClient.post<TokenResponse>("/auth/login", data);
        return response.data;
    },

    getMe: async (token: string): Promise<User> => {
        const response = await apiClient.get<User>("/auth/me", {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        });
        return response.data;
    },
};
