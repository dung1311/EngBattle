import React, { useMemo } from "react";
import { Award, Sparkles } from "lucide-react";
import {
    WRITING_CORRECTION_KIND_META,
    formatWritingScore,
    getToeicLevelRange,
    getWritingAnswerLabel,
} from "../writingSharedConstants";
import type {
    WritingAnswerCorrection,
    WritingAttemptAnswer,
    WritingAttemptDetailBase,
    WritingRewriteReveal,
    WritingSampleAnswerReveal,
} from "../writingSharedTypes";
import { WritingCorrectionHighlight } from "./WritingCorrectionHighlight";
import { WritingRevealPanel } from "./WritingRevealPanel";

interface WritingResultViewProps {
    attempt: WritingAttemptDetailBase;
    answer: WritingAttemptAnswer;
    onSelectAnswer?: (orderIndex: number) => void;
    isPro: boolean;
    onUpgradePro: () => void;
    onRevealRewrite: (orderIndex: number) => Promise<WritingRewriteReveal>;
    onRevealSampleAnswer: (orderIndex: number) => Promise<WritingSampleAnswerReveal>;
}

type ScoredAnswer = WritingAttemptAnswer & { score: number; max_score: number };

interface TextSegment {
    text: string;
    correction: WritingAnswerCorrection | null;
}

/**
 * Splits an answer into plain and corrected segments using the first non-overlapping occurrence of each excerpt.
 *
 * @param content - Learner answer
 * @param corrections - Errors and improvement suggestions with excerpts copied from the answer
 * @returns Ordered text segments
 */
const buildSegments = (content: string, corrections: WritingAnswerCorrection[]): TextSegment[] => {
    const ranges: Array<{ start: number; end: number; correction: WritingAnswerCorrection }> = [];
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
 * Graded attempt feedback: overall score with per-answer score buttons that call onSelectAnswer, then for the selected
 * answer its criteria, highlighted answer with inline errors and improvement suggestions, and the on-demand rewrite
 * and sample answer.
 */
export const WritingResultView: React.FC<WritingResultViewProps> = ({
    attempt,
    answer,
    onSelectAnswer,
    isPro,
    onUpgradePro,
    onRevealRewrite,
    onRevealSampleAnswer,
}) => {
    const result = answer.result;
    const segments = useMemo(
        () => buildSegments(answer.content, result?.corrections ?? []),
        [answer.content, result?.corrections]
    );
    const errorCount = result?.corrections.filter((c) => c.kind === "error").length ?? 0;
    const improvementCount = result?.corrections.filter((c) => c.kind === "improvement").length ?? 0;
    const isMock = attempt.mode === "mock";
    const overall = attempt.overall_score;

    return (
        <div className="space-y-5">
            {/* Overall score */}
            {overall !== null && (
                <div className="rounded-2xl border border-blue-200 bg-linear-to-r from-blue-50 to-white p-5 flex flex-wrap items-center gap-5">
                    <div className="w-14 h-14 rounded-2xl bg-brand-blue text-white flex items-center justify-center shrink-0">
                        <Award className="w-7 h-7" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-3xl font-black text-brand-blue">
                            {formatWritingScore(attempt.exam_type, attempt.mode, overall, isMock ? null : answer.max_score)}
                        </p>
                        {isMock && <p className="text-xs font-semibold text-gray-500 mt-0.5">Điểm tổng</p>}
                        {isMock && attempt.exam_type === "toeic" && (
                            <p className="text-xs text-gray-500 mt-1">
                                Mức năng lực ETS: {getToeicLevelRange(overall)} · quy đổi nội bộ, ETS không công bố bảng quy đổi chính thức
                            </p>
                        )}
                    </div>
                    {isMock && (
                        <div className="flex flex-wrap items-center gap-2">
                            {attempt.answers
                                .filter((a): a is ScoredAnswer => a.score !== null && a.max_score !== null)
                                .map((a) => {
                                    const isActive = a.order_index === answer.order_index;
                                    return (
                                        <button
                                            key={a.order_index}
                                            type="button"
                                            onClick={() => onSelectAnswer?.(a.order_index)}
                                            disabled={!onSelectAnswer}
                                            aria-pressed={isActive}
                                            className={`min-w-20 px-3 py-2 rounded-xl border text-center transition-colors enabled:cursor-pointer ${isActive
                                                    ? "bg-brand-blue border-brand-blue text-white"
                                                    : "bg-white border-blue-200 text-gray-700 enabled:hover:border-brand-blue enabled:hover:bg-blue-50"
                                                }`}
                                        >
                                            <p className={`text-[11px] font-semibold ${isActive ? "text-blue-100" : "text-gray-500"}`}>
                                                {getWritingAnswerLabel(attempt.exam_type, a.order_index)}
                                            </p>
                                            <p className={`text-lg font-black ${isActive ? "text-white" : "text-brand-blue"}`}>
                                                {attempt.exam_type === "ielts"
                                                    ? a.score.toFixed(1)
                                                    : `${Math.round(a.score)}/${a.max_score}`}
                                            </p>
                                        </button>
                                    );
                                })}
                        </div>
                    )}
                </div>
            )}

            {result && (
                <>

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
                        <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-bold text-gray-900">Bài làm của bạn</p>
                            <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                                <span>{answer.word_count} từ</span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className={`w-2 h-2 rounded-full ${WRITING_CORRECTION_KIND_META.error.dotClass}`} />
                                    {errorCount} lỗi
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className={`w-2 h-2 rounded-full ${WRITING_CORRECTION_KIND_META.improvement.dotClass}`} />
                                    {improvementCount} có thể cải thiện
                                </span>
                            </span>
                        </div>
                        <p className="px-5 py-4 whitespace-pre-wrap text-[15px] leading-8 text-gray-900">
                            {segments.map((segment, index) =>
                                segment.correction ? (
                                    <WritingCorrectionHighlight key={index} text={segment.text} correction={segment.correction} />
                                ) : (
                                    <span key={index}>{segment.text}</span>
                                )
                            )}
                        </p>
                    </div>

                    {answer.word_count > 0 && (
                        <WritingRevealPanel
                            examType={attempt.exam_type}
                            orderIndex={answer.order_index}
                            isPro={isPro}
                            onUpgradePro={onUpgradePro}
                            onRevealRewrite={onRevealRewrite}
                            onRevealSampleAnswer={onRevealSampleAnswer}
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
