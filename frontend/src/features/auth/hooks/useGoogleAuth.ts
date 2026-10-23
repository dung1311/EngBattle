import { useState, useCallback, useRef } from "react";
import { authApi } from "../api/authApi";
import type { TokenResponse } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

interface UseGoogleAuthOptions {
    onSuccess?: (response: TokenResponse) => void;
    onError?: (message: string) => void;
}

declare global {
    interface Window {
        google?: {
            accounts: {
                id: {
                    initialize: (options: {
                        client_id: string;
                        callback: (response: { credential: string }) => void;
                        auto_select?: boolean;
                        cancel_on_tap_outside?: boolean;
                    }) => void;
                    prompt: (notification?: (notification: {
                        isNotDisplayed: () => boolean;
                        isSkippedMoment: () => boolean;
                        getNotDisplayedReason: () => string;
                        getSkippedReason: () => string;
                    }) => void) => void;
                    renderButton: (
                        parent: HTMLElement,
                        options: {
                            type?: "standard" | "icon";
                            theme?: "outline" | "filled_blue" | "filled_black";
                            size?: "large" | "medium" | "small";
                            text?: "signin_with" | "signup_with" | "continue_with";
                            shape?: "rectangular" | "pill" | "circle" | "square";
                            logo_alignment?: "left" | "center";
                            width?: number;
                        }
                    ) => void;
                };
            };
        };
    }
}

export const useGoogleAuth = ({ onSuccess, onError }: UseGoogleAuthOptions = {}) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const clientIdRef = useRef<string | null>(null);

    const getClientId = async (): Promise<string | null> => {
        if (clientIdRef.current) return clientIdRef.current;

        const envId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
        if (envId && envId.trim()) {
            clientIdRef.current = envId.trim();
            return clientIdRef.current;
        }

        try {
            const config = await authApi.getGoogleConfig();
            if (config.client_id && config.client_id.trim()) {
                clientIdRef.current = config.client_id.trim();
                return clientIdRef.current;
            }
        } catch {
            // Backend config fetch failed
        }

        return null;
    };

    const loginWithGoogle = useCallback(async () => {
        setIsLoading(true);
        setError(null);

        // Check Google SDK is loaded
        if (!window.google?.accounts?.id) {
            const msg = "Google Identity Services SDK chưa được tải xong. Vui lòng thử lại sau giây lát.";
            setError(msg);
            onError?.(msg);
            setIsLoading(false);
            return;
        }

        const clientId = await getClientId();
        if (!clientId) {
            const msg = "Chưa cấu hình GOOGLE_CLIENT_ID trong file .env trên server.";
            setError(msg);
            onError?.(msg);
            setIsLoading(false);
            return;
        }

        try {
            window.google.accounts.id.initialize({
                client_id: clientId,
                callback: async (response) => {
                    if (!response?.credential) {
                        setIsLoading(false);
                        return;
                    }

                    try {
                        setIsLoading(true);
                        const tokenResponse = await authApi.googleLogin(response.credential);

                        // Save session (refresh token is handled via HttpOnly cookie)
                        localStorage.setItem("access_token", tokenResponse.access_token);
                        localStorage.setItem("user", JSON.stringify(tokenResponse.user));

                        onSuccess?.(tokenResponse);
                    } catch (err) {
                        const errMsg = getErrorMessage(err);
                        setError(errMsg);
                        onError?.(errMsg);
                    } finally {
                        setIsLoading(false);
                    }
                },
                auto_select: false,
                cancel_on_tap_outside: true,
            });

            // Trigger Google popup prompt
            window.google.accounts.id.prompt((notification) => {
                if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
                    // If One Tap is blocked or dismissed, render hidden button and trigger click
                    let hiddenContainer = document.getElementById("gsi-hidden-anchor");
                    if (!hiddenContainer) {
                        hiddenContainer = document.createElement("div");
                        hiddenContainer.id = "gsi-hidden-anchor";
                        hiddenContainer.style.position = "absolute";
                        hiddenContainer.style.top = "-9999px";
                        hiddenContainer.style.left = "-9999px";
                        hiddenContainer.style.opacity = "0";
                        hiddenContainer.style.pointerEvents = "none";
                        document.body.appendChild(hiddenContainer);
                    }

                    window.google?.accounts.id.renderButton(hiddenContainer, {
                        type: "standard",
                        theme: "outline",
                        size: "large",
                    });

                    const innerButton = hiddenContainer.querySelector('div[role="button"]') as HTMLElement | null;
                    if (innerButton) {
                        innerButton.click();
                    } else {
                        setIsLoading(false);
                    }
                }
            });
        } catch (err) {
            const errMsg = getErrorMessage(err);
            setError(errMsg);
            onError?.(errMsg);
            setIsLoading(false);
        }
    }, [onSuccess, onError]);

    const clearError = () => setError(null);

    return {
        loginWithGoogle,
        isLoading,
        error,
        clearError,
    };
};
