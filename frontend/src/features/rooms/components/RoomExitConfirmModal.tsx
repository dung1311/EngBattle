import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";

interface RoomExitConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    isLoading?: boolean;
    roomStatus?: string;
    isHost?: boolean;
}

export const RoomExitConfirmModal: React.FC<RoomExitConfirmModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    isLoading = false,
    roomStatus = "waiting",
    isHost = false,
}) => {
    // Close on Escape key
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && isOpen && !isLoading) {
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, isLoading, onClose]);

    if (!isOpen) return null;

    // Determine context-specific messaging
    const isInBattle = roomStatus === "in_progress" || roomStatus === "evaluating";

    const { title, description, confirmText, cancelText } = isInBattle
        ? {
              title: "Rời khỏi trận đấu?",
              description:
                  "Trận so tài đang diễn ra. Nếu rời đi bây giờ, bạn sẽ bị xử thua và bài làm của bạn sẽ không được hoàn thành. Bạn có chắc chắn muốn rời trận và quay về danh sách phòng?",
              confirmText: "Xác nhận rời trận",
              cancelText: "Tiếp tục thi đấu",
          }
        : isHost
          ? {
                title: "Hủy phòng đấu?",
                description:
                    "Bạn đang là chủ phòng. Nếu bạn rời đi bây giờ, phòng đấu sẽ bị hủy bỏ và tất cả người chơi khác sẽ bị đẩy ra ngoài.",
                confirmText: "Xác nhận hủy phòng",
                cancelText: "Ở lại phòng",
            }
          : {
                title: "Rời khỏi phòng chờ?",
                description: "Bạn có chắc chắn muốn rời khỏi phòng chờ này để quay lại danh sách phòng thi?",
                confirmText: "Rời phòng",
                cancelText: "Ở lại phòng",
            };

    return (
        <div
            className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            onClick={isLoading ? undefined : onClose}
        >
            <div
                className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Close 'X' button */}
                <button
                    type="button"
                    onClick={onClose}
                    disabled={isLoading}
                    aria-label="Đóng"
                    className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1.5 rounded-xl hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                    <X className="w-5 h-5" />
                </button>

                {/* Warning Icon Badge */}
                <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                        isInBattle || isHost
                            ? "bg-red-100 text-red-600 ring-4 ring-red-50"
                            : "bg-amber-100 text-amber-600 ring-4 ring-amber-50"
                    }`}
                >
                    <AlertTriangle className="w-6 h-6 stroke-[2.2]" />
                </div>

                {/* Dialog Content */}
                <div className="text-center space-y-2">
                    <h3 className="text-[18px] font-bold text-gray-900 tracking-tight">{title}</h3>
                    <p className="text-[13.5px] text-gray-600 leading-relaxed px-2">{description}</p>
                </div>

                {/* Action Buttons */}
                <div className="pt-2 flex items-center gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isLoading}
                        className="flex-1 h-10.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-[13px] hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-50"
                    >
                        {cancelText}
                    </button>

                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={isLoading}
                        className={`flex-1 h-10.5 rounded-xl text-white font-semibold text-[13px] transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm disabled:opacity-70 ${
                            isInBattle || isHost
                                ? "bg-red-600 hover:bg-red-700 shadow-red-200"
                                : "bg-red-500 hover:bg-red-600 shadow-red-100"
                        }`}
                    >
                        {isLoading ? (
                            <>
                                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang xử lý...</span>
                            </>
                        ) : (
                            <span>{confirmText}</span>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};
