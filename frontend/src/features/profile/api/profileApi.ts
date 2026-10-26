import { apiClient } from "../../../lib/apiClient";
import type { User } from "../../../types/user";
import type {
    UpdateProfileRequest,
    UserQuotasResponse,
} from "../types";


export const profileApi = {
    getMe: async (): Promise<User> => {
        const response = await apiClient.get<User>("/profile/me");
        return response.data;
    },

    updateProfile: async (data: UpdateProfileRequest): Promise<User> => {
        const response = await apiClient.patch<User>("/profile", data);
        return response.data;
    },

    getQuotas: async (): Promise<UserQuotasResponse> => {
        const response = await apiClient.get<UserQuotasResponse>("/profile/quotas");
        return response.data;
    },
};
