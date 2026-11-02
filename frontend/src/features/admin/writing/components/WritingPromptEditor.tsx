import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, DownloadCloud, RefreshCw, Save, UploadCloud } from "lucide-react";
import { getErrorMessage } from "../../../../lib/apiClient";
import { writingAdminApi } from "../writingApi";
import {
    WRITING_EXAM_OPTIONS,
    getTaskTypeMeta,
    getTaskTypesOfExam,
} from "../writingConstants";
import { useAutoDismissNotice } from "../../../../hooks/useAutoDismissNotice";
import {
    buildContentPayload,
    createEmptyForm,
    createEmptyGuides,
    createFormFromDetail,
    getChecklist,
    type WritingPromptFormState,
} from "../writingForm";
import type { AdminWritingPromptDetail, WritingExamType, WritingTopicItem } from "../writingTypes";
import { WritingGuideEditor } from "./WritingGuideEditor";
import { WritingImageUploader } from "./WritingImageUploader";
import { WritingPromptPreview } from "./WritingPromptPreview";
import { WritingTopicSelect } from "./WritingTopicSelect";
import { useConfirmDialog } from "../../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../../components/ui/Dropdown";

interface WritingPromptEditorProps {
    promptId: string | null;
    initialExamType: WritingExamType;
    targetLevels: Record<WritingExamType, string[]>;
    onBack: () => void;
}

const INPUT_CLASS =
    "w-full px-3 py-2 text-xs border border-gray-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all disabled:bg-gray-100 disabled:text-gray-500";
const LABEL_CLASS = "block text-xs font-semibold text-gray-700 mb-1";
const SECTION_CLASS = "bg-white rounded-2xl border border-gray-200 shadow-xs p-5 space-y-4";

/**
 * Two-column writing prompt editor: form on the left, live preview and publish checklist on the right.
 * Ctrl+S / Cmd+S saves the draft.
 */
