import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import type { User } from "../../../types/user";
import { writingLearnerApi } from "../writingLearnerApi";
import { WRITING_SELECTED_EXAM_STORAGE_KEY } from "../writingLearnerConstants";
import type { WritingExamType, WritingLearnerMeta } from "../writingLearnerTypes";
import { WritingHistoryPage } from "./WritingHistoryPage";
import { WritingHomePage } from "./WritingHomePage";
import { WritingPromptBankPage } from "./WritingPromptBankPage";
import { WritingWorkspacePage } from "./WritingWorkspacePage";

interface WritingLearningPageProps {
    currentUser: User;
    onUpgradePro: () => void;
    onQuotasChanged: () => void;
}

type WritingView =
    | { name: "home" }
    | { name: "bank" }
    | { name: "history" }
    | { name: "workspace"; attemptId: string };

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
 * Root of the learner writing feature: loads configuration and switches between home, prompt bank, history and
 * the writing workspace.
 */
export const WritingLearningPage: React.FC<WritingLearningPageProps> = ({ currentUser, onUpgradePro, onQuotasChanged }) => {
    const [meta, setMeta] = useState<WritingLearnerMeta | null>(null);
    const [metaError, setMetaError] = useState<string | null>(null);
    const [metaReloadKey, setMetaReloadKey] = useState(0);
    const [view, setView] = useState<WritingView>({ name: "home" });
    const [examType, setExamType] = useState<WritingExamType>(readStoredExamType);
    const [selectedLevels, setSelectedLevels] = useState<Partial<Record<WritingExamType, string>>>({});

    // Load learner writing configuration
    useEffect(() => {
        let isCancelled = false;
        writingLearnerApi
            .getMeta()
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
    }, [metaReloadKey]);

    const changeExamType = (next: WritingExamType) => {
        setExamType(next);
        try {
            localStorage.setItem(WRITING_SELECTED_EXAM_STORAGE_KEY, next);
        } catch {
            return;
        }
    };

    if (!meta) {
        return (
            <div className="flex-1 flex items-center justify-center p-8 bg-brand-canvas">
                {metaError ? (
                    <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-3">
                        <span>Không tải được cấu hình Writing: {metaError}</span>
                        <button
                            type="button"
                            onClick={() => {
                                setMetaError(null);
                                setMetaReloadKey((k) => k + 1);
                            }}
                            className="font-bold underline cursor-pointer"
                        >
                            Thử lại
                        </button>
                    </div>
                ) : (
                    <span className="inline-flex items-center gap-2 text-sm text-gray-400">
                        <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                        Đang tải...
                    </span>
                )}
            </div>
        );
    }

    const examMeta = meta.exams.find((e) => e.exam_type === examType) ?? meta.exams[0];
    const selectedLevel = selectedLevels[examType] ?? examMeta.target_levels[Math.floor(examMeta.target_levels.length / 2)];
    const openWorkspace = (attemptId: string) => setView({ name: "workspace", attemptId });
    const goHome = () => setView({ name: "home" });

    return (
        <div className="flex-1 min-w-0 bg-brand-canvas overflow-y-auto animate-fadeIn">
            <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
                {view.name === "home" && (
                    <WritingHomePage
                        meta={meta}
                        examType={examType}
                        onExamTypeChange={changeExamType}
                        selectedLevel={selectedLevel}
                        onSelectLevel={(level) => setSelectedLevels((prev) => ({ ...prev, [examType]: level }))}
                        onOpenAttempt={openWorkspace}
                        onOpenBank={() => setView({ name: "bank" })}
                        onOpenHistory={() => setView({ name: "history" })}
                        onQuotasChanged={onQuotasChanged}
                    />
                )}
                {view.name === "bank" && (
                    <WritingPromptBankPage
                        examMeta={examMeta}
                        selectedLevel={selectedLevel}
                        onSelectLevel={(level) => setSelectedLevels((prev) => ({ ...prev, [examType]: level }))}
                        onOpenAttempt={openWorkspace}
                        onBack={goHome}
                    />
                )}
                {view.name === "history" && (
                    <WritingHistoryPage onOpenAttempt={openWorkspace} onBack={goHome} onNewPractice={goHome} />
                )}
                {view.name === "workspace" && (
                    <WritingWorkspacePage
                        key={view.attemptId}
                        attemptId={view.attemptId}
                        meta={meta}
                        isPro={currentUser.is_pro}
                        onUpgradePro={onUpgradePro}
                        onQuotasChanged={onQuotasChanged}
                        onBack={goHome}
                    />
                )}
            </div>
        </div>
    );
};
