import React, { useMemo, useState } from "react";
import { Award, BookOpenCheck, ChevronDown, ChevronRight, Sparkles, Wand2 } from "lucide-react";
import { formatWritingScore, getToeicLevelRange } from "../writingSharedConstants";
import type { WritingAttemptAnswer, WritingAttemptDetailBase, WritingCorrectionResult } from "../writingSharedTypes";

interface WritingResultViewProps {
    attempt: WritingAttemptDetailBase;
    answer: WritingAttemptAnswer;
}

interface TextSegment {
    text: string;
    correction: WritingCorrectionResult | null;
}

/**
 * Splits an answer into plain and corrected segments using the first non-overlapping occurrence of each excerpt.
 *
 * @param content - Learner answer
 * @param corrections - Corrections with excerpts copied from the answer
 * @returns Ordered text segments
 */
const buildSegments = (content: string, corrections: WritingCorrectionResult[]): TextSegment[] => {
    const ranges: Array<{ start: number; end: number; correction: WritingCorrectionResult }> = [];
    corrections.forEach((correction) => {
        if (!correction.original) return;
        let from = 0;
        while (from < content.length) {
            const start = content.indexOf(correction.original, from);
            if (start < 0) return;
            const end = start + correction.original.length;
            if (!ranges.some((r) => start < r.end && end > r.start)) {
                ranges.push({ start, end, correction });
                return;
            }
            from = start + 1;
        }
    });
    ranges.sort((a, b) => a.start - b.start);
    const segments: TextSegment[] = [];
    let cursor = 0;
    ranges.forEach((range) => {
        if (range.start > cursor) segments.push({ text: content.slice(cursor, range.start), correction: null });
        segments.push({ text: content.slice(range.start, range.end), correction: range.correction });
        cursor = range.end;
    });
    if (cursor < content.length) segments.push({ text: content.slice(cursor), correction: null });
    return segments;
};

/**
 * Collapsible block showing a long English text.
 */
const CollapsibleText: React.FC<{ title: string; icon: React.ReactNode; text: string; defaultOpen?: boolean }> = ({
    title,
    icon,
    text,
    defaultOpen = false,
}) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs">
            <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-bold text-gray-900 cursor-pointer"
            >
                <span className="inline-flex items-center gap-2">
                    {icon}
                    {title}
                </span>
                {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {isOpen && <p className="px-5 pb-5 whitespace-pre-wrap text-[15px] leading-7 text-gray-800">{text}</p>}
        </div>
    );
};

/**
 * Graded attempt feedback: overall score, then for the selected answer its score, criteria, highlighted answer,
 * corrections, rewrite and sample answer.
 */