export const WritingPromptEditor: React.FC<WritingPromptEditorProps> = ({
    promptId,
    initialExamType,
    targetLevels,
    onBack,
}) => {
    const { confirm } = useConfirmDialog();
    const initialForm = createEmptyForm(
        initialExamType,
        getTaskTypesOfExam(initialExamType)[0].value,
        targetLevels[initialExamType]
    );
    const [currentId, setCurrentId] = useState<string | null>(promptId);
    const [form, setForm] = useState<WritingPromptFormState>(initialForm);
    const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initialForm));
    const [isPublished, setIsPublished] = useState(false);
    const [topics, setTopics] = useState<WritingTopicItem[]>([]);
    const [topicsError, setTopicsError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(promptId !== null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useAutoDismissNotice();
    const [selectedLevel, setSelectedLevel] = useState(targetLevels[initialExamType][0]);
    const saveShortcutRef = useRef<() => void>(() => undefined);

    const levels = targetLevels[form.examType];
    const meta = getTaskTypeMeta(form.taskType);
    const checklist = getChecklist(form, levels);
    const canSave = checklist.filter((i) => i.requirement === "save").every((i) => i.isDone);
    const canPublish = checklist.filter((i) => i.requirement !== "optional").every((i) => i.isDone);
    const isDirty = JSON.stringify(form) !== savedSnapshot;
    const isLocked = currentId !== null;

    // Load the prompt being edited
    useEffect(() => {
        if (promptId === null) return;
        let isCancelled = false;
        writingAdminApi
            .getPrompt(promptId)
            .then((detail) => {
                if (isCancelled) return;
                const loadedForm = createFormFromDetail(detail, targetLevels[detail.exam_type]);
                setForm(loadedForm);
                setSavedSnapshot(JSON.stringify(loadedForm));
                setIsPublished(detail.is_published);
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
    }, [promptId, targetLevels]);

    // Load topics of the current exam type
    useEffect(() => {
        let isCancelled = false;
        writingAdminApi
            .getTopics(form.examType)
            .then((data) => {
                if (isCancelled) return;
                setTopics(data);
                setTopicsError(null);
            })
            .catch((err: unknown) => {
                if (isCancelled) return;
                setTopics([]);
                setTopicsError(getErrorMessage(err));
            });
        return () => {
            isCancelled = true;
        };
    }, [form.examType]);

    // Warn before closing the browser tab with unsaved changes
    useEffect(() => {
        if (!isDirty) return;
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [isDirty]);

    const updateForm = (patch: Partial<WritingPromptFormState>) => {
        setForm((prev) => ({ ...prev, ...patch }));
        setNotice(null);
    };

    const applySavedDetail = (detail: AdminWritingPromptDetail) => {
        const savedForm = createFormFromDetail(detail, targetLevels[detail.exam_type]);
        setForm(savedForm);
        setSavedSnapshot(JSON.stringify(savedForm));
        setCurrentId(detail.id);
        setIsPublished(detail.is_published);
    };

    const saveDraft = async (): Promise<string | null> => {
        if (!canSave) {
            const missing = checklist.filter((i) => i.requirement === "save" && !i.isDone).map((i) => i.label);
            setActionError(`Chưa thể lưu. Vui lòng nhập: ${missing.join(", ")}.`);
            return null;
        }
        setIsSaving(true);
        setActionError(null);
        try {
            const payload = buildContentPayload(form);
            const detail = currentId
                ? await writingAdminApi.updatePrompt(currentId, payload)
                : await writingAdminApi.createPrompt({ ...payload, exam_type: form.examType, task_type: form.taskType });
            applySavedDetail(detail);
            setNotice("Đã lưu câu hỏi.");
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
                title: "Unpublish câu hỏi?",
                message: "Người học sẽ không thấy câu hỏi khi luyện tập nữa.",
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
            const item = await writingAdminApi.setPromptPublished(targetId, !isPublished);
            setIsPublished(item.is_published);
            setNotice(item.is_published ? "Đã publish câu hỏi." : "Đã unpublish câu hỏi.");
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
                title: "Rời khỏi trang soạn câu hỏi?",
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

    if (isLoading) {
        return (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-gray-400">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                Đang tải câu hỏi...
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
                <span>Không tải được câu hỏi: {loadError}</span>
                <button type="button" onClick={onBack} className="font-bold underline cursor-pointer">
                    Quay lại danh sách
                </button>
            </div>
        );
    }

    // Publish requires a complete checklist; unpublish is always enabled
    const isPublishDisabled = isSaving || (!isPublished && !canPublish);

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
                    <h2 className="text-sm font-bold text-gray-900">{currentId ? "Sửa câu hỏi" : "Tạo câu hỏi mới"}</h2>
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
                        disabled={isSaving || (!isDirty && isLocked)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                    >
                        <Save className="w-4 h-4" />
                        {isSaving ? "Đang lưu..." : "Lưu nháp"}
                    </button>
                    <span title={isPublishDisabled && !isSaving ? "Hoàn thành checklist để publish" : undefined}>
                        <button
                            type="button"
                            onClick={() => void handleTogglePublish()}
                            disabled={isPublishDisabled}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs disabled:opacity-40 cursor-pointer ${isPublished
                                ? "bg-amber-500 hover:bg-amber-600 text-white"
                                : "bg-blue-600 hover:bg-blue-700 text-white"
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

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
                {/* Form column */}
                <div className="lg:col-span-3 space-y-4">
                    <section className={SECTION_CLASS}>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">Phân loại</h3>
                        <div>
                            <span className={LABEL_CLASS}>Kỳ thi {isLocked && <span className="text-gray-400 font-normal">(không đổi được sau khi lưu)</span>}</span>
                            <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1">
                                {WRITING_EXAM_OPTIONS.map((opt) => (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        disabled={isLocked}
                                        onClick={() => {
                                            updateForm({
                                                examType: opt.value,
                                                taskType: getTaskTypesOfExam(opt.value)[0].value,
                                                topicId: "",
                                                guides: createEmptyGuides(targetLevels[opt.value]),
                                            });
                                            setSelectedLevel(targetLevels[opt.value][0]);
                                        }}
                                        className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:cursor-not-allowed ${form.examType === opt.value
                                            ? "bg-white text-blue-700 shadow-xs"
                                            : "text-gray-500 hover:text-gray-800 disabled:hover:text-gray-500"
                                            }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <label className={LABEL_CLASS}>Dạng câu hỏi</label>
                            <Dropdown<WritingPromptFormState["taskType"]>
                                size="sm"
                                value={form.taskType}
                                options={getTaskTypesOfExam(form.examType)}
                                onChange={(next) => updateForm({ taskType: next })}
                                disabled={isLocked}
                                className="w-full"
                                ariaLabel="Dạng câu hỏi"
                            />
                        </div>
                        <div>
                            <label className={LABEL_CLASS}>Chủ đề</label>
                            <WritingTopicSelect
                                examType={form.examType}
                                topics={topics}
                                value={form.topicId}
                                onChange={(topicId) => updateForm({ topicId })}
                                onTopicCreated={(topic) => setTopics((prev) => [...prev, topic])}
                            />
                            {topicsError && <p className="mt-1 text-xs text-rose-600">Không tải được chủ đề: {topicsError}</p>}
                        </div>
                    </section>

                    <section className={SECTION_CLASS}>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">Nội dung đề</h3>
                        <div>
                            <label className={LABEL_CLASS}>Tiêu đề (chỉ admin thấy)</label>
                            <input
                                value={form.title}
                                onChange={(e) => updateForm({ title: e.target.value })}
                                placeholder="Ví dụ: Coffee exports 1990–2020"
                                className={INPUT_CLASS}
                            />
                        </div>
                        <div>
                            <label className={LABEL_CLASS}>{meta.promptTextLabel}</label>
                            <textarea
                                value={form.promptText}
                                onChange={(e) => updateForm({ promptText: e.target.value })}
                                rows={meta.value === "toeic_email" ? 8 : 5}
                                className={`${INPUT_CLASS} leading-relaxed`}
                            />
                        </div>
                        {meta.needsImage && (
                            <div>
                                <span className={LABEL_CLASS}>Ảnh {meta.value === "ielts_task1" ? "biểu đồ" : "tranh"}</span>
                                <WritingImageUploader imageUrl={form.imageUrl} onChange={(imageUrl) => updateForm({ imageUrl })} />
                            </div>
                        )}
                        {meta.needsRequiredWords && (
                            <div>
                                <span className={LABEL_CLASS}>Từ bắt buộc</span>
                                <div className="grid grid-cols-2 gap-3">
                                    {form.requiredWords.map((word, index) => (
                                        <input
                                            key={index}
                                            value={word}
                                            onChange={(e) =>
                                                updateForm({
                                                    requiredWords: form.requiredWords.map((w, i) => (i === index ? e.target.value : w)),
                                                })
                                            }
                                            placeholder={`Từ ${index + 1}`}
                                            className={INPUT_CLASS}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}
                    </section>

                    <WritingGuideEditor
                        form={form}
                        levels={levels}
                        selectedLevel={selectedLevel}
                        onSelectLevel={setSelectedLevel}
                        onChangeGuide={(level, guide) => updateForm({ guides: { ...form.guides, [level]: guide } })}
                    />
                </div>

                {/* Preview column */}
                <div className="lg:col-span-2 lg:sticky lg:top-4">
                    <WritingPromptPreview form={form} selectedLevel={selectedLevel} checklist={checklist} />
                </div>
            </div>
        </div>
    );
};
