/**
 * Types of the mock writing API.
 */
import type { WritingAttemptDetailBase, WritingAttemptItemBase, WritingExamType } from "../writing-shared/writingSharedTypes";

export interface MockWritingExamMeta {
    exam_type: WritingExamType;
    duration_minutes: number;
}

export interface MockWritingMeta {
    exams: MockWritingExamMeta[];
    submit_grace_seconds: number;
}

export interface MockTestItem {
    id: string;
    exam_type: WritingExamType;
    title: string;
    total_slots: number;
    duration_minutes: number;
    attempt_count: number;
    best_score: number | null;
}

export interface MockAttemptDetail extends WritingAttemptDetailBase {
    deadline_at: string | null;
    server_now: string;
}

export interface MockAttemptItem extends WritingAttemptItemBase {
    deadline_at: string | null;
}

export interface MockAttemptListResponse {
    total: number;
    page: number;
    limit: number;
    items: MockAttemptItem[];
}

export interface MockAttemptListParams {
    exam_type?: WritingExamType;
    page: number;
    limit: number;
}
