import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, RefreshCw, Send, Timer, Trash2 } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import { isTransientRequestError } from "../../../lib/httpErrors";
import { WritingAnswerEditor } from "../../writing-shared/components/WritingAnswerEditor";
import { WritingAttemptAlerts } from "../../writing-shared/components/WritingAttemptAlerts";
import { WritingPromptPanel } from "../../writing-shared/components/WritingPromptPanel";
import { WritingResultView } from "../../writing-shared/components/WritingResultView";
import { WritingScoreBar } from "../../writing-shared/components/WritingScoreBar";
import { useWritingAnswerDrafts } from "../../writing-shared/useWritingAnswerDrafts";
import { useWritingGradingPoll, useWritingSaveShortcut } from "../../writing-shared/useWritingWorkspaceEffects";
import { WRITING_STATUS_META, countWords, getWritingAnswerLabel } from "../../writing-shared/writingSharedConstants";
import { mockWritingApi } from "../mockWritingApi";
import {
    MOCK_WRITING_AUTO_SUBMIT_RETRY_BASE_MS,
    MOCK_WRITING_AUTO_SUBMIT_RETRY_MAX_MS,
    MOCK_WRITING_TIMER_WARNING_MS,
} from "../mockWritingConstants";
import type { MockAttemptDetail, MockWritingMeta } from "../mockWritingTypes";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";
import { NoticeToast, type NoticeToastState } from "../../../components/ui/NoticeToast";
import { useAutoDismissNotice } from "../../../hooks/useAutoDismissNotice";

interface MockWritingWorkspacePageProps {
    attemptId: string;
    meta: MockWritingMeta;
    isPro: boolean;
    onUpgradePro: () => void;
    onBack: () => void;
}

/**
 * Formats milliseconds as mm:ss.
 *
 * @param ms - Remaining milliseconds
 * @returns Clock text
 */
