import React, { useEffect, useRef, useState } from "react";
import {
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    Clock,
    DownloadCloud,
    FileText,
    Mail,
    Plus,
    RefreshCw,
    Save,
    UploadCloud,
    X,
} from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import {
    WRITING_EXAM_OPTIONS,
    WRITING_TEST_STRUCTURE,
    getTaskTypeMeta,
    getTestSlotLabel,
} from "../writingConstants";
import { useAutoDismissNotice } from "../../../../hooks/useAutoDismissNotice";
import type {
    AdminWritingPromptItem,
    AdminWritingTestDetail,
    WritingExamType,
    WritingTestItemPayload,
} from "../writingTypes";
import { WritingPromptPicker } from "./WritingPromptPicker";
import { useConfirmDialog } from "../../../../components/ui/confirmDialogContext";

interface WritingTestEditorProps {
    testId: string | null;
    examType: WritingExamType;
    onBack: () => void;
}

const TITLE_MIN_LENGTH = 3;

interface SavedTestState {
    title: string;
    promptIds: Array<string | null>;
}

/**
 * Builds the comparable saved state of a test.
 *
 * @param title - Test title
 * @param slots - Assigned prompt per slot or null
 * @returns Trimmed title and assigned prompt identifier per slot
 */
const toSavedState = (title: string, slots: Array<AdminWritingPromptItem | null>): SavedTestState => ({
    title: title.trim(),
    promptIds: slots.map((p) => p?.id ?? null),
});

/**
 * Checks whether the editable state differs from the saved state.
 *
 * @param saved - Last saved state
 * @param title - Current title
 * @param slots - Current slot assignments
 * @returns True when the title or any slot assignment changed
 */
const isStateDirty = (saved: SavedTestState, title: string, slots: Array<AdminWritingPromptItem | null>): boolean =>
    saved.title !== title.trim() || slots.some((p, i) => (p?.id ?? null) !== saved.promptIds[i]);

/**
 * Converts slot assignments to the API item payload.
 *
 * @param slots - Assigned prompt per slot or null
 * @returns Items for filled slots with 1-based order indexes
 */
const buildItems = (slots: Array<AdminWritingPromptItem | null>): WritingTestItemPayload[] =>
    slots.flatMap((prompt, index) => (prompt ? [{ order_index: index + 1, prompt_id: prompt.id }] : []));

/**
 * Mock test editor with one fixed slot per question of the exam format. Ctrl+S / Cmd+S saves the draft.
 */
