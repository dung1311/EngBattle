import React, { useState } from "react";
import { User, Calendar, ArrowRight, Sparkles, Check } from "lucide-react";
import { authApi } from "../api/authApi";
import type { User as UserType } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { DEFAULT_AVATARS } from "../constants/defaultAvatars";

interface ProfileSetupProps {
    user: UserType;
    onComplete: (updatedUser: UserType) => void;
}

export const ProfileSetup: React.FC<ProfileSetupProps> = ({ user, onComplete }) => {
    const [displayName, setDisplayName] = useState(user.display_name || user.username || "");
    const [gender, setGender] = useState<string>(user.gender || "");
    const [birthDate, setBirthDate] = useState<string>(user.birth_date || "");
    const [selectedAvatar, setSelectedAvatar] = useState<string>(
        user.avatar_url || DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)].url
    );
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError(null);

        try {
            const updated = await authApi.updateProfile({
                display_name: displayName.trim() || undefined,
                gender: gender || undefined,
                birth_date: birthDate || undefined,
                avatar_url: selectedAvatar || undefined,
            });

            // Update user in storage
            localStorage.setItem("user", JSON.stringify(updated));
            onComplete(updated);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    const handleSkip = () => {
        onComplete(user);
    };

    return (
        <div className="w-full max-w-lg bg-white border border-brand-border rounded-card p-8 shadow-sm animate-fadeIn">
            {/* Header */}
            <div className="text-center mb-6">
                <div className="w-12 h-12 bg-blue-50 text-brand-blue rounded-full flex items-center justify-center mx-auto mb-3 shadow-xs">
                    <Sparkles className="w-6 h-6" />
                </div>
                <h1 className="text-[24px] font-bold text-brand-slate">
                    Thiết lập hồ sơ thi đấu
                </h1>
                <p className="text-[13px] text-brand-muted mt-1 px-4">
                    Chào mừng <span className="font-semibold text-brand-slate">@{user.username}</span>! Bạn có thể tùy chỉnh thông tin để các đấu thủ khác nhận diện bạn.
                </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
                {/* Avatar Preview & Selection */}
                <div>
                    <label className="block text-[13px] font-semibold text-brand-slate mb-2 text-center">
                        Ảnh đại diện linh vật
                    </label>
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-20 h-20 rounded-full border-2 border-brand-blue bg-blue-50 flex items-center justify-center overflow-hidden shadow-xs">
                            {selectedAvatar ? (
                                <img
                                    src={selectedAvatar}
                                    alt="Avatar Preview"
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <span className="text-[26px] font-extrabold text-brand-blue">
                                    {displayName.slice(0, 2).toUpperCase() || user.username?.slice(0, 2).toUpperCase() || "U"}
                                </span>
                            )}
                        </div>

                        {/* 24 Animal Avatars Grid */}
                        <div className="w-full">
                            <div className="flex items-center justify-between mb-1.5 px-0.5">
                                <span className="text-[12px] font-medium text-brand-muted">
                                    Chọn linh vật đại diện ({DEFAULT_AVATARS.length} linh vật)
                                </span>
                                {selectedAvatar && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedAvatar("")}
                                        className="text-[11px] text-brand-blue hover:underline cursor-pointer"
                                    >
                                        Dùng chữ cái (Initials)
                                    </button>
                                )}
                            </div>
                            <div className="grid grid-cols-6 sm:grid-cols-8 gap-2 p-2.5 bg-gray-50/70 border border-brand-border rounded-xl max-h-44 overflow-y-auto">
                                {DEFAULT_AVATARS.map((avatar) => {
                                    const isSelected = selectedAvatar === avatar.url;
                                    return (
                                        <button
                                            key={avatar.code}
                                            type="button"
                                            title={`${avatar.nameVi} (${avatar.name})`}
                                            onClick={() => setSelectedAvatar(isSelected ? "" : avatar.url)}
                                            className={`relative w-10 h-10 rounded-full transition-all cursor-pointer overflow-hidden p-0.5 hover:scale-105 ${
                                                isSelected
                                                    ? "ring-2 ring-brand-blue ring-offset-1 border-2 border-brand-blue shadow-xs"
                                                    : "border border-gray-200 hover:border-brand-blue/50"
                                            }`}
                                        >
                                            <img
                                                src={avatar.url}
                                                alt={avatar.name}
                                                className="w-full h-full rounded-full object-cover"
                                            />
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 1. Display Name */}
                <div>
                    <label htmlFor="setup-display-name" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        Tên hiển thị (Display Name)
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <User className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="setup-display-name"
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Nhập tên hiển thị của bạn"
                            maxLength={50}
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                    <p className="text-[12px] text-brand-muted mt-1">
                        Tên này sẽ hiển thị trong các trận đấu và bảng xếp hạng.
                    </p>
                </div>

                {/* 2. Gender Selection */}
                <div>
                    <label className="block text-[13px] font-semibold text-brand-slate mb-1.5">
                        Giới tính (Không bắt buộc)
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                        {[
                            { value: "male", label: "Nam" },
                            { value: "female", label: "Nữ" },
                            { value: "other", label: "Khác" },
                        ].map((item) => {
                            const isSelected = gender === item.value;
                            return (
                                <button
                                    key={item.value}
                                    type="button"
                                    onClick={() => setGender(isSelected ? "" : item.value)}
                                    className={`h-11 rounded-[8px] border text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                        isSelected
                                            ? "border-brand-blue bg-blue-50/70 text-brand-blue"
                                            : "border-gray-200 hover:border-gray-300 text-brand-slate bg-white"
                                    }`}
                                >
                                    {isSelected && <Check className="w-4 h-4 stroke-3 text-brand-blue" />}
                                    <span>{item.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* 3. Birth Date */}
                <div>
                    <label htmlFor="setup-birth-date" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        Ngày sinh (Không bắt buộc)
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <Calendar className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="setup-birth-date"
                            type="date"
                            value={birthDate}
                            onChange={(e) => setBirthDate(e.target.value)}
                            max={new Date().toISOString().split("T")[0]}
                            className="w-full h-full text-[14px] text-brand-slate outline-none bg-transparent"
                        />
                    </div>
                </div>

                {/* Error Banner */}
                {error && (
                    <div
                        role="alert"
                        className="p-3 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-[8px] animate-fadeIn"
                    >
                        {error}
                    </div>
                )}

                {/* Action Buttons */}
                <div className="pt-2 space-y-2.5">
                    <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                    >
                        {isLoading ? (
                            <>
                                <span className="inline-block w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang lưu thông tin...</span>
                            </>
                        ) : (
                            <>
                                <span>Lưu & Bắt đầu thi đấu</span>
                                <ArrowRight className="w-4.5 h-4.5" />
                            </>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={handleSkip}
                        className="w-full h-11 text-brand-muted hover:text-brand-slate text-[13px] font-medium transition-colors cursor-pointer"
                    >
                        Bỏ qua bước này (thiết lập sau)
                    </button>
                </div>
            </form>
        </div>
    );
};
