import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { Header } from "./components/layout/Header";
import {
    LoginForm,
    RegisterForm,
    OtpVerificationModal,
    ForgotPasswordForm,
    useRegister,
    useLogin,
    useGoogleAuth,
    authApi,
    type PendingRegistration,
} from "./features/auth";
import { getSafeAvatarUrl } from "./constants/avatars";
import { ADMIN_PATH, ROOT_PATH, isKnownPath, normalizePath } from "./constants/routes";
import { NotFoundModal } from "./components/ui/NotFoundModal";
import { PageLoadingSpinner } from "./components/ui/PageLoadingSpinner";
import { SESSION_EXPIRED_MESSAGE, SESSION_EXPIRED_NOTICE_DISMISS_MS } from "./constants/notice";
import { useAutoDismissNotice } from "./hooks/useAutoDismissNotice";
import { AUTH_EXPIRED_EVENT } from "./lib/apiClient";
import { isTransientRequestError } from "./lib/httpErrors";
import { ROOM_RESTORE_RETRY_BASE_MS, ROOM_RESTORE_RETRY_MAX_MS } from "./features/rooms/constants/restore";
import {
    profileApi,
    ProfileDropdownModal,
    ProfileSettingsModal,
} from "./features/profile";
import { RoomListPage, WaitingRoomPage, roomApi, RoomExitConfirmModal } from "./features/rooms";
import {
    OrderStatusButton,
    OrderStatusModal,
    UpgradeProModal,
    paymentApi,
    type UserOrdersResponse,
} from "./features/subscription";
import { AppSidebar, type MainNavTab } from "./components/layout/AppSidebar";
import type { RoomDetail } from "./features/rooms";
import type { User } from "./types/user";
import type { UserQuotasResponse } from "./features/profile/types";

import {
    Crown,
    Settings,
} from "lucide-react";

const BattlePage = lazy(() => import("./features/battles").then((m) => ({ default: m.BattlePage })));
const BattleHistoryPage = lazy(() => import("./features/battles").then((m) => ({ default: m.BattleHistoryPage })));
const AdminDashboardPage = lazy(() => import("./features/admin").then((m) => ({ default: m.AdminDashboardPage })));
const LearnWritingPage = lazy(() => import("./features/learn-writing").then((m) => ({ default: m.LearnWritingPage })));
const MockWritingPage = lazy(() => import("./features/mock-writing").then((m) => ({ default: m.MockWritingPage })));

const getStoredUser = (): User | null => {
    try {
        const storedUser = localStorage.getItem("user") || sessionStorage.getItem("user");
        const token = sessionStorage.getItem("access_token") || localStorage.getItem("access_token");
        if (storedUser && token) {
            return JSON.parse(storedUser);
        }
    } catch {
        localStorage.removeItem("user");
        sessionStorage.removeItem("user");
    }
    return null;
};

/**
 * Determine whether the current URL is an unknown route for a logged-in user.
 * Resets the URL to ROOT_PATH when the route is unknown and no user is stored.
 *
 * @returns True when the 404 modal must be shown.
 */
const resolveIsNotFound = (): boolean => {
    if (isKnownPath(window.location.pathname)) return false;
    if (!getStoredUser()) {
        window.history.replaceState({}, "", ROOT_PATH);
        return false;
    }
    return true;
};

