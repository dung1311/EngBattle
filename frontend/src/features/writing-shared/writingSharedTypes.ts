/**
 * Types shared by the practice and mock writing features.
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

export type WritingCorrectionKind = "error" | "improvement";

export interface WritingAnswerCorrection extends WritingCorrectionResult {
    kind: WritingCorrectionKind;
}

export interface WritingAnswerResult {
    criteria: WritingCriterionResult[];
    summary: string;
    corrections: WritingAnswerCorrection[];
}

export interface WritingRewriteReveal {
    rewrite: string;
    level: string;
}

export interface WritingSampleAnswerReveal {
    sample_answer: string;
    level: string;
}

export interface WritingAttemptAnswer {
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

export interface WritingAttemptDetailBase {
    id: string;
    mode: WritingMode;
    exam_type: WritingExamType;
    title: string;
    status: WritingAttemptStatus;
    started_at: string;
    submitted_at: string | null;
    overall_score: number | null;
    feedback_level: string | null;
    evaluation_error: string | null;
    graded_at: string | null;
    answers: WritingAttemptAnswer[];
}

export interface WritingAttemptItemBase {
    id: string;
    mode: WritingMode;
    exam_type: WritingExamType;
    title: string;
    task_types: WritingTaskType[];
    status: WritingAttemptStatus;
    started_at: string;
    submitted_at: string | null;
    updated_at: string;
    total_words: number;
    overall_score: number | null;
}

export interface WritingSubmitAnswer {
    order_index: number;
    content: string;
}
