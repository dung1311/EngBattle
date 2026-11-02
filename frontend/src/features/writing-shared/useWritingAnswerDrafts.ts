import { useCallback, useEffect, useRef, useState } from "react";
import { clearLocalDrafts, readLocalDraft, writeLocalDraft, type LocalWritingDraft } from "./writingDraftStorage";
import { WRITING_LOCAL_DRAFT_DEBOUNCE_MS } from "./writingSharedConstants";
import type { WritingAttemptAnswer, WritingAttemptDetailBase } from "./writingSharedTypes";

export interface WritingRestoreOffer {
    orderIndex: number;
    draft: LocalWritingDraft;
}

/**
 * Answer drafts of an attempt: editor contents, debounced local autosave, flush on unload, offers to restore newer
 * local drafts and Pro server save.
 *
 * @param attemptId - Attempt identifier
 * @param isPro - Whether the learner can save drafts to the server
 * @param saveAnswer - Function saving one answer draft to the server
 * @returns Draft state and actions
 */
export function useWritingAnswerDrafts(
    attemptId: string,
    isPro: boolean,
    saveAnswer: (attemptId: string, orderIndex: number, content: string) => Promise<WritingAttemptAnswer>
) {
    const [contents, setContents] = useState<Record<number, string>>({});
    const [serverContents, setServerContents] = useState<Record<number, string>>({});
    const [localSavedAt, setLocalSavedAt] = useState<string | null>(null);
    const [localSaveFailed, setLocalSaveFailed] = useState(false);
    const [serverSavedAt, setServerSavedAt] = useState<string | null>(null);
    const [restoreOffers, setRestoreOffers] = useState<WritingRestoreOffer[]>([]);
    const localTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
    const contentsRef = useRef<Record<number, string>>({});

    /**
     * Loads the answers of an attempt into the editor, using newer local drafts for empty answers and offering to
     * restore newer local drafts of saved answers.
     *
     * @param detail - Attempt from the API
     */
    const loadDrafts = useCallback((detail: WritingAttemptDetailBase) => {
        const nextContents: Record<number, string> = {};
        const nextServer: Record<number, string> = {};
        const offers: WritingRestoreOffer[] = [];
        detail.answers.forEach((answer) => {
            nextServer[answer.order_index] = answer.content;
            nextContents[answer.order_index] = answer.content;
            if (detail.status !== "in_progress") return;
            const local = readLocalDraft(detail.id, answer.order_index);
            if (!local || local.content === answer.content) return;
            if (!answer.content.trim()) {
                nextContents[answer.order_index] = local.content;
            } else if (!answer.saved_at || local.updatedAt > answer.saved_at) {
                offers.push({ orderIndex: answer.order_index, draft: local });
            }
        });
        const latestServerSave = detail.answers
            .map((a) => a.saved_at)
            .filter((v): v is string => v !== null)
            .sort()
            .pop();
        setContents(nextContents);
        contentsRef.current = nextContents;
        setServerContents(nextServer);
        setServerSavedAt(latestServerSave ?? null);
        setRestoreOffers(offers);
    }, []);

    /**
     * Writes one answer draft to local storage and records the outcome.
     *
     * @param orderIndex - 1-based answer index
     * @param content - Draft content
     */
    const persistLocal = useCallback(
        (orderIndex: number, content: string) => {
            const stored = writeLocalDraft(attemptId, orderIndex, content);
            setLocalSaveFailed(stored === null);
            if (stored) setLocalSavedAt(stored.updatedAt);
        },
        [attemptId]
    );

    // Flush pending local drafts when the tab closes or the component unmounts
    useEffect(() => {
        const flush = () => {
            Object.entries(localTimersRef.current).forEach(([order, timer]) => {
                clearTimeout(timer);
                writeLocalDraft(attemptId, Number(order), contentsRef.current[Number(order)] ?? "");
            });
            localTimersRef.current = {};
        };
        window.addEventListener("beforeunload", flush);
        return () => {
            window.removeEventListener("beforeunload", flush);
            flush();
        };
    }, [attemptId]);

    const updateContent = (orderIndex: number, value: string) => {
        setContents((prev) => {
            const next = { ...prev, [orderIndex]: value };
            contentsRef.current = next;
            return next;
        });
        clearTimeout(localTimersRef.current[orderIndex]);
        localTimersRef.current[orderIndex] = setTimeout(() => {
            delete localTimersRef.current[orderIndex];
            persistLocal(orderIndex, value);
        }, WRITING_LOCAL_DRAFT_DEBOUNCE_MS);
    };

    /**
     * Saves every draft locally, then saves changed answers to the server for Pro learners.
     *
     * @returns Message describing where the drafts were saved
     * @throws When a server save request fails
     */
    const saveDrafts = async (): Promise<string> => {
        Object.entries(contents).forEach(([order, content]) => persistLocal(Number(order), content));
        if (!isPro) {
            return "Bản nháp đã lưu trên thiết bị này. Nâng cấp PRO để lưu lên tài khoản và viết tiếp trên máy khác.";
        }
        const changed = Object.entries(contents).filter(([order, content]) => serverContents[Number(order)] !== content);
        if (changed.length === 0) {
            return "Bài làm đã được lưu lên tài khoản.";
        }
        const saved = await Promise.all(changed.map(([order, content]) => saveAnswer(attemptId, Number(order), content)));
        setServerContents((prev) => {
            const next = { ...prev };
            saved.forEach((answer) => {
                next[answer.order_index] = answer.content;
            });
            return next;
        });
        setServerSavedAt(saved.map((a) => a.saved_at ?? "").sort().pop() ?? null);
        return "Đã lưu bài làm lên tài khoản.";
    };

    const restoreLocalDrafts = () => {
        restoreOffers.forEach((offer) => updateContent(offer.orderIndex, offer.draft.content));
        setRestoreOffers([]);
    };

    const keepServerDrafts = () => {
        restoreOffers.forEach((offer) => persistLocal(offer.orderIndex, contents[offer.orderIndex] ?? ""));
        setRestoreOffers([]);
    };

    const clearDrafts = (orderIndexes: number[]) => clearLocalDrafts(attemptId, orderIndexes);

    return {
        contents,
        localSavedAt,
        localSaveFailed,
        serverSavedAt,
        restoreOffers,
        loadDrafts,
        updateContent,
        saveDrafts,
        restoreLocalDrafts,
        keepServerDrafts,
        clearDrafts,
    };
}
