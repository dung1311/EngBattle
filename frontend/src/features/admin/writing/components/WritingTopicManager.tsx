import React, { useEffect, useState } from "react";
import { Check, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import { slugifyTopicName } from "../writingConstants";
import type { WritingExamType, WritingTopicItem } from "../writingTypes";
import { useConfirmDialog } from "../../../../components/ui/confirmDialogContext";

interface WritingTopicManagerProps {
    examType: WritingExamType;
}

const INPUT_CLASS = "w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500";

/**
 * Topic table of one exam type with create, inline edit and delete actions.
 */
export const WritingTopicManager: React.FC<WritingTopicManagerProps> = ({ examType }) => {
    const { confirm } = useConfirmDialog();
    const [topics, setTopics] = useState<WritingTopicItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [actionError, setActionError] = useState<string | null>(null);
    const [pendingId, setPendingId] = useState<string | null>(null);

    const [newName, setNewName] = useState("");
    const [newSlug, setNewSlug] = useState("");
    const [isNewSlugEdited, setIsNewSlugEdited] = useState(false);
    const [isCreating, setIsCreating] = useState(false);

    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState("");
    const [editSlug, setEditSlug] = useState("");

    // Fetch topics of the exam type
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getTopics(examType)
            .then((data) => {
                if (isCancelled) return;
                setTopics(data);
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setTopics([]);
                setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [examType, reloadKey]);

    const reload = () => {
        setIsLoading(true);
        setReloadKey((k) => k + 1);
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsCreating(true);
        setActionError(null);
        try {
            await writingAdminApi.createTopic({ exam_type: examType, slug: newSlug, name: newName.trim() });
            setNewName("");
            setNewSlug("");
            setIsNewSlugEdited(false);
            reload();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsCreating(false);
        }
    };

    const startEdit = (topic: WritingTopicItem) => {
        setEditingId(topic.id);
        setEditName(topic.name);
        setEditSlug(topic.slug);
        setActionError(null);
    };

    const handleUpdate = async (topicId: string) => {
        setPendingId(topicId);
        setActionError(null);
        try {
            await writingAdminApi.updateTopic(topicId, { slug: editSlug, name: editName.trim() });
            setEditingId(null);
            reload();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingId(null);
        }
    };

    const handleDelete = async (topic: WritingTopicItem) => {
        const confirmed = await confirm({
            title: "Xóa chủ đề?",
            message: `Chủ đề "${topic.name}" sẽ bị xóa.`,
            confirmText: "Xóa chủ đề",
            tone: "danger",
        });
        if (!confirmed) return;
        setPendingId(topic.id);
        setActionError(null);
        try {
            await writingAdminApi.deleteTopic(topic.id);
            reload();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setPendingId(null);
        }
    };

    return (
        <div className="space-y-4">
            <form onSubmit={(e) => void handleCreate(e)} className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-48">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Tên chủ đề</label>
                    <input
                        value={newName}
                        onChange={(e) => {
                            setNewName(e.target.value);
                            if (!isNewSlugEdited) setNewSlug(slugifyTopicName(e.target.value));
                        }}
                        placeholder="Ví dụ: Môi trường"
                        className={INPUT_CLASS}
                    />
                </div>
                <div className="flex-1 min-w-48">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Mã chủ đề (tự sinh, sửa được)</label>
                    <input
                        value={newSlug}
                        onChange={(e) => {
                            setNewSlug(e.target.value);
                            setIsNewSlugEdited(true);
                        }}
                        placeholder="environment"
                        className={`${INPUT_CLASS} font-mono`}
                    />
                </div>
                <button
                    type="submit"
                    disabled={isCreating || !newName.trim() || !newSlug}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                    <Plus className="w-4 h-4" />
                    {isCreating ? "Đang tạo..." : "Thêm chủ đề"}
                </button>
            </form>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">{actionError}</div>
            )}

            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                        <tr>
                            <th className="py-3.5 px-4">Tên chủ đề</th>
                            <th className="py-3.5 px-4">Mã</th>
                            <th className="py-3.5 px-4">Số câu hỏi</th>
                            <th className="py-3.5 px-4 text-right">Thao tác</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {isLoading ? (
                            <tr>
                                <td colSpan={4} className="py-10 text-center text-gray-400">
                                    <span className="inline-flex items-center gap-2">
                                        <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                        Đang tải chủ đề...
                                    </span>
                                </td>
                            </tr>
                        ) : loadError ? (
                            <tr>
                                <td colSpan={4} className="py-10 text-center text-rose-600">
                                    Không tải được chủ đề: {loadError}{" "}
                                    <button type="button" onClick={reload} className="font-bold underline cursor-pointer">
                                        Thử lại
                                    </button>
                                </td>
                            </tr>
                        ) : topics.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="py-10 text-center text-gray-400">
                                    Chưa có chủ đề nào.
                                </td>
                            </tr>
                        ) : (
                            topics.map((topic) => {
                                const isEditing = editingId === topic.id;
                                const isPending = pendingId === topic.id;
                                return (
                                    <tr key={topic.id} className="hover:bg-gray-50/70">
                                        <td className="py-3 px-4 font-semibold text-gray-900">
                                            {isEditing ? (
                                                <input value={editName} onChange={(e) => setEditName(e.target.value)} className={INPUT_CLASS} />
                                            ) : (
                                                topic.name
                                            )}
                                        </td>
                                        <td className="py-3 px-4 font-mono text-gray-600">
                                            {isEditing ? (
                                                <input value={editSlug} onChange={(e) => setEditSlug(e.target.value)} className={`${INPUT_CLASS} font-mono`} />
                                            ) : (
                                                topic.slug
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-gray-700">{topic.prompt_count}</td>
                                        <td className="py-3 px-4">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {isEditing ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleUpdate(topic.id)}
                                                            disabled={isPending || !editName.trim() || !editSlug}
                                                            className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                                                            title="Lưu"
                                                        >
                                                            <Check className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingId(null)}
                                                            className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                                                            title="Hủy"
                                                        >
                                                            <X className="w-4 h-4" />
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => startEdit(topic)}
                                                            className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer"
                                                            title="Sửa"
                                                        >
                                                            <Pencil className="w-4 h-4" />
                                                        </button>
                                                        <span title={topic.prompt_count > 0 ? "Chủ đề đang có câu hỏi, không thể xóa" : "Xóa"}>
                                                            <button
                                                                type="button"
                                                                onClick={() => void handleDelete(topic)}
                                                                disabled={isPending || topic.prompt_count > 0}
                                                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
