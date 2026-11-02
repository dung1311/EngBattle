import { useEffect, useRef } from "react";
import { getErrorMessage } from "../../lib/apiClient";
import { WRITING_GRADING_POLL_INTERVAL_MS } from "./writingSharedConstants";
import type { WritingAttemptDetailBase } from "./writingSharedTypes";

/**
 * Polls an attempt while it waits for grading.
 *
 * @param attemptId - Attempt identifier
 * @param isAwaitingGrade - Whether the attempt is submitted or being graded
 * @param fetchAttempt - Function fetching the attempt
 * @param onAttempt - Receives each fetched attempt
 * @param onError - Receives the message of a failed fetch
 */
export function useWritingGradingPoll<TDetail extends WritingAttemptDetailBase>(
    attemptId: string,
    isAwaitingGrade: boolean,
    fetchAttempt: (attemptId: string) => Promise<TDetail>,
    onAttempt: (detail: TDetail) => void,
    onError: (message: string) => void
): void {
    const handlersRef = useRef({ fetchAttempt, onAttempt, onError });

    // Keep the poll bound to the latest handlers
    useEffect(() => {
        handlersRef.current = { fetchAttempt, onAttempt, onError };
    });

    // Poll the attempt while it waits for grading
    useEffect(() => {
        if (!isAwaitingGrade) return;
        const timer = setInterval(() => {
            const { fetchAttempt: fetch, onAttempt: receive, onError: fail } = handlersRef.current;
            fetch(attemptId)
                .then(receive)
                .catch((err: unknown) => fail(getErrorMessage(err)));
        }, WRITING_GRADING_POLL_INTERVAL_MS);
        return () => clearInterval(timer);
    }, [attemptId, isAwaitingGrade]);
}

/**
 * Binds Ctrl+S / Cmd+S to a save handler.
 *
 * @param onSave - Save handler; the latest handler is always used
 */
export function useWritingSaveShortcut(onSave: () => void): void {
    const handlerRef = useRef(onSave);

    // Keep the shortcut bound to the latest handler
    useEffect(() => {
        handlerRef.current = onSave;
    });

    // Bind Ctrl+S / Cmd+S to saving
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                handlerRef.current();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);
}
