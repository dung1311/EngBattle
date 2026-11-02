import React, { useState, useEffect } from "react";
import {
    CreditCard,
    CheckCircle2,
    Clock,
    XCircle,
    Search,
    RefreshCw,
    Copy,
    Check,
    Settings,
    AlertCircle,
    Crown,
    Trash2,
} from "lucide-react";
import { paymentApi } from "../../subscription/api/paymentApi";
import type {
    AdminPaymentOrderItem,
    AdminVietQRConfig,
    UpdateAdminVietQRConfigPayload,
} from "../../subscription/types";
import { formatToDdMmYyyy } from "../../../utils/date";
import { getErrorMessage } from "../../../lib/apiClient";
import { useDebouncedCallback } from "../../../hooks/useDebouncedCallback";
import { SEARCH_DEBOUNCE_MS } from "../../../constants/search";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";

export const AdminPaymentsTab: React.FC = () => {
    const { confirm } = useConfirmDialog();
    const [orders, setOrders] = useState<AdminPaymentOrderItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const limit = 15;

    const [searchInput, setSearchInput] = useState("");
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [isLoading, setIsLoading] = useState(true);
    const [actionMsg, setActionMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);

    // VietQR Settings Modal
    const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
    const [vietQrSettings, setVietQrSettings] = useState<AdminVietQRConfig | null>(null);
    const [isSavingSettings, setIsSavingSettings] = useState(false);
    const [settingsForm, setSettingsForm] = useState<UpdateAdminVietQRConfigPayload>({
        bank_bin: "",
        bank_name: "",
        account_no: "",
        account_name: "",
        template: "compact2",
        client_id: "",
        api_key: "",
        clear_client_id: false,
        clear_api_key: false,
    });

    const [copiedField, setCopiedField] = useState<string | null>(null);

    const handleCopy = async (id: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedField(id);
            setTimeout(() => setCopiedField(null), 2000);
        } catch {
            // ignore
        }
    };

    const loadSettings = async () => {
        try {
            const config = await paymentApi.getVietQRSettings();
            setVietQrSettings(config);
            setSettingsForm({
                bank_bin: config.bank_bin,
                bank_name: config.bank_name,
                account_no: config.account_no,
                account_name: config.account_name,
                template: config.template,
                client_id: "",
                api_key: "",
                clear_client_id: false,
                clear_api_key: false,
            });
        } catch (err) {
            console.error("Failed to load VietQR settings:", err);
        }
    };

    const searchDebounce = useDebouncedCallback((value: string) => {
        if (value.trim() === searchTerm.trim()) return;
        setSearchTerm(value);
        setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    const loadOrders = async () => {
        setIsLoading(true);
        try {
            const res = await paymentApi.getAdminOrders(
                page,
                limit,
                searchTerm.trim() || undefined,
                statusFilter !== "all" ? statusFilter : undefined
            );
            setOrders(res.items);
            setTotal(res.total);
        } catch (err: unknown) {
            console.error("Failed to load orders:", err);
            setActionMsg({
                type: "error",
                text: getErrorMessage(err),
            });
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        let isCancelled = false;
        paymentApi
            .getAdminOrders(
                page,
                limit,
                searchTerm.trim() || undefined,
                statusFilter !== "all" ? statusFilter : undefined
            )
            .then((res) => {
                if (!isCancelled) {
                    setOrders(res.items);
                    setTotal(res.total);
                }
            })
            .catch((err: unknown) => {
                if (!isCancelled) {
                    console.error("Failed to load orders:", err);
                    setActionMsg({
                        type: "error",
                        text: getErrorMessage(err),
                    });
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
    }, [page, limit, searchTerm, statusFilter]);

    useEffect(() => {
        let isCancelled = false;
        paymentApi
            .getVietQRSettings()
            .then((config) => {
                if (!isCancelled) {
                    setVietQrSettings(config);
                    setSettingsForm({
                        bank_bin: config.bank_bin,
                        bank_name: config.bank_name,
                        account_no: config.account_no,
                        account_name: config.account_name,
                        template: config.template,
                        client_id: "",
                        api_key: "",
                        clear_client_id: false,
                        clear_api_key: false,
                    });
                }
            })
            .catch((err) => {
                if (!isCancelled) {
                    console.error("Failed to load VietQR settings:", err);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, []);

    const handleOpenSettings = () => {
        loadSettings();
        setIsSettingsModalOpen(true);
    };

    const handleSaveSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSavingSettings(true);
        try {
            const updated = await paymentApi.updateVietQRSettings(settingsForm);
            setVietQrSettings(updated);
            setIsSettingsModalOpen(false);
            setActionMsg({
                type: "success",
                text: "Đã cập nhật cấu hình tài khoản nhận tiền VietQR thành công",
            });
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Cập nhật cấu hình thất bại";
            setActionMsg({ type: "error", text: msg });
        } finally {
            setIsSavingSettings(false);
        }
    };

    const handleApprove = async (order: AdminPaymentOrderItem) => {
        const confirmed = await confirm({
            title: "Duyệt đơn thanh toán?",
            message: `Duyệt đơn #${order.order_code} và kích hoạt gói ${order.plan_name} (${order.duration_days} ngày) cho người dùng ${order.user_email}.`,
            confirmText: "Duyệt đơn",
        });
        if (!confirmed) return;

        setProcessingOrderId(order.id);
        setActionMsg(null);
        try {
            const res = await paymentApi.approveOrder(order.id);
            setActionMsg({
                type: "success",
                text: res.message || `Đã duyệt đơn #${order.order_code} thành công! Tài khoản đã được nâng cấp PRO.`,
            });
            loadOrders();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Duyệt đơn thất bại";
            setActionMsg({ type: "error", text: msg });
        } finally {
            setProcessingOrderId(null);
        }
    };

    const handleCancel = async (order: AdminPaymentOrderItem) => {
        const confirmed = await confirm({
            title: "Hủy đơn thanh toán?",
            message: `Đơn #${order.order_code} sẽ bị hủy.`,
            confirmText: "Hủy đơn",
            cancelText: "Giữ đơn",
            tone: "danger",
        });
        if (!confirmed) return;

        setProcessingOrderId(order.id);
        setActionMsg(null);
        try {
            const res = await paymentApi.cancelOrder(order.id);
            setActionMsg({
                type: "success",
                text: res.message || `Đã hủy đơn #${order.order_code}`,
            });
            loadOrders();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Hủy đơn thất bại";
            setActionMsg({ type: "error", text: msg });
        } finally {
            setProcessingOrderId(null);
        }
    };

    // Calculate quick counts
    const waitingCount = orders.filter((o) => o.status === "waiting_approval").length;
    const completedRevenue = orders
        .filter((o) => o.status === "completed")
        .reduce((sum, o) => sum + o.amount, 0);

    const isBankConfigured = Boolean(
        vietQrSettings?.bank_bin?.trim() &&
        vietQrSettings?.account_no?.trim() &&
        vietQrSettings?.account_name?.trim()
    );

    return (
        <div className="space-y-6">
            {/* Warning if bank account is not configured */}
            {vietQrSettings !== null && !isBankConfigured && (
                <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start sm:items-center gap-3">
                        <div className="p-2 bg-amber-200/80 rounded-xl text-amber-900 shrink-0">
                            <AlertCircle className="w-5 h-5 text-amber-800" />
                        </div>
                        <div>
                            <div className="text-sm font-black text-amber-900">
                                Chưa Cấu Hình Tài Khoản Nhận Tiền VietQR!
                            </div>
                            <div className="text-xs text-amber-800 mt-0.5">
                                Hệ thống đang khóa thanh toán để tránh sai lệch. Khách hàng sẽ nhận thông báo lỗi nếu bấm nâng cấp PRO cho đến khi bạn cài đặt Số tài khoản và Tên chủ tài khoản.
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleOpenSettings}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shrink-0 transition-colors shadow-xs cursor-pointer text-center"
                    >
                        Cài đặt tài khoản ngay
                    </button>
                </div>
            )}

            {/* Top Stats & Actions Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-5 rounded-2xl bg-white border border-gray-200/80 shadow-2xs">
                    <div className="flex items-center justify-between text-gray-500 text-xs font-semibold">
                        <span>Tổng số đơn đặt</span>
                        <CreditCard className="w-4 h-4 text-brand-blue" />
                    </div>
                    <div className="text-2xl font-black text-gray-900 mt-2">{total}</div>
                    <div className="text-[11px] text-gray-400 mt-0.5">Tất cả đơn qua VietQR</div>
                </div>

                <div className="p-5 rounded-2xl bg-white border border-amber-200 shadow-2xs">
                    <div className="flex items-center justify-between text-amber-700 text-xs font-semibold">
                        <span>Đang chờ duyệt</span>
                        <Clock className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="text-2xl font-black text-amber-600 mt-2 flex items-center gap-2">
                        <span>{waitingCount}</span>
                        {waitingCount > 0 && (
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                Cần xử lý
                            </span>
                        )}
                    </div>
                    <div className="text-[11px] text-amber-600/80 mt-0.5">Khách đã bấm chuyển tiền</div>
                </div>

                <div className="p-5 rounded-2xl bg-white border border-gray-200/80 shadow-2xs flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between text-emerald-700 text-xs font-semibold">
                            <span>Doanh thu trang này</span>
                            <Crown className="w-4 h-4 text-emerald-600" />
                        </div>
                        <div className="text-2xl font-black text-emerald-600 mt-2">
                            {completedRevenue.toLocaleString("vi-VN")} đ
                        </div>
                    </div>
                    <div className="mt-3">
                        <button
                            type="button"
                            onClick={handleOpenSettings}
                            className="w-full py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                            <Settings className="w-3.5 h-3.5 text-gray-500" />
                            <span>Cài đặt tài khoản VietQR</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Notification Alert */}
            {actionMsg && (
                <div
                    className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between ${actionMsg.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-rose-50 border-rose-200 text-rose-800"
                        }`}
                >
                    <div className="flex items-center gap-2">
                        {actionMsg.type === "success" ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{actionMsg.text}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setActionMsg(null)}
                        className="text-gray-400 hover:text-gray-600 text-base cursor-pointer ml-3"
                    >
                        ×
                    </button>
                </div>
            )}

            {/* Search and Filter Controls */}
            <div className="p-4 bg-white rounded-2xl border border-gray-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        placeholder="Tìm theo mã đơn, email, nội dung CK..."
                        value={searchInput}
                        onChange={(e) => {
                            setSearchInput(e.target.value);
                            searchDebounce.schedule(e.target.value);
                        }}
                        className="w-full h-10 pl-10 pr-4 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                    />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                    <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl text-xs font-semibold text-gray-600">
                        {[
                            { id: "all", label: "Tất cả" },
                            { id: "waiting_approval", label: "Chờ duyệt" },
                            { id: "pending", label: "Chờ thanh toán" },
                            { id: "completed", label: "Đã duyệt" },
                            { id: "cancelled", label: "Đã hủy" },
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                    setStatusFilter(tab.id);
                                    setPage(1);
                                }}
                                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${statusFilter === tab.id
                                    ? "bg-white text-gray-900 shadow-xs font-bold"
                                    : "hover:text-gray-900"
                                    }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={loadOrders}
                        title="Tải lại danh sách"
                        className="p-2.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl transition-colors cursor-pointer shrink-0"
                    >
                        <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
                    </button>
                </div>
            </div>

            {/* Orders Table */}
            <div className="bg-white rounded-2xl border border-gray-200/80 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-gray-50/70 border-b border-gray-200 text-[11px] uppercase font-bold text-gray-500 tracking-wider">
                                <th className="py-3 px-4">Mã đơn & Thời gian</th>
                                <th className="py-3 px-4">Người mua</th>
                                <th className="py-3 px-4">Gói dịch vụ</th>
                                <th className="py-3 px-4">Số tiền</th>
                                <th className="py-3 px-4">Nội dung CK</th>
                                <th className="py-3 px-4">Trạng thái</th>
                                <th className="py-3 px-4 text-right">Thao tác</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={7} className="py-12 text-center text-gray-400">
                                        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
                                        <span>Đang tải danh sách đơn thanh toán...</span>
                                    </td>
                                </tr>
                            ) : orders.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="py-12 text-center text-gray-400">
                                        <CreditCard className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                                        <span>Chưa có đơn thanh toán nào phù hợp</span>
                                    </td>
                                </tr>
                            ) : (
                                orders.map((order) => {
                                    const isProcessing = processingOrderId === order.id;

                                    return (
                                        <tr key={order.id} className="hover:bg-gray-50/60 transition-colors">
                                            {/* Code & Created At */}
                                            <td className="py-3.5 px-4 font-mono font-bold text-gray-900">
                                                <div>#{order.order_code}</div>
                                                <div className="text-[10px] text-gray-400 font-sans font-normal mt-0.5">
                                                    {formatToDdMmYyyy(order.created_at)}
                                                </div>
                                            </td>

                                            {/* User Info */}
                                            <td className="py-3.5 px-4">
                                                <div className="font-semibold text-gray-900 truncate max-w-40">
                                                    {order.user_display_name || "Chưa đặt tên"}
                                                </div>
                                                <div className="text-[11px] text-gray-500 truncate max-w-40">
                                                    {order.user_email}
                                                </div>
                                            </td>

                                            {/* Plan */}
                                            <td className="py-3.5 px-4">
                                                <div className="font-bold text-amber-700 flex items-center gap-1">
                                                    <Crown className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                                                    <span>{order.plan_name}</span>
                                                </div>
                                                <div className="text-[10.5px] text-gray-500 mt-0.5">
                                                    Thời hạn: {order.duration_days} ngày
                                                </div>
                                            </td>

                                            {/* Amount */}
                                            <td className="py-3.5 px-4 font-black text-gray-900">
                                                {order.amount.toLocaleString("vi-VN")} đ
                                            </td>

                                            {/* Transfer Content with Copy */}
                                            <td className="py-3.5 px-4">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                                        {order.transfer_content}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleCopy(order.id, order.transfer_content)
                                                        }
                                                        className="text-gray-400 hover:text-blue-600 p-1 rounded cursor-pointer"
                                                        title="Sao chép nội dung CK"
                                                    >
                                                        {copiedField === order.id ? (
                                                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                        ) : (
                                                            <Copy className="w-3.5 h-3.5" />
                                                        )}
                                                    </button>
                                                </div>
                                            </td>

                                            {/* Status Badge */}
                                            <td className="py-3.5 px-4">
                                                {order.status === "waiting_approval" && (
                                                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-[10.5px] inline-flex items-center gap-1">
                                                        <Clock className="w-3 h-3" />
                                                        <span>Chờ duyệt</span>
                                                    </span>
                                                )}
                                                {order.status === "completed" && (
                                                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10.5px] inline-flex items-center gap-1">
                                                        <CheckCircle2 className="w-3 h-3" />
                                                        <span>Đã duyệt</span>
                                                    </span>
                                                )}
                                                {order.status === "pending" && (
                                                    <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-semibold text-[10.5px] inline-flex items-center gap-1">
                                                        <Clock className="w-3 h-3" />
                                                        <span>Chờ thanh toán</span>
                                                    </span>
                                                )}
                                                {order.status === "cancelled" && (
                                                    <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-semibold text-[10.5px] inline-flex items-center gap-1">
                                                        <XCircle className="w-3 h-3" />
                                                        <span>Đã hủy</span>
                                                    </span>
                                                )}
                                                {order.status === "expired" && (
                                                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 font-semibold text-[10.5px]">
                                                        Hết hạn
                                                    </span>
                                                )}
                                            </td>

                                            {/* Actions */}
                                            <td className="py-3.5 px-4 text-right">
                                                {order.status === "waiting_approval" || order.status === "pending" ? (
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <button
                                                            type="button"
                                                            disabled={isProcessing}
                                                            onClick={() => handleApprove(order)}
                                                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-2xs hover:shadow-xs transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                                        >
                                                            <Check className="w-3 h-3 stroke-3" />
                                                            <span>Duyệt PRO</span>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            disabled={isProcessing}
                                                            onClick={() => handleCancel(order)}
                                                            className="px-2.5 py-1.5 bg-gray-100 hover:bg-rose-50 text-gray-600 hover:text-rose-600 font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                                                            title="Hủy đơn"
                                                        >
                                                            <XCircle className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-[11px] text-gray-400 font-medium">
                                                        {order.status === "completed" ? "Đã kích hoạt" : "Đã đóng"}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {total > limit && (
                    <div className="p-4 bg-gray-50/50 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                        <span>
                            Hiển thị {(page - 1) * limit + 1} - {Math.min(page * limit, total)} trên {total} đơn
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={page === 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                className="px-3 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Trước
                            </button>
                            <span className="font-bold text-gray-800">Trang {page}</span>
                            <button
                                type="button"
                                disabled={page * limit >= total}
                                onClick={() => setPage((p) => p + 1)}
                                className="px-3 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                            >
                                Sau
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* ========================================================= */}
            {/* VIETQR CONFIG MODAL */}
            {/* ========================================================= */}
            {isSettingsModalOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
                    onClick={() => setIsSettingsModalOpen(false)}
                >
                    <div
                        className="bg-white rounded-3xl shadow-2xl border border-gray-200 max-w-lg w-full p-6 text-left"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                                    <Settings className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-gray-900">
                                        Cấu Hình Tài Khoản VietQR
                                    </h3>
                                    <p className="text-[11px] text-gray-500">
                                        Cố định ngân hàng nhận tiền nạp PRO an toàn
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsSettingsModalOpen(false)}
                                className="text-gray-400 hover:text-gray-600 text-lg cursor-pointer"
                            >
                                ×
                            </button>
                        </div>

                        <form onSubmit={handleSaveSettings} className="space-y-4 pt-4 text-xs">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-gray-700 mb-1">
                                        Mã BIN Ngân hàng
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={settingsForm.bank_bin}
                                        onChange={(e) =>
                                            setSettingsForm({ ...settingsForm, bank_bin: e.target.value })
                                        }
                                        placeholder="VD: 970422"
                                        className="w-full h-9 px-3 border border-gray-300 rounded-xl font-mono focus:border-blue-500 focus:outline-none"
                                    />
                                </div>

                                <div>
                                    <label className="block font-bold text-gray-700 mb-1">
                                        Tên Ngân hàng
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={settingsForm.bank_name}
                                        onChange={(e) =>
                                            setSettingsForm({ ...settingsForm, bank_name: e.target.value })
                                        }
                                        placeholder="VD: MBBank"
                                        className="w-full h-9 px-3 border border-gray-300 rounded-xl focus:border-blue-500 focus:outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-gray-700 mb-1">
                                    Số tài khoản nhận tiền
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={settingsForm.account_no}
                                    onChange={(e) =>
                                        setSettingsForm({ ...settingsForm, account_no: e.target.value })
                                    }
                                    placeholder="Nhập số tài khoản ngân hàng của bạn"
                                    className="w-full h-9 px-3 border border-gray-300 rounded-xl font-mono font-bold tracking-wider focus:border-blue-500 focus:outline-none"
                                />
                            </div>

                            <div>
                                <label className="block font-bold text-gray-700 mb-1">
                                    Tên chủ tài khoản (In hoa không dấu)
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={settingsForm.account_name}
                                    onChange={(e) =>
                                        setSettingsForm({ ...settingsForm, account_name: e.target.value.toUpperCase() })
                                    }
                                    placeholder="VD: NGUYEN VAN A"
                                    className="w-full h-9 px-3 border border-gray-300 rounded-xl font-bold uppercase focus:border-blue-500 focus:outline-none"
                                />
                            </div>

                            <div className="pt-2 border-t border-gray-100">
                                <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                                    VietQR API Keys (Tùy chọn)
                                </div>
                                <div className="space-y-3">
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="text-gray-600 font-medium">
                                                Client ID
                                            </label>
                                            {(vietQrSettings?.client_id_masked || settingsForm.client_id || settingsForm.clear_client_id) && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (settingsForm.clear_client_id) {
                                                            setSettingsForm({ ...settingsForm, clear_client_id: false });
                                                        } else {
                                                            setSettingsForm({ ...settingsForm, client_id: "", clear_client_id: true });
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                    <span>{settingsForm.clear_client_id ? "Hoàn tác xóa" : "Xóa Client ID"}</span>
                                                </button>
                                            )}
                                        </div>
                                        <div className="relative">
                                            <input
                                                type="text"
                                                disabled={settingsForm.clear_client_id}
                                                value={settingsForm.clear_client_id ? "(Sẽ xóa Client ID khi Lưu)" : settingsForm.client_id}
                                                onChange={(e) =>
                                                    setSettingsForm({ ...settingsForm, client_id: e.target.value, clear_client_id: false })
                                                }
                                                placeholder={vietQrSettings?.client_id_masked || "Nhập VietQR Client ID mới"}
                                                className={`w-full h-9 px-3 border rounded-xl font-mono focus:border-blue-500 focus:outline-none ${
                                                    settingsForm.clear_client_id ? "bg-rose-50 text-rose-500 border-rose-200" : "border-gray-300"
                                                }`}
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="text-gray-600 font-medium">
                                                API Key
                                            </label>
                                            {(vietQrSettings?.api_key_masked || settingsForm.api_key || settingsForm.clear_api_key) && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (settingsForm.clear_api_key) {
                                                            setSettingsForm({ ...settingsForm, clear_api_key: false });
                                                        } else {
                                                            setSettingsForm({ ...settingsForm, api_key: "", clear_api_key: true });
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                    <span>{settingsForm.clear_api_key ? "Hoàn tác xóa" : "Xóa API Key"}</span>
                                                </button>
                                            )}
                                        </div>
                                        <div className="relative">
                                            <input
                                                type={settingsForm.clear_api_key ? "text" : "password"}
                                                disabled={settingsForm.clear_api_key}
                                                value={settingsForm.clear_api_key ? "(Sẽ xóa API Key khi Lưu)" : settingsForm.api_key}
                                                onChange={(e) =>
                                                    setSettingsForm({ ...settingsForm, api_key: e.target.value, clear_api_key: false })
                                                }
                                                placeholder={vietQrSettings?.api_key_masked || "Nhập VietQR API Key mới"}
                                                className={`w-full h-9 px-3 border rounded-xl font-mono focus:border-blue-500 focus:outline-none ${
                                                    settingsForm.clear_api_key ? "bg-rose-50 text-rose-500 border-rose-200" : "border-gray-300"
                                                }`}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setIsSettingsModalOpen(false)}
                                    className="px-4 py-2 text-gray-600 hover:text-gray-900 font-semibold cursor-pointer"
                                >
                                    Hủy
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSavingSettings}
                                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
                                >
                                    {isSavingSettings ? "Đang lưu..." : "Lưu Cấu Hình"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
