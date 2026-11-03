import { useState, useEffect } from "react";
import { authApi } from "../api/authApi";
import type { TokenResponse } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { OTP_RESEND_COOLDOWN_SECONDS } from "../constants/auth";

interface UseOtpVerificationOptions {
    email: string;
    password: string;
    onSuccess?: (response: TokenResponse) => void;
    onError?: (message: string) => void;
}

export const useOtpVerification = ({ email, password, onSuccess, onError }: UseOtpVerificationOptions) => {
    const [isVerifying, setIsVerifying] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [cooldown, setCooldown] = useState(OTP_RESEND_COOLDOWN_SECONDS);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = setInterval(() => {
            setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldown]);

    const verifyOtp = async (otp: string): Promise<TokenResponse | null> => {
        setIsVerifying(true);
        setError(null);

        try {
            const response = await authApi.verifyOtp({
                email: email.trim().toLowerCase(),
                otp: otp.trim(),
                password,
            });

            // Save session to storage (Refresh token is securely handled by HttpOnly cookie!)
            localStorage.setItem("access_token", response.access_token);
            localStorage.setItem("user", JSON.stringify(response.user));

            onSuccess?.(response);
            return response;
        } catch (err) {
            const message = getErrorMessage(err);
            setError(message);
            onError?.(message);
            return null;
        } finally {
            setIsVerifying(false);
        }
    };

    const resendOtp = async (): Promise<boolean> => {
        if (cooldown > 0) return false;
        setIsResending(true);
        setError(null);

        try {
            await authApi.resendOtp({ email: email.trim().toLowerCase() });
            setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
            return true;
        } catch (err) {
            const message = getErrorMessage(err);
            setError(message);
            onError?.(message);
            return false;
        } finally {
            setIsResending(false);
        }
    };

    const clearError = () => setError(null);

    return {
        verifyOtp,
        resendOtp,
        isVerifying,
        isResending,
        error,
        cooldown,
        clearError,
    };
};
