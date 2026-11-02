import React, { useEffect, useState } from "react";
import {
    ArrowRight,
    CheckCircle2,
    Circle,
    Clock,
    FileClock,
    FilePen,
    History,
    Library,
    RefreshCw,
    Shuffle,
    Sparkles,
    Timer,
} from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import { writingLearnerApi } from "../writingLearnerApi";
import {
    WRITING_EXAM_CARDS,
    WRITING_STATUS_META,
    WRITING_TASK_LABELS,
    formatDayLabel,
    formatWritingScore,
    getAttemptTaskLabel,
} from "../writingLearnerConstants";
import type {
    LearnerAttemptItem,
    LearnerPromptItem,
    LearnerTestItem,
    WritingExamType,
    WritingLearnerMeta,
    WritingTaskType,
} from "../writingLearnerTypes";
import { WritingBandSelect } from "./WritingBandSelect";
import { WritingTaskIcon } from "./WritingTaskIcon";

interface WritingHomePageProps {
    meta: WritingLearnerMeta;
    examType: WritingExamType;
    onExamTypeChange: (examType: WritingExamType) => void;
    selectedLevel: string;
    onSelectLevel: (level: string) => void;
    onOpenAttempt: (attemptId: string) => void;
    onOpenBank: () => void;
    onOpenHistory: () => void;
    onQuotasChanged: () => void;
}

const CARD_CLASS = "bg-white rounded-2xl border border-gray-200 shadow-2xs";

/**
 * Learner writing home: exam selection, task selection with a suggested prompt, mock tests and recent attempts.
 */
