import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, RefreshCw, Search } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import { writingLearnerApi } from "../writingLearnerApi";
import { WRITING_BANK_PAGE_SIZE, WRITING_EXAM_CARDS, WRITING_TASK_LABELS } from "../writingLearnerConstants";
import type { LearnerPromptItem, LearnerTopicItem, WritingExamMeta, WritingTaskType } from "../writingLearnerTypes";
import { WritingBandSelect } from "./WritingBandSelect";
import { WritingTaskIcon } from "./WritingTaskIcon";

interface WritingPromptBankPageProps {
    examMeta: WritingExamMeta;
    selectedLevel: string;
    onSelectLevel: (level: string) => void;
    onOpenAttempt: (attemptId: string) => void;
    onBack: () => void;
}

/**
 * Prompt bank of one exam type with task, topic and title filters; starts a practice attempt on a chosen prompt.
 */
export const WritingPromptBankPage: React.FC<WritingPromptBankPageProps> = ({
    examMeta,
    selectedLevel,
    onSelectLevel,
    onOpenAttempt,
    onBack,
}) => {
    const examType = examMeta.exam_type;
    const examLabel = WRITING_EXAM_CARDS.find((c) => c.value === examType)?.fullLabel;
    const [prompts, setPrompts] = useState<LearnerPromptItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [taskFilter, setTaskFilter] = useState<WritingTaskType | "all">("all");
    const [topicFilter, setTopicFilter] = useState("all");
    const [searchInput, setSearchInput] = useState("");
    const [appliedSearch, setAppliedSearch] = useState("");
    const [topics, setTopics] = useState<LearnerTopicItem[]>([]);
    const [startingId, setStartingId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const totalPages = Math.max(1, Math.ceil(total / WRITING_BANK_PAGE_SIZE));

    // Load topics of the exam type
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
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

    // Load prompts whenever filters or pagination change
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
            .getPrompts({
                exam_type: examType,
                task_type: taskFilter !== "all" ? taskFilter : undefined,
                topic_id: topicFilter !== "all" ? topicFilter : undefined,
                search: appliedSearch.trim() || undefined,
                page,
                limit: WRITING_BANK_PAGE_SIZE,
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
    }, [examType, taskFilter, topicFilter, appliedSearch, page, reloadKey]);

    const applyFilterChange = (apply: () => void) => {
        apply();
        setPage(1);
        setIsLoading(true);
    };

    const changePage = (next: number) => {
        setPage(next);
        setIsLoading(true);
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

    const chipClass = (isActive: boolean) =>
        `px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${isActive
            ? "bg-brand-blue border-brand-blue text-white"
            : "bg-white border-gray-200 text-gray-600 hover:border-blue-300 hover:text-brand-blue"
        }`;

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
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">Kho đề · {examLabel}</h1>
                        <p className="text-sm text-gray-500 mt-1">Chọn một đề bạn thích để luyện viết không tính giờ.</p>
                    </div>
                    <WritingBandSelect examType={examType} levels={examMeta.target_levels} value={selectedLevel} onChange={onSelectLevel} />
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            applyFilterChange(() => setAppliedSearch(searchInput));
                        }}
                        className="relative flex-1 min-w-56"
                    >
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            placeholder="Tìm theo tên đề bài rồi Enter..."
                            className="w-full pl-9 pr-3 py-2.5 text-sm border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-brand-blue/30"
                        />
                    </form>
                    <select
                        value={topicFilter}
                        onChange={(e) => applyFilterChange(() => setTopicFilter(e.target.value))}
                        className="px-3 py-2.5 text-sm border border-gray-200 rounded-xl bg-white outline-none"
                    >
                        <option value="all">Tất cả chủ đề</option>
                        {topics.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name} ({t.prompt_count})
                            </option>
                        ))}
                    </select>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => applyFilterChange(() => setTaskFilter("all"))} className={chipClass(taskFilter === "all")}>
                        Tất cả dạng
                    </button>
                    {examMeta.tasks.map((task) => (
                        <button
                            key={task.task_type}
                            type="button"
                            onClick={() => applyFilterChange(() => setTaskFilter(task.task_type))}
                            className={chipClass(taskFilter === task.task_type)}
                        >
                            {WRITING_TASK_LABELS[task.task_type].name}
                        </button>
                    ))}
                </div>
            </div>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">{actionError}</div>
            )}

            {isLoading ? (
                <div className="py-16 flex items-center justify-center gap-2 text-sm text-gray-400">
                    <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                    Đang tải kho đề...
                </div>
            ) : loadError ? (
                <div className="py-10 text-center text-sm text-rose-600">
                    Không tải được kho đề: {loadError}{" "}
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
                <div className="py-16 text-center text-sm text-gray-500">Không có đề nào phù hợp bộ lọc.</div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {prompts.map((prompt) => (
                        <div key={prompt.id} className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-4 flex flex-col gap-3">
                            <div className="flex items-start gap-3">
                                {prompt.image_url ? (
                                    <img src={prompt.image_url} alt="" className="w-20 h-14 rounded-lg object-cover border border-gray-200 shrink-0" />
                                ) : (
                                    <div className="w-10 h-10 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center text-gray-500 shrink-0">
                                        <WritingTaskIcon taskType={prompt.task_type} className="w-5 h-5" />
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-gray-900">{prompt.title}</p>
                                    <p className="text-xs text-gray-500">
                                        {WRITING_TASK_LABELS[prompt.task_type].name} · {prompt.topic.name}
                                    </p>
                                </div>
                                {prompt.is_done && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-semibold shrink-0">
                                        Đã làm
                                    </span>
                                )}
                            </div>
                            <p className="text-sm text-gray-700 line-clamp-3 whitespace-pre-line">{prompt.prompt_text}</p>
                            <div className="mt-auto flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => void startPractice(prompt)}
                                    disabled={startingId !== null}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                                >
                                    {startingId === prompt.id ? "Đang mở..." : "Học tập"}
                                    <ArrowRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {totalPages > 1 && (
                <div className="flex items-center justify-between text-sm text-gray-500">
                    <span>
                        Trang {page} / {totalPages} · {total} đề
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => changePage(Math.max(1, page - 1))}
                            disabled={page <= 1}
                            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                        >
                            Trang trước
                        </button>
                        <button
                            type="button"
                            onClick={() => changePage(Math.min(totalPages, page + 1))}
                            disabled={page >= totalPages}
                            className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                        >
                            Trang sau
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
