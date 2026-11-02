import React, { useCallback, useEffect, useState } from "react";
import {
    Sparkles,
    Search,
    Filter,
    Eye,
    Trash2,
    UploadCloud,
    DownloadCloud,
    RefreshCw,
    AlertCircle,
    ChevronDown,
} from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminExamItem } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { roomApi } from "../../rooms/api/roomApi";
import type { RoomTopic } from "../../rooms/types";
import { EXAM_DIFFICULTY_OPTIONS, getDifficultyMeta } from "../../rooms/constants/difficulty";
import { getTopicDisplayName } from "../../rooms/constants/topics";
import {
    ADMIN_EXAM_PAGE_SIZE,
    DEFAULT_EXAM_SOURCE_FILTER,
    EXAM_SOURCE_FILTER_OPTIONS,
    EXAM_SOURCE_LABELS,
} from "../examConstants";
import { AdminExamGenerator } from "./AdminExamGenerator";
import { AdminExamDetailModal } from "./AdminExamDetailModal";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../constants/search";

/**
 * Returns the reason an exam cannot be deleted, or null when deletion is allowed.
 *
 * @param exam - Exam table item
 * @returns Vietnamese explanation or null
 */
const getDeleteBlockReason = (exam: AdminExamItem): string | null => {
    if (exam.is_published) {
        return "Đề đang được publish. Vui lòng unpublish trước khi xóa.";
    }
    if (exam.room_count > 0) {
        return `Đề đã được dùng trong ${exam.room_count} phòng nên không thể xóa.`;
    }
    return null;
};

/**
 * Admin exam management tab: filterable exam table with publish, delete and detail actions,
 * plus the AI exam generator.
 */
