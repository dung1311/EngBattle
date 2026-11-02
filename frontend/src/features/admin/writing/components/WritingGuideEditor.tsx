import React, { useState } from "react";
import { AlertCircle, Check, RefreshCw, Sparkles, X } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import { getTaskTypeMeta, splitLines } from "../writingConstants";
import {
    guideToFormState,
    isGuideComplete,
    isGuideEmpty,
    type WritingGuideFormState,
    type WritingPromptFormState,
} from "../writingForm";
import type { WritingGuide } from "../writingTypes";

interface WritingGuideEditorProps {
    form: WritingPromptFormState;
    levels: string[];
    selectedLevel: string;
    onSelectLevel: (level: string) => void;
    onChangeGuide: (level: string, guide: WritingGuideFormState) => void;
}

interface GeneratedDraft {
    level: string;
    guide: WritingGuide;
}

const INPUT_CLASS =
    "w-full px-3 py-2 text-xs border border-gray-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all leading-relaxed";
const LABEL_CLASS = "block text-xs font-semibold text-gray-700 mb-1";

const HINT_FIELDS = [
    { key: "outline", label: "Dàn ý", placeholder: "Mở bài: paraphrase đề, nêu dạng biểu đồ" },
    { key: "vocabulary", label: "Từ vựng", placeholder: "surge (v): tăng vọt" },
    { key: "structures", label: "Cấu trúc câu", placeholder: "While X rose, Y fell. — so sánh 2 xu hướng ngược" },
] as const;

/**
 * Counts whitespace-separated words of a text.
 *
 * @param text - Text to count
 * @returns Number of words
 */
const countWords = (text: string): number => text.trim().split(/\s+/).filter((w) => w).length;

/**
 * Returns the reason AI generation cannot run for the current prompt content, or null when it can.
 *
 * @param form - Editor form state
 * @returns Vietnamese explanation or null
 */
const getGenerateBlockReason = (form: WritingPromptFormState): string | null => {
    const meta = getTaskTypeMeta(form.taskType);
    if (!form.promptText.trim()) return `Nhập ${meta.promptTextLabel.toLowerCase()} trước khi dùng AI.`;
    if (meta.needsImage && !form.imageUrl) return "Tải ảnh lên trước khi dùng AI.";
    if (meta.needsRequiredWords && form.requiredWords.some((w) => !w.trim())) return "Nhập đủ từ bắt buộc trước khi dùng AI.";
    return null;
};

/**
 * Per-target-level hint and sample answer editor with AI generation shown as a reviewable draft.
 */
