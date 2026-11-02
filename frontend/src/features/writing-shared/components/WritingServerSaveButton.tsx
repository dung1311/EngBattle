import React from "react";
import { Crown, Save } from "lucide-react";

interface WritingServerSaveButtonProps {
    isPro: boolean;
    disabled: boolean;
    onSave: () => void;
    onUpgradePro: () => void;
}

/**
 * Saves drafts to the account for Pro learners, or opens the upgrade dialog for other learners.
 */
export const WritingServerSaveButton: React.FC<WritingServerSaveButtonProps> = ({ isPro, disabled, onSave, onUpgradePro }) =>
    isPro ? (
        <button
            type="button"
            onClick={onSave}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
        >
            <Save className="w-4 h-4" />
            Lưu lên tài khoản
        </button>
    ) : (
        <button
            type="button"
            onClick={onUpgradePro}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
            title="Tài khoản PRO lưu bài lên tài khoản để viết tiếp trên máy khác"
        >
            <Crown className="w-4 h-4" />
            Lưu lên tài khoản · PRO
        </button>
    );
