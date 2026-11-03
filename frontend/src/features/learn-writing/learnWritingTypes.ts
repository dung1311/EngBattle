/**
 * Types of the practice writing API.
 */
import type {
    WritingAttemptDetailBase,
    WritingAttemptItemBase,
    WritingAttemptStatus,
    WritingCorrectionResult,
    WritingExamType,
    WritingTaskType,
} from "../writing-shared/writingSharedTypes";

export interface LearnWritingTaskMeta {
    task_type: WritingTaskType;
    recommended_minutes: number | null;
    min_words: number | null;
}

export interface LearnWritingExamMeta {
    exam_type: WritingExamType;
    target_levels: string[];
    tasks: LearnWritingTaskMeta[];
}

export interface LearnWritingMeta {
    exams: LearnWritingExamMeta[];
}

export interface LearnTopicRef {
    id: string;
    slug: string;
    name: string;
}

export interface LearnTopicItem extends LearnTopicRef {
    prompt_count: number;
}

export interface LearnPromptItem {
    id: string;
    exam_type: WritingExamType;
    task_type: WritingTaskType;
    title: string;
    topic: LearnTopicRef;
    prompt_text: string;
    image_url: string | null;
    required_words: string[] | null;
    is_done: boolean;
}

export interface LearnPromptListResponse {
    total: number;
    page: number;
    limit: number;
    items: LearnPromptItem[];
}

export interface LearnPromptListParams {
    exam_type: WritingExamType;
    task_type?: WritingTaskType;
    topic_id?: string;
    search?: string;
    page: number;
    limit: number;
}

export interface StartLearnAttemptPayload {
    prompt_id: string;
    target_level: string;
}

export interface LearnAttemptDetail extends WritingAttemptDetailBase {
    target_level: string | null;
    /** Per-answer draft feedback limit; null when unlimited (admins). */
    draft_feedback_limit: number | null;
    /** Draft feedback requests left today; null when unlimited (admins). */
    draft_feedback_daily_remaining: number | null;
}

export interface LearnAttemptItem extends WritingAttemptItemBase {
    target_level: string | null;
    max_score: number | null;
}

export interface LearnAttemptListResponse {
    total: number;
    page: number;
    limit: number;
    items: LearnAttemptItem[];
}

export interface LearnAttemptListParams {
    exam_type?: WritingExamType;
    status?: WritingAttemptStatus;
    date_from?: string;
    search?: string;
    page: number;
    limit: number;
}

export interface LearnGuide {
    target_level: string;
    outline: string[];
    vocabulary: string[];
    structures: string[];
}

export interface DraftFeedback {
    suggestions: string[];
    issues: WritingCorrectionResult[];
    hint_count: number;
    daily_remaining: number | null;
}
