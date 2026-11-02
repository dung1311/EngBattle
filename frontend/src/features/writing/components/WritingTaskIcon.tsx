import React from "react";
import { BarChart3, Image as ImageIcon, Mail, NotebookPen } from "lucide-react";
import type { WritingTaskType } from "../writingLearnerTypes";

const TASK_ICONS: Record<WritingTaskType, React.ElementType> = {
    ielts_task1: BarChart3,
    ielts_task2: NotebookPen,
    toeic_picture_sentence: ImageIcon,
    toeic_email: Mail,
    toeic_opinion: NotebookPen,
};

/**
 * Icon representing a writing task type.
 */
export const WritingTaskIcon: React.FC<{ taskType: WritingTaskType; className?: string }> = ({ taskType, className }) => {
    const Icon = TASK_ICONS[taskType];
    return <Icon className={className} />;
};
