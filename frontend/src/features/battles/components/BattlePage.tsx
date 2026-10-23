import React, { useState, useEffect, useRef, useCallback } from "react";
import {
    Sparkles,
    Send,
    ArrowRight,
    CheckCircle2,
    Users,
    Info,
    LogOut,
    AlertTriangle,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { RoomDetail } from "../../rooms/types";
import type {
    BattleExam,
    BattleProgress,
    SubmitSentencePayload,
    BattleResult,
} from "../types";
import { battleApi } from "../api/battleApi";
import { DEFAULT_AVATARS } from "../../../constants/avatars";
import { getErrorMessage } from "../../../lib/apiClient";

interface BattlePageProps {
    room: RoomDetail;
    currentUser: User;
    onLeaveBattle: (message?: string) => void;
    onBattleFinished?: (result: BattleResult) => void;
}

export const BattlePage: React.FC<BattlePageProps> = ({
    room,
    currentUser,
    onLeaveBattle,
    onBattleFinished,
}) => {
    // Exam Data
    const [exam, setExam] = useState<BattleExam | null>(null);
    const [isLoadingExam, setIsLoadingExam] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    // Current sentence translation state
    const [currentIndex, setCurrentIndex] = useState<number>(0);
    const [currentTranslation, setCurrentTranslation] = useState<string>("");
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [submittedSentences, setSubmittedSentences] = useState<Record<number, string>>({});

    // Timing state
    const [timeRemaining, setTimeRemaining] = useState<number>(120);
    const sentenceStartTimeRef = useRef<number>(Date.now());
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    // Opponent progress polling
    const [progress, setProgress] = useState<BattleProgress | null>(null);
    const [isWaitingForResults, setIsWaitingForResults] = useState<boolean>(false);

    // Exit confirmation modal
    const [isLeaveModalOpen, setIsLeaveModalOpen] = useState<boolean>(false);

    // Fetch initial exam data
    useEffect(() => {
        let isMounted = true;
        setIsLoadingExam(true);
        setError(null);

        battleApi
            .getBattleExam(room.room_code)
            .then((data) => {
                if (isMounted) {
                    setExam(data);
                    setTimeRemaining(data.time_per_sentence_sec || 120);
                    sentenceStartTimeRef.current = Date.now();
                }
            })
            .catch((err) => {
                if (isMounted) {
                    setError(getErrorMessage(err));
                }
            })
            .finally(() => {
                if (isMounted) {
                    setIsLoadingExam(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, [room.room_code]);

    // Focus textarea on sentence change
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.focus();
        }
    }, [currentIndex]);

    // Timer countdown per sentence
    useEffect(() => {
        if (isWaitingForResults || isLoadingExam) return;

        const interval = setInterval(() => {
            setTimeRemaining((prev) => {
                if (prev <= 1) {
                    // Time up: Auto-submit current sentence
                    handleAutoSubmitTimeout();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(interval);
    }, [currentIndex, isWaitingForResults, isLoadingExam]);

    // Poll battle progress and check for result
    const pollProgress = useCallback(async () => {
        try {
            const data = await battleApi.getBattleProgress(room.room_code);
            setProgress(data);

            if (data.status === "finished" && onBattleFinished) {
                const res = await battleApi.getBattleResult(room.room_code);
                onBattleFinished(res);
            }
        } catch {
            // Background polling error ignored
        }
    }, [room.room_code, onBattleFinished]);

    useEffect(() => {
        const interval = setInterval(pollProgress, 3000);
        return () => clearInterval(interval);
    }, [pollProgress]);

    // Handle sentence submission
    const submitCurrentSentence = useCallback(
        async (textToSubmit: string) => {
            if (!exam || isSubmitting) return;

            const currentSentence = exam.sentences[currentIndex];
            if (!currentSentence) return;

            const timeSpent = Math.max(
                1,
                Math.round((Date.now() - sentenceStartTimeRef.current) / 1000)
            );

            const payload: SubmitSentencePayload = {
                sentence_index: currentIndex + 1,
                sentence_id: currentSentence.id,
                translated_text: textToSubmit.trim() || "(Không có bản dịch)",
                time_spent_seconds: timeSpent,
            };

            setIsSubmitting(true);
            setError(null);

            try {
                const result = await battleApi.submitSentence(room.room_code, payload);
                setSubmittedSentences((prev) => ({
                    ...prev,
                    [currentIndex]: payload.translated_text,
                }));

                if (currentIndex + 1 < exam.sentences.length) {
                    // Move to next sentence
                    setCurrentIndex((prev) => prev + 1);
                    setCurrentTranslation("");
                    setTimeRemaining(exam.time_per_sentence_sec || 120);
                    sentenceStartTimeRef.current = Date.now();
                } else {
                    // Completed all sentences: wait for AI evaluation
                    setIsWaitingForResults(true);
                    if (result.all_completed && onBattleFinished) {
                        try {
                            const battleResult = await battleApi.getBattleResult(room.room_code);
                            onBattleFinished(battleResult);
                        } catch {
                            // Result may take a moment to evaluate
                        }
                    }
                }
            } catch (err) {
                setError(getErrorMessage(err));
            } finally {
                setIsSubmitting(false);
            }
        },
        [exam, isSubmitting, currentIndex, room.room_code, onBattleFinished]
    );

    const handleSubmitClick = () => {
        if (!currentTranslation.trim()) {
            setError("Vui lòng nhập bản dịch trước khi gửi.");
            return;
        }
        submitCurrentSentence(currentTranslation);
    };

    const handleAutoSubmitTimeout = () => {
        submitCurrentSentence(currentTranslation);
    };

    // Keyboard shortcut: Ctrl + Enter or Cmd + Enter to submit
    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            handleSubmitClick();
        }
    };

    // Format seconds into MM:SS
    const formatTime = (seconds: number): string => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    };


    // Total sentence count
    const totalSentences = exam?.sentences?.length || 0;
    const submittedCount = Object.keys(submittedSentences).length;

    // Configured sentence duration display
    const sentenceDurationSec = exam?.time_per_sentence_sec || room.time_per_sentence_sec || 120;
    const sentenceDurationDisplay =
        sentenceDurationSec >= 60
            ? `${Math.floor(sentenceDurationSec / 60)} phút${sentenceDurationSec % 60 ? ` ${sentenceDurationSec % 60}s` : ""}`
            : `${sentenceDurationSec} giây`;

    // Loading screen while fetching initial exam
    if (isLoadingExam) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center p-8 min-h-[60vh] bg-brand-canvas animate-fadeIn">
                <div className="w-12 h-12 rounded-full border-3 border-brand-blue border-t-transparent animate-spin mb-4" />
                <h2 className="text-xl font-bold text-gray-900 mb-1">Đang tải đề thi đấu...</h2>
                <p className="text-sm text-gray-500">Chuẩn bị bài văn ngữ cảnh và các câu dịch</p>
            </div>
        );
    }

    return (
        <div className="flex-1 w-full flex flex-col bg-brand-canvas animate-fadeIn">
            {/* Main Battle Container */}
            <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8 space-y-6">
                {/* Error Banner */}
                {error && (
                    <div
                        role="alert"
                        className="p-4 bg-red-50 border border-red-200 text-red-600 text-[13.5px] rounded-2xl flex items-center justify-between shadow-2xs animate-fadeIn"
                    >
                        <span>{error}</span>
                        <button
                            type="button"
                            onClick={() => setError(null)}
                            className="text-red-500 hover:text-red-700 font-bold ml-3 cursor-pointer"
                        >
                            ×
                        </button>
                    </div>
                )}



                {/* 2-Column Battle Layout */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 lg:gap-6 items-start">
                    {/* Left Column: Context Paragraph & Translation Editor */}
                    <div className="sm:col-span-7 lg:col-span-8 space-y-6">
                        {/* Full Context Vietnamese Paragraph with Integrated Progress */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
                            {/* Card Header: Title & Sentence Indicator */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                                <span className="text-[12px] font-bold text-gray-500 uppercase tracking-wider">
                                    ĐỌC TOÀN BÀI ĐỂ HIỂU NGỮ CẢNH
                                </span>

                                <div className="flex items-center gap-2.5">
                                    <div className="font-bold text-gray-900 text-[13px] flex items-center gap-1.5">
                                        <span>Câu {currentIndex + 1}</span>
                                        <span className="text-gray-400 font-normal">/ {totalSentences}</span>
                                    </div>
                                    <div className="flex items-center gap-1 text-emerald-700 font-medium text-[11.5px] bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/80">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Đã gửi {submittedCount} câu</span>
                                    </div>
                                </div>
                            </div>

                            {/* Entire Continuous Story with Active Sentence Highlighted */}
                            <p className="text-[15.5px] sm:text-[16.5px] leading-[1.85] text-gray-800 text-justify">
                                {exam?.sentences?.map((sentence, sIdx) => {
                                    const isCurrent = sIdx === currentIndex;
                                    const isCompleted = sIdx < currentIndex;

                                    return (
                                        <span
                                            key={sentence.id}
                                            className={`transition-all duration-200 inline ${isCurrent
                                                ? "bg-blue-100 text-brand-blue font-bold px-1.5 py-0.5 rounded-md ring-1 ring-blue-300 shadow-2xs"
                                                : isCompleted
                                                    ? "text-gray-400"
                                                    : "text-gray-800"
                                                }`}
                                        >
                                            {sentence.content_vi}{" "}
                                        </span>
                                    );
                                })}
                            </p>
                        </div>

                        {/* Translation Editor Area */}
                        {!isWaitingForResults ? (
                            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-3">
                                {/* Textarea Input */}
                                <div className="relative">
                                    <textarea
                                        ref={textareaRef}
                                        value={currentTranslation}
                                        onChange={(e) => setCurrentTranslation(e.target.value)}
                                        onKeyDown={handleKeyDown}
                                        disabled={isSubmitting}
                                        placeholder="Nhập bản dịch tiếng Anh của bạn tại đây..."
                                        rows={3}
                                        className="w-full p-4 rounded-xl border border-brand-blue focus:ring-2 focus:ring-blue-100 outline-none text-[16px] text-gray-900 placeholder:text-gray-400 transition-all resize-none shadow-2xs"
                                    />
                                    <span className="absolute bottom-3 right-3 text-[11px] font-semibold text-gray-400 bg-white/80 px-1.5 py-0.5 rounded">
                                        English
                                    </span>
                                </div>

                                {/* Editor Action & Keyboard Hint */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex items-center gap-2 text-[12px] text-gray-500">
                                        <Info className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                        <span>
                                            <kbd className="px-1.5 py-0.5 bg-gray-100 border border-gray-300 rounded font-mono text-[11px] text-gray-700">
                                                Ctrl + Enter
                                            </kbd>{" "}
                                            để gửi nhanh.
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={isSubmitting || !currentTranslation.trim()}
                                        onClick={handleSubmitClick}
                                        className="inline-flex items-center justify-center gap-2 px-6 h-11 rounded-xl bg-brand-blue hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed text-white font-bold text-[13.5px] transition-all cursor-pointer shadow-sm shrink-0"
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                                <span>Đang gửi...</span>
                                            </>
                                        ) : currentIndex + 1 < totalSentences ? (
                                            <>
                                                <span>Gửi & sang câu tiếp theo</span>
                                                <ArrowRight className="w-4 h-4" />
                                            </>
                                        ) : (
                                            <>
                                                <Send className="w-4 h-4" />
                                                <span>Nộp bài & Hoàn thành</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* Waiting for AI evaluation banner */
                            <div className="bg-white p-8 rounded-2xl border border-gray-200 shadow-2xs text-center space-y-4 animate-fadeIn">
                                <div className="w-14 h-14 rounded-full bg-blue-50 text-brand-blue flex items-center justify-center mx-auto">
                                    <Sparkles className="w-7 h-7 animate-pulse text-brand-blue" />
                                </div>
                                <h3 className="text-xl font-extrabold text-gray-900">
                                    Bạn đã hoàn thành bài thi!
                                </h3>
                                <p className="text-[13.5px] text-gray-500 max-w-md mx-auto">
                                    Đang chờ đối thủ hoàn thành các câu còn lại. Hệ thống AI đang bắt đầu
                                    chấm điểm 4 tiêu chí và đưa ra nhận xét chi tiết...
                                </p>
                                <div className="inline-flex items-center gap-2 text-[13px] text-brand-blue font-semibold bg-blue-50 px-4 py-2 rounded-xl">
                                    <span className="w-3.5 h-3.5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
                                    <span>Đang đồng bộ kết quả thi đấu...</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right Column: Timer, Opponents Progress & AI Evaluation Info */}
                    <div className="sm:col-span-5 lg:col-span-4 space-y-5">
                        {/* Countdown Timer Widget */}
                        <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
                            <div className="flex items-center justify-between gap-3">
                                <span
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-mono font-bold border transition-colors ${timeRemaining <= 30
                                        ? "bg-red-50 text-red-600 border-red-300 animate-pulse"
                                        : "bg-amber-50 text-amber-800 border-amber-200"
                                        }`}
                                >
                                    <span
                                        className={`w-2 h-2 rounded-full ${timeRemaining <= 30 ? "bg-red-500" : "bg-amber-500"
                                            } animate-pulse`}
                                    />
                                    <span>Còn {formatTime(timeRemaining)}</span>
                                </span>

                                <button
                                    type="button"
                                    onClick={() => setIsLeaveModalOpen(true)}
                                    className="inline-flex items-center justify-center gap-1.5 px-3 h-8.5 rounded-xl border border-gray-200 hover:border-red-200 bg-white hover:bg-red-50/60 text-gray-600 hover:text-red-600 font-semibold text-[12px] transition-all cursor-pointer shadow-2xs shrink-0"
                                >
                                    <LogOut className="w-3.5 h-3.5" />
                                    <span>Rời trận</span>
                                </button>
                            </div>

                            {/* Timer Progress Bar */}
                            <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                                <div
                                    className={`h-full transition-all duration-1000 ${timeRemaining <= 30 ? "bg-red-500" : "bg-amber-500"
                                        }`}
                                    style={{
                                        width: `${Math.min(
                                            100,
                                            (timeRemaining / (exam?.time_per_sentence_sec || 120)) * 100
                                        )}%`,
                                    }}
                                />
                            </div>

                            <p className="text-[12.5px] text-gray-500 leading-relaxed">
                                Mỗi câu có {sentenceDurationDisplay} để dịch. Hết giờ hệ thống sẽ tự động ghi nhận bản dịch
                                và chuyển sang câu kế tiếp.
                            </p>
                        </div>

                        {/* Live Opponents / Participants Progress */}
                        <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
                            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                                <h3 className="text-[15px] font-bold text-gray-900 flex items-center gap-2">
                                    <Users className="w-4 h-4 text-brand-blue" />
                                    <span>Tiến độ người chơi</span>
                                </h3>
                                <span className="text-[12px] font-medium text-gray-400">
                                    {progress?.participants?.length || 1} người
                                </span>
                            </div>

                            <div className="space-y-3">
                                {progress?.participants?.map((p) => {
                                    const isMe = p.user_id === currentUser.id;
                                    return (
                                        <div
                                            key={p.user_id}
                                            className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/70 border border-gray-200"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div className="w-8 h-8 rounded-lg bg-blue-100 overflow-hidden shrink-0 border border-gray-200 flex items-center justify-center">
                                                    <img
                                                        src={p.avatar_url || DEFAULT_AVATARS[0].url}
                                                        alt={p.display_name}
                                                        className="w-full h-full object-cover"
                                                        referrerPolicy="no-referrer"
                                                        onError={(e) => {
                                                            (e.target as HTMLImageElement).src =
                                                                DEFAULT_AVATARS[0].url;
                                                        }}
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-[13px] font-bold text-gray-800 truncate">
                                                        {p.display_name} {isMe ? "(Bạn)" : ""}
                                                    </div>
                                                    <div className="text-[11px] text-gray-400">
                                                        {p.is_completed
                                                            ? "Đã nộp toàn bộ"
                                                            : `Đang ở câu ${p.current_sentence_index}/${p.total_sentences}`}
                                                    </div>
                                                </div>
                                            </div>

                                            {p.is_completed ? (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-md">
                                                    <CheckCircle2 className="w-3 h-3" />
                                                    <span>Xong</span>
                                                </span>
                                            ) : (
                                                <span className="font-mono text-[12px] font-bold text-brand-blue bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                                                    {p.current_sentence_index}/{p.total_sentences}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            {/* Confirm Leave Match Modal */}
            {isLeaveModalOpen && (
                <div
                    className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => setIsLeaveModalOpen(false)}
                >
                    <div
                        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                            <AlertTriangle className="w-6 h-6 stroke-[2.2]" />
                        </div>

                        <div className="text-center space-y-2">
                            <h3 className="text-[18px] font-bold text-gray-900">
                                Bạn muốn rời trận đấu?
                            </h3>
                            <p className="text-[13.5px] text-gray-500 leading-relaxed">
                                Trận so tài đang diễn ra. Nếu rời đi bây giờ, bạn sẽ bị xử thua và không
                                thể nhận điểm số từ lượt thi đấu này.
                            </p>
                        </div>

                        <div className="pt-2 flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setIsLeaveModalOpen(false)}
                                className="flex-1 h-10.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-[13px] hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                Tiếp tục thi đấu
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setIsLeaveModalOpen(false);
                                    onLeaveBattle("Bạn đã rời khỏi trận đấu.");
                                }}
                                className="flex-1 h-10.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-[13px] transition-colors cursor-pointer shadow-sm"
                            >
                                Xác nhận rời trận
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
