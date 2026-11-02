import React, { useState, useEffect } from "react";
import {
    X,
    Shield,
    Crown,
    UserCheck,
    UserX,
    Calendar,
    Mail,
    Swords,
    RefreshCw,
    CheckCircle,
    AlertCircle,
    KeyRound,
} from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminUserDetailResponse } from "../types";
import { getSafeAvatarUrl } from "../../../constants/avatars";
import { getErrorMessage } from "../../../lib/apiClient";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../components/ui/Dropdown";

interface AdminUserDetailModalProps {
    userId: string | null;
    currentAdminId: string;
    isOpen: boolean;
    onClose: () => void;
    onUserUpdated: () => void;
}

interface AdminUserDetailDialogProps {
    userId: string;
    currentAdminId: string;
    onClose: () => void;
    onUserUpdated: () => void;
}

const AdminUserDetailDialog: React.FC<AdminUserDetailDialogProps> = ({
    userId,
    currentAdminId,
    onClose,
    onUserUpdated,
}) => {
    const [user, setUser] = useState<AdminUserDetailResponse | null>(null);
    const { confirm } = useConfirmDialog();
    const [isLoading, setIsLoading] = useState(true);
    const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
    const [isUpdatingRole, setIsUpdatingRole] = useState(false);
    const [selectedRole, setSelectedRole] = useState<"user" | "admin">("user");
    const [selectedTier, setSelectedTier] = useState<string>("free");
    const [isUpdatingTier, setIsUpdatingTier] = useState(false);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

    useEffect(() => {
        let isMounted = true;
        adminApi
            .getUserDetail(userId)
            .then((data) => {
                if (isMounted) {
                    setUser(data);
                    setSelectedRole(data.role as "user" | "admin");
                    if (data.tier === "free") {
                        setSelectedTier("free");
                    } else if (!data.tier_expires_at) {
                        setSelectedTier("pro_forever");
                    } else {
                        setSelectedTier("pro_30");
                    }
                }
            })
            .catch((err) => {
                if (isMounted) {
                    setFeedback({
                        type: "error",
                        text: getErrorMessage(err),
                    });
                }
            })
            .finally(() => {
                if (isMounted) setIsLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [userId]);

    const isSelf = user?.id === currentAdminId;

    const handleToggleStatus = async () => {
        if (!user) return;
        const targetStatus = !user.is_active;

        if (!targetStatus) {
            const confirmed = await confirm({
                title: "Vô hiệu hóa tài khoản?",
                message: `Tài khoản "${user.display_name || user.email}" sẽ bị chặn truy cập và không thể thi đấu.`,
                confirmText: "Vô hiệu hóa",
                tone: "danger",
            });
            if (!confirmed) return;
        }

        setIsUpdatingStatus(true);
        setFeedback(null);

        try {
            const res = await adminApi.updateUserStatus(user.id, targetStatus);
            setUser({ ...user, is_active: res.is_active });
            setFeedback({ type: "success", text: res.message });
            onUserUpdated();
        } catch (err: unknown) {
            setFeedback({
                type: "error",
                text: err instanceof Error ? err.message : "Thao tác cập nhật trạng thái thất bại",
            });
        } finally {
            setIsUpdatingStatus(false);
        }
    };

    const handleSaveRole = async () => {
        if (!user || selectedRole === user.role) return;

        setIsUpdatingRole(true);
        setFeedback(null);

        try {
            const res = await adminApi.updateUserRole(user.id, selectedRole);
            setUser({ ...user, role: res.role as "admin" | "user" });
            setFeedback({ type: "success", text: res.message });
            onUserUpdated();
        } catch (err: unknown) {
            setFeedback({
                type: "error",
                text: err instanceof Error ? err.message : "Thao tác cập nhật vai trò thất bại",
            });
        } finally {
            setIsUpdatingRole(false);
        }
    };

    const handleSaveTier = async () => {
        if (!user) return;

        setIsUpdatingTier(true);
        setFeedback(null);

        try {
            let tier: "free" | "pro" = "free";
            let days: number | null = null;
            if (selectedTier === "free") {
                tier = "free";
                days = null;
            } else if (selectedTier === "pro_30") {
                tier = "pro";
                days = 30;
            } else if (selectedTier === "pro_90") {
                tier = "pro";
                days = 90;
            } else if (selectedTier === "pro_365") {
                tier = "pro";
                days = 365;
            } else if (selectedTier === "pro_forever") {
                tier = "pro";
                days = null;
            }

            const res = await adminApi.updateUserTier(user.id, tier, days);
            setUser({
                ...user,
                tier: res.tier as "free" | "pro",
                tier_expires_at: res.tier_expires_at,
                is_pro: res.is_pro,
            });
            setFeedback({ type: "success", text: res.message });
            onUserUpdated();
        } catch (err: unknown) {
            setFeedback({
                type: "error",
                text: err instanceof Error ? err.message : "Thao tác cập nhật gói thành viên thất bại",
            });
        } finally {
            setIsUpdatingTier(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/50 backdrop-blur-2xs transition-opacity"
                onClick={onClose}
            />

            {/* Modal Dialog */}
            <div className="relative bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-2xl overflow-hidden z-10 flex flex-col max-h-[90vh]">
                {/* Modal Header */}
                <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                            <Shield className="w-4 h-4" />
                        </div>
                        <div>
                            <h2 className="text-sm font-bold text-gray-900">Chi tiết Người Dùng</h2>
                            <p className="text-[11px] text-gray-500">Xem và can thiệp quản trị tài khoản</p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Modal Content */}
                <div className="p-6 overflow-y-auto space-y-5">
                    {/* Feedback alert */}
                    {feedback && (
                        <div
                            className={`p-3.5 rounded-xl text-xs flex items-center gap-2.5 border ${feedback.type === "success"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-rose-50 text-rose-800 border-rose-200"
                                }`}
                        >
                            {feedback.type === "success" ? (
                                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                            )}
                            <span className="font-semibold">{feedback.text}</span>
                        </div>
                    )}

                    {isLoading ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-2 text-gray-400">
                            <RefreshCw className="w-5 h-5 animate-spin text-blue-600" />
                            <span className="text-xs">Đang tải thông tin người dùng...</span>
                        </div>
                    ) : user ? (
                        <>
                            {/* Profile Header Card */}
                            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 rounded-full overflow-hidden border border-gray-200 bg-white shrink-0 shadow-2xs">
                                        <img
                                            src={getSafeAvatarUrl(user.avatar_url, user.id)}
                                            alt={user.display_name || "Avatar"}
                                            onError={(e) => {
                                                (e.target as HTMLImageElement).src = getSafeAvatarUrl(null, user.id);
                                            }}
                                            className="w-full h-full object-cover"
                                        />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-base font-bold text-gray-900 leading-tight">
                                                {user.display_name}
                                            </h3>
                                            {user.is_active ? (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    Đang hoạt động
                                                </span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                    Đã bị vô hiệu hóa
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-gray-500 font-mono mt-0.5">
                                            {user.email}
                                        </div>
                                    </div>
                                </div>

                                <div className="text-left sm:text-right">
                                    <div className="text-[10px] uppercase font-mono text-gray-400">ID Người dùng</div>
                                    <div className="text-[11px] font-mono text-gray-600 truncate max-w-50">
                                        {user.id}
                                    </div>
                                </div>
                            </div>

                            {/* Details Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                <div className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-1">
                                    <div className="text-gray-400 text-[11px] font-medium flex items-center gap-1.5">
                                        <Mail className="w-3.5 h-3.5 text-gray-400" />
                                        <span>Địa chỉ Email</span>
                                    </div>
                                    <div className="font-semibold text-gray-900 truncate">{user.email}</div>
                                </div>

                                <div className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-1">
                                    <div className="text-gray-400 text-[11px] font-medium flex items-center gap-1.5">
                                        <Crown className="w-3.5 h-3.5 text-amber-500" />
                                        <span>Gói Dịch Vụ</span>
                                    </div>
                                    <div className="font-semibold">
                                        {user.is_pro ? (
                                            <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-bold inline-block">
                                                PRO {user.tier_expires_at ? `(Hạn: ${new Date(user.tier_expires_at).toLocaleDateString("vi-VN")})` : "Vĩnh viễn"}
                                            </span>
                                        ) : (
                                            <span className="text-gray-600 bg-gray-100 px-2 py-0.5 rounded border border-gray-200 font-semibold inline-block">
                                                FREE (5 trận/ngày)
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-1">
                                    <div className="text-gray-400 text-[11px] font-medium flex items-center gap-1.5">
                                        <Swords className="w-3.5 h-3.5 text-purple-600" />
                                        <span>Hoạt động Thi đấu</span>
                                    </div>
                                    <div className="font-semibold text-gray-900">
                                        Đã tham gia {user.battles_count} trận đấu
                                    </div>
                                </div>

                                <div className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-1">
                                    <div className="text-gray-400 text-[11px] font-medium flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                                        <span>Ngày đăng ký</span>
                                    </div>
                                    <div className="font-semibold text-gray-900">
                                        {user.created_at
                                            ? new Date(user.created_at).toLocaleDateString("vi-VN")
                                            : "--"}
                                    </div>
                                </div>
                            </div>

                            {/* Section: Role and Access Management */}
                            <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 space-y-4">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
                                    <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                                    <span>Quản trị Phân quyền & Trạng thái</span>
                                </h4>

                                {/* Role Update */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                                    <div>
                                        <div className="text-xs font-semibold text-gray-800">
                                            Vai trò hệ thống (Role)
                                        </div>
                                        <div className="text-[11px] text-gray-500">
                                            Admin có quyền truy cập toàn bộ trang quản trị và điều phối AI.
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Dropdown<"user" | "admin">
                                            size="sm"
                                            value={selectedRole}
                                            options={[
                                                { value: "user", label: "Người dùng" },
                                                { value: "admin", label: "Quản trị viên" },
                                            ]}
                                            onChange={setSelectedRole}
                                            disabled={isSelf || isUpdatingRole}
                                            ariaLabel="Vai trò"
                                        />

                                        <button
                                            type="button"
                                            onClick={handleSaveRole}
                                            disabled={isSelf || isUpdatingRole || selectedRole === user.role}
                                            className="px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                            {isUpdatingRole ? "Đang lưu..." : "Lưu vai trò"}
                                        </button>
                                    </div>
                                </div>

                                {isSelf && (
                                    <div className="text-[11px] text-amber-600 italic">
                                        * Đây là tài khoản của bạn. Hệ thống khóa chức năng tự hạ quyền và tự vô hiệu hóa.
                                    </div>
                                )}

                                {/* Tier Management (Grant PRO) */}
                                <div className="pt-3 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <div className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
                                            <Crown className="w-3.5 h-3.5 text-amber-500 fill-current" />
                                            <span>Gói Dịch Vụ (PRO / FREE)</span>
                                        </div>
                                        <div className="text-[11px] text-gray-500">
                                            Cung cấp hoặc gia hạn gói PRO (không giới hạn trận đấu, phòng VIP).
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Dropdown
                                            size="sm"
                                            value={selectedTier}
                                            options={[
                                                { value: "free", label: "Tài khoản Thường" },
                                                { value: "pro_30", label: "Gói PRO (30 ngày)" },
                                                { value: "pro_90", label: "Gói PRO (90 ngày)" },
                                                { value: "pro_365", label: "Gói PRO (1 năm)" },
                                                { value: "pro_forever", label: "Gói PRO (Vĩnh viễn)" },
                                            ]}
                                            onChange={setSelectedTier}
                                            disabled={isUpdatingTier}
                                            ariaLabel="Gói tài khoản"
                                        />

                                        <button
                                            type="button"
                                            onClick={handleSaveTier}
                                            disabled={isUpdatingTier}
                                            className="px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                                        >
                                            {isUpdatingTier ? "Đang lưu..." : "Lưu gói PRO"}
                                        </button>
                                    </div>
                                </div>

                                {/* Account Deactivation Toggle */}
                                <div className="pt-3 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <div className="text-xs font-semibold text-gray-800">
                                            Kiểm soát truy cập tài khoản
                                        </div>
                                        <div className="text-[11px] text-gray-500">
                                            {user.is_active
                                                ? "Tài khoản đang bình thường. Khóa sẽ ngăn người dùng đăng nhập."
                                                : "Tài khoản hiện đang bị khóa. Mở khóa để cho phép người dùng hoạt động trở lại."}
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleToggleStatus}
                                        disabled={isSelf || isUpdatingStatus}
                                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${user.is_active
                                            ? "bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
                                            : "bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
                                            }`}
                                    >
                                        {user.is_active ? (
                                            <>
                                                <UserX className="w-3.5 h-3.5" />
                                                <span>{isUpdatingStatus ? "Đang khóa..." : "Vô hiệu hóa tài khoản"}</span>
                                            </>
                                        ) : (
                                            <>
                                                <UserCheck className="w-3.5 h-3.5" />
                                                <span>{isUpdatingStatus ? "Đang mở..." : "Kích hoạt lại tài khoản"}</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </>
                    ) : null}
                </div>

                {/* Modal Footer */}
                <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 flex items-center justify-end">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer"
                    >
                        Đóng
                    </button>
                </div>
            </div>
        </div>
    );
};

export const AdminUserDetailModal: React.FC<AdminUserDetailModalProps> = ({
    userId,
    currentAdminId,
    isOpen,
    onClose,
    onUserUpdated,
}) => {
    if (!isOpen || !userId) return null;
    return (
        <AdminUserDetailDialog
            userId={userId}
            currentAdminId={currentAdminId}
            onClose={onClose}
            onUserUpdated={onUserUpdated}
        />
    );
};

