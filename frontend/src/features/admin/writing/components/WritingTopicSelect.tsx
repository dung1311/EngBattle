import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import { slugifyTopicName } from "../writingConstants";
import type { WritingExamType, WritingTopicItem } from "../writingTypes";

interface WritingTopicSelectProps {
    examType: WritingExamType;
    topics: WritingTopicItem[];
    value: string;
    onChange: (topicId: string) => void;
    onTopicCreated: (topic: WritingTopicItem) => void;
}

const CREATE_OPTION_VALUE = "__create__";

/**
 * Topic dropdown of one exam type with an inline form to create and select a new topic.
 */
export const WritingTopicSelect: React.FC<WritingTopicSelectProps> = ({
    examType,
    topics,
    value,
    onChange,
    onTopicCreated,
}) => {
    const [isCreating, setIsCreating] = useState(false);
    const [name, setName] = useState("");
    const [slug, setSlug] = useState("");
    const [isSlugEdited, setIsSlugEdited] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const closeForm = () => {
        setIsCreating(false);
        setName("");
        setSlug("");
        setIsSlugEdited(false);
        setError(null);
    };

    const handleSubmit = async () => {
        setIsSubmitting(true);
        setError(null);
        try {
            const topic = await writingAdminApi.createTopic({ exam_type: examType, slug, name: name.trim() });
            onTopicCreated(topic);
            onChange(topic.id);
            closeForm();
        } catch (err: unknown) {
            setError(getErrorMessage(err));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="space-y-2">
            <select
                value={value}
                onChange={(e) => {
                    if (e.target.value === CREATE_OPTION_VALUE) {
                        setIsCreating(true);
                        return;
                    }
                    onChange(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 outline-none"
            >
                <option value="">-- Chọn chủ đề --</option>
                {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                        {t.name}
                    </option>
                ))}
                <option value={CREATE_OPTION_VALUE}>+ Tạo chủ đề mới</option>
            </select>

            {isCreating && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-800">Tạo chủ đề mới</span>
                        <button type="button" onClick={closeForm} className="text-gray-400 hover:text-gray-700 cursor-pointer">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <input
                        value={name}
                        onChange={(e) => {
                            setName(e.target.value);
                            if (!isSlugEdited) setSlug(slugifyTopicName(e.target.value));
                        }}
                        placeholder="Tên chủ đề, ví dụ: Môi trường"
                        className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                        value={slug}
                        onChange={(e) => {
                            setSlug(e.target.value);
                            setIsSlugEdited(true);
                        }}
                        placeholder="Mã chủ đề, ví dụ: environment"
                        className="w-full px-3 py-1.5 text-xs font-mono border border-gray-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {error && <p className="text-xs text-rose-600">{error}</p>}
                    <button
                        type="button"
                        onClick={() => void handleSubmit()}
                        disabled={isSubmitting || !name.trim() || !slug}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        {isSubmitting ? "Đang tạo..." : "Tạo và chọn"}
                    </button>
                </div>
            )}
        </div>
    );
};
