import { useState, useEffect } from "react";
import { Header } from "./components/layout/Header";
import {
    LoginForm,
    RegisterForm,
    OtpVerificationModal,
    ProfileSetup,
    ForgotPasswordForm,
    useRegister,
    useLogin,
    useGoogleAuth,
    authApi,
} from "./features/auth";
import type { User } from "./features/auth/types";
import { LogOut, Trophy, Swords, Sparkles, Settings } from "lucide-react";

export default function App() {
    const [mode, setMode] = useState<"login" | "register" | "forgot-password">("register");
    const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [isProfileSetup, setIsProfileSetup] = useState(false);

    // Load initial user session from storage
    useEffect(() => {
        const storedUser = localStorage.getItem("user") || sessionStorage.getItem("user");
        const token = localStorage.getItem("access_token");
        if (storedUser && token) {
            try {
                setCurrentUser(JSON.parse(storedUser));
            } catch {
                localStorage.removeItem("user");
            }
        }
    }, []);

    // Registration hook
    const {
        register,
        isLoading: isRegisterLoading,
        error: registerError,
        clearError: clearRegisterError,
    } = useRegister({
        onSuccess: (_response, email) => {
            // Open OTP modal for this email
            setPendingOtpEmail(email);
        },
    });

    // Login hook
    const {
        login,
        isLoading: isLoginLoading,
        error: loginError,
        clearError: clearLoginError,
    } = useLogin({
        onSuccess: (response) => {
            setCurrentUser(response.user);
            setSuccessMessage(null);
        },
    });

    // Google Auth hook
    const {
        loginWithGoogle,
        isLoading: isGoogleLoading,
        error: googleError,
        clearError: clearGoogleError,
    } = useGoogleAuth({
        onSuccess: (response) => {
            setCurrentUser(response.user);
            setSuccessMessage(null);
        },
    });

    const handleSwitchMode = (nextMode: "login" | "register" | "forgot-password") => {
        clearRegisterError();
        clearLoginError();
        clearGoogleError();
        setSuccessMessage(null);
        setMode(nextMode);
    };

    const handleLogout = async () => {
        try {
            await authApi.logout();
        } catch {
            // ignore network logout errors
        } finally {
            localStorage.removeItem("access_token");
            localStorage.removeItem("user");
            sessionStorage.clear();
            setCurrentUser(null);
            setIsProfileSetup(false);
            setMode("login");
        }
    };

    return (
        <div className="min-h-screen bg-brand-canvas flex flex-col">
            <Header
                rightAction={
                    currentUser ? (
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setIsProfileSetup(true)}
                                title="Chỉnh sửa hồ sơ"
                                className="flex items-center gap-2 p-1.5 -m-1.5 rounded-lg hover:bg-gray-100/70 transition-colors cursor-pointer text-left group"
                            >
                                <div className="w-9 h-9 rounded-full bg-brand-blue text-white font-bold text-[13px] flex items-center justify-center shadow-xs overflow-hidden">
                                    {currentUser.avatar_url ? (
                                        <img
                                            src={currentUser.avatar_url}
                                            alt={currentUser.display_name || currentUser.username || "Avatar"}
                                            className="w-full h-full object-cover"
                                            referrerPolicy="no-referrer"
                                        />
                                    ) : (
                                        currentUser.avatar_initials || currentUser.email.slice(0, 2).toUpperCase()
                                    )}
                                </div>
                                <div className="hidden sm:block">
                                    <div className="text-[13px] font-semibold text-brand-slate leading-tight group-hover:text-brand-blue transition-colors">
                                        {currentUser.display_name || currentUser.username || currentUser.email.split("@")[0]}
                                    </div>
                                    <div className="text-[11px] text-brand-muted truncate max-w-35">
                                        {currentUser.email}
                                    </div>
                                </div>
                                <Settings className="w-4 h-4 text-brand-muted group-hover:text-brand-blue hidden sm:block ml-0.5 transition-colors" />
                            </button>
                            <button
                                type="button"
                                onClick={handleLogout}
                                title="Đăng xuất"
                                className="p-2 text-brand-muted hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                                <LogOut className="w-4.5 h-4.5" />
                            </button>
                        </div>
                    ) : null
                }
            />

            <main className="flex-1 flex flex-col items-center justify-center p-4">
                {/* Logged in state dashboard view or profile setup */}
                {currentUser ? (
                    isProfileSetup ? (
                        <ProfileSetup
                            user={currentUser}
                            onComplete={(updatedUser) => {
                                setCurrentUser(updatedUser);
                                setIsProfileSetup(false);
                            }}
                        />
                    ) : (
                        <div className="w-full max-w-xl bg-white border border-brand-border rounded-card p-8 shadow-sm text-center animate-fadeIn">
                            <div className="w-16 h-16 bg-blue-50 text-brand-blue rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-xs">
                                <Swords className="w-8 h-8" />
                            </div>
                            <h1 className="text-[24px] font-extrabold text-brand-slate mb-1">
                                Sẵn sàng tham chiến, {currentUser.display_name || currentUser.username || "Chiến binh"}!
                            </h1>
                            <p className="text-[14px] text-brand-muted mb-6">
                                Tài khoản của bạn đã được xác thực an toàn. Bạn có thể vào phòng chờ hoặc tạo trận đấu mới.
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                                <div className="p-4 rounded-xl border border-blue-100 bg-blue-50/50 text-left">
                                    <div className="flex items-center gap-2 text-brand-blue font-bold text-[13px] mb-1">
                                        <Trophy className="w-4 h-4" />
                                        <span>Hạng Rank</span>
                                    </div>
                                    <div className="text-[20px] font-black text-brand-slate">Tân binh</div>
                                    <div className="text-[12px] text-brand-muted">0 Điểm ELO</div>
                                </div>

                                <div className="p-4 rounded-xl border border-emerald-100 bg-emerald-50/50 text-left">
                                    <div className="flex items-center gap-2 text-emerald-600 font-bold text-[13px] mb-1">
                                        <Sparkles className="w-4 h-4" />
                                        <span>Trạng thái</span>
                                    </div>
                                    <div className="text-[20px] font-black text-emerald-700">Đã kích hoạt</div>
                                    <div className="text-[12px] text-emerald-600">Bảo mật đa lớp (OAuth / OTP + Token)</div>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3">
                                <button
                                    type="button"
                                    className="flex-1 h-12 bg-brand-blue hover:bg-blue-700 text-white font-semibold text-[14px] rounded-btn transition-colors cursor-pointer shadow-sm"
                                >
                                    Tìm trận đấu ngay
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsProfileSetup(true)}
                                    className="h-12 px-5 border border-brand-border hover:bg-brand-canvas text-brand-slate font-semibold text-[14px] rounded-btn transition-colors cursor-pointer"
                                >
                                    Chỉnh sửa hồ sơ
                                </button>
                            </div>
                        </div>
                    )
                ) : (
                    <>
                        {/* Global Success Notification banner if any */}
                        {successMessage && mode === "login" && (
                            <div
                                role="status"
                                className="w-full max-w-md mb-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] rounded-card flex items-center justify-between shadow-sm animate-fadeIn"
                            >
                                <span>{successMessage}</span>
                                <button
                                    type="button"
                                    onClick={() => setSuccessMessage(null)}
                                    className="text-emerald-600 hover:text-emerald-900 font-bold ml-2 text-sm cursor-pointer"
                                >
                                    ×
                                </button>
                            </div>
                        )}

                        {mode === "login" ? (
                            <LoginForm
                                onSubmit={({ email, password, remember }) =>
                                    login({ email, password }, remember)
                                }
                                onGoogleLogin={loginWithGoogle}
                                isLoading={isLoginLoading}
                                isGoogleLoading={isGoogleLoading}
                                serverError={loginError || googleError}
                                onForgotPassword={() => handleSwitchMode("forgot-password")}
                                onSwitchToRegister={() => handleSwitchMode("register")}
                            />
                        ) : mode === "register" ? (
                            <RegisterForm
                                onSubmit={register}
                                onGoogleRegister={loginWithGoogle}
                                isLoading={isRegisterLoading}
                                isGoogleLoading={isGoogleLoading}
                                serverError={registerError || googleError}
                                onSwitchToLogin={() => handleSwitchMode("login")}
                            />
                        ) : (
                            <ForgotPasswordForm
                                onBackToLogin={() => handleSwitchMode("login")}
                                onSuccess={(msg) => {
                                    setSuccessMessage(msg);
                                    setMode("login");
                                }}
                            />
                        )}
                    </>
                )}

                {/* OTP Verification Modal */}
                {pendingOtpEmail && (
                    <OtpVerificationModal
                        email={pendingOtpEmail}
                        onSuccess={(response) => {
                            setPendingOtpEmail(null);
                            setCurrentUser(response.user);
                            setIsProfileSetup(true);
                            setSuccessMessage(null);
                        }}
                        onCancel={() => setPendingOtpEmail(null)}
                    />
                )}
            </main>
        </div>
    );
}
