import React, { useEffect, useState } from "react";
import { AlertTriangle, FileText, Mail, RefreshCw, Search, X } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import { ADMIN_WRITING_PAGE_SIZE, getTaskTypeMeta } from "../writingConstants";
import type { AdminWritingPromptItem, WritingExamType, WritingTaskType, WritingTopicItem } from "../writingTypes";
import { Dropdown } from "../../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../../constants/search";

interface WritingPromptPickerProps {
    examType: WritingExamType;
    taskType: WritingTaskType;
    slotLabel: string;
    excludedPromptIds: string[];
    onSelect: (prompt: AdminWritingPromptItem) => void;
    onClose: () => void;
}

/**
 * Modal listing published prompts of one task type to assign to a mock test slot.
 */
export const WritingPromptPicker: React.FC<WritingPromptPickerProps> = ({
    examType,
    taskType,
    slotLabel,
    excludedPromptIds,
    onSelect,
    onClose,
}) => {
    const [prompts, setPrompts] = useState<AdminWritingPromptItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [topicFilter, setTopicFilter] = useState("all");
    const [topics, setTopics] = useState<WritingTopicItem[]>([]);

    const totalPages = Math.max(1, Math.ceil(total / ADMIN_WRITING_PAGE_SIZE));

    // Fetch topic filter options of the exam type
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getTopics(examType)
            .then((data) => {
                if (!isCancelled) setTopics(data);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLoadError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [examType]);

    // Fetch published prompts of the slot task type
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getPrompts({
                page,
                limit: ADMIN_WRITING_PAGE_SIZE,
                exam_type: examType,
                task_type: taskType,
                is_published: true,
                topic_id: topicFilter !== "all" ? topicFilter : undefined,
                search: appliedSearch.trim() || undefined,
            })
            .then((res) => {
                if (isCancelled) return;
                setPrompts(res.items);
                setTotal(res.total);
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
    }, [examType, taskType, page, topicFilter, appliedSearch, reloadKey]);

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

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
            <div
                className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
                    <div>
                        <h3 className="text-sm font-bold text-gray-900">Chọn câu cho {slotLabel}</h3>
                        <p className="text-[11px] text-gray-500">{getTaskTypeMeta(taskType).label} · chỉ hiện câu đã publish</p>
                    </div>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 cursor-pointer">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center gap-2">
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
                        value={topicFilter}
                        options={[{ value: "all", label: "Chủ đề: Tất cả" }, ...topics.map((t) => ({ value: t.id, label: t.name }))]}
                        onChange={(next) => applyFilterChange(() => setTopicFilter(next))}
                        ariaLabel="Lọc theo chủ đề"
                    />
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
                    {isLoading ? (
                        <div className="py-10 flex items-center justify-center gap-2 text-xs text-gray-400">
                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                            Đang tải câu hỏi...
                        </div>
                    ) : loadError ? (
                        <div className="py-10 text-center text-xs text-rose-600">
                            Không tải được câu hỏi: {loadError}{" "}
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
                    ) : prompts.length === 0 ? (
                        <div className="py-10 text-center text-xs text-gray-400">
                            Không có câu đã publish nào thuộc dạng này.
                        </div>
                    ) : (
                        prompts.map((prompt) => {
                            const isExcluded = excludedPromptIds.includes(prompt.id);
                            return (
                                <button
                                    key={prompt.id}
                                    type="button"
                                    disabled={isExcluded}
                                    onClick={() => onSelect(prompt)}
                                    className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-blue-50/60 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {prompt.image_url ? (
                                        <img src={prompt.image_url} alt="" className="w-14 h-10 rounded-md object-cover border border-gray-200 shrink-0" />
                                    ) : (
                                        <div className="w-14 h-10 rounded-md bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400 shrink-0">
                                            {prompt.task_type === "toeic_email" ? <Mail className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                                        </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-gray-900 truncate">{prompt.title}</p>
                                        <p className="text-[11px] text-gray-500">
                                            {prompt.topic.name} · Band: {prompt.complete_levels.join(", ")}
                                        </p>
                                    </div>
                                    {isExcluded ? (
                                        <span className="text-[11px] font-semibold text-gray-500 shrink-0">Đã có trong đề</span>
                                    ) : (
                                        prompt.test_count > 0 && (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 shrink-0">
                                                <AlertTriangle className="w-3.5 h-3.5" />
                                                Dùng trong {prompt.test_count} đề
                                            </span>
                                        )
                                    )}
                                </button>
                            );
                        })
                    )}
                </div>

                {totalPages > 1 && (
                    <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <span>
                            Trang {page} / {totalPages}
                        </span>
                        <div className="flex gap-1.5">
                            <button
                                type="button"
                                onClick={() => changePage(Math.max(1, page - 1))}
                                disabled={page <= 1}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang trước
                            </button>
                            <button
                                type="button"
                                onClick={() => changePage(Math.min(totalPages, page + 1))}
                                disabled={page >= totalPages}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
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
