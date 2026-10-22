import { useState } from "react";
import { authApi } from "../api/authApi";
import type { UserRegisterRequest, User } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

interface UseRegisterOptions {
    onSuccess?: (user: User) => void;
    onError?: (message: string) => void;
}

export const useRegister = (options?: UseRegisterOptions) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const register = async (payload: UserRegisterRequest): Promise<User | null> => {
        setIsLoading(true);
        setError(null);

        try {
            const cleanPayload: UserRegisterRequest = {
                email: payload.email.trim().toLowerCase(),
                password: payload.password,
            };

            const user = await authApi.register(cleanPayload);
            options?.onSuccess?.(user);
            return user;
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
