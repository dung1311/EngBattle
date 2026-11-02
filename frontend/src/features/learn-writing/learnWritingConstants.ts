/**
 * UI settings of the practice writing feature.
 */

export interface LearnWritingDateRangeOption {
    value: string;
    label: string;
    days: number | null;
}

export const LEARN_WRITING_DATE_RANGE_OPTIONS: LearnWritingDateRangeOption[] = [
    { value: "7d", label: "7 ngày gần đây", days: 7 },
    { value: "30d", label: "30 ngày gần đây", days: 30 },
    { value: "all", label: "Toàn bộ thời gian", days: null },
];

export const LEARN_WRITING_AI_TIMEOUT_MS = 120000;

export const LEARN_WRITING_HISTORY_PAGE_SIZE = 20;

export const LEARN_WRITING_BANK_PAGE_SIZE = 12;
