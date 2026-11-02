import React from "react";
import { Mail } from "lucide-react";
import { WRITING_TASK_LABELS } from "../writingSharedConstants";
import type { WritingAttemptAnswer } from "../writingSharedTypes";

interface WritingPromptPanelProps {
    answer: WritingAttemptAnswer;
    requirementNote: string;
    children?: React.ReactNode;
}

/**
 * Prompt column of the workspace: prompt text, image, required words and the task requirements with a mode note.
 */
export const WritingPromptPanel: React.FC<WritingPromptPanelProps> = ({ answer, children }) => {
    const label = WRITING_TASK_LABELS[answer.task_type];

    return (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-gray-900">Đề bài</h2>
                <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 text-xs font-semibold">{label.badge}</span>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                {label.name} · {answer.prompt.topic_name}
            </p>

            {answer.task_type === "toeic_email" ? (
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 mb-2">
                        <Mail className="w-3.5 h-3.5" /> Email cần trả lời
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-gray-800 leading-relaxed">{answer.prompt.prompt_text}</p>
                </div>
            ) : (
                <p className="whitespace-pre-wrap text-[15px] text-gray-900 leading-relaxed">{answer.prompt.prompt_text}</p>
            )}

            {answer.prompt.image_url && (
                <a href={answer.prompt.image_url} target="_blank" rel="noreferrer" title="Mở ảnh kích thước đầy đủ">
                    <img src={answer.prompt.image_url} alt="Ảnh đề bài" className="w-full rounded-lg border border-gray-200 object-contain bg-white" />
                </a>
            )}

            {answer.prompt.required_words && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-gray-600">Từ bắt buộc:</span>
                    {answer.prompt.required_words.map((word) => (
                        <span key={word} className="px-2 py-0.5 rounded-md bg-brand-light text-brand-blue font-semibold">
                            {word}
                        </span>
                    ))}
                </div>
            )}


            {children}
        </div>
    );
};