export const WritingResultView: React.FC<WritingResultViewProps> = ({ attempt, answer }) => {
    const result = answer.result;
    const segments = useMemo(
        () => buildSegments(answer.content, result?.corrections ?? []),
        [answer.content, result?.corrections]
    );
    const isMock = attempt.mode === "mock";
    const overall = attempt.overall_score;
    const levelLabel = attempt.exam_type === "ielts" ? "band" : "mức";

    return (
        <div className="space-y-5">
            {/* Overall score */}
            {overall !== null && (
                <div className="rounded-2xl border border-blue-200 bg-linear-to-r from-blue-50 to-white p-5 flex flex-wrap items-center gap-5">
                    <div className="w-14 h-14 rounded-2xl bg-brand-blue text-white flex items-center justify-center shrink-0">
                        <Award className="w-7 h-7" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                            {isMock ? "Điểm Writing" : "Điểm bài này"} · AI ước tính
                        </p>
                        <p className="text-3xl font-black text-brand-blue">
                            {formatWritingScore(attempt.exam_type, attempt.mode, overall, isMock ? null : answer.max_score)}
                        </p>
                        {isMock && attempt.exam_type === "toeic" && (
                            <p className="text-xs text-gray-500 mt-1">
                                Mức năng lực ETS: {getToeicLevelRange(overall)} · quy đổi nội bộ, ETS không công bố bảng quy đổi chính thức
                            </p>
                        )}
                    </div>
                    {attempt.feedback_level && (
                        <p className="text-xs text-gray-500">
                            Bài viết lại & bài mẫu theo {levelLabel} <b className="text-gray-800">{attempt.feedback_level}</b>
                        </p>
                    )}
                </div>
            )}

            {result && (
                <>
                    {isMock && answer.score !== null && (
                        <p className="text-sm font-semibold text-gray-700">
                            Điểm câu này:{" "}
                            <span className="text-brand-blue">
                                {attempt.exam_type === "ielts"
                                    ? `Band ${answer.score.toFixed(1)}`
                                    : `${Math.round(answer.score)}/${answer.max_score ?? "?"}`}
                            </span>
                        </p>
                    )}

                    <div className="rounded-2xl bg-white border border-gray-200 shadow-2xs p-5">
                        <p className="text-sm font-bold text-gray-900 mb-1">Nhận xét chung</p>
                        <p className="text-sm text-gray-700 leading-relaxed">{result.summary}</p>
                    </div>

                    {result.criteria.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {result.criteria.map((criterion) => (
                                <div key={criterion.key} className="rounded-2xl bg-white border border-gray-200 shadow-2xs p-4 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-sm font-bold text-gray-900">{criterion.label}</p>
                                        {criterion.score !== null && (
                                            <span className="px-2 py-0.5 rounded-md bg-brand-light text-brand-blue text-sm font-bold">
                                                {criterion.score}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-emerald-700">
                                        <b>Điểm mạnh:</b> {criterion.strengths}
                                    </p>
                                    <p className="text-xs text-rose-700">
                                        <b>Cần cải thiện:</b> {criterion.weaknesses}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="rounded-2xl bg-white border border-gray-200 shadow-2xs">
                        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
                            <p className="text-sm font-bold text-gray-900">Bài làm của bạn</p>
                            <span className="text-xs text-gray-500">
                                {answer.word_count} từ · {result.corrections.length} lỗi được đánh dấu
                            </span>
                        </div>
                        <p className="px-5 py-4 whitespace-pre-wrap text-[15px] leading-7 text-gray-900">
                            {segments.map((segment, index) =>
                                segment.correction ? (
                                    <mark
                                        key={index}
                                        title={`${segment.correction.corrected} — ${segment.correction.explanation}`}
                                        className="bg-rose-100 text-rose-900 rounded px-0.5 underline decoration-rose-400 decoration-wavy cursor-help"
                                    >
                                        {segment.text}
                                    </mark>
                                ) : (
                                    <span key={index}>{segment.text}</span>
                                )
                            )}
                        </p>
                    </div>

                    {result.corrections.length > 0 && (
                        <div className="rounded-2xl bg-white border border-gray-200 shadow-2xs">
                            <p className="px-5 py-3.5 border-b border-gray-100 text-sm font-bold text-gray-900">Sửa lỗi</p>
                            <ul className="divide-y divide-gray-100">
                                {result.corrections.map((correction, index) => (
                                    <li key={index} className="px-5 py-3 text-sm space-y-1">
                                        <p>
                                            <span className="line-through text-rose-600">{correction.original}</span>
                                            <span className="mx-2 text-gray-400">→</span>
                                            <span className="font-semibold text-emerald-700">{correction.corrected}</span>
                                        </p>
                                        <p className="text-xs text-gray-600">{correction.explanation}</p>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {result.rewrite && (
                        <CollapsibleText
                            title={`Bài viết lại · ${levelLabel} ${result.rewrite_level ?? attempt.feedback_level ?? ""}`}
                            icon={<Wand2 className="w-4 h-4 text-brand-blue" />}
                            text={result.rewrite}
                            defaultOpen
                        />
                    )}
                    {result.sample_answer && (
                        <CollapsibleText
                            title={`Bài mẫu · ${levelLabel} ${result.rewrite_level ?? attempt.feedback_level ?? ""}`}
                            icon={<BookOpenCheck className="w-4 h-4 text-brand-blue" />}
                            text={result.sample_answer}
                        />
                    )}
                    <p className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        Điểm và nhận xét do AI ước tính theo tiêu chí chính thức, không phải điểm thi chính thức.
                    </p>
                </>
            )}
        </div>
    );
};
