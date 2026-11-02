import { useCallback, useEffect, useRef } from "react";

interface DebouncedCallback<A extends unknown[]> {
    schedule: (...args: A) => void;
    cancel: () => void;
}

/**
 * Debounce a callback so it runs once after calls stop for the given delay.
 * The latest callback is always invoked and any pending call is cleared on unmount.
 *
 * @param callback - Function to run after the delay.
 * @param delayMs - Delay in milliseconds after the last schedule call.
 * @returns schedule to (re)start the delay with new arguments, and cancel to drop the pending call.
 */
export function useDebouncedCallback<A extends unknown[]>(
    callback: (...args: A) => void,
    delayMs: number
): DebouncedCallback<A> {
    const callbackRef = useRef(callback);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        callbackRef.current = callback;
    });

    const cancel = useCallback(() => {
        if (timerRef.current !== null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    const schedule = useCallback(
        (...args: A) => {
            cancel();
            timerRef.current = setTimeout(() => {
                timerRef.current = null;
                callbackRef.current(...args);
            }, delayMs);
        },
        [cancel, delayMs]
    );

    useEffect(() => cancel, [cancel]);

    return { schedule, cancel };
}
