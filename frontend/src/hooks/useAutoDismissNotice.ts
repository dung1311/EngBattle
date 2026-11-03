import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { NOTICE_DISMISS_MS } from "../constants/notice";

/**
 * Notice state that clears itself dismissMs after each new non-null value.
 *
 * @typeParam T - Notice value type, a message string by default.
 * @param dismissMs - Delay in milliseconds before the notice clears, NOTICE_DISMISS_MS by default.
 * @returns Tuple of the current notice and its setter, matching useState.
 */
export function useAutoDismissNotice<T = string>(
    dismissMs: number = NOTICE_DISMISS_MS
): [T | null, Dispatch<SetStateAction<T | null>>] {
    const [notice, setNotice] = useState<T | null>(null);

    useEffect(() => {
        if (notice === null) return;
        const timer = setTimeout(() => setNotice(null), dismissMs);
        return () => clearTimeout(timer);
    }, [notice, dismissMs]);

    return [notice, setNotice];
}
