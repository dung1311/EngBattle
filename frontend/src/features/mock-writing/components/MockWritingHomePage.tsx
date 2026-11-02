import React, { useEffect, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Clock, FileClock, RefreshCw, Timer } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import type { QuotaDetail } from "../../profile/types";
import { WritingExamSwitch } from "../../writing-shared/components/WritingExamSwitch";
import {
    WRITING_EXAM_CARDS,
    WRITING_STATUS_META,
    formatDayLabel,
    formatTime,
    formatWritingScore,
} from "../../writing-shared/writingSharedConstants";
import type { WritingExamType } from "../../writing-shared/writingSharedTypes";
import { mockWritingApi } from "../mockWritingApi";
import { MOCK_WRITING_BANNER_TICK_MS, MOCK_WRITING_HISTORY_PAGE_SIZE } from "../mockWritingConstants";
import type { MockAttemptItem, MockAttemptListResponse, MockTestItem, MockWritingMeta } from "../mockWritingTypes";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";

interface MockWritingHomePageProps {
    meta: MockWritingMeta;
    examType: WritingExamType;
    onExamTypeChange: (examType: WritingExamType) => void;
    mockQuota: QuotaDetail | null;
    onOpenAttempt: (attemptId: string) => void;
    onQuotasChanged: () => void;
}

const CARD_CLASS = "bg-white rounded-2xl border border-gray-200 shadow-2xs";

/**
 * Mock writing home: exam switch, remaining daily mock tests, the in-progress mock test banner,
 * full tests with the learner's best score and attempt count, and paginated mock test history.
 */
