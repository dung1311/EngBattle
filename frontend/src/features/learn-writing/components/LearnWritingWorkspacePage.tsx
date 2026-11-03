import React, { useEffect, useState } from "react";
import { ArrowLeft, Lightbulb, RefreshCw, Send, Trash2 } from "lucide-react";
import { getErrorMessage } from "../../../lib/apiClient";
import { WritingAnswerEditor } from "../../writing-shared/components/WritingAnswerEditor";
import { WritingAttemptAlerts } from "../../writing-shared/components/WritingAttemptAlerts";
import { WritingPromptPanel } from "../../writing-shared/components/WritingPromptPanel";
import { WritingResultView } from "../../writing-shared/components/WritingResultView";
import { WritingScoreBar } from "../../writing-shared/components/WritingScoreBar";
import { useWritingAnswerDrafts } from "../../writing-shared/useWritingAnswerDrafts";
import { useWritingGradingPoll, useWritingSaveShortcut } from "../../writing-shared/useWritingWorkspaceEffects";
import { WRITING_STATUS_META, countWords } from "../../writing-shared/writingSharedConstants";
import { learnWritingApi } from "../learnWritingApi";
import type { DraftFeedback, LearnAttemptDetail, LearnWritingMeta } from "../learnWritingTypes";
import { getPendingDraftFeedback, resumeDraftFeedbackTask } from "../draftFeedbackTask";
import { LearnWritingDraftFeedbackCard } from "./LearnWritingDraftFeedbackCard";
import { LearnWritingGuidePanel } from "./LearnWritingGuidePanel";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";
import { NoticeToast, type NoticeToastState } from "../../../components/ui/NoticeToast";
import { useAutoDismissNotice } from "../../../hooks/useAutoDismissNotice";

/**
 * Apply the request counters returned with a draft feedback to an attempt.
 *
 * @param attempt - Current attempt, or null while loading
 * @param orderIndex - 1-based answer index the feedback belongs to
 * @param feedback - Draft feedback
 * @returns The attempt with updated daily remaining requests and answer request count
 */
const withFeedbackCounters = (
    attempt: LearnAttemptDetail | null,
    orderIndex: number,
    feedback: DraftFeedback
): LearnAttemptDetail | null =>
    attempt
        ? {
              ...attempt,
              draft_feedback_daily_remaining: feedback.daily_remaining,
              answers: attempt.answers.map((a) =>
                  a.order_index === orderIndex ? { ...a, hint_count: feedback.hint_count } : a
              ),
          }
        : attempt;

interface LearnWritingWorkspacePageProps {
    attemptId: string;
    meta: LearnWritingMeta;
    isPro: boolean;
    onUpgradePro: () => void;
    onQuotasChanged: () => void;
    onBack: () => void;
}

/**
 * Untimed practice workspace: prompt with band-based hints, answer editor with local autosave and Pro server save,
 * draft feedback requests, submission, grading wait and results.
 */
