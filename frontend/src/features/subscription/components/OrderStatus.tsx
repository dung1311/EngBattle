import React, { useEffect, useRef, useState } from "react";
import { Clock, Receipt, X } from "lucide-react";
import type { UserOrderSummary } from "../types";

const HOVER_OPEN_DELAY_MS = 300;
const HOVER_CLOSE_DELAY_MS = 300;
const UNKNOWN_TRANSFER_TIME_LABEL = "Không rõ";

/**
 * Formats an ISO timestamp as Vietnamese date and time.
 *
 * @param iso - ISO 8601 timestamp
 * @returns Formatted "HH:mm dd/MM/yyyy" text
 */
const formatOrderDateTime = (iso: string): string =>
    new Date(iso).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    });

/**
 * Status badge and details (plan, amount, order code, transfer time) of an order waiting for approval.
 *
 * @param order - Order waiting for approval
 */
export const OrderStatusDetails: React.FC<{ order: UserOrderSummary }> = ({ order }) => {
    const rows: Array<{ label: string; value: string }> = [
        { label: "Gói đăng ký", value: `${order.plan_name} (${order.duration_days} ngày)` },
        { label: "Số tiền", value: `${order.amount.toLocaleString("vi-VN")} đ` },
        { label: "Mã đơn", value: order.order_code },
        {
            label: "Thời gian chuyển khoản",
            value: order.transfer_confirmed_at
                ? formatOrderDateTime(order.transfer_confirmed_at)
                : UNKNOWN_TRANSFER_TIME_LABEL,
        },
    ];
    return (
        <div className="space-y-3">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900">
                    <p className="font-bold">Đang chờ duyệt</p>
                    <p className="mt-0.5">Đơn hàng sẽ được kiểm tra và duyệt trong vòng 12h.</p>
                </div>
            </div>
            <dl className="space-y-2 text-xs">
                {rows.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-4">
                        <dt className="text-gray-500">{row.label}</dt>
                        <dd className="font-semibold text-gray-900 text-right">{row.value}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
};

interface OrderStatusModalProps {
    order: UserOrderSummary;
    onClose: () => void;
}

/**
 * Modal showing the status and details of an order waiting for approval.
 *
 * @param order - Order waiting for approval
 * @param onClose - Closes the modal
 */
export const OrderStatusModal: React.FC<OrderStatusModalProps> = ({ order, onClose }) => (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto" onClick={onClose}>
        <div className="min-h-full flex items-center justify-center p-4">
            <div
                className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-gray-100 p-5 space-y-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-gray-900 inline-flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-amber-600" />
                        Trạng thái đơn hàng
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100 cursor-pointer"
                        title="Đóng"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
                <OrderStatusDetails order={order} />
                <div className="flex justify-end">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-700 cursor-pointer"
                    >
                        Đóng
                    </button>
                </div>
            </div>
        </div>
    </div>
);

interface OrderStatusButtonProps {
    order: UserOrderSummary;
    onOpenDetails: () => void;
}

/**
 * Navbar button for an order waiting for approval: hovering shows the order details in a popover, clicking calls
 * onOpenDetails.
 *
 * @param order - Order waiting for approval
 * @param onOpenDetails - Opens the order status modal
 */
export const OrderStatusButton: React.FC<OrderStatusButtonProps> = ({ order, onOpenDetails }) => {
    const [isPopoverOpen, setIsPopoverOpen] = useState(false);
    const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearTimers = () => {
        if (openTimerRef.current) clearTimeout(openTimerRef.current);
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        openTimerRef.current = null;
        closeTimerRef.current = null;
    };

    useEffect(() => clearTimers, []);

    const handleMouseEnter = () => {
        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        if (!isPopoverOpen && !openTimerRef.current) {
            openTimerRef.current = setTimeout(() => {
                setIsPopoverOpen(true);
                openTimerRef.current = null;
            }, HOVER_OPEN_DELAY_MS);
        }
    };

    const handleMouseLeave = () => {
        if (openTimerRef.current) {
            clearTimeout(openTimerRef.current);
            openTimerRef.current = null;
        }
        closeTimerRef.current = setTimeout(() => {
            setIsPopoverOpen(false);
            closeTimerRef.current = null;
        }, HOVER_CLOSE_DELAY_MS);
    };

    return (
        <div className="relative hidden sm:block mr-1" onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
            <button
                type="button"
                onClick={() => {
                    clearTimers();
                    setIsPopoverOpen(false);
                    onOpenDetails();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 rounded-xl border border-amber-300 transition-colors cursor-pointer"
            >
                <Clock className="w-3.5 h-3.5" />
                <span>Xem trạng thái đơn hàng</span>
            </button>
            {isPopoverOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-gray-200 p-4 z-50 animate-slideDown">
                    <OrderStatusDetails order={order} />
                </div>
            )}
        </div>
    );
};
