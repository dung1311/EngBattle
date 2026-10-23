import React, { useState } from "react";
import { User, Calendar, Check } from "lucide-react";
import { profileApi } from "../api/profileApi";
import type { User as UserType } from "../../../types/user";
import { getErrorMessage } from "../../../lib/apiClient";
import { DEFAULT_AVATARS } from "../../../constants/avatars";
import { GENDER_OPTIONS, normalizeGender } from "../../../constants/profile";
import { formatToDdMmYyyy, maskDateInput, validateDdMmYyyy } from "../../../utils/date";

interface ProfileSetupProps {
    user: UserType;
    onComplete: (updatedUser: UserType) => void;
    onClose?: () => void;
}

export const ProfileSetup: React.FC<ProfileSetupProps> = ({ user, onComplete, onClose }) => {
    const [displayName, setDisplayName] = useState(user.display_name || user.username || "");
    const [gender, setGender] = useState<string>(normalizeGender(user.gender));
    const [birthDate, setBirthDate] = useState<string>(formatToDdMmYyyy(user.birth_date));
    const [selectedAvatar, setSelectedAvatar] = useState<string>(
        user.avatar_url || DEFAULT_AVATARS[0].url
    );
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    const handleBirthDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setBirthDate(maskDateInput(e.target.value));
        setSuccessMessage(null);
    };

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault();
        setError(null);
        setSuccessMessage(null);

        // Validate birth_date if entered
        const validation = validateDdMmYyyy(birthDate);
        if (!validation.isValid) {
            setError(validation.error || "Ngày sinh không hợp lệ.");
            return;
        }


        setIsLoading(true);

        try {
            const updated = await profileApi.updateProfile({
                display_name: displayName.trim() || undefined,
                gender: gender || undefined,
                birth_date: birthDate.trim() || undefined,
                avatar_url: selectedAvatar || undefined,
            });

            // Update user in storage
            localStorage.setItem("user", JSON.stringify(updated));
            onComplete(updated);
            setSuccessMessage("Cập nhật thông tin hồ sơ thành công!");
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    const handleSkip = () => {
        if (onClose) {
            onClose();
        } else {
            onComplete(user);
        }
    };

    return (
        <div className="w-full max-w-lg mx-auto bg-white border border-brand-border rounded-card p-8 shadow-sm animate-fadeIn">
            {/* Header */}
            <div className="text-center mb-6">
                <h1 className="text-[24px] font-bold text-brand-slate">
                    Thiết lập hồ sơ
                </h1>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
                {/* Avatar Preview & Selection */}
                <div>
                    <label className="block text-[13px] font-semibold text-brand-slate mb-2 text-center">
                        Ảnh linh vật
                    </label>
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-20 h-20 rounded-full border-2 border-brand-blue bg-blue-50 flex items-center justify-center overflow-hidden shadow-xs">
                            <img
                                src={selectedAvatar || DEFAULT_AVATARS[0].url}
                                alt="Avatar Preview"
                                className="w-full h-full object-cover"
                            />
                        </div>

                        {/* 24 Animal Avatars Grid */}
                        <div className="w-full">
                            <div className="mb-1.5 px-0.5">
                                <span className="text-[12px] font-medium text-brand-muted">
                                    Chọn linh vật đại diện
                                </span>
                            </div>
                            <div className="grid grid-cols-6 sm:grid-cols-8 gap-2 p-2.5 bg-gray-50/70 border border-brand-border rounded-xl max-h-44 overflow-y-auto">
                                {DEFAULT_AVATARS.map((avatar) => {
                                    const isSelected = selectedAvatar === avatar.url;
                                    return (
                                        <button
                                            key={avatar.code}
                                            type="button"
                                            title={`${avatar.nameVi} (${avatar.name})`}
                                            onClick={() => {
                                                setSelectedAvatar(avatar.url);
                                                setSuccessMessage(null);
                                            }}
                                            className={`relative w-10 h-10 rounded-full transition-all cursor-pointer overflow-hidden p-0.5 hover:scale-105 ${isSelected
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
                        Tên hiển thị
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <User className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="setup-display-name"
                            type="text"
                            value={displayName}
                            onChange={(e) => {
                                setDisplayName(e.target.value);
                                setSuccessMessage(null);
                            }}
                            placeholder="Nhập tên hiển thị của bạn"
                            maxLength={50}
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                    <p className="text-[12px] text-brand-muted mt-1">
                        Tên này sẽ hiển thị trong các trận đấu.
                    </p>
                </div>

                {/* 2. Gender Dropdown */}
                <div>
                    <label htmlFor="setup-gender" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        Giới tính
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <select
                            id="setup-gender"
                            value={gender}
                            onChange={(e) => {
                                setGender(e.target.value);
                                setSuccessMessage(null);
                            }}
                            className="w-full h-full text-[14px] text-brand-slate outline-none bg-transparent cursor-pointer"
                        >
                            <option value="">Chọn giới tính</option>
                            {GENDER_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* 3. Birth Date (dd/mm/yyyy) */}
                <div>
                    <label htmlFor="setup-birth-date" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        Ngày sinh
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <Calendar className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="setup-birth-date"
                            type="text"
                            inputMode="numeric"
                            value={birthDate}
                            onChange={handleBirthDateChange}
                            placeholder="dd/mm/yyyy"
                            maxLength={10}
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                </div>

                {/* Success Banner */}
                {successMessage && (
                    <div
                        role="status"
                        className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] font-medium rounded-[8px] flex items-center justify-between animate-fadeIn"
                    >
                        <div className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{successMessage}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setSuccessMessage(null)}
                            className="text-emerald-500 hover:text-emerald-700 font-bold ml-2 text-sm cursor-pointer"
                        >
                            ×
                        </button>
                    </div>
                )}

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
                                <span>Lưu thông tin</span>
                            </>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={handleSkip}
                        className="w-full h-11 text-brand-muted hover:text-brand-slate text-[13px] font-medium transition-colors cursor-pointer"
                    >
                        {successMessage ? "Đóng" : "Thiết lập sau"}
                    </button>
                </div>
            </form>
        </div>
    );
};
