/**
 * Browser-local storage of answer drafts, keyed by attempt and answer index.
 */

export interface LocalWritingDraft {
    content: string;
    updatedAt: string;
}

const DRAFT_KEY_PREFIX = "writing_draft";

/**
 * Builds the storage key of one answer draft.
 *
 * @param attemptId - Attempt identifier
 * @param orderIndex - 1-based answer index
 * @returns Storage key
 */
const buildDraftKey = (attemptId: string, orderIndex: number): string => `${DRAFT_KEY_PREFIX}:${attemptId}:${orderIndex}`;

/**
 * Reads the local draft of one answer.
 *
 * @param attemptId - Attempt identifier
 * @param orderIndex - 1-based answer index
 * @returns The draft, or null when none is stored or storage is unavailable
 */
export function readLocalDraft(attemptId: string, orderIndex: number): LocalWritingDraft | null {
    try {
        const raw = localStorage.getItem(buildDraftKey(attemptId, orderIndex));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as LocalWritingDraft;
        return typeof parsed.content === "string" && typeof parsed.updatedAt === "string" ? parsed : null;
    } catch {
        return null;
    }
}

/**
 * Writes the local draft of one answer.
 *
 * @param attemptId - Attempt identifier
 * @param orderIndex - 1-based answer index
 * @param content - Draft content
 * @returns The stored draft, or null when storage is unavailable
 */
export function writeLocalDraft(attemptId: string, orderIndex: number, content: string): LocalWritingDraft | null {
    const draft: LocalWritingDraft = { content, updatedAt: new Date().toISOString() };
    try {
        localStorage.setItem(buildDraftKey(attemptId, orderIndex), JSON.stringify(draft));
        return draft;
    } catch {
        return null;
    }
}

/**
 * Removes the local drafts of every answer of an attempt.
 *
 * @param attemptId - Attempt identifier
 * @param orderIndexes - Answer indexes to remove
 */
export function clearLocalDrafts(attemptId: string, orderIndexes: number[]): void {
    try {
        orderIndexes.forEach((orderIndex) => localStorage.removeItem(buildDraftKey(attemptId, orderIndex)));
    } catch {
        return;
    }
}
