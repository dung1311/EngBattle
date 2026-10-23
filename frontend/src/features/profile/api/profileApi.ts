import { apiClient } from "../../../lib/apiClient";
import type { User } from "../../../types/user";
import type {
    UpdateProfileRequest,
    UserQuotasResponse,
    DemoFeatureResponse,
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

    upgradePro: async (days: number = 30): Promise<User> => {
        const response = await apiClient.post<User>("/profile/upgrade-pro", { days });
        return response.data;
    },

    demoPlayMatch: async (): Promise<DemoFeatureResponse> => {
        const response = await apiClient.post<DemoFeatureResponse>("/profile/demo-match");
        return response.data;
    },

    demoVipFeature: async (): Promise<DemoFeatureResponse> => {
        const response = await apiClient.post<DemoFeatureResponse>("/profile/demo-vip-feature");
        return response.data;
    },
};
