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
import { profileApi } from "./features/profile";
import type { User, UserQuotasResponse } from "./features/auth/types";
import { getErrorMessage } from "./lib/apiClient";
import {
    LogOut,
    Trophy,
    Swords,
    Sparkles,
    Settings,
    Crown,
    Shield,
    Zap,
    AlertCircle,
    CheckCircle2,
    Lock,
} from "lucide-react";

export default function App() {
    const [mode, setMode] = useState<"login" | "register" | "forgot-password">("register");
    const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [isProfileSetup, setIsProfileSetup] = useState(false);

    // Quota and Demo states
    const [quotas, setQuotas] = useState<UserQuotasResponse | null>(null);
    const [testFeedback, setTestFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
    const [isTestingAction, setIsTestingAction] = useState(false);
    const [isUpgrading, setIsUpgrading] = useState(false);

    // Load initial user session from storage and fetch fresh profile from /profile/me
    useEffect(() => {
        const storedUser = localStorage.getItem("user") || sessionStorage.getItem("user");
        const token = localStorage.getItem("access_token");
        if (storedUser && token) {
            try {
                const parsed = JSON.parse(storedUser);
                setCurrentUser(parsed);
                // Fetch fresh profile from /profile/me
                profileApi.getMe().then((freshUser) => {
                    setCurrentUser(freshUser);
                    if (localStorage.getItem("user")) localStorage.setItem("user", JSON.stringify(freshUser));
                    else if (sessionStorage.getItem("user")) sessionStorage.setItem("user", JSON.stringify(freshUser));
                }).catch(() => { });
            } catch {
                localStorage.removeItem("user");
            }
        }
    }, []);

    // Load daily quotas when user changes
    useEffect(() => {
        if (currentUser) {
            profileApi.getQuotas().then(setQuotas).catch(() => { });
        } else {
            setQuotas(null);
            setTestFeedback(null);
        }
    }, [currentUser?.id, currentUser?.tier]);

    // Registration hook
    const {
        register,
        isLoading: isRegisterLoading,
        error: registerError,
        clearError: clearRegisterError,
    } = useRegister({
        onSuccess: (_response, email) => {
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
            setQuotas(null);
            setTestFeedback(null);
            setMode("login");
        }
    };

    // Demo: Play Match (5 games/day limit for Free, Unlimited for Pro)
    const handlePlayDemoMatch = async () => {
        setIsTestingAction(true);
        setTestFeedback(null);
        try {
            const res = await profileApi.demoPlayMatch();
            setTestFeedback({ type: "success", message: res.message });
            const q = await profileApi.getQuotas();
            setQuotas(q);
        } catch (err) {
            setTestFeedback({ type: "error", message: getErrorMessage(err) });
            profileApi.getQuotas().then(setQuotas).catch(() => { });
        } finally {
            setIsTestingAction(false);
        }
    };

    // Demo: Access VIP Room (Exclusive to Pro)
    const handleAccessVipRoom = async () => {
        setIsTestingAction(true);
        setTestFeedback(null);
        try {
            const res = await profileApi.demoVipFeature();
            setTestFeedback({ type: "success", message: res.message });
        } catch (err) {
            setTestFeedback({ type: "error", message: getErrorMessage(err) });
        } finally {
            setIsTestingAction(false);
        }
    };

    // Demo: Upgrade to Pro
    const handleUpgradePro = async () => {
        setIsUpgrading(true);
        setTestFeedback(null);
        try {
            const updated = await profileApi.upgradePro(30);
            setCurrentUser(updated);
            if (localStorage.getItem("user")) localStorage.setItem("user", JSON.stringify(updated));
            if (sessionStorage.getItem("user")) sessionStorage.setItem("user", JSON.stringify(updated));
            setTestFeedback({
                type: "success",
                message: "Nâng cấp tài khoản PRO thành công (thời hạn 30 ngày)! Giới hạn lượt ngày đã được gỡ bỏ và phòng VIP đã sẵn sàng.",
            });
            const q = await profileApi.getQuotas();
            setQuotas(q);
        } catch (err) {
            setTestFeedback({ type: "error", message: getErrorMessage(err) });
        } finally {
            setIsUpgrading(false);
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
                                    <div className="text-[13px] font-semibold text-brand-slate leading-tight group-hover:text-brand-blue transition-colors flex items-center gap-1.5">
                                        <span>
                                            {currentUser.display_name || currentUser.username || currentUser.email.split("@")[0]}
                                        </span>
                                        {currentUser.is_pro ? (
                                            <span className="px-1.5 py-0.5 text-[9px] font-black uppercase rounded bg-linear-to-r from-amber-500 to-yellow-500 text-white shadow-xs tracking-wider flex items-center gap-0.5">
                                                <Crown className="w-2.5 h-2.5 fill-current" />
                                                PRO
                                            </span>
                                        ) : (
                                            <span className="px-1.5 py-0.5 text-[9px] font-semibold uppercase rounded bg-gray-100 text-gray-500 border border-gray-200">
                                                FREE
                                            </span>
                                        )}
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
                        <div className="w-full max-w-2xl bg-white border border-brand-border rounded-card p-6 sm:p-8 shadow-sm text-center animate-fadeIn">
                            {/* Avatar & Welcome */}
                            <div className="relative w-16 h-16 mx-auto mb-3">
                                <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-xs border-2 border-white ring-2 ring-brand-blue/20 flex items-center justify-center bg-blue-50 text-brand-blue">
                                    {currentUser.avatar_url ? (
                                        <img
                                            src={currentUser.avatar_url}
                                            alt="Avatar"
                                            className="w-full h-full object-cover"
                                            referrerPolicy="no-referrer"
                                        />
                                    ) : (
                                        <Swords className="w-8 h-8" />
                                    )}
                                </div>
                                {currentUser.is_pro && (
                                    <div
                                        title="Thành viên PRO"
                                        className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-linear-to-r from-amber-400 to-amber-500 text-white flex items-center justify-center shadow-xs border border-white"
                                    >
                                        <Crown className="w-3.5 h-3.5 fill-current" />
                                    </div>
                                )}
                            </div>

                            <h1 className="text-[24px] font-extrabold text-brand-slate mb-1">
                                Xin chào, {currentUser.display_name || currentUser.username || "Chiến binh"}!
                            </h1>
                            <p className="text-[13px] text-brand-muted mb-6">
                                Hệ thống đã kết nối cơ chế phân quyền Cấp bậc (Tier) và Giới hạn lượt sử dụng theo ngày (Daily Quota).
                            </p>

                            {/* Status Cards */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                                <div className="p-4 rounded-xl border border-blue-100 bg-blue-50/50 text-left">
                                    <div className="flex items-center gap-2 text-brand-blue font-bold text-[13px] mb-1">
                                        <Trophy className="w-4 h-4" />
                                        <span>Hạng Rank</span>
                                    </div>
                                    <div className="text-[20px] font-black text-brand-slate">Tân binh</div>
                                    <div className="text-[12px] text-brand-muted">0 Điểm ELO</div>
                                </div>

                                <div
                                    className={`p-4 rounded-xl text-left border transition-all ${currentUser.is_pro
                                        ? "border-amber-200 bg-linear-to-br from-amber-50/70 to-yellow-50/50"
                                        : "border-gray-200 bg-gray-50/60"
                                        }`}
                                >
                                    <div className="flex items-center justify-between mb-1">
                                        <div
                                            className={`flex items-center gap-1.5 font-bold text-[13px] ${currentUser.is_pro ? "text-amber-700" : "text-brand-slate"
                                                }`}
                                        >
                                            {currentUser.is_pro ? <Crown className="w-4 h-4 text-amber-500 fill-current" /> : <Shield className="w-4 h-4 text-gray-500" />}
                                            <span>Gói Hội Viên</span>
                                        </div>
                                        <span
                                            className={`px-2 py-0.5 text-[10px] font-black uppercase rounded ${currentUser.is_pro
                                                ? "bg-amber-500 text-white"
                                                : "bg-gray-200 text-gray-700"
                                                }`}
                                        >
                                            {currentUser.tier.toUpperCase()}
                                        </span>
                                    </div>
                                    <div className="text-[18px] font-black text-brand-slate">
                                        {currentUser.is_pro ? "Không Giới Hạn" : "Giới Hạn Theo Ngày"}
                                    </div>
                                    <div className="text-[11px] text-brand-muted">
                                        {currentUser.is_pro ? "Mở khóa toàn bộ phòng VIP & AI" : "Tối đa 5 trận đấu/ngày"}
                                    </div>
                                </div>
                            </div>

                            {/* Daily Quotas Box */}
                            {quotas && quotas.quotas.length > 0 && (
                                <div className="mb-6 p-4 rounded-xl border border-brand-border bg-gray-50/50 text-left">
                                    <div className="flex items-center justify-between mb-3">
                                        <div className="text-[13px] font-bold text-brand-slate flex items-center gap-1.5">
                                            <Zap className="w-4 h-4 text-brand-blue" />
                                            <span>Hạn mức sử dụng hôm nay (Daily Quotas)</span>
                                        </div>
                                        <span className="text-[11px] text-brand-muted">Reset lúc 00:00 (UTC+7)</span>
                                    </div>

                                    <div className="space-y-2.5">
                                        {quotas.quotas.map((q) => (
                                            <div
                                                key={q.feature}
                                                className="bg-white p-2.5 rounded-lg border border-gray-100 flex items-center justify-between text-[13px]"
                                            >
                                                <div>
                                                    <span className="font-semibold text-brand-slate">{q.name}</span>
                                                    {q.is_unlimited ? (
                                                        <span className="ml-2 px-1.5 py-0.2 text-[10px] bg-amber-100 text-amber-800 font-bold rounded">
                                                            Vô hạn
                                                        </span>
                                                    ) : (
                                                        <span className="ml-2 text-[11px] text-brand-muted">
                                                            (Tối đa {q.limit} lượt/ngày)
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="font-mono font-bold text-brand-slate">
                                                    {q.is_unlimited ? (
                                                        <span className="text-emerald-600">∞</span>
                                                    ) : (
                                                        <span
                                                            className={
                                                                q.remaining === 0
                                                                    ? "text-red-500 font-black"
                                                                    : "text-brand-blue font-bold"
                                                            }
                                                        >
                                                            {q.used} / {q.limit} lượt
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Feedback Banner from Test Actions */}
                            {testFeedback && (
                                <div
                                    role="alert"
                                    className={`mb-6 p-3.5 rounded-xl border text-[13px] flex items-start gap-2.5 text-left animate-fadeIn ${testFeedback.type === "success"
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                        : "bg-red-50 border-red-200 text-red-700"
                                        }`}
                                >
                                    {testFeedback.type === "success" ? (
                                        <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5 text-emerald-600" />
                                    ) : (
                                        <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5 text-red-500" />
                                    )}
                                    <div className="flex-1 leading-relaxed">{testFeedback.message}</div>
                                    <button
                                        type="button"
                                        onClick={() => setTestFeedback(null)}
                                        className="text-gray-400 hover:text-gray-600 font-bold ml-1 text-sm"
                                    >
                                        ×
                                    </button>
                                </div>
                            )}

                            {/* Action Buttons for Demonstration */}
                            <div className="flex flex-col sm:flex-row gap-2.5 mb-3">
                                <button
                                    type="button"
                                    disabled={isTestingAction}
                                    onClick={handlePlayDemoMatch}
                                    className="flex-1 h-11 bg-brand-blue hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold text-[13px] rounded-btn flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                                >
                                    <Swords className="w-4 h-4" />
                                    <span>Đấu thử trận (5 lượt/ngày)</span>
                                </button>

                                <button
                                    type="button"
                                    disabled={isTestingAction}
                                    onClick={handleAccessVipRoom}
                                    className="flex-1 h-11 border border-amber-300 hover:bg-amber-50 text-amber-800 font-semibold text-[13px] rounded-btn flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                >
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>Vào phòng VIP (Chỉ PRO)</span>
                                </button>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2.5">
                                {!currentUser.is_pro ? (
                                    <button
                                        type="button"
                                        disabled={isUpgrading}
                                        onClick={handleUpgradePro}
                                        className="flex-1 h-11 bg-linear-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-white font-bold text-[13px] rounded-btn flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                                    >
                                        <Crown className="w-4 h-4 fill-current" />
                                        <span>{isUpgrading ? "Đang kích hoạt..." : "Nâng cấp lên PRO (Demo 30 ngày)"}</span>
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        disabled={isUpgrading}
                                        onClick={handleUpgradePro}
                                        className="flex-1 h-11 border border-emerald-300 bg-emerald-50/60 hover:bg-emerald-100/60 text-emerald-800 font-bold text-[13px] rounded-btn flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                        <Sparkles className="w-4 h-4 text-emerald-600" />
                                        <span>Gia hạn thêm 30 ngày PRO</span>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setIsProfileSetup(true)}
                                    className="h-11 px-4 border border-brand-border hover:bg-brand-canvas text-brand-slate font-medium text-[13px] rounded-btn transition-colors cursor-pointer"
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
