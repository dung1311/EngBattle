import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { NOTICE_DISMISS_MS } from "../constants/notice";

/**
 * Notice state that clears itself NOTICE_DISMISS_MS after each new non-null value.
 *
 * @typeParam T - Notice value type, a message string by default.
 * @returns Tuple of the current notice and its setter, matching useState.
 */
export function useAutoDismissNotice<T = string>(): [T | null, Dispatch<SetStateAction<T | null>>] {
    const [notice, setNotice] = useState<T | null>(null);

    useEffect(() => {
        if (notice === null) return;
        const timer = setTimeout(() => setNotice(null), NOTICE_DISMISS_MS);
        return () => clearTimeout(timer);
    }, [notice]);

    return [notice, setNotice];
}
