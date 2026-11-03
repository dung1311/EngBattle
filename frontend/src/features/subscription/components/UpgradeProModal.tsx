import React, { useState, useEffect, useCallback, useRef } from "react";
import {
    Crown,
    Check,
    Copy,
    AlertCircle,
    Clock,
    ArrowLeft,
    ArrowRight,
    X,
    Minus,
    CheckCircle2,
    QrCode,
    RefreshCw,
    Eye,
} from "lucide-react";
import type { User } from "../../../types/user";
import type { PaymentPlan, PaymentOrder, PaymentOrderStatus, TierComparisonRow, UserOrderSummary } from "../types";
import { paymentApi } from "../api/paymentApi";
import { getErrorMessage } from "../../../lib/apiClient";

const ORDER_STATUS_POLL_INTERVAL_MS = 5000;

interface UpgradeProModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User | null;
    onUpgradeSuccess?: (updatedUser?: User) => void;
    rejectedOrder: UserOrderSummary | null;
    onOrdersChanged: () => void;
}

interface UpgradeProModalDialogProps {
    onClose: () => void;
    currentUser: User | null;
    onUpgradeSuccess?: (updatedUser?: User) => void;
    rejectedOrder: UserOrderSummary | null;
    onOrdersChanged: () => void;
}

const UpgradeProModalDialog: React.FC<UpgradeProModalDialogProps> = ({
    onClose,
    currentUser,
    onUpgradeSuccess,
    rejectedOrder,
    onOrdersChanged,
}) => {
    const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
    const [isAcknowledging, setIsAcknowledging] = useState(false);
    const [plans, setPlans] = useState<PaymentPlan[]>([]);
    const [comparison, setComparison] = useState<TierComparisonRow[]>([]);
    const [isLoadingPlans, setIsLoadingPlans] = useState<boolean>(true);
    const [plansError, setPlansError] = useState<string | null>(null);
    const [selectedPlanId, setSelectedPlanId] = useState<string>("");
    const [order, setOrder] = useState<PaymentOrder | null>(null);
    const [isCreatingOrder, setIsCreatingOrder] = useState<boolean>(false);
    const [isConfirming, setIsConfirming] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const [remainingSeconds, setRemainingSeconds] = useState<number>(900);
    const [isQrRevealed, setIsQrRevealed] = useState<boolean>(false);
    const [confirmCountdown, setConfirmCountdown] = useState<number>(0);
    const [isOrderCompleted, setIsOrderCompleted] = useState<boolean>(false);
    const onUpgradeSuccessRef = useRef(onUpgradeSuccess);

    // Keep the latest upgrade success callback available to the status poller
    useEffect(() => {
        onUpgradeSuccessRef.current = onUpgradeSuccess;
    }, [onUpgradeSuccess]);

    /**
     * Loads the plans and the Free vs PRO comparison, selecting the popular plan by default.
     *
     * @param isCancelled - Returns true when the result must be discarded
     */
    const loadPlans = useCallback((isCancelled: () => boolean) => {
        Promise.all([paymentApi.getPlans(), paymentApi.getTierComparison()])
            .then(([planData, comparisonData]) => {
                if (isCancelled()) return;
                setPlans(planData);
                setComparison(comparisonData);
                if (planData.length > 0) {
                    const popular = planData.find((p) => p.is_popular);
                    setSelectedPlanId(popular ? popular.id : planData[0].id);
                }
            })
            .catch((err) => {
                if (!isCancelled()) setPlansError(getErrorMessage(err));
            })
            .finally(() => {
                if (!isCancelled()) setIsLoadingPlans(false);
            });
    }, []);

    const handleRetryFetch = () => {
        setIsLoadingPlans(true);
        setPlansError(null);
        loadPlans(() => false);
    };

    useEffect(() => {
        let isCancelled = false;
        loadPlans(() => isCancelled);
        return () => {
            isCancelled = true;
        };
    }, [loadPlans]);

    useEffect(() => {
        if (step !== 3 || !order) return;

        const timer = setInterval(() => {
            setRemainingSeconds((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [step, order]);

    // Poll the order status until it is completed, then show the activated state and notify the parent once
    useEffect(() => {
        if (!order || isOrderCompleted || (step !== 3 && step !== 4)) return;

        const timer = setInterval(async () => {
            try {
                const statusRes: PaymentOrderStatus = await paymentApi.getOrderStatus(order.order_code);
                if (statusRes.status === "completed") {
                    clearInterval(timer);
                    setIsOrderCompleted(true);
                    setStep(4);
                    onUpgradeSuccessRef.current?.();
                }
            } catch {
                // Ignore transient polling network errors
            }
        }, ORDER_STATUS_POLL_INTERVAL_MS);

        return () => clearInterval(timer);
    }, [order, step, isOrderCompleted]);

    useEffect(() => {
        if (confirmCountdown <= 0) return;
        const timer = setTimeout(() => {
            setConfirmCountdown((prev) => prev - 1);
        }, 1000);
        return () => clearTimeout(timer);
    }, [confirmCountdown]);

    const handleRevealQr = () => {
        setIsQrRevealed(true);
        setConfirmCountdown(3);
    };

    const handleCopy = async (field: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedField(field);
            setTimeout(() => {
                setCopiedField(null);
            }, 2000);
        } catch {
            // Write text to clipboard failed
        }
    };

    const handleCreateOrder = async () => {
        if (!selectedPlanId) return;
        setIsCreatingOrder(true);
        setErrorMessage(null);
        try {
            const newOrder = await paymentApi.createOrder(selectedPlanId);
            const expiresAtMs = new Date(newOrder.expires_at).getTime();
            const nowMs = Date.now();
            const diffSeconds = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
            setRemainingSeconds(diffSeconds > 0 ? diffSeconds : 900);
            setIsQrRevealed(false);
            setConfirmCountdown(0);
            setOrder(newOrder);
            setStep(3);
        } catch (err) {
            setErrorMessage(getErrorMessage(err));
        } finally {
            setIsCreatingOrder(false);
        }
    };

    const handleConfirmTransfer = async () => {
        if (!order) return;
        setIsConfirming(true);
        setErrorMessage(null);
        try {
            await paymentApi.confirmTransfer(order.order_code);
            setStep(4);
            onOrdersChanged();
        } catch (err) {
            setErrorMessage(getErrorMessage(err));
        } finally {
            setIsConfirming(false);
        }
    };

    const handleAcknowledgeRejection = async () => {
        if (!rejectedOrder) return;
        setIsAcknowledging(true);
        setErrorMessage(null);
        try {
            await paymentApi.acknowledgeRejection(rejectedOrder.order_code);
            onOrdersChanged();
        } catch (err) {
            setErrorMessage(getErrorMessage(err));
        } finally {
            setIsAcknowledging(false);
        }
    };

    const formatSeconds = (sec: number) => {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    };

    const selectedPlan = plans.find((p) => p.id === selectedPlanId) || plans[0] || null;

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
            <div className="min-h-full flex items-center justify-center p-4">
                <div
                    className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden my-6 transition-all"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header Banner */}
                    <div className="relative px-6 py-5 bg-linear-to-r from-amber-500 via-amber-400 to-yellow-500 text-amber-950 flex items-center justify-between shadow-xs">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner border border-white/40">
                                <Crown className="w-5 h-5 text-amber-950 fill-amber-950" />
                            </div>
                            <div>
                                <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2 text-amber-950">
                                    <span>Nâng Cấp Gói EngBattle PRO</span>
                                </h2>
                                <p className="text-xs font-semibold text-amber-900/90">
                                    Mở khóa sức mạnh AI
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="text-amber-950/70 hover:text-amber-950 p-1.5 rounded-xl hover:bg-white/20 transition-colors cursor-pointer"
                            title="Đóng"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Body Content by Step */}
                    <div className="p-6">
                        {/* Error Notice */}
                        {errorMessage && (
                            <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded-2xl flex items-center gap-2.5">
                                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                                <span>{errorMessage}</span>
                            </div>
                        )}

                        {/* STEP 1: PRO FEATURES */}
                        {step === 1 && (
                            <div className="space-y-6">
                                {/* Rejected Order Notice */}
                                {rejectedOrder && (
                                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start justify-between gap-3">
                                        <div className="flex items-start gap-2.5 text-xs text-rose-800">
                                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                            <div>
                                                <p className="font-bold">
                                                    Đơn {rejectedOrder.order_code} ({rejectedOrder.plan_name}) đã bị từ chối.
                                                </p>
                                                <p className="mt-0.5">
                                                    Nếu bạn đã chuyển khoản, vui lòng liên hệ hỗ trợ kèm mã đơn để được kiểm tra.
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => void handleAcknowledgeRejection()}
                                            disabled={isAcknowledging}
                                            className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                                        >
                                            Đã hiểu
                                        </button>
                                    </div>
                                )}

                                {/* Free vs PRO Comparison */}
                                {!isLoadingPlans && comparison.length > 0 && (
                                    <div className="rounded-2xl border border-gray-200 overflow-hidden">
                                        <table className="w-full text-xs">
                                            <thead>
                                                <tr className="bg-gray-50 text-gray-500">
                                                    <th className="px-3.5 py-2.5 text-left font-semibold">Tính năng</th>
                                                    <th className="px-3 py-2.5 text-center font-semibold w-24">Free</th>
                                                    <th className="px-3 py-2.5 text-center font-bold w-32 bg-amber-50 text-amber-800">
                                                        <span className="inline-flex items-center gap-1">
                                                            <Crown className="w-3.5 h-3.5" /> PRO
                                                        </span>
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {comparison.map((row) => (
                                                    <tr key={row.key} className="border-t border-gray-100">
                                                        <td className="px-3.5 py-2 font-semibold text-gray-700">{row.label}</td>
                                                        <td className="px-3 py-2 text-center text-gray-500">
                                                            {row.free ?? <Minus className="w-3.5 h-3.5 mx-auto text-gray-300" />}
                                                        </td>
                                                        <td className="px-3 py-2 text-center font-bold text-amber-700 bg-amber-50/40">
                                                            {row.pro ?? <Minus className="w-3.5 h-3.5 mx-auto text-gray-300" />}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {/* Loading State */}
                                {isLoadingPlans && (
                                    <div className="py-12 flex flex-col items-center justify-center gap-3">
                                        <RefreshCw className="w-8 h-8 text-amber-500 animate-spin" />
                                        <p className="text-xs text-gray-500 font-medium">
                                            Đang tải danh sách gói dịch vụ...
                                        </p>
                                    </div>
                                )}

                                {/* Plans Error Banner with Retry */}
                                {!isLoadingPlans && plansError && plans.length === 0 && (
                                    <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-3">
                                        <AlertCircle className="w-6 h-6 text-rose-600 mx-auto" />
                                        <p className="text-xs font-semibold text-rose-700">{plansError}</p>
                                        <button
                                            type="button"
                                            onClick={handleRetryFetch}
                                            className="px-4 py-2 text-xs font-bold text-rose-700 bg-white border border-rose-300 rounded-xl hover:bg-rose-100 transition-colors cursor-pointer"
                                        >
                                            Thử lại
                                        </button>
                                    </div>
                                )}

                                <div className="flex items-center justify-between pt-2">
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="px-4 py-2.5 text-xs font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
                                    >
                                        Để sau
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isLoadingPlans || plans.length === 0}
                                        onClick={() => setStep(2)}
                                        className="px-6 py-3 bg-linear-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-amber-950 font-black text-sm rounded-2xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-60"
                                    >
                                        <Crown className="w-4 h-4" />
                                        <span>Nâng cấp PRO</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* STEP 2: SELECT PLAN */}
                        {step === 2 && (
                            <div className="space-y-6">
                                {/* Plan Cards */}
                                {plans.length > 0 && (
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                                        {plans.map((p) => {
                                            const isSelected = p.id === selectedPlanId;
                                            return (
                                                <div
                                                    key={p.id}
                                                    onClick={() => setSelectedPlanId(p.id)}
                                                    className={`relative p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${isSelected
                                                        ? "border-amber-500 bg-amber-50/40 shadow-md ring-2 ring-amber-400/20"
                                                        : "border-gray-200 bg-white hover:border-amber-300 hover:bg-gray-50/50"
                                                        }`}
                                                >
                                                    {/* Badge for Popular or Best Value */}
                                                    {p.is_popular && (
                                                        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-linear-to-r from-amber-500 to-yellow-500 text-white text-[9px] font-extrabold uppercase tracking-wider shadow-xs">
                                                            Phổ Biến Nhất
                                                        </div>
                                                    )}
                                                    {p.is_best_value && (
                                                        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-linear-to-r from-emerald-500 to-teal-500 text-white text-[9px] font-extrabold uppercase tracking-wider shadow-xs">
                                                            Tiết Kiệm Nhất
                                                        </div>
                                                    )}

                                                    <div>
                                                        <div className="flex items-center justify-between">
                                                            <span className="font-extrabold text-sm text-gray-900">
                                                                {p.name}
                                                            </span>
                                                            <div
                                                                className={`w-4 h-4 rounded-full border flex items-center justify-center ${isSelected
                                                                    ? "border-amber-600 bg-amber-500 text-white"
                                                                    : "border-gray-300"
                                                                    }`}
                                                            >
                                                                {isSelected && <Check className="w-3 h-3 stroke-3" />}
                                                            </div>
                                                        </div>

                                                        <div className="mt-3">
                                                            <div className="flex items-baseline gap-1.5">
                                                                <span className="text-2xl font-black text-gray-900">
                                                                    {(p.price / 1000).toFixed(0)}k
                                                                </span>
                                                                <span className="text-xs font-semibold text-gray-500">
                                                                    đ
                                                                </span>
                                                                {p.original_price > p.price && (
                                                                    <span className="text-xs text-gray-400 line-through">
                                                                        {(p.original_price / 1000).toFixed(0)}k
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
                                                            {p.features.slice(0, 3).map((f, i) => (
                                                                <div
                                                                    key={i}
                                                                    className="flex items-start gap-1.5 text-[11px] text-gray-600"
                                                                >
                                                                    <Check className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                                                                    <span className="line-clamp-2">{f}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    <div className="mt-4 pt-2">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setSelectedPlanId(p.id);
                                                            }}
                                                            className={`w-full py-1.5 text-xs font-bold rounded-xl transition-colors cursor-pointer ${isSelected
                                                                ? "bg-amber-500 text-white"
                                                                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                                                }`}
                                                        >
                                                            {isSelected ? "Đang chọn" : "Chọn gói này"}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {/* Continue Button */}
                                <div className="flex items-center justify-between pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setStep(1)}
                                        className="px-4 py-2.5 text-xs font-semibold text-gray-600 hover:text-gray-900 flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <ArrowLeft className="w-4 h-4" />
                                        <span>Xem quyền lợi</span>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isCreatingOrder || !selectedPlan}
                                        onClick={handleCreateOrder}
                                        className="px-6 py-3 bg-linear-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-amber-950 font-black text-sm rounded-2xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-60"
                                    >
                                        {isCreatingOrder ? (
                                            <>
                                                <RefreshCw className="w-4 h-4 animate-spin" />
                                                <span>Đang tạo mã...</span>
                                            </>
                                        ) : (
                                            <>
                                                <span>
                                                    Thanh toán {selectedPlan ? `${selectedPlan.price.toLocaleString("vi-VN")} đ` : ""}
                                                </span>
                                                <ArrowRight className="w-4 h-4" />
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* STEP 3: VIETQR PAYMENT SCAN & CONFIRMATION */}
                        {step === 3 && order && (
                            <div className="space-y-5">
                                {/* Top reminder banner */}
                                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                                        <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                                        <span>Đơn hàng hết hạn sau:</span>
                                        <span className="font-mono font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">
                                            {formatSeconds(remainingSeconds)}
                                        </span>
                                    </div>
                                    <span className="text-[11px] font-bold text-gray-500">
                                        Mã đơn: <span className="font-mono text-gray-800">{order.order_code}</span>
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                                    {/* Left: VietQR Image */}
                                    <div className="md:col-span-5 flex flex-col items-center justify-center p-4 bg-gray-50 rounded-2xl border border-gray-200">
                                        <div className="relative w-48 h-48 sm:w-52 sm:h-52 bg-white rounded-xl shadow-xs border border-gray-200 p-2 flex items-center justify-center overflow-hidden">
                                            {order.qr_data_url ? (
                                                <>
                                                    <img
                                                        src={order.qr_data_url}
                                                        alt="Mã VietQR EngBattle"
                                                        className={`w-full h-full object-contain transition-all duration-300 ${!isQrRevealed ? "blur-md select-none pointer-events-none scale-105" : ""}`}
                                                    />
                                                    {!isQrRevealed && (
                                                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-900/30 backdrop-blur-xs p-3 rounded-xl text-center">
                                                            <div className="p-2.5 bg-amber-50/95 border border-amber-300 text-amber-950 rounded-xl shadow-md mb-2.5 text-[11px] font-semibold leading-relaxed">
                                                                Chuyển khoản xong bạn hãy ấn{" "}
                                                                <span className="font-extrabold underline decoration-amber-600">
                                                                    "Tôi đã chuyển khoản"
                                                                </span>{" "}
                                                                để admin kích hoạt nhé.
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={handleRevealQr}
                                                                className="px-4 py-2 bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                                                            >
                                                                <Eye className="w-4 h-4" />
                                                                <span>Hiện mã QR</span>
                                                            </button>
                                                        </div>
                                                    )}
                                                </>
                                            ) : (
                                                <div className="text-center p-4">
                                                    <QrCode className="w-12 h-12 mx-auto text-gray-400 mb-2" />
                                                    <p className="text-xs text-gray-500 font-medium">
                                                        Đang tải mã QR...
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                        <div className="text-[11px] font-semibold text-gray-500 mt-2 flex items-center gap-1">
                                            <QrCode className="w-3.5 h-3.5 text-blue-600" />
                                            <span>Mở app ngân hàng quét QR tự động</span>
                                        </div>
                                    </div>

                                    {/* Right: Bank Account Details with Copy Buttons */}
                                    <div className="md:col-span-7 space-y-2.5">
                                        {/* Bank Name */}
                                        <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-200 flex items-center justify-between">
                                            <div>
                                                <div className="text-[10px] uppercase font-bold text-gray-400">
                                                    Ngân hàng thụ hưởng
                                                </div>
                                                <div className="text-xs font-bold text-gray-800">
                                                    {order.bank_name}
                                                </div>
                                            </div>
                                            <span className="text-[10px] font-mono px-2 py-0.5 bg-gray-200/70 rounded text-gray-600 font-bold">
                                                BIN: {order.bank_bin}
                                            </span>
                                        </div>

                                        {/* Account Number */}
                                        <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-200 flex items-center justify-between">
                                            <div>
                                                <div className="text-[10px] uppercase font-bold text-gray-400">
                                                    Số tài khoản
                                                </div>
                                                <div className="text-sm font-mono font-black text-gray-900 tracking-wider">
                                                    {order.bank_account_no}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy("account_no", order.bank_account_no)}
                                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-gray-300 hover:bg-gray-100 flex items-center gap-1 text-gray-700 cursor-pointer transition-colors shadow-2xs"
                                            >
                                                {copiedField === "account_no" ? (
                                                    <>
                                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span className="text-emerald-700">Đã chép</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy className="w-3.5 h-3.5" />
                                                        <span>Sao chép</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>

                                        {/* Account Name */}
                                        <div className="p-2.5 bg-gray-50/80 rounded-xl border border-gray-200 flex items-center justify-between">
                                            <div>
                                                <div className="text-[10px] uppercase font-bold text-gray-400">
                                                    Chủ tài khoản
                                                </div>
                                                <div className="text-xs font-bold text-gray-900 uppercase">
                                                    {order.bank_account_name}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Amount */}
                                        <div className="p-2.5 bg-amber-50/60 rounded-xl border border-amber-200/80 flex items-center justify-between">
                                            <div>
                                                <div className="text-[10px] uppercase font-bold text-amber-800">
                                                    Số tiền cần thanh toán
                                                </div>
                                                <div className="text-base font-black text-amber-700">
                                                    {order.amount.toLocaleString("vi-VN")} đ
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy("amount", order.amount.toString())}
                                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-amber-300 hover:bg-amber-100/50 flex items-center gap-1 text-amber-900 cursor-pointer transition-colors shadow-2xs"
                                            >
                                                {copiedField === "amount" ? (
                                                    <>
                                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span className="text-emerald-700">Đã chép</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy className="w-3.5 h-3.5" />
                                                        <span>Sao chép</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>

                                        {/* Transfer Content */}
                                        <div className="p-2.5 bg-blue-50/60 rounded-xl border border-blue-200/80 flex items-center justify-between">
                                            <div className="min-w-0 pr-2">
                                                <div className="text-[10px] uppercase font-bold text-blue-800 flex items-center gap-1">
                                                    <span>Nội dung chuyển khoản (Bắt buộc)</span>
                                                </div>
                                                <div className="text-sm font-mono font-black text-blue-900 truncate">
                                                    {order.transfer_content}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy("transfer_content", order.transfer_content)}
                                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-white border border-blue-300 hover:bg-blue-100/50 flex items-center gap-1 text-blue-900 cursor-pointer transition-colors shrink-0 shadow-2xs"
                                            >
                                                {copiedField === "transfer_content" ? (
                                                    <>
                                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span className="text-emerald-700">Đã chép</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Copy className="w-3.5 h-3.5" />
                                                        <span>Sao chép</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* Warning Note */}
                                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
                                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                    <div>
                                        <span className="font-bold text-slate-800">Lưu ý quan trọng:</span> Quý khách vui lòng
                                        giữ nguyên nội dung chuyển khoản{" "}
                                        <span className="font-mono font-bold text-blue-700">{order.transfer_content}</span> để hệ thống
                                        đối soát duyệt tài khoản nhanh nhất.
                                    </div>
                                </div>

                                {/* Action Buttons */}
                                <div className="flex items-center justify-between pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setStep(2)}
                                        className="px-4 py-2.5 text-xs font-semibold text-gray-600 hover:text-gray-900 flex items-center gap-1.5 cursor-pointer"
                                    >
                                        <ArrowLeft className="w-4 h-4" />
                                        <span>Chọn gói khác</span>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isConfirming || !isQrRevealed || confirmCountdown > 0}
                                        onClick={handleConfirmTransfer}
                                        className="px-6 py-3 bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-sm rounded-2xl flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isConfirming ? (
                                            <>
                                                <RefreshCw className="w-4 h-4 animate-spin" />
                                                <span>Đang ghi nhận...</span>
                                            </>
                                        ) : !isQrRevealed ? (
                                            <>
                                                <CheckCircle2 className="w-4 h-4" />
                                                <span>Tôi đã chuyển khoản</span>
                                            </>
                                        ) : confirmCountdown > 0 ? (
                                            <>
                                                <Clock className="w-4 h-4 animate-pulse" />
                                                <span>Tôi đã chuyển khoản ({confirmCountdown}s)</span>
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle2 className="w-4 h-4" />
                                                <span>Tôi đã chuyển khoản</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* STEP 4: CONFIRMATION & WAITING APPROVAL VIEW */}
                        {step === 4 && order && (
                            <div className="py-4 px-2 space-y-6 text-center">
                                <div className="w-20 h-20 mx-auto rounded-3xl bg-amber-100 flex items-center justify-center text-4xl shadow-inner border border-amber-200 animate-bounce">
                                    🙏
                                </div>

                                <div className="space-y-2 max-w-lg mx-auto">
                                    <h3 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                                        Cảm ơn bạn đã ủng hộ EngBattle!
                                    </h3>

                                    {isOrderCompleted ? (
                                        <div className="p-4 rounded-2xl bg-emerald-50/90 border border-emerald-200/90 text-sm font-semibold text-emerald-900 leading-relaxed shadow-xs">
                                            Đơn hàng đã được duyệt. Tài khoản của bạn đã được nâng cấp lên PRO.
                                        </div>
                                    ) : (
                                        <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200/90 text-sm font-semibold text-amber-900 leading-relaxed shadow-xs">
                                            Đơn hàng của bạn sẽ được kiểm tra và duyệt trong vòng{" "}
                                            <span className="font-extrabold text-amber-950 underline decoration-amber-500">
                                                12h
                                            </span>
                                            .
                                        </div>
                                    )}
                                </div>

                                {/* Order Recap Card */}
                                <div className="max-w-md mx-auto p-4 bg-gray-50 rounded-2xl border border-gray-200 text-left space-y-2">
                                    <div className="flex items-center justify-between text-xs py-1 border-b border-gray-200">
                                        <span className="text-gray-500">Mã đơn hàng:</span>
                                        <span className="font-mono font-bold text-gray-900">{order.order_code}</span>
                                    </div>
                                    {currentUser && (
                                        <div className="flex items-center justify-between text-xs py-1 border-b border-gray-200">
                                            <span className="text-gray-500">Tài khoản nâng cấp:</span>
                                            <span className="font-semibold text-gray-900">{currentUser.email}</span>
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between text-xs py-1 border-b border-gray-200">
                                        <span className="text-gray-500">Gói đăng ký:</span>
                                        <span className="font-bold text-gray-900">{order.plan_name}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs py-1 border-b border-gray-200">
                                        <span className="text-gray-500">Số tiền:</span>
                                        <span className="font-black text-emerald-600">
                                            {order.amount.toLocaleString("vi-VN")} đ
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs py-1">
                                        <span className="text-gray-500">Trạng thái:</span>
                                        {isOrderCompleted ? (
                                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] flex items-center gap-1">
                                                <CheckCircle2 className="w-3 h-3" />
                                                <span>Đã kích hoạt PRO</span>
                                            </span>
                                        ) : (
                                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px] flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                <span>Đang chờ Admin duyệt</span>
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Done Button */}
                                <div className="pt-2">
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="px-8 py-3 bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-sm rounded-2xl shadow-md hover:shadow-lg transition-all cursor-pointer"
                                    >
                                        Đã hiểu, quay lại EngBattle
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export const UpgradeProModal: React.FC<UpgradeProModalProps> = ({
    isOpen,
    onClose,
    currentUser,
    onUpgradeSuccess,
    rejectedOrder,
    onOrdersChanged,
}) => {
    if (!isOpen) return null;

    return (
        <UpgradeProModalDialog
            onClose={onClose}
            currentUser={currentUser}
            onUpgradeSuccess={onUpgradeSuccess}
            rejectedOrder={rejectedOrder}
            onOrdersChanged={onOrdersChanged}
        />
    );
};
