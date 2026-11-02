import React from "react";
import { CheckCircle2, Circle, Mail } from "lucide-react";
import { getTaskTypeMeta, splitLines, WRITING_EXAM_OPTIONS } from "../writingConstants";
import type { WritingChecklistItem, WritingChecklistRequirement, WritingPromptFormState } from "../writingForm";

interface WritingPromptPreviewProps {
    form: WritingPromptFormState;
    selectedLevel: string;
    checklist: WritingChecklistItem[];
}

const REQUIREMENT_LABELS: Record<WritingChecklistRequirement, string> = {
    save: "Cần để lưu",
    publish: "Cần để publish",
    optional: "Tùy chọn",
};

const REQUIREMENT_ICON_CLASS: Record<WritingChecklistRequirement, string> = {
    save: "text-rose-400",
    publish: "text-amber-400",
    optional: "text-gray-300",
};

/**
 * Live preview of a writing prompt as learners will see it at the selected target level, plus the checklist.
 */
export const WritingPromptPreview: React.FC<WritingPromptPreviewProps> = ({ form, selectedLevel, checklist }) => {
    const meta = getTaskTypeMeta(form.taskType);
    const examLabel = WRITING_EXAM_OPTIONS.find((o) => o.value === form.examType)?.label;
    const words = form.requiredWords.map((w) => w.trim()).filter((w) => w);
    const guide = form.guides[selectedLevel];
    const hintGroups = guide
        ? [
            { label: "Dàn ý", items: splitLines(guide.outline) },
            { label: "Từ vựng", items: splitLines(guide.vocabulary) },
            { label: "Cấu trúc câu", items: splitLines(guide.structures) },
        ]
        : [];

    return (
        <div className="space-y-4">
            {/* Learner preview */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Xem trước · {examLabel} · {meta.shortLabel} · Band {selectedLevel}
                </div>
                <div className="p-4 space-y-3 text-sm text-gray-800">
                    {form.title.trim() && <h3 className="font-bold text-gray-900">{form.title.trim()}</h3>}

                    {meta.value === "toeic_email" ? (
                        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 mb-2">
                                <Mail className="w-3.5 h-3.5" /> Email cần trả lời
                            </div>
                            <p className="whitespace-pre-wrap text-xs leading-relaxed">
                                {form.promptText.trim() || <span className="text-gray-400 italic">Chưa có nội dung email.</span>}
                            </p>
                        </div>
                    ) : (
                        <p className="whitespace-pre-wrap text-xs leading-relaxed">
                            {form.promptText.trim() || <span className="text-gray-400 italic">Chưa có đề bài.</span>}
                        </p>
                    )}

                    {meta.needsImage &&
                        (form.imageUrl ? (
                            <img src={form.imageUrl} alt="Ảnh đề bài" className="w-full max-h-72 object-contain rounded-lg border border-gray-100" />
                        ) : (
                            <div className="rounded-lg border border-dashed border-gray-300 py-8 text-center text-xs text-gray-400">
                                Chưa có ảnh
                            </div>
                        ))}

                    {meta.needsRequiredWords && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-gray-500">Từ bắt buộc:</span>
                            {words.length > 0 ? (
                                words.map((w) => (
                                    <span key={w} className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 font-semibold">
                                        {w}
                                    </span>
                                ))
                            ) : (
                                <span className="text-gray-400 italic">chưa nhập</span>
                            )}
                        </div>
                    )}

                    {hintGroups.some((g) => g.items.length > 0) && (
                        <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 space-y-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                                Gợi ý band {selectedLevel} (chế độ luyện tập)
                            </p>
                            {hintGroups
                                .filter((g) => g.items.length > 0)
                                .map((g) => (
                                    <div key={g.label}>
                                        <p className="text-xs font-semibold text-amber-800">{g.label}</p>
                                        <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
                                            {g.items.map((item, i) => (
                                                <li key={i}>{item}</li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Checklist */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Checklist</p>
                <ul className="space-y-1.5">
                    {checklist.map((item) => (
                        <li key={item.key} className="flex items-center gap-2 text-xs">
                            {item.isDone ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                                <Circle className={`w-4 h-4 shrink-0 ${REQUIREMENT_ICON_CLASS[item.requirement]}`} />
                            )}
                            <span className={item.isDone ? "text-gray-700" : "text-gray-500"}>{item.label}</span>
                            {!item.isDone && (
                                <span className="ml-auto text-[10px] font-semibold text-gray-400">{REQUIREMENT_LABELS[item.requirement]}</span>
                            )}
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
};
