import React, { useState, useEffect, useRef } from "react";
import { Mail, Lock, KeyRound, ShieldCheck, Eye, EyeOff, Check, ArrowLeft, RefreshCw, ArrowRight } from "lucide-react";
import { authApi } from "../api/authApi";
import { getErrorMessage } from "../../../lib/apiClient";
import { OTP_RESEND_COOLDOWN_SECONDS } from "../constants/auth";

interface ForgotPasswordFormProps {
    onBackToLogin: () => void;
    onSuccess: (message: string) => void;
}

export const ForgotPasswordForm: React.FC<ForgotPasswordFormProps> = ({
    onBackToLogin,
    onSuccess,
}) => {
    // Steps:
    // 1 = Enter Email
    // 2 = Verify OTP
    // 3 = Set New Password
    const [step, setStep] = useState<1 | 2 | 3>(1);

    // Form inputs
    const [email, setEmail] = useState("");
    const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
    const [resetToken, setResetToken] = useState<string | null>(null);
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");

    // Visibility toggles
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // Loading & Error states
    const [isLoading, setIsLoading] = useState(false);
    const [serverError, setServerError] = useState<string | null>(null);
    const [infoMessage, setInfoMessage] = useState<string | null>(null);

    // Cooldown timer for resend OTP (60 seconds)
    const [cooldown, setCooldown] = useState(0);

    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = setInterval(() => {
            setCooldown((prev) => prev - 1);
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldown]);

    // Auto-focus first OTP input when entering step 2
    useEffect(() => {
        if (step === 2) {
            setTimeout(() => {
                inputRefs.current[0]?.focus();
            }, 50);
        }
    }, [step]);

    // Password validation rules
    const isMinLength = newPassword.length >= 8;
    const hasLetterAndNumber = /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword);
    const isPasswordValid = isMinLength && hasLetterAndNumber;
    const isConfirmMatch = confirmPassword.length > 0 && newPassword === confirmPassword;

    // STEP 1: Submit email to request OTP
    const handleRequestOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedEmail = email.trim().toLowerCase();
        if (!trimmedEmail) return;

        setIsLoading(true);
        setServerError(null);

        try {
            const res = await authApi.forgotPassword({ email: trimmedEmail });
            setInfoMessage(res.message);
            setStep(2);
            setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
            setOtpDigits(["", "", "", "", "", ""]);
        } catch (err) {
            setServerError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    // STEP 2: Digit inputs handling
    const handleDigitChange = (index: number, value: string) => {
        setServerError(null);
        const cleaned = value.replace(/\D/g, "");

        // If pasting multiple digits
        if (cleaned.length > 1) {
            const newDigits = [...otpDigits];
            for (let i = 0; i < 6; i++) {
                if (cleaned[i]) {
                    newDigits[i] = cleaned[i];
                }
            }
            setOtpDigits(newDigits);
            const focusIndex = Math.min(cleaned.length, 5);
            inputRefs.current[focusIndex]?.focus();
            return;
        }

        const newDigits = [...otpDigits];
        newDigits[index] = cleaned;
        setOtpDigits(newDigits);

        if (cleaned && index < 5) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
    };

    // Resend OTP
    const handleResendOtp = async () => {
        if (cooldown > 0 || isLoading) return;
        const trimmedEmail = email.trim().toLowerCase();
        if (!trimmedEmail) return;

        setIsLoading(true);
        setServerError(null);

        try {
            const res = await authApi.forgotPassword({ email: trimmedEmail });
            setInfoMessage(res.message);
            setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
            setOtpDigits(["", "", "", "", "", ""]);
            inputRefs.current[0]?.focus();
        } catch (err) {
            setServerError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    // STEP 2: Verify OTP
    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setServerError(null);

        const fullOtp = otpDigits.join("");
        if (fullOtp.length !== 6) {
            setServerError("Vui lòng nhập đủ 6 chữ số mã OTP.");
            return;
        }

        setIsLoading(true);

        try {
            const res = await authApi.verifyResetOtp({
                email: email.trim().toLowerCase(),
                otp: fullOtp,
            });
            setResetToken(res.reset_token);
            setStep(3);
            setInfoMessage(null);
        } catch (err) {
            setServerError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    // STEP 3: Reset Password
    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setServerError(null);

        if (!isPasswordValid) {
            setServerError("Mật khẩu mới phải có ít nhất 8 ký tự, bao gồm cả chữ và số.");
            return;
        }

        if (newPassword !== confirmPassword) {
            setServerError("Mật khẩu xác nhận không trùng khớp.");
            return;
        }

        if (!resetToken) {
            setServerError("Phiên xác thực không hợp lệ. Vui lòng thực hiện lại từ đầu.");
            return;
        }

        setIsLoading(true);

        try {
            const res = await authApi.resetPassword({
                reset_token: resetToken,
                new_password: newPassword,
            });
            onSuccess(res.message || "Đặt lại mật khẩu thành công! Vui lòng đăng nhập với mật khẩu mới.");
        } catch (err) {
            setServerError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    const fullOtpEntered = otpDigits.every((d) => d.length === 1);

    return (
        <div className="w-full max-w-md bg-white border border-brand-border rounded-card p-7 shadow-sm animate-fadeIn">
            {/* Step Progress Pills */}
            <div className="flex items-center justify-center gap-2 mb-6">
                <div
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                        step >= 1 ? "w-8 bg-brand-blue" : "w-4 bg-gray-200"
                    }`}
                />
                <div
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                        step >= 2 ? "w-8 bg-brand-blue" : "w-4 bg-gray-200"
                    }`}
                />
                <div
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                        step >= 3 ? "w-8 bg-brand-blue" : "w-4 bg-gray-200"
                    }`}
                />
            </div>

            {/* Header */}
            <div className="mb-6 text-center">
                <div className="w-12 h-12 bg-blue-50 text-brand-blue rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-xs">
                    {step === 1 && <KeyRound className="w-6 h-6" />}
                    {step === 2 && <ShieldCheck className="w-6 h-6" />}
                    {step === 3 && <Lock className="w-6 h-6" />}
                </div>
                <h1 className="text-[22px] font-bold text-brand-slate">
                    {step === 1 && "Quên mật khẩu?"}
                    {step === 2 && "Xác thực mã OTP"}
                    {step === 3 && "Thiết lập mật khẩu mới"}
                </h1>
                <p className="text-[13px] text-brand-muted mt-1 px-2">
                    {step === 1 && (
                        "Nhập email đã đăng ký của bạn để nhận mã xác thực đặt lại mật khẩu."
                    )}
                    {step === 2 && (
                        <>
                            Mã xác thực 6 chữ số đã được gửi tới{" "}
                            <span className="font-semibold text-brand-slate">{email}</span>. Vui lòng nhập mã để tiếp tục.
                        </>
                    )}
                    {step === 3 && (
                        <>
                            Tạo mật khẩu mới cho tài khoản{" "}
                            <span className="font-semibold text-brand-slate">{email}</span>.
                        </>
                    )}
                </p>
            </div>

            {/* Error & Info Banners */}
            {serverError && (
                <div
                    role="alert"
                    aria-live="polite"
                    className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-[8px] flex items-center gap-2 animate-fadeIn"
                >
                    <span>{serverError}</span>
                </div>
            )}

            {infoMessage && step === 2 && (
                <div
                    role="status"
                    className="mb-4 p-3 bg-blue-50 border border-blue-200 text-brand-blue text-[13px] rounded-[8px] animate-fadeIn"
                >
                    <span>{infoMessage}</span>
                </div>
            )}

            {/* STEP 1: Enter Email */}
            {step === 1 && (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                    <div>
                        <label htmlFor="forgot-email" className="block text-[13px] font-semibold text-brand-slate mb-1">
                            Email
                        </label>
                        <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                            <Mail className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                            <input
                                id="forgot-email"
                                type="email"
                                required
                                autoComplete="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Nhập địa chỉ email của bạn"
                                className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={isLoading || !email.trim()}
                        className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer mt-2"
                    >
                        {isLoading ? (
                            <>
                                <span className="inline-block w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang gửi mã...</span>
                            </>
                        ) : (
                            <>
                                <span>Tiếp tục</span>
                                <ArrowRight className="w-4.5 h-4.5" />
                            </>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={onBackToLogin}
                        className="w-full h-10 text-brand-muted hover:text-brand-slate text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Quay lại đăng nhập</span>
                    </button>
                </form>
            )}

            {/* STEP 2: Enter & Verify OTP */}
            {step === 2 && (
                <form onSubmit={handleVerifyOtp} className="space-y-5">
                    {/* 6 Digit Inputs */}
                    <div>
                        <label className="block text-[13px] font-semibold text-brand-slate text-center mb-2">
                            Nhập 6 chữ số mã xác thực
                        </label>
                        <div className="flex justify-center gap-2 sm:gap-2.5">
                            {otpDigits.map((digit, idx) => (
                                <input
                                    key={idx}
                                    ref={(el) => {
                                        inputRefs.current[idx] = el;
                                    }}
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    value={digit}
                                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                                    onKeyDown={(e) => handleKeyDown(idx, e)}
                                    className="w-11 h-12 sm:w-12 sm:h-13 text-center text-[20px] font-bold text-brand-slate border border-gray-300 rounded-[8px] focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all bg-white"
                                />
                            ))}
                        </div>

                        {/* Resend OTP button */}
                        <div className="flex justify-center mt-3">
                            {cooldown > 0 ? (
                                <span className="text-[12px] text-brand-muted">
                                    Gửi lại mã sau <span className="font-semibold text-brand-blue">{cooldown}s</span>
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleResendOtp}
                                    disabled={isLoading}
                                    className="text-[12px] font-medium text-brand-blue hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                    <span>Gửi lại mã OTP</span>
                                </button>
                            )}
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={!fullOtpEntered || isLoading}
                        className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
                    >
                        {isLoading ? (
                            <>
                                <span className="inline-block w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang xác thực mã...</span>
                            </>
                        ) : (
                            <>
                                <span>Xác thực OTP</span>
                                <ArrowRight className="w-4.5 h-4.5" />
                            </>
                        )}
                    </button>

                    <div className="flex items-center justify-between pt-1">
                        <button
                            type="button"
                            onClick={() => {
                                setStep(1);
                                setServerError(null);
                            }}
                            className="text-[13px] text-brand-muted hover:text-brand-slate transition-colors cursor-pointer"
                        >
                            ← Đổi email khác
                        </button>
                        <button
                            type="button"
                            onClick={onBackToLogin}
                            className="text-[13px] font-medium text-brand-blue hover:underline cursor-pointer"
                        >
                            Quay lại đăng nhập
                        </button>
                    </div>
                </form>
            )}

            {/* STEP 3: Enter New Password (Only shown AFTER OTP is verified) */}
            {step === 3 && (
                <form onSubmit={handleResetPassword} className="space-y-4">
                    {/* New Password */}
                    <div>
                        <label htmlFor="reset-new-password" className="block text-[13px] font-semibold text-brand-slate mb-1">
                            Mật khẩu mới
                        </label>
                        <div className="h-12 border border-gray-300 rounded-[8px] px-3.5 flex items-center gap-2.5 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue transition-all bg-white">
                            <Lock className="w-4.5 h-4.5 text-brand-muted shrink-0" />
                            <input
                                id="reset-new-password"
                                type={showNewPassword ? "text" : "password"}
                                required
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="Nhập mật khẩu mới"
                                className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                            />
                            <button
                                type="button"
                                tabIndex={-1}
                                aria-label={showNewPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                                onClick={() => setShowNewPassword(!showNewPassword)}
                                className="text-brand-muted hover:text-brand-slate transition-colors cursor-pointer"
                            >
                                {showNewPassword ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
                            </button>
                        </div>

                        {/* Password rules indicator */}
                        {newPassword.length > 0 && (
                            <div className="space-y-1.5 mt-2 text-[12px]">
                                <div className={`flex items-center gap-1.5 transition-colors ${isMinLength ? "text-emerald-600 font-medium" : "text-brand-muted"}`}>
                                    <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center ${isMinLength ? "bg-emerald-100 text-emerald-600" : "bg-gray-100 text-gray-400"}`}>
                                        {isMinLength ? <Check className="w-2.5 h-2.5 stroke-3" /> : "○"}
                                    </span>
                                    <span>Ít nhất 8 ký tự</span>
                                </div>
                                <div className={`flex items-center gap-1.5 transition-colors ${hasLetterAndNumber ? "text-emerald-600 font-medium" : "text-brand-muted"}`}>
                                    <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center ${hasLetterAndNumber ? "bg-emerald-100 text-emerald-600" : "bg-gray-100 text-gray-400"}`}>
                                        {hasLetterAndNumber ? <Check className="w-2.5 h-2.5 stroke-3" /> : "○"}
                                    </span>
                                    <span>Bao gồm cả chữ cái và chữ số</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Confirm Password */}
                    <div>
                        <label htmlFor="reset-confirm-password" className="block text-[13px] font-semibold text-brand-slate mb-1">
                            Xác nhận mật khẩu mới
                        </label>
                        <div className={`h-12 border rounded-[8px] px-3.5 flex items-center gap-2.5 transition-all bg-white ${
                            confirmPassword.length > 0
                                ? isConfirmMatch
                                    ? "border-emerald-400 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500"
                                    : "border-red-400 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500"
                                : "border-gray-300 focus-within:border-brand-blue focus-within:ring-1 focus-within:ring-brand-blue"
                        }`}>
                            <Lock className={`w-4.5 h-4.5 shrink-0 ${
                                confirmPassword.length > 0 ? (isConfirmMatch ? "text-emerald-500" : "text-red-400") : "text-brand-muted"
                            }`} />
                            <input
                                id="reset-confirm-password"
                                type={showConfirmPassword ? "text" : "password"}
                                required
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="Nhập lại mật khẩu mới"
                                className="w-full h-full text-[14px] text-brand-slate placeholder:text-gray-400 outline-none bg-transparent"
                            />
                            <button
                                type="button"
                                tabIndex={-1}
                                aria-label={showConfirmPassword ? "Ẩn mật khẩu xác nhận" : "Hiện mật khẩu xác nhận"}
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                className="text-brand-muted hover:text-brand-slate transition-colors cursor-pointer"
                            >
                                {showConfirmPassword ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
                            </button>
                        </div>
                        {confirmPassword.length > 0 && !isConfirmMatch && (
                            <p className="text-[12px] text-red-500 mt-1.5 font-medium animate-fadeIn">
                                Mật khẩu xác nhận không trùng khớp.
                            </p>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={isLoading || !isPasswordValid || !isConfirmMatch}
                        className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer mt-2"
                    >
                        {isLoading ? (
                            <>
                                <span className="inline-block w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang lưu mật khẩu mới...</span>
                            </>
                        ) : (
                            <span>Lưu mật khẩu & Hoàn tất</span>
                        )}
                    </button>

                    <div className="flex items-center justify-center pt-1">
                        <button
                            type="button"
                            onClick={onBackToLogin}
                            className="text-[13px] font-medium text-brand-blue hover:underline cursor-pointer"
                        >
                            Quay lại đăng nhập
                        </button>
                    </div>
                </form>
            )}
        </div>
    );
};
