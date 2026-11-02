import React from "react";
import { Target } from "lucide-react";
import type { WritingExamType } from "../writingLearnerTypes";

interface WritingBandSelectProps {
    examType: WritingExamType;
    levels: string[];
    value: string;
    onChange: (level: string) => void;
    disabled?: boolean;
}

/**
 * Compact target level selector labelled with the exam score unit.
 */
export const WritingBandSelect: React.FC<WritingBandSelectProps> = ({ examType, levels, value, onChange, disabled }) => (
    <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-600">
        <Target className="w-4 h-4 text-brand-blue" />
        {examType === "ielts" ? "Band mục tiêu" : "Điểm mục tiêu"}
        <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-brand-blue/30 disabled:opacity-50 cursor-pointer"
        >
            {levels.map((level) => (
                <option key={level} value={level}>
                    {level}
                </option>
            ))}
        </select>
    </label>
);
