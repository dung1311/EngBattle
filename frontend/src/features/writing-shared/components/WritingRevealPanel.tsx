import React, { useState } from "react";
import { BookOpenCheck, ChevronDown, ChevronRight, Crown, RefreshCw, Wand2 } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import type { WritingExamType, WritingRewriteReveal, WritingSampleAnswerReveal } from "../writingSharedTypes";

type RevealKind = "rewrite" | "sample";

interface AnswerReveals {
    rewrite?: WritingRewriteReveal;
    sample?: WritingSampleAnswerReveal;
}

interface WritingRevealPanelProps {
    examType: WritingExamType;
    orderIndex: number;
    isPro: boolean;
    onUpgradePro: () => void;
    onRevealRewrite: (orderIndex: number) => Promise<WritingRewriteReveal>;
    onRevealSampleAnswer: (orderIndex: number) => Promise<WritingSampleAnswerReveal>;
}

/**
 * Collapsible block showing a long English text.
 */
const CollapsibleText: React.FC<{ title: string; icon: React.ReactNode; text: string }> = ({ title, icon, text }) => {
    const [isOpen, setIsOpen] = useState(true);
    return (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs">
            <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm font-bold text-gray-900 cursor-pointer"
            >
                <span className="inline-flex items-center gap-2">
                    {icon}
                    {title}
                </span>
                {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {isOpen && <p className="px-5 pb-5 whitespace-pre-wrap text-[15px] leading-7 text-gray-800">{text}</p>}
        </div>
    );
};

/**
 * On-demand rewrite (Pro only) and sample answer of a graded answer; revealed content is kept per answer.
 *
 * @param examType - Exam type of the attempt, used for the level label
 * @param orderIndex - 1-based index of the answer being viewed
 * @param isPro - Whether the learner can request the rewrite
 * @param onUpgradePro - Opens the upgrade dialog for non-Pro learners
 * @param onRevealRewrite - Fetches the rewrite of an answer
 * @param onRevealSampleAnswer - Fetches the sample answer of an answer
 */
export const WritingRevealPanel: React.FC<WritingRevealPanelProps> = ({
    examType,
    orderIndex,
    isPro,
    onUpgradePro,
    onRevealRewrite,
    onRevealSampleAnswer,
}) => {
    const [reveals, setReveals] = useState<Record<number, AnswerReveals>>({});
    const [loadingKind, setLoadingKind] = useState<RevealKind | null>(null);
    const [error, setError] = useState<{ orderIndex: number; message: string } | null>(null);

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
            setError({ orderIndex, message: getErrorMessage(err) });
        } finally {
            setLoadingKind(null);
        }
    };

    const isBusy = loadingKind !== null;

    return (
        <div className="space-y-4">
            {(!current.rewrite || !current.sample) && (
                <div className="rounded-2xl bg-white border border-gray-200 shadow-2xs p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        {!current.rewrite &&
                            (isPro ? (
                                <button
                                    type="button"
                                    onClick={() => void reveal("rewrite")}
                                    disabled={isBusy}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                                >
                                    {loadingKind === "rewrite" ? (
                                        <RefreshCw className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Wand2 className="w-4 h-4" />
                                    )}
                                    {loadingKind === "rewrite" ? "AI đang viết lại..." : "Triển khai bài theo ý của tôi"}
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={onUpgradePro}
                                    title="Tính năng dành cho tài khoản PRO"
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-sm font-bold text-amber-800 cursor-pointer"
                                >
                                    <Crown className="w-4 h-4" />
                                    Triển khai bài theo ý của tôi · PRO
                                </button>
                            ))}
                        {!current.sample && (
                            <button
                                type="button"
                                onClick={() => void reveal("sample")}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-sm font-semibold text-gray-800 disabled:opacity-50 cursor-pointer"
                            >
                                {loadingKind === "sample" ? (
                                    <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                    <BookOpenCheck className="w-4 h-4 text-brand-blue" />
                                )}
                                {loadingKind === "sample" ? "Đang tải bài mẫu..." : "Xem bài mẫu"}
                            </button>
                        )}
                    </div>
                    {error?.orderIndex === orderIndex && <p className="text-xs text-rose-600">{error.message}</p>}
                </div>
            )}

            {current.rewrite && (
                <CollapsibleText
                    title={`Bài viết lại theo ý của bạn · ${levelLabel} ${current.rewrite.level}`}
                    icon={<Wand2 className="w-4 h-4 text-brand-blue" />}
                    text={current.rewrite.rewrite}
                />
            )}
            {current.sample && (
                <CollapsibleText
                    title={`Bài mẫu · ${levelLabel} ${current.sample.level}`}
                    icon={<BookOpenCheck className="w-4 h-4 text-brand-blue" />}
                    text={current.sample.sample_answer}
                />
            )}
        </div>
    );
};
