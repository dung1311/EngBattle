/**
 * Date utility functions for dd/mm/yyyy formatting and validation.
 */

/**
 * Format any date string (ISO YYYY-MM-DD or dd/mm/yyyy) to dd/mm/yyyy string.
 */
export const formatToDdMmYyyy = (dateStr?: string | null): string => {
    if (!dateStr) return "";
    const trimmed = dateStr.trim();
    if (trimmed.includes("/")) return trimmed;
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
        const [, y, m, d] = match;
        return `${d}/${m}/${y}`;
    }
    return trimmed;
};

/**
 * Automatically mask digits into dd/mm/yyyy format as user types.
 */
export const maskDateInput = (value: string): string => {
    let val = value.replace(/\D/g, ""); // Keep digits only
    if (val.length > 8) val = val.slice(0, 8);
    if (val.length >= 5) {
        val = `${val.slice(0, 2)}/${val.slice(2, 4)}/${val.slice(4)}`;
    } else if (val.length >= 3) {
        val = `${val.slice(0, 2)}/${val.slice(2)}`;
    }
    return val;
};

export interface DateValidationResult {
    isValid: boolean;
    error?: string;
}

/**
 * Validate date format and calendar correctness for dd/mm/yyyy:
 * - Matches regex dd/mm/yyyy
 * - Valid day (1-31), month (1-12), year (1900 to current year)
 * - Leap year and days-per-month verification
 */
export const validateDdMmYyyy = (value: string, isRequired: boolean = false): DateValidationResult => {
    const trimmed = value.trim();
    if (!trimmed) {
        if (isRequired) {
            return {
                isValid: false,
                error: "Vui lòng nhập ngày sinh theo định dạng dd/mm/yyyy.",
            };
        }
        return { isValid: true };
    }

    const regex = /^(\d{2})\/(\d{2})\/(\d{4})$/;
    const match = trimmed.match(regex);
    if (!match) {
        return {
            isValid: false,
            error: "Ngày sinh phải theo định dạng dd/mm/yyyy (ví dụ: 15/08/2000).",
        };
    }

    const [, dStr, mStr, yStr] = match;
    const d = parseInt(dStr, 10);
    const m = parseInt(mStr, 10);
    const y = parseInt(yStr, 10);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const testDate = new Date(y, m - 1, d);
    const isCalendarValid =
        testDate.getFullYear() === y &&
        testDate.getMonth() === m - 1 &&
        testDate.getDate() === d;

    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || !isCalendarValid) {
        return {
            isValid: false,
            error: "Ngày sinh không hợp lệ. Vui lòng kiểm tra lại ngày, tháng và năm.",
        };
    }

    if (testDate > today) {
        return {
            isValid: false,
            error: "Ngày sinh không thể ở tương lai.",
        };
    }

    return { isValid: true };
};
