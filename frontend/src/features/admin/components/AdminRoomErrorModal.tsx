import React, { useState } from "react";
import {
    X,
    AlertTriangle,
    Copy,
    Check,
    RefreshCw,
    Terminal,
    CheckCircle2,
    Users,
    Clock,
    FileText,
} from "lucide-react";
import type { AdminRecentRoomItem } from "../types";
import { adminApi } from "../adminApi";
import { getErrorMessage } from "../../../lib/apiClient";

interface AdminRoomErrorModalProps {
    room: AdminRecentRoomItem | null;
    isOpen: boolean;
    onClose: () => void;
    onRetrySuccess?: (roomId: string) => void;
}

export const AdminRoomErrorModal: React.FC<AdminRoomErrorModalProps> = ({
    room,
    isOpen,
    onClose,
    onRetrySuccess,
}) => {
    const [copied, setCopied] = useState(false);
    const [isRetrying, setIsRetrying] = useState(false);
    const [retryStatus, setRetryStatus] = useState<{
        success: boolean;
        message: string;
    } | null>(null);

    if (!isOpen || !room) return null;

    const errorContent =
        room.evaluation_error ||
        (room.status === "evaluating"
            ? "Phòng đang ở trạng thái 'evaluating' (Đang chấm AI). Nếu tiến trình chấm bị gián đoạn do khởi động lại server hoặc lỗi mạng, bạn có thể bấm 'Thử chấm điểm lại' bên dưới để giải phóng lock và tiến hành chấm điểm ngay."
            : "Không tìm thấy nội dung lỗi chi tiết.");

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(errorContent);
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        } catch {
            // Fallback for clipboard copy
            const textarea = document.createElement("textarea");
            textarea.value = errorContent;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand("copy");
            document.body.removeChild(textarea);
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        }
    };

    const handleRetry = async () => {
        setIsRetrying(true);
        setRetryStatus(null);
        try {
            const res = await adminApi.retrySingleRoomEvaluation(room.id);
            setRetryStatus({
                success: true,
                message: res.message || "Chấm bù thành công! Phòng đã chuyển sang trạng thái Hoàn thành.",
            });
            if (onRetrySuccess) {
                onRetrySuccess(room.id);
            }
        } catch (err) {
            setRetryStatus({
                success: false,
                message: getErrorMessage(err),
            });
        } finally {
            setIsRetrying(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
            onClick={isRetrying ? undefined : onClose}
        >
            <div
                className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden text-left my-6 max-h-[92vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-linear-to-r from-rose-50/80 via-white to-white shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200 shadow-2xs">
                            <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-base sm:text-lg font-bold text-gray-900">
                                    Chi Tiết Lỗi AI & Stack Trace
                                </h2>
                                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-700 border border-gray-200">
                                    #{room.room_code}
                                </span>
                            </div>
                            <p className="text-xs text-gray-500 truncate mt-0.5">
                                {room.name}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isRetrying}
                        className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                        title="Đóng modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
                    {/* Meta info pills */}
                    <div className="flex flex-wrap items-center gap-2 p-3 bg-gray-50 rounded-xl border border-gray-200/80 text-xs text-gray-600">
                        <div className="flex items-center gap-1 font-medium">
                            <FileText className="w-3.5 h-3.5 text-gray-400" />
                            <span>{room.sentence_count} câu hỏi</span>
                        </div>
                        <span className="text-gray-300">•</span>
                        <div className="flex items-center gap-1 font-medium">
                            <Users className="w-3.5 h-3.5 text-gray-400" />
                            <span>{room.participant_count} thí sinh</span>
                        </div>
                        <span className="text-gray-300">•</span>
                        <div className="flex items-center gap-1 font-medium">
                            <Clock className="w-3.5 h-3.5 text-gray-400" />
                            <span>
                                {room.created_at
                                    ? new Date(room.created_at).toLocaleString("vi-VN", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                        day: "2-digit",
                                        month: "2-digit",
                                        year: "numeric",
                                    })
                                    : "--"}
                            </span>
                        </div>
                        <span className="text-gray-300">•</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            Chờ chấm bù
                        </span>
                    </div>

                    {/* Retry Feedback Banner */}
                    {retryStatus && (
                        <div
                            className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs font-medium animate-fadeIn ${retryStatus.success
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : "bg-rose-50 border-rose-200 text-rose-800"
                                }`}
                        >
                            {retryStatus.success ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            )}
                            <div className="space-y-0.5 min-w-0">
                                <span className="font-bold block">
                                    {retryStatus.success ? "Chấm bù thành công" : "Thử lại thất bại"}
                                </span>
                                <span className="wrap-break-word block text-[11.5px] leading-relaxed">
                                    {retryStatus.message}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Error Log Container */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-gray-700">
                            <div className="flex items-center gap-1.5 text-slate-800 font-bold">
                                <Terminal className="w-4 h-4 text-slate-600" />
                                <span>Toàn văn Log Ngoại lệ & Stack Trace:</span>
                            </div>

                            <button
                                type="button"
                                onClick={handleCopy}
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${copied
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                                    : "bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-200"
                                    }`}
                            >
                                {copied ? (
                                    <>
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Đã sao chép</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy className="w-3.5 h-3.5 text-gray-500" />
                                        <span>Sao chép lỗi</span>
                                    </>
                                )}
                            </button>
                        </div>

                        <div className="relative rounded-xl border border-slate-800 bg-slate-950 overflow-hidden shadow-inner">
                            <pre className="p-4 font-mono text-[11.5px] text-rose-300 overflow-x-auto overflow-y-auto max-h-[46vh] leading-relaxed selection:bg-rose-900 selection:text-white whitespace-pre-wrap wrap-break-word">
                                <code>{errorContent}</code>
                            </pre>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-gray-100 bg-gray-50 flex items-center justify-between gap-3 shrink-0">
                    <span className="text-[11px] text-gray-400 hidden sm:inline">
                        Nhấn ESC hoặc nhấp bên ngoài để đóng
                    </span>

                    <div className="flex items-center gap-2 ml-auto">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isRetrying}
                            className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer disabled:opacity-50"
                        >
                            Đóng
                        </button>

                        <button
                            type="button"
                            onClick={handleRetry}
                            disabled={isRetrying}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-xs"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? "animate-spin text-white" : ""}`} />
                            <span>{isRetrying ? "Đang thử chấm bù..." : "Thử chấm lại ngay"}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

