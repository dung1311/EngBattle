import React, { useCallback, useEffect, useRef, useState } from "react";
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    Cloud,
    Crown,
    HardDrive,
    Lightbulb,
    NotebookPen,
    RefreshCw,
    Save,
    Send,
    ShieldCheck,
    Timer,
    Trash2,
} from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import { clearLocalDrafts, readLocalDraft, writeLocalDraft, type LocalWritingDraft } from "../writingDraftStorage";
import { writingLearnerApi } from "../writingLearnerApi";
import {
    WRITING_EXAM_CARDS,
    WRITING_GRADING_POLL_INTERVAL_MS,
    WRITING_LOCAL_DRAFT_DEBOUNCE_MS,
    WRITING_STATUS_META,
    WRITING_TASK_LABELS,
    countWords,
    formatTime,
    formatWritingScore,
} from "../writingLearnerConstants";
import type { DraftFeedback, LearnerAttemptDetail, WritingLearnerMeta } from "../writingLearnerTypes";
import { WritingDraftFeedbackCard } from "./WritingDraftFeedbackCard";
import { WritingGuidePanel } from "./WritingGuidePanel";
import { WritingPromptPanel } from "./WritingPromptPanel";
import { WritingResultView } from "./WritingResultView";

interface WritingWorkspacePageProps {
    attemptId: string;
    meta: WritingLearnerMeta;
    isPro: boolean;
    onUpgradePro: () => void;
    onQuotasChanged: () => void;
    onBack: () => void;
}

interface RestoreOffer {
    orderIndex: number;
    draft: LocalWritingDraft;
}

const TIMER_WARNING_MS = 5 * 60 * 1000;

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
 * Builds the tab label of an answer inside a mock test.
 *
 * @param examType - Exam type
 * @param orderIndex - 1-based answer index
 * @returns Label such as "Task 1" or "Câu 6"
 */
const getAnswerTabLabel = (examType: string, orderIndex: number): string =>
    examType === "ielts" ? `Task ${orderIndex}` : `Câu ${orderIndex}`;

/**
 * Writing workspace for practice and mock attempts: prompt column, answer editor, local autosave, Pro server save,
 * mock timer with auto-submit, submission and abandonment.
 */
