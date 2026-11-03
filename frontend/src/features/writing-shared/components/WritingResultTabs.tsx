import React, { useState } from "react";
import { BookOpenCheck, Crown, FileText, MessageSquareText, RefreshCw, Wand2 } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import type { WritingExamType, WritingRewriteReveal, WritingSampleAnswerReveal } from "../writingSharedTypes";

type ResultTab = "feedback" | "answer" | "rewrite" | "sample";
type RevealKind = Exclude<ResultTab, "feedback" | "answer">;

interface AnswerReveals {
    rewrite?: WritingRewriteReveal;
    sample?: WritingSampleAnswerReveal;
}

interface WritingResultTabsProps {
    examType: WritingExamType;
    orderIndex: number;
    feedbackBody: React.ReactNode;
    answerMeta: React.ReactNode;
    answerBody: React.ReactNode;
    canReveal: boolean;
    isPro: boolean;
    onUpgradePro: () => void;
    onRevealRewrite: (orderIndex: number) => Promise<WritingRewriteReveal>;
    onRevealSampleAnswer: (orderIndex: number) => Promise<WritingSampleAnswerReveal>;
}

const TAB_ITEMS: Array<{ key: ResultTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "feedback", label: "Nhận xét", icon: MessageSquareText },
    { key: "answer", label: "Bài làm của bạn", icon: FileText },
    { key: "rewrite", label: "Bài viết lại", icon: Wand2 },
    { key: "sample", label: "Bài mẫu", icon: BookOpenCheck },
];

/**
 * Tabbed card of a graded answer: the feedback, the learner's highlighted answer, the on-demand rewrite (Pro only)
 * and the on-demand sample answer. Revealed content is kept per answer and the active tab resets to the feedback tab
 * when orderIndex changes.
 *
 * @param examType - Exam type of the attempt, used for the level label
 * @param orderIndex - 1-based index of the answer being viewed
 * @param feedbackBody - Summary and criteria feedback
 * @param answerMeta - Header content of the answer tab (word and correction counts)
 * @param answerBody - Highlighted learner answer
 * @param canReveal - Whether the rewrite and sample tabs are shown
 * @param isPro - Whether the learner can request the rewrite
 * @param onUpgradePro - Opens the upgrade dialog for non-Pro learners
 * @param onRevealRewrite - Fetches the rewrite of an answer
 * @param onRevealSampleAnswer - Fetches the sample answer of an answer
 */
