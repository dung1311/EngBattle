/**
 * Learner-facing labels and UI settings of the writing feature.
 */
import type { WritingAttemptStatus, WritingExamType, WritingMode, WritingTaskType } from "./writingLearnerTypes";

export interface WritingExamCard {
    value: WritingExamType;
    name: string;
    tag: string;
    summary: string;
    fullLabel: string;
}

export const WRITING_EXAM_CARDS: WritingExamCard[] = [
    {
        value: "ielts",
        name: "IELTS",
        tag: "Academic · Writing",
        summary: "Task 1 · Biểu đồ, quy trình, bản đồ / Task 2 · Bài luận",
        fullLabel: "IELTS Academic",
    },
    {
        value: "toeic",
        name: "TOEIC",
        tag: "Writing",
        summary: "1–5 · Câu theo tranh / 6–7 · Phản hồi email / 8 · Bài luận",
        fullLabel: "TOEIC Writing",
    },
];

export interface WritingTaskLabel {
    name: string;
    description: string;
    badge: string;
}

export const WRITING_TASK_LABELS: Record<WritingTaskType, WritingTaskLabel> = {
    ielts_task1: { name: "Task 1", description: "Dữ liệu, quy trình & bản đồ", badge: "Task 1" },
    ielts_task2: { name: "Task 2", description: "Viết bài luận", badge: "Task 2" },
    toeic_picture_sentence: { name: "Câu 1–5", description: "Viết câu theo tranh", badge: "Câu theo tranh" },
    toeic_email: { name: "Câu 6–7", description: "Phản hồi email", badge: "Phản hồi email" },
    toeic_opinion: { name: "Câu 8", description: "Bài luận nêu quan điểm", badge: "Bài luận" },
};

export const WRITING_MODE_LABELS: Record<WritingMode, string> = {
    practice: "Học tập",
    mock: "Thi thử",
};

export interface WritingStatusMeta {
    label: string;
    detail: string;
    badgeClass: string;
}

export const WRITING_STATUS_META: Record<WritingAttemptStatus, WritingStatusMeta> = {
    in_progress: { label: "Bản nháp", detail: "Chưa nộp bài", badgeClass: "bg-gray-100 text-gray-600" },
    submitted: { label: "Chờ nhận xét", detail: "Đã nộp · đang chờ AI nhận xét", badgeClass: "bg-blue-50 text-brand-blue" },
    grading: { label: "Đang chấm", detail: "AI đang chấm bài", badgeClass: "bg-blue-50 text-brand-blue" },
    graded: { label: "Đã nhận xét", detail: "AI ước tính", badgeClass: "bg-emerald-50 text-emerald-700" },
    failed: { label: "Chấm lỗi", detail: "AI chưa chấm được, có thể chấm lại", badgeClass: "bg-rose-50 text-rose-700" },
    expired: { label: "Hết giờ", detail: "Không nộp kịp, bài không được chấm", badgeClass: "bg-amber-50 text-amber-700" },
    abandoned: { label: "Đã bỏ", detail: "Bài đã bị bỏ", badgeClass: "bg-gray-100 text-gray-400" },
};

export interface WritingDateRangeOption {
    value: string;
    label: string;
    days: number | null;
}

export const WRITING_DATE_RANGE_OPTIONS: WritingDateRangeOption[] = [
    { value: "7d", label: "7 ngày gần đây", days: 7 },
    { value: "30d", label: "30 ngày gần đây", days: 30 },
    { value: "all", label: "Toàn bộ thời gian", days: null },
];

export const WRITING_GUIDE_TIMEOUT_MS = 120000;

export const WRITING_GRADING_POLL_INTERVAL_MS = 5000;

export const TOEIC_LEVEL_RANGES: Array<{ min: number; max: number }> = [
    { min: 200, max: 200 },
    { min: 170, max: 190 },
    { min: 140, max: 160 },
    { min: 110, max: 130 },
    { min: 90, max: 100 },
    { min: 70, max: 80 },
    { min: 50, max: 60 },
    { min: 40, max: 40 },
    { min: 0, max: 30 },
];

export const WRITING_HISTORY_PAGE_SIZE = 20;

export const WRITING_BANK_PAGE_SIZE = 12;

export const WRITING_LOCAL_DRAFT_DEBOUNCE_MS = 800;

export const WRITING_SELECTED_EXAM_STORAGE_KEY = "writing_selected_exam";

/**
 * Builds the short task label of an attempt from its task types.
 *
 * @param taskTypes - Task types of the attempt answers
 * @returns Single task name, or the number of questions for multi-question attempts
 */
export function getAttemptTaskLabel(taskTypes: WritingTaskType[]): string {
    if (taskTypes.length === 1) {
        return WRITING_TASK_LABELS[taskTypes[0]].name;
    }
    return `Đề trọn bộ · ${taskTypes.length} câu`;
}

/**
 * Counts whitespace-separated words of a text.
 *
 * @param text - Text to count
 * @returns Number of words
 */
export function countWords(text: string): number {
    return text.trim().split(/\s+/).filter((w) => w).length;
}

/**
 * Formats a timestamp as HH:mm in Vietnamese locale.
 *
 * @param iso - ISO timestamp
 * @returns Time text
 */
export function formatTime(iso: string): string {
    return new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Formats a timestamp as a relative day label: "Hôm nay", "Hôm qua" or dd/mm/yyyy.
 *
 * @param iso - ISO timestamp
 * @returns Day label
 */
export function formatDayLabel(iso: string): string {
    const date = new Date(iso);
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const dayDiff = Math.round((startOfToday - startOfDate) / 86400000);
    if (dayDiff === 0) return "Hôm nay";
    if (dayDiff === 1) return "Hôm qua";
    return date.toLocaleDateString("vi-VN");
}

/**
 * Formats a score for display: IELTS band, TOEIC raw rating or TOEIC scaled score.
 *
 * @param examType - Exam type
 * @param mode - Attempt mode; mock TOEIC scores are scaled, practice TOEIC scores are raw ratings
 * @param score - Score value
 * @param maxScore - Maximum of a raw rating, used for practice TOEIC
 * @returns Display text such as "Band 6.5", "3/4 điểm" or "150/200"
 */
export function formatWritingScore(
    examType: WritingExamType,
    mode: WritingMode,
    score: number,
    maxScore: number | null
): string {
    if (examType === "ielts") return `Band ${score.toFixed(1)}`;
    if (mode === "mock") return `${Math.round(score)}/200`;
    return `${Math.round(score)}/${maxScore ?? "?"} điểm`;
}

/**
 * Returns the ETS TOEIC Writing proficiency range containing a scaled score.
 *
 * @param score - Scaled score
 * @returns Range label such as "140–160" or "200"
 */
export function getToeicLevelRange(score: number): string {
    const range = TOEIC_LEVEL_RANGES.find((r) => score >= r.min && score <= r.max);
    if (!range) return "";
    return range.min === range.max ? `${range.min}` : `${range.min}–${range.max}`;
}
