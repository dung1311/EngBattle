import React from "react";
import { Lightbulb, X } from "lucide-react";
import type { DraftFeedback } from "../learnWritingTypes";

interface LearnWritingDraftFeedbackCardProps {
    feedback: DraftFeedback;
    onClose: () => void;
}

/**
 * Latest AI suggestions and main issues for the practice draft.
 */
export const LearnWritingDraftFeedbackCard: React.FC<LearnWritingDraftFeedbackCardProps> = ({ feedback, onClose }) => (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-900">
                <Lightbulb className="w-4 h-4" />
                Gợi ý cho bản nháp
            </span>
            <button type="button" onClick={onClose} className="text-amber-700 hover:text-amber-900 cursor-pointer" title="Ẩn">
                <X className="w-4 h-4" />
            </button>
        </div>
        <ul className="list-disc pl-5 space-y-1 text-sm text-amber-900">
            {feedback.suggestions.map((suggestion, index) => (
                <li key={index}>{suggestion}</li>
            ))}
        </ul>
        {feedback.issues.length > 0 && (
            <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Lỗi nổi bật</p>
                {feedback.issues.map((issue, index) => (
                    <div key={index} className="text-sm">
                        <p>
                            <span className="line-through text-rose-600">{issue.original}</span>
                            <span className="mx-1.5 text-gray-400">→</span>
                            <span className="font-semibold text-emerald-700">{issue.corrected}</span>
                        </p>
                        <p className="text-xs text-gray-600">{issue.explanation}</p>
                    </div>
                ))}
            </div>
        )}
    </div>
);
