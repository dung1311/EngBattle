/**
 * Types of the admin writing prompt bank API.
 */

export type WritingExamType = "ielts" | "toeic";

export type WritingTaskType =
    | "ielts_task1"
    | "ielts_task2"
    | "toeic_picture_sentence"
    | "toeic_email"
    | "toeic_opinion";

export type WritingPublishField = "image" | "required_words";

export interface WritingTopicItem {
    id: string;
    exam_type: WritingExamType;
    slug: string;
    name: string;
    prompt_count: number;
    created_at: string;
}

export interface WritingTopicRef {
    id: string;
    slug: string;
    name: string;
}

export interface CreateWritingTopicPayload {
    exam_type: WritingExamType;
    slug: string;
    name: string;
}

export interface UpdateWritingTopicPayload {
    slug: string;
    name: string;
}

export interface WritingGuide {
    target_level: string;
    outline: string[];
    vocabulary: string[];
    structures: string[];
    sample_answer: string | null;
}

export interface WritingTargetLevelsResponse {
    levels: Record<WritingExamType, string[]>;
}

export interface GenerateWritingGuidePayload {
    exam_type: WritingExamType;
    task_type: WritingTaskType;
    prompt_text: string;
    image_url: string | null;
    required_words: string[] | null;
    target_level: string;
}

export interface AdminWritingPromptItem {
    id: string;
    exam_type: WritingExamType;
    task_type: WritingTaskType;
    topic: WritingTopicRef;
    title: string;
    image_url: string | null;
    is_published: boolean;
    complete_levels: string[];
    missing_publish_fields: WritingPublishField[];
    test_count: number;
    created_at: string;
    updated_at: string;
}

export interface AdminWritingPromptDetail extends AdminWritingPromptItem {
    prompt_text: string;
    required_words: string[] | null;
    guides: WritingGuide[];
}

export interface AdminWritingPromptListResponse {
    total: number;
    page: number;
    limit: number;
    task_type_counts: Partial<Record<WritingTaskType, number>>;
    items: AdminWritingPromptItem[];
}

export interface AdminWritingPromptListParams {
    page: number;
    limit: number;
    exam_type?: WritingExamType;
    task_type?: WritingTaskType;
    topic_id?: string;
    is_published?: boolean;
    search?: string;
}

export interface WritingPromptContentPayload {
    topic_id: string;
    title: string;
    prompt_text: string;
    image_url: string | null;
    required_words: string[] | null;
    guides: WritingGuide[];
}

export interface CreateWritingPromptPayload extends WritingPromptContentPayload {
    exam_type: WritingExamType;
    task_type: WritingTaskType;
}

export interface WritingImageUploadSignature {
    upload_url: string;
    api_key: string;
    timestamp: number;
    signature: string;
    folder: string;
    allowed_formats: string;
    max_file_bytes: number;
}

export interface WritingTestItemPayload {
    order_index: number;
    prompt_id: string;
}

export interface UpdateWritingTestPayload {
    title: string;
    items: WritingTestItemPayload[];
}

export interface CreateWritingTestPayload extends UpdateWritingTestPayload {
    exam_type: WritingExamType;
}

export interface AdminWritingTestItem {
    id: string;
    exam_type: WritingExamType;
    title: string;
    is_published: boolean;
    filled_slots: number;
    total_slots: number;
    duration_minutes: number;
    created_at: string;
    updated_at: string;
}

export interface AdminWritingTestSlot {
    order_index: number;
    task_type: WritingTaskType;
    prompt: AdminWritingPromptItem | null;
}

export interface AdminWritingTestDetail extends AdminWritingTestItem {
    slots: AdminWritingTestSlot[];
}

export interface AdminWritingTestListResponse {
    total: number;
    page: number;
    limit: number;
    items: AdminWritingTestItem[];
}

export interface AdminWritingTestListParams {
    page: number;
    limit: number;
    exam_type?: WritingExamType;
    is_published?: boolean;
    search?: string;
}

export type WritingAttemptStatus = "in_progress" | "submitted" | "grading" | "graded" | "failed" | "expired" | "abandoned";

export type WritingAttemptMode = "practice" | "mock";

export interface AdminWritingAttemptItem {
    id: string;
    user: { id: string; email: string; display_name: string | null };
    mode: WritingAttemptMode;
    exam_type: WritingExamType;
    title: string;
    status: WritingAttemptStatus;
    target_level: string | null;
    overall_score: number | null;
    max_score: number | null;
    evaluation_attempts: number;
    evaluation_error: string | null;
    total_words: number;
    started_at: string;
    submitted_at: string | null;
    graded_at: string | null;
    updated_at: string;
}

export interface AdminWritingAttemptCounters {
    submitted: number;
    grading: number;
    failed: number;
    graded_today: number;
}

export interface AdminWritingAttemptListResponse {
    total: number;
    page: number;
    limit: number;
    counters: AdminWritingAttemptCounters;
    items: AdminWritingAttemptItem[];
}

export interface AdminWritingAttemptListParams {
    page: number;
    limit: number;
    exam_type?: WritingExamType;
    mode?: WritingAttemptMode;
    status?: WritingAttemptStatus;
    search?: string;
}

export interface AdminWritingAnswerResult {
    criteria: Array<{ key: string; label: string; score: number | null; strengths: string; weaknesses: string }>;
    summary: string;
    corrections: Array<{ original: string; corrected: string; explanation: string }>;
    rewrite: string | null;
    rewrite_level: string | null;
    sample_answer: string | null;
}

export interface AdminWritingAnswerDetail {
    order_index: number;
    task_type: WritingTaskType;
    prompt: { title: string; topic_name: string; prompt_text: string; image_url: string | null; required_words: string[] | null };
    content: string;
    word_count: number;
    score: number | null;
    max_score: number | null;
    hint_count: number;
    result: AdminWritingAnswerResult | null;
}

export interface AdminWritingAttemptDetail extends AdminWritingAttemptItem {
    feedback_level: string | null;
    answers: AdminWritingAnswerDetail[];
}

export interface ToeicLevelRule {
    min_score: number;
    max_score: number;
    picture_min: number;
    email_min: number;
    opinion_min: number;
    raw_min: number;
}

export interface AdminRegradeFailedResult {
    queued: number;
}
