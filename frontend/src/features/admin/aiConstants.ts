/**
 * AI action type labels and Gemini thinking level options for the admin AI pages.
 */
import type { AIActionType, AIThinkingLevel } from "./types";

export const AI_ACTION_LABELS: Record<AIActionType, string> = {
    evaluation: "Chấm battle",
    exam_generation: "Tạo đề bằng AI",
    writing_guide_generation: "Hướng dẫn & bài mẫu Writing",
    writing_grading: "Chấm bài Writing",
    writing_rewrite: "Bài viết lại",
    writing_draft_feedback: "Gợi ý khi viết",
};

export const AI_ACTION_TYPES = Object.keys(AI_ACTION_LABELS) as AIActionType[];

export const AI_THINKING_LEVEL_OPTIONS: Array<{ value: AIThinkingLevel; label: string }> = [
    { value: "minimal", label: "Minimal (nhanh, rẻ nhất)" },
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High (chính xác nhất, tốn nhất)" },
];
