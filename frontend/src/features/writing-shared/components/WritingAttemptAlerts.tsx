import React from "react";
import { AlertCircle, CheckCircle2, RefreshCw } from "lucide-react";
import { formatTime } from "../writingSharedConstants";
import type { WritingRestoreOffer } from "../useWritingAnswerDrafts";
import type { WritingAttemptDetailBase } from "../writingSharedTypes";

interface WritingAttemptAlertsProps {
    attempt: WritingAttemptDetailBase;
    isBusy: boolean;
    onRegrade: () => void;
    actionError: string | null;
    notice: string | null;
    restoreOffers: WritingRestoreOffer[];
    onRestoreLocal: () => void;
    onKeepServer: () => void;
}

/**
 * Workspace alerts: failed grading with a regrade action, action error, success notice and the offer to restore
 * newer local drafts.
 */
export const WritingAttemptAlerts: React.FC<WritingAttemptAlertsProps> = ({
    attempt,
    isBusy,
    onRegrade,
    actionError,
    notice,
    restoreOffers,
    onRestoreLocal,
    onKeepServer,
}) => (
    <>
        {attempt.status === "failed" && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    {attempt.evaluation_error ?? "AI chưa chấm được bài này."}
                </span>
                <button
                    type="button"
                    onClick={onRegrade}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Chấm lại
                </button>
            </div>
        )}

        {actionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                {actionError}
            </div>
        )}
        {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {notice}
            </div>
        )}
        {restoreOffers.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex flex-wrap items-center justify-between gap-2">
                <span>
                    Thiết bị này có bản nháp mới hơn bản đã lưu trên tài khoản (lúc {formatTime(restoreOffers[0].draft.updatedAt)}).
                </span>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={onRestoreLocal}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                    >
                        Khôi phục bản trên máy
                    </button>
                    <button
                        type="button"
                        onClick={onKeepServer}
                        className="px-3 py-1.5 rounded-lg border border-amber-300 text-xs font-semibold cursor-pointer"
                    >
                        Giữ bản trên tài khoản
                    </button>
                </div>
            </div>
        )}
    </>
);
