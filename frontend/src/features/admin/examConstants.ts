/**
 * Exam source labels and admin exam table filter options.
 */
import type { AdminExamSource } from "./types";

export const EXAM_SOURCE_LABELS: Record<AdminExamSource, string> = {
    material: "Đề gốc",
    admin: "Admin",
    user: "Người dùng",
};

export interface ExamSourceFilterOption {
    value: string;
    label: string;
    sources: AdminExamSource[] | undefined;
}

export const EXAM_SOURCE_FILTER_OPTIONS: ExamSourceFilterOption[] = [
    { value: "shared", label: "Nguồn: Đề gốc + Admin", sources: ["material", "admin"] },
    { value: "material", label: "Nguồn: Đề gốc", sources: ["material"] },
    { value: "admin", label: "Nguồn: Admin", sources: ["admin"] },
    { value: "user", label: "Nguồn: Người dùng", sources: ["user"] },
    { value: "all", label: "Nguồn: Tất cả", sources: undefined },
];

export const DEFAULT_EXAM_SOURCE_FILTER = "shared";

export const ADMIN_EXAM_PAGE_SIZE = 20;

export const AI_EXAM_MIN_SENTENCES = 3;
export const AI_EXAM_MAX_SENTENCES = 20;