export const AdminExamStudioTab: React.FC = () => {
    const { confirm } = useConfirmDialog();
    // Table data states
    const [exams, setExams] = useState<AdminExamItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    // Filter states
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [difficultyFilter, setDifficultyFilter] = useState("all");
    const [topicFilter, setTopicFilter] = useState("all");
    const [publishFilter, setPublishFilter] = useState("all");
    const [sourceFilter, setSourceFilter] = useState(DEFAULT_EXAM_SOURCE_FILTER);

    // Topic options states
    const [topics, setTopics] = useState<RoomTopic[]>([]);
    const [topicsError, setTopicsError] = useState<string | null>(null);

    // Action & UI states
    const [pendingExamId, setPendingExamId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [detailExamId, setDetailExamId] = useState<string | null>(null);
    const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);

    const totalPages = Math.max(1, Math.ceil(total / ADMIN_EXAM_PAGE_SIZE));

    const fetchTopics = useCallback(() => {
        roomApi
            .getTopics()
            .then((data) => {
                setTopics(data);
                setTopicsError(null);
            })
            .catch((err) => {
                setTopics([]);
                setTopicsError(getErrorMessage(err));
            });
    }, []);

    // Fetch topic filter options on mount
    useEffect(() => {
        fetchTopics();
    }, [fetchTopics]);

    // Fetch exam list whenever pagination, filters or reload key change
    useEffect(() => {
        let isCancelled = false;
        const sourceOption = EXAM_SOURCE_FILTER_OPTIONS.find((o) => o.value === sourceFilter);
        adminApi
            .getExams({
                page,
                limit: ADMIN_EXAM_PAGE_SIZE,
                search: appliedSearch.trim() || undefined,
                difficulty: difficultyFilter !== "all" ? difficultyFilter : undefined,
                topic: topicFilter !== "all" ? topicFilter : undefined,
                is_published: publishFilter === "all" ? undefined : publishFilter === "published",
                source: sourceOption?.sources,
            })
            .then((res) => {
                if (isCancelled) return;
                setExams(res.items);
                setTotal(res.total);
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setExams([]);
                setTotal(0);
                setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) {
                    setIsLoading(false);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, [page, appliedSearch, difficultyFilter, topicFilter, publishFilter, sourceFilter, reloadKey]);

    const reloadExams = () => {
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

    const changePage = (nextPage: number) => {
        setPage(nextPage);
        setIsLoading(true);
    };

    const hasCustomFilters =
        appliedSearch !== "" ||
        difficultyFilter !== "all" ||
        topicFilter !== "all" ||
        publishFilter !== "all" ||
        sourceFilter !== DEFAULT_EXAM_SOURCE_FILTER;

    const resetFilters = () => {
        searchDebounce.cancel();
        applyFilterChange(() => {
            setSearchInput("");
            setAppliedSearch("");
            setDifficultyFilter("all");
            setTopicFilter("all");
            setPublishFilter("all");
            setSourceFilter(DEFAULT_EXAM_SOURCE_FILTER);
        });
    };

    const handleTogglePublish = async (exam: AdminExamItem) => {
        const nextState = !exam.is_published;
        const confirmed = await confirm(
            nextState
                ? {
                    title: "Publish đề?",
                    message: `Đề "${exam.title}" sẽ được dùng khi người chơi tạo phòng.`,
                    confirmText: "Publish",
                }
                : {
                    title: "Unpublish đề?",
                    message: `Phòng tạo mới sẽ không dùng đề "${exam.title}" nữa (phòng cũ không bị ảnh hưởng).`,
                    confirmText: "Unpublish",
                    tone: "danger",
                }
        );
        if (!confirmed) return;

        setPendingExamId(exam.id);
        setActionError(null);
        try {
            await adminApi.updateExamPublish(exam.id, nextState);
            reloadExams();
            fetchTopics();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingExamId(null);
        }
    };

    const handleDelete = async (exam: AdminExamItem) => {
        const confirmed = await confirm({
            title: "Xóa vĩnh viễn đề?",
            message: `Đề "${exam.title}" sẽ bị xóa vĩnh viễn. Thao tác này không thể hoàn tác.`,
            confirmText: "Xóa đề",
            tone: "danger",
        });
        if (!confirmed) return;

        setPendingExamId(exam.id);
        setActionError(null);
        try {
            await adminApi.deleteExam(exam.id);
            if (exams.length === 1 && page > 1) {
                changePage(page - 1);
            } else {
                reloadExams();
            }
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingExamId(null);
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="bg-linear-to-r from-blue-600 to-indigo-700 rounded-xl p-6 text-white shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-white/10 backdrop-blur-xs">
                        <Sparkles className="w-5 h-5 text-yellow-300" />
                    </div>
                    <div>
                        <h2 className="text-base font-bold">Quản lý & Sáng tác Đề thi</h2>
                        <p className="text-xs text-blue-100">
                            Duyệt, publish và biên soạn đề thi dịch thuật bằng Google Gemini
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setIsGeneratorOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-blue-700 hover:bg-blue-50 text-xs font-bold shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
                >
                    <Sparkles className="w-4 h-4" />
                    <span>Tạo đề thi mới bằng AI</span>
                    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isGeneratorOpen ? "rotate-180" : ""}`} />
                </button>
            </div>

            {/* AI Generator (collapsible) */}
            {isGeneratorOpen && <AdminExamGenerator onExamSaved={reloadExams} />}

            {/* Toolbar: search & filters */}
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={searchInput}
                            onChange={(e) => {
                                setSearchInput(e.target.value);
                                searchDebounce.schedule(e.target.value);
                            }}
                            placeholder="Tìm kiếm theo tiêu đề đề thi..."
                            className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-600">
                    <span className="font-semibold flex items-center gap-1 text-gray-500">
                        <Filter className="w-3.5 h-3.5" /> Bộ lọc:
                    </span>

                    <Dropdown
                        size="sm"
                        value={difficultyFilter}
                        options={[
                            { value: "all", label: "Mức độ: Tất cả" },
                            ...EXAM_DIFFICULTY_OPTIONS.map((opt) => ({ value: opt.value, label: `Mức độ: ${opt.label}` })),
                        ]}
                        onChange={(next) => applyFilterChange(() => setDifficultyFilter(next))}
                        ariaLabel="Lọc theo mức độ"
                    />

                    <Dropdown
                        size="sm"
                        value={topicFilter}
                        options={[
                            { value: "all", label: "Chủ đề: Tất cả" },
                            ...topics.map((t) => ({ value: t.topic, label: `Chủ đề: ${t.name_vi}` })),
                        ]}
                        onChange={(next) => applyFilterChange(() => setTopicFilter(next))}
                        disabled={topicsError !== null}
                        ariaLabel="Lọc theo chủ đề"
                    />
                    {topicsError && (
                        <span className="inline-flex items-center gap-1.5 text-rose-600">
                            <span>Không tải được chủ đề.</span>
                            <button
                                type="button"
                                onClick={fetchTopics}
                                className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
                            >
                                <RefreshCw className="w-3 h-3" />
                                Thử lại
                            </button>
                        </span>
                    )}

                    <Dropdown
                        size="sm"
                        value={publishFilter}
                        options={[
                            { value: "all", label: "Trạng thái: Tất cả" },
                            { value: "published", label: "Đã publish" },
                            { value: "draft", label: "Bản nháp" },
                        ]}
                        onChange={(next) => applyFilterChange(() => setPublishFilter(next))}
                        ariaLabel="Lọc theo trạng thái"
                    />

                    <Dropdown
                        size="sm"
                        value={sourceFilter}
                        options={EXAM_SOURCE_FILTER_OPTIONS}
                        onChange={(next) => applyFilterChange(() => setSourceFilter(next))}
                        ariaLabel="Lọc theo nguồn đề"
                    />

                    {hasCustomFilters && (
                        <button
                            type="button"
                            onClick={resetFilters}
                            className="text-blue-600 hover:underline text-xs ml-2 cursor-pointer font-medium"
                        >
                            Đặt lại bộ lọc
                        </button>
                    )}

                    <div className="ml-auto text-xs text-gray-500 font-medium">
                        Tổng cộng: <span className="font-bold text-gray-900">{total}</span> đề thi
                    </div>
                </div>
            </div>

            {/* Action error banner */}
            {actionError && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start justify-between gap-2.5 shadow-xs">
                    <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                        <span>{actionError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setActionError(null)}
                        className="text-rose-500 hover:text-rose-700 font-bold cursor-pointer"
                    >
                        ×
                    </button>
                </div>
            )}

            {/* Exam table */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                            <tr>
                                <th className="py-3.5 px-6">Tiêu đề</th>
                                <th className="py-3.5 px-4">Mức độ</th>
                                <th className="py-3.5 px-4">Chủ đề</th>
                                <th className="py-3.5 px-4">Số câu</th>
                                <th className="py-3.5 px-4">Nguồn</th>
                                <th className="py-3.5 px-4">Trạng thái</th>
                                <th className="py-3.5 px-4">Số phòng</th>
                                <th className="py-3.5 px-4">Ngày tạo</th>
                                <th className="py-3.5 px-6 text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={9} className="py-12 text-center text-gray-400">
                                        <div className="flex items-center justify-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                            <span>Đang tải danh sách đề thi...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : loadError ? (
                                <tr>
                                    <td colSpan={9} className="py-10 text-center text-rose-600">
                                        <div className="flex items-center justify-center gap-2">
                                            <span>Không tải được danh sách đề thi: {loadError}</span>
                                            <button
                                                type="button"
                                                onClick={reloadExams}
                                                className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" />
                                                Thử lại
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ) : exams.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="py-10 text-center text-gray-400">
                                        Không tìm thấy đề thi nào phù hợp với bộ lọc.
                                    </td>
                                </tr>
                            ) : (
                                exams.map((exam) => {
                                    const deleteBlockReason = getDeleteBlockReason(exam);
                                    const isPending = pendingExamId === exam.id;
                                    const diffMeta = getDifficultyMeta(exam.difficulty);
                                    return (
                                        <tr key={exam.id} className="hover:bg-gray-50/70 transition-colors">
                                            <td className="py-3.5 px-6 font-semibold text-gray-900 max-w-xs">
                                                <span className="line-clamp-2">{exam.title}</span>
                                            </td>
                                            <td className="py-3.5 px-4">
                                                <span className={`px-2 py-0.5 rounded border font-semibold ${diffMeta.badgeClass}`}>
                                                    {diffMeta.label}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-gray-700">
                                                {getTopicDisplayName(exam.topic)}
                                            </td>
                                            <td className="py-3.5 px-4 text-gray-700">{exam.sentence_count}</td>
                                            <td className="py-3.5 px-4 text-gray-700">
                                                {EXAM_SOURCE_LABELS[exam.source]}
                                            </td>
                                            <td className="py-3.5 px-4">
                                                <span
                                                    className={`px-2 py-0.5 rounded border font-semibold ${exam.is_published
                                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                        : "bg-amber-50 text-amber-700 border-amber-200"
                                                        }`}
                                                >
                                                    {exam.is_published ? "Đã publish" : "Bản nháp"}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-gray-700">{exam.room_count}</td>
                                            <td className="py-3.5 px-4 text-gray-500 text-[11px]">
                                                {exam.created_at
                                                    ? new Date(exam.created_at).toLocaleDateString("vi-VN")
                                                    : "--"}
                                            </td>
                                            <td className="py-3.5 px-6">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setDetailExamId(exam.id)}
                                                        className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                                                        title="Xem chi tiết"
                                                    >
                                                        <Eye className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleTogglePublish(exam)}
                                                        disabled={isPending}
                                                        className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${exam.is_published
                                                            ? "border-amber-200 text-amber-700 hover:bg-amber-50"
                                                            : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                                            }`}
                                                        title={exam.is_published ? "Unpublish" : "Publish"}
                                                    >
                                                        {exam.is_published ? (
                                                            <DownloadCloud className="w-4 h-4" />
                                                        ) : (
                                                            <UploadCloud className="w-4 h-4" />
                                                        )}
                                                    </button>
                                                    <span title={deleteBlockReason ?? "Xóa đề"}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDelete(exam)}
                                                            disabled={isPending || deleteBlockReason !== null}
                                                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </span>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="p-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <div>
                            Trang {page} / {totalPages} (Tổng số {total} đề thi)
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => changePage(Math.max(1, page - 1))}
                                disabled={page <= 1}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang trước
                            </button>
                            <button
                                type="button"
                                onClick={() => changePage(Math.min(totalPages, page + 1))}
                                disabled={page >= totalPages}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang sau
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Exam Detail Modal */}
            <AdminExamDetailModal examId={detailExamId} onClose={() => setDetailExamId(null)} />
        </div>
    );
};