const formatClock = (ms: number): string => {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

/**
 * Timed mock test workspace: question tabs, server-synchronised countdown with auto-submit, answer editor with local
 * autosave and Ctrl+S account save for Pro learners, submission, grading wait and results.
 */
export const MockWritingWorkspacePage: React.FC<MockWritingWorkspacePageProps> = ({
    attemptId,
    isPro,
    onUpgradePro,
    onBack,
}) => {
    const { confirm } = useConfirmDialog();
    const [attempt, setAttempt] = useState<MockAttemptDetail | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [activeOrder, setActiveOrder] = useState(1);
    const [clockOffsetMs, setClockOffsetMs] = useState(0);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [isBusy, setIsBusy] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useAutoDismissNotice<NoticeToastState>();
    const hasAutoSubmittedRef = useRef(false);
    const autoSubmitRef = useRef<() => void>(() => undefined);
    const autoSubmitRetryCountRef = useRef(0);
    const autoSubmitRetryTimerRef = useRef<number | undefined>(undefined);
    const drafts = useWritingAnswerDrafts(attemptId, isPro, mockWritingApi.saveAnswer);
    const { loadDrafts } = drafts;

    const isEditable = attempt?.status === "in_progress";
    const isAwaitingGrade = attempt?.status === "submitted" || attempt?.status === "grading";

    /**
     * Applies a loaded attempt: editor drafts, server clock offset and the first question tab.
     *
     * @param detail - Attempt from the API
     */
    const applyLoadedAttempt = useCallback(
        (detail: MockAttemptDetail) => {
            setAttempt(detail);
            loadDrafts(detail);
            setClockOffsetMs(new Date(detail.server_now).getTime() - Date.now());
            setActiveOrder(detail.answers[0]?.order_index ?? 1);
        },
        [loadDrafts]
    );

    // Load the attempt
    useEffect(() => {
        let isCancelled = false;
        mockWritingApi
            .getAttempt(attemptId)
            .then((detail) => {
                if (!isCancelled) applyLoadedAttempt(detail);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLoadError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [attemptId, applyLoadedAttempt]);

    useWritingGradingPoll<MockAttemptDetail>(attemptId, isAwaitingGrade, mockWritingApi.getAttempt, setAttempt, setActionError);

    // Tick the timer every second
    useEffect(() => {
        if (!attempt?.deadline_at || attempt.status !== "in_progress") return;
        const timer = setInterval(() => setNowMs(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [attempt?.deadline_at, attempt?.status]);

    // Refresh the clock once at the deadline with a single timeout
    useEffect(() => {
        if (!attempt?.deadline_at || attempt.status !== "in_progress") return;
        const delayMs = new Date(attempt.deadline_at).getTime() - (Date.now() + clockOffsetMs);
        const timer = window.setTimeout(() => setNowMs(Date.now()), Math.max(0, delayMs));
        return () => window.clearTimeout(timer);
    }, [attempt?.deadline_at, attempt?.status, clockOffsetMs]);

    // Refresh the clock when the tab becomes visible or the window regains focus
    useEffect(() => {
        if (!attempt?.deadline_at || attempt.status !== "in_progress") return;
        const refreshClock = () => {
            if (document.visibilityState === "visible") setNowMs(Date.now());
        };
        document.addEventListener("visibilitychange", refreshClock);
        window.addEventListener("focus", refreshClock);
        return () => {
            document.removeEventListener("visibilitychange", refreshClock);
            window.removeEventListener("focus", refreshClock);
        };
    }, [attempt?.deadline_at, attempt?.status]);

    // Cancel a scheduled auto-submit retry on unmount
    useEffect(() => () => window.clearTimeout(autoSubmitRetryTimerRef.current), []);

    const saveDrafts = async () => {
        if (!isEditable) return;
        setIsBusy(true);
        setActionError(null);
        try {
            const message = await drafts.saveDrafts();
            setNotice({ message, tone: isPro ? "success" : "upgrade" });
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    useWritingSaveShortcut(() => {
        if (!isBusy) void saveDrafts();
    });

    const submit = async (isAuto: boolean) => {
        if (!attempt || !isEditable) return;
        if (!isAuto) {
            const shortAnswers = attempt.answers.filter(
                (a) => a.min_words !== null && countWords(drafts.contents[a.order_index] ?? "") < a.min_words
            );
            const confirmed = await confirm({
                title: "Nộp bài thi?",
                message: shortAnswers.length
                    ? `Có ${shortAnswers.length} câu chưa đủ số từ tối thiểu. Sau khi nộp bạn không thể sửa nữa.`
                    : "Sau khi nộp bạn không thể sửa nữa.",
                confirmText: "Nộp bài",
                cancelText: "Viết tiếp",
            });
            if (!confirmed) return;
        }
        setIsBusy(true);
        setActionError(null);
        try {
            const detail = await mockWritingApi.submitAttempt(
                attempt.id,
                attempt.answers.map((a) => ({ order_index: a.order_index, content: drafts.contents[a.order_index] ?? "" }))
            );
            drafts.clearDrafts(attempt.answers.map((a) => a.order_index));
            applyLoadedAttempt(detail);
            if (isAuto) setNotice({ message: "Hết giờ, bài thi đã được tự động nộp.", tone: "success" });
        } catch (err: unknown) {
            if (isAuto && isTransientRequestError(err)) {
                setActionError(`Hết giờ nhưng chưa nộp được bài, đang thử lại: ${getErrorMessage(err)}`);
                const retryDelayMs = Math.min(
                    MOCK_WRITING_AUTO_SUBMIT_RETRY_MAX_MS,
                    MOCK_WRITING_AUTO_SUBMIT_RETRY_BASE_MS * 2 ** autoSubmitRetryCountRef.current
                );
                autoSubmitRetryCountRef.current += 1;
                autoSubmitRetryTimerRef.current = window.setTimeout(() => autoSubmitRef.current(), retryDelayMs);
            } else {
                setActionError(isAuto ? `Hết giờ nhưng chưa nộp được bài: ${getErrorMessage(err)}` : getErrorMessage(err));
            }
        } finally {
            setIsBusy(false);
        }
    };

    const abandon = async () => {
        if (!attempt) return;
        const confirmed = await confirm({
            title: "Bỏ bài thi thử này?",
            message: "Lượt thi thử đã dùng sẽ không được hoàn lại.",
            confirmText: "Bỏ bài",
            cancelText: "Tiếp tục thi",
            tone: "danger",
        });
        if (!confirmed) return;
        setIsBusy(true);
        setActionError(null);
        try {
            await mockWritingApi.abandonAttempt(attempt.id);
            drafts.clearDrafts(attempt.answers.map((a) => a.order_index));
            onBack();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
            setIsBusy(false);
        }
    };

    const regrade = async () => {
        if (!attempt) return;
        setIsBusy(true);
        setActionError(null);
        try {
            setAttempt(await mockWritingApi.regradeAttempt(attempt.id));
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    // Keep auto-submit bound to the latest handler
    useEffect(() => {
        autoSubmitRef.current = () => void submit(true);
    });

    const remainingMs =
        attempt?.deadline_at && attempt.status === "in_progress"
            ? new Date(attempt.deadline_at).getTime() - (nowMs + clockOffsetMs)
            : null;

    // Auto-submit once when the timer reaches zero
    useEffect(() => {
        if (remainingMs !== null && remainingMs <= 0 && !hasAutoSubmittedRef.current) {
            hasAutoSubmittedRef.current = true;
            autoSubmitRef.current();
        }
    }, [remainingMs]);

    if (loadError) {
        return (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-3">
                <span>Không mở được bài thi: {loadError}</span>
                <button type="button" onClick={onBack} className="font-bold underline cursor-pointer">
                    Quay lại
                </button>
            </div>
        );
    }

    if (!attempt) {
        return (
            <div className="py-20 flex items-center justify-center gap-2 text-sm text-gray-400">
                <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                Đang mở bài thi...
            </div>
        );
    }

    const answer = attempt.answers.find((a) => a.order_index === activeOrder) ?? attempt.answers[0];
    const statusMeta = WRITING_STATUS_META[attempt.status];
    const isGraded = attempt.status === "graded";
    const isScoreShown = isGraded && attempt.overall_score !== null;
    const isWarning = remainingMs !== null && remainingMs < MOCK_WRITING_TIMER_WARNING_MS;

    return (
        <div className="space-y-5">
            {/* Breadcrumb */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                    <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Thi thử Writing
                    </button>
                </div>
                {remainingMs !== null ? (
                    <div className={`rounded-2xl border px-4 py-3 flex items-center gap-3 bg-white ${isWarning ? "border-rose-300" : "border-blue-200"}`}>
                        <Timer className={`w-6 h-6 ${isWarning ? "text-rose-600" : "text-brand-blue"}`} />
                        <div>
                            <p className={`text-2xl font-black tabular-nums ${isWarning ? "text-rose-600" : "text-brand-blue"}`}>
                                {formatClock(remainingMs)}
                            </p>
                        </div>
                    </div>
                ) : (
                    !isScoreShown && (
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${statusMeta.badgeClass}`}>
                            {isAwaitingGrade && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                            {isAwaitingGrade ? "Đang chấm điểm" : statusMeta.label}
                        </span>
                    )
                )}
            </div>

            <WritingAttemptAlerts
                attempt={attempt}
                isBusy={isBusy}
                onRegrade={() => void regrade()}
                actionError={actionError}
                restoreOffers={drafts.restoreOffers}
                onRestoreLocal={drafts.restoreLocalDrafts}
                onKeepServer={drafts.keepServerDrafts}
            />

            {/* Question tabs */}
            {attempt.status !== "graded" && (
                <div className="flex flex-wrap gap-2">
                    {attempt.answers.map((a) => {
                        const isActive = a.order_index === answer.order_index;
                        const hasText = countWords(drafts.contents[a.order_index] ?? "") > 0;
                        return (
                            <button
                                key={a.order_index}
                                type="button"
                                onClick={() => setActiveOrder(a.order_index)}
                                className={`px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${isActive
                                    ? "bg-brand-blue border-brand-blue text-white"
                                    : "bg-white border-gray-200 text-gray-700 hover:border-blue-300"
                                    }`}
                            >
                                {getWritingAnswerLabel(attempt.exam_type, a.order_index)}
                                <span className={`w-1.5 h-1.5 rounded-full ${hasText ? (isActive ? "bg-white" : "bg-emerald-500") : "bg-gray-300"}`} />
                            </button>
                        );
                    })}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
                <div className="lg:col-span-2 lg:sticky lg:top-19 lg:max-h-[calc(100vh-5.75rem)] lg:overflow-y-auto">
                    <WritingPromptPanel answer={answer} requirementNote="Viết bằng tiếng Anh và nộp trước khi hết giờ." />
                </div>

                <div
                    className={`lg:col-span-3 space-y-4 ${isGraded ? "lg:sticky lg:top-19 lg:max-h-[calc(100vh-5.75rem)] lg:flex lg:flex-col" : ""}`}
                >
                    {isGraded ? (
                        <>
                            {isScoreShown && <WritingScoreBar attempt={attempt} answer={answer} onSelectAnswer={setActiveOrder} />}
                            <WritingResultView
                                examType={attempt.exam_type}
                                answer={answer}
                                isPro={isPro}
                                onUpgradePro={onUpgradePro}
                                onRevealRewrite={(orderIndex) => mockWritingApi.revealRewrite(attempt.id, orderIndex)}
                                onRevealSampleAnswer={(orderIndex) => mockWritingApi.revealSampleAnswer(attempt.id, orderIndex)}
                            />
                        </>
                    ) : (
                        <WritingAnswerEditor
                            content={drafts.contents[answer.order_index] ?? ""}
                            onChange={(value) => {
                                setNotice(null);
                                drafts.updateContent(answer.order_index, value);
                            }}
                            isEditable={isEditable}
                            isPro={isPro}
                            minWords={answer.min_words}
                            localSavedAt={drafts.localSavedAt}
                            localSaveFailed={drafts.localSaveFailed}
                            serverSavedAt={drafts.serverSavedAt}
                        />
                    )}

                    {/* Actions */}
                    {isEditable && (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => void abandon()}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                            >
                                <Trash2 className="w-4 h-4" />
                                Bỏ bài thi này
                            </button>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => void submit(false)}
                                    disabled={isBusy}
                                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                                >
                                    <Send className="w-4 h-4" />
                                    Nộp bài thi
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <NoticeToast
                notice={notice}
                onClose={() => setNotice(null)}
                actionLabel={notice?.tone === "upgrade" ? "Nâng cấp PRO" : undefined}
                onAction={() => {
                    setNotice(null);
                    onUpgradePro();
                }}
            />
        </div>
    );
};
