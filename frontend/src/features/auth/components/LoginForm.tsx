import React, { useState } from "react";
import { Mail, Lock, EyeOff, Eye } from "lucide-react";

interface LoginFormProps {
    onSubmit?: (data: { email: string; password: string; remember: boolean }) => void;
    onGoogleLogin?: () => void;
    isLoading?: boolean;
    isGoogleLoading?: boolean;
    serverError?: string | null;
    onForgotPassword?: () => void;
    onSwitchToRegister?: () => void;
}

export const LoginForm: React.FC<LoginFormProps> = ({
    onSubmit,
    onGoogleLogin,
    isLoading = false,
    isGoogleLoading = false,
    serverError,
    onForgotPassword,
    onSwitchToRegister,
}) => {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [remember, setRemember] = useState(false);

    const handleSubmit = (e: React.SubmitEvent) => {
        e.preventDefault();
        if (onSubmit && !isLoading) {
            onSubmit({ email, password, remember });
        }
    };

    return (
        <div className="w-full max-w-md bg-white border border-brand-border rounded-card p-7 shadow-sm">
            {/* Form Title */}
            <div className="mb-6">
                <h1 className="text-[24px] font-bold text-brand-slate">
                    Chào mừng trở lại
                </h1>
                <p className="text-[14px] text-brand-muted mt-1">
                    Đăng nhập để tiếp tục thi đấu.
                </p>
            </div>

            {/* Form Fields */}
            <form onSubmit={handleSubmit} className="space-y-4">
                {/* 1. Email Field */}
                <div>
                    <label className="block text-[13px] font-semibold text-brand-slate">Email</label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white mt-1">
                        <Mail className="w-4.25 h-4.25 text-brand-muted shrink-0" />
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Nhập địa chỉ email của bạn"
                            className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                        />
                    </div>
                </div>

                {/* 2. Password Field */}
                <div>
                    <label className="block text-[13px] font-semibold text-brand-slate">Mật khẩu</label>
                    <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white mt-1">
                        <Lock className="w-4.25 h-4.25 text-brand-muted shrink-0" />
                        <input
                            type={showPassword ? "text" : "password"}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Nhập mật khẩu"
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
                </div>

                {/* 3. Remember and Forgot password */}
                <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={remember}
                            onChange={(e) => setRemember(e.target.checked)}
                            className="w-4 h-4 rounded border-brand-subtle text-brand-blue focus:ring-brand-blue cursor-pointer"
                        />
                        <span className="text-[13px] text-brand-muted">Ghi nhớ đăng nhập</span>
                    </label>

                    <button
                        type="button"
                        onClick={onForgotPassword}
                        className="text-[13px] font-medium text-brand-blue hover:underline cursor-pointer"
                    >
                        Quên mật khẩu?
                    </button>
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

                {/* 4. Login Button */}
                <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer mt-2"
                >
                    {isLoading ? (
                        <span className="inline-block w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                        <span>Đăng nhập</span>
                    )}
                </button>

                {/* Horizontal line */}
                <div className="flex items-center gap-3.5 my-4">
                    <div className="flex-1 h-px bg-brand-border" />
                    <span className="text-[12px] text-brand-muted">hoặc tiếp tục với</span>
                    <div className="flex-1 h-px bg-brand-border" />
                </div>

                {/* Google button */}
                <button
                    type="button"
                    onClick={onGoogleLogin}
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
                            <span>Đăng nhập bằng Google</span>
                        </>
                    )}
                </button>

                {/* Signup button */}
                <div className="text-center text-[14px] text-brand-muted pt-2">
                    <span>Chưa có tài khoản? </span>
                    <button
                        type="button"
                        onClick={onSwitchToRegister}
                        className="font-semibold text-brand-blue hover:underline cursor-pointer"
                    >
                        Đăng ký ngay
                    </button>
                </div>
            </form>
        </div>
    );
};
