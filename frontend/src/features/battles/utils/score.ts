/**
 * Formats a numeric score up to two decimal places, omitting trailing zeros.
 *
 * @param score - Numeric score value.
 * @returns Formatted score string or fallback dash when invalid.
 */
export const formatScore = (score: number | null | undefined): string => {
    if (score === null || score === undefined || Number.isNaN(score)) {
        return "—";
    }
    const rounded = Math.round(score * 100) / 100;
    return rounded.toString();
};

