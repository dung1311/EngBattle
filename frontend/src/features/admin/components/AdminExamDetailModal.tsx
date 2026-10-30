import React, { useCallback, useEffect, useRef, useState } from "react";
import { X, BookOpen, Lightbulb, Languages, Tag, Loader2, RefreshCw } from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminExamDetail } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { getDifficultyMeta } from "../../rooms/constants/difficulty";
import { getTopicDisplayName } from "../../rooms/constants/topics";
import { EXAM_SOURCE_LABELS } from "../examConstants";

interface AdminExamDetailModalProps {
    examId: string | null;
    onClose: () => void;
}

/**
 * Read-only modal showing an exam's context passage, sentences, hints, key vocabulary and reference translations.
 *
 * @param examId - Exam to display; the modal is hidden when null
 * @param onClose - Called when the modal is dismissed
 */
export const AdminExamDetailModal: React.FC<AdminExamDetailModalProps> = ({ examId, onClose }) => {
    const [exam, setExam] = useState<AdminExamDetail | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const latestRequestId = useRef(0);

    const fetchDetail = useCallback((id: string) => {
        const requestId = ++latestRequestId.current;
        adminApi
            .getExamDetail(id)
            .then((data) => {
                if (requestId !== latestRequestId.current) return;
                setExam(data);
                setError(null);
            })
            .catch((err) => {
                if (requestId !== latestRequestId.current) return;
                setExam(null);
                setError(getErrorMessage(err));
            })
            .finally(() => {
                if (requestId === latestRequestId.current) {
                    setIsLoading(false);
                }
            });
    }, []);

    // Fetch exam detail whenever a different exam is opened
    useEffect(() => {
        if (examId) {
            fetchDetail(examId);
        }
    }, [examId, fetchDetail]);

    if (!examId) return null;

    const handleClose = () => {
        setExam(null);
        setError(null);
        setIsLoading(true);
        onClose();
    };

    const handleRetry = () => {
        setIsLoading(true);
        setError(null);
        fetchDetail(examId);
    };

    const showContent = !isLoading && !error && exam !== null && exam.id === examId;

    return (
        <div
            className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            onClick={handleClose}
        >
            <div
                className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden text-left my-8 max-h-[92vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                        <h2 className="text-base font-bold text-gray-900 truncate">
                            {showContent ? exam.title : "Chi tiết đề thi"}
                        </h2>
                        {showContent && (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className={`px-2 py-0.5 rounded border font-semibold ${getDifficultyMeta(exam.difficulty).badgeClass}`}>
                                    {getDifficultyMeta(exam.difficulty).label}
                                </span>
                                <span className="px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-700">
                                    {getTopicDisplayName(exam.topic)}
                                </span>
                                <span className="px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-700">
                                    {exam.sentence_count} câu
                                </span>
                                <span className="px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-700">
                                    Nguồn: {EXAM_SOURCE_LABELS[exam.source]}
                                </span>
                                <span
                                    className={`px-2 py-0.5 rounded border font-semibold ${exam.is_published
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-amber-50 text-amber-700 border-amber-200"
                                        }`}
                                >
                                    {exam.is_published ? "Đã publish" : "Bản nháp"}
                                </span>
                                <span className="px-2 py-0.5 rounded border border-gray-200 bg-gray-50 text-gray-700">
                                    Đã dùng trong {exam.room_count} phòng
                                </span>
                            </div>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="text-gray-400 hover:text-gray-600 p-2 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 overflow-y-auto flex-1 space-y-5">
                    {isLoading && (
                        <div className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            <span>Đang tải chi tiết đề thi...</span>
                        </div>
                    )}

                    {!isLoading && error && (
                        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center justify-between gap-3">
                            <span>Không tải được chi tiết đề thi: {error}</span>
                            <button
                                type="button"
                                onClick={handleRetry}
                                className="inline-flex items-center gap-1 font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer shrink-0"
                            >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Thử lại</span>
                            </button>
                        </div>
                    )}

                    {showContent && (
                        <>
                            {/* Context passage */}
                            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2">
                                    <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Bài văn ngữ cảnh tiếng Việt:</span>
                                </div>
                                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                                    {exam.context_text}
                                </p>
                            </div>

                            {/* Sentences */}
                            <div className="space-y-3">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                    Danh sách {exam.sentences.length} câu dịch
                                </h4>
                                {exam.sentences.map((sent) => (
                                    <div
                                        key={sent.id}
                                        className="p-4 rounded-xl border border-gray-200 bg-white space-y-2.5"
                                    >
                                        <div className="flex items-start gap-2">
                                            <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                                {sent.order_index}
                                            </span>
                                            <span className="text-sm font-semibold text-gray-900 leading-snug">
                                                {sent.content_vi}
                                            </span>
                                        </div>

                                        {sent.hint && (
                                            <div className="flex items-start gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                                <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                                <span>{sent.hint}</span>
                                            </div>
                                        )}

                                        {sent.key_vocabulary && sent.key_vocabulary.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-[11px] text-gray-400 font-medium flex items-center gap-1">
                                                    <Tag className="w-3 h-3" /> Từ khóa:
                                                </span>
                                                {sent.key_vocabulary.map((vocab, vIdx) => (
                                                    <span
                                                        key={vIdx}
                                                        className="px-2 py-0.5 rounded text-[11px] bg-indigo-50 text-indigo-700 font-mono border border-indigo-200"
                                                    >
                                                        {vocab}
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        <div className="pt-1 border-t border-gray-100 text-xs space-y-1">
                                            <div className="font-semibold text-gray-700 flex items-center gap-1">
                                                <Languages className="w-3.5 h-3.5 text-blue-600" />
                                                <span>Bản dịch mẫu:</span>
                                            </div>
                                            <ul className="list-disc list-inside space-y-0.5 pl-1 text-gray-700 italic">
                                                {sent.reference_translations.map((ref, rIdx) => (
                                                    <li key={rIdx}>{ref}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};
