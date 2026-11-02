import React from "react";
import { SearchX } from "lucide-react";

interface NotFoundModalProps {
    onGoHome: () => void;
}

/**
 * Blocking modal shown when the current URL does not match any client-side route.
 *
 * @param onGoHome - Callback that navigates back to the room list.
 */
export const NotFoundModal: React.FC<NotFoundModalProps> = ({ onGoHome }) => (
    <div className="min-h-screen bg-brand-canvas flex items-center justify-center p-4">
        <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="not-found-title"
            aria-describedby="not-found-description"
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-center animate-fadeIn"
        >
            <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto bg-blue-100 text-brand-blue ring-4 ring-blue-50">
                <SearchX className="w-6 h-6 stroke-[2.2]" />
            </div>

            <div className="space-y-2">
                <p className="text-[40px] font-black text-gray-900 leading-none tracking-tight">404</p>
                <h3 id="not-found-title" className="text-[18px] font-bold text-gray-900 tracking-tight">
                    Trang không tồn tại
                </h3>
                <p id="not-found-description" className="text-[13.5px] text-gray-600 leading-relaxed px-2">
                    Đường dẫn không tồn tại hoặc đã bị thay đổi.
                </p>
            </div>

            <div className="pt-2">
                <button
                    type="button"
                    onClick={onGoHome}
                    autoFocus
                    className="w-full h-10.5 rounded-xl bg-brand-blue hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-[13.5px] transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                >
                    <span>Về trang</span>
                </button>
            </div>
        </div>
    </div>
);
