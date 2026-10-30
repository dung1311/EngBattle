import React, { useState } from "react";
import {
    X,
    Users,
    BookOpen,
    Crown,
    Copy,
    Check,
    Lock,
    ArrowRight,
    Swords,
} from "lucide-react";
import type { RoomSummary } from "../types";
import { getSafeAvatarUrl } from "../../../constants/avatars";
import { getTopicDisplayName } from "../constants/topics";
import { getDifficultyMeta } from "../constants/difficulty";

interface RoomInfoModalProps {
    room: RoomSummary | null;
    isOpen: boolean;
    onClose: () => void;
    onJoin: (roomCode: string, password?: string) => Promise<void>;
    isJoining: boolean;
    currentUserId?: string;
}

export const RoomInfoModal: React.FC<RoomInfoModalProps> = ({
    room,
    isOpen,
    onClose,
    onJoin,
    isJoining,
    currentUserId,
}) => {
    const [copied, setCopied] = useState(false);
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);

    if (!isOpen || !room) return null;

    const isHost = room.host_id === currentUserId;
    const isFull = room.current_players >= room.max_players;

    const handleCopyCode = async () => {
        try {
            await navigator.clipboard.writeText(room.room_code);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Clipboard fallback
        }
    };

    const handleJoin = async () => {
        setError(null);
        if (room.has_password && !password.trim()) {
            setError("Vui lòng nhập mật khẩu phòng.");
            return;
        }
        try {
            await onJoin(room.room_code, password.trim() ? password.trim() : undefined);
        } catch (err: unknown) {
            if (err instanceof Error) {
                setError(err.message);
            }
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="room-info-title"
                className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 flex flex-col gap-5 animate-scaleUp"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="flex items-start justify-between pb-3.5 border-b border-gray-100">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center shrink-0 border border-blue-100">
                            <Swords className="w-5 h-5 stroke-[2.2]" />
                        </div>
                        <div>
                            <h2
                                id="room-info-title"
                                className="text-lg font-bold text-gray-900 tracking-tight"
                            >
                                Thông tin phòng đấu
                            </h2>
                            <p className="text-[12.5px] text-gray-500 mt-0.5">
                                Chi tiết cài đặt và trạng thái phòng
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Error Banner */}
                {error && (
                    <div
                        role="alert"
                        className="p-3 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-xl flex items-center justify-between"
                    >
                        <span>{error}</span>
                        <button
                            type="button"
                            onClick={() => setError(null)}
                            className="text-red-500 hover:text-red-700 font-bold ml-2 cursor-pointer"
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* Main Content */}
                <div className="flex flex-col gap-4">
                    {/* Room Name & Code Card */}
                    <div className="p-4 rounded-xl bg-gray-50/80 border border-gray-200/80 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                Tên phòng đấu
                            </div>
                            <div className="text-[16px] font-bold text-gray-900 truncate mt-0.5">
                                {room.name}
                            </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5 bg-white border border-gray-200 px-3 py-1.5 rounded-xl shadow-2xs">
                            <span className="font-mono font-extrabold text-[15px] text-brand-blue tracking-wider">
                                {room.room_code}
                            </span>
                            <button
                                type="button"
                                onClick={handleCopyCode}
                                title="Sao chép mã"
                                className="text-gray-400 hover:text-brand-blue p-0.5 rounded cursor-pointer transition-colors"
                            >
                                {copied ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                )}
                            </button>
                        </div>
                    </div>

                    {/* Room Details Grid */}
                    <div className="grid grid-cols-2 gap-3">
                        {/* Host Info */}
                        <div className="p-3.5 rounded-xl border border-gray-200/70 bg-white shadow-2xs flex flex-col gap-1.5">
                            <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                Chủ phòng
                            </span>
                            <div className="flex items-center gap-2 min-w-0 mt-0.5">
                                <div className="relative shrink-0">
                                    <div className="w-7 h-7 rounded-full bg-blue-50 overflow-hidden border border-gray-200 flex items-center justify-center">
                                        <img
                                            src={getSafeAvatarUrl(room.host_avatar_url, room.host_id)}
                                            alt={room.host_name}
                                            className="w-full h-full object-cover"
                                            referrerPolicy="no-referrer"
                                            onError={(e) => {
                                                (e.target as HTMLImageElement).src =
                                                    getSafeAvatarUrl(null, room.host_id);
                                            }}
                                        />
                                    </div>
                                    {room.host_is_pro && (
                                        <div
                                            title="Thành viên PRO"
                                            className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 text-white flex items-center justify-center shadow-xs"
                                        >
                                            <Crown className="w-1.5 h-1.5 fill-current" />
                                        </div>
                                    )}
                                </div>
                                <span className="text-[13px] font-semibold text-gray-800 truncate">
                                    {isHost ? `${room.host_name} (Bạn)` : room.host_name}
                                </span>
                            </div>
                        </div>

                        {/* Players Count */}
                        <div className="p-3.5 rounded-xl border border-gray-200/70 bg-white shadow-2xs flex flex-col gap-1.5">
                            <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                Người chơi
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-100">
                                    <Users className="w-4 h-4" />
                                </div>
                                <span className="text-[13px] font-bold text-gray-800">
                                    {room.current_players} / {room.max_players}
                                </span>
                                <span className="text-[11px] text-emerald-600 font-medium ml-auto">
                                    {isFull ? "Đã đầy" : "Đang chờ"}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Article Title on Top + Topic & Sentence count in same card */}
                    <div className="p-4 rounded-xl border border-gray-200/80 bg-white shadow-2xs flex flex-col gap-2.5">
                        <div>
                            <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                Tiêu đề bài viết
                            </span>
                            <div
                                className="text-[15px] font-bold text-gray-900 leading-snug wrap-break-word mt-0.5"
                                title={room.exam_title || "Bài dịch chuẩn"}
                            >
                                {room.exam_title || "Bài dịch chuẩn"}
                            </div>
                        </div>

                        {/* Topic (Vietnamese) & Sentence Count in the same card */}
                        <div className="flex items-center gap-2 pt-2 border-t border-gray-100 flex-wrap">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-blue-50/80 border border-blue-100/90 text-brand-blue text-[12.5px] font-semibold">
                                <BookOpen className="w-3.5 h-3.5 text-brand-blue" />
                                <span className="truncate max-w-55" title={getTopicDisplayName(room.topic)}>
                                    {getTopicDisplayName(room.topic)}
                                </span>
                                <span className="w-1 h-1 rounded-full bg-blue-300 shrink-0" />
                                <span className="shrink-0 text-blue-600 font-bold">
                                    {room.sentence_count} câu
                                </span>
                            </div>

                            {(() => {
                                const diffMeta = getDifficultyMeta(room.difficulty);
                                return (
                                    <div
                                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[12px] font-semibold border ${diffMeta.badgeClass}`}
                                        title={`Mức độ: ${diffMeta.label} — ${diffMeta.languageLevel}`}
                                    >
                                        <span>{diffMeta.shortLabel}</span>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>

                    {/* Room Password Input (if protected) */}
                    {room.has_password && (
                        <div className="flex flex-col gap-1.5 pt-1">
                            <label className="text-[13px] font-semibold text-gray-700 flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 text-gray-400" />
                                <span>Mật khẩu phòng</span>
                                <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => {
                                    setPassword(e.target.value);
                                    setError(null);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        handleJoin();
                                    }
                                }}
                                placeholder="Nhập mật khẩu để vào phòng"
                                autoComplete="one-time-code"
                                name="room_temp_access_pin"
                                id="room_temp_access_pin"
                                data-lpignore="true"
                                data-form-type="other"
                                data-1p-ignore="true"
                                className="w-full h-11 px-3.5 border border-gray-300 rounded-xl text-[14px] text-gray-900 placeholder:text-gray-400 outline-none focus:border-brand-blue focus:ring-1 focus:ring-brand-blue transition-all bg-white"
                            />
                        </div>
                    )}
                </div>

                {/* Footer Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4.5 h-10 rounded-xl border border-gray-200 hover:bg-gray-50 text-[13px] font-semibold text-gray-600 transition-colors cursor-pointer"
                    >
                        Đóng
                    </button>
                    <button
                        type="button"
                        onClick={handleJoin}
                        disabled={isJoining || isFull}
                        className="inline-flex items-center justify-center gap-2 px-5 h-10 rounded-xl bg-brand-blue hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-[13px] transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isJoining ? (
                            <>
                                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang vào...</span>
                            </>
                        ) : isFull ? (
                            <span>Phòng đã đầy</span>
                        ) : (
                            <>
                                <span>Tham gia phòng</span>
                                <ArrowRight className="w-4 h-4" />
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};
