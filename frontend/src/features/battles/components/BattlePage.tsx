import React, { useState, useEffect, useRef, useCallback } from "react";
import {
    Sparkles,
    Send,
    ArrowRight,
    ArrowLeft,
    CheckCircle2,
    Users,
    Info,
    AlertTriangle,
    Clock,
    Save,
    ChevronDown,
    Swords,
    Flag,
    Trophy,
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
import { getSafeAvatarUrl } from "../../../constants/avatars";
import { getErrorMessage } from "../../../lib/apiClient";
import { BattleResultComparisonView } from "./BattleResultComparisonView";

const PROGRESS_POLL_INTERVAL_MS = 3000;
const COUNTDOWN_INTERVAL_MS = 1000;
const URGENT_TIME_SECONDS = 60;
const WARNING_TIME_SECONDS = 180;
const DEFAULT_MATCH_DURATION_MINUTES = 15;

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

    // Sentence translations state: map sentence index (0-based) to text
    const [currentIndex, setCurrentIndex] = useState<number>(0);
    const [translations, setTranslations] = useState<Record<number, string>>({});
    const [submittedSentences, setSubmittedSentences] = useState<Record<number, string>>({});
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
    const [isQuestionsCollapsed, setIsQuestionsCollapsed] = useState<boolean>(false);
    const [isProgressCollapsed, setIsProgressCollapsed] = useState<boolean>(false);

    // Timing state: whole-match timer
    const totalMatchMinutes = exam?.match_duration_minutes || room.match_duration_minutes || DEFAULT_MATCH_DURATION_MINUTES;
    const totalMatchSeconds = totalMatchMinutes * 60;
    const [timeRemaining, setTimeRemaining] = useState<number>(totalMatchSeconds);

    const sentenceStartTimeRef = useRef<number>(0);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const targetEndTimeRef = useRef<number>(0);
    const handleMatchTimeoutRef = useRef<() => void>(() => { });
    const hasTimedOutRef = useRef<boolean>(false);

    // Opponent progress polling
    const [progress, setProgress] = useState<BattleProgress | null>(null);
    const [isWaitingForResults, setIsWaitingForResults] = useState<boolean>(() => {
        const myP = room.participants?.find((p) => p.user_id === currentUser.id);
        return Boolean(
            myP?.status === "submitted" ||
            room.status === "evaluating" ||
            room.status === "finished" ||
            (myP?.current_sentence_index != null && room.sentence_count != null && myP.current_sentence_index >= room.sentence_count)
        );
    });
    const [isPendingEvaluation, setIsPendingEvaluation] = useState<boolean>(room.status === "pending_evaluation");
    const [battleResult, setBattleResult] = useState<BattleResult | null>(null);
    const [viewMode, setViewMode] = useState<"exam" | "result">("exam");

    // Modals
    const [isLeaveModalOpen, setIsLeaveModalOpen] = useState<boolean>(false);
    const [isFinishModalOpen, setIsFinishModalOpen] = useState<boolean>(false);

    // Fetch initial exam data
    useEffect(() => {
        let isMounted = true;

        battleApi
            .getBattleExam(room.room_code)
            .then((data) => {
                if (isMounted) {
                    setExam(data);

                    if (data.user_submissions) {
                        setTranslations((prev) => {
                            const merged: Record<number, string> = { ...data.user_submissions };
                            for (const [k, v] of Object.entries(prev)) {
                                if (v && v.trim()) {
                                    merged[Number(k)] = v;
                                }
                            }
                            return merged;
                        });
                        setSubmittedSentences((prev) => ({ ...data.user_submissions, ...prev }));
                    }

                    if (data.is_submitted || room.status === "evaluating" || room.status === "finished") {
                        setIsWaitingForResults(true);
                    } else if (data.user_submissions && data.sentences) {
                        const answeredIndices = new Set(Object.keys(data.user_submissions).map(Number));
                        const firstUnanswered = data.sentences.findIndex((_, idx) => !answeredIndices.has(idx));
                        if (firstUnanswered !== -1) {
                            setCurrentIndex(firstUnanswered);
                        }
                    }

                    if (room.status === "finished") {
                        battleApi
                            .getBattleResult(room.room_code)
                            .then((res) => {
                                if (isMounted && res && res.status === "finished") {
                                    hasTimedOutRef.current = true;
                                    setBattleResult(res);
                                    setViewMode("result");
                                    setIsWaitingForResults(false);
                                    if (onBattleFinished) {
                                        onBattleFinished(res);
                                    }
                                }
                            })
                            .catch(() => {});
                    }

                    // Compute initial remaining seconds (synced with server)
                    let remaining = totalMatchSeconds;
                    if (data.remaining_seconds != null) {
                        remaining = data.remaining_seconds;
                    } else if (data.started_at) {
                        const elapsed = Math.floor(
                            (Date.now() - new Date(data.started_at).getTime()) / 1000
                        );
                        remaining = Math.max(0, (data.match_duration_minutes * 60) - elapsed);
                    }
                    setTimeRemaining(remaining);
                    targetEndTimeRef.current = Date.now() + remaining * 1000;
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
    }, [room.room_code, totalMatchSeconds, room.status, onBattleFinished]);

    // Focus textarea on sentence change
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.focus();
        }
    }, [currentIndex]);

    // Synchronize countdown based on absolute timestamp (immune to background throttling)
    const updateCountdown = useCallback(() => {
        if (isLoadingExam || viewMode === "result" || battleResult || hasTimedOutRef.current) return;
        const diffMs = targetEndTimeRef.current - Date.now();
        const remaining = Math.max(0, Math.ceil(diffMs / 1000));
        setTimeRemaining(remaining);
        if (remaining <= 0) {
            hasTimedOutRef.current = true;
            if (!isWaitingForResults) {
                handleMatchTimeoutRef.current();
            }
        }
    }, [isLoadingExam, viewMode, battleResult, isWaitingForResults]);

    // Timer countdown interval for the entire match
    useEffect(() => {
        if (isLoadingExam || viewMode === "result" || battleResult || isPendingEvaluation) return;

        updateCountdown();
        const interval = setInterval(updateCountdown, COUNTDOWN_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [isLoadingExam, viewMode, battleResult, isPendingEvaluation, updateCountdown]);

    // Poll battle progress and check for result
    const pollProgress = useCallback(async () => {
        if (viewMode === "result" || battleResult || isPendingEvaluation) return;
        try {
            const data = await battleApi.getBattleProgress(room.room_code);
            setProgress(data);

            const myProgress = data.participants?.find((p) => p.user_id === currentUser.id);
            if (myProgress && (myProgress.is_completed || myProgress.status === "submitted" || data.status === "evaluating")) {
                setIsWaitingForResults(true);
            }

            if (data.status === "pending_evaluation") {
                setIsPendingEvaluation(true);
                setIsWaitingForResults(false);
                return;
            }

            // Re-sync local target end time with server remaining_seconds if discrepancy > 2s
            if (data.remaining_seconds != null) {
                const currentRemaining = Math.max(0, Math.ceil((targetEndTimeRef.current - Date.now()) / 1000));
                if (Math.abs(currentRemaining - data.remaining_seconds) > 2) {
                    targetEndTimeRef.current = Date.now() + data.remaining_seconds * 1000;
                    setTimeRemaining(data.remaining_seconds);
                }
            }

            if (data.status === "finished" || data.status === "evaluating") {
                try {
                    const res = await battleApi.getBattleResult(room.room_code);
                    if (res && res.status === "finished") {
                        hasTimedOutRef.current = true;
                        setBattleResult(res);
                        setViewMode("result");
                        setIsWaitingForResults(false);
                        if (onBattleFinished) {
                            onBattleFinished(res);
                        }
                    }
                } catch {
                    try {
                        const updatedProgress = await battleApi.getBattleProgress(room.room_code);
                        if (updatedProgress.status === "pending_evaluation") {
                            setIsPendingEvaluation(true);
                            setIsWaitingForResults(false);
                        }
                    } catch {
                        // ignore
                    }
                }
            }
        } catch {
            // Background polling error ignored
        }
    }, [room.room_code, onBattleFinished, viewMode, battleResult, isPendingEvaluation, currentUser.id]);

    useEffect(() => {
        if (viewMode === "result" || battleResult || isPendingEvaluation) return;
        pollProgress();
        const interval = setInterval(pollProgress, PROGRESS_POLL_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [pollProgress, viewMode, battleResult, isPendingEvaluation]);

    // Handle tab visibility and focus change to immediately resync clock
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                updateCountdown();
                pollProgress();
            }
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("focus", handleVisibilityChange);
        return () => {
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            window.removeEventListener("focus", handleVisibilityChange);
        };
    }, [updateCountdown, pollProgress]);

    // Save sentence translation to server
    const submitSentenceDraft = useCallback(
        async (targetIndex: number, textToSubmit: string, isFinal: boolean = false) => {
            if (!exam || viewMode === "result" || battleResult) return;
            const targetSentence = exam.sentences[targetIndex];
            if (!targetSentence) return;

            const timeSpent = Math.max(
                1,
                Math.round((Date.now() - sentenceStartTimeRef.current) / 1000)
            );

            const payload: SubmitSentencePayload = {
                sentence_index: targetIndex + 1,
                sentence_id: targetSentence.id,
                translated_text: textToSubmit.trim(),
                time_spent_seconds: timeSpent,
                is_completed: isFinal,
            };

            try {
                const result = await battleApi.submitSentence(room.room_code, payload);
                if (textToSubmit.trim()) {
                    setSubmittedSentences((prev) => ({
                        ...prev,
                        [targetIndex]: textToSubmit.trim(),
                    }));
                }

                if (isFinal || result.is_all_completed) {
                    setIsWaitingForResults(true);
                    try {
                        const res = await battleApi.getBattleResult(room.room_code);
                        if (res && res.status === "finished") {
                            hasTimedOutRef.current = true;
                            setBattleResult(res);
                            setViewMode("result");
                            setIsWaitingForResults(false);
                            if (onBattleFinished) {
                                onBattleFinished(res);
                            }
                        }
                    } catch {
                        try {
                            const prog = await battleApi.getBattleProgress(room.room_code);
                            if (prog.status === "pending_evaluation") {
                                setIsPendingEvaluation(true);
                                setIsWaitingForResults(false);
                            }
                        } catch {
                            // AI evaluation ongoing on backend
                        }
                    }
                }
            } catch (err) {
                // If match already transitioned to result/evaluating, ignore harmless race condition errors
                if (!hasTimedOutRef.current && !battleResult) {
                    setError(getErrorMessage(err));
                }
            }
        },
        [exam, room.room_code, onBattleFinished, viewMode, battleResult]
    );

    // Timeout when whole match ends
    const handleMatchTimeout = useCallback(async () => {
        if (!exam || isWaitingForResults || viewMode === "result" || battleResult || isPendingEvaluation) return;
        hasTimedOutRef.current = true;
        setIsWaitingForResults(true);
        try {
            const currentText = translations[currentIndex] || "";
            await submitSentenceDraft(currentIndex, currentText, true);
        } catch {
            // Server timeout handling takes over
        }
    }, [exam, isWaitingForResults, viewMode, battleResult, isPendingEvaluation, translations, currentIndex, submitSentenceDraft]);

    useEffect(() => {
        handleMatchTimeoutRef.current = handleMatchTimeout;
    }, [handleMatchTimeout]);

    // Auto-scroll passage to keep active sentence visible within the ~5-sentence scrollable view
    useEffect(() => {
        const sentenceEl = document.getElementById(`passage-sentence-${currentIndex}`);
        if (sentenceEl) {
            sentenceEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }, [currentIndex]);

    // Navigate to a specific question (auto-save current draft if edited)
    const handleSelectQuestion = useCallback((targetIdx: number) => {
        if (targetIdx === currentIndex || !exam) return;

        const currentText = translations[currentIndex] || "";
        if (currentText.trim() && currentText.trim() !== submittedSentences[currentIndex]) {
            submitSentenceDraft(currentIndex, currentText, false);
        }

        setCurrentIndex(targetIdx);
        sentenceStartTimeRef.current = Date.now();
    }, [currentIndex, exam, translations, submittedSentences, submitSentenceDraft]);

    // Move to next question
    const handleNextSentence = useCallback(() => {
        if (!exam) return;
        const currentText = translations[currentIndex] || "";
        submitSentenceDraft(currentIndex, currentText, false);

        if (currentIndex + 1 < exam.sentences.length) {
            setCurrentIndex((prev) => prev + 1);
            sentenceStartTimeRef.current = Date.now();
        }
    }, [currentIndex, exam, translations, submitSentenceDraft]);

    // Move to previous question
    const handlePrevSentence = useCallback(() => {
        if (currentIndex <= 0 || !exam) return;
        const currentText = translations[currentIndex] || "";
        if (currentText.trim() && currentText.trim() !== submittedSentences[currentIndex]) {
            submitSentenceDraft(currentIndex, currentText, false);
        }

        setCurrentIndex((prev) => prev - 1);
        sentenceStartTimeRef.current = Date.now();
    }, [currentIndex, exam, translations, submittedSentences, submitSentenceDraft]);

    // Save draft for current question explicitly
    const handleSaveCurrentDraft = async () => {
        if (!exam) return;
        const currentText = translations[currentIndex] || "";
        setIsSavingDraft(true);
        await submitSentenceDraft(currentIndex, currentText, false);
        setIsSavingDraft(false);
    };

    // User confirms early final submission
    const handleConfirmFinalSubmit = async () => {
        if (!exam || isSubmitting) return;
        setIsSubmitting(true);
        setIsFinishModalOpen(false);
        setError(null);

        try {
            const currentText = translations[currentIndex] || "";
            await submitSentenceDraft(currentIndex, currentText, true);
            setIsWaitingForResults(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsSubmitting(false);
        }
    };

    // Keyboard shortcut: Ctrl + Enter or Cmd + Enter to save & go next
    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            if (currentIndex + 1 < (exam?.sentences?.length || 0)) {
                handleNextSentence();
            } else {
                setIsFinishModalOpen(true);
            }
        }
    };

    // Format seconds into MM:SS
    const formatTime = (seconds: number): string => {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    };

    // Total sentence counts and stats
    const totalSentences = exam?.sentences?.length || 0;
    const answeredCount = Object.keys(translations).filter(
        (k) => Boolean(translations[Number(k)]?.trim())
    ).length;
    const currentTranslation = translations[currentIndex] || "";

    // Timer calculation percentage
    const timerProgressPercent = Math.max(
        0,
        Math.min(100, (timeRemaining / totalMatchSeconds) * 100)
    );
    const isUrgentTime = timeRemaining <= URGENT_TIME_SECONDS;

    // Check whether all participants have finished submission or evaluation is ongoing
    const isAllSubmitted = Boolean(
        progress?.status === "evaluating" ||
        room.status === "evaluating" ||
        (progress?.participants &&
            progress.participants.length > 0 &&
            progress.participants.every((p) => p.is_completed || p.status === "submitted")) ||
        (room.participants &&
            room.participants.length > 0 &&
            room.participants.every(
                (p) =>
                    p.status === "submitted" ||
                    (p.current_sentence_index != null && room.sentence_count != null && p.current_sentence_index >= room.sentence_count)
            ))
    );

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

    // If battle result is available and view mode is result, render full-page comparison view
    if (battleResult && viewMode === "result") {
        return (
            <BattleResultComparisonView
                result={battleResult}
                currentUser={currentUser}
                contextText={exam?.context_text || ""}
                onLeaveBattle={() => onLeaveBattle("Bạn đã rời phòng sau khi hoàn thành trận đấu.")}
                onReviewExam={() => setViewMode("exam")}
            />
        );
    }

    // Dedicated screen when AI evaluation is pending / interrupted
    if (isPendingEvaluation) {
        return (
            <div className="flex-1 w-full flex flex-col items-center justify-center p-4 sm:p-8 bg-brand-canvas animate-fadeIn min-h-[70vh]">
                <div className="max-w-xl w-full bg-white rounded-3xl border border-amber-200/90 shadow-sm p-6 sm:p-10 text-center space-y-6">
                    <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto shadow-2xs">
                        <Clock className="w-8 h-8 text-amber-600 animate-pulse" />
                    </div>

                    <div className="space-y-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Bài thi đã được ghi nhận an toàn
                        </span>
                        <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                            Hệ Thống Đang Chờ Chấm Bù
                        </h2>
                        <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
                            Hệ thống AI chấm điểm đang tạm thời gián đoạn hoặc quá tải. Toàn bộ câu trả lời của bạn và đối thủ đã được lưu trữ an toàn trên máy chủ.
                        </p>
                        <p className="text-xs text-gray-400 max-w-sm mx-auto">
                            Ban quản trị sẽ tiến hành kích hoạt chấm điểm bù sớm nhất. Bạn có thể kiểm tra lại điểm số và nhận xét chi tiết trong lịch sử đấu sau.
                        </p>
                    </div>

                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                        <button
                            type="button"
                            onClick={() => onLeaveBattle("Bài làm của bạn đã được ghi nhận an toàn. Kết quả sẽ được cập nhật sau khi chấm bù.")}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-sm shadow-xs transition-all cursor-pointer"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Về danh sách phòng thi</span>
                        </button>
                    </div>
                </div>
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

                {/* Top Match Bar: Room Info & Match Action Buttons */}
                <div className="bg-white px-5 py-3.5 rounded-2xl border border-gray-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                    {/* Left: Room Badge & Info */}
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center shrink-0">
                            <Swords className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-[15px] font-bold text-gray-900 truncate">
                                    {room.name || "Phòng thi đấu"}
                                </h2>
                                <span className="font-mono text-[11px] font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md">
                                    #{room.room_code}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Right: Actions Group */}
                    <div className="flex items-center gap-2.5 shrink-0">
                        {/* Switch to Results & Comparison View Button (shown when results ready) */}
                        {battleResult && (
                            <button
                                type="button"
                                onClick={() => setViewMode("result")}
                                className="inline-flex items-center justify-center gap-2 px-4 h-9 rounded-xl bg-linear-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-white font-bold text-xs transition-all cursor-pointer shadow-sm animate-bounce"
                            >
                                <Trophy className="w-4 h-4" />
                                <span>Xem kết quả & so sánh</span>
                            </button>
                        )}

                        {/* Surrender / Leave Match Button */}
                        <button
                            type="button"
                            onClick={() => setIsLeaveModalOpen(true)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl border border-gray-200 hover:border-red-200 bg-white hover:bg-red-50/60 text-gray-600 hover:text-red-600 font-semibold text-[12.5px] transition-all cursor-pointer shadow-2xs"
                            title="Rời trận đấu"
                        >
                            <Flag className="w-3.5 h-3.5" />
                            <span>Rời trận</span>
                        </button>

                        {/* Submit Exam Button (hidden once finished) */}
                        {!battleResult && (
                            <button
                                type="button"
                                disabled={isSubmitting || isWaitingForResults}
                                onClick={() => setIsFinishModalOpen(true)}
                                className="inline-flex items-center justify-center gap-2 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-200 text-white font-bold text-[12.5px] transition-all cursor-pointer shadow-xs"
                            >
                                <Send className="w-3.5 h-3.5" />
                                <span>Nộp bài ({answeredCount}/{totalSentences})</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* 2-Column Battle Layout */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 lg:gap-6 items-start">
                    {/* Left Column: Context Paragraph & Translation Editor */}
                    <div className="sm:col-span-7 lg:col-span-8 space-y-5">
                        {/* Full Context Vietnamese Paragraph */}
                        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
                            {/* Card Header: Title & Sentence Indicator */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                                <span className="text-[12px] font-bold text-gray-500 uppercase tracking-wider">
                                    HÃY ĐỌC TOÀN BÀI ĐỂ HIỂU NGỮ CẢNH
                                </span>

                                <div className="flex items-center gap-2.5">
                                    <div className="font-bold text-gray-900 text-[13px] flex items-center gap-1.5">
                                        <span>Câu {currentIndex + 1}</span>
                                        <span className="text-gray-400 font-normal">/ {totalSentences}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Scrollable Story with ~5 sentences visible, preventing translation card from shifting */}
                            <div className="max-h-40 sm:max-h-44 overflow-y-scroll passage-scrollbar px-3 py-1.5 overscroll-contain rounded-lg">
                                <p className="text-[15px] sm:text-[16px] leading-[1.8] text-gray-800 text-justify">
                                    {exam?.sentences?.map((sentence, sIdx) => {
                                        const isCurrent = sIdx === currentIndex;
                                        const isCompleted = Boolean(translations[sIdx]?.trim());

                                        return (
                                            <span
                                                key={sentence.id}
                                                id={`passage-sentence-${sIdx}`}
                                                onClick={() => handleSelectQuestion(sIdx)}
                                                className={`transition-all duration-200 inline cursor-pointer box-decoration-clone ${isCurrent
                                                    ? "bg-blue-100 text-brand-blue font-bold px-1.5 py-0.5 rounded-md ring-1 ring-blue-300 shadow-2xs"
                                                    : isCompleted
                                                        ? "text-emerald-800/80 hover:bg-emerald-50 rounded px-0.5"
                                                        : "text-gray-800 hover:bg-gray-100 rounded px-0.5"
                                                    }`}
                                            >
                                                {sentence.content_vi}{" "}
                                            </span>
                                        );
                                    })}
                                </p>
                            </div>
                        </div>

                        {/* Translation Editor Area */}
                        {!isWaitingForResults ? (
                            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
                                <div className="flex items-center justify-between">
                                    <label className="text-[14px] font-bold text-gray-900 flex items-center gap-2">
                                        <span>Bản dịch cho Câu {currentIndex + 1}:</span>
                                    </label>

                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={handleSaveCurrentDraft}
                                            disabled={isSavingDraft || !currentTranslation.trim()}
                                            className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold text-gray-600 hover:text-brand-blue hover:bg-blue-50 border border-gray-200 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                        >
                                            <Save className="w-3.5 h-3.5" />
                                            <span>{isSavingDraft ? "Đang lưu..." : "Lưu tạm câu"}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Textarea Input */}
                                <div className="relative">
                                    <textarea
                                        ref={textareaRef}
                                        value={currentTranslation}
                                        onChange={(e) =>
                                            setTranslations((prev) => ({
                                                ...prev,
                                                [currentIndex]: e.target.value,
                                            }))
                                        }
                                        onKeyDown={handleKeyDown}
                                        disabled={isSubmitting}
                                        placeholder={`Nhập bản dịch tiếng Anh cho Câu ${currentIndex + 1}...`}
                                        rows={3}
                                        className="w-full p-4 rounded-xl border border-brand-blue focus:ring-2 focus:ring-blue-100 outline-none text-[16px] text-gray-900 placeholder:text-gray-400 transition-all resize-none shadow-2xs"
                                    />
                                    <span className="absolute bottom-3 right-3 text-[11px] font-semibold text-gray-400 bg-white/80 px-1.5 py-0.5 rounded">
                                        English
                                    </span>
                                </div>

                                {/* Editor Action Controls */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-gray-100">
                                    <div className="flex items-center gap-2 text-[12px] text-gray-500">
                                        <Info className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                        <span>
                                            <kbd className="px-1.5 py-0.5 bg-gray-100 border border-gray-300 rounded font-mono text-[11px] text-gray-700">
                                                Ctrl + Enter
                                            </kbd>{" "}
                                            để chuyển câu nhanh.
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2.5">
                                        {/* Prev Button */}
                                        <button
                                            type="button"
                                            disabled={currentIndex === 0 || isSubmitting}
                                            onClick={handlePrevSentence}
                                            className="inline-flex items-center justify-center gap-1.5 px-4 h-10.5 rounded-xl border border-gray-200 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed text-gray-700 font-semibold text-[13px] transition-all cursor-pointer"
                                        >
                                            <ArrowLeft className="w-4 h-4" />
                                            <span>Câu trước</span>
                                        </button>

                                        {/* Next or Final Submit Button */}
                                        {currentIndex + 1 < totalSentences ? (
                                            <button
                                                type="button"
                                                disabled={isSubmitting}
                                                onClick={handleNextSentence}
                                                className="inline-flex items-center justify-center gap-1.5 px-5 h-10.5 rounded-xl bg-brand-blue hover:bg-blue-700 disabled:bg-gray-200 text-white font-bold text-[13px] transition-all cursor-pointer shadow-sm"
                                            >
                                                <span>Lưu & Sang câu tiếp</span>
                                                <ArrowRight className="w-4 h-4" />
                                            </button>
                                        ) : null}

                                        {/* Prominent Finish / Submit All Button */}
                                        <button
                                            type="button"
                                            disabled={isSubmitting}
                                            onClick={() => setIsFinishModalOpen(true)}
                                            className="inline-flex items-center justify-center gap-2 px-5 h-10.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-200 text-white font-bold text-[13px] transition-all cursor-pointer shadow-sm"
                                        >
                                            <Send className="w-4 h-4" />
                                            <span>Nộp toàn bài</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            /* Waiting for AI evaluation banner */
                            <div className="bg-white p-8 rounded-2xl border border-gray-200 shadow-2xs text-center space-y-4 animate-fadeIn">
                                <div className="w-14 h-14 rounded-full bg-blue-50 text-brand-blue flex items-center justify-center mx-auto">
                                    <Sparkles className="w-7 h-7 animate-pulse text-brand-blue" />
                                </div>
                                <h3 className="text-xl font-extrabold text-gray-900">
                                    Bạn đã nộp bài thi!
                                </h3>

                                {/* Room Remaining Countdown Badge (shown while waiting for opponents) */}
                                {!isAllSubmitted && (
                                    <div className="flex items-center justify-center gap-2 pt-1">
                                        <span
                                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-mono font-bold border transition-colors shadow-2xs ${isUrgentTime
                                                ? "bg-red-50 text-red-600 border-red-300 animate-pulse"
                                                : "bg-amber-50 text-amber-900 border-amber-200"
                                                }`}
                                        >
                                            <Clock className="w-4 h-4 text-amber-600" />
                                            <span>Thời gian phòng thi còn lại: {formatTime(timeRemaining)}</span>
                                        </span>
                                    </div>
                                )}

                                <div className="inline-flex items-center gap-2 text-[13px] text-brand-blue font-semibold bg-blue-50 px-4 py-2 rounded-xl">
                                    <span className="w-3.5 h-3.5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
                                    <span>
                                        {isAllSubmitted
                                            ? "Tất cả bài đã được nộp, đang thực hiện chấm điểm"
                                            : "Hãy đợi đối thủ hoàn thành bài thi để xem kết quả."}
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right Column: Timer, Opponents Progress & Match Info */}
                    <div className="sm:col-span-5 lg:col-span-4 space-y-5">
                        {/* Combined Timer & Questions Card (Collapsible) */}
                        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-3">
                            {/* Card Header: Click entire header to toggle */}
                            <button
                                type="button"
                                onClick={() => setIsQuestionsCollapsed((prev) => !prev)}
                                className="w-full flex items-center justify-between text-left cursor-pointer group"
                                aria-expanded={!isQuestionsCollapsed}
                            >
                                <div className="flex items-center gap-2.5">
                                    {/* Countdown Timer Badge */}
                                    <span
                                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[13.5px] font-mono font-bold border transition-colors shrink-0 ${isUrgentTime
                                            ? "bg-red-50 text-red-600 border-red-300 animate-pulse"
                                            : "bg-amber-50 text-amber-900 border-amber-200"
                                            }`}
                                    >
                                        <Clock
                                            className={`w-3.5 h-3.5 ${isUrgentTime ? "text-red-500 animate-spin" : "text-amber-600"
                                                }`}
                                        />
                                        <span>{formatTime(timeRemaining)}</span>
                                    </span>

                                    {/* Answered Sentences Count Badge */}
                                    <span className="inline-flex items-center gap-1 text-[12px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200/80 shrink-0">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>{answeredCount}/{totalSentences} câu</span>
                                    </span>
                                </div>

                                <div className="flex items-center gap-1 text-gray-400 group-hover:text-gray-600">
                                    <span className="text-[11.5px] font-medium hidden sm:inline">
                                        {isQuestionsCollapsed ? "Mở danh sách" : "Thu gọn"}
                                    </span>
                                    <ChevronDown
                                        className={`w-4 h-4 transition-transform duration-200 ${isQuestionsCollapsed ? "-rotate-90" : "rotate-0"
                                            }`}
                                    />
                                </div>
                            </button>

                            {/* Match Time Progress Bar (Slim line visible at all times) */}
                            <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
                                <div
                                    className={`h-full transition-all duration-1000 ${isUrgentTime
                                        ? "bg-red-500"
                                        : timeRemaining <= WARNING_TIME_SECONDS
                                            ? "bg-amber-500"
                                            : "bg-brand-blue"
                                        }`}
                                    style={{
                                        width: `${timerProgressPercent}%`,
                                    }}
                                />
                            </div>

                            {/* Collapsible Content: Questions List & Legend */}
                            {!isQuestionsCollapsed && (
                                <div className="space-y-3 pt-2 border-t border-gray-100 animate-fadeIn">
                                    {/* Legend & Stats */}
                                    <div className="flex items-center justify-between text-[11.5px] text-gray-500">
                                        <span className="flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-50 border border-emerald-400 inline-block" />
                                            <span>Đã làm ({answeredCount})</span>
                                        </span>
                                        <span className="flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-gray-100 border border-gray-300 inline-block" />
                                            <span>Chưa làm ({totalSentences - answeredCount})</span>
                                        </span>
                                    </div>

                                    {/* Circular Question Badges */}
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                        {exam?.sentences?.map((s, idx) => {
                                            const isSelected = idx === currentIndex;
                                            const text = translations[idx];
                                            const hasDraft = Boolean(text && text.trim());
                                            const isSaved = Boolean(submittedSentences[idx]);

                                            return (
                                                <button
                                                    key={s.id}
                                                    type="button"
                                                    onClick={() => handleSelectQuestion(idx)}
                                                    disabled={isSubmitting || isWaitingForResults}
                                                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-[13px] transition-all cursor-pointer ${isSelected
                                                        ? "bg-brand-blue text-white ring-2 ring-brand-blue/30 shadow-xs"
                                                        : isSaved || hasDraft
                                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100 shadow-2xs"
                                                            : "bg-gray-100 text-gray-600 hover:bg-gray-200 border border-transparent"
                                                        }`}
                                                    title={`Câu ${idx + 1}: ${hasDraft ? "Đã nhập bản dịch" : "Chưa làm"}`}
                                                >
                                                    {idx + 1}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Live Opponents / Participants Progress (Collapsible) */}
                        <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
                            <button
                                type="button"
                                onClick={() => setIsProgressCollapsed((prev) => !prev)}
                                className="w-full flex items-center justify-between text-left cursor-pointer group"
                                aria-expanded={!isProgressCollapsed}
                            >
                                <div className="flex items-center gap-2">
                                    <Users className="w-4 h-4 text-brand-blue" />
                                    <span className="text-[14px] font-bold text-gray-900 group-hover:text-brand-blue transition-colors">
                                        Tiến độ người chơi
                                    </span>
                                    <span className="text-[12px] font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                                        {progress?.participants?.length || 1} người
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-gray-400 group-hover:text-gray-600">
                                    <ChevronDown
                                        className={`w-4 h-4 transition-transform duration-200 ${isProgressCollapsed ? "-rotate-90" : "rotate-0"
                                            }`}
                                    />
                                </div>
                            </button>

                            {/* Collapsible Content */}
                            {!isProgressCollapsed && (
                                <div className="space-y-3 pt-3 mt-3 border-t border-gray-100 animate-fadeIn">
                                    {progress?.participants?.map((p) => {
                                        const isMe = p.user_id === currentUser.id;
                                        const avatarUrl = getSafeAvatarUrl(p.avatar_url, p.user_id);

                                        return (
                                            <div
                                                key={p.user_id}
                                                className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${isMe
                                                    ? "bg-blue-50/60 border-blue-200"
                                                    : "bg-gray-50/50 border-gray-100"
                                                    }`}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-100 shrink-0 border border-gray-200">
                                                        <img
                                                            src={avatarUrl}
                                                            alt={p.display_name}
                                                            className="w-full h-full object-cover"
                                                        />
                                                    </div>

                                                    <div className="min-w-0">
                                                        <div className="text-[13px] font-semibold text-gray-900 truncate flex items-center gap-1.5">
                                                            <span>{p.display_name}</span>
                                                            {isMe && (
                                                                <span className="text-[10px] bg-blue-100 text-brand-blue px-1.5 py-0.2 rounded font-bold">
                                                                    Bạn
                                                                </span>
                                                            )}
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
                            )}
                        </div>
                    </div>
                </div>
            </main>

            {/* Confirm Submit All Modal */}
            {isFinishModalOpen && (
                <div
                    className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => setIsFinishModalOpen(false)}
                >
                    <div
                        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="w-12 h-12 rounded-full bg-blue-50 text-brand-blue flex items-center justify-center mx-auto">
                            <Send className="w-6 h-6 stroke-[2.2]" />
                        </div>

                        <div className="text-center space-y-2">
                            <h3 className="text-[18px] font-bold text-gray-900">
                                Xác nhận nộp bài thi?
                            </h3>
                            <p className="text-[13.5px] text-gray-500 leading-relaxed">
                                Bạn đã nhập {answeredCount}/{totalSentences} câu.
                                {answeredCount < totalSentences && (
                                    <span className="block mt-1 text-amber-600 font-medium">
                                        Lưu ý: Các câu chưa làm sẽ không được chấm điểm.
                                    </span>
                                )}
                            </p>
                        </div>

                        <div className="pt-2 flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setIsFinishModalOpen(false)}
                                className="flex-1 h-10.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-[13px] hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                Tiếp tục làm bài
                            </button>

                            <button
                                type="button"
                                onClick={handleConfirmFinalSubmit}
                                disabled={isSubmitting}
                                className="flex-1 h-10.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-semibold text-[13px] transition-colors cursor-pointer shadow-sm"
                            >
                                {isSubmitting ? "Đang nộp..." : "Xác nhận nộp bài"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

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
