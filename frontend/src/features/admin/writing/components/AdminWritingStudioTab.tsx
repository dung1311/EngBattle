import React, { useEffect, useState } from "react";
import { PenLine, RefreshCw } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import { WRITING_EXAM_OPTIONS } from "../writingConstants";
import type { WritingExamType } from "../writingTypes";
import { WritingPromptEditor } from "./WritingPromptEditor";
import { WritingPromptList } from "./WritingPromptList";
import { WritingTestEditor } from "./WritingTestEditor";
import { WritingTestList } from "./WritingTestList";
import { WritingAttemptMonitor } from "./WritingAttemptMonitor";
import { WritingTopicManager } from "./WritingTopicManager";

type StudioSection = "prompts" | "tests" | "attempts" | "topics";

type EditorTarget = { kind: "prompt"; promptId: string | null } | { kind: "test"; testId: string | null } | null;

const SECTION_OPTIONS: Array<{ value: StudioSection; label: string }> = [
    { value: "prompts", label: "Câu hỏi" },
    { value: "tests", label: "Đề thi thử" },
    { value: "attempts", label: "Bài làm" },
    { value: "topics", label: "Chủ đề" },
];

/**
 * Admin Writing Studio: prompt bank, mock tests and topic management per exam type, with full-page editors.
 */
export const AdminWritingStudioTab: React.FC = () => {
    const [examType, setExamType] = useState<WritingExamType>("ielts");
    const [section, setSection] = useState<StudioSection>("prompts");
    const [editorTarget, setEditorTarget] = useState<EditorTarget>(null);
    const [targetLevels, setTargetLevels] = useState<Record<WritingExamType, string[]> | null>(null);
    const [levelsError, setLevelsError] = useState<string | null>(null);
    const [levelsReloadKey, setLevelsReloadKey] = useState(0);

    // Fetch configured target levels of every exam type
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getTargetLevels()
            .then((res) => {
                if (isCancelled) return;
                setTargetLevels(res.levels);
                setLevelsError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLevelsError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [levelsReloadKey]);

    if (editorTarget?.kind === "prompt") {
        if (!targetLevels) {
            return levelsError ? (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
                    <span>Không tải được danh sách mức band: {levelsError}</span>
                    <button
                        type="button"
                        onClick={() => {
                            setLevelsError(null);
                            setLevelsReloadKey((k) => k + 1);
                        }}
                        className="font-bold underline cursor-pointer"
                    >
                        Thử lại
                    </button>
                </div>
            ) : (
                <div className="py-16 flex items-center justify-center gap-2 text-xs text-gray-400">
                    <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                    Đang tải cấu hình mức band...
                </div>
            );
        }
        return (
            <WritingPromptEditor
                key={editorTarget.promptId ?? "new"}
                promptId={editorTarget.promptId}
                initialExamType={examType}
                targetLevels={targetLevels}
                onBack={() => setEditorTarget(null)}
            />
        );
    }

    if (editorTarget?.kind === "test") {
        return (
            <WritingTestEditor
                key={editorTarget.testId ?? "new"}
                testId={editorTarget.testId}
                examType={examType}
                onBack={() => setEditorTarget(null)}
            />
        );
    }

    const tabClass = (isActive: boolean) =>
        `px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${isActive ? "bg-white text-blue-700 shadow-xs" : "text-blue-100 hover:text-white"
        }`;

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="bg-linear-to-r from-blue-600 to-indigo-700 rounded-xl p-5 text-white shadow-xs space-y-4">
                <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-white/10">
                        <PenLine className="w-5 h-5 text-yellow-300" />
                    </div>
                    <div>
                        <h2 className="text-base font-bold">Writing Studio</h2>
                        <p className="text-xs text-blue-100">Ngân hàng câu hỏi và đề thi thử Writing IELTS Academic & TOEIC</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex rounded-xl bg-white/10 p-1">
                        {WRITING_EXAM_OPTIONS.map((opt) => (
                            <button key={opt.value} type="button" onClick={() => setExamType(opt.value)} className={tabClass(examType === opt.value)}>
                                {opt.label}
                            </button>
                        ))}
                    </div>
                    <div className="inline-flex rounded-xl bg-white/10 p-1">
                        {SECTION_OPTIONS.map((opt) => (
                            <button key={opt.value} type="button" onClick={() => setSection(opt.value)} className={tabClass(section === opt.value)}>
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {section === "prompts" && (
                <WritingPromptList
                    key={examType}
                    examType={examType}
                    onCreate={() => setEditorTarget({ kind: "prompt", promptId: null })}
                    onEdit={(promptId) => setEditorTarget({ kind: "prompt", promptId })}
                />
            )}
            {section === "tests" && (
                <WritingTestList
                    key={examType}
                    examType={examType}
                    onCreate={() => setEditorTarget({ kind: "test", testId: null })}
                    onEdit={(testId) => setEditorTarget({ kind: "test", testId })}
                />
            )}
            {section === "attempts" && <WritingAttemptMonitor key={examType} examType={examType} />}
            {section === "topics" && <WritingTopicManager key={examType} examType={examType} />}
        </div>
    );
};