export const WritingResultTabs: React.FC<WritingResultTabsProps> = ({
    examType,
    orderIndex,
    feedbackBody,
    answerMeta,
    answerBody,
    canReveal,
    isPro,
    onUpgradePro,
    onRevealRewrite,
    onRevealSampleAnswer,
}) => {
    const [tabState, setTabState] = useState<{ orderIndex: number; tab: ResultTab }>({ orderIndex, tab: "feedback" });
    const [reveals, setReveals] = useState<Record<number, AnswerReveals>>({});
    const [loadingKind, setLoadingKind] = useState<RevealKind | null>(null);
    const [error, setError] = useState<{ orderIndex: number; kind: RevealKind; message: string } | null>(null);

    const visibleTabs = canReveal ? TAB_ITEMS : TAB_ITEMS.filter((item) => item.key === "feedback" || item.key === "answer");
    const activeTab: ResultTab =
        tabState.orderIndex === orderIndex && visibleTabs.some((item) => item.key === tabState.tab) ? tabState.tab : "feedback";
    const current = reveals[orderIndex] ?? {};
    const levelLabel = examType === "ielts" ? "band" : "mức";

    const reveal = async (kind: RevealKind) => {
        setLoadingKind(kind);
        setError(null);
        try {
            if (kind === "rewrite") {
                const rewrite = await onRevealRewrite(orderIndex);
                setReveals((prev) => ({ ...prev, [orderIndex]: { ...prev[orderIndex], rewrite } }));
            } else {
                const sample = await onRevealSampleAnswer(orderIndex);
                setReveals((prev) => ({ ...prev, [orderIndex]: { ...prev[orderIndex], sample } }));
            }
        } catch (err: unknown) {
            setError({ orderIndex, kind, message: getErrorMessage(err) });
        } finally {
            setLoadingKind(null);
        }
    };

    /**
     * Renders the header and text of a revealed rewrite or sample answer.
     *
     * @param level - Level reported for the revealed text
     * @param text - Revealed English text
     * @returns Tab panel content
     */
    const renderRevealedText = (level: string, text: string) => (
        <>
            <div className="px-5 py-3 border-b border-gray-100 text-xs text-gray-500">
                <span className="px-2 py-0.5 rounded-md bg-brand-light text-brand-blue font-bold">
                    {levelLabel} {level}
                </span>
            </div>
            <p className="px-5 py-4 whitespace-pre-wrap text-[15px] leading-8 text-gray-900">{text}</p>
        </>
    );

    /**
     * Renders the description, reveal button and error message of a tab whose content is not loaded yet.
     *
     * @param kind - Reveal kind of the tab
     * @returns Tab panel content
     */
    const renderRevealPrompt = (kind: RevealKind) => {
        const isLoading = loadingKind === kind;
        const isRewrite = kind === "rewrite";
        const Icon = isRewrite ? Wand2 : BookOpenCheck;
        return (
            <div className="px-5 py-10 flex flex-col items-center text-center gap-3">
                <p className="max-w-md text-sm text-gray-600">
                    {isRewrite
                        ? "AI viết lại bài theo đúng ý tưởng của bạn, sửa lỗi và nâng cấp cách diễn đạt."
                        : "Bài mẫu tham khảo cho đề này."}
                </p>
                {isRewrite && !isPro ? (
                    <button
                        type="button"
                        onClick={onUpgradePro}
                        title="Tính năng dành cho tài khoản PRO"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-sm font-bold text-amber-800 cursor-pointer"
                    >
                        <Crown className="w-4 h-4" />
                        Triển khai bài theo ý tưởng của tôi
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={() => void reveal(kind)}
                        disabled={loadingKind !== null}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                        {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Icon className="w-4 h-4" />}
                        {isRewrite
                            ? isLoading
                                ? "AI đang triển khai..."
                                : "Triển khai bài theo ý tưởng của tôi"
                            : isLoading
                                ? "Đang tải bài mẫu..."
                                : "Xem bài mẫu"}
                    </button>
                )}
                {error?.orderIndex === orderIndex && error.kind === kind && (
                    <p className="text-xs text-rose-600">{error.message}</p>
                )}
            </div>
        );
    };

    return (
        <div className="rounded-2xl bg-white border border-gray-200 shadow-2xs overflow-hidden flex flex-col lg:min-h-0">
            <div role="tablist" className="shrink-0 flex overflow-x-auto border-b border-gray-200 px-2">
                {visibleTabs.map(({ key, label, icon: Icon }) => {
                    const isActive = key === activeTab;
                    return (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => setTabState({ orderIndex, tab: key })}
                            className={`inline-flex items-center gap-1.5 whitespace-nowrap px-4 py-3 -mb-px border-b-2 text-sm font-bold transition-colors cursor-pointer ${isActive
                                ? "border-brand-blue text-brand-blue"
                                : "border-transparent text-gray-500 hover:text-gray-800"
                                }`}
                        >
                            <Icon className="w-4 h-4" />
                            {label}
                        </button>
                    );
                })}
            </div>

            <div role="tabpanel" className="lg:min-h-0 lg:overflow-y-auto">
                {activeTab === "feedback" && feedbackBody}
                {activeTab === "answer" && (
                    <>
                        <div className="px-5 py-3 border-b border-gray-100">{answerMeta}</div>
                        {answerBody}
                    </>
                )}
                {activeTab === "rewrite" &&
                    (current.rewrite
                        ? renderRevealedText(current.rewrite.level, current.rewrite.rewrite)
                        : renderRevealPrompt("rewrite"))}
                {activeTab === "sample" &&
                    (current.sample
                        ? renderRevealedText(current.sample.level, current.sample.sample_answer)
                        : renderRevealPrompt("sample"))}
            </div>
        </div>
    );
};
