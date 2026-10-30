import React, { useState, useEffect, useRef, useCallback } from "react";
import {
    X,
    Lock,
    Eye,
    EyeOff,
    ArrowRight,
    Globe,
    Crown,
    SlidersHorizontal,
    ChevronDown,
    Check,
    Sparkles,
    Loader2,
    RefreshCw,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { RoomDetail, CreateRoomPayload, RoomTopic } from "../types";
import { roomApi } from "../api/roomApi";
import { getErrorMessage } from "../../../lib/apiClient";
import { DIFFICULTY_OPTIONS } from "../constants/difficulty";

interface CreateRoomModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User;
    onRoomCreated: (room: RoomDetail) => void;
    onUpgradePro?: () => void;
}

const MATCH_DURATION_OPTIONS = [
    { label: "5 phút", minutes: 5 },
    { label: "10 phút", minutes: 10 },
    { label: "15 phút (Chuẩn)", minutes: 15 },
    { label: "20 phút", minutes: 20 },
    { label: "30 phút", minutes: 30 },
    { label: "45 phút", minutes: 45 },
    { label: "60 phút", minutes: 60 },
];

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
    isOpen,
    onClose,
    currentUser,
    onRoomCreated,
    onUpgradePro,
}) => {
    const isPro = Boolean(currentUser.is_pro);

    // Form states
    const [roomName, setRoomName] = useState("");
    const [topics, setTopics] = useState<RoomTopic[]>([]);
    const [isTopicsLoading, setIsTopicsLoading] = useState(false);
    const [topicsError, setTopicsError] = useState<string | null>(null);
    const [selectedTopic, setSelectedTopic] = useState<string>("");
    const [isTopicDropdownOpen, setIsTopicDropdownOpen] = useState(false);
    const topicDropdownRef = useRef<HTMLDivElement>(null);
    const [selectedDifficulty, setSelectedDifficulty] = useState<string>("");
    const [isDifficultyDropdownOpen, setIsDifficultyDropdownOpen] = useState(false);
    const difficultyDropdownRef = useRef<HTMLDivElement>(null);
    const [isTimeDropdownOpen, setIsTimeDropdownOpen] = useState(false);
    const timeDropdownRef = useRef<HTMLDivElement>(null);

    // Advanced PRO configuration states
    const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
    const [isAiTopicMode, setIsAiTopicMode] = useState<boolean>(false);
    const [customAiPrompt, setCustomAiPrompt] = useState<string>("");
    const [customSentenceCount, setCustomSentenceCount] = useState<number | "">(5);
    const [maxPlayers, setMaxPlayers] = useState<number | "">(2);
    const [matchDurationMinutes, setMatchDurationMinutes] = useState<number>(15);

    // Visibility & Password
    const [isPublic, setIsPublic] = useState<boolean>(true);
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const loadTopics = useCallback(() => {
        setIsTopicsLoading(true);
        setTopicsError(null);
        roomApi
            .getTopics()
            .then((data) => {
                if (Array.isArray(data)) {
                    setTopics(data);
                }
            })
            .catch(() => {
                setTopicsError("Không thể tải danh sách chủ đề.");
                setTopics([]);
            })
            .finally(() => {
                setIsTopicsLoading(false);
            });
    }, []);

    // Fetch topics from backend API on modal open
    useEffect(() => {
        if (!isOpen) return;

        let isMounted = true;
        roomApi
            .getTopics()
            .then((data) => {
                if (isMounted && Array.isArray(data)) {
                    setTopics(data);
                    setTopicsError(null);
                }
            })
            .catch(() => {
                if (isMounted) {
                    setTopicsError("Không thể tải danh sách chủ đề.");
                    setTopics([]);
                }
            })
            .finally(() => {
                if (isMounted) {
                    setIsTopicsLoading(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, [isOpen]);

    // Close dropdowns on outside click
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (
                topicDropdownRef.current &&
                !topicDropdownRef.current.contains(target)
            ) {
                setIsTopicDropdownOpen(false);
            }
            if (
                timeDropdownRef.current &&
                !timeDropdownRef.current.contains(target)
            ) {
                setIsTimeDropdownOpen(false);
            }
            if (
                difficultyDropdownRef.current &&
                !difficultyDropdownRef.current.contains(target)
            ) {
                setIsDifficultyDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, []);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault();
        setError(null);

        const trimmedName = roomName.trim();
        if (!trimmedName) {
            setError("Vui lòng nhập tên phòng.");
            return;
        }

        if (!isPublic && !password.trim()) {
            setError("Vui lòng nhập mật khẩu cho phòng riêng tư.");
            return;
        }

        if (isAiTopicMode && isPro && !customAiPrompt.trim()) {
            setError("Vui lòng nhập mô tả chủ đề cho AI.");
            return;
        }

        if (matchDurationMinutes < 5 || matchDurationMinutes > 60) {
            setError("Thời gian trận đấu phải từ 5 đến 60 phút.");
            return;
        }

        const finalSentenceCount = isPro
            ? typeof customSentenceCount === "number"
                ? Math.min(20, Math.max(3, customSentenceCount))
                : 5
            : 5;

        const finalMaxPlayers = isPro
            ? typeof maxPlayers === "number"
                ? Math.min(4, Math.max(2, maxPlayers))
                : 2
            : 2;

        setIsLoading(true);

        try {
            const isUsingAi = Boolean(isAiTopicMode && isPro && customAiPrompt.trim());
            const finalTopic =
                isUsingAi
                    ? customAiPrompt.trim()
                    : selectedTopic || undefined;

            const payload: CreateRoomPayload = {
                name: trimmedName,
                topic: finalTopic,
                difficulty: selectedDifficulty || undefined,
                sentence_count: finalSentenceCount,
                password: isPublic ? undefined : password.trim(),
                max_players: finalMaxPlayers,
                match_duration_minutes: matchDurationMinutes,
                is_ai_generated: isUsingAi,
            };

            const created = await roomApi.createRoom(payload);

            onRoomCreated(created);
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
            onClick={isLoading ? undefined : onClose}
        >
            <div
                className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden text-left my-8 max-h-[92vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="p-5 sm:p-6 border-b border-gray-100 flex items-center justify-between bg-linear-to-b from-blue-50/50 to-white shrink-0">
                    <div className="flex items-center gap-3">
                        <h2 className="text-[19px] sm:text-[20px] font-bold text-gray-900">
                            Tạo phòng mới
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isLoading}
                        className={`text-gray-400 hover:text-gray-600 p-2 rounded-xl hover:bg-gray-100 transition-colors ${isLoading ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Form Content */}
                <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4.5 overflow-y-auto flex-1">
                    {/* Error Banner */}
                    {error && (
                        <div
                            role="alert"
                            className="p-3.5 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-xl font-medium animate-fadeIn flex items-center justify-between"
                        >
                            <div className="flex flex-col gap-1">
                                <span>{error}</span>
                                {(error.includes("PRO") || error.includes("lượt thi đấu")) && onUpgradePro && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onClose();
                                            onUpgradePro();
                                        }}
                                        className="text-amber-700 hover:text-amber-800 font-bold underline text-[12px] text-left cursor-pointer"
                                    >
                                        Nâng cấp tài khoản PRO ngay →
                                    </button>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setError(null)}
                                className="text-red-500 hover:text-red-700 font-bold ml-2 cursor-pointer self-start"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    {/* Room Name Field */}
                    <div>
                        <label
                            htmlFor="room-name-input"
                            className="block text-[13px] font-semibold text-gray-800 mb-1.5"
                        >
                            Tên phòng <span className="text-red-500">*</span>
                        </label>
                        <input
                            id="room-name-input"
                            type="text"
                            value={roomName}
                            onChange={(e) => setRoomName(e.target.value)}
                            placeholder="Ví dụ: Đấu dịch IELTS"
                            maxLength={60}
                            autoFocus
                            required
                            className="w-full h-10.5 px-3.5 border border-gray-300 rounded-xl text-[14px] text-gray-900 placeholder:text-gray-400 focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all"
                        />
                    </div>

                    {/* Topic & Difficulty Selection Row (2 columns) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label
                                    htmlFor="room-topic-select"
                                    className="block text-[13px] font-semibold text-gray-800"
                                >
                                    Chủ đề bài thi
                                </label>
                                <span className="text-[12px] text-gray-400">
                                    {isTopicsLoading ? "Đang tải..." : ""}
                                </span>
                            </div>
                            <div className="relative" ref={topicDropdownRef}>
                                <button
                                    id="room-topic-select"
                                    type="button"
                                    onClick={() => {
                                        setIsTimeDropdownOpen(false);
                                        setIsDifficultyDropdownOpen(false);
                                        setIsTopicDropdownOpen((prev) => !prev);
                                    }}
                                    className="w-full h-10.5 px-3.5 border border-gray-300 rounded-xl text-[14px] text-gray-900 bg-white flex items-center justify-between focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all cursor-pointer"
                                >
                                    {isAiTopicMode ? (
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <span className="truncate font-medium text-amber-900">
                                                Tạo chủ đề bằng AI
                                            </span>
                                            <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-amber-500 text-white flex items-center gap-0.5 shadow-2xs shrink-0">
                                                <Crown className="w-2.5 h-2.5 fill-current" />
                                                PRO
                                            </span>
                                        </div>
                                    ) : selectedTopic ? (
                                        <span className="truncate">
                                            {topics.find((t) => t.topic === selectedTopic)?.name_vi || selectedTopic}
                                        </span>
                                    ) : (
                                        <span className="text-gray-900">Ngẫu nhiên</span>
                                    )}
                                    <ChevronDown
                                        className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${isTopicDropdownOpen ? "rotate-180" : ""
                                            }`}
                                    />
                                </button>

                                {isTopicDropdownOpen && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-40 max-h-44 overflow-y-auto overscroll-contain py-1 divide-y divide-gray-100 animate-fadeIn">
                                        <div className="py-0.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSelectedTopic("");
                                                    setIsAiTopicMode(false);
                                                    setIsTopicDropdownOpen(false);
                                                }}
                                                className={`w-full px-3 py-1.5 text-[13px] text-left flex items-center justify-between transition-colors cursor-pointer ${!isAiTopicMode && !selectedTopic
                                                    ? "bg-blue-50 text-brand-blue font-semibold"
                                                    : "text-gray-700 hover:bg-gray-50"
                                                    }`}
                                            >
                                                <span>Ngẫu nhiên</span>
                                                {!isAiTopicMode && !selectedTopic && (
                                                    <Check className="w-4 h-4 text-brand-blue" />
                                                )}
                                            </button>
                                        </div>

                                        <div className="py-0.5">
                                            {isTopicsLoading && (
                                                <div className="px-3 py-3 text-xs text-gray-500 flex items-center justify-center gap-2">
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-blue" />
                                                    <span>Đang tải chủ đề...</span>
                                                </div>
                                            )}

                                            {topicsError && (
                                                <div className="px-3 py-2 text-xs text-rose-600 bg-rose-50 flex items-center justify-between gap-2">
                                                    <span>{topicsError}</span>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            loadTopics();
                                                        }}
                                                        className="inline-flex items-center gap-1 font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer"
                                                    >
                                                        <RefreshCw className="w-3 h-3" />
                                                        <span>Thử lại</span>
                                                    </button>
                                                </div>
                                            )}

                                            {!isTopicsLoading && !topicsError && topics.map((t) => {
                                                const isSelected = !isAiTopicMode && selectedTopic === t.topic;
                                                return (
                                                    <button
                                                        key={t.topic}
                                                        type="button"
                                                        onClick={() => {
                                                            setSelectedTopic(t.topic);
                                                            setIsAiTopicMode(false);
                                                            setIsTopicDropdownOpen(false);
                                                        }}
                                                        className={`w-full px-3 py-1.5 text-[13px] text-left flex items-center justify-between transition-colors cursor-pointer ${isSelected
                                                            ? "bg-blue-50 text-brand-blue font-semibold"
                                                            : "text-gray-700 hover:bg-gray-50"
                                                            }`}
                                                    >
                                                        <span>{t.name_vi}</span>
                                                        {isSelected && (
                                                            <Check className="w-4 h-4 text-brand-blue" />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="py-0.5 bg-amber-50/40">
                                            <button
                                                type="button"
                                                disabled={!isPro}
                                                onClick={() => {
                                                    if (!isPro) return;
                                                    setIsAiTopicMode(true);
                                                    setShowAdvanced(true);
                                                    setIsTopicDropdownOpen(false);
                                                }}
                                                className={`w-full px-3 py-2 text-[13px] text-left flex items-center justify-between transition-colors ${!isPro
                                                    ? "opacity-50 bg-gray-50/70 cursor-not-allowed text-gray-400"
                                                    : isAiTopicMode
                                                        ? "bg-amber-100/60 font-semibold text-amber-900 cursor-pointer"
                                                        : "hover:bg-amber-50/80 cursor-pointer text-amber-900"
                                                    }`}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <div className="w-5 h-5 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs border border-white/80">
                                                        <Crown className="w-3 h-3 fill-current" />
                                                    </div>
                                                    <span className={isPro ? "font-medium text-gray-900" : "text-gray-500"}>
                                                        Tạo chủ đề bằng AI
                                                    </span>
                                                </div>
                                                <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-amber-500 text-white flex items-center gap-0.5 shadow-2xs">
                                                    <Crown className="w-2.5 h-2.5 fill-current" />
                                                    PRO
                                                </span>
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Difficulty Dropdown */}
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label
                                    htmlFor="room-difficulty-select"
                                    className="block text-[13px] font-semibold text-gray-800"
                                >
                                    Mức độ
                                </label>
                            </div>
                            <div className="relative" ref={difficultyDropdownRef}>
                                <button
                                    id="room-difficulty-select"
                                    type="button"
                                    onClick={() => {
                                        setIsTopicDropdownOpen(false);
                                        setIsTimeDropdownOpen(false);
                                        setIsDifficultyDropdownOpen((prev) => !prev);
                                    }}
                                    className="w-full h-10.5 px-3.5 border border-gray-300 rounded-xl text-[14px] text-gray-900 bg-white flex items-center justify-between focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all cursor-pointer font-medium"
                                >
                                    <span className="truncate">
                                        {DIFFICULTY_OPTIONS.find((d) => d.value === selectedDifficulty)?.label || "Tất cả mức độ (Ngẫu nhiên)"}
                                    </span>
                                    <ChevronDown
                                        className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${isDifficultyDropdownOpen ? "rotate-180" : ""}`}
                                    />
                                </button>

                                {isDifficultyDropdownOpen && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto overscroll-contain py-1 animate-fadeIn">
                                        {DIFFICULTY_OPTIONS.map((opt) => {
                                            const isSelected = selectedDifficulty === opt.value;
                                            return (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedDifficulty(opt.value);
                                                        setIsDifficultyDropdownOpen(false);
                                                    }}
                                                    className={`w-full px-3.5 py-2 text-[13px] text-left flex items-center justify-between transition-colors cursor-pointer ${isSelected
                                                        ? "bg-blue-50 text-brand-blue font-semibold"
                                                        : "text-gray-700 hover:bg-gray-50"
                                                        }`}
                                                >
                                                    <span className="flex flex-col">
                                                        <span>{opt.label}</span>
                                                        {opt.languageLevel && (
                                                            <span className="text-[11px] font-normal text-gray-500">
                                                                {opt.languageLevel}
                                                            </span>
                                                        )}
                                                    </span>
                                                    {isSelected && (
                                                        <Check className="w-4 h-4 text-brand-blue shrink-0" />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Match Duration Field (5 - 60 minutes) */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label
                                htmlFor="match-duration-select"
                                className="block text-[13px] font-semibold text-gray-800"
                            >
                                Thời gian trận đấu
                            </label>
                            <span className="text-[12px] text-gray-500">
                                5 - 60 phút
                            </span>
                        </div>

                        <div className="relative" ref={timeDropdownRef}>
                            <button
                                id="match-duration-select"
                                type="button"
                                onClick={() => {
                                    setIsTopicDropdownOpen(false);
                                    setIsDifficultyDropdownOpen(false);
                                    setIsTimeDropdownOpen((prev) => !prev);
                                }}
                                className="w-full h-10.5 px-3.5 border border-gray-300 rounded-xl text-[14px] text-gray-900 bg-white flex items-center justify-between focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all cursor-pointer font-medium"
                            >
                                <span className="truncate">
                                    {MATCH_DURATION_OPTIONS.find((t) => t.minutes === matchDurationMinutes)?.label || `${matchDurationMinutes} phút`}
                                </span>
                                <ChevronDown
                                    className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${isTimeDropdownOpen ? "rotate-180" : ""}`}
                                />
                            </button>

                            {isTimeDropdownOpen && (
                                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto overscroll-contain py-1 animate-fadeIn">
                                    {MATCH_DURATION_OPTIONS.map((opt) => {
                                        const isSelected = matchDurationMinutes === opt.minutes;
                                        return (
                                            <button
                                                key={opt.minutes}
                                                type="button"
                                                onClick={() => {
                                                    setMatchDurationMinutes(opt.minutes);
                                                    setIsTimeDropdownOpen(false);
                                                }}
                                                className={`w-full px-3.5 py-2 text-[13px] text-left flex items-center justify-between transition-colors cursor-pointer ${isSelected
                                                    ? "bg-blue-50 text-brand-blue font-semibold"
                                                    : "text-gray-700 hover:bg-gray-50"
                                                    }`}
                                            >
                                                <span>{opt.label}</span>
                                                {isSelected && (
                                                    <Check className="w-4 h-4 text-brand-blue shrink-0" />
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Collapsible Advanced PRO Configuration Button */}
                    <div className="pt-0.5">
                        <button
                            type="button"
                            onClick={() => setShowAdvanced(!showAdvanced)}
                            className="w-full py-2.5 px-3.5 rounded-xl border border-gray-200 hover:border-gray-300 bg-gray-50/70 hover:bg-gray-100/70 flex items-center justify-between text-gray-700 transition-all cursor-pointer group"
                        >
                            <div className="flex items-center gap-2">
                                <SlidersHorizontal className="w-4 h-4 text-gray-500 group-hover:text-brand-blue transition-colors" />
                                <span className="text-[13px] font-semibold text-gray-800">
                                    Cấu hình thêm
                                </span>
                                <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-amber-500 text-white flex items-center gap-0.5 shadow-2xs">
                                    <Crown className="w-2.5 h-2.5 fill-current" />
                                    PRO
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-gray-400 group-hover:text-gray-600">
                                <span className="text-[12px]">{showAdvanced ? "Thu gọn" : "Mở rộng"}</span>
                                <ChevronDown
                                    className={`w-4 h-4 transition-transform duration-200 ${showAdvanced ? "rotate-180" : ""
                                        }`}
                                />
                            </div>
                        </button>
                    </div>

                    {/* Advanced PRO Settings Box (Rendered only when expanded) */}
                    {showAdvanced && (
                        <div className="p-4 rounded-xl border border-amber-200/90 bg-amber-50/40 space-y-4 animate-fadeIn">
                            {/* Feature 1: AI Custom Topic Generator */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-5 h-5 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs border border-white/80">
                                            <Crown className="w-3 h-3 fill-current" />
                                        </div>
                                        <label className="text-[13px] font-bold text-gray-900">
                                            Tự tạo chủ đề bằng AI
                                        </label>
                                    </div>
                                    <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-amber-500 text-white flex items-center gap-0.5 shadow-2xs">
                                        <Crown className="w-2.5 h-2.5 fill-current" />
                                        PRO
                                    </span>
                                </div>

                                {isPro ? (
                                    <div className="space-y-1.5">
                                        <input
                                            type="text"
                                            value={customAiPrompt}
                                            onChange={(e) => {
                                                setCustomAiPrompt(e.target.value);
                                                setIsAiTopicMode(true);
                                            }}
                                            placeholder="Ví dụ: Phỏng vấn công việc tại Google, Biến đổi khí hậu..."
                                            maxLength={150}
                                            className="w-full h-10.5 px-3.5 border border-amber-300 rounded-xl text-[13.5px] text-gray-900 placeholder:text-gray-400 bg-white focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none"
                                        />
                                        <p className="text-[11.5px] text-gray-500">
                                            AI sẽ tự động soạn ngữ cảnh và các câu thi đấu tiếng Anh dựa theo chủ đề bạn nhập (Hạn mức PRO: 5 lượt tạo đề AI/ngày, chỉ tính lượt thành công).
                                        </p>
                                    </div>
                                ) : (
                                    <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 text-[12.5px] text-gray-600 flex items-center gap-2.5">
                                        <div className="w-5 h-5 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs border border-white/80">
                                            <Crown className="w-3 h-3 fill-current" />
                                        </div>
                                        <span>Tài khoản PRO có thể nhập chủ đề tự do để AI tự động tạo bài thi tức thì.</span>
                                    </div>
                                )}
                            </div>

                            {/* Feature 2 & 3: Combined into 1 Row with 2 Columns */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-amber-200/70">
                                {/* Col 1: Sentence count input (max 20) */}
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label
                                            htmlFor="sentence-count-input"
                                            className="block text-[13px] font-semibold text-gray-800"
                                        >
                                            Số lượng câu
                                        </label>
                                        <span className="text-[11px] text-amber-700 font-medium flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs border border-white/60">
                                                <Crown className="w-2.5 h-2.5 fill-current" />
                                            </div>
                                            <span>Tối đa 20 câu</span>
                                        </span>
                                    </div>
                                    <div className="relative">
                                        <input
                                            id="sentence-count-input"
                                            type="number"
                                            min={3}
                                            max={20}
                                            value={isPro ? customSentenceCount : 5}
                                            disabled={!isPro}
                                            onChange={(e) => {
                                                const raw = e.target.value;
                                                if (raw === "") {
                                                    setCustomSentenceCount("");
                                                    return;
                                                }
                                                const val = parseInt(raw, 10);
                                                if (!isNaN(val)) {
                                                    setCustomSentenceCount(val);
                                                }
                                            }}
                                            onBlur={() => {
                                                if (customSentenceCount === "" || customSentenceCount < 3) {
                                                    setCustomSentenceCount(3);
                                                } else if (customSentenceCount > 20) {
                                                    setCustomSentenceCount(20);
                                                }
                                            }}
                                            className={`w-full h-10.5 px-3.5 pr-12 border rounded-xl text-[14px] font-semibold transition-all outline-none ${isPro
                                                ? "border-amber-300 bg-white text-gray-900 focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                                                : "border-gray-200 bg-gray-100/70 text-gray-500 cursor-not-allowed"
                                                }`}
                                            placeholder="5"
                                        />
                                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[12.5px] text-gray-400 font-medium pointer-events-none">
                                            câu
                                        </span>
                                    </div>
                                    {!isPro && (
                                        <p className="text-[11px] text-gray-400 mt-1">
                                            Cố định 5 câu (PRO chọn từ 3 đến 20 câu).
                                        </p>
                                    )}
                                </div>

                                {/* Col 2: Player count input (max 10) */}
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label
                                            htmlFor="max-players-input"
                                            className="block text-[13px] font-semibold text-gray-800"
                                        >
                                            Số người chơi
                                        </label>
                                        <span className="text-[11px] text-amber-700 font-medium flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs border border-white/60">
                                                <Crown className="w-2.5 h-2.5 fill-current" />
                                            </div>
                                            <span>Tối đa 4 người</span>
                                        </span>
                                    </div>
                                    <div className="relative">
                                        <input
                                            id="max-players-input"
                                            type="number"
                                            min={2}
                                            max={4}
                                            value={isPro ? maxPlayers : 2}
                                            disabled={!isPro}
                                            onChange={(e) => {
                                                const raw = e.target.value;
                                                if (raw === "") {
                                                    setMaxPlayers("");
                                                    return;
                                                }
                                                const val = parseInt(raw, 10);
                                                if (!isNaN(val)) {
                                                    setMaxPlayers(val);
                                                }
                                            }}
                                            onBlur={() => {
                                                if (maxPlayers === "" || maxPlayers < 2) {
                                                    setMaxPlayers(2);
                                                } else if (maxPlayers > 4) {
                                                    setMaxPlayers(4);
                                                }
                                            }}
                                            className={`w-full h-10.5 px-3.5 pr-14 border rounded-xl text-[14px] font-semibold transition-all outline-none ${isPro
                                                ? "border-amber-300 bg-white text-gray-900 focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                                                : "border-gray-200 bg-gray-100/70 text-gray-500 cursor-not-allowed"
                                                }`}
                                            placeholder="2"
                                        />
                                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[12.5px] text-gray-400 font-medium pointer-events-none">
                                            người
                                        </span>
                                    </div>
                                    {!isPro && (
                                        <p className="text-[11px] text-gray-400 mt-1">
                                            Cố định 2 người 1 vs 1 (PRO chọn 2 đến 4 người).
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Room Visibility: Public vs Private Toggle */}
                    <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/60 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div
                                    className={`w-8 h-8 rounded-lg flex items-center justify-center ${isPublic ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600"
                                        }`}
                                >
                                    {isPublic ? (
                                        <Globe className="w-4 h-4" />
                                    ) : (
                                        <Lock className="w-4 h-4" />
                                    )}
                                </div>
                                <div>
                                    <div className="text-[14px] font-semibold text-gray-900">
                                        Công khai phòng
                                    </div>
                                    <div className="text-[12px] text-gray-500">
                                        {isPublic
                                            ? "Bất kỳ ai cũng có thể thấy và tham gia phòng này."
                                            : "Chỉ người có mật khẩu mới có thể vào phòng."}
                                    </div>
                                </div>
                            </div>

                            {/* Public Switch Toggle */}
                            <button
                                type="button"
                                role="switch"
                                aria-checked={isPublic}
                                onClick={() => {
                                    setIsPublic(!isPublic);
                                    if (isPublic) {
                                        setPassword("");
                                    }
                                }}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${isPublic ? "bg-brand-blue" : "bg-gray-300"
                                    }`}
                            >
                                <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${isPublic ? "translate-x-6" : "translate-x-1"
                                        }`}
                                />
                            </button>
                        </div>

                        {/* Password input shown ONLY if NOT public */}
                        {!isPublic && (
                            <div className="pt-2 border-t border-gray-200/80 animate-fadeIn">
                                <label
                                    htmlFor="room-password-input"
                                    className="block text-[12px] font-semibold text-gray-700 mb-1"
                                >
                                    Mật khẩu phòng <span className="text-red-500">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        id="room-password-input"
                                        type={showPassword ? "text" : "password"}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="Nhập mật khẩu phòng"
                                        maxLength={30}
                                        required={!isPublic}
                                        autoComplete="one-time-code"
                                        name="new_room_temp_pin"
                                        data-lpignore="true"
                                        data-form-type="other"
                                        data-1p-ignore="true"
                                        style={{
                                            WebkitTextSecurity: showPassword ? "none" : "disc",
                                        } as React.CSSProperties}
                                        className="w-full h-10 px-3.5 pr-10 border border-gray-300 rounded-lg text-[13px] text-gray-900 placeholder:text-gray-400 bg-white focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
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
                    </div>

                    {/* AI Generation In-Progress Banner */}
                    {isLoading && isAiTopicMode && isPro && (
                        <div className="p-3.5 rounded-xl bg-linear-to-r from-amber-50 to-blue-50 border border-amber-200 text-amber-900 text-[12.5px] flex items-center gap-2.5 animate-pulse shadow-2xs">
                            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 animate-spin" />
                            <span>
                                Hệ thống đang biên soạn bài văn... Vui lòng đợi trong giây lát.
                            </span>
                        </div>
                    )}

                    {/* Action Buttons */}
                    <div className="pt-2 flex items-center justify-end gap-3 shrink-0">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isLoading}
                            className="px-5 h-10.5 border border-gray-200 hover:bg-gray-100 disabled:opacity-50 text-gray-700 font-semibold text-[13px] rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                            Hủy
                        </button>

                        <button
                            type="submit"
                            disabled={isLoading}
                            className="px-6 h-10.5 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-[13px] rounded-xl flex items-center gap-2 transition-all cursor-pointer shadow-sm disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <>
                                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    <span>
                                        {isAiTopicMode && isPro
                                            ? "AI đang tạo bài thi..."
                                            : "Đang tạo phòng..."}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span>Tạo phòng & vào phòng</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