export const MockWritingHomePage: React.FC<MockWritingHomePageProps> = ({
    examType,
    onExamTypeChange,
    mockQuota,
    onOpenAttempt,
    onQuotasChanged,
}) => {
    const { confirm } = useConfirmDialog();
    const examCard = WRITING_EXAM_CARDS.find((c) => c.value === examType) ?? WRITING_EXAM_CARDS[0];
    const [tests, setTests] = useState<MockTestItem[]>([]);
    const [testsError, setTestsError] = useState<string | null>(null);
    const [isTestsLoading, setIsTestsLoading] = useState(true);
    const [activeMock, setActiveMock] = useState<MockAttemptItem | null>(null);
    const [history, setHistory] = useState<MockAttemptListResponse | null>(null);
    const [historyError, setHistoryError] = useState<string | null>(null);
    const [isHistoryLoading, setIsHistoryLoading] = useState(true);
    const [historyPage, setHistoryPage] = useState(1);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [startingId, setStartingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    // Load mock tests of the exam type
    useEffect(() => {
        let isCancelled = false;
        mockWritingApi
            .getTests(examType)
            .then((data) => {
                if (isCancelled) return;
                setTests(data);
                setTestsError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setTestsError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsTestsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType]);

    // Load the learner's in-progress mock test
    useEffect(() => {
        let isCancelled = false;
        mockWritingApi
            .getActiveAttempt()
            .then((data) => {
                if (!isCancelled) setActiveMock(data);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setActionError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, []);

    // Load a page of mock test history of the exam type
    useEffect(() => {
        let isCancelled = false;
        mockWritingApi
            .getAttempts({ exam_type: examType, page: historyPage, limit: MOCK_WRITING_HISTORY_PAGE_SIZE })
            .then((data) => {
                if (isCancelled) return;
                setHistory(data);
                setHistoryError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setHistoryError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsHistoryLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType, historyPage]);

    // Refresh the remaining time of the in-progress mock test
    useEffect(() => {
        if (!activeMock?.deadline_at) return;
        const timer = window.setInterval(() => setNowMs(Date.now()), MOCK_WRITING_BANNER_TICK_MS);
        return () => window.clearInterval(timer);
    }, [activeMock?.deadline_at]);

    const selectExam = (next: WritingExamType) => {
        if (next === examType) return;
        onExamTypeChange(next);
        setIsTestsLoading(true);
        setIsHistoryLoading(true);
        setHistoryPage(1);
    };

    const changeHistoryPage = (next: number) => {
        setIsHistoryLoading(true);
        setHistoryPage(next);
    };

    const startMock = async (test: MockTestItem) => {
        const confirmed = await confirm({
            title: `Bắt đầu thi thử "${test.title}"?`,
            message: `Đồng hồ ${test.duration_minutes} phút chạy ngay, không có gợi ý, và tính 1 lượt thi thử trong ngày (không hoàn lại nếu bỏ giữa chừng).`,
            confirmText: "Bắt đầu thi",
        });
        if (!confirmed) return;
        setStartingId(test.id);
        setActionError(null);
        try {
            const attempt = await mockWritingApi.startAttempt(test.id);
            onQuotasChanged();
            onOpenAttempt(attempt.id);
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setStartingId(null);
        }
    };

    const activeRemainingMinutes = activeMock?.deadline_at
        ? Math.max(0, Math.ceil((new Date(activeMock.deadline_at).getTime() - nowMs) / 60000))
        : null;
    const totalPages = history ? Math.max(1, Math.ceil(history.total / MOCK_WRITING_HISTORY_PAGE_SIZE)) : 1;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Thi thử Writing</h1>
                </div>
                {mockQuota && (
                    <span className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-600">
                        {mockQuota.is_unlimited ? (
                            "Không giới hạn lượt thi thử"
                        ) : (
                            <>
                                Còn <b className="text-gray-900">{mockQuota.remaining}/{mockQuota.limit}</b> lượt thi thử hôm nay
                            </>
                        )}
                    </span>
                )}
            </div>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-2">
                    <span>{actionError}</span>
                    <button type="button" onClick={() => setActionError(null)} className="font-bold cursor-pointer">
                        ✕
                    </button>
                </div>
            )}

            <WritingExamSwitch value={examType} onChange={selectExam} />

            {/* In-progress mock test */}
            {activeMock && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center gap-3">
                    <Timer className="w-5 h-5 text-amber-600 shrink-0" />
                    <p className="flex-1 min-w-0 text-sm text-amber-900">
                        Đang thi dở: <b>{activeMock.title}</b> ({activeMock.exam_type.toUpperCase()})
                        {activeRemainingMinutes !== null && ` · còn ${activeRemainingMinutes} phút`}
                    </p>
                    <button
                        type="button"
                        onClick={() => onOpenAttempt(activeMock.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold cursor-pointer"
                    >
                        Tiếp tục
                        <ArrowRight className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Full tests */}
            <section className={`${CARD_CLASS} overflow-hidden`}>
                <div className="px-5 sm:px-6 py-4 border-b border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900">{examCard.fullLabel}</h2>
                </div>
                {isTestsLoading ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-sm text-gray-400">
                        <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                        Đang tải đề...
                    </div>
                ) : testsError ? (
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
                                <div className="text-right text-xs text-gray-500">
                                    {test.attempt_count === 0 ? (
                                        "Chưa thi"
                                    ) : (
                                        <>
                                            {test.best_score !== null && (
                                                <span className="font-bold text-brand-blue">
                                                    Cao nhất {formatWritingScore(test.exam_type, "mock", test.best_score, null)} ·{" "}
                                                </span>
                                            )}
                                            {test.attempt_count} lần
                                        </>
                                    )}
                                </div>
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

            {/* Mock test history */}
            <section className={`${CARD_CLASS} overflow-hidden`}>
                <div className="px-5 sm:px-6 py-4 border-b border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900">Lịch sử thi thử</h2>
                </div>
                {isHistoryLoading ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-sm text-gray-400">
                        <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                        Đang tải lịch sử...
                    </div>
                ) : historyError ? (
                    <p className="px-6 py-6 text-sm text-rose-600">Không tải được lịch sử thi thử: {historyError}</p>
                ) : !history || history.items.length === 0 ? (
                    <p className="px-6 py-6 text-sm text-gray-500">Bạn chưa thi thử {examCard.fullLabel} lần nào.</p>
                ) : (
                    <>
                        <ul className="divide-y divide-gray-100">
                            {history.items.map((attempt) => {
                                const statusMeta = WRITING_STATUS_META[attempt.status];
                                return (
                                    <li key={attempt.id} className="px-5 sm:px-6 py-4 flex flex-wrap items-center gap-3">
                                        <div className="w-28 shrink-0">
                                            <p className="text-sm font-semibold text-gray-900">{formatDayLabel(attempt.started_at)}</p>
                                            <p className="text-[11px] text-gray-400">{formatTime(attempt.started_at)}</p>
                                        </div>
                                        <p className="min-w-0 flex-1 text-sm font-bold text-gray-900 truncate">{attempt.title}</p>
                                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                                            {statusMeta.label}
                                        </span>
                                        <span className="w-24 text-right text-sm font-bold text-brand-blue">
                                            {attempt.status === "graded" && attempt.overall_score !== null
                                                ? formatWritingScore(attempt.exam_type, attempt.mode, attempt.overall_score, null)
                                                : "—"}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => onOpenAttempt(attempt.id)}
                                            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-blue hover:underline cursor-pointer"
                                        >
                                            {attempt.status === "in_progress" ? "Tiếp tục" : "Xem"}
                                            <ArrowRight className="w-4 h-4" />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                        {totalPages > 1 && (
                            <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-end gap-2 text-xs text-gray-500">
                                <button
                                    type="button"
                                    onClick={() => changeHistoryPage(historyPage - 1)}
                                    disabled={historyPage <= 1}
                                    className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                                    aria-label="Trang trước"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <span>
                                    Trang {historyPage}/{totalPages}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => changeHistoryPage(historyPage + 1)}
                                    disabled={historyPage >= totalPages}
                                    className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                                    aria-label="Trang sau"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        )}
                    </>
                )}
            </section>
            <p className="text-xs text-gray-400">Điểm thi thử do AI ước tính, chỉ mang tính tham khảo.</p>
        </div>
    );
};
