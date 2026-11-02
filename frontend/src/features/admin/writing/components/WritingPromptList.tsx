import React, { useEffect, useState } from "react";
import { FileText, Filter, Mail, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import {
    ADMIN_WRITING_PAGE_SIZE,
    WRITING_PUBLISH_FIELD_LABELS,
    getTaskTypeMeta,
    getTaskTypesOfExam,
} from "../writingConstants";
import type { AdminWritingPromptItem, WritingExamType, WritingTaskType, WritingTopicItem } from "../writingTypes";
import { useConfirmDialog } from "../../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../../constants/search";

interface WritingPromptListProps {
    examType: WritingExamType;
    onCreate: () => void;
    onEdit: (promptId: string) => void;
}


/**
 * Status badge of a prompt: published, ready to publish, or missing content.
 */
const PromptStatusBadge: React.FC<{ prompt: AdminWritingPromptItem }> = ({ prompt }) => {
    if (prompt.is_published) {
        return <span className="px-2 py-0.5 rounded border font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">Đã publish</span>;
    }
    if (prompt.missing_publish_fields.length === 0) {
        return <span className="px-2 py-0.5 rounded border font-semibold bg-blue-50 text-blue-700 border-blue-200">Sẵn sàng</span>;
    }
    const missingLabels = prompt.missing_publish_fields.map((f) => WRITING_PUBLISH_FIELD_LABELS[f]).join(", ");
    return (
        <span
            title={`Còn thiếu: ${missingLabels}`}
            className="px-2 py-0.5 rounded border font-semibold bg-amber-50 text-amber-700 border-amber-200 cursor-help"
        >
            Thiếu {prompt.missing_publish_fields.length}
        </span>
    );
};

/**
 * Prompt bank table of one exam type with task-type chips, filters, inline publish toggle and pagination.
 */
export const WritingPromptList: React.FC<WritingPromptListProps> = ({ examType, onCreate, onEdit }) => {
    const { confirm } = useConfirmDialog();
    const [prompts, setPrompts] = useState<AdminWritingPromptItem[]>([]);
    const [total, setTotal] = useState(0);
    const [taskTypeCounts, setTaskTypeCounts] = useState<Partial<Record<WritingTaskType, number>>>({});
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);

    const [taskTypeFilter, setTaskTypeFilter] = useState<WritingTaskType | "all">("all");
    const [topicFilter, setTopicFilter] = useState("all");
    const [publishFilter, setPublishFilter] = useState("all");
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");

    const [topics, setTopics] = useState<WritingTopicItem[]>([]);
    const [topicsError, setTopicsError] = useState<string | null>(null);
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const totalPages = Math.max(1, Math.ceil(total / ADMIN_WRITING_PAGE_SIZE));
    const allCount = Object.values(taskTypeCounts).reduce((sum, n) => sum + (n ?? 0), 0);

    // Fetch topic filter options of the exam type
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getTopics(examType)
            .then((data) => {
                if (isCancelled) return;
                setTopics(data);
                setTopicsError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setTopics([]);
                setTopicsError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [examType]);

    // Fetch prompts whenever pagination, filters or reload key change
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getPrompts({
                page,
                limit: ADMIN_WRITING_PAGE_SIZE,
                exam_type: examType,
                task_type: taskTypeFilter !== "all" ? taskTypeFilter : undefined,
                topic_id: topicFilter !== "all" ? topicFilter : undefined,
                is_published: publishFilter === "all" ? undefined : publishFilter === "published",
                search: appliedSearch.trim() || undefined,
            })
            .then((res) => {
                if (isCancelled) return;
                setPrompts(res.items);
                setTotal(res.total);
                setTaskTypeCounts(res.task_type_counts);
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setPrompts([]);
                setTotal(0);
                setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType, page, taskTypeFilter, topicFilter, publishFilter, appliedSearch, reloadKey]);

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

    const handleTogglePublish = async (prompt: AdminWritingPromptItem) => {
        setPendingId(prompt.id);
        setActionError(null);
        try {
            await writingAdminApi.setPromptPublished(prompt.id, !prompt.is_published);
            reload();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingId(null);
        }
    };

    const handleDelete = async (prompt: AdminWritingPromptItem) => {
        const confirmed = await confirm({
            title: "Xóa câu hỏi?",
            message: `Câu hỏi "${prompt.title}" sẽ bị ẩn khỏi ngân hàng (xóa mềm), lịch sử bài làm cũ vẫn được giữ.`,
            confirmText: "Xóa câu hỏi",
            tone: "danger",
        });
        if (!confirmed) return;
        setPendingId(prompt.id);
        setActionError(null);
        try {
            await writingAdminApi.deletePrompt(prompt.id);
            if (prompts.length === 1 && page > 1) {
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

    const chipClass = (isActive: boolean) =>
        `px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${isActive
            ? "bg-blue-600 border-blue-600 text-white"
            : "bg-white border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-700"
        }`;

    return (
        <div className="space-y-4">
            {/* Task type chips */}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => applyFilterChange(() => setTaskTypeFilter("all"))} className={chipClass(taskTypeFilter === "all")}>
                    Tất cả ({allCount})
                </button>
                {getTaskTypesOfExam(examType).map((t) => (
                    <button
                        key={t.value}
                        type="button"
                        onClick={() => applyFilterChange(() => setTaskTypeFilter(t.value))}
                        className={chipClass(taskTypeFilter === t.value)}
                    >
                        {t.shortLabel} ({taskTypeCounts[t.value] ?? 0})
                    </button>
                ))}
                <button
                    type="button"
                    onClick={onCreate}
                    className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                    <Plus className="w-4 h-4" />
                    Tạo câu hỏi
                </button>
            </div>

            {/* Search & filters */}
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            value={searchInput}
                            onChange={(e) => {
                                setSearchInput(e.target.value);
                                searchDebounce.schedule(e.target.value);
                            }}
                            placeholder="Tìm theo tiêu đề..."
                            className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-600">
                    <span className="font-semibold flex items-center gap-1 text-gray-500">
                        <Filter className="w-3.5 h-3.5" /> Bộ lọc:
                    </span>
                    <Dropdown
                        size="sm"
                        value={topicFilter}
                        options={[{ value: "all", label: "Chủ đề: Tất cả" }, ...topics.map((t) => ({ value: t.id, label: t.name }))]}
                        onChange={(next) => applyFilterChange(() => setTopicFilter(next))}
                        ariaLabel="Lọc theo chủ đề"
                    />
                    {topicsError && <span className="text-rose-600">Không tải được chủ đề</span>}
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
                    <div className="ml-auto text-gray-500 font-medium">
                        Tổng cộng: <span className="font-bold text-gray-900">{total}</span> câu hỏi
                    </div>
                </div>
            </div>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
                    <span>{actionError}</span>
                    <button type="button" onClick={() => setActionError(null)} className="font-bold cursor-pointer">
                        ✕
                    </button>
                </div>
            )}

            {/* Prompt table */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                            <tr>
                                <th className="py-3.5 px-4 w-20">Ảnh</th>
                                <th className="py-3.5 px-4">Câu hỏi</th>
                                <th className="py-3.5 px-4">Chủ đề</th>
                                <th className="py-3.5 px-4">Band hoàn chỉnh</th>
                                <th className="py-3.5 px-4">Trạng thái</th>
                                <th className="py-3.5 px-4">Publish</th>
                                <th className="py-3.5 px-4 text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={7} className="py-12 text-center text-gray-400">
                                        <span className="inline-flex items-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                            Đang tải câu hỏi...
                                        </span>
                                    </td>
                                </tr>
                            ) : loadError ? (
                                <tr>
                                    <td colSpan={7} className="py-10 text-center text-rose-600">
                                        Không tải được danh sách: {loadError}{" "}
                                        <button type="button" onClick={reload} className="font-bold underline cursor-pointer">
                                            Thử lại
                                        </button>
                                    </td>
                                </tr>
                            ) : prompts.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="py-10 text-center text-gray-400">
                                        Chưa có câu hỏi nào phù hợp.
                                    </td>
                                </tr>
                            ) : (
                                prompts.map((prompt) => {
                                    const taskMeta = getTaskTypeMeta(prompt.task_type);
                                    const isPending = pendingId === prompt.id;
                                    const isPublishBlocked = !prompt.is_published && prompt.missing_publish_fields.length > 0;
                                    return (
                                        <tr key={prompt.id} className="hover:bg-gray-50/70 transition-colors">
                                            <td className="py-3 px-4">
                                                {prompt.image_url ? (
                                                    <img src={prompt.image_url} alt="" className="w-14 h-10 rounded-md object-cover border border-gray-200" />
                                                ) : (
                                                    <div className="w-14 h-10 rounded-md bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400">
                                                        {prompt.task_type === "toeic_email" ? <Mail className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 max-w-xs">
                                                <button
                                                    type="button"
                                                    onClick={() => onEdit(prompt.id)}
                                                    className="font-semibold text-gray-900 hover:text-blue-700 text-left line-clamp-2 cursor-pointer"
                                                >
                                                    {prompt.title}
                                                </button>
                                                <span className="text-[11px] text-gray-400">
                                                    {taskMeta.shortLabel}
                                                    {prompt.test_count > 0 && ` · Dùng trong ${prompt.test_count} đề thi thử`}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 text-gray-700">{prompt.topic.name}</td>
                                            <td className="py-3 px-4">
                                                {prompt.complete_levels.length > 0 ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {prompt.complete_levels.map((level) => (
                                                            <span key={level} className="px-1.5 py-0.5 rounded border font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
                                                                {level}
                                                            </span>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <span className="text-gray-400">Chưa có</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                <PromptStatusBadge prompt={prompt} />
                                            </td>
                                            <td className="py-3 px-4">
                                                <span title={isPublishBlocked ? "Hoàn thành nội dung còn thiếu để publish" : undefined}>
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-checked={prompt.is_published}
                                                        onClick={() => void handleTogglePublish(prompt)}
                                                        disabled={isPending || isPublishBlocked}
                                                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${prompt.is_published ? "bg-emerald-500" : "bg-gray-300"
                                                            }`}
                                                    >
                                                        <span
                                                            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${prompt.is_published ? "translate-x-4.5" : "translate-x-0.5"
                                                                }`}
                                                        />
                                                    </button>
                                                </span>
                                            </td>
                                            <td className="py-3 px-4">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => onEdit(prompt.id)}
                                                        className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                                                        title="Sửa"
                                                    >
                                                        <Pencil className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleDelete(prompt)}
                                                        disabled={isPending}
                                                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                                                        title="Xóa"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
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
