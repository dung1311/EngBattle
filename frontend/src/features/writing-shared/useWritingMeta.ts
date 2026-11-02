import { useEffect, useState } from "react";
import { getErrorMessage } from "../../lib/apiClient";
import { WRITING_SELECTED_EXAM_STORAGE_KEY } from "./writingSharedConstants";
import type { WritingExamType } from "./writingSharedTypes";

/**
 * Reads the remembered exam type of the learner.
 *
 * @returns Stored exam type, or "ielts" when nothing valid is stored or storage is unavailable
 */
const readStoredExamType = (): WritingExamType => {
    try {
        const stored = localStorage.getItem(WRITING_SELECTED_EXAM_STORAGE_KEY);
        return stored === "toeic" ? "toeic" : "ielts";
    } catch {
        return "ielts";
    }
};

/**
 * Loads a writing configuration and keeps the remembered exam type shared by the practice and mock features.
 *
 * @param fetchMeta - Stable function fetching the configuration
 * @returns Configuration or null while loading, load error, retry action, selected exam type and its setter
 */
export function useWritingMeta<TMeta>(fetchMeta: () => Promise<TMeta>) {
    const [meta, setMeta] = useState<TMeta | null>(null);
    const [metaError, setMetaError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [examType, setExamType] = useState<WritingExamType>(readStoredExamType);

    // Load the configuration
    useEffect(() => {
        let isCancelled = false;
        fetchMeta()
            .then((data) => {
                if (isCancelled) return;
                setMeta(data);
                setMetaError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setMetaError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [fetchMeta, reloadKey]);

    const reloadMeta = () => {
        setMetaError(null);
        setReloadKey((k) => k + 1);
    };

    const changeExamType = (next: WritingExamType) => {
        setExamType(next);
        try {
            localStorage.setItem(WRITING_SELECTED_EXAM_STORAGE_KEY, next);
        } catch {
            return;
        }
    };

    return { meta, metaError, reloadMeta, examType, changeExamType };
}
