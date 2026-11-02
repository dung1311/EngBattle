import React from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Crown, X } from "lucide-react";

export type NoticeToastTone = "success" | "upgrade";

export interface NoticeToastState {
    message: string;
    tone: NoticeToastTone;
}

interface NoticeToastProps {
    notice: NoticeToastState | null;
    onClose: () => void;
    actionLabel?: string;
    onAction?: () => void;
}

const TONE_META: Record<NoticeToastTone, { containerClass: string; closeClass: string; icon: React.ReactNode }> = {
    success: {
        containerClass: "bg-emerald-50 border-emerald-200 text-emerald-800",
        closeClass: "text-emerald-600 hover:text-emerald-800 hover:bg-emerald-100",
        icon: <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />,
    },
    upgrade: {
        containerClass: "bg-amber-50 border-amber-200 text-amber-900",
        closeClass: "text-amber-600 hover:text-amber-800 hover:bg-amber-100",
        icon: <Crown className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />,
    },
};

/**
 * Toast fixed to the bottom-right corner of the viewport, with an optional action button.
 *
 * @param notice - Message and tone to display; nothing is rendered when null.
 * @param onClose - Callback invoked by the close button.
 * @param actionLabel - Label of the action button; the button is rendered only with onAction.
 * @param onAction - Callback invoked by the action button.
 */
export const NoticeToast: React.FC<NoticeToastProps> = ({ notice, onClose, actionLabel, onAction }) => {
    if (!notice) return null;
    const meta = TONE_META[notice.tone];

    return createPortal(
        <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-4 right-4 left-4 sm:left-auto z-50 sm:max-w-sm p-3 pr-2 rounded-xl border text-sm shadow-lg flex items-start gap-2 animate-fadeIn ${meta.containerClass}`}
        >
            {meta.icon}
            <div className="flex-1 space-y-2">
                <p>{notice.message}</p>
                {actionLabel && onAction && (
                    <button
                        type="button"
                        onClick={onAction}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                    >
                        <Crown className="w-3.5 h-3.5" />
                        {actionLabel}
                    </button>
                )}
            </div>
            <button
                type="button"
                onClick={onClose}
                aria-label="Đóng thông báo"
                className={`p-0.5 rounded-md transition-colors cursor-pointer ${meta.closeClass}`}
            >
                <X className="w-4 h-4" />
            </button>
        </div>,
        document.body
    );
};
