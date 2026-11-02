/**
 * Labels, task-type rules and UI settings of the admin Writing Studio.
 */
import type {
    WritingAttemptMode,
    WritingAttemptStatus,
    WritingExamType,
    WritingPublishField,
    WritingTaskType,
} from "./writingTypes";

export interface WritingExamOption {
    value: WritingExamType;
    label: string;
}

export const WRITING_EXAM_OPTIONS: WritingExamOption[] = [
    { value: "ielts", label: "IELTS Academic" },
    { value: "toeic", label: "TOEIC" },
];

export interface WritingTaskTypeMeta {
    value: WritingTaskType;
    examType: WritingExamType;
    label: string;
    shortLabel: string;
    needsImage: boolean;
    needsRequiredWords: boolean;
    promptTextLabel: string;
}

export const WRITING_TASK_TYPES: WritingTaskTypeMeta[] = [
    {
        value: "ielts_task1",
        examType: "ielts",
        label: "IELTS Task 1 · Mô tả biểu đồ",
        shortLabel: "Task 1",
        needsImage: true,
        needsRequiredWords: false,
        promptTextLabel: "Đề bài",
    },
    {
        value: "ielts_task2",
        examType: "ielts",
        label: "IELTS Task 2 · Essay",
        shortLabel: "Task 2",
        needsImage: false,
        needsRequiredWords: false,
        promptTextLabel: "Đề bài",
    },
    {
        value: "toeic_picture_sentence",
        examType: "toeic",
        label: "TOEIC Q1–5 · Câu tả tranh",
        shortLabel: "Q1–5 Tả tranh",
        needsImage: true,
        needsRequiredWords: true,
        promptTextLabel: "Hướng dẫn",
    },
    {
        value: "toeic_email",
        examType: "toeic",
        label: "TOEIC Q6–7 · Trả lời email",
        shortLabel: "Q6–7 Email",
        needsImage: false,
        needsRequiredWords: false,
        promptTextLabel: "Nội dung email cần trả lời",
    },
    {
        value: "toeic_opinion",
        examType: "toeic",
        label: "TOEIC Q8 · Essay quan điểm",
        shortLabel: "Q8 Essay",
        needsImage: false,
        needsRequiredWords: false,
        promptTextLabel: "Đề bài",
    },
];

export const WRITING_REQUIRED_WORDS_COUNT = 2;

export const WRITING_TEST_STRUCTURE: Record<WritingExamType, WritingTaskType[]> = {
    ielts: ["ielts_task1", "ielts_task2"],
    toeic: [
        "toeic_picture_sentence",
        "toeic_picture_sentence",
        "toeic_picture_sentence",
        "toeic_picture_sentence",
        "toeic_picture_sentence",
        "toeic_email",
        "toeic_email",
        "toeic_opinion",
    ],
};

const WRITING_TEST_SLOT_PREFIX: Record<WritingExamType, string> = {
    ielts: "Task ",
    toeic: "Q",
};

export const WRITING_PUBLISH_FIELD_LABELS: Record<WritingPublishField, string> = {
    image: "Ảnh",
    required_words: "Từ bắt buộc",
};

export const ADMIN_WRITING_PAGE_SIZE = 20;

export const WRITING_IMAGE_UPLOAD_TIMEOUT_MS = 60000;

export const WRITING_AI_GUIDE_TIMEOUT_MS = 120000;

/**
 * Returns the task types of one exam type.
 *
 * @param examType - Exam type key
 * @returns Task type metadata in exam order
 */
export function getTaskTypesOfExam(examType: WritingExamType): WritingTaskTypeMeta[] {
    return WRITING_TASK_TYPES.filter((t) => t.examType === examType);
}

/**
 * Returns the metadata of a task type.
 *
 * @param taskType - Task type key
 * @returns Task type metadata
 */
export function getTaskTypeMeta(taskType: WritingTaskType): WritingTaskTypeMeta {
    const meta = WRITING_TASK_TYPES.find((t) => t.value === taskType);
    if (!meta) {
        throw new Error(`Unknown writing task type: ${taskType}`);
    }
    return meta;
}

/**
 * Builds a topic slug from a display name: lowercase ASCII words joined by underscores.
 *
 * @param name - Topic display name, may contain Vietnamese diacritics
 * @returns Slug matching ^[a-z0-9]+(?:_[a-z0-9]+)*$, or an empty string when no letter or digit remains
 */
export function slugifyTopicName(name: string): string {
    return name
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
}

/**
 * Splits textarea content into trimmed non-empty lines.
 *
 * @param text - Multi-line text
 * @returns One item per non-empty line
 */
export function splitLines(text: string): string[] {
    return text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
}

/**
 * Builds the display label of a mock test slot.
 *
 * @param examType - Exam type of the test
 * @param orderIndex - 1-based slot index
 * @returns Label such as "Task 1" or "Q6"
 */
export function getTestSlotLabel(examType: WritingExamType, orderIndex: number): string {
    return `${WRITING_TEST_SLOT_PREFIX[examType]}${orderIndex}`;
}

export const ADMIN_WRITING_ATTEMPT_STATUS_META: Record<WritingAttemptStatus, { label: string; badgeClass: string }> = {
    in_progress: { label: "Đang làm", badgeClass: "bg-gray-100 text-gray-600 border-gray-200" },
    submitted: { label: "Chờ chấm", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
    grading: { label: "Đang chấm", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    graded: { label: "Đã chấm", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    failed: { label: "Chấm lỗi", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
    expired: { label: "Hết giờ", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
    abandoned: { label: "Đã bỏ", badgeClass: "bg-gray-100 text-gray-400 border-gray-200" },
};

export const ADMIN_WRITING_MODE_LABELS: Record<WritingAttemptMode, string> = {
    practice: "Học tập",
    mock: "Thi thử",
};

/**
 * Formats an attempt score for the admin table.
 *
 * @param examType - Exam type
 * @param mode - Attempt mode
 * @param score - Overall score
 * @param maxScore - Maximum raw rating of a practice TOEIC answer
 * @returns Display text such as "Band 6.5", "3/4" or "150/200"
 */
export function formatAdminWritingScore(
    examType: WritingExamType,
    mode: WritingAttemptMode,
    score: number,
    maxScore: number | null
): string {
    if (examType === "ielts") return `Band ${score.toFixed(1)}`;
    if (mode === "mock") return `${Math.round(score)}/200`;
    return `${Math.round(score)}/${maxScore ?? "?"}`;
}
