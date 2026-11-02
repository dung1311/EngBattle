/**
 * Editor form state, payload mapping and publish checklist of a writing prompt.
 */
import {
    WRITING_PUBLISH_FIELD_LABELS,
    WRITING_REQUIRED_WORDS_COUNT,
    getTaskTypeMeta,
    splitLines,
} from "./writingConstants";
import type {
    AdminWritingPromptDetail,
    WritingExamType,
    WritingGuide,
    WritingPromptContentPayload,
    WritingTaskType,
} from "./writingTypes";

export interface WritingGuideFormState {
    outline: string;
    vocabulary: string;
    structures: string;
    sampleAnswer: string;
}

export interface WritingPromptFormState {
    examType: WritingExamType;
    taskType: WritingTaskType;
    topicId: string;
    title: string;
    promptText: string;
    imageUrl: string | null;
    requiredWords: string[];
    guides: Record<string, WritingGuideFormState>;
}

export type WritingChecklistRequirement = "save" | "publish" | "optional";

export interface WritingChecklistItem {
    key: string;
    label: string;
    isDone: boolean;
    requirement: WritingChecklistRequirement;
}

const TITLE_MIN_LENGTH = 3;

const EMPTY_GUIDE: WritingGuideFormState = { outline: "", vocabulary: "", structures: "", sampleAnswer: "" };

/**
 * Builds empty guide states for every target level.
 *
 * @param levels - Target levels of the exam type
 * @returns Empty guide state keyed by level
 */
export function createEmptyGuides(levels: string[]): Record<string, WritingGuideFormState> {
    return Object.fromEntries(levels.map((level) => [level, { ...EMPTY_GUIDE }]));
}

/**
 * Converts an API guide to its editable form state.
 *
 * @param guide - Guide from the API
 * @returns Guide form state with one list item per line
 */
export function guideToFormState(guide: WritingGuide): WritingGuideFormState {
    return {
        outline: guide.outline.join("\n"),
        vocabulary: guide.vocabulary.join("\n"),
        structures: guide.structures.join("\n"),
        sampleAnswer: guide.sample_answer ?? "",
    };
}

/**
 * Checks whether a guide has every part filled.
 *
 * @param guide - Guide form state
 * @returns True when outline, vocabulary, structures and sample answer are all non-empty
 */
export function isGuideComplete(guide: WritingGuideFormState): boolean {
    return (
        splitLines(guide.outline).length > 0 &&
        splitLines(guide.vocabulary).length > 0 &&
        splitLines(guide.structures).length > 0 &&
        guide.sampleAnswer.trim() !== ""
    );
}

/**
 * Checks whether a guide has no content.
 *
 * @param guide - Guide form state
 * @returns True when every part is blank
 */
export function isGuideEmpty(guide: WritingGuideFormState): boolean {
    return (
        splitLines(guide.outline).length === 0 &&
        splitLines(guide.vocabulary).length === 0 &&
        splitLines(guide.structures).length === 0 &&
        guide.sampleAnswer.trim() === ""
    );
}

/**
 * Builds an empty form for a new prompt.
 *
 * @param examType - Exam type of the new prompt
 * @param taskType - Task type of the new prompt
 * @param levels - Target levels of the exam type
 * @returns Empty form state
 */
export function createEmptyForm(
    examType: WritingExamType,
    taskType: WritingTaskType,
    levels: string[]
): WritingPromptFormState {
    return {
        examType,
        taskType,
        topicId: "",
        title: "",
        promptText: "",
        imageUrl: null,
        requiredWords: Array.from({ length: WRITING_REQUIRED_WORDS_COUNT }, () => ""),
        guides: createEmptyGuides(levels),
    };
}

/**
 * Builds the form state from a saved prompt.
 *
 * @param detail - Prompt detail from the API
 * @param levels - Target levels of the prompt exam type
 * @returns Form state mirroring the prompt with one guide entry per configured level
 */
export function createFormFromDetail(detail: AdminWritingPromptDetail, levels: string[]): WritingPromptFormState {
    const guides = createEmptyGuides(levels);
    detail.guides.forEach((guide) => {
        guides[guide.target_level] = guideToFormState(guide);
    });
    return {
        examType: detail.exam_type,
        taskType: detail.task_type,
        topicId: detail.topic.id,
        title: detail.title,
        promptText: detail.prompt_text,
        imageUrl: detail.image_url,
        requiredWords: Array.from({ length: WRITING_REQUIRED_WORDS_COUNT }, (_, i) => detail.required_words?.[i] ?? ""),
        guides,
    };
}

/**
 * Converts the form into the API content payload.
 *
 * @param form - Editor form state
 * @returns Content payload; image and required words are sent only for task types that use them, blank guides are omitted
 */
export function buildContentPayload(form: WritingPromptFormState): WritingPromptContentPayload {
    const meta = getTaskTypeMeta(form.taskType);
    const words = form.requiredWords.map((w) => w.trim());
    return {
        topic_id: form.topicId,
        title: form.title.trim(),
        prompt_text: form.promptText.trim(),
        image_url: meta.needsImage ? form.imageUrl : null,
        required_words: meta.needsRequiredWords && words.some((w) => w) ? words : null,
        guides: Object.entries(form.guides)
            .filter(([, guide]) => !isGuideEmpty(guide))
            .map(([level, guide]) => ({
                target_level: level,
                outline: splitLines(guide.outline),
                vocabulary: splitLines(guide.vocabulary),
                structures: splitLines(guide.structures),
                sample_answer: guide.sampleAnswer.trim() || null,
            })),
    };
}

/**
 * Evaluates the save and publish requirements of the form.
 *
 * @param form - Editor form state
 * @param levels - Target levels in display order
 * @returns Checklist items in display order
 */
export function getChecklist(form: WritingPromptFormState, levels: string[]): WritingChecklistItem[] {
    const meta = getTaskTypeMeta(form.taskType);
    const items: WritingChecklistItem[] = [
        { key: "title", label: "Tiêu đề", isDone: form.title.trim().length >= TITLE_MIN_LENGTH, requirement: "save" },
        { key: "topic", label: "Chủ đề", isDone: form.topicId !== "", requirement: "save" },
        { key: "prompt_text", label: meta.promptTextLabel, isDone: form.promptText.trim() !== "", requirement: "save" },
    ];
    if (meta.needsImage) {
        items.push({ key: "image", label: WRITING_PUBLISH_FIELD_LABELS.image, isDone: form.imageUrl !== null, requirement: "publish" });
    }
    if (meta.needsRequiredWords) {
        items.push({
            key: "required_words",
            label: `${WRITING_PUBLISH_FIELD_LABELS.required_words} (${WRITING_REQUIRED_WORDS_COUNT} từ)`,
            isDone: form.requiredWords.every((w) => w.trim() !== ""),
            requirement: "publish",
        });
    }
    const completeLevels = levels.filter((level) => form.guides[level] && isGuideComplete(form.guides[level]));
    levels.forEach((level) => {
        items.push({
            key: `guide_${level}`,
            label: `Band ${level}`,
            isDone: completeLevels.includes(level),
            requirement: "optional",
        });
    });
    return items;
}
