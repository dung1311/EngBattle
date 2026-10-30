import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, CheckCircle2, XCircle, Loader2, RefreshCw } from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminAIStats, AdminAIStatsWindowDays } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

interface WindowOption {
    value: string;
    label: string;
    days: AdminAIStatsWindowDays | null;
}

const WINDOW_OPTIONS: WindowOption[] = [
    { value: "1", label: "24 giờ qua", days: 1 },
    { value: "7", label: "7 ngày", days: 7 },
    { value: "30", label: "30 ngày", days: 30 },
    { value: "all", label: "Tất cả", days: null },
];

const DEFAULT_WINDOW_VALUE = "7";

/**
 * System-wide Gemini API call statistics panel with a selectable time window.
 */
export const AdminAIUsageStats: React.FC = () => {
    const [windowValue, setWindowValue] = useState<string>(DEFAULT_WINDOW_VALUE);
    const [stats, setStats] = useState<AdminAIStats | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const latestRequestId = useRef(0);

    const fetchStats = useCallback((value: string) => {
        const option = WINDOW_OPTIONS.find((o) => o.value === value);
        if (!option) {
            throw new Error(`Unknown AI stats window "${value}".`);
        }
        const requestId = ++latestRequestId.current;
        adminApi
            .getAIStats(option.days)
            .then((data) => {
                if (requestId !== latestRequestId.current) return;
                setStats(data);
                setError(null);
            })
            .catch((err) => {
                if (requestId !== latestRequestId.current) return;
                setStats(null);
                setError(getErrorMessage(err));
            })
            .finally(() => {
                if (requestId === latestRequestId.current) {
                    setIsLoading(false);
                }
            });
    }, []);

    // Fetch statistics for the default window on mount
    useEffect(() => {
        fetchStats(DEFAULT_WINDOW_VALUE);
    }, [fetchStats]);

    const loadStats = (value: string) => {
        setIsLoading(true);
        setError(null);
        fetchStats(value);
    };

    const handleWindowChange = (value: string) => {
        setWindowValue(value);
        loadStats(value);
    };

    const tiles = stats
        ? [
              {
                  key: "total",
                  label: "Tổng lượt gọi",
                  value: stats.total_calls,
                  icon: <Activity className="w-4 h-4" />,
                  iconClass: "bg-blue-50 text-blue-600",
              },
              {
                  key: "success",
                  label: "Thành công",
                  value: stats.success_calls,
                  icon: <CheckCircle2 className="w-4 h-4" />,
                  iconClass: "bg-emerald-50 text-emerald-600",
              },
              {
                  key: "failed",
                  label: "Thất bại",
                  value: stats.failed_calls,
                  icon: <XCircle className="w-4 h-4" />,
                  iconClass: "bg-rose-50 text-rose-600",
              },
          ]
        : [];

    return (
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h3 className="text-sm font-bold text-gray-900">Lượt gọi AI</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                        Mỗi request gửi tới Gemini (kể cả retry) tính là một lượt.
                    </p>
                </div>
                <select
                    value={windowValue}
                    onChange={(e) => handleWindowChange(e.target.value)}
                    aria-label="Khoảng thời gian thống kê"
                    className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all bg-white cursor-pointer"
                >
                    {WINDOW_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>
            </div>

            <div className="mt-5">
                {isLoading && (
                    <div className="py-6 flex items-center justify-center gap-2 text-sm text-gray-500">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        <span>Đang tải thống kê AI...</span>
                    </div>
                )}

                {!isLoading && error && (
                    <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center justify-between gap-3">
                        <span>Không tải được thống kê AI: {error}</span>
                        <button
                            type="button"
                            onClick={() => loadStats(windowValue)}
                            className="inline-flex items-center gap-1 font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer shrink-0"
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Thử lại</span>
                        </button>
                    </div>
                )}

                {!isLoading && !error && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {tiles.map((tile) => (
                            <div
                                key={tile.key}
                                className="rounded-xl border border-gray-200 p-4 flex items-center justify-between"
                            >
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                        {tile.label}
                                    </span>
                                    <div className="mt-1 text-2xl font-extrabold text-gray-900 tracking-tight">
                                        {tile.value.toLocaleString("vi-VN")}
                                    </div>
                                </div>
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tile.iconClass}`}>
                                    {tile.icon}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
