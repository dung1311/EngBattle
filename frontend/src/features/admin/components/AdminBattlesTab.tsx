import React, { useState, useEffect } from "react";
import { Users, Clock, AlertTriangle, RefreshCw, CheckCircle2, Filter } from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminRecentRoomItem } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { AdminRoomErrorModal } from "./AdminRoomErrorModal";
import { Dropdown } from "../../../components/ui/Dropdown";
import { useAutoDismissNotice } from "../../../hooks/useAutoDismissNotice";

interface AdminBattlesTabProps {
    initialRooms?: AdminRecentRoomItem[];
    onRefreshParent?: () => void;
}

export const AdminBattlesTab: React.FC<AdminBattlesTabProps> = ({
    onRefreshParent,
}) => {
    const [rooms, setRooms] = useState<AdminRecentRoomItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [isLoading, setIsLoading] = useState(true);
    const [isRetrying, setIsRetrying] = useState(false);
    const [actionMsg, setActionMsg] = useAutoDismissNotice();
    const [selectedErrorRoom, setSelectedErrorRoom] = useState<AdminRecentRoomItem | null>(null);

    const limit = 15;

    const loadRooms = async () => {
        setIsLoading(true);
        try {
            const res = await adminApi.getRooms({
                page,
                limit,
                status: statusFilter !== "all" ? statusFilter : undefined,
            });
            setRooms(res.items);
            setTotal(res.total);
        } catch (err: unknown) {
            console.error("Failed to load rooms:", err);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        let isCancelled = false;
        adminApi
            .getRooms({
                page,
                limit,
                status: statusFilter !== "all" ? statusFilter : undefined,
            })
            .then((res) => {
                if (!isCancelled) {
                    setRooms(res.items);
                    setTotal(res.total);
                }
            })
            .catch((err: unknown) => {
                if (!isCancelled) {
                    console.error("Failed to load rooms:", err);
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
    }, [page, limit, statusFilter]);

    const handleRetry = async () => {
        setIsRetrying(true);
        setActionMsg(null);
        try {
            const res = await adminApi.retryPendingEvaluations();
            setActionMsg(`Đã xử lý: Thành công ${res.success_count} phòng, Lỗi ${res.failed_count} phòng.`);
            loadRooms();
            if (onRefreshParent) onRefreshParent();
        } catch (err: unknown) {
            const msg = getErrorMessage(err);
            setActionMsg(`Lỗi: ${msg}`);
        } finally {
            setIsRetrying(false);
        }
    };

    const renderStatusBadge = (status: AdminRecentRoomItem["status"]) => {
        switch (status) {
            case "waiting":
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                        Chờ bắt đầu
                    </span>
                );
            case "in_progress":
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                        Đang thi đấu
                    </span>
                );
            case "evaluating":
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-spin" />
                        Đang chấm AI
                    </span>
                );
            case "pending_evaluation":
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertTriangle className="w-3 h-3 text-rose-600" />
                        Chờ chấm bù
                    </span>
                );
            case "finished":
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Hoàn thành
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                        {status}
                    </span>
                );
        }
    };

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return (
        <div className="space-y-4">
            {/* Header & Filter Controls */}
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-500 flex items-center gap-1">
                        <Filter className="w-3.5 h-3.5" /> Lọc trạng thái:
                    </span>
                    <Dropdown
                        size="sm"
                        value={statusFilter}
                        options={[
                            { value: "all", label: "Tất cả trạng thái" },
                            { value: "in_progress", label: "Đang thi đấu" },
                            { value: "waiting", label: "Chờ bắt đầu" },
                            { value: "evaluating", label: "Đang chấm AI" },
                            { value: "pending_evaluation", label: "Chờ chấm bù" },
                            { value: "finished", label: "Hoàn thành" },
                        ]}
                        onChange={(next) => {
                            setStatusFilter(next);
                            setPage(1);
                        }}
                        ariaLabel="Lọc theo trạng thái"
                    />
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleRetry}
                        disabled={isRetrying}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                        title="Quét và chấm bù cho tất cả các phòng đang chờ"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? "animate-spin text-rose-600" : ""}`} />
                        <span>Chấm bù phòng chờ</span>
                    </button>
                </div>
            </div>

            {actionMsg && (
                <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold">
                    {actionMsg}
                </div>
            )}

            {/* Table */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                            <tr>
                                <th className="py-3.5 px-6">Mã phòng</th>
                                <th className="py-3.5 px-4">Tên phòng</th>
                                <th className="py-3.5 px-4">Trạng thái</th>
                                <th className="py-3.5 px-4">Số câu</th>
                                <th className="py-3.5 px-4">Người chơi</th>
                                <th className="py-3.5 px-4">Thời gian tạo</th>
                                <th className="py-3.5 px-6 text-right">Chi tiết lỗi AI</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={7} className="py-12 text-center text-gray-400">
                                        <div className="flex items-center justify-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                                            <span>Đang tải danh sách trận đấu...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : rooms.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="py-8 text-center text-gray-400">
                                        Không tìm thấy phòng thi đấu nào.
                                    </td>
                                </tr>
                            ) : (
                                rooms.map((room) => (
                                    <tr key={room.id} className="hover:bg-gray-50/70 transition-colors">
                                        <td className="py-3.5 px-6 font-mono font-bold text-gray-900">
                                            #{room.room_code}
                                        </td>
                                        <td className="py-3.5 px-4 font-medium text-gray-800 max-w-xs truncate">
                                            {room.name}
                                        </td>
                                        <td className="py-3.5 px-4">{renderStatusBadge(room.status)}</td>
                                        <td className="py-3.5 px-4 text-gray-600 font-medium">
                                            {room.sentence_count} câu
                                        </td>
                                        <td className="py-3.5 px-4 text-gray-600">
                                            <div className="flex items-center gap-1">
                                                <Users className="w-3.5 h-3.5 text-gray-400" />
                                                <span>{room.participant_count}</span>
                                            </div>
                                        </td>
                                        <td className="py-3.5 px-4 text-gray-500 text-[11px]">
                                            <div className="flex items-center gap-1">
                                                <Clock className="w-3 h-3 text-gray-400" />
                                                <span>
                                                    {room.created_at
                                                        ? new Date(room.created_at).toLocaleString("vi-VN", {
                                                            hour: "2-digit",
                                                            minute: "2-digit",
                                                            day: "2-digit",
                                                            month: "2-digit",
                                                        })
                                                        : "--"}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="py-3.5 px-6 text-right">
                                            {room.evaluation_error || room.status === "pending_evaluation" ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedErrorRoom(room)}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs transition-all cursor-pointer group"
                                                    title="Bấm để xem chi tiết lỗi và thử chấm lại"
                                                >
                                                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 group-hover:scale-110 transition-transform" />
                                                    <span>Xem lỗi chi tiết</span>
                                                </button>
                                            ) : room.status === "evaluating" ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedErrorRoom(room)}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 shadow-2xs transition-all cursor-pointer group"
                                                    title="Bấm để kích hoạt chấm lại nếu phòng bị kẹt"
                                                >
                                                    <RefreshCw className="w-3.5 h-3.5 text-indigo-600 group-hover:rotate-180 transition-transform" />
                                                    <span>Khôi phục / Chấm lại</span>
                                                </button>
                                            ) : (
                                                <span className="text-gray-400 text-[11px]">--</span>
                                            )}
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
                            Trang {page} / {totalPages} (Tổng số {total} phòng)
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

            {/* Error Detail & Single Room Retry Modal */}
            <AdminRoomErrorModal
                isOpen={Boolean(selectedErrorRoom)}
                room={selectedErrorRoom}
                onClose={() => setSelectedErrorRoom(null)}
                onRetrySuccess={() => {
                    loadRooms();
                    if (onRefreshParent) {
                        onRefreshParent();
                    }
                }}
            />
        </div>
    );
};