export const LearnWritingWorkspacePage: React.FC<LearnWritingWorkspacePageProps> = ({
    attemptId,
    meta,
    isPro,
    onUpgradePro,
    onQuotasChanged,
    onBack,
}) => {
    const { confirm } = useConfirmDialog();
    const [attempt, setAttempt] = useState<LearnAttemptDetail | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isBusy, setIsBusy] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useAutoDismissNotice<NoticeToastState>();
    const [draftFeedback, setDraftFeedback] = useState<DraftFeedback | null>(null);
    const [pendingFeedback] = useState(() => getPendingDraftFeedback(attemptId));
    const [isFeedbackLoading, setIsFeedbackLoading] = useState(pendingFeedback !== null);
    const drafts = useWritingAnswerDrafts(attemptId, isPro, learnWritingApi.saveAnswer);
    const { loadDrafts } = drafts;

    const isEditable = attempt?.status === "in_progress";
    const isAwaitingGrade = attempt?.status === "submitted" || attempt?.status === "grading";

    // Load the attempt
    useEffect(() => {
        let isCancelled = false;
        learnWritingApi
            .getAttempt(attemptId)
            .then((detail) => {
                if (isCancelled) return;
                setAttempt(detail);
                loadDrafts(detail);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLoadError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [attemptId, loadDrafts]);

    // Resume the draft feedback task awaited before a reload
    useEffect(() => {
        if (!pendingFeedback) return;
        let isCancelled = false;
        resumeDraftFeedbackTask(attemptId, pendingFeedback)
            .then((feedback) => {
                if (isCancelled) return;
                setDraftFeedback(feedback);
                setAttempt((prev) => withFeedbackCounters(prev, pendingFeedback.orderIndex, feedback));
            })
            .catch((err: unknown) => {
                if (!isCancelled) setActionError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsFeedbackLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [attemptId, pendingFeedback]);

    useWritingGradingPoll<LearnAttemptDetail>(attemptId, isAwaitingGrade, learnWritingApi.getAttempt, setAttempt, setActionError);

    const saveDrafts = async () => {
        if (!isEditable) return;
        setIsBusy(true);
        setActionError(null);
        try {
            const message = await drafts.saveDrafts();
            setNotice({ message, tone: isPro ? "success" : "upgrade" });
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    useWritingSaveShortcut(() => {
        if (!isBusy) void saveDrafts();
    });

    const submit = async () => {
        if (!attempt || !isEditable) return;
        const answer = attempt.answers[0];
        const isShort = answer.min_words !== null && countWords(drafts.contents[answer.order_index] ?? "") < answer.min_words;
        const confirmed = await confirm({
            title: "Nộp bài?",
            message: isShort
                ? "Bài chưa đủ số từ tối thiểu. Sau khi nộp bạn không thể sửa nữa."
                : "Sau khi nộp bạn không thể sửa nữa.",
            confirmText: "Nộp bài",
            cancelText: "Viết tiếp",
        });
        if (!confirmed) return;
        setIsBusy(true);
        setActionError(null);
        try {
            const detail = await learnWritingApi.submitAttempt(
                attempt.id,
                attempt.answers.map((a) => ({ order_index: a.order_index, content: drafts.contents[a.order_index] ?? "" }))
            );
            drafts.clearDrafts(attempt.answers.map((a) => a.order_index));
            setAttempt(detail);
            loadDrafts(detail);
            onQuotasChanged();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    const abandon = async () => {
        if (!attempt) return;
        const confirmed = await confirm({
            title: "Bỏ bài luyện tập này?",
            message: "Nội dung đang viết sẽ bị xóa.",
            confirmText: "Bỏ bài",
            cancelText: "Viết tiếp",
            tone: "danger",
        });
        if (!confirmed) return;
        setIsBusy(true);
        setActionError(null);
        try {
            await learnWritingApi.abandonAttempt(attempt.id);
            drafts.clearDrafts(attempt.answers.map((a) => a.order_index));
            onBack();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
            setIsBusy(false);
        }
    };

    const requestFeedback = async (orderIndex: number) => {
        if (!attempt) return;
        setIsFeedbackLoading(true);
        setActionError(null);
        try {
            const feedback = await learnWritingApi.requestDraftFeedback(attempt.id, orderIndex, drafts.contents[orderIndex] ?? "");
            setDraftFeedback(feedback);
            setAttempt((prev) => withFeedbackCounters(prev, orderIndex, feedback));
            onQuotasChanged();
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsFeedbackLoading(false);
        }
    };

    const regrade = async () => {
        if (!attempt) return;
        setIsBusy(true);
        setActionError(null);
        try {
            setAttempt(await learnWritingApi.regradeAttempt(attempt.id));
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsBusy(false);
        }
    };

    const changeLevel = async (level: string) => {
        if (!attempt) return;
        setActionError(null);
        try {
            const detail = await learnWritingApi.updateTargetLevel(attempt.id, level);
            setAttempt((prev) => (prev ? { ...prev, target_level: detail.target_level } : prev));
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        }
    };

    if (loadError) {
        return (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-3">
                <span>Không mở được bài làm: {loadError}</span>
                <button type="button" onClick={onBack} className="font-bold underline cursor-pointer">
                    Quay lại
                </button>
            </div>
        );
    }

    if (!attempt) {
        return (
            <div className="py-20 flex items-center justify-center gap-2 text-sm text-gray-400">
                <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                Đang mở bài làm...
            </div>
        );
    }

    const examMeta = meta.exams.find((e) => e.exam_type === attempt.exam_type);
    const answer = attempt.answers[0];
    const statusMeta = WRITING_STATUS_META[attempt.status];
    const feedbackCaps = [
        attempt.draft_feedback_limit === null ? null : attempt.draft_feedback_limit - answer.hint_count,
        attempt.draft_feedback_daily_remaining,
    ].filter((cap): cap is number => cap !== null);
    const feedbackRemaining = feedbackCaps.length > 0 ? Math.max(0, Math.min(...feedbackCaps)) : null;
    const isGraded = attempt.status === "graded";
    const isScoreShown = isGraded && attempt.overall_score !== null;

    return (
        <div className="space-y-5">
            {/* Breadcrumb */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                    <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Học Writing / Viết bài
                    </button>
                </div>
                {!isEditable && !isScoreShown && (
                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${statusMeta.badgeClass}`}
                    >
                        {isAwaitingGrade && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                        {isAwaitingGrade ? "Đang chấm điểm" : statusMeta.label}
                    </span>
                )}
            </div>

            <WritingAttemptAlerts
                attempt={attempt}
                isBusy={isBusy}
                onRegrade={() => void regrade()}
                actionError={actionError}
                restoreOffers={drafts.restoreOffers}
                onRestoreLocal={drafts.restoreLocalDrafts}
                onKeepServer={drafts.keepServerDrafts}
            />

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
                <div className="lg:col-span-2 lg:sticky lg:top-19 lg:max-h-[calc(100vh-5.75rem)] lg:overflow-y-auto">
                    <WritingPromptPanel
                        answer={answer}
                        requirementNote="Bạn có thể viết theo nhịp của mình và quay lại bất cứ lúc nào."
                    >
                        {examMeta && attempt.target_level && (
                            <LearnWritingGuidePanel
                                attemptId={attempt.id}
                                examType={attempt.exam_type}
                                levels={examMeta.target_levels}
                                targetLevel={attempt.target_level}
                                canChangeLevel={isEditable}
                                onChangeLevel={(level) => void changeLevel(level)}
                            />
                        )}
                        {isEditable && draftFeedback && (
                            <LearnWritingDraftFeedbackCard feedback={draftFeedback} onClose={() => setDraftFeedback(null)} />
                        )}
                    </WritingPromptPanel>
                </div>

                <div
                    className={`lg:col-span-3 space-y-4 ${isGraded ? "lg:sticky lg:top-19 lg:max-h-[calc(100vh-5.75rem)] lg:flex lg:flex-col" : ""}`}
                >
                    {isGraded ? (
                        <>
                            {isScoreShown && <WritingScoreBar attempt={attempt} answer={answer} />}
                            <WritingResultView
                                examType={attempt.exam_type}
                                answer={answer}
                                isPro={isPro}
                                onUpgradePro={onUpgradePro}
                                onRevealRewrite={(orderIndex) => learnWritingApi.revealRewrite(attempt.id, orderIndex)}
                                onRevealSampleAnswer={(orderIndex) => learnWritingApi.revealSampleAnswer(attempt.id, orderIndex)}
                            />
                        </>
                    ) : (
                        <WritingAnswerEditor
                            content={drafts.contents[answer.order_index] ?? ""}
                            onChange={(value) => {
                                setNotice(null);
                                drafts.updateContent(answer.order_index, value);
                            }}
                            isEditable={isEditable}
                            isPro={isPro}
                            minWords={answer.min_words}
                            localSavedAt={drafts.localSavedAt}
                            localSaveFailed={drafts.localSaveFailed}
                            serverSavedAt={drafts.serverSavedAt}
                        />
                    )}

                    {/* Actions */}
                    {isEditable && (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => void abandon()}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                            >
                                <Trash2 className="w-4 h-4" />
                                Bỏ bài này
                            </button>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => void requestFeedback(answer.order_index)}
                                    disabled={isBusy || isFeedbackLoading || feedbackRemaining === 0}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-white text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50 cursor-pointer"
                                    title="AI xem bản nháp và gợi ý bước tiếp theo, không chấm điểm"
                                >
                                    {isFeedbackLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
                                    {isFeedbackLoading
                                        ? "AI đang xem bài..."
                                        : feedbackRemaining === null
                                          ? "Xin gợi ý"
                                          : `Xin gợi ý (còn ${feedbackRemaining} lượt)`}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void submit()}
                                    disabled={isBusy}
                                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                                >
                                    <Send className="w-4 h-4" />
                                    Nộp bài & nhận nhận xét
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <NoticeToast
                notice={notice}
                onClose={() => setNotice(null)}
                actionLabel={notice?.tone === "upgrade" ? "Nâng cấp PRO" : undefined}
                onAction={() => {
                    setNotice(null);
                    onUpgradePro();
                }}
            />
        </div>
    );
};
