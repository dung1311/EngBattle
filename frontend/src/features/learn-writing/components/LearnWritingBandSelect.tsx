import React from "react";
import { Target } from "lucide-react";
import type { WritingExamType } from "../../writing-shared/writingSharedTypes";
import { Dropdown } from "../../../components/ui/Dropdown";

interface LearnWritingBandSelectProps {
    examType: WritingExamType;
    levels: string[];
    value: string;
    onChange: (level: string) => void;
    disabled?: boolean;
}

/**
 * Compact target level selector labelled with the exam score unit.
 */
export const LearnWritingBandSelect: React.FC<LearnWritingBandSelectProps> = ({ examType, levels, value, onChange, disabled }) => (
    <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-600">
        <Target className="w-4 h-4 text-brand-blue" />
        {examType === "ielts" ? "Band mục tiêu" : "Điểm mục tiêu"}
        <Dropdown
            size="sm"
            value={value}
            options={levels.map((level) => ({ value: level, label: level }))}
            onChange={onChange}
            disabled={disabled}
        />
    </label>
);
