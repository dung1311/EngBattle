import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info, X } from "lucide-react";
import {
    ConfirmDialogContext,
    type ConfirmDialogApi,
    type ConfirmDialogOptions,
    type ConfirmDialogTone,
    type NotifyDialogOptions,
} from "./confirmDialogContext";

const DEFAULT_CANCEL_TEXT = "Hủy";
const DEFAULT_CLOSE_TEXT = "Đã hiểu";

interface DialogState {
    kind: "confirm" | "notify";
    title: string;
    message: string;
    confirmText: string;
    cancelText: string;
    tone: ConfirmDialogTone;
}

const TONE_CLASSES: Record<ConfirmDialogTone, { icon: string; button: string }> = {
    primary: {
        icon: "bg-blue-100 text-brand-blue ring-4 ring-blue-50",
        button: "bg-brand-blue hover:bg-blue-700",
    },
    danger: {
        icon: "bg-red-100 text-red-600 ring-4 ring-red-50",
        button: "bg-red-600 hover:bg-red-700",
    },
};

/**
 * Provides app-wide confirm and notify dialogs through `useConfirmDialog`, rendering one modal at a time; opening a
 * new dialog resolves the pending one as cancelled.
 */
export const ConfirmDialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [dialog, setDialog] = useState<DialogState | null>(null);
    const resolverRef = useRef<((accepted: boolean) => void) | null>(null);
    const confirmButtonRef = useRef<HTMLButtonElement>(null);

    /**
     * Closes the open dialog and resolves its promise.
     *
     * @param accepted - Whether the user accepted the dialog
     */
    const close = useCallback((accepted: boolean) => {
        resolverRef.current?.(accepted);
        resolverRef.current = null;
        setDialog(null);
    }, []);

    /**
     * Opens a dialog and returns a promise resolved when it closes.
     *
     * @param next - Dialog content
     * @returns Whether the user accepted the dialog
     */
    const open = useCallback((next: DialogState): Promise<boolean> => {
        resolverRef.current?.(false);
        setDialog(next);
        return new Promise<boolean>((resolve) => {
            resolverRef.current = resolve;
        });
    }, []);

    const api = useMemo<ConfirmDialogApi>(
        () => ({
            confirm: (options: ConfirmDialogOptions) =>
                open({
                    kind: "confirm",
                    title: options.title,
                    message: options.message,
                    confirmText: options.confirmText,
                    cancelText: options.cancelText ?? DEFAULT_CANCEL_TEXT,
                    tone: options.tone ?? "primary",
                }),
            notify: async (options: NotifyDialogOptions) => {
                await open({
                    kind: "notify",
                    title: options.title,
                    message: options.message,
                    confirmText: options.closeText ?? DEFAULT_CLOSE_TEXT,
                    cancelText: "",
                    tone: "primary",
                });
            },
        }),
        [open]
    );

    // Focus the main action and close with Escape while a dialog is open
    useEffect(() => {
        if (!dialog) return;
        confirmButtonRef.current?.focus();
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") close(dialog.kind === "notify");
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [dialog, close]);

    const tone = dialog ? TONE_CLASSES[dialog.tone] : null;
    const Icon = dialog?.tone === "danger" ? AlertTriangle : Info;

    return (
        <ConfirmDialogContext.Provider value={api}>
            {children}
            {dialog && tone && (
                <div
                    className="fixed inset-0 z-100 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => close(dialog.kind === "notify")}
                >
                    <div
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="confirm-dialog-title"
                        aria-describedby="confirm-dialog-message"
                        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick={() => close(dialog.kind === "notify")}
                            aria-label="Đóng"
                            className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>

                        <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${tone.icon}`}>
                            <Icon className="w-6 h-6 stroke-[2.2]" />
                        </div>

                        <div className="text-center space-y-1.5">
                            <h3 id="confirm-dialog-title" className="text-lg font-bold text-gray-900">
                                {dialog.title}
                            </h3>
                            <p id="confirm-dialog-message" className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
                                {dialog.message}
                            </p>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
                            {dialog.kind === "confirm" && (
                                <button
                                    type="button"
                                    onClick={() => close(false)}
                                    className="flex-1 h-11 rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
                                >
                                    {dialog.cancelText}
                                </button>
                            )}
                            <button
                                ref={confirmButtonRef}
                                type="button"
                                onClick={() => close(true)}
                                className={`flex-1 h-11 rounded-xl text-sm font-bold text-white transition-colors cursor-pointer ${tone.button}`}
                            >
                                {dialog.confirmText}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </ConfirmDialogContext.Provider>
    );
};
