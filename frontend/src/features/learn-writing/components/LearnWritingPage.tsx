import React, { useState } from "react";
import type { User } from "../../../types/user";
import { WritingMetaStatus } from "../../writing-shared/components/WritingMetaStatus";
import { useWritingMeta } from "../../writing-shared/useWritingMeta";
import type { WritingExamType } from "../../writing-shared/writingSharedTypes";
import { learnWritingApi } from "../learnWritingApi";
import { LearnWritingHistoryPage } from "./LearnWritingHistoryPage";
import { LearnWritingHomePage } from "./LearnWritingHomePage";
import { LearnWritingPromptBankPage } from "./LearnWritingPromptBankPage";
import { LearnWritingWorkspacePage } from "./LearnWritingWorkspacePage";

interface LearnWritingPageProps {
    currentUser: User;
    onUpgradePro: () => void;
    onQuotasChanged: () => void;
}

type LearnWritingView =
    | { name: "home" }
    | { name: "bank" }
    | { name: "history" }
    | { name: "workspace"; attemptId: string };

/**
 * Root of the practice writing tab: loads configuration and switches between home, prompt bank, practice history and
 * the practice workspace.
 */
export const LearnWritingPage: React.FC<LearnWritingPageProps> = ({ currentUser, onUpgradePro, onQuotasChanged }) => {
    const { meta, metaError, reloadMeta, examType, changeExamType } = useWritingMeta(learnWritingApi.getMeta);
    const [view, setView] = useState<LearnWritingView>({ name: "home" });
    const [selectedLevels, setSelectedLevels] = useState<Partial<Record<WritingExamType, string>>>({});

    if (!meta) {
        return <WritingMetaStatus error={metaError} onRetry={reloadMeta} />;
    }

    const examMeta = meta.exams.find((e) => e.exam_type === examType) ?? meta.exams[0];
    const selectedLevel = selectedLevels[examType] ?? examMeta.target_levels[Math.floor(examMeta.target_levels.length / 2)];
    const selectLevel = (level: string) => setSelectedLevels((prev) => ({ ...prev, [examType]: level }));
    const openWorkspace = (attemptId: string) => setView({ name: "workspace", attemptId });
    const goHome = () => setView({ name: "home" });

    return (
        <div className="flex-1 min-w-0 bg-brand-canvas overflow-y-auto animate-fadeIn">
            <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
                {view.name === "home" && (
                    <LearnWritingHomePage
                        meta={meta}
                        examType={examType}
                        onExamTypeChange={changeExamType}
                        selectedLevel={selectedLevel}
                        onSelectLevel={selectLevel}
                        onOpenAttempt={openWorkspace}
                        onOpenBank={() => setView({ name: "bank" })}
                        onOpenHistory={() => setView({ name: "history" })}
                    />
                )}
                {view.name === "bank" && (
                    <LearnWritingPromptBankPage
                        examMeta={examMeta}
                        selectedLevel={selectedLevel}
                        onSelectLevel={selectLevel}
                        onOpenAttempt={openWorkspace}
                        onBack={goHome}
                    />
                )}
                {view.name === "history" && (
                    <LearnWritingHistoryPage onOpenAttempt={openWorkspace} onBack={goHome} onNewPractice={goHome} />
                )}
                {view.name === "workspace" && (
                    <LearnWritingWorkspacePage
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
