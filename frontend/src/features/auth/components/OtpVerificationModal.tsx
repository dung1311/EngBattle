import React, { useState, useRef, useEffect } from "react";
import { Mail, ArrowRight, RotateCw } from "lucide-react";
import { useOtpVerification } from "../hooks/useOtpVerification";
import type { TokenResponse } from "../types";

interface OtpVerificationModalProps {
    email: string;
    password: string;
    onSuccess: (response: TokenResponse) => void;
    onCancel: () => void;
}

export const OtpVerificationModal: React.FC<OtpVerificationModalProps> = ({
    email,
    password,
    onSuccess,
    onCancel,
}) => {
    const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    const {
        verifyOtp,
        resendOtp,
        isVerifying,
        isResending,
        error,
        cooldown,
        clearError,
    } = useOtpVerification({
        email,
        password,
        onSuccess,
    });

    useEffect(() => {
        // Focus first input on mount
        inputRefs.current[0]?.focus();
    }, []);

    const handleDigitChange = (index: number, value: string) => {
        clearError();
        const cleaned = value.replace(/\D/g, "");

        // If pasting a full 6-digit code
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

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const fullOtp = otpDigits.join("");
        if (fullOtp.length !== 6) return;
        await verifyOtp(fullOtp);
    };

    const fullOtpEntered = otpDigits.every((d) => d.length === 1);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn">
            <div className="w-full max-w-md bg-white border border-brand-border rounded-card p-7 shadow-lg relative">
                {/* Header */}
                <div className="text-center mb-6">
                    <div className="w-12 h-12 bg-blue-50 text-brand-blue rounded-full flex items-center justify-center mx-auto mb-3">
                        <Mail className="w-6 h-6" />
                    </div>
                    <h2 className="text-[22px] font-bold text-brand-slate">
                        Xác thực tài khoản
                    </h2>
                    <p className="text-[13px] text-brand-muted mt-1 px-4">
                        Chúng tôi đã gửi mã xác thực 6 chữ số đến email: <br />
                        <span className="font-semibold text-brand-slate">{email}</span>
                    </p>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="space-y-5">
                    {/* 6 Digit Inputs */}
                    <div className="flex justify-center gap-2.5">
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
                                className="w-12 h-13 text-center text-[20px] font-bold text-brand-slate border border-gray-300 rounded-[8px] focus:border-brand-blue focus:ring-1 focus:ring-brand-blue outline-none transition-all bg-white"
                            />
                        ))}
                    </div>

                    {/* Error Banner */}
                    {error && (
                        <div
                            role="alert"
                            className="p-3 bg-red-50 border border-red-200 text-red-600 text-[13px] rounded-[8px] text-center animate-fadeIn"
                        >
                            {error}
                        </div>
                    )}

                    {/* Submit Button */}
                    <button
                        type="submit"
                        disabled={!fullOtpEntered || isVerifying}
                        className="w-full h-12 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-[14px] rounded-btn flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                    >
                        {isVerifying ? (
                            <>
                                <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                <span>Đang xác thực...</span>
                            </>
                        ) : (
                            <>
                                <span>Xác nhận & Hoàn tất</span>
                                <ArrowRight className="w-4.5 h-4.5" />
                            </>
                        )}
                    </button>

                    {/* Resend OTP */}
                    <div className="text-center pt-2">
                        {cooldown > 0 ? (
                            <p className="text-[13px] text-brand-muted">
                                Gửi lại mã sau <span className="font-semibold text-brand-blue">{cooldown}s</span>
                            </p>
                        ) : (
                            <button
                                type="button"
                                onClick={() => resendOtp()}
                                disabled={isResending}
                                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-blue hover:underline cursor-pointer"
                            >
                                <RotateCw className={`w-3.5 h-3.5 ${isResending ? "animate-spin" : ""}`} />
                                <span>Gửi lại mã OTP</span>
                            </button>
                        )}
                    </div>

                    {/* Cancel / Back button */}
                    <div className="border-t border-brand-border pt-4 text-center">
                        <button
                            type="button"
                            onClick={onCancel}
                            className="text-[13px] text-brand-muted hover:text-brand-slate cursor-pointer"
                        >
                            Quay lại trang đăng ký
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
