import React, { useState } from "react";
import { User as UserIcon, Mail, Lock, Eye, EyeOff, Check } from "lucide-react";
import type { UserRegisterRequest } from "../types";

interface RegisterFormProps {
    onSubmit?: (data: UserRegisterRequest) => void;
    onGoogleRegister?: () => void;
    isLoading?: boolean;
    isGoogleLoading?: boolean;
    serverError?: string | null;
    onSwitchToLogin?: () => void;
}

export const RegisterForm: React.FC<RegisterFormProps> = ({
    onSubmit,
    onGoogleRegister,
    isLoading = false,
    isGoogleLoading = false,
    serverError,
    onSwitchToLogin,
}) => {
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // Track fields that user has interacted with (touched/blurred)
    const [touched, setTouched] = useState({
        username: false,
        email: false,
        password: false,
        confirmPassword: false,
    });

    // Track which field is currently active (focused)
    const [focused, setFocused] = useState({
        username: false,
        email: false,
        password: false,
        confirmPassword: false,
    });

    // Real-time validations
    const usernameRegex = /^[a-zA-Z0-9_]{3,30}$/;
    const isUsernameValid = usernameRegex.test(username.trim());
    const showUsernameError = !focused.username && touched.username && username.length > 0 && !isUsernameValid;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const isEmailValid = emailRegex.test(email.trim());
    const showEmailError = !focused.email && touched.email && email.length > 0 && !isEmailValid;

    const isMinLength = password.length >= 8;
    const hasLetterAndNumber = /(?=.*[A-Za-z])(?=.*\d)/.test(password);
    const isPasswordValid = isMinLength && hasLetterAndNumber;

    const isConfirmMatch = confirmPassword.length > 0 && confirmPassword === password;
    const showConfirmError = !focused.confirmPassword && touched.confirmPassword && confirmPassword.length > 0 && !isConfirmMatch;

    const handleSubmit = (e: React.SubmitEvent) => {
        e.preventDefault();

        // Mark all fields as touched upon submission attempt
        setTouched({
            username: true,
            email: true,
            password: true,
            confirmPassword: true,
        });

        const trimmedUsername = username.trim();
        if (!trimmedUsername || !isUsernameValid) {
            return;
        }

        const trimmedEmail = email.trim().toLowerCase();
        if (!trimmedEmail || !isEmailValid) {
            return;
        }

        if (!isPasswordValid) {
            return;
        }

        if (password !== confirmPassword) {
            return;
        }

        if (onSubmit && !isLoading) {
            onSubmit({
                username: trimmedUsername,
                email: trimmedEmail,
                password,
            });
        }
    };

    return (
        <div className="w-full max-w-md bg-white border border-brand-border rounded-card p-7 shadow-sm">
            {/* Form Title */}
            <div className="mb-6">
                <h1 className="text-[24px] font-bold text-brand-slate">
                    Bắt đầu cùng EngBattle
                </h1>
                <p className="text-[14px] text-brand-muted mt-1">
                    Tạo tài khoản và sẵn sàng cho trận đấu đầu tiên.
                </p>
            </div>

            {/* Form Fields */}
            <form onSubmit={handleSubmit} className="space-y-4">
                {/* 1. Username Field */}
                <div>
                    <label
                        htmlFor="register-username"
                        className="block text-[13px] font-semibold text-brand-slate mb-1"
                    >
                        Tên người dùng
                    </label>
                    <div
                        className={`h-12 border rounded-[8px] px-3.5 flex items-center gap-2.5 transition-all bg-white ${showUsernameError
                            ? "border-red-400 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500"
                            : "border-gray-300 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue"
                            }`}
                    >
                        <UserIcon className={`w-4.5 h-4.5 shrink-0 ${showUsernameError ? "text-red-400" : "text-brand-muted"}`} />
                        <input
                            id="register-username"
                            type="text"
                            required
                            autoComplete="username"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            onFocus={() => setFocused(prev => ({ ...prev, username: true }))}
                            onBlur={() => {
                                setFocused(prev => ({ ...prev, username: false }));
                                setTouched(prev => ({ ...prev, username: true }));
                            }}
                            placeholder="Nhập tên người dùng"
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                    {showUsernameError && (
                        <p className="text-[12px] text-red-500 mt-1.5 font-medium animate-fadeIn">
                            Tên đăng nhập từ 3-30 ký tự, chỉ gồm chữ cái, chữ số và dấu gạch dưới.
                        </p>
                    )}
                </div>

                {/* 2. Email Field */}
                <div>
                    <label
                        htmlFor="register-email"
                        className="block text-[13px] font-semibold text-brand-slate mb-1"
                    >
                        Email
                    </label>
                    <div
                        className={`h-12 border rounded-[8px] px-3.5 flex items-center gap-2.5 transition-all bg-white ${showEmailError
                            ? "border-red-400 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500"
                            : "border-gray-300 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue"
                            }`}
                    >
                        <Mail className={`w-4.5 h-4.5 shrink-0 ${showEmailError ? "text-red-400" : "text-brand-muted"}`} />
                        <input
                            id="register-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            onFocus={() => setFocused(prev => ({ ...prev, email: true }))}
                            onBlur={() => {
                                setFocused(prev => ({ ...prev, email: false }));
                                setTouched(prev => ({ ...prev, email: true }));
                            }}
                            placeholder="Nhập địa chỉ email của bạn"
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                    {showEmailError && (
                        <p className="text-[12px] text-red-500 mt-1.5 font-medium animate-fadeIn">
                            Định dạng email chưa đúng (ví dụ: name@example.com).
                        </p>
                    )}
                </div>

                {/* 3. Password Field */}
                <div>
                    <label
                        htmlFor="register-password"
                        className="block text-[13px] font-semibold text-brand-slate mb-1"
                    >
                        Mật khẩu
                    </label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                        <Lock className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                        <input
                            id="register-password"
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onFocus={() => setFocused(prev => ({ ...prev, password: true }))}
                            onBlur={() => {
                                setFocused(prev => ({ ...prev, password: false }));
                                setTouched(prev => ({ ...prev, password: true }));
                            }}
                            placeholder="Tạo mật khẩu"
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                            onClick={() => setShowPassword(!showPassword)}
                            className="text-brand-muted hover:text-brand-slate transition-colors cursor-pointer"
                        >
                            {showPassword ? (
                                <EyeOff className="w-4.5 h-4.5" />
                            ) : (
                                <Eye className="w-4.5 h-4.5" />
                            )}
                        </button>
                    </div>

                    {/* Real-time Password Strength Criteria */}
                    {password.length > 0 ? (
                        <div className="space-y-1.5 mt-2 text-[12px]">
                            {/* Rule 1: Min 8 chars */}
                            <div className={`flex items-center gap-1.5 transition-colors ${isMinLength ? "text-emerald-600 font-medium" : "text-brand-muted"
                                }`}>
                                <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center transition-colors ${isMinLength ? "bg-emerald-100 text-emerald-600" : "bg-gray-100 text-gray-400"
                                    }`}>
                                    {isMinLength ? <Check className="w-2.5 h-2.5 stroke-3" /> : "○"}
                                </span>
                                <span>Ít nhất 8 ký tự</span>
                            </div>

                            {/* Rule 2: Letter and Number */}
                            <div className={`flex items-center gap-1.5 transition-colors ${hasLetterAndNumber ? "text-emerald-600 font-medium" : "text-brand-muted"
                                }`}>
                                <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center transition-colors ${hasLetterAndNumber ? "bg-emerald-100 text-emerald-600" : "bg-gray-100 text-gray-400"
                                    }`}>
                                    {hasLetterAndNumber ? <Check className="w-2.5 h-2.5 stroke-3" /> : "○"}
                                </span>
                                <span>Bao gồm cả chữ cái và chữ số</span>
                            </div>
                        </div>
                    ) : (
                        <p className="text-[12px] text-brand-muted mt-1.5 font-normal">
                            Ít nhất 8 ký tự, gồm chữ và số.
                        </p>
                    )}
                </div>

                {/* 4. Confirm Password Field */}
                <div>
                    <label
                        htmlFor="register-confirm-password"
                        className="block text-[13px] font-semibold text-brand-slate mb-1"
                    >
                        Xác nhận mật khẩu
                    </label>
                    <div
                        className={`h-12 border rounded-[8px] px-3.5 flex items-center gap-2.5 transition-all bg-white ${showConfirmError
                            ? "border-red-400 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500"
                            : isConfirmMatch
                                ? "border-emerald-400 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500"
                                : "border-gray-300 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue"
                            }`}
                    >
                        <Lock className={`w-4.5 h-4.5 shrink-0 ${showConfirmError ? "text-red-400" : isConfirmMatch ? "text-emerald-500" : "text-brand-muted"}`} />
                        <input
                            id="register-confirm-password"
                            type={showConfirmPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            onFocus={() => setFocused(prev => ({ ...prev, confirmPassword: true }))}
                            onBlur={() => {
                                setFocused(prev => ({ ...prev, confirmPassword: false }));
                                setTouched(prev => ({ ...prev, confirmPassword: true }));
                            }}
                            placeholder="Nhập lại mật khẩu"
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                        <button
                            type="button"
                            tabIndex={-1}
                            aria-label={showConfirmPassword ? "Ẩn mật khẩu xác nhận" : "Hiện mật khẩu xác nhận"}
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                            className="text-brand-muted hover:text-brand-slate transition-colors cursor-pointer"
                        >
                            {showConfirmPassword ? (
                                <EyeOff className="w-4.5 h-4.5" />
                            ) : (
                                <Eye className="w-4.5 h-4.5" />
                            )}
                        </button>
                    </div>
                    {showConfirmError && (
                        <p className="text-[12px] text-red-500 mt-1.5 font-medium animate-fadeIn">
                            Mật khẩu xác nhận không trùng khớp.
                        </p>
                    )}
                </div>

                {/* Server Error Banner */}
                {serverError && (
                    <div
                        role="alert"
                        aria-live="polite"
                        className="p-3 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-[8px] flex items-center gap-2 animate-fadeIn"
                    >
                        <span>{serverError}</span>
                    </div>
                )}

                {/* Submit Button */}
                <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer mt-2"
                >
                    {isLoading ? (
                        <>
                            <span className="inline-block w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>Đang tạo tài khoản...</span>
                        </>
                    ) : (
                        <>
                            <span>Tạo tài khoản</span>
                            {/* <ArrowRight className="w-4.5 h-4.5" /> */}
                        </>
                    )}
                </button>

                {/* Horizontal divider */}
                <div className="flex items-center gap-3.5 my-4">
                    <div className="flex-1 h-px bg-brand-border" />
                    <span className="text-[12px] text-brand-muted">hoặc tiếp tục với</span>
                    <div className="flex-1 h-px bg-brand-border" />
                </div>

                {/* Google Sign-up button */}
                <button
                    type="button"
                    onClick={onGoogleRegister}
                    disabled={isLoading || isGoogleLoading}
                    className="w-full h-12 bg-white hover:bg-gray-50 disabled:bg-gray-50 border border-brand-subtle rounded-btn flex items-center justify-center gap-3 transition-colors cursor-pointer text-brand-slate font-semibold text-[14px]"
                >
                    {isGoogleLoading ? (
                        <>
                            <span className="inline-block w-4.5 h-4.5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin" />
                            <span>Đang kết nối Google...</span>
                        </>
                    ) : (
                        <>
                            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                                <path
                                    fill="#4285F4"
                                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                />
                                <path
                                    fill="#34A853"
                                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                />
                                <path
                                    fill="#FBBC05"
                                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                                />
                                <path
                                    fill="#EA4335"
                                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                                />
                            </svg>
                            <span>Đăng ký bằng Google</span>
                        </>
                    )}
                </button>

                {/* Switch to login link */}
                <div className="text-center text-[14px] text-brand-muted pt-2">
                    <span>Đã có tài khoản? </span>
                    <button
                        type="button"
                        onClick={onSwitchToLogin}
                        className="font-semibold text-brand-blue hover:underline cursor-pointer"
                    >
                        Đăng nhập
                    </button>
                </div>
            </form>
        </div>
    );
};
