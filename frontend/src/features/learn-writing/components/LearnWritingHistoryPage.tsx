import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, FileClock, NotebookPen, Plus, RefreshCw, Search } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import {
    WRITING_EXAM_CARDS,
    WRITING_STATUS_META,
    formatDayLabel,
    formatTime,
    formatWritingScore,
    getAttemptTaskLabel,
} from "../../writing-shared/writingSharedConstants";
import type { WritingAttemptStatus, WritingExamType } from "../../writing-shared/writingSharedTypes";
import { learnWritingApi } from "../learnWritingApi";
import { LEARN_WRITING_DATE_RANGE_OPTIONS, LEARN_WRITING_HISTORY_PAGE_SIZE } from "../learnWritingConstants";
import type { LearnAttemptItem, LearnAttemptListResponse } from "../learnWritingTypes";
import { Dropdown } from "../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../constants/search";

interface LearnWritingHistoryPageProps {
    onOpenAttempt: (attemptId: string) => void;
    onBack: () => void;
    onNewPractice: () => void;
}

/**
 * Returns the ISO lower bound of a relative date range.
 *
 * @param days - Number of days back from now, or null for no bound
 * @returns ISO timestamp, or undefined for no bound
 */
const getDateFrom = (days: number | null): string | undefined => {
    if (days === null) return undefined;
    return new Date(Date.now() - days * 86400000).toISOString();
};

/**
 * Builds the time-range text of an attempt row.
 *
 * @param attempt - Attempt summary
 * @returns Start time, with submit time and duration when submitted
 */
const getTimeRange = (attempt: LearnAttemptItem): { range: string; detail: string } => {
    if (!attempt.submitted_at) {
        return { range: formatTime(attempt.started_at), detail: `Cập nhật ${formatTime(attempt.updated_at)}` };
    }
    const minutes = Math.max(1, Math.round((new Date(attempt.submitted_at).getTime() - new Date(attempt.started_at).getTime()) / 60000));
    return {
        range: `${formatTime(attempt.started_at)} – ${formatTime(attempt.submitted_at)}`,
        detail: `${minutes} phút làm bài`,
    };
};

/**
 * Learner practice history: practice count, filters and practice attempts grouped by start day.
 */
