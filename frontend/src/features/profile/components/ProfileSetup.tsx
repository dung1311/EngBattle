import React, { useState } from "react";
import { User, Calendar, Check } from "lucide-react";
import { profileApi } from "../api/profileApi";
import type { User as UserType } from "../../../types/user";
import { getErrorMessage } from "../../../lib/apiClient";
import { DEFAULT_AVATARS, getSafeAvatarUrl } from "../../../constants/avatars";
import { GENDER_OPTIONS, normalizeGender } from "../../../constants/profile";
import { formatToDdMmYyyy, maskDateInput, validateDdMmYyyy } from "../../../utils/date";

interface ProfileSetupProps {
    user: UserType;
    onComplete: (updatedUser: UserType) => void;
    onClose?: () => void;
    isMandatory?: boolean;
}

export const ProfileSetup: React.FC<ProfileSetupProps> = ({
    user,
    onComplete,
    onClose,
    isMandatory,
}) => {
    // Determine if this is a mandatory setup (no display_name, gender, or birth_date)
    const isForcedSetup =
        isMandatory ??
        (!user.gender || !user.birth_date || !user.display_name || !user.display_name.trim());

    const [displayName, setDisplayName] = useState(user.display_name || "");
    const [gender, setGender] = useState<string>(normalizeGender(user.gender));
    const [birthDate, setBirthDate] = useState<string>(formatToDdMmYyyy(user.birth_date));
    const [selectedAvatar, setSelectedAvatar] = useState<string>(() => {
        if (user.avatar_url && !user.avatar_url.includes("googleusercontent.com")) {
            return user.avatar_url;
        }
        return getSafeAvatarUrl(null, user.id);
    });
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

        // 1. Mandatory Display Name check
        const cleanName = displayName.trim();
        if (!cleanName) {
            setError("Vui lòng nhập tên hiển thị của bạn.");
            return;
        }
        if (cleanName.length < 2 || cleanName.length > 50) {
            setError("Tên hiển thị phải có độ dài từ 2 đến 50 ký tự.");
            return;
        }

        // 2. Mandatory Gender check
        const cleanGender = gender.trim();
        if (!cleanGender) {
            setError("Vui lòng chọn giới tính.");
            return;
        }

        // 3. Mandatory Birth Date check
        const cleanBirthDate = birthDate.trim();
        if (!cleanBirthDate) {
            setError("Vui lòng nhập ngày sinh theo định dạng dd/mm/yyyy.");
            return;
        }
        const validation = validateDdMmYyyy(cleanBirthDate, true);
        if (!validation.isValid) {
            setError(validation.error || "Ngày sinh không hợp lệ. Vui lòng kiểm tra lại.");
            return;
        }

        setIsLoading(true);

        try {
            const updated = await profileApi.updateProfile({
                display_name: cleanName,
                gender: cleanGender,
                birth_date: cleanBirthDate,
                avatar_url: selectedAvatar || undefined,
            });

            // Update user in storage
            localStorage.setItem("user", JSON.stringify(updated));
            sessionStorage.setItem("user", JSON.stringify(updated));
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
        <div className="w-full max-w-lg mx-auto bg-white border border-brand-border rounded-card p-6 sm:p-8 shadow-sm animate-fadeIn">
            {/* Header */}
            <div className="text-center mb-6">
                <h1 className="text-[22px] sm:text-[24px] font-bold text-brand-slate">
                    {isForcedSetup ? "Hoàn tất thiết lập hồ sơ" : "Cập nhật hồ sơ"}
                </h1>
                {isForcedSetup && (
                    <p className="text-[13px] text-gray-500 mt-1.5 leading-relaxed max-w-md mx-auto">
                        Vui lòng điền đầy đủ các thông tin bắt buộc bên dưới để bắt đầu trải nghiệm EngBattle.
                    </p>
                )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
                {/* Avatar Preview & Selection */}
                <div>
                    <label className="block text-[13px] font-semibold text-brand-slate mb-2 text-center">
                        Ảnh linh vật đại diện
                    </label>
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-20 h-20 rounded-full border-2 border-brand-blue bg-blue-50 flex items-center justify-center overflow-hidden shadow-xs">
                            <img
                                src={getSafeAvatarUrl(selectedAvatar, user.id)}
                                alt="Avatar Preview"
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                    e.currentTarget.src = getSafeAvatarUrl(null, user.id);
                                }}
                            />
                        </div>

                        {/* 24 Animal Avatars Grid */}
                        <div className="w-full">
                            <div className="mb-1.5 px-0.5">
                                <span className="text-[12px] font-medium text-brand-muted">
                                    Chọn linh vật yêu thích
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

                {/* 1. Display Name (Mandatory) */}
                <div>
                    <label htmlFor="setup-display-name" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        <span>Tên hiển thị</span>
                        <span className="text-red-500 font-bold ml-1">*</span>
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <User className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="setup-display-name"
                            type="text"
                            required
                            value={displayName}
                            onChange={(e) => {
                                setDisplayName(e.target.value);
                                setSuccessMessage(null);
                            }}
                            placeholder="Nhập tên hiển thị của bạn (2 - 50 ký tự)"
                            maxLength={50}
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                    <p className="text-[12px] text-brand-muted mt-1">
                        Tên này sẽ hiển thị với đối thủ trong các trận đấu battle.
                    </p>
                </div>

                {/* 2. Gender Dropdown (Mandatory) */}
                <div>
                    <label htmlFor="setup-gender" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        <span>Giới tính</span>
                        <span className="text-red-500 font-bold ml-1">*</span>
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <select
                            id="setup-gender"
                            required
                            value={gender}
                            onChange={(e) => {
                                setGender(e.target.value);
                                setSuccessMessage(null);
                            }}
                            className="w-full h-full text-[14px] text-brand-slate outline-none bg-transparent cursor-pointer"
                        >
                            <option value="">-- Chọn giới tính --</option>
                            {GENDER_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* 3. Birth Date (dd/mm/yyyy) (Mandatory) */}
                <div>
                    <label htmlFor="setup-birth-date" className="block text-[13px] font-semibold text-brand-slate mb-1">
                        <span>Ngày sinh</span>
                        <span className="text-red-500 font-bold ml-1">*</span>
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <Calendar className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="setup-birth-date"
                            type="text"
                            required
                            inputMode="numeric"
                            value={birthDate}
                            onChange={handleBirthDateChange}
                            placeholder="dd/mm/yyyy"
                            maxLength={10}
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent font-mono"
                        />
                    </div>
                    <p className="text-[12px] text-brand-muted mt-1">
                        Định dạng ngày/tháng/năm (Ví dụ: 15/08/2000).
                    </p>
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
                        className="p-3 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-[8px] animate-fadeIn font-medium"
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
                                <span>{isForcedSetup ? "Hoàn tất thiết lập hồ sơ" : "Lưu thông tin"}</span>
                            </>
                        )}
                    </button>

                    {!isForcedSetup && (
                        <button
                            type="button"
                            onClick={handleSkip}
                            className="w-full h-11 text-brand-muted hover:text-brand-slate text-[13px] font-medium transition-colors cursor-pointer"
                        >
                            {successMessage ? "Đóng" : "Hủy bỏ"}
                        </button>
                    )}
                </div>
            </form>
        </div>
    );
};
