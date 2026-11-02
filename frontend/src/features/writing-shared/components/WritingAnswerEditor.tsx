import React from "react";
import { Cloud, HardDrive } from "lucide-react";
import { countWords, formatTime } from "../writingSharedConstants";

interface WritingAnswerEditorProps {
    content: string;
    onChange: (value: string) => void;
    isEditable: boolean;
    isPro: boolean;
    minWords: number | null;
    localSavedAt: string | null;
    localSaveFailed: boolean;
    serverSavedAt: string | null;
}

/**
 * Answer editor card: local and server save status, text area and word count against the minimum.
 */
export const WritingAnswerEditor: React.FC<WritingAnswerEditorProps> = ({
    content,
    onChange,
    isEditable,
    isPro,
    minWords,
    localSavedAt,
    localSaveFailed,
    serverSavedAt,
}) => {
    const words = countWords(content);
    return (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs flex flex-col">
            <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-gray-900">Bài làm của bạn</h2>
                {isEditable && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
                        <span className={`inline-flex items-center gap-1 ${localSaveFailed ? "text-rose-600" : ""}`}>
                            <HardDrive className="w-3.5 h-3.5" />
                            {localSaveFailed
                                ? "Không lưu được trên thiết bị (trình duyệt chặn bộ nhớ)"
                                : localSavedAt
                                    ? `Đã lưu trên thiết bị · ${formatTime(localSavedAt)}`
                                    : "Tự lưu trên thiết bị khi bạn gõ"}
                        </span>
                        {isPro && (
                            <span className="inline-flex items-center gap-1">
                                <Cloud className="w-3.5 h-3.5" />
                                {serverSavedAt ? `Đã lưu lên tài khoản · ${formatTime(serverSavedAt)}` : "Chưa lưu lên tài khoản · Ctrl+S"}
                            </span>
                        )}
                    </div>
                )}
            </div>
            <textarea
                value={content}
                onChange={(e) => onChange(e.target.value)}
                readOnly={!isEditable}
                placeholder={isEditable ? "Bắt đầu viết bài bằng tiếng Anh..." : ""}
                spellCheck={false}
                className="flex-1 min-h-105 px-5 py-4 text-[15px] leading-7 text-gray-900 outline-none resize-y rounded-none bg-transparent"
            />
            <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between text-xs">
                <span className="font-bold text-gray-900">{words} từ</span>
                {minWords !== null && (
                    <span className={words >= minWords ? "text-emerald-600" : "text-gray-500"}>
                        Yêu cầu tối thiểu {minWords} từ
                        {words < minWords ? ` · Còn ${minWords - words} từ` : " · Đã đạt"}
                    </span>
                )}
            </div>
        </div>
    );
};
