import React, { useState } from "react";
import type { User } from "../../../types/user";
import type { UserQuotasResponse } from "../../profile/types";
import { WritingMetaStatus } from "../../writing-shared/components/WritingMetaStatus";
import { useWritingMeta } from "../../writing-shared/useWritingMeta";
import { mockWritingApi } from "../mockWritingApi";
import { MOCK_WRITING_QUOTA_FEATURE } from "../mockWritingConstants";
import { MockWritingHomePage } from "./MockWritingHomePage";
import { MockWritingWorkspacePage } from "./MockWritingWorkspacePage";

interface MockWritingPageProps {
    currentUser: User;
    quotas: UserQuotasResponse | null;
    onUpgradePro: () => void;
    onQuotasChanged: () => void;
}

type MockWritingView = { name: "home" } | { name: "workspace"; attemptId: string };

/**
 * Root of the mock writing tab: loads configuration and switches between the mock test home and the timed workspace.
 */
export const MockWritingPage: React.FC<MockWritingPageProps> = ({ currentUser, quotas, onUpgradePro, onQuotasChanged }) => {
    const { meta, metaError, reloadMeta, examType, changeExamType } = useWritingMeta(mockWritingApi.getMeta);
    const [view, setView] = useState<MockWritingView>({ name: "home" });

    if (!meta) {
        return <WritingMetaStatus error={metaError} onRetry={reloadMeta} />;
    }

    const mockQuota = quotas?.quotas.find((q) => q.feature === MOCK_WRITING_QUOTA_FEATURE) ?? null;

    return (
        <div className="flex-1 min-w-0 bg-brand-canvas overflow-y-auto animate-fadeIn">
            <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
                {view.name === "home" ? (
                    <MockWritingHomePage
                        meta={meta}
                        examType={examType}
                        onExamTypeChange={changeExamType}
                        mockQuota={mockQuota}
                        onOpenAttempt={(attemptId) => setView({ name: "workspace", attemptId })}
                        onQuotasChanged={onQuotasChanged}
                    />
                ) : (
                    <MockWritingWorkspacePage
                        key={view.attemptId}
                        attemptId={view.attemptId}
                        meta={meta}
                        isPro={currentUser.is_pro}
                        onUpgradePro={onUpgradePro}
                        onBack={() => setView({ name: "home" })}
                    />
                )}
            </div>
        </div>
    );
};
