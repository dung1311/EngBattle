import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Eye, Filter, RefreshCw, Search, Settings2 } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import {
    ADMIN_WRITING_ATTEMPT_STATUS_META,
    ADMIN_WRITING_MODE_LABELS,
    ADMIN_WRITING_PAGE_SIZE,
    formatAdminWritingScore,
} from "../writingConstants";
import { useAutoDismissNotice } from "../../../../hooks/useAutoDismissNotice";
import type {
    AdminWritingAttemptCounters,
    AdminWritingAttemptItem,
    ToeicLevelRule,
    WritingAttemptMode,
    WritingAttemptStatus,
    WritingExamType,
} from "../writingTypes";
import { WritingAttemptDetailModal } from "./WritingAttemptDetailModal";
import { useConfirmDialog } from "../../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../../constants/search";

interface WritingAttemptMonitorProps {
    examType: WritingExamType;
}


/**
 * Admin monitor of learner attempts of one exam type: grading counters, filters, table, detail modal and regrading.
 */
export const WritingAttemptMonitor: React.FC<WritingAttemptMonitorProps> = ({ examType }) => {
    const { confirm } = useConfirmDialog();
    const [items, setItems] = useState<AdminWritingAttemptItem[]>([]);
    const [counters, setCounters] = useState<AdminWritingAttemptCounters | null>(null);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [statusFilter, setStatusFilter] = useState<WritingAttemptStatus | "all">("all");
    const [modeFilter, setModeFilter] = useState<WritingAttemptMode | "all">("all");
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [detailId, setDetailId] = useState<string | null>(null);
    const [isRegradingAll, setIsRegradingAll] = useState(false);
    const [notice, setNotice] = useAutoDismissNotice();
    const [actionError, setActionError] = useState<string | null>(null);
    const [rules, setRules] = useState<ToeicLevelRule[] | null>(null);
    const [isRulesOpen, setIsRulesOpen] = useState(false);
    const [rulesError, setRulesError] = useState<string | null>(null);

    const totalPages = Math.max(1, Math.ceil(total / ADMIN_WRITING_PAGE_SIZE));

    // Fetch attempts whenever filters, pagination or reload key change
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getAttempts({
                page,
                limit: ADMIN_WRITING_PAGE_SIZE,
                exam_type: examType,
                status: statusFilter !== "all" ? statusFilter : undefined,
                mode: modeFilter !== "all" ? modeFilter : undefined,
                search: appliedSearch.trim() || undefined,
            })
            .then((res) => {
                if (isCancelled) return;
                setItems(res.items);
                setTotal(res.total);
                setCounters(res.counters);
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setItems([]);
                setTotal(0);
                setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType, page, statusFilter, modeFilter, appliedSearch, reloadKey]);

    const reload = () => {
        setIsLoading(true);
        setReloadKey((k) => k + 1);
    };

    const applyFilterChange = (apply: () => void) => {
        apply();
        setPage(1);
        setIsLoading(true);
    };

    const searchDebounce = useDebouncedCallback((value: string) => {
        if (value.trim() === appliedSearch.trim()) return;
        applyFilterChange(() => setAppliedSearch(value));
    }, SEARCH_DEBOUNCE_MS);

    const regradeAllFailed = async () => {
        const confirmed = await confirm({
            title: "Chấm lại bài lỗi?",
            message: `Chấm lại tất cả ${counters?.failed ?? 0} bài chấm lỗi của ${examType.toUpperCase()}.`,
            confirmText: "Chấm lại tất cả",
        });
        if (!confirmed) return;
        setIsRegradingAll(true);
        setActionError(null);
        try {
            const res = await writingAdminApi.regradeFailedAttempts(examType);
            setNotice(`Đã đưa ${res.queued} bài vào hàng đợi chấm lại.`);
            reload();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsRegradingAll(false);
        }
    };

    const toggleRules = () => {
        const next = !isRulesOpen;
        setIsRulesOpen(next);
        if (next && rules === null) {
            writingAdminApi
                .getToeicLevelRules()
                .then((data) => {
                    setRules(data);
                    setRulesError(null);
                })
                .catch((err: unknown) => setRulesError(getErrorMessage(err)));
        }
    };

    const counterCards = counters
        ? [
            { label: "Chờ chấm", value: counters.submitted, icon: Clock, className: "text-blue-700 bg-blue-50", filter: "submitted" as const },
            { label: "Đang chấm", value: counters.grading, icon: RefreshCw, className: "text-indigo-700 bg-indigo-50", filter: "grading" as const },
            { label: "Chấm lỗi", value: counters.failed, icon: AlertTriangle, className: "text-rose-700 bg-rose-50", filter: "failed" as const },
            { label: "Đã chấm hôm nay", value: counters.graded_today, icon: CheckCircle2, className: "text-emerald-700 bg-emerald-50", filter: "graded" as const },
        ]
        : [];

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {counterCards.map((card) => (
                    <button
                        key={card.label}
                        type="button"
                        onClick={() => applyFilterChange(() => setStatusFilter(card.filter))}
                        className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 flex items-center gap-3 text-left hover:border-blue-300 cursor-pointer"
                    >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.className}`}>
                            <card.icon className="w-5 h-5" />
                        </div>
                        <div>
                            <p className="text-xl font-black text-gray-900">{card.value}</p>
                            <p className="text-[11px] text-gray-500">{card.label}</p>
                        </div>
                    </button>
                ))}
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-wrap items-center gap-2 text-xs">
                <div className="relative flex-1 min-w-56">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                        value={searchInput}
                        onChange={(e) => {
                            setSearchInput(e.target.value);
                            searchDebounce.schedule(e.target.value);
                        }}
                        placeholder="Tìm theo email người học hoặc tiêu đề..."
                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>
                <span className="font-semibold flex items-center gap-1 text-gray-500">
                    <Filter className="w-3.5 h-3.5" />
                </span>
                <Dropdown<WritingAttemptStatus | "all">
                    size="sm"
                    value={statusFilter}
                    options={[
                        { value: "all", label: "Trạng thái: Tất cả" },
                        ...(Object.keys(ADMIN_WRITING_ATTEMPT_STATUS_META) as WritingAttemptStatus[]).map((s) => ({
                            value: s,
                            label: ADMIN_WRITING_ATTEMPT_STATUS_META[s].label,
                        })),
                    ]}
                    onChange={(next) => applyFilterChange(() => setStatusFilter(next))}
                    ariaLabel="Lọc theo trạng thái"
                />
                <Dropdown<WritingAttemptMode | "all">
                    size="sm"
                    value={modeFilter}
                    options={[
                        { value: "all", label: "Chế độ: Tất cả" },
                        { value: "practice", label: ADMIN_WRITING_MODE_LABELS.practice },
                        { value: "mock", label: ADMIN_WRITING_MODE_LABELS.mock },
                    ]}
                    onChange={(next) => applyFilterChange(() => setModeFilter(next))}
                    ariaLabel="Lọc theo chế độ"
                />
                <button
                    type="button"
                    onClick={() => void regradeAllFailed()}
                    disabled={isRegradingAll || !counters || counters.failed === 0}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-40 cursor-pointer"
                >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRegradingAll ? "animate-spin" : ""}`} />
                    Chấm lại tất cả bài lỗi
                </button>
                {examType === "toeic" && (
                    <button
                        type="button"
                        onClick={toggleRules}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-gray-200 font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                        <Settings2 className="w-3.5 h-3.5" />
                        Luật quy đổi TOEIC
                    </button>
                )}
            </div>

            {isRulesOpen && (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 text-xs space-y-2">
                    <p className="text-gray-500">
                        Mức ETS theo tổng điểm thô từng phần (Q1–5 tối đa 15, Q6–7 tối đa 8, Q8 tối đa 5). Xét từ trên xuống, mức đầu tiên
                        thỏa mọi ngưỡng được chọn. Chỉ đọc · sửa qua biến môi trường <code>WRITING_TOEIC_LEVEL_RULES</code>.
                    </p>
                    {rulesError ? (
                        <p className="text-rose-600">{rulesError}</p>
                    ) : !rules ? (
                        <p className="text-gray-400">Đang tải...</p>
                    ) : (
                        <table className="w-full text-left">
                            <thead className="text-gray-500 uppercase tracking-wider">
                                <tr>
                                    <th className="py-1.5">Mức 0–200</th>
                                    <th>Q1–5 ≥</th>
                                    <th>Q6–7 ≥</th>
                                    <th>Q8 ≥</th>
                                    <th>Tổng thô ≥</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {rules.map((rule) => (
                                    <tr key={rule.min_score}>
                                        <td className="py-1.5 font-semibold">
                                            {rule.min_score === rule.max_score ? rule.min_score : `${rule.min_score}–${rule.max_score}`}
                                        </td>
                                        <td>{rule.picture_min}</td>
                                        <td>{rule.email_min}</td>
                                        <td>{rule.opinion_min}</td>
                                        <td>{rule.raw_min}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {notice && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{notice}</div>}
            {actionError && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">{actionError}</div>}

            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                            <tr>
                                <th className="py-3.5 px-4">Người học</th>
                                <th className="py-3.5 px-4">Bài</th>
                                <th className="py-3.5 px-4">Trạng thái</th>
                                <th className="py-3.5 px-4">Điểm</th>
                                <th className="py-3.5 px-4">Cập nhật</th>
                                <th className="py-3.5 px-4 text-right">Chi tiết</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-gray-400">
                                        <span className="inline-flex items-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                            Đang tải bài làm...
                                        </span>
                                    </td>
                                </tr>
                            ) : loadError ? (
                                <tr>
                                    <td colSpan={6} className="py-10 text-center text-rose-600">
                                        Không tải được danh sách: {loadError}{" "}
                                        <button type="button" onClick={reload} className="font-bold underline cursor-pointer">
                                            Thử lại
                                        </button>
                                    </td>
                                </tr>
                            ) : items.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-10 text-center text-gray-400">
                                        Chưa có bài làm nào phù hợp.
                                    </td>
                                </tr>
                            ) : (
                                items.map((item) => {
                                    const statusMeta = ADMIN_WRITING_ATTEMPT_STATUS_META[item.status];
                                    return (
                                        <tr key={item.id} className="hover:bg-gray-50/70">
                                            <td className="py-3 px-4">
                                                <p className="font-semibold text-gray-900">{item.user.display_name ?? item.user.email}</p>
                                                <p className="text-[11px] text-gray-400">{item.user.email}</p>
                                            </td>
                                            <td className="py-3 px-4 max-w-xs">
                                                <p className="font-semibold text-gray-900 truncate">{item.title}</p>
                                                <p className="text-[11px] text-gray-400">
                                                    {ADMIN_WRITING_MODE_LABELS[item.mode]} · {item.total_words} từ
                                                </p>
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className={`px-2 py-0.5 rounded border font-semibold ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
                                                {item.status === "failed" && item.evaluation_error && (
                                                    <p className="text-[11px] text-rose-500 mt-1 max-w-56 truncate" title={item.evaluation_error}>
                                                        {item.evaluation_error}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 font-semibold text-blue-700">
                                                {item.overall_score !== null
                                                    ? formatAdminWritingScore(item.exam_type, item.mode, item.overall_score, item.max_score)
                                                    : "—"}
                                            </td>
                                            <td className="py-3 px-4 text-[11px] text-gray-500">{new Date(item.updated_at).toLocaleString("vi-VN")}</td>
                                            <td className="py-3 px-4 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => setDetailId(item.id)}
                                                    className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                                                    title="Xem chi tiết"
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
                {totalPages > 1 && (
                    <div className="p-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <span>
                            Trang {page} / {totalPages} · {total} bài
                        </span>
                        <div className="flex gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setPage(Math.max(1, page - 1));
                                    setIsLoading(true);
                                }}
                                disabled={page <= 1}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang trước
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setPage(Math.min(totalPages, page + 1));
                                    setIsLoading(true);
                                }}
                                disabled={page >= totalPages}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang sau
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {detailId && <WritingAttemptDetailModal attemptId={detailId} onClose={() => setDetailId(null)} onRegraded={reload} />}
        </div>
    );
};
