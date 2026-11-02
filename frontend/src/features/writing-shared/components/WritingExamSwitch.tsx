import React from "react";
import { WRITING_EXAM_CARDS } from "../writingSharedConstants";
import type { WritingExamType } from "../writingSharedTypes";

interface WritingExamSwitchProps {
    value: WritingExamType;
    onChange: (examType: WritingExamType) => void;
}

/**
 * Segmented switch between the writing exam types.
 */
export const WritingExamSwitch: React.FC<WritingExamSwitchProps> = ({ value, onChange }) => (
    <div className="inline-flex p-1 rounded-xl bg-white border border-gray-200">
        {WRITING_EXAM_CARDS.map((card) => (
            <button
                key={card.value}
                type="button"
                onClick={() => onChange(card.value)}
                className={`px-4 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer ${card.value === value ? "bg-brand-blue text-white" : "text-gray-600 hover:text-gray-900"
                    }`}
            >
                {card.fullLabel}
            </button>
        ))}
    </div>
);
