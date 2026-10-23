import { apiClient } from "../../../lib/apiClient";
import type {
    UserRegisterRequest,
    UserLoginRequest,
    UpdateProfileRequest,
    VerifyOtpRequest,
    ResendOtpRequest,
    GoogleConfigResponse,
    MessageResponse,
    ForgotPasswordRequest,
    VerifyResetOtpRequest,
    VerifyResetOtpResponse,
    ResetPasswordRequest,
    User,
    TokenResponse,
} from "../types";

export const authApi = {
    getGoogleConfig: async (): Promise<GoogleConfigResponse> => {
        const response = await apiClient.get<GoogleConfigResponse>("/auth/google/config");
        return response.data;
    },

    googleLogin: async (idToken: string): Promise<TokenResponse> => {
        const response = await apiClient.post<TokenResponse>("/auth/google", {
            id_token: idToken,
        });
        return response.data;
    },

    register: async (data: UserRegisterRequest): Promise<MessageResponse> => {
        const response = await apiClient.post<MessageResponse>("/auth/register", data);
        return response.data;
    },

    verifyOtp: async (data: VerifyOtpRequest): Promise<TokenResponse> => {
        const response = await apiClient.post<TokenResponse>("/auth/verify-otp", data);
        return response.data;
    },

    resendOtp: async (data: ResendOtpRequest): Promise<MessageResponse> => {
        const response = await apiClient.post<MessageResponse>("/auth/resend-otp", data);
        return response.data;
    },

    login: async (data: UserLoginRequest): Promise<TokenResponse> => {
        const response = await apiClient.post<TokenResponse>("/auth/login", data);
        return response.data;
    },

    refreshToken: async (): Promise<TokenResponse> => {
        const response = await apiClient.post<TokenResponse>("/auth/refresh", {});
        return response.data;
    },

    logout: async (): Promise<MessageResponse> => {
        const response = await apiClient.post<MessageResponse>("/auth/logout", {});
        return response.data;
    },

    getMe: async (): Promise<User> => {
        const response = await apiClient.get<User>("/auth/me");
        return response.data;
    },

    updateProfile: async (data: UpdateProfileRequest): Promise<User> => {
        const response = await apiClient.patch<User>("/auth/profile", data);
        return response.data;
    },

    forgotPassword: async (data: ForgotPasswordRequest): Promise<MessageResponse> => {
        const response = await apiClient.post<MessageResponse>("/auth/forgot-password", data);
        return response.data;
    },

    verifyResetOtp: async (data: VerifyResetOtpRequest): Promise<VerifyResetOtpResponse> => {
        const response = await apiClient.post<VerifyResetOtpResponse>("/auth/verify-reset-otp", data);
        return response.data;
    },

    resetPassword: async (data: ResetPasswordRequest): Promise<MessageResponse> => {
        const response = await apiClient.post<MessageResponse>("/auth/reset-password", data);
        return response.data;
    },
};