export const WritingTestEditor: React.FC<WritingTestEditorProps> = ({ testId, examType, onBack }) => {
    const { confirm } = useConfirmDialog();
    const emptySlots = WRITING_TEST_STRUCTURE[examType].map(() => null);
    const [currentId, setCurrentId] = useState<string | null>(testId);
    const [title, setTitle] = useState("");
    const [slots, setSlots] = useState<Array<AdminWritingPromptItem | null>>(emptySlots);
    const [saved, setSaved] = useState<SavedTestState>(() => toSavedState("", emptySlots));
    const [isPublished, setIsPublished] = useState(false);
    const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
    const [isLoading, setIsLoading] = useState(testId !== null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useAutoDismissNotice();
    const [pickerSlotIndex, setPickerSlotIndex] = useState<number | null>(null);
    const saveShortcutRef = useRef<() => void>(() => undefined);

    /**
     * Replaces the editor state with a test returned by the API.
     *
     * @param detail - Test detail
     */
    function applyDetail(detail: AdminWritingTestDetail) {
        const loadedSlots = detail.slots.map((slot) => slot.prompt);
        setTitle(detail.title);
        setSlots(loadedSlots);
        setSaved(toSavedState(detail.title, loadedSlots));
        setCurrentId(detail.id);
        setIsPublished(detail.is_published);
        setDurationMinutes(detail.duration_minutes);
    }

    const structure = WRITING_TEST_STRUCTURE[examType];
    const filledCount = slots.filter((p) => p !== null).length;
    const isDirty = isStateDirty(saved, title, slots);
    const canSave = title.trim().length >= TITLE_MIN_LENGTH;
    const canPublish = filledCount === structure.length;
    const examLabel = WRITING_EXAM_OPTIONS.find((o) => o.value === examType)?.label;

    // Load the test being edited
    useEffect(() => {
        if (testId === null) return;
        let isCancelled = false;
        writingAdminApi
            .getTest(testId)
            .then((detail) => {
                if (isCancelled) return;
                applyDetail(detail);
                setLoadError(null);
            })
            .catch((err: unknown) => {
                if (!isCancelled) setLoadError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled) setIsLoading(false);
            });
        return () => {
            isCancelled = true;
        };
    }, [testId]);

    // Warn before closing the browser tab with unsaved changes
    useEffect(() => {
        if (!isDirty) return;
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [isDirty]);

    const saveDraft = async (): Promise<string | null> => {
        if (!canSave) {
            setActionError(`Tiêu đề cần ít nhất ${TITLE_MIN_LENGTH} ký tự.`);
            return null;
        }
        setIsSaving(true);
        setActionError(null);
        try {
            const payload = { title: title.trim(), items: buildItems(slots) };
            const detail = currentId
                ? await writingAdminApi.updateTest(currentId, payload)
                : await writingAdminApi.createTest({ ...payload, exam_type: examType });
            applyDetail(detail);
            setNotice("Đã lưu đề thi thử.");
            return detail.id;
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
            return null;
        } finally {
            setIsSaving(false);
        }
    };

    const handleTogglePublish = async () => {
        let targetId = currentId;
        if (isPublished) {
            const confirmed = await confirm({
                title: "Unpublish đề?",
                message: "Người học sẽ không chọn được đề này để thi thử nữa.",
                confirmText: "Unpublish",
                tone: "danger",
            });
            if (!confirmed) return;
        } else if (isDirty || targetId === null) {
            targetId = await saveDraft();
        }
        if (targetId === null) return;
        setIsSaving(true);
        setActionError(null);
        try {
            const detail = await writingAdminApi.setTestPublished(targetId, !isPublished);
            applyDetail(detail);
            setNotice(detail.is_published ? "Đã publish đề thi thử." : "Đã unpublish đề thi thử.");
        } catch (err: unknown) {
            setActionError(getErrorMessage(err));
        } finally {
            setIsSaving(false);
        }
    };

    // Keep the keyboard shortcut bound to the latest save handler
    useEffect(() => {
        saveShortcutRef.current = () => {
            if (!isSaving) void saveDraft();
        };
    });

    // Bind Ctrl+S / Cmd+S to save the draft
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                saveShortcutRef.current();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    const handleBack = async () => {
        if (
            isDirty &&
            !(await confirm({
                title: "Rời khỏi trang ghép đề?",
                message: "Bạn có thay đổi chưa lưu. Rời đi sẽ mất các thay đổi này.",
                confirmText: "Rời đi",
                cancelText: "Ở lại",
                tone: "danger",
            }))
        ) {
            return;
        }
        onBack();
    };

    const setSlot = (index: number, prompt: AdminWritingPromptItem | null) => {
        setSlots((prev) => prev.map((p, i) => (i === index ? prompt : p)));
        setNotice(null);
    };

    if (isLoading) {
        return (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-gray-400">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                Đang tải đề thi thử...
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
                <span>Không tải được đề thi thử: {loadError}</span>
                <button type="button" onClick={onBack} className="font-bold underline cursor-pointer">
                    Quay lại danh sách
                </button>
            </div>
        );
    }

    const isPublishDisabled = isSaving || (!isPublished && (!canPublish || !canSave));

    return (
        <div className="space-y-4">
            {/* Toolbar */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs px-4 py-3 flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={() => void handleBack()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Danh sách
                </button>
                <div className="min-w-0">
                    <h2 className="text-sm font-bold text-gray-900">
                        {currentId ? "Sửa đề thi thử" : "Tạo đề thi thử"} · {examLabel}
                    </h2>
                    <p className="text-[11px] text-gray-500">
                        {isDirty ? "Có thay đổi chưa lưu · Ctrl+S để lưu" : "Đã lưu mọi thay đổi"}
                    </p>
                </div>
                <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${isPublished
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                >
                    {isPublished ? "Đã publish" : "Bản nháp"}
                </span>
                <div className="ml-auto flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void saveDraft()}
                        disabled={isSaving || (!isDirty && currentId !== null)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                    >
                        <Save className="w-4 h-4" />
                        {isSaving ? "Đang lưu..." : "Lưu nháp"}
                    </button>
                    <span title={isPublishDisabled && !isSaving ? "Ghép đủ câu và nhập tiêu đề để publish" : undefined}>
                        <button
                            type="button"
                            onClick={() => void handleTogglePublish()}
                            disabled={isPublishDisabled}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-xs disabled:opacity-40 cursor-pointer ${isPublished ? "bg-amber-500 hover:bg-amber-600" : "bg-blue-600 hover:bg-blue-700"
                                }`}
                        >
                            {isPublished ? <DownloadCloud className="w-4 h-4" /> : <UploadCloud className="w-4 h-4" />}
                            {isPublished ? "Unpublish" : isDirty ? "Lưu & Publish" : "Publish"}
                        </button>
                    </span>
                </div>
            </div>

            {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    {actionError}
                </div>
            )}
            {notice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    {notice}
                </div>
            )}

            {/* Title & meta */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-5 space-y-3">
                <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Tiêu đề đề thi</label>
                    <input
                        value={title}
                        onChange={(e) => {
                            setTitle(e.target.value);
                            setNotice(null);
                        }}
                        placeholder={`Ví dụ: ${examLabel} Writing Test 1`}
                        className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600">
                    <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-gray-400" />
                        Thời gian: {durationMinutes !== null ? `${durationMinutes} phút` : "theo cấu hình kỳ thi (hiện sau khi lưu)"}
                    </span>
                    <span className="font-semibold">
                        Đã ghép{" "}
                        <span className={canPublish ? "text-emerald-600" : "text-amber-600"}>
                            {filledCount}/{structure.length}
                        </span>{" "}
                        câu
                    </span>
                </div>
                {isPublished && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Đề đang publish nên chỉ sửa được tiêu đề. Unpublish để đổi câu hỏi.
                    </p>
                )}
            </div>

            {/* Slots */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs divide-y divide-gray-100">
                {structure.map((taskType, index) => {
                    const prompt = slots[index];
                    const taskMeta = getTaskTypeMeta(taskType);
                    const slotLabel = getTestSlotLabel(examType, index + 1);
                    const otherTestCount = prompt ? prompt.test_count - (saved.promptIds.includes(prompt.id) ? 1 : 0) : 0;
                    return (
                        <div key={index} className="px-5 py-3 flex flex-wrap items-center gap-3">
                            <div className="w-28 shrink-0">
                                <p className="text-xs font-bold text-gray-900">{slotLabel}</p>
                                <p className="text-[11px] text-gray-500">{taskMeta.shortLabel}</p>
                            </div>
                            {prompt ? (
                                <div className="flex-1 min-w-0 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
                                    {prompt.image_url ? (
                                        <img src={prompt.image_url} alt="" className="w-12 h-9 rounded-md object-cover border border-gray-200 shrink-0" />
                                    ) : (
                                        <div className="w-12 h-9 rounded-md bg-white border border-gray-200 flex items-center justify-center text-gray-400 shrink-0">
                                            {taskType === "toeic_email" ? <Mail className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                                        </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold text-gray-900 truncate">{prompt.title}</p>
                                        <p className="text-[11px] text-gray-500">{prompt.topic.name}</p>
                                    </div>
                                    {otherTestCount > 0 && (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 shrink-0">
                                            <AlertTriangle className="w-3.5 h-3.5" />
                                            Dùng trong {otherTestCount} đề khác
                                        </span>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setPickerSlotIndex(index)}
                                        disabled={isPublished}
                                        className="text-[11px] font-semibold text-blue-700 hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed shrink-0"
                                    >
                                        Đổi
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSlot(index, null)}
                                        disabled={isPublished}
                                        className="p-1 rounded-md text-gray-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed shrink-0"
                                        title="Gỡ câu"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setPickerSlotIndex(index)}
                                    disabled={isPublished}
                                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-gray-300 px-3 py-2.5 text-xs font-semibold text-gray-500 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                >
                                    <Plus className="w-4 h-4" />
                                    Chọn câu
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {pickerSlotIndex !== null && (
                <WritingPromptPicker
                    examType={examType}
                    taskType={structure[pickerSlotIndex]}
                    slotLabel={getTestSlotLabel(examType, pickerSlotIndex + 1)}
                    excludedPromptIds={slots.flatMap((p, i) => (p && i !== pickerSlotIndex ? [p.id] : []))}
                    onSelect={(prompt) => {
                        setSlot(pickerSlotIndex, prompt);
                        setPickerSlotIndex(null);
                    }}
                    onClose={() => setPickerSlotIndex(null)}
                />
            )}
        </div>
    );
};
