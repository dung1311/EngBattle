/**
 * Difficulty definitions, metadata, and badge style helpers for room and battle modules.
 */

export interface DifficultyOption {
    value: string;
    label: string;
    shortLabel: string;
    languageLevel: string;
    sentenceCount: number | null;
    badgeClass: string;
}

export const DIFFICULTY_OPTIONS: DifficultyOption[] = [
    {
        value: "",
        label: "Tất cả mức độ (Ngẫu nhiên)",
        shortLabel: "Mọi mức độ",
        languageLevel: "",
        sentenceCount: null,
        badgeClass: "bg-gray-100 text-gray-700 border-gray-200",
    },
    {
        value: "easy",
        label: "Dễ",
        shortLabel: "Dễ",
        languageLevel: "B1 / IELTS 5.0 - 5.5 / TOEIC Writing 120 - 150",
        sentenceCount: 5,
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    },
    {
        value: "medium",
        label: "Vừa",
        shortLabel: "Vừa",
        languageLevel: "B2 / IELTS 6.0 - 6.5 / TOEIC Writing 160 - 170",
        sentenceCount: 7,
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200/80",
    },
    {
        value: "hard",
        label: "Khó",
        shortLabel: "Khó",
        languageLevel: "C1 / IELTS 7.0 - 7.5+ / TOEIC Writing 180 - 200",
        sentenceCount: 8,
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
    },
];

export const EXAM_DIFFICULTY_OPTIONS: DifficultyOption[] = DIFFICULTY_OPTIONS.filter((opt) => opt.value !== "");

/**
 * Returns metadata and styling configuration for a given difficulty string.
 *
 * @param difficulty - Difficulty key string (easy, medium, hard)
 * @returns DifficultyOption object with labels and badge styling
 */
export function getDifficultyMeta(difficulty?: string | null): DifficultyOption {
    if (!difficulty) {
        return {
            value: "",
            label: "Ngẫu nhiên",
            shortLabel: "Ngẫu nhiên",
            languageLevel: "",
            sentenceCount: null,
            badgeClass: "bg-gray-100 text-gray-700 border-gray-200",
        };
    }
    const normalized = difficulty.trim().toLowerCase();
    const match = DIFFICULTY_OPTIONS.find((opt) => opt.value === normalized && opt.value !== "");
    if (match) {
        return match;
    }
    return {
        value: normalized,
        label: difficulty,
        shortLabel: difficulty,
        languageLevel: "",
        sentenceCount: null,
        badgeClass: "bg-gray-100 text-gray-700 border-gray-200",
    };
}

