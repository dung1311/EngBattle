import React, { useState, useEffect } from "react";
import {
    Search,
    Crown,
    Shield,
    Eye,
    UserCheck,
    UserX,
    UserCog,
    RefreshCw,
    Filter,
} from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminUserItem } from "../types";
import { AdminUserDetailModal } from "./AdminUserDetailModal";
import { getSafeAvatarUrl } from "../../../constants/avatars";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";
import { Dropdown } from "../../../components/ui/Dropdown";
import { useDebouncedCallback } from "../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../constants/search";

interface AdminUsersTabProps {
    currentAdminId: string;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({ currentAdminId }) => {
    const { confirm, notify } = useConfirmDialog();
    const [users, setUsers] = useState<AdminUserItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const limit = 15;

    // Filter states
    const [searchInput, setSearchInput] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    const [tierFilter, setTierFilter] = useState<string>("all");
    const [roleFilter, setRoleFilter] = useState<string>("all");
    const [statusFilter, setStatusFilter] = useState<string>("all");

    const [isLoading, setIsLoading] = useState(true);
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [actionMsg, setActionMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

    const loadUsers = async () => {
        setIsLoading(true);
        try {
            const res = await adminApi.getUsers({
                page,
                limit,
                search: searchTerm.trim() || undefined,
                tier: tierFilter !== "all" ? tierFilter : undefined,
                role: roleFilter !== "all" ? roleFilter : undefined,
                is_active: statusFilter === "all" ? undefined : statusFilter === "active",
            });
            setUsers(res.items);
            setTotal(res.total);
        } catch (err: unknown) {
            console.error("Failed to load users:", err);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        let isCancelled = false;
        adminApi
            .getUsers({
                page,
                limit,
                search: searchTerm.trim() || undefined,
                tier: tierFilter !== "all" ? tierFilter : undefined,
                role: roleFilter !== "all" ? roleFilter : undefined,
                is_active: statusFilter === "all" ? undefined : statusFilter === "active",
            })
            .then((res) => {
                if (!isCancelled) {
                    setUsers(res.items);
                    setTotal(res.total);
                }
            })
            .catch((err: unknown) => {
                if (!isCancelled) {
                    console.error("Failed to load users:", err);
                }
            })
            .finally(() => {
                if (!isCancelled) {
                    setIsLoading(false);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, [page, limit, searchTerm, tierFilter, roleFilter, statusFilter]);

    const searchDebounce = useDebouncedCallback((value: string) => {
        if (value.trim() === searchTerm.trim()) return;
        setSearchTerm(value);
        setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    const handleQuickToggleStatus = async (user: AdminUserItem) => {
        if (user.id === currentAdminId) {
            await notify({ title: "Không thể thực hiện", message: "Không thể tự vô hiệu hóa tài khoản của chính bạn." });
            return;
        }

        const targetStatus = !user.is_active;
        if (!targetStatus) {
            const confirmed = await confirm({
                title: "Vô hiệu hóa tài khoản?",
                message: `Tài khoản "${user.display_name || user.email}" sẽ bị chặn truy cập.`,
                confirmText: "Vô hiệu hóa",
                tone: "danger",
            });
            if (!confirmed) return;
        }

        try {
            const res = await adminApi.updateUserStatus(user.id, targetStatus);
            setActionMsg({ type: "success", text: res.message });
            loadUsers();
        } catch (err: unknown) {
            setActionMsg({
                type: "error",
                text: err instanceof Error ? err.message : "Thao tác thất bại",
            });
        }
    };

    const handleQuickChangeRole = async (user: AdminUserItem) => {
        if (user.id === currentAdminId) {
            await notify({ title: "Không thể thực hiện", message: "Không thể tự hạ quyền quản trị viên của chính bạn." });
            return;
        }

        const newRole = user.role === "admin" ? "user" : "admin";
        const confirmed = await confirm({
            title: "Đổi vai trò?",
            message: `Vai trò của "${user.display_name || user.email}" sẽ được đổi thành ${newRole.toUpperCase()}.`,
            confirmText: "Đổi vai trò",
        });
        if (!confirmed) return;

        try {
            const res = await adminApi.updateUserRole(user.id, newRole);
            setActionMsg({ type: "success", text: res.message });
            loadUsers();
        } catch (err: unknown) {
            setActionMsg({
                type: "error",
                text: err instanceof Error ? err.message : "Thao tác đổi vai trò thất bại",
            });
        }
    };

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return (
        <div className="space-y-4">
            {/* Action Feedback Banner */}
            {actionMsg && (
                <div
                    className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between border shadow-2xs ${actionMsg.type === "success"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-rose-50 text-rose-800 border-rose-200"
                        }`}
                >
                    <span>{actionMsg.text}</span>
                    <button
                        type="button"
                        onClick={() => setActionMsg(null)}
                        className="text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Filter & Search Bar */}
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    {/* Search Input */}
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={searchInput}
                            onChange={(e) => {
                                setSearchInput(e.target.value);
                                searchDebounce.schedule(e.target.value);
                            }}
                            placeholder="Tìm kiếm theo email hoặc tên hiển thị..."
                            className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                        />
                    </div>
                </div>

                {/* Filter Options */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100 text-xs text-gray-600">
                    <span className="font-semibold flex items-center gap-1 text-gray-500">
                        <Filter className="w-3.5 h-3.5" /> Bộ lọc:
                    </span>

                    {/* Tier Filter */}
                    <Dropdown
                        size="sm"
                        value={tierFilter}
                        options={[
                            { value: "all", label: "Gói: Tất cả" },
                            { value: "pro", label: "Gói: PRO" },
                            { value: "free", label: "Gói: FREE" },
                        ]}
                        onChange={(next) => {
                            setTierFilter(next);
                            setPage(1);
                        }}
                        ariaLabel="Lọc theo gói"
                    />

                    {/* Role Filter */}
                    <Dropdown
                        size="sm"
                        value={roleFilter}
                        options={[
                            { value: "all", label: "Vai trò: Tất cả" },
                            { value: "admin", label: "Vai trò: Quản trị viên (ADMIN)" },
                            { value: "user", label: "Vai trò: Người dùng (USER)" },
                        ]}
                        onChange={(next) => {
                            setRoleFilter(next);
                            setPage(1);
                        }}
                        ariaLabel="Lọc theo vai trò"
                    />

                    {/* Status Filter */}
                    <Dropdown
                        size="sm"
                        value={statusFilter}
                        options={[
                            { value: "all", label: "Trạng thái: Tất cả" },
                            { value: "active", label: "Đang hoạt động" },
                            { value: "inactive", label: "Đã vô hiệu hóa" },
                        ]}
                        onChange={(next) => {
                            setStatusFilter(next);
                            setPage(1);
                        }}
                        ariaLabel="Lọc theo trạng thái"
                    />

                    {(searchInput || searchTerm || tierFilter !== "all" || roleFilter !== "all" || statusFilter !== "all") && (
                        <button
                            type="button"
                            onClick={() => {
                                searchDebounce.cancel();
                                setSearchInput("");
                                setSearchTerm("");
                                setTierFilter("all");
                                setRoleFilter("all");
                                setStatusFilter("all");
                                setPage(1);
                            }}
                            className="text-blue-600 hover:underline text-xs ml-2 cursor-pointer font-medium"
                        >
                            Đặt lại bộ lọc
                        </button>
                    )}

                    <div className="ml-auto text-xs text-gray-500 font-medium">
                        Tổng cộng: <span className="font-bold text-gray-900">{total}</span> người dùng
                    </div>
                </div>
            </div>

            {/* User List Table */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                            <tr>
                                <th className="py-3.5 px-6">Người dùng</th>
                                <th className="py-3.5 px-4">Email</th>
                                <th className="py-3.5 px-4">Gói</th>
                                <th className="py-3.5 px-4">Vai trò</th>
                                <th className="py-3.5 px-4">Trạng thái</th>
                                <th className="py-3.5 px-4">Ngày tham gia</th>
                                <th className="py-3.5 px-6 text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={7} className="py-12 text-center text-gray-400">
                                        <div className="flex items-center justify-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                            <span>Đang tải danh sách người dùng...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : users.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="py-10 text-center text-gray-400">
                                        Không tìm thấy người dùng nào phù hợp với bộ lọc.
                                    </td>
                                </tr>
                            ) : (
                                users.map((user) => (
                                    <tr key={user.id} className="hover:bg-gray-50/70 transition-colors">
                                        {/* User Identity */}
                                        <td className="py-3.5 px-6">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 bg-blue-50 shrink-0">
                                                    <img
                                                        src={getSafeAvatarUrl(user.avatar_url, user.id)}
                                                        alt={user.display_name || "User"}
                                                        onError={(e) => {
                                                            (e.target as HTMLImageElement).src = getSafeAvatarUrl(null, user.id);
                                                        }}
                                                        className="w-full h-full object-cover"
                                                    />
                                                </div>
                                                <div className="overflow-hidden max-w-40">
                                                    <div className="font-bold text-gray-900 truncate">
                                                        {user.display_name}
                                                    </div>
                                                    <div className="text-[11px] text-gray-400 font-mono truncate">
                                                        {user.email}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>

                                        {/* Email */}
                                        <td className="py-3.5 px-4 font-mono text-gray-700 max-w-45 truncate">
                                            {user.email}
                                        </td>

                                        {/* Tier */}
                                        <td className="py-3.5 px-4">
                                            {user.is_pro ? (
                                                <span className="inline-flex items-center gap-1 font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                                    <Crown className="w-3 h-3 text-amber-500 fill-current" />
                                                    PRO
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center font-medium text-gray-500 bg-gray-100 px-2 py-0.5 rounded border border-gray-200 text-[11px]">
                                                    FREE
                                                </span>
                                            )}
                                        </td>

                                        {/* Role */}
                                        <td className="py-3.5 px-4">
                                            {user.role === "admin" ? (
                                                <span className="inline-flex items-center gap-1 font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                                    <Shield className="w-3 h-3 text-blue-600" />
                                                    ADMIN
                                                </span>
                                            ) : (
                                                <span className="text-gray-600 font-medium text-[11px]">
                                                    USER
                                                </span>
                                            )}
                                        </td>

                                        {/* Status */}
                                        <td className="py-3.5 px-4">
                                            {user.is_active ? (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    Hoạt động
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                    Bị khóa
                                                </span>
                                            )}
                                        </td>

                                        {/* Created Date */}
                                        <td className="py-3.5 px-4 text-gray-500 text-[11px]">
                                            {user.created_at
                                                ? new Date(user.created_at).toLocaleDateString("vi-VN")
                                                : "--"}
                                        </td>

                                        {/* Actions */}
                                        <td className="py-3.5 px-6 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {/* View detail button */}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedUserId(user.id);
                                                        setIsDetailModalOpen(true);
                                                    }}
                                                    className="p-1.5 rounded-lg text-gray-600 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                                    title="Xem chi tiết hồ sơ người dùng"
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </button>

                                                {/* Quick role change button */}
                                                <button
                                                    type="button"
                                                    onClick={() => handleQuickChangeRole(user)}
                                                    disabled={user.id === currentAdminId}
                                                    className="p-1.5 rounded-lg text-gray-600 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer disabled:opacity-30"
                                                    title={
                                                        user.role === "admin"
                                                            ? "Hạ vai trò xuống USER"
                                                            : "Nâng vai trò lên ADMIN"
                                                    }
                                                >
                                                    <UserCog className="w-4 h-4" />
                                                </button>

                                                {/* Toggle active button */}
                                                <button
                                                    type="button"
                                                    onClick={() => handleQuickToggleStatus(user)}
                                                    disabled={user.id === currentAdminId}
                                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-30 ${user.is_active
                                                        ? "text-gray-600 hover:text-rose-600 hover:bg-rose-50"
                                                        : "text-emerald-600 hover:bg-emerald-50"
                                                        }`}
                                                    title={
                                                        user.is_active
                                                            ? "Vô hiệu hóa (Khóa tài khoản)"
                                                            : "Kích hoạt lại tài khoản"
                                                    }
                                                >
                                                    {user.is_active ? (
                                                        <UserX className="w-4 h-4" />
                                                    ) : (
                                                        <UserCheck className="w-4 h-4" />
                                                    )}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="p-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <div>
                            Trang {page} / {totalPages} (Tổng số {total} tài khoản)
                        </div>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                disabled={page <= 1}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang trước
                            </button>

                            <button
                                type="button"
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                disabled={page >= totalPages}
                                className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trang sau
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* User Detail Modal */}
            <AdminUserDetailModal
                userId={selectedUserId}
                currentAdminId={currentAdminId}
                isOpen={isDetailModalOpen}
                onClose={() => {
                    setIsDetailModalOpen(false);
                    setSelectedUserId(null);
                }}
                onUserUpdated={loadUsers}
            />
        </div>
    );
};
