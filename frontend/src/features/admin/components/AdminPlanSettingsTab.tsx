import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle, Loader2, RefreshCw, Save } from "lucide-react";
import { adminApi } from "../adminApi";
import type { PlanSettings } from "../types";
import { getErrorMessage } from "../../../lib/apiClient";

type PlanSettingsKey = keyof PlanSettings;
type PlanSettingsForm = Record<PlanSettingsKey, string>;

interface LimitRow {
    label: string;
    unit: string;
    free: PlanSettingsKey;
    pro: PlanSettingsKey | null;
}

const LIMIT_ROWS: LimitRow[] = [
    { label: "Trận battle", unit: "trận / ngày", free: "free_match_daily_limit", pro: null },
    { label: "Số người chơi trong phòng tự tạo", unit: "người", free: "room_free_max_players", pro: "room_pro_max_players" },
    { label: "Tạo đề bằng AI", unit: "lượt / ngày", free: "ai_exam_gen_free_daily_limit", pro: "ai_exam_gen_pro_daily_limit" },
    {
        label: "Chấm bài luyện Writing",
        unit: "lượt / ngày",
        free: "writing_practice_free_daily_limit",
        pro: "writing_practice_pro_daily_limit",
    },
    { label: "Thi thử Writing", unit: "đề / ngày", free: "writing_mock_free_daily_limit", pro: "writing_mock_pro_daily_limit" },
    {
        label: "Gợi ý khi viết (mỗi bài)",
        unit: "lượt / bài",
        free: "writing_draft_feedback_free_limit",
        pro: "writing_draft_feedback_pro_limit",
    },
    {
        label: "Gợi ý khi viết (mỗi ngày)",
        unit: "lượt / ngày",
        free: "writing_draft_feedback_free_daily_limit",
        pro: "writing_draft_feedback_pro_daily_limit",
    },
];

const PRICE_FIELDS: Array<{ key: PlanSettingsKey; label: string }> = [
    { key: "plan_price_pro_1m", label: "Gói PRO 1 tháng" },
    { key: "plan_price_pro_6m", label: "Gói PRO 6 tháng" },
    { key: "plan_price_pro_1y", label: "Gói PRO 1 năm" },
];

/**
 * Converts plan settings to editable string form values.
 *
 * @param settings - Stored plan settings
 * @returns Form values
 */
const toForm = (settings: PlanSettings): PlanSettingsForm =>
    Object.fromEntries(Object.entries(settings).map(([key, value]) => [key, String(value)])) as PlanSettingsForm;

/**
 * Parses form values into plan settings.
 *
 * @param form - Form values
 * @returns Plan settings
 * @throws Error when a value is not a non-negative integer
 */
const fromForm = (form: PlanSettingsForm): PlanSettings => {
    const entries = Object.entries(form).map(([key, value]) => {
        if (!/^\d+$/.test(value.trim())) {
            throw new Error("Mọi giá trị phải là số nguyên không âm.");
        }
        return [key, Number(value.trim())];
    });
    return Object.fromEntries(entries) as PlanSettings;
};

const INPUT_CLASS =
    "w-full h-9 px-3 border border-gray-200 rounded-lg text-sm font-semibold text-right tabular-nums outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

/**
 * Admin form for the Free/PRO usage limits and PRO plan prices stored in the database.
 */
export const AdminPlanSettingsTab: React.FC = () => {
    const [form, setForm] = useState<PlanSettingsForm | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

    const fetchSettings = useCallback(() => {
        adminApi
            .getPlanSettings()
            .then((data) => {
                setForm(toForm(data));
                setLoadError(null);
            })
            .catch((err: unknown) => setLoadError(getErrorMessage(err)))
            .finally(() => setIsLoading(false));
    }, []);

    useEffect(() => {
        fetchSettings();
    }, [fetchSettings]);

    const handleRetry = () => {
        setIsLoading(true);
        setLoadError(null);
        fetchSettings();
    };

    const updateField = (key: PlanSettingsKey, value: string) => {
        setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
        setFeedback(null);
    };

    const handleSave = async () => {
        if (!form) return;
        setFeedback(null);
        let payload: PlanSettings;
        try {
            payload = fromForm(form);
        } catch (err: unknown) {
            setFeedback({ type: "error", message: getErrorMessage(err) });
            return;
        }
        setIsSaving(true);
        try {
            setForm(toForm(await adminApi.updatePlanSettings(payload)));
            setFeedback({ type: "success", message: "Đã lưu. Hạn mức và giá mới được áp dụng ngay." });
        } catch (err: unknown) {
            setFeedback({ type: "error", message: getErrorMessage(err) });
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Đang tải cấu hình gói...</span>
            </div>
        );
    }

    if (loadError || !form) {
        return (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center justify-between gap-3">
                <span>Không tải được cấu hình gói: {loadError}</span>
                <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center gap-1 font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer shrink-0"
                >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Thử lại</span>
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-sm font-bold text-gray-900">Hạn mức Free / PRO</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                        Hạn mức theo ngày reset lúc 00:00 (UTC+7). Hạn mức PRO không được thấp hơn Free.
                    </p>
                </div>
                <div className="rounded-xl border border-gray-200 overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="bg-gray-50 text-xs text-gray-500 text-left">
                                <th className="px-4 py-2.5 font-semibold">Tính năng</th>
                                <th className="px-3 py-2.5 font-semibold w-36">Free</th>
                                <th className="px-3 py-2.5 font-semibold w-36">PRO</th>
                                <th className="px-3 py-2.5 font-semibold">Đơn vị</th>
                            </tr>
                        </thead>
                        <tbody>
                            {LIMIT_ROWS.map((row) => (
                                <tr key={row.free} className="border-t border-gray-100">
                                    <td className="px-4 py-2 font-semibold text-gray-700">{row.label}</td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="number"
                                            min={0}
                                            value={form[row.free]}
                                            onChange={(e) => updateField(row.free, e.target.value)}
                                            className={INPUT_CLASS}
                                            aria-label={`${row.label} - Free`}
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        {row.pro ? (
                                            <input
                                                type="number"
                                                min={0}
                                                value={form[row.pro]}
                                                onChange={(e) => row.pro && updateField(row.pro, e.target.value)}
                                                className={INPUT_CLASS}
                                                aria-label={`${row.label} - PRO`}
                                            />
                                        ) : (
                                            <span className="block text-right text-xs font-bold text-amber-700">
                                                Không giới hạn
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-3 py-2 text-xs text-gray-500">{row.unit}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-sm font-bold text-gray-900">Giá gói PRO (VNĐ)</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                        Giá gốc và % tiết kiệm của gói 6 tháng và 1 năm được tính theo giá gói 1 tháng.
                    </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {PRICE_FIELDS.map((field) => (
                        <label key={field.key} className="space-y-1.5">
                            <span className="block text-xs font-semibold text-gray-600">{field.label}</span>
                            <input
                                type="number"
                                min={0}
                                step={1000}
                                value={form[field.key]}
                                onChange={(e) => updateField(field.key, e.target.value)}
                                className={INPUT_CLASS}
                            />
                        </label>
                    ))}
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
                {feedback && (
                    <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${feedback.type === "success" ? "text-emerald-700" : "text-rose-600"}`}
                    >
                        {feedback.type === "success" ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                        {feedback.message}
                    </span>
                )}
                <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-60 cursor-pointer"
                >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    {isSaving ? "Đang lưu..." : "Lưu cấu hình"}
                </button>
            </div>
        </div>
    );
};