export default function App() {
    const [mode, setMode] = useState<"login" | "register" | "forgot-password">("login");
    const [pendingRegistration, setPendingRegistration] = useState<PendingRegistration | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [sessionExpiredMessage, setSessionExpiredMessage] = useAutoDismissNotice(SESSION_EXPIRED_NOTICE_DISMISS_MS);
    const [currentUser, setCurrentUser] = useState<User | null>(() => getStoredUser());

    // Main Navigation & Sidebar State
    const [mainNavTab, setMainNavTab] = useState<MainNavTab>("battle");
    const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);

    // Active Room State
    const [currentRoom, setCurrentRoom] = useState<RoomDetail | null>(null);

    // Admin Portal View State (URL /admin or toggle)
    const [isAdminView, setIsAdminView] = useState<boolean>(() => {
        return typeof window !== "undefined" && normalizePath(window.location.pathname) === ADMIN_PATH;
    });

    // Unknown route state (404 modal)
    const [isNotFound, setIsNotFound] = useState<boolean>(resolveIsNotFound);

    useEffect(() => {
        const handlePopState = () => {
            setIsAdminView(normalizePath(window.location.pathname) === ADMIN_PATH);
            setIsNotFound(resolveIsNotFound());
        };
        window.addEventListener("popstate", handlePopState);
        return () => window.removeEventListener("popstate", handlePopState);
    }, []);

    // Guard: leave the admin view during render when the logged-in user is not an admin
    if (isAdminView && currentUser && currentUser.role !== "admin") {
        setIsAdminView(false);
    }

    // Guard: replace the /admin URL with the root path while the admin view is closed
    useEffect(() => {
        if (!isAdminView && normalizePath(window.location.pathname) === ADMIN_PATH) {
            window.history.pushState({}, "", ROOT_PATH);
        }
    }, [isAdminView]);

    const handleNavigateToAdmin = () => {
        setIsAdminView(true);
        window.history.pushState({}, "", ADMIN_PATH);
    };

    const handleBackFromAdmin = () => {
        setIsAdminView(false);
        setMainNavTab("battle");
        window.history.pushState({}, "", ROOT_PATH);
    };

    // Restore active room from session storage on mount or login, retrying transient errors with backoff
    const currentUserId = currentUser?.id ?? null;
    const hasCurrentRoom = currentRoom !== null;
    useEffect(() => {
        const savedRoomCode = sessionStorage.getItem("active_room_code");
        if (!savedRoomCode || !currentUserId || hasCurrentRoom) return;
        let isCancelled = false;
        let retryTimer: number | undefined;
        const restoreRoom = (attempt: number) => {
            roomApi
                .getRoomDetail(savedRoomCode)
                .then((res) => {
                    if (isCancelled) return;
                    if (["waiting", "in_progress", "evaluating", "pending_evaluation", "finished"].includes(res.status)) {
                        setCurrentRoom(res);
                    } else {
                        sessionStorage.removeItem("active_room_code");
                    }
                })
                .catch((err) => {
                    if (isCancelled) return;
                    if (!isTransientRequestError(err)) {
                        sessionStorage.removeItem("active_room_code");
                        return;
                    }
                    retryTimer = window.setTimeout(
                        () => restoreRoom(attempt + 1),
                        Math.min(ROOM_RESTORE_RETRY_MAX_MS, ROOM_RESTORE_RETRY_BASE_MS * 2 ** attempt)
                    );
                });
        };
        restoreRoom(0);
        return () => {
            isCancelled = true;
            window.clearTimeout(retryTimer);
        };
    }, [currentUserId, hasCurrentRoom]);

    const handleQuotasChanged = () => {
        profileApi
            .getQuotas()
            .then(setQuotas)
            .catch((err) => console.error("Failed to refresh daily quotas:", err));
    };

    const handleEnterRoom = (room: RoomDetail) => {
        sessionStorage.setItem("active_room_code", room.room_code);
        setCurrentRoom(room);
    };

    const handleLeaveRoom = () => {
        sessionStorage.removeItem("active_room_code");
        setCurrentRoom(null);
        setMainNavTab("battle");
        profileApi.getQuotas().then(setQuotas).catch(() => {});
    };

    // Exit room confirmation modal states
    const [isExitConfirmModalOpen, setIsExitConfirmModalOpen] = useState(false);
    const [isExitConfirmLoading, setIsExitConfirmLoading] = useState(false);

    // Central Home navigation handler (Logo & Avatar click)
    const handleNavigateHome = () => {
        setIsProfileDropdownOpen(false);

        // 1. If currently in Admin view -> return to room list
        if (isAdminView) {
            setIsAdminView(false);
            setMainNavTab("battle");
            return;
        }

        // 2. If currently in an active room
        if (currentRoom) {
            // If in waiting room, or actively in battle / evaluating -> prompt confirmation modal
            if (["waiting", "in_progress", "evaluating"].includes(currentRoom.status)) {
                setIsExitConfirmModalOpen(true);
                return;
            }

            // If match is finished or pending evaluation -> return directly
            if (["finished", "pending_evaluation"].includes(currentRoom.status)) {
                handleLeaveRoom();
                return;
            }
        }

        // 3. If currently viewing another tab like history -> switch to room list (battle)
        if (mainNavTab !== "battle") {
            setMainNavTab("battle");
            window.scrollTo({ top: 0, behavior: "smooth" });
            return;
        }

        // 4. Already on RoomListPage -> smooth scroll to top
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    // User confirms leaving room from confirmation modal
    const handleConfirmExit = async () => {
        if (!currentRoom) {
            setIsExitConfirmModalOpen(false);
            return;
        }

        setIsExitConfirmLoading(true);
        try {
            await roomApi.leaveRoom(currentRoom.room_code);
            handleLeaveRoom();
        } catch {
            handleLeaveRoom();
        } finally {
            setIsExitConfirmLoading(false);
            setIsExitConfirmModalOpen(false);
        }
    };

    // Profile & Subscription modals
    const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
    const [isProfileSettingsOpen, setIsProfileSettingsOpen] = useState(false);
    const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
    const openHoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const closeHoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Mandatory profile completion check (display_name, gender, birth_date)
    const isProfileIncomplete = Boolean(
        currentUser && (!currentUser.gender || !currentUser.birth_date || !currentUser.display_name?.trim())
    );

    // Open profile settings during render while the profile is incomplete
    if (isProfileIncomplete && !isProfileSettingsOpen) {
        setIsProfileSettingsOpen(true);
    }

    const handleMouseEnterProfile = () => {
        // Clear pending close timer
        if (closeHoverTimeoutRef.current) {
            clearTimeout(closeHoverTimeoutRef.current);
            closeHoverTimeoutRef.current = null;
        }
        // Wait 0.5s before showing to prevent accidental triggers when cursor just moves across
        if (!isProfileDropdownOpen && !openHoverTimeoutRef.current) {
            openHoverTimeoutRef.current = setTimeout(() => {
                setIsProfileDropdownOpen(true);
                openHoverTimeoutRef.current = null;
            }, 500);
        }
    };

    const handleMouseLeaveProfile = () => {
        // Cancel pending open if user leaves before 1s
        if (openHoverTimeoutRef.current) {
            clearTimeout(openHoverTimeoutRef.current);
            openHoverTimeoutRef.current = null;
        }
        // Smoothly close after 300ms
        closeHoverTimeoutRef.current = setTimeout(() => {
            setIsProfileDropdownOpen(false);
            closeHoverTimeoutRef.current = null;
        }, 300);
    };

    const handleClickProfile = () => {
        // Immediate toggle on click without waiting 1s
        if (openHoverTimeoutRef.current) {
            clearTimeout(openHoverTimeoutRef.current);
            openHoverTimeoutRef.current = null;
        }
        setIsProfileDropdownOpen((prev) => !prev);
    };

    useEffect(() => {
        return () => {
            if (openHoverTimeoutRef.current) clearTimeout(openHoverTimeoutRef.current);
            if (closeHoverTimeoutRef.current) clearTimeout(closeHoverTimeoutRef.current);
        };
    }, []);

    // Quotas and Membership
    const [quotas, setQuotas] = useState<UserQuotasResponse | null>(null);

    // Payment orders waiting for approval or rejected
    const [myOrders, setMyOrders] = useState<UserOrdersResponse | null>(null);
    const [isOrderStatusModalOpen, setIsOrderStatusModalOpen] = useState(false);
    const myOrdersRef = useRef<UserOrdersResponse | null>(null);

    const refreshCurrentUser = useCallback(() => {
        profileApi
            .getMe()
            .then((freshUser) => {
                setCurrentUser(freshUser);
                if (localStorage.getItem("user"))
                    localStorage.setItem("user", JSON.stringify(freshUser));
                else if (sessionStorage.getItem("user"))
                    sessionStorage.setItem("user", JSON.stringify(freshUser));
            })
            .catch(() => { });
    }, []);

    const loadMyOrders = useCallback(() => {
        paymentApi
            .getMyOrders()
            .then((next) => {
                if (myOrdersRef.current?.pending && !next.pending) {
                    refreshCurrentUser();
                }
                myOrdersRef.current = next;
                setMyOrders(next);
            })
            .catch((err) => console.error("Failed to load payment orders:", err));
    }, [refreshCurrentUser]);

    // Refresh user profile in background if token exists
    useEffect(() => {
        const token = sessionStorage.getItem("access_token") || localStorage.getItem("access_token");
        if (token) {
            refreshCurrentUser();
        }
    }, [refreshCurrentUser]);

    // Load payment orders of Free users on login and whenever the window regains focus
    const orderTrackingUserId = currentUser && !currentUser.is_pro ? currentUser.id : null;
    useEffect(() => {
        if (!orderTrackingUserId) return;
        loadMyOrders();
        window.addEventListener("focus", loadMyOrders);
        return () => window.removeEventListener("focus", loadMyOrders);
    }, [orderTrackingUserId, loadMyOrders]);

    const pendingOrder = currentUser && !currentUser.is_pro ? myOrders?.pending ?? null : null;

    // Load daily quotas when the logged-in user or their tier changes
    const currentUserTier = currentUser?.tier ?? null;
    useEffect(() => {
        if (!currentUserId) return;
        profileApi.getQuotas().then(setQuotas).catch(() => { });
    }, [currentUserId, currentUserTier]);

    // Registration hook
    const {
        register,
        isLoading: isRegisterLoading,
        error: registerError,
        clearError: clearRegisterError,
    } = useRegister({
        onSuccess: (_response, registration) => {
            setPendingRegistration(registration);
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
            setSessionExpiredMessage(null);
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
            setSessionExpiredMessage(null);
        },
    });

    const handleSwitchMode = (nextMode: "login" | "register" | "forgot-password") => {
        clearRegisterError();
        clearLoginError();
        clearGoogleError();
        setSuccessMessage(null);
        setSessionExpiredMessage(null);
        setMode(nextMode);
    };

    // Clear stored auth data and reset session-bound UI state to the login screen
    const resetSession = useCallback(() => {
        localStorage.removeItem("access_token");
        localStorage.removeItem("user");
        sessionStorage.clear();
        setCurrentUser(null);
        setCurrentRoom(null);
        setIsProfileDropdownOpen(false);
        setIsProfileSettingsOpen(false);
        setQuotas(null);
        setMode("login");
    }, []);

    const handleLogout = async () => {
        try {
            await authApi.logout();
        } catch {
            // ignore network logout errors
        } finally {
            resetSession();
        }
    };

    // Reset the session and show the expiry notice when the API client reports an expired session while logged in
    useEffect(() => {
        if (!currentUser) {
            return;
        }
        const handleAuthExpired = () => {
            resetSession();
            setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE);
        };
        window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
        return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    }, [currentUser, resetSession, setSessionExpiredMessage]);

    // Upgrade to Pro (VietQR subscription modal)
    const handleUpgradePro = () => {
        setIsProfileDropdownOpen(false);
        setIsUpgradeModalOpen(true);
    };

    const handleNotFoundGoHome = () => {
        window.history.pushState({}, "", ROOT_PATH);
        setIsNotFound(false);
        setIsAdminView(false);
        setMainNavTab("battle");
    };

    if (currentUser && isNotFound) {
        return <NotFoundModal onGoHome={handleNotFoundGoHome} />;
    }

    if (currentUser && isAdminView && currentUser.role === "admin") {
        return (
            <Suspense fallback={<PageLoadingSpinner isFullScreen />}>
                <AdminDashboardPage
                    currentUser={currentUser}
                    onBackToApp={handleBackFromAdmin}
                />
            </Suspense>
        );
    }

    return (
        <div className="min-h-screen bg-brand-canvas flex flex-col">
            <Header
                onLogoClick={handleNavigateHome}
                rightAction={
                    currentUser ? (
                        <div className="flex items-center gap-2">
                            {pendingOrder && (
                                <OrderStatusButton
                                    order={pendingOrder}
                                    onOpenDetails={() => setIsOrderStatusModalOpen(true)}
                                />
                            )}
                            {!currentUser.is_pro && !pendingOrder && (
                                <button
                                    type="button"
                                    onClick={() => setIsUpgradeModalOpen(true)}
                                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-950 bg-linear-to-r from-amber-400 via-amber-300 to-yellow-400 hover:from-amber-500 hover:to-yellow-500 rounded-xl shadow-xs hover:shadow-sm transition-all cursor-pointer border border-amber-300/80 mr-1"
                                >
                                    <Crown className="w-3.5 h-3.5 fill-amber-950" />
                                    <span>Nâng cấp PRO</span>
                                </button>
                            )}

                            <div
                                className="relative flex items-center"
                                onMouseEnter={handleMouseEnterProfile}
                                onMouseLeave={handleMouseLeaveProfile}
                            >
                                {/* Unified Profile block: Click navigates to Room List (with confirm modal if in progress) */}
                                <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={handleNavigateHome}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            handleNavigateHome();
                                        }
                                    }}
                                    title="Về danh sách phòng thi"
                                    className="flex items-center gap-2 py-1 px-1.5 rounded-xl hover:bg-gray-100/80 transition-colors cursor-pointer text-left group select-none"
                                >
                                    <div className="w-9 h-9 rounded-full bg-blue-50 text-white font-bold text-[13px] flex items-center justify-center shadow-xs overflow-hidden border border-gray-100 group-hover:ring-2 group-hover:ring-brand-blue/30 transition-all">
                                        <img
                                            src={getSafeAvatarUrl(currentUser.avatar_url, currentUser.id)}
                                            alt={currentUser.display_name || "Avatar"}
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                            referrerPolicy="no-referrer"
                                        />
                                    </div>
                                    <div className="hidden sm:block">
                                        <div className="text-[13px] font-semibold text-brand-slate leading-tight group-hover:text-brand-blue transition-colors">
                                            {currentUser.display_name}
                                        </div>
                                        <div className="mt-0.5">
                                            {currentUser.is_pro ? (
                                                <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-linear-to-r from-amber-500 via-amber-400 to-yellow-500 text-white shadow-xs tracking-wider inline-flex items-center gap-0.5 border border-amber-300/80">
                                                    <Crown className="w-2.5 h-2.5 fill-current" />
                                                    PRO
                                                </span>
                                            ) : (
                                                <span className="px-1.5 py-0.2 text-[9px] font-semibold uppercase rounded bg-gray-100 text-gray-500 border border-gray-200 tracking-wider inline-block">
                                                    FREE
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Settings Cog Icon: rotates on group-hover, click opens profile dropdown */}
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleClickProfile();
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleClickProfile();
                                            }
                                        }}
                                        title="Mở menu hồ sơ & cài đặt"
                                        className="p-1 rounded-md text-brand-muted group-hover:text-brand-blue hidden sm:block ml-0.5 transition-colors cursor-pointer hover:bg-gray-200/60"
                                    >
                                        <Settings className="w-4 h-4 transition-transform duration-500 ease-in-out group-hover:rotate-180 hover:rotate-360" />
                                    </div>
                                </div>

                                {/* Profile Dropdown Popover on hover */}
                                <ProfileDropdownModal
                                    isOpen={isProfileDropdownOpen}
                                    onClose={() => setIsProfileDropdownOpen(false)}
                                    user={currentUser}
                                    quotas={quotas}
                                    onOpenSettings={() => {
                                        setIsProfileDropdownOpen(false);
                                        setIsProfileSettingsOpen(true);
                                    }}
                                    onUpgradePro={handleUpgradePro}
                                    pendingOrder={pendingOrder}
                                    onViewOrderStatus={() => {
                                        setIsProfileDropdownOpen(false);
                                        setIsOrderStatusModalOpen(true);
                                    }}
                                    onLogout={handleLogout}
                                    onOpenAdmin={handleNavigateToAdmin}
                                />
                            </div>
                        </div>
                    ) : null
                }
            />

            {currentUser ? (
                currentRoom ? (
                    ["in_progress", "evaluating", "pending_evaluation", "finished"].includes(currentRoom.status) ? (
                        <Suspense fallback={<PageLoadingSpinner />}>
                            <BattlePage
                                room={currentRoom}
                                currentUser={currentUser}
                                onLeaveBattle={handleLeaveRoom}
                            />
                        </Suspense>
                    ) : (
                        <WaitingRoomPage
                            room={currentRoom}
                            currentUser={currentUser}
                            onLeaveRoom={handleLeaveRoom}
                            onStartBattle={(startedRoom) => {
                                setCurrentRoom(startedRoom);
                                profileApi.getQuotas().then(setQuotas).catch(() => {});
                            }}
                        />
                    )
                ) : (
                    <div className="w-full flex-1 flex bg-brand-canvas animate-fadeIn min-w-0 relative">
                        <AppSidebar
                            activeTab={mainNavTab}
                            onSelectTab={setMainNavTab}
                            isOpen={isSidebarOpen}
                            onClose={() => setIsSidebarOpen(false)}
                            onOpen={() => setIsSidebarOpen(true)}
                        />
                        <Suspense fallback={<PageLoadingSpinner />}>
                            {mainNavTab === "battle" ? (
                                <RoomListPage
                                    currentUser={currentUser}
                                    onEnterRoom={handleEnterRoom}
                                    onUpgradePro={() => setIsUpgradeModalOpen(true)}
                                    onQuotasChanged={handleQuotasChanged}
                                    isSidebarOpen={isSidebarOpen}
                                />
                            ) : mainNavTab === "history" ? (
                                <BattleHistoryPage
                                    currentUser={currentUser}
                                    isSidebarOpen={isSidebarOpen}
                                    onBackToBattle={() => setMainNavTab("battle")}
                                />
                            ) : mainNavTab === "learn-writing" ? (
                                <LearnWritingPage
                                    currentUser={currentUser}
                                    onUpgradePro={() => setIsUpgradeModalOpen(true)}
                                    onQuotasChanged={handleQuotasChanged}
                                />
                            ) : mainNavTab === "mock-writing" ? (
                                <MockWritingPage
                                    currentUser={currentUser}
                                    quotas={quotas}
                                    onUpgradePro={() => setIsUpgradeModalOpen(true)}
                                    onQuotasChanged={handleQuotasChanged}
                                />
                            ) : null}
                        </Suspense>
                    </div>
                )
            ) : (
                <main className="flex-1 flex flex-col items-center justify-center p-4">
                    {/* Session expiry warning banner */}
                        {sessionExpiredMessage && mode === "login" && (
                            <div
                                role="alert"
                                className="w-full max-w-md mb-4 p-3.5 bg-amber-50 border border-amber-200 text-amber-800 text-[13px] rounded-card flex items-center justify-between shadow-sm animate-fadeIn"
                            >
                                <span>{sessionExpiredMessage}</span>
                                <button
                                    type="button"
                                    onClick={() => setSessionExpiredMessage(null)}
                                    className="text-amber-600 hover:text-amber-900 font-bold ml-2 text-sm cursor-pointer"
                                >
                                    ×
                                </button>
                            </div>
                        )}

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
                    </main>
                )}

                {/* OTP Verification Modal */}
                {pendingRegistration && (
                    <OtpVerificationModal
                        email={pendingRegistration.email}
                        password={pendingRegistration.password}
                        onSuccess={(response) => {
                            setPendingRegistration(null);
                            setCurrentUser(response.user);
                            setIsProfileSettingsOpen(true);
                            setSuccessMessage(null);
                        }}
                        onCancel={() => setPendingRegistration(null)}
                    />
                )}

                {/* Profile Settings Modal */}
                {currentUser && (
                    <ProfileSettingsModal
                        isOpen={isProfileSettingsOpen || isProfileIncomplete}
                        onClose={() => {
                            if (!isProfileIncomplete) {
                                setIsProfileSettingsOpen(false);
                            }
                        }}
                        user={currentUser}
                        isMandatory={isProfileIncomplete}
                        onUpdateComplete={(updated) => {
                            setCurrentUser(updated);
                            setIsProfileSettingsOpen(false);
                        }}
                    />
                )}

                {/* Subscription Upgrade VietQR Modal */}
                {currentUser && (
                    <UpgradeProModal
                        isOpen={isUpgradeModalOpen}
                        onClose={() => setIsUpgradeModalOpen(false)}
                        currentUser={currentUser}
                        onUpgradeSuccess={(updatedUser) => {
                            if (updatedUser) {
                                setCurrentUser(updatedUser);
                            } else {
                                profileApi.getMe().then(setCurrentUser).catch(() => {});
                                profileApi.getQuotas().then(setQuotas).catch(() => {});
                            }
                        }}
                        rejectedOrder={myOrders?.rejected ?? null}
                        onOrdersChanged={loadMyOrders}
                    />
                )}

                {/* Pending Payment Order Status Modal */}
                {isOrderStatusModalOpen && pendingOrder && (
                    <OrderStatusModal order={pendingOrder} onClose={() => setIsOrderStatusModalOpen(false)} />
                )}

                {/* Room Exit Confirmation Modal (When navigating home from active room) */}
                {currentRoom && (
                    <RoomExitConfirmModal
                        isOpen={isExitConfirmModalOpen}
                        onClose={() => setIsExitConfirmModalOpen(false)}
                        onConfirm={handleConfirmExit}
                        isLoading={isExitConfirmLoading}
                        roomStatus={currentRoom.status}
                        isHost={currentRoom.host_id === currentUser?.id}
                    />
                )}
            </div>
        );
    }