export const WritingGuideEditor: React.FC<WritingGuideEditorProps> = ({
    form,
    levels,
    selectedLevel,
    onSelectLevel,
    onChangeGuide,
}) => {
    const [generatingLevel, setGeneratingLevel] = useState<string | null>(null);
    const [generateError, setGenerateError] = useState<string | null>(null);
    const [draft, setDraft] = useState<GeneratedDraft | null>(null);

    const guide = form.guides[selectedLevel];
    const blockReason = getGenerateBlockReason(form);
    const visibleDraft = draft?.level === selectedLevel ? draft : null;

    const handleGenerate = async () => {
        const level = selectedLevel;
        const meta = getTaskTypeMeta(form.taskType);
        setGeneratingLevel(level);
        setGenerateError(null);
        try {
            const generated = await writingAdminApi.generateGuide({
                exam_type: form.examType,
                task_type: form.taskType,
                prompt_text: form.promptText.trim(),
                image_url: meta.needsImage ? form.imageUrl : null,
                required_words: meta.needsRequiredWords ? form.requiredWords.map((w) => w.trim()) : null,
                target_level: level,
            });
            setDraft({ level, guide: generated });
        } catch (err: unknown) {
            setGenerateError(getErrorMessage(err));
        } finally {
            setGeneratingLevel(null);
        }
    };

    const applyDraft = () => {
        if (!visibleDraft) return;
        onChangeGuide(visibleDraft.level, guideToFormState(visibleDraft.guide));
        setDraft(null);
    };

    const levelTabClass = (level: string) => {
        const levelGuide = form.guides[level];
        const isActive = level === selectedLevel;
        const statusClass = isGuideComplete(levelGuide)
            ? "bg-emerald-500"
            : isGuideEmpty(levelGuide)
                ? "bg-gray-300"
                : "bg-amber-400";
        return {
            button: `inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${isActive ? "bg-white text-blue-700 shadow-xs" : "text-gray-500 hover:text-gray-800"
                }`,
            dot: `w-2 h-2 rounded-full ${statusClass}`,
        };
    };

    return (
        <section className="bg-white rounded-2xl border border-gray-200 shadow-xs p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">Gợi ý & bài mẫu theo band</h3>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                        Mỗi dòng là một mục. Không bắt buộc: band còn thiếu sẽ được AI soạn khi người học chọn. Chấm xanh: đủ · vàng: dở dang · xám: trống.
                    </p>
                </div>
                <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1">
                    {levels.map((level) => {
                        const cls = levelTabClass(level);
                        return (
                            <button key={level} type="button" onClick={() => onSelectLevel(level)} className={cls.button}>
                                <span className={cls.dot} />
                                Band {level}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* AI generation */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-indigo-900">
                        AI soạn dàn ý, từ vựng, cấu trúc câu và bài mẫu cho <b>band {selectedLevel}</b> dựa trên đề hiện tại.
                    </p>
                    <span title={blockReason ?? undefined}>
                        <button
                            type="button"
                            onClick={() => void handleGenerate()}
                            disabled={blockReason !== null || generatingLevel !== null}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                            {generatingLevel === selectedLevel ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                                <Sparkles className="w-4 h-4" />
                            )}
                            {generatingLevel === selectedLevel ? "AI đang soạn..." : `AI sinh cho band ${selectedLevel}`}
                        </button>
                    </span>
                </div>
                {blockReason && <p className="text-[11px] text-indigo-700">{blockReason}</p>}
                {generateError && (
                    <div className="flex items-start gap-1.5 text-xs text-rose-700">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        {generateError}
                    </div>
                )}

                {visibleDraft && (
                    <div className="rounded-xl border border-indigo-200 bg-white p-3 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-indigo-800">Bản AI đề xuất cho band {visibleDraft.level}</p>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setDraft(null)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                    Bỏ
                                </button>
                                <button
                                    type="button"
                                    onClick={applyDraft}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                    <Check className="w-3.5 h-3.5" />
                                    Áp dụng
                                </button>
                            </div>
                        </div>
                        {!isGuideEmpty(guide) && (
                            <p className="text-[11px] text-amber-700">"Áp dụng" sẽ thay toàn bộ nội dung band {visibleDraft.level} hiện có.</p>
                        )}
                        {(
                            [
                                { label: "Dàn ý", items: visibleDraft.guide.outline },
                                { label: "Từ vựng", items: visibleDraft.guide.vocabulary },
                                { label: "Cấu trúc câu", items: visibleDraft.guide.structures },
                            ] as const
                        ).map((group) => (
                            <div key={group.label}>
                                <p className="text-xs font-semibold text-gray-700">{group.label}</p>
                                <ul className="list-disc pl-5 text-xs text-gray-700 space-y-0.5">
                                    {group.items.map((item, i) => (
                                        <li key={i}>{item}</li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                        <div>
                            <p className="text-xs font-semibold text-gray-700">
                                Bài mẫu · {countWords(visibleDraft.guide.sample_answer ?? "")} từ
                            </p>
                            <p className="whitespace-pre-wrap text-xs text-gray-700 leading-relaxed">{visibleDraft.guide.sample_answer}</p>
                        </div>
                    </div>
                )}
            </div>

            {/* Manual fields */}
            {HINT_FIELDS.map((field) => (
                <div key={field.key}>
                    <div className="flex items-center justify-between">
                        <label className={LABEL_CLASS}>{field.label}</label>
                        <span className="text-[11px] text-gray-400">{splitLines(guide[field.key]).length} mục</span>
                    </div>
                    <textarea
                        value={guide[field.key]}
                        onChange={(e) => onChangeGuide(selectedLevel, { ...guide, [field.key]: e.target.value })}
                        rows={4}
                        placeholder={field.placeholder}
                        className={INPUT_CLASS}
                    />
                </div>
            ))}
            <div>
                <div className="flex items-center justify-between">
                    <label className={LABEL_CLASS}>Bài mẫu band {selectedLevel}</label>
                    <span className="text-[11px] text-gray-400">{countWords(guide.sampleAnswer)} từ</span>
                </div>
                <textarea
                    value={guide.sampleAnswer}
                    onChange={(e) => onChangeGuide(selectedLevel, { ...guide, sampleAnswer: e.target.value })}
                    rows={10}
                    className={INPUT_CLASS}
                />
            </div>
        </section>
    );
};
