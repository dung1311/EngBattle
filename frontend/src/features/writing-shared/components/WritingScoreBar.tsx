import React from "react";
import { Award } from "lucide-react";
import { formatWritingScore, getToeicLevelRange, getWritingAnswerLabel } from "../writingSharedConstants";
import type { WritingAttemptAnswer, WritingAttemptDetailBase } from "../writingSharedTypes";

interface WritingScoreBarProps {
    attempt: WritingAttemptDetailBase;
    answer: WritingAttemptAnswer;
    onSelectAnswer?: (orderIndex: number) => void;
}

type ScoredAnswer = WritingAttemptAnswer & { score: number; max_score: number };

/**
 * Score bar of a graded attempt: overall score and, in mock mode, per-answer score buttons that call
 * onSelectAnswer. Renders nothing when the attempt has no overall score.
 *
 * @param attempt - Graded attempt
 * @param answer - Answer currently selected
 * @param onSelectAnswer - Selects another answer by its 1-based index
 */
export const WritingScoreBar: React.FC<WritingScoreBarProps> = ({ attempt, answer, onSelectAnswer }) => {
    const overall = attempt.overall_score;
    if (overall === null) return null;
    const isMock = attempt.mode === "mock";

    return (
        <div className="rounded-2xl border border-blue-200 bg-linear-to-r from-blue-50 to-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-brand-blue text-white flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                    <p className="text-xl font-black leading-tight text-brand-blue">
                        {formatWritingScore(attempt.exam_type, attempt.mode, overall, isMock ? null : answer.max_score)}
                    </p>
                    <p className="text-[11px] font-semibold text-gray-500">
                        {isMock ? "Điểm tổng" : "AI ước tính"}
                        {isMock && attempt.exam_type === "toeic" && (
                            <span title="Quy đổi nội bộ, ETS không công bố bảng quy đổi chính thức">
                                {" "}· Mức năng lực ETS: {getToeicLevelRange(overall)} (quy đổi nội bộ)
                            </span>
                        )}
                    </p>
                </div>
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
                                className={`min-w-18 px-3 py-1.5 rounded-xl border text-center transition-colors enabled:cursor-pointer ${isActive
                                        ? "bg-brand-blue border-brand-blue text-white"
                                        : "bg-white border-blue-200 text-gray-700 enabled:hover:border-brand-blue enabled:hover:bg-blue-50"
                                    }`}
                            >
                                <p className={`text-[11px] font-semibold ${isActive ? "text-blue-100" : "text-gray-500"}`}>
                                    {getWritingAnswerLabel(attempt.exam_type, a.order_index)}
                                </p>
                                <p className={`text-base font-black leading-tight ${isActive ? "text-white" : "text-brand-blue"}`}>
                                    {attempt.exam_type === "ielts" ? a.score.toFixed(1) : `${Math.round(a.score)}/${a.max_score}`}
                                </p>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
