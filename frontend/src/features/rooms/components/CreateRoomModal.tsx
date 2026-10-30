import React, { useState, useEffect, useRef, useCallback } from "react";
import {
    X,
    Lock,
    Eye,
    EyeOff,
    ArrowRight,
    Globe,
    Crown,
    ChevronDown,
    Check,
    Sparkles,
    Loader2,
    RefreshCw,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { RoomDetail, CreateRoomPayload, RoomTopic } from "../types";
import { roomApi } from "../api/roomApi";
import { profileApi } from "../../profile/api/profileApi";
import type { QuotaDetail } from "../../profile/types";
import { getErrorMessage } from "../../../lib/apiClient";
import { EXAM_DIFFICULTY_OPTIONS } from "../constants/difficulty";

interface CreateRoomModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User;
    onRoomCreated: (room: RoomDetail) => void;
    onUpgradePro?: () => void;
    onQuotasChanged?: () => void;
}

const AI_EXAM_QUOTA_FEATURE = "ai_exam_gen";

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
    onQuotasChanged,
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

    // AI topic, player count and duration states
    const [isAiTopicMode, setIsAiTopicMode] = useState<boolean>(false);
    const [customAiPrompt, setCustomAiPrompt] = useState<string>("");
    const [maxPlayers, setMaxPlayers] = useState<number | "">(2);
    const [matchDurationMinutes, setMatchDurationMinutes] = useState<number>(15);

    // AI exam generation daily quota states
    const [aiQuota, setAiQuota] = useState<QuotaDetail | null>(null);
    const [aiQuotaResetAt, setAiQuotaResetAt] = useState<string>("");
    const [isAiQuotaLoading, setIsAiQuotaLoading] = useState(true);
    const [aiQuotaError, setAiQuotaError] = useState<string | null>(null);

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

    const fetchAiQuota = useCallback(() => {
        profileApi
            .getQuotas()
            .then((data) => {
                const quota = data.quotas.find((q) => q.feature === AI_EXAM_QUOTA_FEATURE);
                if (!quota) {
                    throw new Error(`Quota "${AI_EXAM_QUOTA_FEATURE}" is missing from the response.`);
                }
                setAiQuota(quota);
                setAiQuotaResetAt(data.reset_at);
                setAiQuotaError(null);
            })
            .catch(() => {
                setAiQuota(null);
                setAiQuotaError("Không tải được hạn mức AI.");
            })
            .finally(() => {
                setIsAiQuotaLoading(false);
            });
    }, []);

    const loadAiQuota = () => {
        setIsAiQuotaLoading(true);
        setAiQuotaError(null);
        fetchAiQuota();
    };

    // Fetch AI exam generation quota on modal open
    useEffect(() => {
        if (isOpen) {
            fetchAiQuota();
        }
    }, [isOpen, fetchAiQuota]);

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

    const canUseAi =
        !isAiQuotaLoading &&
        aiQuota !== null &&
        (aiQuota.is_unlimited || aiQuota.remaining > 0);
    const isAiQuotaExhausted =
        aiQuota !== null && !aiQuota.is_unlimited && aiQuota.remaining === 0;
    const selectedDifficultyMeta = EXAM_DIFFICULTY_OPTIONS.find(
        (d) => d.value === selectedDifficulty
    );

    const renderAiQuotaStatus = () => {
        if (isAiQuotaLoading) {
            return (
                <span className="inline-flex items-center gap-1.5 text-gray-500">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Đang tải hạn mức AI...
                </span>
            );
        }
        if (aiQuotaError) {
            return (
                <span className="inline-flex items-center gap-2 text-rose-600">
                    <span>{aiQuotaError}</span>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            loadAiQuota();
                        }}
                        className="inline-flex items-center gap-1 font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer"
                    >
                        <RefreshCw className="w-3 h-3" />
                        <span>Thử lại</span>
                    </button>
                </span>
            );
        }
        if (!aiQuota) {
            return null;
        }
        if (aiQuota.is_unlimited) {
            return <span className="text-emerald-600">Không giới hạn lượt tạo đề AI</span>;
        }
        if (isAiQuotaExhausted) {
            return (
                <span className="text-rose-600">
                    Đã hết lượt hôm nay, làm mới lúc {aiQuotaResetAt}
                </span>
            );
        }
        return (
            <span className="text-amber-700">
                Còn {aiQuota.remaining}/{aiQuota.limit} lượt hôm nay
            </span>
        );
    };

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

        if (!selectedDifficultyMeta) {
            setError("Vui lòng chọn mức độ bài thi.");
            return;
        }

        if (isAiTopicMode && !canUseAi) {
            setError(
                isAiQuotaExhausted
                    ? "Bạn đã hết lượt tạo đề bằng AI hôm nay."
                    : "Chưa tải được hạn mức AI. Vui lòng thử lại."
            );
            return;
        }

        if (isAiTopicMode && !customAiPrompt.trim()) {
            setError("Vui lòng nhập mô tả chủ đề cho AI.");
            return;
        }

        if (matchDurationMinutes < 5 || matchDurationMinutes > 60) {
            setError("Thời gian trận đấu phải từ 5 đến 60 phút.");
            return;
        }

        const finalMaxPlayers = isPro
            ? typeof maxPlayers === "number"
                ? Math.min(4, Math.max(2, maxPlayers))
                : 2
            : 2;

        setIsLoading(true);

        try {
            const finalTopic =
                isAiTopicMode
                    ? customAiPrompt.trim()
                    : selectedTopic || undefined;

            const payload: CreateRoomPayload = {
                name: trimmedName,
                topic: finalTopic,
                difficulty: selectedDifficultyMeta.value,
                password: isPublic ? undefined : password.trim(),
                max_players: finalMaxPlayers,
                match_duration_minutes: matchDurationMinutes,
                is_ai_generated: isAiTopicMode,
            };

            const created = await roomApi.createRoom(payload);

            if (isAiTopicMode) {
                onQuotasChanged?.();
            }
            onRoomCreated(created);
            onClose();
        } catch (err) {
            setError(getErrorMessage(err));
            if (isAiTopicMode) {
                loadAiQuota();
            }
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
                                            <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                            <span className="truncate font-medium text-amber-900">
                                                Tạo chủ đề bằng AI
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
                                                disabled={!canUseAi}
                                                onClick={() => {
                                                    if (!canUseAi) return;
                                                    setIsAiTopicMode(true);
                                                    setIsTopicDropdownOpen(false);
                                                }}
                                                className={`w-full px-3 py-2 text-[13px] text-left flex items-center justify-between transition-colors ${!canUseAi
                                                    ? "opacity-50 bg-gray-50/70 cursor-not-allowed text-gray-400"
                                                    : isAiTopicMode
                                                        ? "bg-amber-100/60 font-semibold text-amber-900 cursor-pointer"
                                                        : "hover:bg-amber-50/80 cursor-pointer text-amber-900"
                                                    }`}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <div className="w-5 h-5 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs border border-white/80">
                                                        <Sparkles className="w-3 h-3" />
                                                    </div>
                                                    <span className={canUseAi ? "font-medium text-gray-900" : "text-gray-500"}>
                                                        Tạo chủ đề bằng AI
                                                    </span>
                                                </div>
                                                {isAiTopicMode && (
                                                    <Check className="w-4 h-4 text-amber-700" />
                                                )}
                                            </button>
                                            <div className="px-3 pb-1.5 text-[11px]">
                                                {renderAiQuotaStatus()}
                                            </div>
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
                                    Mức độ <span className="text-red-500">*</span>
                                </label>
                                {selectedDifficultyMeta && (
                                    <span className="text-[12px] text-gray-500">
                                        {selectedDifficultyMeta.sentenceCount} câu
                                    </span>
                                )}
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
                                    {selectedDifficultyMeta ? (
                                        <span className="truncate">{selectedDifficultyMeta.label}</span>
                                    ) : (
                                        <span className="truncate font-normal text-gray-400">Chọn mức độ</span>
                                    )}
                                    <ChevronDown
                                        className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${isDifficultyDropdownOpen ? "rotate-180" : ""}`}
                                    />
                                </button>

                                {isDifficultyDropdownOpen && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto overscroll-contain py-1 animate-fadeIn">
                                        {EXAM_DIFFICULTY_OPTIONS.map((opt) => {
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
                    </div>

                    {/* AI Topic Prompt (shown only in AI topic mode) */}
                    {isAiTopicMode && (
                        <div className="p-4 rounded-xl border border-amber-200/90 bg-amber-50/40 space-y-1.5 animate-fadeIn">
                            <div className="flex items-center justify-between">
                                <label
                                    htmlFor="ai-topic-input"
                                    className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-900"
                                >
                                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                                    Chủ đề cho AI <span className="text-red-500">*</span>
                                </label>
                                <span className="text-[11.5px]">{renderAiQuotaStatus()}</span>
                            </div>
                            <input
                                id="ai-topic-input"
                                type="text"
                                value={customAiPrompt}
                                onChange={(e) => setCustomAiPrompt(e.target.value)}
                                placeholder="Ví dụ: Phỏng vấn công việc tại Google, Biến đổi khí hậu..."
                                maxLength={150}
                                className="w-full h-10.5 px-3.5 border border-amber-300 rounded-xl text-[13.5px] text-gray-900 placeholder:text-gray-400 bg-white focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none"
                            />
                            <p className="text-[11.5px] text-gray-500">
                                AI sẽ tự động soạn ngữ cảnh và các câu thi đấu theo chủ đề bạn nhập. Chỉ tính lượt khi tạo đề thành công.
                            </p>
                        </div>
                    )}

                    {/* Match Duration & Player Count Row (2 columns) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

                        {/* Player Count Field (2 - 4 players, PRO only above 2) */}
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label
                                    htmlFor="max-players-input"
                                    className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-800"
                                >
                                    Số người chơi
                                    {!isPro && (
                                        <Crown className="w-3.5 h-3.5 text-amber-500 fill-current" />
                                    )}
                                </label>
                                <span className="text-[12px] text-gray-500">
                                    2 - 4 người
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
                                    className={`w-full h-10.5 px-3.5 pr-20 border rounded-xl text-[14px] font-semibold transition-all outline-none ${isPro
                                        ? "border-gray-300 bg-white text-gray-900 focus:border-brand-blue focus:ring-1 focus:ring-brand-blue"
                                        : "border-gray-200 bg-gray-100/70 text-gray-500 cursor-not-allowed"
                                        }`}
                                    placeholder="2"
                                />
                                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[12.5px] text-gray-400 font-medium pointer-events-none">
                                    {!isPro && (
                                        <Crown className="w-3.5 h-3.5 text-amber-500 fill-current" />
                                    )}
                                    người
                                </span>
                            </div>
                            {!isPro && (
                                <p className="text-[11px] text-gray-400 mt-1">
                                    Tài khoản PRO chọn được 2 đến 4 người.
                                </p>
                            )}
                        </div>
                    </div>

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
                    {isLoading && isAiTopicMode && (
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
                                        {isAiTopicMode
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
