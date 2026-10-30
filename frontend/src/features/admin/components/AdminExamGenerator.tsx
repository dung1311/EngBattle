import React, { useState } from "react";
import { Sparkles, BookOpen, CheckCircle, AlertCircle, Lightbulb, Languages, Tag } from "lucide-react";
import { adminApi } from "../adminApi";
import type { GenerateExamResponse } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { EXAM_DIFFICULTY_OPTIONS, getDifficultyMeta } from "../../rooms/constants/difficulty";
import { AI_EXAM_MAX_SENTENCES, AI_EXAM_MIN_SENTENCES } from "../examConstants";

const SUGGESTED_TOPICS = [
    "Trí tuệ nhân tạo & Tương lai việc làm",
    "Biến đổi khí hậu & Lối sống xanh",
    "Ẩm thực đường phố & Văn hóa ẩm thực Việt Nam",
    "Kinh tế số & Thương mại điện tử",
    "Sức khỏe tinh thần trong kỷ nguyên số",
];

interface AdminExamGeneratorProps {
    onExamSaved: () => void;
}

/**
 * AI exam generation form with a preview of the generated exam.
 *
 * @param onExamSaved - Called after a generated exam is persisted as a draft
 */
export const AdminExamGenerator: React.FC<AdminExamGeneratorProps> = ({ onExamSaved }) => {
    const [topic, setTopic] = useState("");
    const [difficulty, setDifficulty] = useState("medium");
    const [sentenceCount, setSentenceCount] = useState<number | "">(5);
    const [saveToDb, setSaveToDb] = useState(true);

    const [isGenerating, setIsGenerating] = useState(false);
    const [generatedExam, setGeneratedExam] = useState<GenerateExamResponse | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const isSentenceCountValid =
        typeof sentenceCount === "number" &&
        sentenceCount >= AI_EXAM_MIN_SENTENCES &&
        sentenceCount <= AI_EXAM_MAX_SENTENCES;

    const handleGenerate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!topic.trim()) return;
        if (!isSentenceCountValid) {
            setErrorMsg(`Số câu phải từ ${AI_EXAM_MIN_SENTENCES} đến ${AI_EXAM_MAX_SENTENCES}.`);
            return;
        }

        setIsGenerating(true);
        setErrorMsg(null);
        setGeneratedExam(null);

        try {
            const res = await adminApi.generateExam({
                topic: topic.trim(),
                difficulty,
                sentence_count: sentenceCount,
                save_to_db: saveToDb,
            });
            setGeneratedExam(res);
            if (res.exam_id) {
                onExamSaved();
            }
        } catch (err: unknown) {
            setErrorMsg(getErrorMessage(err));
        } finally {
            setIsGenerating(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Form configuration */}
            <form onSubmit={handleGenerate} className="bg-white rounded-xl border border-gray-200 p-6 shadow-xs space-y-4">
                {/* Topic selection */}
                <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Chủ đề bài thi (Topic)
                    </label>
                    <input
                        type="text"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        placeholder="Nhập chủ đề bài luận ngữ cảnh..."
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                        required
                    />

                    {/* Quick suggestion chips */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="text-[11px] text-gray-400 font-medium">Gợi ý nhanh:</span>
                        {SUGGESTED_TOPICS.map((t) => (
                            <button
                                key={t}
                                type="button"
                                onClick={() => setTopic(t)}
                                className={`text-[11px] px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${topic === t
                                        ? "bg-blue-50 text-blue-700 border-blue-300 font-semibold"
                                        : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                                    }`}
                            >
                                {t}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Difficulty & Sentence count */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Mức độ
                        </label>
                        <select
                            value={difficulty}
                            onChange={(e) => setDifficulty(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all bg-white"
                        >
                            {EXAM_DIFFICULTY_OPTIONS.map((lvl) => (
                                <option key={lvl.value} value={lvl.value}>
                                    {lvl.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Số lượng câu ({AI_EXAM_MIN_SENTENCES} - {AI_EXAM_MAX_SENTENCES})
                        </label>
                        <input
                            type="number"
                            min={AI_EXAM_MIN_SENTENCES}
                            max={AI_EXAM_MAX_SENTENCES}
                            value={sentenceCount}
                            onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === "") {
                                    setSentenceCount("");
                                    return;
                                }
                                const val = parseInt(raw, 10);
                                if (!isNaN(val)) {
                                    setSentenceCount(val);
                                }
                            }}
                            className={`w-full px-3 py-2 text-sm border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all bg-white ${isSentenceCountValid ? "border-gray-300" : "border-rose-400"}`}
                        />
                    </div>
                </div>

                {/* Save to DB checkbox */}
                <div className="flex items-center justify-between pt-2">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-gray-700">
                        <input
                            type="checkbox"
                            checked={saveToDb}
                            onChange={(e) => setSaveToDb(e.target.checked)}
                            className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                        />
                        <span>Lưu vào ngân hàng đề dưới dạng bản nháp sau khi tạo</span>
                    </label>

                    <button
                        type="submit"
                        disabled={isGenerating || !topic.trim() || !isSentenceCountValid}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                        <Sparkles className={`w-4 h-4 ${isGenerating ? "animate-spin" : ""}`} />
                        <span>{isGenerating ? "Đang sáng tác đề thi..." : "Sinh đề bằng AI"}</span>
                    </button>
                </div>
            </form>

            {/* Error message */}
            {errorMsg && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2.5 shadow-xs">
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                        <div className="font-bold">Lỗi sinh đề:</div>
                        <div className="text-xs mt-0.5">{errorMsg}</div>
                    </div>
                </div>
            )}

            {/* Generated Exam Preview */}
            {generatedExam && (
                <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-xs space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-100 gap-2">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                                    {getDifficultyMeta(generatedExam.difficulty).label}
                                </span>
                                <span className="text-xs font-medium text-gray-500">
                                    Chủ đề: {generatedExam.data.topic}
                                </span>
                            </div>
                            <h3 className="text-lg font-bold text-gray-900 mt-1">
                                {generatedExam.data.title}
                            </h3>
                        </div>

                        {generatedExam.exam_id && (
                            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold self-start sm:self-auto">
                                <CheckCircle className="w-4 h-4 text-emerald-600" />
                                <span>Đã lưu bản nháp, cần Publish để dùng khi tạo phòng</span>
                            </div>
                        )}
                    </div>

                    {/* Context story passage */}
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2">
                            <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                            <span>Bài văn ngữ cảnh tiếng Việt (Context Passage):</span>
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed italic whitespace-pre-line">
                            "{generatedExam.data.context_text}"
                        </p>
                    </div>

                    {/* Sentences breakdown */}
                    <div className="space-y-4">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                            Danh sách {generatedExam.data.sentences.length} câu dịch
                        </h4>

                        <div className="space-y-3">
                            {generatedExam.data.sentences.map((sent, idx) => (
                                <div
                                    key={idx}
                                    className="p-4 rounded-xl border border-gray-200 bg-white hover:border-blue-200 transition-colors space-y-2.5"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2">
                                            <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                                {idx + 1}
                                            </span>
                                            <span className="text-sm font-semibold text-gray-900 leading-snug">
                                                {sent.content_vi}
                                            </span>
                                        </div>

                                        {sent.hint && (
                                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                                                <Lightbulb className="w-3 h-3 text-amber-600" />
                                                <span>{sent.hint}</span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Key vocabulary */}
                                    {sent.key_vocabulary && sent.key_vocabulary.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                            <span className="text-[11px] text-gray-400 font-medium flex items-center gap-1">
                                                <Tag className="w-3 h-3" /> Từ khóa:
                                            </span>
                                            {sent.key_vocabulary.map((vocab, vIdx) => (
                                                <span
                                                    key={vIdx}
                                                    className="px-2 py-0.2 rounded text-[11px] bg-indigo-50 text-indigo-700 font-mono border border-indigo-200"
                                                >
                                                    {vocab}
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {/* Reference translations */}
                                    <div className="pt-1 border-t border-gray-100 text-xs text-gray-600 space-y-1">
                                        <div className="font-semibold text-gray-700 flex items-center gap-1">
                                            <Languages className="w-3.5 h-3.5 text-blue-600" />
                                            <span>Bản dịch mẫu:</span>
                                        </div>
                                        <ul className="list-disc list-inside space-y-0.5 pl-1 text-gray-700 italic">
                                            {sent.reference_translations.map((ref, rIdx) => (
                                                <li key={rIdx}>{ref}</li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
