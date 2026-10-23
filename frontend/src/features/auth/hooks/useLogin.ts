import { useState } from "react";
import { authApi } from "../api/authApi";
import type { UserLoginRequest, TokenResponse } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

interface UseLoginOptions {
    onSuccess?: (response: TokenResponse) => void;
    onError?: (message: string) => void;
}

export const useLogin = (options?: UseLoginOptions) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const login = async (payload: UserLoginRequest, remember: boolean = false): Promise<TokenResponse | null> => {
        setIsLoading(true);
        setError(null);

        try {
            const cleanPayload: UserLoginRequest = {
                email: payload.email.trim().toLowerCase(),
                password: payload.password,
            };

            const response = await authApi.login(cleanPayload);

            // Persist session (Refresh token is securely handled by HttpOnly cookie!)
            if (remember) {
                localStorage.setItem("access_token", response.access_token);
                localStorage.setItem("user", JSON.stringify(response.user));
            } else {
                sessionStorage.setItem("access_token", response.access_token);
                sessionStorage.setItem("user", JSON.stringify(response.user));
            }

            options?.onSuccess?.(response);
            return response;
        } catch (err) {
            const message = getErrorMessage(err);
            setError(message);
            options?.onError?.(message);
            return null;
        } finally {
            setIsLoading(false);
        }
    };

    const clearError = () => setError(null);

    return {
        login,
        isLoading,
        error,
        clearError,
    };
};
