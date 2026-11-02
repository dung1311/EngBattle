import React, { useEffect, useState } from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import {
    ADMIN_WRITING_ATTEMPT_STATUS_META,
    ADMIN_WRITING_MODE_LABELS,
    formatAdminWritingScore,
    getTaskTypeMeta,
} from "../writingConstants";
import type { AdminWritingAttemptDetail } from "../writingTypes";

interface WritingAttemptDetailModalProps {
    attemptId: string;
    onClose: () => void;
    onRegraded: () => void;
}

/**
 * Modal showing one learner attempt: learner, status, technical grading error, answers with scores and AI feedback,
 * with a regrade action for failed attempts.
 */
export const WritingAttemptDetailModal: React.FC<WritingAttemptDetailModalProps> = ({ attemptId, onClose, onRegraded }) => {
    const [detail, setDetail] = useState<AdminWritingAttemptDetail | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [activeOrder, setActiveOrder] = useState(1);
    const [isRegrading, setIsRegrading] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);

    // Load the attempt detail
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getAttempt(attemptId)
            .then((data) => {
                if (isCancelled) return;
                setDetail(data);
                setActiveOrder(data.answers[0]?.order_index ?? 1);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLoadError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [attemptId]);

    const handleRegrade = async () => {
        setIsRegrading(true);
        setActionError(null);
        try {
            setDetail(await writingAdminApi.regradeAttempt(attemptId));
            onRegraded();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsRegrading(false);
        }
    };

    const answer = detail?.answers.find((a) => a.order_index === activeOrder) ?? detail?.answers[0];
    const statusMeta = detail ? ADMIN_WRITING_ATTEMPT_STATUS_META[detail.status] : null;

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="px-5 py-4 border-b border-gray-200 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h3 className="text-sm font-bold text-gray-900 truncate">{detail?.title ?? "Bài làm"}</h3>
                        {detail && (
                            <p className="text-[11px] text-gray-500">
                                {detail.user.email} · {ADMIN_WRITING_MODE_LABELS[detail.mode]} · {detail.exam_type.toUpperCase()}
                                {detail.target_level && ` · mục tiêu ${detail.target_level}`} · bắt đầu{" "}
                                {new Date(detail.started_at).toLocaleString("vi-VN")}
                            </p>
                        )}
                    </div>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 cursor-pointer">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                    {loadError ? (
                        <p className="text-rose-600">Không tải được bài làm: {loadError}</p>
                    ) : !detail || !answer || !statusMeta ? (
                        <p className="inline-flex items-center gap-2 text-gray-400">
                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                            Đang tải...
                        </p>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center gap-3">
                                <span className={`px-2 py-0.5 rounded border font-semibold ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
                                {detail.overall_score !== null && (
                                    <span className="font-bold text-blue-700">
                                        {formatAdminWritingScore(detail.exam_type, detail.mode, detail.overall_score, detail.max_score)}
                                    </span>
                                )}
                                <span className="text-gray-500">Số lần chấm: {detail.evaluation_attempts}</span>
                                {detail.feedback_level && <span className="text-gray-500">Mức phản hồi: {detail.feedback_level}</span>}
                                {detail.status === "failed" && (
                                    <button
                                        type="button"
                                        onClick={() => void handleRegrade()}
                                        disabled={isRegrading}
                                        className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                                    >
                                        <RefreshCw className={`w-3.5 h-3.5 ${isRegrading ? "animate-spin" : ""}`} />
                                        Chấm lại
                                    </button>
                                )}
                            </div>

                            {detail.evaluation_error && (
                                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0" />
                                    <code className="whitespace-pre-wrap break-all">{detail.evaluation_error}</code>
                                </div>
                            )}
                            {actionError && <p className="text-rose-600">{actionError}</p>}

                            {detail.answers.length > 1 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {detail.answers.map((a) => (
                                        <button
                                            key={a.order_index}
                                            type="button"
                                            onClick={() => setActiveOrder(a.order_index)}
                                            className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${a.order_index === answer.order_index
                                                ? "bg-blue-600 border-blue-600 text-white"
                                                : "bg-white border-gray-200 text-gray-600 hover:border-blue-300"
                                                }`}
                                        >
                                            Câu {a.order_index}
                                            {a.score !== null && ` · ${a.score}`}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <div className="rounded-xl border border-gray-200 p-3 space-y-1">
                                <p className="font-bold text-gray-800">
                                    {getTaskTypeMeta(answer.task_type).label} · {answer.prompt.title}
                                </p>
                                <p className="whitespace-pre-wrap text-gray-600">{answer.prompt.prompt_text}</p>
                                {answer.prompt.required_words && (
                                    <p className="text-gray-500">Từ bắt buộc: {answer.prompt.required_words.join(", ")}</p>
                                )}
                            </div>

                            <div className="rounded-xl border border-gray-200 p-3 space-y-1">
                                <div className="flex items-center justify-between">
                                    <p className="font-bold text-gray-800">Bài làm · {answer.word_count} từ · {answer.hint_count} lần xin gợi ý</p>
                                    {answer.score !== null && (
                                        <span className="font-bold text-blue-700">
                                            {answer.score}/{answer.max_score}
                                        </span>
                                    )}
                                </div>
                                <p className="whitespace-pre-wrap text-gray-800 leading-relaxed">{answer.content || "(trống)"}</p>
                            </div>

                            {answer.result && (
                                <div className="rounded-xl border border-gray-200 p-3 space-y-2">
                                    <p className="font-bold text-gray-800">Nhận xét AI</p>
                                    <p className="text-gray-700">{answer.result.summary}</p>
                                    {answer.result.criteria.length > 0 && (
                                        <ul className="space-y-1">
                                            {answer.result.criteria.map((c) => (
                                                <li key={c.key} className="text-gray-700">
                                                    <b>{c.label}</b>
                                                    {c.score !== null && ` (${c.score})`}: {c.weaknesses}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <p className="text-gray-500">
                                        {answer.result.corrections.filter((c) => c.kind === "error").length} lỗi ·{" "}
                                        {answer.result.corrections.filter((c) => c.kind === "improvement").length} gợi ý cải thiện · bài viết lại: {answer.result.rewrite ? "có" : "không"} · bài mẫu:{" "}
                                        {answer.result.sample_answer ? "có" : "không"}
                                    </p>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};