export const WritingWorkspacePage: React.FC<WritingWorkspacePageProps> = ({
    attemptId,
    meta,
    isPro,
    onUpgradePro,
    onQuotasChanged,
    onBack,
}) => {
    const [attempt, setAttempt] = useState<LearnerAttemptDetail | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [contents, setContents] = useState<Record<number, string>>({});
    const [serverContents, setServerContents] = useState<Record<number, string>>({});
    const [localSavedAt, setLocalSavedAt] = useState<string | null>(null);
    const [localSaveFailed, setLocalSaveFailed] = useState(false);
    const [serverSavedAt, setServerSavedAt] = useState<string | null>(null);
    const [restoreOffers, setRestoreOffers] = useState<RestoreOffer[]>([]);
    const [activeOrder, setActiveOrder] = useState(1);
    const [clockOffsetMs, setClockOffsetMs] = useState(0);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [isBusy, setIsBusy] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [draftFeedback, setDraftFeedback] = useState<DraftFeedback | null>(null);
    const [isFeedbackLoading, setIsFeedbackLoading] = useState(false);
    const localTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
    const contentsRef = useRef<Record<number, string>>({});
    const hasAutoSubmittedRef = useRef(false);
    const shortcutRef = useRef<() => void>(() => undefined);
    const autoSubmitRef = useRef<() => void>(() => undefined);

    const isEditable = attempt?.status === "in_progress";
    const isAwaitingGrade = attempt?.status === "submitted" || attempt?.status === "grading";

    /**
     * Applies a server attempt to the editor state, merging newer local drafts.
     *
     * @param detail - Attempt from the API
     */
    const applyLoadedAttempt = useCallback((detail: LearnerAttemptDetail) => {
        const nextContents: Record<number, string> = {};
        const nextServer: Record<number, string> = {};
        const offers: RestoreOffer[] = [];
        detail.answers.forEach((answer) => {
            nextServer[answer.order_index] = answer.content;
            nextContents[answer.order_index] = answer.content;
            if (detail.status !== "in_progress") return;
            const local = readLocalDraft(detail.id, answer.order_index);
            if (!local || local.content === answer.content) return;
            if (!answer.content.trim()) {
                nextContents[answer.order_index] = local.content;
            } else if (!answer.saved_at || local.updatedAt > answer.saved_at) {
                offers.push({ orderIndex: answer.order_index, draft: local });
            }
        });
        const latestServerSave = detail.answers
            .map((a) => a.saved_at)
            .filter((v): v is string => v !== null)
            .sort()
            .pop();
        setAttempt(detail);
        setContents(nextContents);
        contentsRef.current = nextContents;
        setServerContents(nextServer);
        setServerSavedAt(latestServerSave ?? null);
        setRestoreOffers(offers);
        setClockOffsetMs(new Date(detail.server_now).getTime() - Date.now());
        setActiveOrder(detail.answers[0]?.order_index ?? 1);
    }, []);

    // Load the attempt
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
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

    // Poll the attempt while it waits for grading
    useEffect(() => {
        if (!isAwaitingGrade) return;
        const timer = setInterval(() => {
            writingLearnerApi
                .getAttempt(attemptId)
                .then((detail) => setAttempt(detail))
                .catch((err: unknown) => setActionError(getErrorMessage(err)));
        }, WRITING_GRADING_POLL_INTERVAL_MS);
        return () => clearInterval(timer);
    }, [attemptId, isAwaitingGrade]);

    // Tick the mock timer every second
    useEffect(() => {
        if (!attempt?.deadline_at || attempt.status !== "in_progress") return;
        const timer = setInterval(() => setNowMs(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [attempt?.deadline_at, attempt?.status]);

    /**
     * Writes one answer draft to local storage and records the outcome.
     *
     * @param orderIndex - 1-based answer index
     * @param content - Draft content
     */
    const persistLocal = useCallback(
        (orderIndex: number, content: string) => {
            const stored = writeLocalDraft(attemptId, orderIndex, content);
            setLocalSaveFailed(stored === null);
            if (stored) setLocalSavedAt(stored.updatedAt);
        },
        [attemptId]
    );

    // Flush pending local drafts when the tab closes or the component unmounts
    useEffect(() => {
        const flush = () => {
            Object.entries(localTimersRef.current).forEach(([order, timer]) => {
                clearTimeout(timer);
                writeLocalDraft(attemptId, Number(order), contentsRef.current[Number(order)] ?? "");
            });
            localTimersRef.current = {};
        };
        window.addEventListener("beforeunload", flush);
        return () => {
            window.removeEventListener("beforeunload", flush);
            flush();
        };
    }, [attemptId]);

    const updateContent = (orderIndex: number, value: string) => {
        setContents((prev) => {
            const next = { ...prev, [orderIndex]: value };
            contentsRef.current = next;
            return next;
        });
        setNotice(null);
        clearTimeout(localTimersRef.current[orderIndex]);
        localTimersRef.current[orderIndex] = setTimeout(() => {
            delete localTimersRef.current[orderIndex];
            persistLocal(orderIndex, value);
        }, WRITING_LOCAL_DRAFT_DEBOUNCE_MS);
    };

    const saveToServer = async () => {
        if (!attempt || !isEditable) return;
        Object.entries(contents).forEach(([order, content]) => persistLocal(Number(order), content));
        if (!isPro) {
            setNotice("Bản nháp đã lưu trên thiết bị này. Nâng cấp PRO để lưu lên tài khoản và viết tiếp trên máy khác.");
            return;
        }
        const changed = Object.entries(contents).filter(([order, content]) => serverContents[Number(order)] !== content);
        if (changed.length === 0) {
            setNotice("Bài làm đã được lưu lên tài khoản.");
            return;
        }
        setIsBusy(true);
        setActionError(null);
        try {
            const saved = await Promise.all(
                changed.map(([order, content]) => writingLearnerApi.saveAnswer(attempt.id, Number(order), content))
            );
            setServerContents((prev) => {
                const next = { ...prev };
                saved.forEach((answer) => {
                    next[answer.order_index] = answer.content;
                });
                return next;
            });
            setServerSavedAt(saved.map((a) => a.saved_at ?? "").sort().pop() ?? null);
            setNotice("Đã lưu bài làm lên tài khoản.");
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    const submit = async (isAuto: boolean) => {
        if (!attempt || !isEditable) return;
        if (!isAuto) {
            const shortAnswers = attempt.answers.filter(
                (a) => a.min_words !== null && countWords(contents[a.order_index] ?? "") < a.min_words
            );
            const message = shortAnswers.length
                ? `Có ${shortAnswers.length} câu chưa đủ số từ tối thiểu. Vẫn nộp bài?`
                : "Nộp bài? Sau khi nộp bạn không thể sửa nữa.";
            if (!window.confirm(message)) return;
        }
        setIsBusy(true);
        setActionError(null);
        try {
            const detail = await writingLearnerApi.submitAttempt(
                attempt.id,
                attempt.answers.map((a) => ({ order_index: a.order_index, content: contents[a.order_index] ?? "" }))
            );
            clearLocalDrafts(attempt.id, attempt.answers.map((a) => a.order_index));
            applyLoadedAttempt(detail);
            setNotice(isAuto ? "Hết giờ, bài thi đã được tự động nộp." : "Đã nộp bài.");
            if (detail.mode === "practice") onQuotasChanged();
        } catch (err: unknown) {
            setActionError(isAuto ? `Hết giờ nhưng chưa nộp được bài: ${getErrorMessage(err)}` : getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    const abandon = async () => {
        if (!attempt) return;
        const confirmed = window.confirm(
            attempt.mode === "mock"
                ? "Bỏ bài thi thử này? Lượt thi thử đã dùng sẽ không được hoàn lại."
                : "Bỏ bài luyện tập này? Nội dung đang viết sẽ bị xóa."
        );
        if (!confirmed) return;
        setIsBusy(true);
        setActionError(null);
        try {
            await writingLearnerApi.abandonAttempt(attempt.id);
            clearLocalDrafts(attempt.id, attempt.answers.map((a) => a.order_index));
            onBack();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
            setIsBusy(false);
        }
    };

    const requestFeedback = async (orderIndex: number) => {
        if (!attempt) return;
        setIsFeedbackLoading(true);
        setActionError(null);
        try {
            const feedback = await writingLearnerApi.requestDraftFeedback(attempt.id, orderIndex, contents[orderIndex] ?? "");
            setDraftFeedback(feedback);
            setAttempt((prev) =>
                prev
                    ? {
                        ...prev,
                        answers: prev.answers.map((a) =>
                            a.order_index === orderIndex ? { ...a, hint_count: feedback.limit - feedback.remaining } : a
                        ),
                    }
                    : prev
            );
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsFeedbackLoading(false);
        }
    };

    const regrade = async () => {
        if (!attempt) return;
        setIsBusy(true);
        setActionError(null);
        try {
            setAttempt(await writingLearnerApi.regradeAttempt(attempt.id));
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    const changeLevel = async (level: string) => {
        if (!attempt) return;
        setActionError(null);
        try {
            const detail = await writingLearnerApi.updateTargetLevel(attempt.id, level);
            setAttempt((prev) => (prev ? { ...prev, target_level: detail.target_level } : prev));
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        }
    };

    // Keep keyboard shortcut and auto-submit bound to the latest handlers
    useEffect(() => {
        shortcutRef.current = () => {
            if (!isBusy) void saveToServer();
        };
        autoSubmitRef.current = () => void submit(true);
    });

    // Bind Ctrl+S / Cmd+S to saving
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                shortcutRef.current();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    const remainingMs =
        attempt?.deadline_at && attempt.status === "in_progress"
            ? new Date(attempt.deadline_at).getTime() - (nowMs + clockOffsetMs)
            : null;

    // Auto-submit a mock attempt once when the timer reaches zero
    useEffect(() => {
        if (remainingMs !== null && remainingMs <= 0 && !hasAutoSubmittedRef.current) {
            hasAutoSubmittedRef.current = true;
            autoSubmitRef.current();
        }
    }, [remainingMs]);

    if (loadError) {
        return (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-3">
                <span>Không mở được bài làm: {loadError}</span>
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
                Đang mở bài làm...
            </div>
        );
    }

    const examMeta = meta.exams.find((e) => e.exam_type === attempt.exam_type);
    const examLabel = WRITING_EXAM_CARDS.find((c) => c.value === attempt.exam_type)?.fullLabel;
    const answer = attempt.answers.find((a) => a.order_index === activeOrder) ?? attempt.answers[0];
    const content = contents[answer.order_index] ?? "";
    const words = countWords(content);
    const isMock = attempt.mode === "mock";
    const statusMeta = WRITING_STATUS_META[attempt.status];
    const heading = isMock ? attempt.title : `${examLabel} · ${WRITING_TASK_LABELS[answer.task_type].name}`;

    return (
        <div className="space-y-5">
            {/* Breadcrumb & title */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                    <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Học Writing / {isMock ? "Thi thử" : "Viết bài"}
                    </button>
                    <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">{heading}</h1>
                    <p className="text-sm text-gray-500">
                        {isMock ? `${examLabel} · ${attempt.answers.length} câu` : `${answer.prompt.topic_name} · ${answer.prompt.title}`}
                    </p>
                </div>
                {remainingMs !== null ? (
                    <div
                        className={`rounded-2xl border px-4 py-3 flex items-center gap-3 bg-white ${remainingMs < TIMER_WARNING_MS ? "border-rose-300" : "border-blue-200"
                            }`}
                    >
                        <Timer className={`w-6 h-6 ${remainingMs < TIMER_WARNING_MS ? "text-rose-600" : "text-brand-blue"}`} />
                        <div>
                            <p className="text-[11px] text-gray-500">Còn lại · Bài thi {examMeta?.test_duration_minutes} phút</p>
                            <p className={`text-2xl font-black tabular-nums ${remainingMs < TIMER_WARNING_MS ? "text-rose-600" : "text-brand-blue"}`}>
                                {formatClock(remainingMs)}
                            </p>
                        </div>
                    </div>
                ) : (
                    <span className={`px-3 py-1 rounded-lg text-xs font-semibold ${isEditable ? "bg-brand-light text-brand-blue" : statusMeta.badgeClass}`}>
                        {isEditable
                            ? "Học tập · Không tính giờ"
                            : attempt.status === "graded" && attempt.overall_score !== null
                                ? `${formatWritingScore(attempt.exam_type, attempt.mode, attempt.overall_score, attempt.answers[0]?.max_score ?? null)} · AI ước tính`
                                : statusMeta.label}
                    </span>
                )}
            </div>

            {/* Mode banner */}
            <div className="rounded-xl bg-brand-light px-4 py-3 text-sm text-brand-blue flex items-center gap-2">
                {isAwaitingGrade ? (
                    <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
                ) : isMock ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                ) : (
                    <NotebookPen className="w-4 h-4 shrink-0" />
                )}
                {!isEditable
                    ? `${statusMeta.detail}${attempt.submitted_at ? ` · nộp lúc ${formatTime(attempt.submitted_at)}` : ""}.`
                    : isMock
                        ? "Thi thử · Có tính giờ. Bài được tự động nộp khi hết giờ nếu trang còn mở; không có gợi ý trong khi làm bài."
                        : "Học tập · Viết theo nhịp của bạn, không giới hạn thời gian. Nộp bài khi sẵn sàng để nhận nhận xét."}
            </div>

            {attempt.status === "failed" && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        {attempt.evaluation_error ?? "AI chưa chấm được bài này."}
                    </span>
                    <button
                        type="button"
                        onClick={() => void regrade()}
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
                            onClick={() => {
                                restoreOffers.forEach((offer) => updateContent(offer.orderIndex, offer.draft.content));
                                setRestoreOffers([]);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                        >
                            Khôi phục bản trên máy
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                restoreOffers.forEach((offer) => persistLocal(offer.orderIndex, contents[offer.orderIndex] ?? ""));
                                setRestoreOffers([]);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-amber-300 text-xs font-semibold cursor-pointer"
                        >
                            Giữ bản trên tài khoản
                        </button>
                    </div>
                </div>
            )}

            {/* Answer tabs for mock tests */}
            {attempt.answers.length > 1 && (
                <div className="flex flex-wrap gap-2">
                    {attempt.answers.map((a) => {
                        const isActive = a.order_index === answer.order_index;
                        const hasText = countWords(contents[a.order_index] ?? "") > 0;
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
                                {getAnswerTabLabel(attempt.exam_type, a.order_index)}
                                <span className={`w-1.5 h-1.5 rounded-full ${hasText ? (isActive ? "bg-white" : "bg-emerald-500") : "bg-gray-300"}`} />
                            </button>
                        );
                    })}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
                <div className="lg:col-span-2">
                    <WritingPromptPanel answer={answer} mode={attempt.mode}>
                        {!isMock && examMeta && attempt.target_level && (
                            <WritingGuidePanel
                                attemptId={attempt.id}
                                examType={attempt.exam_type}
                                levels={examMeta.target_levels}
                                targetLevel={attempt.target_level}
                                canChangeLevel={isEditable}
                                onChangeLevel={(level) => void changeLevel(level)}
                            />
                        )}
                        {!isMock && isEditable && draftFeedback && (
                            <WritingDraftFeedbackCard feedback={draftFeedback} onClose={() => setDraftFeedback(null)} />
                        )}
                    </WritingPromptPanel>
                </div>

                {attempt.status === "graded" ? (
                <div className="lg:col-span-3">
                    <WritingResultView attempt={attempt} answer={answer} />
                </div>
                ) : (
                <div className="lg:col-span-3 bg-white rounded-2xl border border-gray-200 shadow-2xs flex flex-col">
                    <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-gray-900">Bài làm của bạn</h2>
                        {isEditable && (
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
                                <span className={`inline-flex items-center gap-1 ${localSaveFailed ? "text-rose-600" : ""}`}>
                                    <HardDrive className="w-3.5 h-3.5" />
                                    {localSaveFailed
                                        ? "Không lưu được trên thiết bị (trình duyệt chặn bộ nhớ)"
                                        : localSavedAt
                                            ? `Đã lưu trên thiết bị · ${formatTime(localSavedAt)}`
                                            : "Tự lưu trên thiết bị khi bạn gõ"}
                                </span>
                                {isPro && (
                                    <span className="inline-flex items-center gap-1">
                                        <Cloud className="w-3.5 h-3.5" />
                                        {serverSavedAt ? `Đã lưu lên tài khoản · ${formatTime(serverSavedAt)}` : "Chưa lưu lên tài khoản · Ctrl+S"}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                    <textarea
                        value={content}
                        onChange={(e) => updateContent(answer.order_index, e.target.value)}
                        readOnly={!isEditable}
                        placeholder={isEditable ? "Bắt đầu viết bài bằng tiếng Anh..." : ""}
                        spellCheck={false}
                        className="flex-1 min-h-105 px-5 py-4 text-[15px] leading-7 text-gray-900 outline-none resize-y rounded-none bg-transparent"
                    />
                    <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between text-xs">
                        <span className="font-bold text-gray-900">{words} từ</span>
                        {answer.min_words !== null && (
                            <span className={words >= answer.min_words ? "text-emerald-600" : "text-gray-500"}>
                                Yêu cầu tối thiểu {answer.min_words} từ
                                {words < answer.min_words ? ` · Còn ${answer.min_words - words} từ` : " · Đã đạt"}
                            </span>
                        )}
                    </div>
                </div>
                )}
            </div>

            {/* Actions */}
            {isEditable ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={() => void abandon()}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                    >
                        <Trash2 className="w-4 h-4" />
                        Bỏ bài này
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                        {!isMock && (
                            <button
                                type="button"
                                onClick={() => void requestFeedback(answer.order_index)}
                                disabled={isBusy || isFeedbackLoading || answer.hint_count >= attempt.draft_feedback_limit}
                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-white text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50 cursor-pointer"
                                title="AI xem bản nháp và gợi ý bước tiếp theo, không chấm điểm"
                            >
                                {isFeedbackLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
                                {isFeedbackLoading
                                    ? "AI đang xem bài..."
                                    : `Xin gợi ý (còn ${Math.max(0, attempt.draft_feedback_limit - answer.hint_count)} lượt)`}
                            </button>
                        )}
                        {isPro ? (
                            <button
                                type="button"
                                onClick={() => void saveToServer()}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
                            >
                                <Save className="w-4 h-4" />
                                Lưu lên tài khoản
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={onUpgradePro}
                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                                title="Tài khoản PRO lưu bài lên tài khoản để viết tiếp trên máy khác"
                            >
                                <Crown className="w-4 h-4" />
                                Lưu lên tài khoản · PRO
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => void submit(false)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                        >
                            <Send className="w-4 h-4" />
                            {isMock ? "Nộp bài thi" : "Nộp bài & nhận nhận xét"}
                        </button>
                    </div>
                </div>
            ) : (
                <div className="flex justify-end">
                    <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold cursor-pointer"
                    >
                        Về trang Học Writing
                    </button>
                </div>
            )}
        </div>
    );
};