export const LearnWritingHistoryPage: React.FC<LearnWritingHistoryPageProps> = ({ onOpenAttempt, onBack, onNewPractice }) => {
    const [data, setData] = useState<LearnAttemptListResponse | null>(null);
    const [items, setItems] = useState<LearnAttemptItem[]>([]);
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [examFilter, setExamFilter] = useState<WritingExamType | "all">("all");
    const [statusFilter, setStatusFilter] = useState<WritingAttemptStatus | "all">("all");
    const [rangeFilter, setRangeFilter] = useState(LEARN_WRITING_DATE_RANGE_OPTIONS[0].value);
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");

    // Load a page of attempts; page 1 replaces the list, later pages append
    useEffect(() => {
        let isCancelled = false;
        const range = LEARN_WRITING_DATE_RANGE_OPTIONS.find((o) => o.value === rangeFilter);
        learnWritingApi
            .getAttempts({
                exam_type: examFilter !== "all" ? examFilter : undefined,
                status: statusFilter !== "all" ? statusFilter : undefined,
                date_from: getDateFrom(range?.days ?? null),
                search: appliedSearch.trim() || undefined,
                page,
                limit: LEARN_WRITING_HISTORY_PAGE_SIZE,
            })
            .then((res) => {
                if (isCancelled) return;
                setData(res);
                setItems((prev) => (page === 1 ? res.items : [...prev, ...res.items]));
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examFilter, statusFilter, rangeFilter, appliedSearch, page, reloadKey]);

    const applyFilterChange = (apply: () => void) => {
        apply();
        setPage(1);
        setIsLoading(true);
    };

    const searchDebounce = useDebouncedCallback((value: string) => {
        if (value.trim() === appliedSearch.trim()) return;
        applyFilterChange(() => setAppliedSearch(value));
    }, SEARCH_DEBOUNCE_MS);

    const groups = useMemo(() => {
        const result: Array<{ label: string; items: LearnAttemptItem[] }> = [];
        items.forEach((item) => {
            const label = formatDayLabel(item.started_at);
            const last = result[result.length - 1];
            if (last && last.label === label) {
                last.items.push(item);
            } else {
                result.push({ label, items: [item] });
            }
        });
        return result;
    }, [items]);

    const hasMore = data !== null && items.length < data.total;

    return (
        <div className="space-y-6">
            <div className="space-y-3">
                <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 cursor-pointer"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Học Writing
                </button>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">Các câu đã làm</h1>
                    </div>
                    <button
                        type="button"
                        onClick={onNewPractice}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs cursor-pointer"
                    >
                        <Plus className="w-4 h-4" />
                        Luyện bài mới
                    </button>
                </div>
            </div>

            {data && (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs px-5 py-4 flex flex-wrap gap-6 text-sm text-gray-600">
                    <span className="inline-flex items-center gap-2">
                        <NotebookPen className="w-5 h-5 text-gray-400" />
                        <b className="text-xl text-gray-900">{data.total}</b> phiên học tập
                    </span>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-56">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                        value={searchInput}
                        onChange={(e) => {
                            setSearchInput(e.target.value);
                            searchDebounce.schedule(e.target.value);
                        }}
                        placeholder="Tìm theo tên đề bài..."
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-brand-blue/30"
                    />
                </div>
                <Dropdown<WritingExamType | "all">
                    value={examFilter}
                    options={[{ value: "all", label: "Tất cả kỳ thi" }, ...WRITING_EXAM_CARDS.map((c) => ({ value: c.value, label: c.fullLabel }))]}
                    onChange={(next) => applyFilterChange(() => setExamFilter(next))}
                    ariaLabel="Lọc theo kỳ thi"
                />
                <Dropdown<WritingAttemptStatus | "all">
                    value={statusFilter}
                    options={[
                        { value: "all", label: "Tất cả trạng thái" },
                        ...(Object.keys(WRITING_STATUS_META) as WritingAttemptStatus[]).map((s) => ({ value: s, label: WRITING_STATUS_META[s].label })),
                    ]}
                    onChange={(next) => applyFilterChange(() => setStatusFilter(next))}
                    ariaLabel="Lọc theo trạng thái"
                />
                <Dropdown
                    value={rangeFilter}
                    options={LEARN_WRITING_DATE_RANGE_OPTIONS}
                    onChange={(next) => applyFilterChange(() => setRangeFilter(next))}
                    ariaLabel="Lọc theo khoảng thời gian"
                />
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs overflow-hidden">
                {isLoading && page === 1 ? (
                    <div className="py-16 flex items-center justify-center gap-2 text-sm text-gray-400">
                        <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                        Đang tải lịch sử...
                    </div>
                ) : loadError && items.length === 0 ? (
                    <div className="py-10 text-center text-sm text-rose-600">
                        Không tải được lịch sử: {loadError}{" "}
                        <button
                            type="button"
                            onClick={() => {
                                setIsLoading(true);
                                setReloadKey((k) => k + 1);
                            }}
                            className="font-bold underline cursor-pointer"
                        >
                            Thử lại
                        </button>
                    </div>
                ) : items.length === 0 ? (
                    <div className="py-16 text-center text-sm text-gray-500">Chưa có phiên nào trong khoảng thời gian này.</div>
                ) : (
                    <>
                        {groups.map((group) => (
                            <div key={group.label}>
                                <div className="px-5 py-2.5 bg-gray-50 border-y border-gray-100 text-xs font-semibold text-gray-500">{group.label}</div>
                                <ul className="divide-y divide-gray-100">
                                    {group.items.map((attempt) => {
                                        const time = getTimeRange(attempt);
                                        const statusMeta = WRITING_STATUS_META[attempt.status];
                                        const isDraft = attempt.status === "in_progress";
                                        return (
                                            <li key={attempt.id} className="px-5 py-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                                                <div className="md:col-span-2">
                                                    <p className="text-sm font-semibold text-gray-900">{time.range}</p>
                                                    <p className="text-[11px] text-gray-400">{time.detail}</p>
                                                </div>
                                                <div className="md:col-span-4 min-w-0">
                                                    <p className="text-sm font-bold text-gray-900 truncate">{attempt.title}</p>
                                                </div>
                                                <div className="md:col-span-2">
                                                    <p className="text-sm text-gray-700">
                                                        {attempt.exam_type.toUpperCase()} · {getAttemptTaskLabel(attempt.task_types)}
                                                    </p>
                                                    <p className="text-[11px] text-gray-400">
                                                        {attempt.target_level ? `Mục tiêu ${attempt.target_level}` : "Không tính giờ"}
                                                    </p>
                                                </div>
                                                <div className="md:col-span-2">
                                                    {attempt.status === "graded" && attempt.overall_score !== null ? (
                                                        <p className="text-sm font-bold text-brand-blue">
                                                            {formatWritingScore(attempt.exam_type, attempt.mode, attempt.overall_score, attempt.max_score)}
                                                        </p>
                                                    ) : (
                                                        <p className="text-sm text-gray-700">{attempt.total_words > 0 ? `${attempt.total_words} từ` : "—"}</p>
                                                    )}
                                                    <p className="text-[11px] text-gray-400">
                                                        {attempt.status === "graded" && attempt.total_words > 0
                                                            ? `${attempt.total_words} từ · ${statusMeta.detail}`
                                                            : statusMeta.detail}
                                                    </p>
                                                </div>
                                                <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-3">
                                                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenAttempt(attempt.id)}
                                                        className="inline-flex items-center gap-1 text-sm font-semibold text-brand-blue hover:underline cursor-pointer"
                                                    >
                                                        {isDraft ? "Viết tiếp" : "Xem lại"}
                                                        <ArrowRight className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ))}
                        <div className="px-5 py-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                            <span className="inline-flex items-center gap-1.5">
                                <FileClock className="w-4 h-4" />
                                Hiển thị {items.length} / {data?.total ?? items.length} phiên
                            </span>
                            {hasMore && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsLoading(true);
                                        setPage((p) => p + 1);
                                    }}
                                    disabled={isLoading}
                                    className="font-semibold text-brand-blue hover:underline disabled:opacity-50 cursor-pointer"
                                >
                                    {isLoading ? "Đang tải..." : "Xem thêm"}
                                </button>
                            )}
                        </div>
                    </>
                )}
            </div>
            <p className="text-xs text-gray-400">Điểm và nhận xét chỉ xuất hiện sau khi bài được AI đánh giá. Điểm AI chỉ mang tính tham khảo.</p>
        </div>
    );
};
