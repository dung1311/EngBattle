import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, CheckCircle2, CircleDollarSign, XCircle, Loader2, RefreshCw } from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminAIStats, AdminAIStatsWindowDays, AdminAIUsageGroup } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";
import { Dropdown } from "../../../components/ui/Dropdown";
import { AI_ACTION_LABELS } from "../aiConstants";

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

const TIER_LABELS: Record<string, string> = {
    free: "Free",
    pro: "PRO",
    admin: "Admin",
    system: "Hệ thống (battle)",
};

const UNRECORDED_GROUP_LABEL = "Chưa ghi nhận (log cũ)";

/**
 * Formats a USD amount with cent fractions.
 *
 * @param value - Amount in USD
 * @returns Formatted amount
 */
const formatUsd = (value: number): string => `$${value.toFixed(4)}`;

/**
 * Formats an integer with Vietnamese digit grouping.
 *
 * @param value - Integer to format
 * @returns Formatted integer
 */
const formatCount = (value: number): string => value.toLocaleString("vi-VN");

interface UsageTableProps {
    title: string;
    groups: AdminAIUsageGroup[];
    labels: Record<string, string>;
    showCostPerUser: boolean;
}

/**
 * Table of AI calls, users, tokens and estimated cost per group.
 *
 * @param title - Table title
 * @param groups - Usage groups to list
 * @param labels - Display label of each group key
 * @param showCostPerUser - Whether to show the estimated cost per distinct user
 */
const UsageTable: React.FC<UsageTableProps> = ({ title, groups, labels, showCostPerUser }) => (
    <div className="rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-xs">
            <thead>
                <tr className="bg-gray-50 text-gray-500 text-left">
                    <th className="px-3.5 py-2.5 font-semibold">{title}</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Lượt gọi</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Người dùng</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Token vào</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Token ra</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Chi phí ước tính</th>
                    {showCostPerUser && <th className="px-3 py-2.5 font-semibold text-right">TB / người</th>}
                </tr>
            </thead>
            <tbody>
                {groups.length === 0 && (
                    <tr>
                        <td colSpan={showCostPerUser ? 7 : 6} className="px-3.5 py-4 text-center text-gray-400">
                            Chưa có lượt gọi AI trong khoảng thời gian này.
                        </td>
                    </tr>
                )}
                {groups.map((group) => (
                    <tr key={group.key ?? "unrecorded"} className="border-t border-gray-100 text-gray-700">
                        <td className="px-3.5 py-2 font-semibold">
                            {group.key === null ? UNRECORDED_GROUP_LABEL : labels[group.key]}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCount(group.calls)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCount(group.users)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCount(group.prompt_tokens)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                            {formatCount(group.output_tokens + group.thoughts_tokens)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-gray-900">
                            {formatUsd(group.estimated_cost_usd)}
                        </td>
                        {showCostPerUser && (
                            <td className="px-3 py-2 text-right tabular-nums">
                                {group.users > 0 ? formatUsd(group.estimated_cost_usd / group.users) : "—"}
                            </td>
                        )}
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

/**
 * System-wide Gemini API call statistics panel with a selectable time window: call counts, estimated cost, and
 * usage per user tier and per action.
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
                  value: formatCount(stats.total_calls),
                  icon: <Activity className="w-4 h-4" />,
                  iconClass: "bg-blue-50 text-blue-600",
              },
              {
                  key: "success",
                  label: "Thành công",
                  value: formatCount(stats.success_calls),
                  icon: <CheckCircle2 className="w-4 h-4" />,
                  iconClass: "bg-emerald-50 text-emerald-600",
              },
              {
                  key: "failed",
                  label: "Thất bại",
                  value: formatCount(stats.failed_calls),
                  icon: <XCircle className="w-4 h-4" />,
                  iconClass: "bg-rose-50 text-rose-600",
              },
              {
                  key: "cost",
                  label: "Chi phí ước tính",
                  value: formatUsd(stats.estimated_cost_usd),
                  icon: <CircleDollarSign className="w-4 h-4" />,
                  iconClass: "bg-amber-50 text-amber-600",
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
                <Dropdown
                    value={windowValue}
                    options={WINDOW_OPTIONS}
                    onChange={handleWindowChange}
                    align="right"
                    ariaLabel="Khoảng thời gian thống kê"
                />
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

                {!isLoading && !error && stats && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                                            {tile.value}
                                        </div>
                                    </div>
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tile.iconClass}`}>
                                        {tile.icon}
                                    </div>
                                </div>
                            ))}
                        </div>
                        <UsageTable title="Theo gói" groups={stats.by_tier} labels={TIER_LABELS} showCostPerUser />
                        <UsageTable title="Theo tác vụ" groups={stats.by_action} labels={AI_ACTION_LABELS} showCostPerUser={false} />
                        {stats.unpriced_models.length > 0 && (
                            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                Chưa có đơn giá cho model: <b>{stats.unpriced_models.join(", ")}</b>. Token của các model
                                này chưa được tính vào chi phí; thêm đơn giá trong tab Cấu hình AI.
                            </p>
                        )}
                        <p className="text-[11px] text-gray-400">
                            Chi phí ước tính theo bảng giá từng model trong tab Cấu hình AI (USD / 1 triệu token, token ra
                            gồm cả token suy nghĩ):{" "}
                            {Object.entries(stats.pricing)
                                .map(
                                    ([model, price]) =>
                                        `${model}: vào $${price.input_per_1m_usd}, cache $${price.cached_input_per_1m_usd}, ra $${price.output_per_1m_usd}`
                                )
                                .join("; ")}
                            .
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
};
