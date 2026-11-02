/**
 * Types of the learner writing API.
 */

export type WritingExamType = "ielts" | "toeic";

export type WritingTaskType =
    | "ielts_task1"
    | "ielts_task2"
    | "toeic_picture_sentence"
    | "toeic_email"
    | "toeic_opinion";

export type WritingMode = "practice" | "mock";

export type WritingAttemptStatus =
    | "in_progress"
    | "submitted"
    | "grading"
    | "graded"
    | "failed"
    | "expired"
    | "abandoned";

export interface WritingTaskMeta {
    task_type: WritingTaskType;
    recommended_minutes: number | null;
    min_words: number | null;
}

export interface WritingExamMeta {
    exam_type: WritingExamType;
    target_levels: string[];
    test_duration_minutes: number;
    tasks: WritingTaskMeta[];
}

export interface WritingLearnerMeta {
    exams: WritingExamMeta[];
    submit_grace_seconds: number;
}

export interface WritingTopicRef {
    id: string;
    slug: string;
    name: string;
}

export interface LearnerTopicItem extends WritingTopicRef {
    prompt_count: number;
}

export interface LearnerPromptItem {
    id: string;
    exam_type: WritingExamType;
    task_type: WritingTaskType;
    title: string;
    topic: WritingTopicRef;
    prompt_text: string;
    image_url: string | null;
    required_words: string[] | null;
    is_done: boolean;
}

export interface LearnerPromptListResponse {
    total: number;
    page: number;
    limit: number;
    items: LearnerPromptItem[];
}

export interface LearnerPromptListParams {
    exam_type: WritingExamType;
    task_type?: WritingTaskType;
    topic_id?: string;
    search?: string;
    page: number;
    limit: number;
}

export interface LearnerTestItem {
    id: string;
    exam_type: WritingExamType;
    title: string;
    total_slots: number;
    duration_minutes: number;
    is_done: boolean;
}

export interface StartWritingAttemptPayload {
    mode: WritingMode;
    prompt_id?: string;
    test_id?: string;
    target_level?: string;
}

export interface WritingPromptSnapshot {
    title: string;
    topic_name: string;
    prompt_text: string;
    image_url: string | null;
    required_words: string[] | null;
}

export interface WritingCriterionResult {
    key: string;
    label: string;
    score: number | null;
    strengths: string;
    weaknesses: string;
}

export interface WritingCorrectionResult {
    original: string;
    corrected: string;
    explanation: string;
}

export interface WritingAnswerResult {
    criteria: WritingCriterionResult[];
    summary: string;
    corrections: WritingCorrectionResult[];
    rewrite: string | null;
    rewrite_level: string | null;
    sample_answer: string | null;
}

export interface LearnerAnswer {
    order_index: number;
    task_type: WritingTaskType;
    prompt: WritingPromptSnapshot;
    content: string;
    word_count: number;
    saved_at: string | null;
    recommended_minutes: number | null;
    min_words: number | null;
    score: number | null;
    max_score: number | null;
    result: WritingAnswerResult | null;
    hint_count: number;
}

export interface DraftFeedback {
    suggestions: string[];
    issues: WritingCorrectionResult[];
    remaining: number;
    limit: number;
}

export interface LearnerAttemptDetail {
    id: string;
    mode: WritingMode;
    exam_type: WritingExamType;
    title: string;
    target_level: string | null;
    status: WritingAttemptStatus;
    started_at: string;
    deadline_at: string | null;
    submitted_at: string | null;
    server_now: string;
    overall_score: number | null;
    feedback_level: string | null;
    evaluation_error: string | null;
    graded_at: string | null;
    draft_feedback_limit: number;
    answers: LearnerAnswer[];
}

export interface LearnerGuide {
    target_level: string;
    outline: string[];
    vocabulary: string[];
    structures: string[];
}

export interface LearnerAttemptItem {
    id: string;
    mode: WritingMode;
    exam_type: WritingExamType;
    title: string;
    task_types: WritingTaskType[];
    target_level: string | null;
    status: WritingAttemptStatus;
    started_at: string;
    deadline_at: string | null;
    submitted_at: string | null;
    updated_at: string;
    total_words: number;
    overall_score: number | null;
    max_score: number | null;
}

export interface LearnerAttemptListResponse {
    total: number;
    page: number;
    limit: number;
    stats: { total: number; practice: number; mock: number };
    items: LearnerAttemptItem[];
}

export interface LearnerAttemptListParams {
    exam_type?: WritingExamType;
    mode?: WritingMode;
    status?: WritingAttemptStatus;
    date_from?: string;
    search?: string;
    page: number;
    limit: number;
}