export const WritingHomePage: React.FC<WritingHomePageProps> = ({
    meta,
    examType,
    onExamTypeChange,
    selectedLevel,
    onSelectLevel,
    onOpenAttempt,
    onOpenBank,
    onOpenHistory,
    onQuotasChanged,
}) => {
    const examMeta = meta.exams.find((e) => e.exam_type === examType) ?? meta.exams[0];
    const examCard = WRITING_EXAM_CARDS.find((c) => c.value === examType) ?? WRITING_EXAM_CARDS[0];
    const [taskType, setTaskType] = useState<WritingTaskType>(examMeta.tasks[0].task_type);
    const [suggestion, setSuggestion] = useState<LearnerPromptItem | null>(null);
    const [suggestionError, setSuggestionError] = useState<string | null>(null);
    const [isSuggestionLoading, setIsSuggestionLoading] = useState(true);
    const [suggestionKey, setSuggestionKey] = useState<{ excludeId?: string; nonce: number }>({ nonce: 0 });
    const [tests, setTests] = useState<LearnerTestItem[]>([]);
    const [testsError, setTestsError] = useState<string | null>(null);
    const [recent, setRecent] = useState<LearnerAttemptItem[]>([]);
    const [recentError, setRecentError] = useState<string | null>(null);
    const [startingId, setStartingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    // Load a suggested prompt for the selected task type
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
            .getSuggestion(examType, taskType, suggestionKey.excludeId)
            .then((data) => {
                if (isCancelled) return;
                setSuggestion(data);
                setSuggestionError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setSuggestion(null);
                setSuggestionError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsSuggestionLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType, taskType, suggestionKey]);

    // Load mock tests of the exam type
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
            .getTests(examType)
            .then((data) => {
                if (isCancelled) return;
                setTests(data);
                setTestsError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setTestsError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [examType]);

    // Load recent attempts
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
            .getContinueAttempts()
            .then((data) => {
                if (isCancelled) return;
                setRecent(data);
                setRecentError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setRecentError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, []);

    const selectExam = (next: WritingExamType) => {
        if (next === examType) return;
        const nextMeta = meta.exams.find((e) => e.exam_type === next);
        if (!nextMeta) return;
        onExamTypeChange(next);
        setTaskType(nextMeta.tasks[0].task_type);
        setIsSuggestionLoading(true);
    };

    const selectTask = (next: WritingTaskType) => {
        if (next === taskType) return;
        setTaskType(next);
        setIsSuggestionLoading(true);
    };

    const changeSuggestion = () => {
        setIsSuggestionLoading(true);
        setSuggestionKey((prev) => ({ excludeId: suggestion?.id, nonce: prev.nonce + 1 }));
    };

    const startPractice = async (prompt: LearnerPromptItem) => {
        setStartingId(prompt.id);
        setActionError(null);
        try {
            const attempt = await writingLearnerApi.startAttempt({
                mode: "practice",
                prompt_id: prompt.id,
                target_level: selectedLevel,
            });
            onOpenAttempt(attempt.id);
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setStartingId(null);
        }
    };

    const startMock = async (test: LearnerTestItem) => {
        const confirmed = window.confirm(
            `Bắt đầu thi thử "${test.title}"?\n\nĐồng hồ ${test.duration_minutes} phút chạy ngay, không có gợi ý, và tính 1 lượt thi thử trong ngày (không hoàn lại nếu bỏ giữa chừng).`
        );
        if (!confirmed) return;
        setStartingId(test.id);
        setActionError(null);
        try {
            const attempt = await writingLearnerApi.startAttempt({ mode: "mock", test_id: test.id });
            onQuotasChanged();
            onOpenAttempt(attempt.id);
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setStartingId(null);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Học Writing</h1>
                    <p className="text-sm text-gray-500 mt-1">Viết tốt hơn mỗi ngày, bắt đầu từ một bài luyện nhỏ.</p>
                </div>
                <button
                    type="button"
                    onClick={onOpenHistory}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline cursor-pointer"
                >
                    <History className="w-4 h-4" />
                    Lịch sử học tập
                </button>
            </div>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-2">
                    <span>{actionError}</span>
                    <button type="button" onClick={() => setActionError(null)} className="font-bold cursor-pointer">
                        ✕
                    </button>
                </div>
            )}

            {/* Exam selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {WRITING_EXAM_CARDS.map((card) => {
                    const isActive = card.value === examType;
                    return (
                        <button
                            key={card.value}
                            type="button"
                            onClick={() => selectExam(card.value)}
                            className={`text-left rounded-2xl border p-5 transition-all cursor-pointer flex items-center justify-between gap-4 ${isActive
                                ? "border-brand-blue bg-brand-light shadow-xs"
                                : "border-gray-200 bg-white hover:border-blue-300"
                                }`}
                        >
                            <div>
                                <div className="flex items-baseline gap-2">
                                    <span className={`text-lg font-black ${isActive ? "text-brand-blue" : "text-gray-900"}`}>{card.name}</span>
                                    <span className="text-xs text-gray-500">{card.tag}</span>
                                </div>
                                <p className="text-xs text-gray-500 mt-2">{card.summary}</p>
                            </div>
                            {isActive ? (
                                <CheckCircle2 className="w-6 h-6 text-brand-blue shrink-0" />
                            ) : (
                                <Circle className="w-6 h-6 text-gray-300 shrink-0" />
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Practice */}
            <section className={`${CARD_CLASS} p-5 sm:p-6 space-y-5`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-gray-900">Luyện Writing · {examCard.fullLabel}</h2>
                    <WritingBandSelect
                        examType={examType}
                        levels={examMeta.target_levels}
                        value={selectedLevel}
                        onChange={onSelectLevel}
                    />
                </div>

                <div className={`grid grid-cols-1 gap-3 ${examMeta.tasks.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
                    {examMeta.tasks.map((task) => {
                        const label = WRITING_TASK_LABELS[task.task_type];
                        const isActive = task.task_type === taskType;
                        const details = [
                            task.recommended_minutes ? `${task.recommended_minutes} phút` : null,
                            task.min_words ? `Tối thiểu ${task.min_words} từ` : null,
                        ].filter(Boolean);
                        return (
                            <button
                                key={task.task_type}
                                type="button"
                                onClick={() => selectTask(task.task_type)}
                                className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex gap-3 ${isActive
                                    ? "border-blue-300 bg-brand-light"
                                    : "border-gray-200 bg-white hover:border-blue-200"
                                    }`}
                            >
                                <WritingTaskIcon
                                    taskType={task.task_type}
                                    className={`w-5 h-5 shrink-0 mt-0.5 ${isActive ? "text-brand-blue" : "text-gray-500"}`}
                                />
                                <div className="min-w-0 flex-1">
                                    <p className={`text-sm font-bold ${isActive ? "text-brand-blue" : "text-gray-900"}`}>{label.name}</p>
                                    <p className="text-xs text-gray-500 mt-0.5">{label.description}</p>
                                    {details.length > 0 && <p className="text-[11px] text-gray-400 mt-1">{details.join(" · ")}</p>}
                                </div>
                                {isActive && <CheckCircle2 className="w-4 h-4 text-brand-blue shrink-0" />}
                            </button>
                        );
                    })}
                </div>

                {/* Suggestion */}
                <div className="pt-1 space-y-3">
                    {isSuggestionLoading ? (
                        <div className="py-6 flex items-center justify-center gap-2 text-sm text-gray-400">
                            <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                            Đang chọn đề...
                        </div>
                    ) : suggestionError || !suggestion ? (
                        <div className="py-6 text-center text-sm text-gray-500">
                            {suggestionError ?? "Chưa có đề cho dạng bài này."}
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Đề xuất cho bạn</span>
                                <span className="px-2 py-0.5 rounded-md bg-brand-light text-brand-blue text-[11px] font-semibold">
                                    {suggestion.topic.name}
                                </span>
                                {suggestion.is_done && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                                        Đã làm
                                    </span>
                                )}
                            </div>
                            <div className="flex gap-4">
                                {suggestion.image_url && (
                                    <img
                                        src={suggestion.image_url}
                                        alt=""
                                        className="w-28 h-20 rounded-lg object-cover border border-gray-200 shrink-0"
                                    />
                                )}
                                <div className="min-w-0 space-y-2">
                                    <p className="text-[15px] text-gray-900 leading-relaxed line-clamp-3 whitespace-pre-line">
                                        {suggestion.prompt_text}
                                    </p>
                                    {suggestion.required_words && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {suggestion.required_words.map((word) => (
                                                <span key={word} className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-xs font-semibold">
                                                    {word}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500">
                            <span className="inline-flex items-center gap-1.5">
                                <Sparkles className="w-4 h-4 text-brand-blue" />
                                Viết bài → Nhận xét AI → Viết lại
                            </span>
                            <button
                                type="button"
                                onClick={onOpenBank}
                                className="inline-flex items-center gap-1 font-semibold text-brand-blue hover:underline cursor-pointer"
                            >
                                <Library className="w-4 h-4" />
                                Xem kho đề
                            </button>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={changeSuggestion}
                                disabled={isSuggestionLoading}
                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
                            >
                                <Shuffle className="w-4 h-4" />
                                Đổi đề khác
                            </button>
                            <button
                                type="button"
                                onClick={() => suggestion && void startPractice(suggestion)}
                                disabled={!suggestion || isSuggestionLoading || startingId !== null}
                                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                            >
                                {startingId === suggestion?.id ? "Đang mở..." : "Học tập · Không tính giờ"}
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            {/* Mock tests */}
            <section className={`${CARD_CLASS} overflow-hidden`}>
                <div className="px-5 sm:px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-lg font-bold text-gray-900">Thi thử · Đề trọn bộ</h2>
                        <p className="text-xs text-gray-500 mt-0.5">
                            {examMeta.test_duration_minutes} phút · tính giờ · không có gợi ý · tự nộp khi hết giờ
                        </p>
                    </div>
                    <Timer className="w-5 h-5 text-brand-blue" />
                </div>
                {testsError ? (
                    <p className="px-6 py-6 text-sm text-rose-600">Không tải được đề thi thử: {testsError}</p>
                ) : tests.length === 0 ? (
                    <p className="px-6 py-6 text-sm text-gray-500">Chưa có đề thi thử cho {examCard.fullLabel}.</p>
                ) : (
                    <ul className="divide-y divide-gray-100">
                        {tests.map((test) => (
                            <li key={test.id} className="px-5 sm:px-6 py-4 flex flex-wrap items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-500 shrink-0">
                                    <FileClock className="w-5 h-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-gray-900">{test.title}</p>
                                    <p className="text-xs text-gray-500">
                                        {test.total_slots} câu · {test.duration_minutes} phút
                                    </p>
                                </div>
                                {test.is_done && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold">Đã làm</span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => void startMock(test)}
                                    disabled={startingId !== null}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                                >
                                    <Clock className="w-4 h-4" />
                                    {startingId === test.id ? "Đang mở..." : "Thi thử"}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* Recent attempts */}
            <section className={`${CARD_CLASS} overflow-hidden`}>
                <div className="px-5 sm:px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                    <h2 className="text-lg font-bold text-gray-900">Tiếp tục học</h2>
                    <button
                        type="button"
                        onClick={onOpenHistory}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-brand-blue hover:underline cursor-pointer"
                    >
                        Tất cả bài viết
                        <ArrowRight className="w-4 h-4" />
                    </button>
                </div>
                {recentError ? (
                    <p className="px-6 py-6 text-sm text-rose-600">Không tải được bài gần đây: {recentError}</p>
                ) : recent.length === 0 ? (
                    <p className="px-6 py-6 text-sm text-gray-500">Bạn chưa có bài viết nào. Hãy bắt đầu với đề xuất ở trên.</p>
                ) : (
                    <ul className="divide-y divide-gray-100">
                        {recent.map((attempt) => {
                            const statusMeta = WRITING_STATUS_META[attempt.status];
                            const isDraft = attempt.status === "in_progress";
                            return (
                                <li key={attempt.id} className="px-5 sm:px-6 py-4 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-500 shrink-0">
                                        <FilePen className="w-5 h-5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold text-gray-900 truncate">{attempt.title}</p>
                                        <p className="text-xs text-gray-500">
                                            {attempt.exam_type.toUpperCase()} · {getAttemptTaskLabel(attempt.task_types)}
                                            {attempt.total_words > 0 && ` · ${attempt.total_words} từ`}
                                            {attempt.status === "graded" && attempt.overall_score !== null && (
                                                <span className="font-semibold text-brand-blue">
                                                    {" · "}
                                                    {formatWritingScore(attempt.exam_type, attempt.mode, attempt.overall_score, attempt.max_score)} (AI ước tính)
                                                </span>
                                            )}
                                        </p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                                            {statusMeta.label}
                                        </span>
                                        <p className="text-[11px] text-gray-400 mt-1">{formatDayLabel(attempt.updated_at)}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onOpenAttempt(attempt.id)}
                                        className="inline-flex items-center gap-1 text-sm font-semibold text-brand-blue hover:underline cursor-pointer shrink-0"
                                    >
                                        {isDraft ? "Viết tiếp" : "Xem bài"}
                                        <ArrowRight className="w-4 h-4" />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </div>
    );
};
