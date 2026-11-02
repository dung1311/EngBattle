import React, { useEffect, useState } from "react";
import { Clock, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import { ADMIN_WRITING_PAGE_SIZE } from "../writingConstants";
import type { AdminWritingTestItem, WritingExamType } from "../writingTypes";
import { useConfirmDialog } from "../../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../../constants/search";

interface WritingTestListProps {
    examType: WritingExamType;
    onCreate: () => void;
    onEdit: (testId: string) => void;
}

/**
 * Mock test table of one exam type with slot progress, inline publish toggle and soft delete.
 */
export const WritingTestList: React.FC<WritingTestListProps> = ({ examType, onCreate, onEdit }) => {
    const { confirm } = useConfirmDialog();
    const [tests, setTests] = useState<AdminWritingTestItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [publishFilter, setPublishFilter] = useState("all");
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const totalPages = Math.max(1, Math.ceil(total / ADMIN_WRITING_PAGE_SIZE));

    // Fetch tests whenever pagination, filters or reload key change
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getTests({
                page,
                limit: ADMIN_WRITING_PAGE_SIZE,
                exam_type: examType,
                is_published: publishFilter === "all" ? undefined : publishFilter === "published",
                search: appliedSearch.trim() || undefined,
            })
            .then((res) => {
                if (isCancelled) return;
                setTests(res.items);
                setTotal(res.total);
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setTests([]);
                setTotal(0);
                setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType, page, publishFilter, appliedSearch, reloadKey]);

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

    const changePage = (nextPage: number) => {
        setPage(nextPage);
        setIsLoading(true);
    };

    const handleTogglePublish = async (test: AdminWritingTestItem) => {
        if (
            test.is_published &&
            !(await confirm({
                title: "Unpublish đề?",
                message: `Người học sẽ không chọn được đề "${test.title}" để thi thử nữa.`,
                confirmText: "Unpublish",
                tone: "danger",
            }))
        ) {
            return;
        }
        setPendingId(test.id);
        setActionError(null);
        try {
            await writingAdminApi.setTestPublished(test.id, !test.is_published);
            reload();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingId(null);
        }
    };

    const handleDelete = async (test: AdminWritingTestItem) => {
        const confirmed = await confirm({
            title: "Xóa đề thi thử?",
            message: `Đề "${test.title}" sẽ bị ẩn (xóa mềm), lịch sử bài làm cũ vẫn được giữ.`,
            confirmText: "Xóa đề",
            tone: "danger",
        });
        if (!confirmed) return;
        setPendingId(test.id);
        setActionError(null);
        try {
            await writingAdminApi.deleteTest(test.id);
            if (tests.length === 1 && page > 1) {
                changePage(page - 1);
            } else {
                reload();
            }
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingId(null);
        }
    };

    return (
        <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-48">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                        value={searchInput}
                        onChange={(e) => {
                            setSearchInput(e.target.value);
                            searchDebounce.schedule(e.target.value);
                        }}
                        placeholder="Tìm theo tiêu đề..."
                        className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>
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
                <button
                    type="button"
                    onClick={onCreate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                    <Plus className="w-4 h-4" />
                    Tạo đề thi thử
                </button>
            </div>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
                    <span>{actionError}</span>
                    <button type="button" onClick={() => setActionError(null)} className="font-bold cursor-pointer">
                        ✕
                    </button>
                </div>
            )}

            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                            <tr>
                                <th className="py-3.5 px-4">Tiêu đề</th>
                                <th className="py-3.5 px-4">Tiến độ ghép</th>
                                <th className="py-3.5 px-4">Thời gian</th>
                                <th className="py-3.5 px-4">Publish</th>
                                <th className="py-3.5 px-4">Cập nhật</th>
                                <th className="py-3.5 px-4 text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-gray-400">
                                        <span className="inline-flex items-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                            Đang tải đề thi thử...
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
                            ) : tests.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-10 text-center text-gray-400">
                                        Chưa có đề thi thử nào.
                                    </td>
                                </tr>
                            ) : (
                                tests.map((test) => {
                                    const isPending = pendingId === test.id;
                                    const isComplete = test.filled_slots === test.total_slots;
                                    const isPublishBlocked = !test.is_published && !isComplete;
                                    const progress = Math.round((test.filled_slots / test.total_slots) * 100);
                                    return (
                                        <tr key={test.id} className="hover:bg-gray-50/70 transition-colors">
                                            <td className="py-3 px-4 max-w-xs">
                                                <button
                                                    type="button"
                                                    onClick={() => onEdit(test.id)}
                                                    className="font-semibold text-gray-900 hover:text-blue-700 text-left line-clamp-2 cursor-pointer"
                                                >
                                                    {test.title}
                                                </button>
                                            </td>
                                            <td className="py-3 px-4">
                                                <div className="flex items-center gap-2">
                                                    <div className="w-24 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                                                        <div
                                                            className={`h-full ${isComplete ? "bg-emerald-500" : "bg-amber-400"}`}
                                                            style={{ width: `${progress}%` }}
                                                        />
                                                    </div>
                                                    <span className="font-semibold text-gray-700">
                                                        {test.filled_slots}/{test.total_slots}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-3 px-4 text-gray-700">
                                                <span className="inline-flex items-center gap-1">
                                                    <Clock className="w-3.5 h-3.5 text-gray-400" />
                                                    {test.duration_minutes} phút
                                                </span>
                                            </td>
                                            <td className="py-3 px-4">
                                                <span title={isPublishBlocked ? "Ghép đủ câu để publish" : undefined}>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-checked={test.is_published}
                                                        onClick={() => void handleTogglePublish(test)}
                                                        disabled={isPending || isPublishBlocked}
                                                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${test.is_published ? "bg-emerald-500" : "bg-gray-300"
                                                            }`}
                                                    >
                                                        <span
                                                            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${test.is_published ? "translate-x-4.5" : "translate-x-0.5"
                                                                }`}
                                                        />
                                                    </button>
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-gray-500 text-[11px]">
                                                {new Date(test.updated_at).toLocaleDateString("vi-VN")}
                                            </td>
                                            <td className="py-3 px-4">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => onEdit(test.id)}
                                                        className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                                                        title="Sửa"
                                                    >
                                                        <Pencil className="w-4 h-4" />
                                                    </button>
                                                    <span title={test.is_published ? "Unpublish trước khi xóa" : "Xóa"}>
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleDelete(test)}
                                                            disabled={isPending || test.is_published}
                                                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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

                {totalPages > 1 && (
                    <div className="p-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <div>
                            Trang {page} / {totalPages}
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
        </div>
    );
};
