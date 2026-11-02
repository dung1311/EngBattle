import React from "react";
import { RefreshCw } from "lucide-react";

interface WritingMetaStatusProps {
    error: string | null;
    onRetry: () => void;
}

/**
 * Full-page loading spinner, or the configuration load error with a retry action.
 */
export const WritingMetaStatus: React.FC<WritingMetaStatusProps> = ({ error, onRetry }) => (
    <div className="flex-1 flex items-center justify-center p-8 bg-brand-canvas">
        {error ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-3">
                <span>Không tải được cấu hình Writing: {error}</span>
                <button type="button" onClick={onRetry} className="font-bold underline cursor-pointer">
                    Thử lại
                </button>
            </div>
        ) : (
            <span className="inline-flex items-center gap-2 text-sm text-gray-400">
                <RefreshCw className="w-4 h-4 animate-spin text-brand-blue" />
                Đang tải...
            </span>
        )}
    </div>
);
