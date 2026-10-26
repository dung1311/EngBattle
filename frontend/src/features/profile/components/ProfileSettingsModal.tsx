import React from "react";
import { ProfileSetup } from "./ProfileSetup";
import type { User } from "../../../types/user";
import { X } from "lucide-react";

interface ProfileSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
    user: User;
    onUpdateComplete: (updated: User) => void;
    isMandatory?: boolean;
}

export const ProfileSettingsModal: React.FC<ProfileSettingsModalProps> = ({
    isOpen,
    onClose,
    user,
    onUpdateComplete,
    isMandatory = false,
}) => {
    if (!isOpen) return null;

    return (
        <div 
            className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs animate-fadeIn p-4 sm:p-6"
            onClick={isMandatory ? undefined : onClose}
        >
            <div className="min-h-full flex items-center justify-center py-8 sm:py-12">
                <div
                    className="relative w-full max-w-lg my-auto"
                    onClick={(e) => e.stopPropagation()}
                >
                    {!isMandatory && (
                        <button
                            type="button"
                            onClick={onClose}
                            title="Đóng"
                            className="absolute -top-3.5 -right-3.5 w-8 h-8 rounded-full bg-white text-gray-500 hover:text-gray-800 shadow-md flex items-center justify-center border border-gray-200 z-10 cursor-pointer transition-colors hover:bg-gray-50"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}

                    <ProfileSetup
                        user={user}
                        isMandatory={isMandatory}
                        onComplete={(updated) => {
                            onUpdateComplete(updated);
                        }}
                        onClose={onClose}
                    />
                </div>
            </div>
        </div>
    );
};
