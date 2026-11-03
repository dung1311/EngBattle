import React, { useMemo } from "react";
import { WRITING_CORRECTION_KIND_META } from "../writingSharedConstants";
import type {
    WritingAnswerCorrection,
    WritingAttemptAnswer,
    WritingExamType,
    WritingRewriteReveal,
    WritingSampleAnswerReveal,
} from "../writingSharedTypes";
import { WritingCorrectionHighlight } from "./WritingCorrectionHighlight";
import { WritingResultTabs } from "./WritingResultTabs";

interface WritingResultViewProps {
    examType: WritingExamType;
    answer: WritingAttemptAnswer;
    isPro: boolean;
    onUpgradePro: () => void;
    onRevealRewrite: (orderIndex: number) => Promise<WritingRewriteReveal>;
    onRevealSampleAnswer: (orderIndex: number) => Promise<WritingSampleAnswerReveal>;
}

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
 * Graded answer feedback as a tabbed card: summary and criteria, the highlighted answer with inline errors and
 * improvement suggestions, the on-demand rewrite and the on-demand sample answer, followed by the AI estimate note.
 * Renders nothing when the answer has no grading result. On large screens the card shrinks to its flex container and
 * the active tab scrolls internally.
 *
 * @param examType - Exam type of the attempt
 * @param answer - Graded answer being viewed
 * @param isPro - Whether the learner can request the rewrite
 * @param onUpgradePro - Opens the upgrade dialog for non-Pro learners
 * @param onRevealRewrite - Fetches the rewrite of an answer
 * @param onRevealSampleAnswer - Fetches the sample answer of an answer
 */
export const WritingResultView: React.FC<WritingResultViewProps> = ({
    examType,
    answer,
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

    if (!result) return null;

    return (
        <div className="flex flex-col gap-3 lg:min-h-0">
            <WritingResultTabs
                examType={examType}
                orderIndex={answer.order_index}
                feedbackBody={
                    <div className="px-5 py-4 space-y-4">
                        <div>
                            <p className="text-sm font-bold text-gray-900 mb-1">Nhận xét chung</p>
                            <p className="text-sm text-gray-700 leading-relaxed">{result.summary}</p>
                        </div>

                        {result.criteria.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {result.criteria.map((criterion) => (
                                    <div key={criterion.key} className="rounded-xl border border-gray-200 p-4 space-y-2">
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
                    </div>
                }
                answerMeta={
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
                }
                answerBody={
                    <p className="px-5 py-4 whitespace-pre-wrap text-[15px] leading-8 text-gray-900">
                        {segments.map((segment, index) =>
                            segment.correction ? (
                                <WritingCorrectionHighlight key={index} text={segment.text} correction={segment.correction} />
                            ) : (
                                <span key={index}>{segment.text}</span>
                            )
                        )}
                    </p>
                }
                canReveal={answer.word_count > 0}
                isPro={isPro}
                onUpgradePro={onUpgradePro}
                onRevealRewrite={onRevealRewrite}
                onRevealSampleAnswer={onRevealSampleAnswer}
            />
            <p className="shrink-0 inline-flex items-center gap-1.5 text-xs text-gray-400">
                Điểm và nhận xét do AI ước tính theo tiêu chí chính thức.
            </p>
        </div>
    );
};
