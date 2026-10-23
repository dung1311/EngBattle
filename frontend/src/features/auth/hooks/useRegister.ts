import { useState } from "react";
import { authApi } from "../api/authApi";
import type { UserRegisterRequest, MessageResponse } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

interface UseRegisterOptions {
    onSuccess?: (response: MessageResponse, email: string) => void;
    onError?: (message: string) => void;
}

export const useRegister = (options?: UseRegisterOptions) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const register = async (payload: UserRegisterRequest): Promise<MessageResponse | null> => {
        setIsLoading(true);
        setError(null);

        const cleanEmail = payload.email.trim().toLowerCase();

        try {
            const cleanPayload: UserRegisterRequest = {
                username: payload.username.trim().toLowerCase(),
                email: cleanEmail,
                password: payload.password,
            };

            const response = await authApi.register(cleanPayload);
            options?.onSuccess?.(response, cleanEmail);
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
        register,
        isLoading,
        error,
        clearError,
    };
};
