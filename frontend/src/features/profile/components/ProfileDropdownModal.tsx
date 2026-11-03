import React from "react";
import {
    Clock,
    Crown,
    Shield,
    Zap,
    Settings,
    LogOut,
    X,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { UserQuotasResponse } from "../types";
import { getSafeAvatarUrl } from "../../../constants/avatars";
import type { UserOrderSummary } from "../../subscription";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Describes when the user's PRO tier ends.
 *
 * @param expiresAt - ISO expiry timestamp, or null for a permanent PRO tier
 * @returns "dd/MM/yyyy (còn N ngày)" text, or "Vĩnh viễn" when there is no expiry
 */
const formatProExpiry = (expiresAt: string | null | undefined): string => {
    if (!expiresAt) return "Vĩnh viễn";
    const expiry = new Date(expiresAt);
    const daysLeft = Math.max(0, Math.ceil((expiry.getTime() - Date.now()) / MS_PER_DAY));
    return `${expiry.toLocaleDateString("vi-VN")} (còn ${daysLeft} ngày)`;
};


interface ProfileDropdownModalProps {
    isOpen: boolean;
    onClose: () => void;
    user: User;
    quotas: UserQuotasResponse | null;
    onOpenSettings: () => void;
    onUpgradePro: () => void;
    pendingOrder: UserOrderSummary | null;
    onViewOrderStatus: () => void;
    onLogout: () => void;
    onOpenAdmin?: () => void;
}

export const ProfileDropdownModal: React.FC<ProfileDropdownModalProps> = ({
    isOpen,
    onClose,
    user,
    quotas,
    onOpenSettings,
    onUpgradePro,
    pendingOrder,
    onViewOrderStatus,
    onLogout,
    onOpenAdmin,
}) => {
    if (!isOpen) return null;

    return (
        <div
            className="absolute right-0 top-full mt-2 w-84 sm:w-92 bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden animate-slideDown z-50 text-left"
            onClick={(e) => e.stopPropagation()}
        >
            {/* Header with Avatar & Basic Info */}
            <div className="p-5 border-b border-gray-100 flex items-start justify-between bg-linear-to-b from-blue-50/50 to-white">
                <div className="flex items-center gap-3">
                    <div className="relative pt-1.5 flex flex-col items-center">
                        {/* FREE / PRO badge directly above avatar */}
                        <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-10">
                            {user.is_pro ? (
                                <span className="px-2 py-0.2 text-[8.5px] font-black uppercase rounded-full bg-linear-to-r from-amber-500 via-amber-400 to-yellow-500 text-white flex items-center gap-0.5 shadow-xs border border-white tracking-wider">
                                    <Crown className="w-2.5 h-2.5 fill-current" />
                                    PRO
                                </span>
                            ) : (
                                <span className="px-2 py-0.2 text-[8.5px] font-bold uppercase rounded-full bg-gray-100 text-gray-600 border border-gray-300 shadow-2xs tracking-wider">
                                    FREE
                                </span>
                            )}
                        </div>
                        <div className="w-13 h-13 rounded-2xl bg-blue-50 text-white font-bold text-[16px] flex items-center justify-center overflow-hidden shadow-xs border-2 border-white mt-1">
                            <img
                                src={getSafeAvatarUrl(user.avatar_url, user.id)}
                                alt="Avatar"
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                    e.currentTarget.src = getSafeAvatarUrl(null, user.id);
                                }}
                            />
                        </div>
                    </div>

                    <div className="min-w-0 pt-1">
                        <h3 className="text-[15px] font-bold text-gray-900 truncate">
                            {user.display_name}
                        </h3>
                        <div className="text-[12px] text-gray-500 truncate">{user.email}</div>
                        {user.tier === "pro" && user.is_pro && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                <Crown className="w-3 h-3 fill-current" />
                                PRO đến: {formatProExpiry(user.tier_expires_at)}
                            </div>
                        )}
                    </div>
                </div>

                <button
                    type="button"
                    onClick={onClose}
                    className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>

            {/* Quotas Snapshot */}
            {quotas && quotas.quotas.length > 0 && (
                <div className="p-4 border-b border-gray-100 space-y-2">
                    <div className="flex items-center justify-between text-[12px] font-bold text-gray-800">
                        <span className="flex items-center gap-1">
                            <Zap className="w-3.5 h-3.5 text-brand-blue" />
                            <span>Hạn mức hôm nay</span>
                        </span>
                        <span className="text-[10px] font-normal text-gray-400">Reset lúc 00:00 hằng ngày</span>
                    </div>

                    <div className="space-y-1.5">
                        {quotas.quotas.map((q) => (
                            <div
                                key={q.feature}
                                className="flex items-center justify-between text-[11px] py-1 px-2 rounded-lg bg-gray-50"
                            >
                                <span className="text-gray-600 font-medium">{q.name}</span>
                                <span className="font-mono font-bold">
                                    {q.is_unlimited ? (
                                        <span className="text-emerald-600">Không giới hạn</span>
                                    ) : (
                                        <span
                                            className={
                                                q.remaining === 0
                                                    ? "text-red-500 font-black"
                                                    : "text-brand-blue"
                                            }
                                        >
                                            {q.used} / {q.limit} lượt{q.remaining === 0 ? " (Hết)" : ""}
                                        </span>
                                    )}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Upgrade Button or pending order status if Free */}
            {!user.is_pro && (
                <div className="p-4 pb-2">
                    {pendingOrder ? (
                        <button
                            type="button"
                            onClick={onViewOrderStatus}
                            className="w-full h-10 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[12px] rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Xem trạng thái đơn hàng</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onUpgradePro}
                            className="w-full h-10 bg-linear-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-white font-bold text-[12px] rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                        >
                            <Crown className="w-3.5 h-3.5 fill-current" />
                            <span>Nâng cấp PRO</span>
                        </button>
                    )}
                </div>
            )}

            {/* Admin Portal shortcut if role is admin */}
            {user.role === "admin" && onOpenAdmin && (
                <div className="p-3 pb-0">
                    <button
                        type="button"
                        onClick={() => {
                            onClose();
                            onOpenAdmin();
                        }}
                        className="w-full h-9 bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-[12px] rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Trang Quản trị</span>
                    </button>
                </div>
            )}

            {/* Action Buttons: Settings & Logout */}
            <div className="p-3 bg-gray-50/80 flex items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        onOpenSettings();
                    }}
                    className="flex-1 h-9 px-3 bg-white hover:bg-gray-100 border border-gray-200 text-gray-800 font-semibold text-[12px] rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                    <Settings className="w-3.5 h-3.5 text-gray-500" />
                    <span>Cài đặt hồ sơ</span>
                </button>

                <button
                    type="button"
                    onClick={onLogout}
                    className="h-9 px-3 bg-white hover:bg-red-50 border border-gray-200 hover:border-red-200 text-red-600 font-semibold text-[12px] rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Đăng xuất</span>
                </button>
            </div>
        </div>
    );
};
