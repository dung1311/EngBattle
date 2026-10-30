import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
    Crown,
    Lock,
    Globe,
    Copy,
    Check,
    LogOut,
    CheckCircle2,
    Clock,
    BookOpen,
    ArrowRight,
    Users,
    AlertTriangle,
    UserX,
    Settings2,
    Eye,
    EyeOff,
    KeyRound,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { RoomDetail, ParticipantInfo } from "../types";
import { roomApi } from "../api/roomApi";
import { getSafeAvatarUrl } from "../../../constants/avatars";
import { getErrorMessage } from "../../../lib/apiClient";
import { getDifficultyMeta } from "../constants/difficulty";

interface WaitingRoomPageProps {
    room: RoomDetail;
    currentUser: User;
    onLeaveRoom: (message?: string) => void;
    onStartBattle?: (room: RoomDetail) => void;
}

const MATCH_DURATIONS = [5, 10, 15, 20, 30, 45, 60];

export const WaitingRoomPage: React.FC<WaitingRoomPageProps> = ({
    room: initialRoom,
    currentUser,
    onLeaveRoom,
    onStartBattle,
}) => {
    const [room, setRoom] = useState<RoomDetail>(initialRoom);
    const [isLeaving, setIsLeaving] = useState<boolean>(false);
    const [isTogglingReady, setIsTogglingReady] = useState<boolean>(false);
    const [isStartingBattle, setIsStartingBattle] = useState<boolean>(false);
    const [isCancelModalOpen, setIsCancelModalOpen] = useState<boolean>(false);
    const [copiedCode, setCopiedCode] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    // Kick participant state
    const [kickingParticipant, setKickingParticipant] = useState<ParticipantInfo | null>(null);
    const [isKicking, setIsKicking] = useState<boolean>(false);
    const [blockKickedPlayer, setBlockKickedPlayer] = useState<boolean>(false);

    // Room settings edit state (Duration & Privacy)
    const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
    const [settingsDuration, setSettingsDuration] = useState<number>(initialRoom.match_duration_minutes || 15);
    const [privacyHasPassword, setPrivacyHasPassword] = useState<boolean>(initialRoom.has_password);
    const [privacyPassword, setPrivacyPassword] = useState<string>("");
    const [showPassword, setShowPassword] = useState<boolean>(false);
    const [isUpdatingSettings, setIsUpdatingSettings] = useState<boolean>(false);
    const [settingsError, setSettingsError] = useState<string | null>(null);

    const isHost = room.host_id === currentUser.id;

    // Filter active participants
    const activeParticipants = useMemo(() => {
        return (room.participants || []).filter(
            (p) => p.status === "joined" || p.status === "ready" || p.status === "in_battle"
        );
    }, [room.participants]);

    // Current user's participant info
    const myParticipant = useMemo(() => {
        return activeParticipants.find((p) => p.user_id === currentUser.id);
    }, [activeParticipants, currentUser.id]);

    const isMyReady = Boolean(myParticipant?.is_ready);

    // Check if match can be started (at least 2 players, all guests ready)
    const canStartMatch = useMemo(() => {
        if (!isHost) return false;
        if (activeParticipants.length < 2) return false;
        const nonHostGuests = activeParticipants.filter((p) => p.role !== "host");
        return nonHostGuests.every((p) => p.is_ready);
    }, [isHost, activeParticipants]);

    // Poll room details every 2.5s for fresh participant and ready state
    const fetchLatestRoom = useCallback(async () => {
        try {
            const latest = await roomApi.getRoomDetail(room.room_code);
            if (latest.status === "cancelled") {
                onLeaveRoom("Phòng đã bị hủy bởi chủ phòng.");
                return;
            }
            if (latest.status === "in_progress" && onStartBattle) {
                onStartBattle(latest);
                return;
            }
            // Check if current user was kicked
            const myP = latest.participants?.find((p) => p.user_id === currentUser.id);
            if (myP?.status === "kicked") {
                onLeaveRoom("Bạn đã bị chủ phòng mời ra khỏi phòng đấu.");
                return;
            }
            if (myP?.status === "blocked") {
                onLeaveRoom("Bạn đã bị chủ phòng chặn khỏi phòng đấu này.");
                return;
            }
            if (!myP) {
                onLeaveRoom("Bạn đã bị đưa ra khỏi phòng do mất kết nối quá lâu.");
                return;
            }
            setRoom(latest);
        } catch (err: unknown) {
            const errorMsg = getErrorMessage(err);
            if (
                errorMsg.includes("đã bị hủy") ||
                errorMsg.includes("không còn tồn tại") ||
                errorMsg.includes("Không tìm thấy") ||
                errorMsg.includes("410") ||
                errorMsg.includes("404")
            ) {
                onLeaveRoom("Phòng đấu này đã bị hủy hoặc không còn tồn tại.");
            }
        }
    }, [room.room_code, currentUser.id, onLeaveRoom, onStartBattle]);

    useEffect(() => {
        const interval = setInterval(() => {
            if (!document.hidden) {
                fetchLatestRoom();
            }
        }, 2500);

        const handleVisibilityChange = () => {
            if (!document.hidden) {
                fetchLatestRoom();
            }
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
            clearInterval(interval);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, [fetchLatestRoom]);

    // Warn user before reloading or leaving page while in waiting room
    useEffect(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, []);

    // Handle Copy Room Code
    const handleCopyCode = async () => {
        try {
            await navigator.clipboard.writeText(room.room_code);
            setCopiedCode(true);
            setTimeout(() => setCopiedCode(false), 2000);
        } catch {
            // Clipboard fallback
            setError("Không thể tự động sao chép mã. Vui lòng chọn và sao chép thủ công.");
        }
    };

    // Toggle Ready status (for non-host player)
    const handleToggleReady = async () => {
        if (isHost) return;
        setIsTogglingReady(true);
        setError(null);
        try {
            const updated = await roomApi.toggleReady(room.room_code, !isMyReady);
            setRoom(updated);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsTogglingReady(false);
        }
    };

    // Host starts the battle
    const handleStartBattle = async () => {
        if (!isHost || !canStartMatch) return;
        setIsStartingBattle(true);
        setError(null);
        try {
            const started = await roomApi.startBattle(room.room_code);
            setRoom(started);
            if (onStartBattle) {
                onStartBattle(started);
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsStartingBattle(false);
        }
    };

    // Confirm Leave / Cancel Room
    const handleConfirmLeave = async () => {
        setIsLeaving(true);
        setError(null);
        try {
            const result = await roomApi.leaveRoom(room.room_code);
            setIsCancelModalOpen(false);
            const msg = isHost
                ? "Đã hủy phòng thành công."
                : result.message || "Bạn đã rời khỏi phòng.";
            onLeaveRoom(msg);
        } catch (err) {
            setError(getErrorMessage(err));
            setIsLeaving(false);
        }
    };

    // Confirm Kick Player
    const handleConfirmKick = async () => {
        if (!kickingParticipant) return;
        setIsKicking(true);
        setError(null);
        try {
            const updated = await roomApi.kickPlayer(room.room_code, kickingParticipant.user_id, blockKickedPlayer);
            setRoom(updated);
            setKickingParticipant(null);
            setBlockKickedPlayer(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsKicking(false);
        }
    };

    // Open Room Settings modal
    const handleOpenSettings = () => {
        setSettingsDuration(room.match_duration_minutes || 15);
        setPrivacyHasPassword(room.has_password);
        setPrivacyPassword("");
        setSettingsError(null);
        setIsSettingsModalOpen(true);
    };

    // Save Room Settings (Duration and/or Privacy)
    const handleSaveSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        if (privacyHasPassword && (!privacyPassword || !privacyPassword.trim())) {
            setSettingsError("Vui lòng nhập mật khẩu cho phòng riêng tư.");
            return;
        }
        setIsUpdatingSettings(true);
        setSettingsError(null);
        try {
            const updated = await roomApi.updateSettings(room.room_code, {
                match_duration_minutes: settingsDuration,
                has_password: privacyHasPassword,
                password: privacyHasPassword ? privacyPassword.trim() : null,
            });
            setRoom(updated);
            setIsSettingsModalOpen(false);
            setPrivacyPassword("");
        } catch (err) {
            setSettingsError(getErrorMessage(err));
        } finally {
            setIsUpdatingSettings(false);
        }
    };

    return (
        <div className="flex-1 w-full flex flex-col bg-brand-canvas animate-fadeIn">
            {/* Main Waiting Room Content Container */}
            <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8 space-y-6">
                {/* Error Banner */}
                {error && (
                    <div
                        role="alert"
                        className="p-4 bg-red-50 border border-red-200 text-red-600 text-[13.5px] rounded-2xl flex items-center justify-between animate-fadeIn shadow-xs"
                    >
                        <span>{error}</span>
                        <button
                            type="button"
                            onClick={() => setError(null)}
                            className="text-red-500 hover:text-red-700 font-bold ml-3 cursor-pointer"
                        >
                            ×
                        </button>
                    </div>
                )}

                {/* Unified Room Header Card */}
                <div className="bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-3.5">
                    {/* Room Name */}
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight truncate">
                        {room.name}
                    </h1>

                    {/* Row: Status, Room Code & Action Button */}
                    <div className="flex items-center gap-3 flex-wrap">
                        {/* Status Badge */}
                        {isHost ? (
                            <button
                                type="button"
                                onClick={handleOpenSettings}
                                className={`inline-flex items-center gap-1.5 px-3 h-10 rounded-xl font-semibold text-[12px] border shrink-0 transition-all cursor-pointer shadow-2xs group ${room.has_password
                                    ? "bg-amber-50 hover:bg-amber-100/90 text-amber-800 border-amber-200/80"
                                    : "bg-emerald-50 hover:bg-emerald-100/90 text-emerald-800 border-emerald-200/80"
                                    }`}
                                title="Nhấp để thay đổi cài đặt phòng đấu (Thời gian thi đấu & Quyền riêng tư)"
                            >
                                {room.has_password ? (
                                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                                ) : (
                                    <Globe className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                                <span>{room.has_password ? "Riêng tư" : "Công khai"}</span>
                                <Settings2 className="w-3 h-3 opacity-60 group-hover:opacity-100 ml-0.5 text-gray-500 transition-opacity" />
                            </button>
                        ) : room.has_password ? (
                            <span className="inline-flex items-center gap-1.5 px-3 h-10 rounded-xl font-semibold text-[12px] bg-amber-50 text-amber-800 border border-amber-200/80 shrink-0">
                                <Lock className="w-3.5 h-3.5 text-amber-600" />
                                <span>Riêng tư</span>
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 h-10 rounded-xl font-semibold text-[12px] bg-emerald-50 text-emerald-800 border border-emerald-200/80 shrink-0">
                                <Globe className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Công khai</span>
                            </span>
                        )}

                        {/* Difficulty Badge */}
                        {(() => {
                            const diffMeta = getDifficultyMeta(room.exam?.difficulty);
                            return (
                                <span
                                    className={`inline-flex items-center gap-1.5 px-3 h-10 rounded-xl font-semibold text-[12px] border shrink-0 ${diffMeta.badgeClass}`}
                                    title={`Mức độ đề thi: ${diffMeta.label} — ${diffMeta.languageLevel}`}
                                >
                                    <span>Mức độ: {diffMeta.shortLabel}</span>
                                </span>
                            );
                        })()}

                        {/* Room Code Badge with Copy Button */}
                        <div className="flex items-center gap-2.5 bg-blue-50/70 border border-blue-200/80 px-3 h-10 rounded-xl shadow-2xs shrink-0">
                            <div className="flex flex-col justify-center">
                                <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider leading-none">
                                    MÃ PHÒNG
                                </span>
                                <span className="font-mono text-[16px] font-extrabold text-brand-blue tracking-widest leading-none mt-0.5">
                                    {room.room_code}
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={handleCopyCode}
                                title="Sao chép mã phòng"
                                className={`h-7.5 px-2.5 rounded-lg font-semibold text-[11.5px] border transition-all cursor-pointer flex items-center gap-1 shadow-2xs ${copiedCode
                                    ? "bg-emerald-600 border-emerald-600 text-white"
                                    : "bg-white border-blue-200 hover:border-brand-blue text-brand-blue hover:bg-blue-50"
                                    }`}
                            >
                                {copiedCode ? (
                                    <>
                                        <Check className="w-3 h-3 stroke-[2.5]" />
                                        <span>Đã chép</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy className="w-3 h-3" />
                                        <span>Sao chép mã</span>
                                    </>
                                )}
                            </button>
                        </div>

                        {/* Leave / Cancel Button */}
                        <button
                            type="button"
                            onClick={() => setIsCancelModalOpen(true)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-10 rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-100/80 text-red-600 font-semibold text-[12.5px] transition-all cursor-pointer shrink-0 shadow-2xs group"
                        >
                            <LogOut className="w-3.5 h-3.5 text-red-500 group-hover:-translate-x-0.5 transition-transform" />
                            <span>{isHost ? "Hủy phòng đấu" : "Rời phòng"}</span>
                        </button>
                    </div>
                </div>

                {/* Main 2-Column Section (Figma Frame #3:4056) */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 lg:gap-6 items-start">
                    {/* Left Column: Player Cards (Figma Frame #3:4057) */}
                    <div className="sm:col-span-7 bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                            <h2 className="text-[17px] font-bold text-gray-900 flex items-center gap-2">
                                <Users className="w-5 h-5 text-brand-blue" />
                                <span>Người chơi trong phòng</span>
                            </h2>
                            <div className="flex items-center gap-2.5">
                                <span className="px-3 py-1 rounded-full text-[12px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 shrink-0">
                                    {activeParticipants.length} / {room.max_players} người chơi
                                </span>

                                {isHost ? (
                                    <button
                                        type="button"
                                        disabled={!canStartMatch || isStartingBattle}
                                        onClick={handleStartBattle}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-xl bg-brand-blue hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed text-white font-bold text-[12.5px] transition-all cursor-pointer shadow-2xs shrink-0"
                                    >
                                        {isStartingBattle ? (
                                            <>
                                                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                                <span>Đang bắt đầu...</span>
                                            </>
                                        ) : (
                                            <>
                                                <span>Bắt đầu thi đấu</span>
                                                <ArrowRight className="w-3.5 h-3.5" />
                                            </>
                                        )}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        disabled={isTogglingReady}
                                        onClick={handleToggleReady}
                                        className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-xl font-bold text-[12.5px] transition-all cursor-pointer shadow-2xs shrink-0 ${isMyReady
                                            ? "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                                            : "bg-emerald-600 hover:bg-emerald-700 text-white"
                                            }`}
                                    >
                                        {isTogglingReady ? (
                                            <>
                                                <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                                <span>Đang lưu...</span>
                                            </>
                                        ) : isMyReady ? (
                                            <span>Hủy sẵn sàng</span>
                                        ) : (
                                            <>
                                                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                                <span>Sẵn sàng</span>
                                            </>
                                        )}
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Player Cards Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {activeParticipants.map((p) => {
                                const isMe = p.user_id === currentUser.id;
                                const isPlayerHost = p.role === "host";

                                return (
                                    <div
                                        key={p.id}
                                        className={`p-4 rounded-xl border flex flex-col justify-between space-y-3 transition-all ${isPlayerHost
                                            ? "bg-linear-to-b from-blue-50/40 to-white border-blue-200 shadow-2xs"
                                            : p.is_ready
                                                ? "bg-emerald-50/30 border-emerald-200"
                                                : "bg-gray-50/50 border-gray-200"
                                            }`}
                                    >
                                        {/* Role Header */}
                                        <div className="flex items-center justify-between">
                                            {isPlayerHost ? (
                                                <span className="text-[10px] font-extrabold tracking-wider uppercase text-brand-blue flex items-center gap-1 bg-blue-100/70 px-2 py-0.5 rounded-md">
                                                    <span>CHỦ PHÒNG</span>
                                                </span>
                                            ) : (
                                                <span className="text-[10px] font-bold tracking-wider uppercase text-gray-500 bg-gray-200/70 px-2 py-0.5 rounded-md">
                                                    NGƯỜI CHƠI
                                                </span>
                                            )}

                                            <div className="flex items-center gap-2">
                                                <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                                    <span>Đã kết nối</span>
                                                </div>

                                                {isHost && !isPlayerHost && !isMe && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setKickingParticipant(p)}
                                                        title={`Mời ${p.display_name || "người chơi"} ra khỏi phòng`}
                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200/80 transition-all cursor-pointer shadow-2xs"
                                                    >
                                                        <UserX className="w-3 h-3" />
                                                        <span>Mời ra</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {/* Avatar & Name */}
                                        <div className="flex items-center gap-3">
                                            <div className="relative shrink-0">
                                                <div className="w-12 h-12 rounded-xl bg-blue-100 overflow-hidden border border-gray-200 shadow-2xs flex items-center justify-center">
                                                    <img
                                                        src={getSafeAvatarUrl(p.avatar_url, p.user_id)}
                                                        alt={p.display_name || "Avatar"}
                                                        className="w-full h-full object-cover"
                                                        referrerPolicy="no-referrer"
                                                        onError={(e) => {
                                                            (e.target as HTMLImageElement).src =
                                                                getSafeAvatarUrl(null, p.user_id);
                                                        }}
                                                    />
                                                </div>
                                                {p.is_pro && (
                                                    <div
                                                        title="Thành viên PRO"
                                                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shadow-xs border border-white"
                                                    >
                                                        <Crown className="w-2.5 h-2.5 fill-current" />
                                                    </div>
                                                )}
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="text-[14.5px] font-bold text-gray-900 truncate">
                                                    {p.display_name || "Người chơi"}
                                                </div>
                                                <div className="text-[11.5px] text-gray-500">
                                                    {isMe ? (
                                                        <span className="text-brand-blue font-semibold">
                                                            (Bạn)
                                                        </span>
                                                    ) : (
                                                        <span>{p.is_pro ? "Thành viên PRO" : "Người chơi"}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Ready State Footer */}
                                        <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[12px]">
                                            {isPlayerHost ? (
                                                <>
                                                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold bg-emerald-100/60 px-2 py-0.5 rounded-md">
                                                        <Check className="w-3 h-3 stroke-[2.5]" />
                                                        <span>Sẵn sàng</span>
                                                    </span>
                                                    <span className="text-gray-400 text-[11px]">
                                                        Điều khiển trận
                                                    </span>
                                                </>
                                            ) : p.is_ready ? (
                                                <>
                                                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold bg-emerald-100/60 px-2 py-0.5 rounded-md">
                                                        <Check className="w-3 h-3 stroke-[2.5]" />
                                                        <span>Đã sẵn sàng</span>
                                                    </span>
                                                    <span className="text-gray-400 text-[11px]">
                                                        Chờ chủ phòng bắt đầu
                                                    </span>
                                                </>
                                            ) : (
                                                <>
                                                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold bg-amber-100/60 px-2 py-0.5 rounded-md">
                                                        <Clock className="w-3 h-3" />
                                                        <span>Đang chuẩn bị...</span>
                                                    </span>
                                                    <span className="text-gray-400 text-[11px]">
                                                        Chưa sẵn sàng
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Empty Slot Placeholder */}
                            {Array.from({
                                length: Math.max(0, room.max_players - activeParticipants.length),
                            }).map((_, idx) => (
                                <div
                                    key={`empty-${idx}`}
                                    className="p-5 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50/50 flex flex-col items-center justify-center text-center space-y-2 min-h-36"
                                >
                                    <div className="w-9 h-9 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center">
                                        <Users className="w-4 h-4" />
                                    </div>
                                    <div className="text-[13px] font-semibold text-gray-500">
                                        Vị trí người chơi trống
                                    </div>
                                    <div className="text-[11.5px] text-gray-400 max-w-xs">
                                        Mời bạn bè nhập mã{" "}
                                        <strong className="text-brand-blue font-mono font-bold">
                                            {room.room_code}
                                        </strong>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* All Ready Banner */}
                        {canStartMatch && (
                            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 animate-fadeIn">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                                <div className="text-[13px] text-emerald-900">
                                    <div className="font-bold">Tất cả người chơi đã sẵn sàng!</div>
                                    <div>
                                        {isHost
                                            ? "Bạn là chủ phòng. Hãy bấm 'Bắt đầu thi đấu' để xuất phát trận so tài."
                                            : "Đang chờ chủ phòng nhấn nút bắt đầu trận đấu..."}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Right Column: Exam Details (Figma Frame #3:4103) */}
                    <div className="sm:col-span-5 bg-white p-5 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-5">
                        <div className="flex items-center gap-2 text-[17px] font-bold text-gray-900 border-b border-gray-100 pb-4">
                            <BookOpen className="w-5 h-5 text-brand-blue" />
                            <span>Bài viết</span>
                        </div>

                        {/* Topic & Story Title */}
                        <div className="space-y-1.5">
                            <h3 className="text-[20px] font-bold text-gray-900">
                                {room.exam?.title || room.name}
                            </h3>
                        </div>

                        {/* Exam Specs List */}
                        <div className="divide-y divide-gray-100 border-y border-gray-100 py-1 text-[13px]">
                            <div className="py-2.5 flex items-center justify-between">
                                <span className="text-gray-500">Mức độ</span>
                                <span className="font-semibold text-gray-900 text-right">
                                    {getDifficultyMeta(room.exam?.difficulty).label}
                                    <span className="block text-[11px] font-normal text-gray-500">
                                        {getDifficultyMeta(room.exam?.difficulty).languageLevel}
                                    </span>
                                </span>
                            </div>
                            <div className="py-2.5 flex items-center justify-between">
                                <span className="text-gray-500">Độ dài đoạn văn</span>
                                <span className="font-semibold text-gray-900">
                                    {room.sentence_count} câu
                                </span>
                            </div>
                            {/* <div className="py-2.5 flex items-center justify-between">
                                <span className="text-gray-500">Hướng dịch</span>
                                <span className="font-semibold text-brand-blue">Việt → Anh</span>
                            </div> */}
                            <div className="py-2.5 flex items-center justify-between">
                                <span className="text-gray-500">Thời gian trận đấu</span>
                                {isHost ? (
                                    <button
                                        type="button"
                                        onClick={handleOpenSettings}
                                        className="inline-flex items-center gap-1.5 font-semibold text-brand-blue hover:text-blue-700 bg-blue-50/80 hover:bg-blue-100 px-2.5 py-1 rounded-lg transition-colors cursor-pointer group"
                                        title="Nhấp để thay đổi thời gian thi đấu"
                                    >
                                        <Clock className="w-3.5 h-3.5 text-brand-blue" />
                                        <span>{room.match_duration_minutes} phút</span>
                                        <Settings2 className="w-3 h-3 opacity-70 group-hover:opacity-100 ml-0.5" />
                                    </button>
                                ) : (
                                    <span className="font-semibold text-gray-900 flex items-center gap-1.5">
                                        <Clock className="w-3.5 h-3.5 text-gray-400" />
                                        <span>{room.match_duration_minutes} phút</span>
                                    </span>
                                )}
                            </div>
                        </div>

                    </div>
                </div>


            </main>

            {/* Cancel / Leave Confirmation Modal */}
            {isCancelModalOpen && (
                <div
                    className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => setIsCancelModalOpen(false)}
                >
                    <div
                        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                            <AlertTriangle className="w-6 h-6 stroke-[2.2]" />
                        </div>

                        <div className="text-center space-y-2">
                            <h3 className="text-[18px] font-bold text-gray-900">
                                {isHost ? "Hủy phòng đấu?" : "Rời khỏi phòng đấu?"}
                            </h3>
                            <p className="text-[13.5px] text-gray-500 leading-relaxed">
                                {isHost
                                    ? "Bạn là chủ phòng. Nếu bạn rời đi, toàn bộ phòng đấu này sẽ bị hủy bỏ và tất cả người chơi khác sẽ bị đẩy ra."
                                    : "Bạn có chắc chắn muốn rời khỏi phòng chờ thi đấu này?"}
                            </p>
                        </div>

                        <div className="pt-2 flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setIsCancelModalOpen(false)}
                                disabled={isLeaving}
                                className="flex-1 h-10.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-[13px] hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                Ở lại phòng
                            </button>

                            <button
                                type="button"
                                onClick={handleConfirmLeave}
                                disabled={isLeaving}
                                className="flex-1 h-10.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-[13px] transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                            >
                                {isLeaving ? (
                                    <>
                                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                        <span>Đang hủy...</span>
                                    </>
                                ) : (
                                    <span>{isHost ? "Xác nhận hủy phòng" : "Rời phòng"}</span>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Kick Player Confirmation Modal */}
            {kickingParticipant && (
                <div
                    className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => {
                        if (isKicking) return;
                        setKickingParticipant(null);
                        setBlockKickedPlayer(false);
                    }}
                >
                    <div
                        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                            <UserX className="w-6 h-6 stroke-[2.2]" />
                        </div>

                        <div className="text-center space-y-2">
                            <h3 className="text-[18px] font-bold text-gray-900">
                                Mời người chơi ra khỏi phòng?
                            </h3>
                            <p className="text-[13.5px] text-gray-500 leading-relaxed">
                                Bạn có chắc chắn muốn mời{" "}
                                <strong className="text-gray-900 font-semibold">
                                    {kickingParticipant.display_name || "người chơi này"}
                                </strong>{" "}
                                ra khỏi phòng chờ thi đấu?
                            </p>
                        </div>

                        <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={blockKickedPlayer}
                                onChange={(e) => setBlockKickedPlayer(e.target.checked)}
                                disabled={isKicking}
                                className="w-4 h-4 accent-red-600 cursor-pointer"
                            />
                            <span>Chặn người chơi này tham gia lại phòng</span>
                        </label>

                        <div className="pt-2 flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setKickingParticipant(null);
                                    setBlockKickedPlayer(false);
                                }}
                                disabled={isKicking}
                                className="flex-1 h-10.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-[13px] hover:bg-gray-100 transition-colors cursor-pointer"
                            >
                                Hủy bỏ
                            </button>

                            <button
                                type="button"
                                onClick={handleConfirmKick}
                                disabled={isKicking}
                                className="flex-1 h-10.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-[13px] transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                            >
                                {isKicking ? (
                                    <>
                                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                        <span>Đang mời ra...</span>
                                    </>
                                ) : (
                                    <span>Xác nhận mời ra</span>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Room Settings Modal */}
            {isSettingsModalOpen && (
                <div
                    className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => !isUpdatingSettings && setIsSettingsModalOpen(false)}
                >
                    <div
                        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-5 text-left animate-fadeIn"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-brand-blue flex items-center justify-center shrink-0">
                                <Settings2 className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="text-[17px] font-bold text-gray-900">
                                    Cài đặt phòng đấu
                                </h3>
                                <p className="text-[12px] text-gray-500">
                                    Mã phòng: <span className="font-mono font-bold text-brand-blue">{room.room_code}</span>
                                </p>
                            </div>
                        </div>

                        {settingsError && (
                            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-[12.5px]">
                                {settingsError}
                            </div>
                        )}

                        <form onSubmit={handleSaveSettings} className="space-y-5">
                            {/* Match Duration Selection */}
                            <div className="space-y-2">
                                <label className="text-[13px] font-bold text-gray-800 flex items-center gap-1.5">
                                    <Clock className="w-4 h-4 text-brand-blue" />
                                    <span>Thời gian thi đấu:</span>
                                </label>
                                <div className="grid grid-cols-4 gap-2">
                                    {MATCH_DURATIONS.map((mins) => (
                                        <button
                                            key={mins}
                                            type="button"
                                            onClick={() => setSettingsDuration(mins)}
                                            className={`py-2 px-1.5 rounded-xl text-[12.5px] font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                                                settingsDuration === mins
                                                    ? "bg-brand-blue text-white border-brand-blue shadow-xs"
                                                    : "bg-white text-gray-700 border-gray-200 hover:border-blue-200 hover:bg-blue-50/40"
                                            }`}
                                        >
                                            <span>{mins} phút</span>
                                            {mins === 15 && (
                                                <span className={`text-[10px] ${settingsDuration === mins ? "text-blue-100" : "text-gray-400"}`}>
                                                    Chuẩn
                                                </span>
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Privacy Options */}
                            <div className="space-y-2.5">
                                <label className="text-[13px] font-bold text-gray-800 flex items-center gap-1.5">
                                    <KeyRound className="w-4 h-4 text-brand-blue" />
                                    <span>Quyền riêng tư phòng:</span>
                                </label>

                                <label
                                    onClick={() => setPrivacyHasPassword(false)}
                                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                                        !privacyHasPassword
                                            ? "border-emerald-500 bg-emerald-50/50 shadow-xs"
                                            : "border-gray-200 hover:border-gray-300 bg-white"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="privacy_type"
                                        checked={!privacyHasPassword}
                                        onChange={() => setPrivacyHasPassword(false)}
                                        className="mt-1 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 font-bold text-[13.5px] text-gray-900">
                                            <Globe className="w-4 h-4 text-emerald-600" />
                                            <span>Công khai</span>
                                        </div>
                                        <p className="text-[12px] text-gray-500 mt-0.5">
                                            Bất kỳ ai có mã phòng đều có thể tham gia trực tiếp mà không cần mật khẩu.
                                        </p>
                                    </div>
                                </label>

                                <label
                                    onClick={() => setPrivacyHasPassword(true)}
                                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                                        privacyHasPassword
                                            ? "border-amber-500 bg-amber-50/50 shadow-xs"
                                            : "border-gray-200 hover:border-gray-300 bg-white"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="privacy_type"
                                        checked={privacyHasPassword}
                                        onChange={() => setPrivacyHasPassword(true)}
                                        className="mt-1 text-amber-600 focus:ring-amber-500"
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 font-bold text-[13.5px] text-gray-900">
                                            <Lock className="w-4 h-4 text-amber-600" />
                                            <span>Riêng tư (Có mật khẩu)</span>
                                        </div>
                                        <p className="text-[12px] text-gray-500 mt-0.5">
                                            Yêu cầu người chơi nhập mật khẩu để tham gia phòng đấu.
                                        </p>
                                    </div>
                                </label>
                            </div>

                            {/* Password input when Private is selected */}
                            {privacyHasPassword && (
                                <div className="space-y-1.5 pt-1 animate-fadeIn">
                                    <label className="text-[12.5px] font-semibold text-gray-700">
                                        Mật khẩu phòng:
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            value={privacyPassword}
                                            onChange={(e) => setPrivacyPassword(e.target.value)}
                                            placeholder="Nhập mật khẩu (ví dụ: 123456)"
                                            maxLength={50}
                                            className="w-full h-10.5 pl-3.5 pr-10 rounded-xl border border-gray-300 focus:border-brand-blue focus:ring-2 focus:ring-blue-100 text-[13.5px] transition-all outline-hidden"
                                            autoFocus
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                                            title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                                        >
                                            {showPassword ? (
                                                <EyeOff className="w-4 h-4" />
                                            ) : (
                                                <Eye className="w-4 h-4" />
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Actions */}
                            <div className="pt-2 flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setIsSettingsModalOpen(false)}
                                    disabled={isUpdatingSettings}
                                    className="flex-1 h-10.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-[13px] hover:bg-gray-100 transition-colors cursor-pointer"
                                >
                                    Hủy bỏ
                                </button>

                                <button
                                    type="submit"
                                    disabled={isUpdatingSettings}
                                    className="flex-1 h-10.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-semibold text-[13px] transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                                >
                                    {isUpdatingSettings ? (
                                        <>
                                            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                            <span>Đang lưu...</span>
                                        </>
                                    ) : (
                                        <span>Lưu thay đổi</span>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
