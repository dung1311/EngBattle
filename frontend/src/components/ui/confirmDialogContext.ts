import { createContext, useContext } from "react";

export type ConfirmDialogTone = "primary" | "danger";

export interface ConfirmDialogOptions {
    title: string;
    message: string;
    confirmText: string;
    cancelText?: string;
    tone?: ConfirmDialogTone;
}

export interface NotifyDialogOptions {
    title: string;
    message: string;
    closeText?: string;
}

export interface ConfirmDialogApi {
    confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
    notify: (options: NotifyDialogOptions) => Promise<void>;
}

export const ConfirmDialogContext = createContext<ConfirmDialogApi | null>(null);

/**
 * Returns the app dialog API: `confirm` resolves true when the user accepts, `notify` resolves when the user closes.
 *
 * @returns Dialog API of the nearest ConfirmDialogProvider
 * @throws Error when used outside ConfirmDialogProvider
 */
export function useConfirmDialog(): ConfirmDialogApi {
    const api = useContext(ConfirmDialogContext);
    if (!api) {
        throw new Error("useConfirmDialog must be used inside ConfirmDialogProvider.");
    }
    return api;
}
