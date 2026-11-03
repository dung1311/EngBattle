import React, { useState, useRef, useEffect } from "react";
import {
    Search,
    X,
    Lock,
    Eye,
    EyeOff,
    ArrowRight,
    Users,
} from "lucide-react";
import type { RoomDetail, RoomSummary } from "../types";
import { roomApi } from "../api/roomApi";
import { getErrorMessage } from "../../../lib/apiClient";

interface FindRoomModalProps {
    isOpen: boolean;
    onClose: () => void;
    onRoomJoined: (room: RoomDetail) => void;
    availableRooms?: RoomSummary[];
}

type FindRoomModalDialogProps = Omit<FindRoomModalProps, "isOpen">;

const FindRoomModalDialog: React.FC<FindRoomModalDialogProps> = ({
    onClose,
    onRoomJoined,
    availableRooms = [],
}) => {
    const [codeDigits, setCodeDigits] = useState<string[]>(["", "", "", "", "", ""]);
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    const fullCode = codeDigits.join("").toUpperCase();

    // Focus the first code box after the dialog mounts
    useEffect(() => {
        const timer = setTimeout(() => {
            inputRefs.current[0]?.focus();
        }, 60);
        return () => clearTimeout(timer);
    }, []);

    // Check if the entered code matches an existing public room
    const matchedRoom = availableRooms.find(
        (r) => r.room_code.toUpperCase() === fullCode
    );

    const handleDigitChange = (index: number, value: string) => {
        setError(null);
        const cleaned = value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

        // If multiple characters typed or pasted into a box
        if (cleaned.length > 1) {
            const newDigits = [...codeDigits];
            for (let i = 0; i < 6; i++) {
                if (cleaned[i]) {
                    newDigits[i] = cleaned[i];
                }
            }
            setCodeDigits(newDigits);
            const focusIndex = Math.min(cleaned.length, 5);
            inputRefs.current[focusIndex]?.focus();
            return;
        }

        const newDigits = [...codeDigits];
        newDigits[index] = cleaned;
        setCodeDigits(newDigits);

        // Move to next box if character was entered
        if (cleaned && index < 5) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Backspace") {
            if (!codeDigits[index] && index > 0) {
                const newDigits = [...codeDigits];
                newDigits[index - 1] = "";
                setCodeDigits(newDigits);
                inputRefs.current[index - 1]?.focus();
            }
        } else if (e.key === "ArrowLeft" && index > 0) {
            inputRefs.current[index - 1]?.focus();
        } else if (e.key === "ArrowRight" && index < 5) {
            inputRefs.current[index + 1]?.focus();
        } else if (e.key === "Enter") {
            handleSubmit();
        }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
        e.preventDefault();
        const pasted = e.clipboardData
            .getData("text")
            .replace(/[^a-zA-Z0-9]/g, "")
            .toUpperCase()
            .slice(0, 6);
        if (!pasted) return;

        const newDigits = ["", "", "", "", "", ""];
        for (let i = 0; i < pasted.length; i++) {
            newDigits[i] = pasted[i];
        }
        setCodeDigits(newDigits);
        const focusIdx = Math.min(pasted.length, 5);
        inputRefs.current[focusIdx]?.focus();
    };

    const handleSubmit = async (e?: React.FormEvent | React.MouseEvent) => {
        if (e) e.preventDefault();
        setError(null);

        if (fullCode.length !== 6) {
            setError("Vui lòng nhập đủ 6 ký tự mã phòng.");
            return;
        }

        setIsLoading(true);

        try {
            const joinedRoom = await roomApi.joinRoom({
                room_code: fullCode,
                password: password.trim() ? password.trim() : undefined,
            });
            onRoomJoined(joinedRoom);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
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
                aria-labelledby="find-room-title"
                className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 flex flex-col gap-5 animate-scaleUp"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="flex items-start justify-between pb-4 border-b border-gray-100">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center shrink-0 border border-blue-100">
                            <Search className="w-5 h-5 stroke-[2.3]" />
                        </div>
                        <div>
                            <h2
                                id="find-room-title"
                                className="text-lg font-bold text-gray-900 tracking-tight"
                            >
                                Tìm & Tham gia phòng
                            </h2>
                            <p className="text-[13px] text-gray-500 mt-0.5">
                                Nhập mã phòng để tìm và so tài cùng bạn bè.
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

                {/* Find Room Form Container (div without form to prevent browser password save prompt) */}
                <div className="flex flex-col gap-4">
                    {/* Room Code Input (6 OTP-style Square Boxes) */}
                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <label className="text-[13px] font-semibold text-gray-700">
                                Mã phòng <span className="text-red-500">*</span>
                            </label>
                            {fullCode.length > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCodeDigits(["", "", "", "", "", ""]);
                                        inputRefs.current[0]?.focus();
                                    }}
                                    className="text-[11.5px] font-medium text-brand-blue hover:underline cursor-pointer"
                                >
                                    Xóa mã
                                </button>
                            ) : (
                                <span className="text-[11.5px] font-medium text-gray-400">
                                    6 ký tự
                                </span>
                            )}
                        </div>

                        {/* 6 Square Boxes */}
                        <div className="flex items-center justify-center gap-2 sm:gap-2.5 py-1">
                            {codeDigits.map((digit, idx) => {
                                const isFilled = digit.length > 0;
                                return (
                                    <input
                                        key={idx}
                                        ref={(el) => {
                                            inputRefs.current[idx] = el;
                                        }}
                                        type="text"
                                        maxLength={6}
                                        value={digit}
                                        onChange={(e) => handleDigitChange(idx, e.target.value)}
                                        onKeyDown={(e) => handleKeyDown(idx, e)}
                                        onPaste={handlePaste}
                                        autoComplete="one-time-code"
                                        name={`room_code_digit_${idx}`}
                                        id={`room_code_digit_${idx}`}
                                        data-lpignore="true"
                                        data-1p-ignore="true"
                                        data-form-type="other"
                                        className={`w-11 sm:w-12 h-13 sm:h-14 text-center text-[22px] font-mono font-extrabold rounded-xl border-2 transition-all outline-none shadow-2xs select-none ${isFilled
                                            ? "border-brand-blue text-brand-blue bg-blue-50/50 shadow-xs"
                                            : "border-gray-200 text-gray-900 bg-white hover:border-gray-300 focus:border-brand-blue focus:ring-2 focus:ring-blue-100"
                                            }`}
                                    />
                                );
                            })}
                        </div>
                    </div>

                    {/* Matched Room Preview (if public room matches) */}
                    {matchedRoom && (
                        <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/80 flex items-center justify-between gap-3 animate-fadeIn">
                            <div className="truncate">
                                <div className="text-[13px] font-bold text-gray-900 truncate">
                                    {matchedRoom.name}
                                </div>
                                <div className="text-[12px] text-gray-600 mt-0.5 flex items-center gap-2">
                                    <span>Chủ phòng: <strong className="font-semibold text-gray-800">{matchedRoom.host_name}</strong></span>
                                    <span>·</span>
                                    <span>{matchedRoom.sentence_count} câu</span>
                                </div>
                            </div>
                            <div className="shrink-0 flex items-center gap-1.5 text-emerald-700 text-[11px] font-semibold bg-emerald-100/80 px-2 py-0.5 rounded-full">
                                <Users className="w-3 h-3" />
                                <span>{matchedRoom.current_players}/{matchedRoom.max_players}</span>
                            </div>
                        </div>
                    )}

                    {/* Room Password Input (for private rooms) */}
                    <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                            <label className="text-[13px] font-semibold text-gray-700 flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 text-gray-400" />
                                <span>Mật khẩu phòng</span>
                            </label>
                        </div>
                        <div className="relative">
                            <input
                                type={showPassword ? "text" : "password"}
                                value={password}
                                onChange={(e) => {
                                    setPassword(e.target.value);
                                    setError(null);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        handleSubmit();
                                    }
                                }}
                                placeholder="Để trống nếu là phòng công khai"
                                autoComplete="one-time-code"
                                name="room_temp_access_pin"
                                id="room_temp_access_pin"
                                data-lpignore="true"
                                data-form-type="other"
                                data-1p-ignore="true"
                                style={{
                                    WebkitTextSecurity: showPassword ? "none" : "disc",
                                } as React.CSSProperties}
                                className="w-full h-11 pl-3.5 pr-10 border border-gray-300 rounded-xl text-[14px] text-gray-900 placeholder:text-gray-400 outline-none focus:border-brand-blue focus:ring-1 focus:ring-brand-blue transition-all bg-white"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer p-1"
                                tabIndex={-1}
                            >
                                {showPassword ? (
                                    <EyeOff className="w-4 h-4" />
                                ) : (
                                    <Eye className="w-4 h-4" />
                                )}
                            </button>
                        </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 mt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4.5 h-10 rounded-xl border border-gray-200 hover:bg-gray-50 text-[13px] font-semibold text-gray-600 transition-colors cursor-pointer"
                        >
                            Hủy
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={isLoading || fullCode.length !== 6}
                            className="inline-flex items-center justify-center gap-2 px-5 h-10 rounded-xl bg-brand-blue hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-[13px] transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <>
                                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    <span>Đang vào...</span>
                                </>
                            ) : (
                                <>
                                    <span>Vào phòng</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

/**
 * Modal for joining a room by its 6-character code, mounting a fresh dialog each time it opens.
 *
 * @param isOpen - Whether the dialog is rendered.
 * @param onClose - Callback that closes the dialog.
 * @param onRoomJoined - Callback receiving the joined room.
 * @param availableRooms - Public rooms used to preview a matching code.
 */
export const FindRoomModal: React.FC<FindRoomModalProps> = ({ isOpen, ...dialogProps }) => {
    if (!isOpen) return null;
    return <FindRoomModalDialog {...dialogProps} />;
};
