import React, { useState, useEffect } from "react";
import { Key, Save, Cpu, RefreshCw, AlertCircle, CheckCircle, ShieldAlert, Trash2 } from "lucide-react";
import { adminApi } from "../adminApi";
import type { AdminAISettings, AIActionType, AIThinkingLevel } from "../types";
import { fromModelPriceRows, toModelPriceRows, type ModelPriceRow } from "../aiPricing";
import { AIActionModelsSection, AIModelPricingSection } from "./AdminAIModelSections";
import { getErrorMessage } from "../../../lib/apiClient";
import { useConfirmDialog } from "../../../components/ui/confirmDialogContext";

interface AdminAISettingsTabProps {
    pendingRoomsCount: number;
    onSettingsUpdated: () => void;
    onPendingRetried: () => void;
}

export const AdminAISettingsTab: React.FC<AdminAISettingsTabProps> = ({
    pendingRoomsCount,
    onSettingsUpdated,
    onPendingRetried,
}) => {
    const { confirm } = useConfirmDialog();
    const [settings, setSettings] = useState<AdminAISettings | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isRetrying, setIsRetrying] = useState(false);

    // Form inputs
    const [keysInput, setKeysInput] = useState("");
    const [temperatureEval, setTemperatureEval] = useState(0.2);
    const [temperatureGen, setTemperatureGen] = useState(0.7);
    const [cooldownSeconds, setCooldownSeconds] = useState(60);
    const [thinkingLevels, setThinkingLevels] = useState<Record<AIActionType, AIThinkingLevel> | null>(null);
    const [models, setModels] = useState<Record<AIActionType, string> | null>(null);
    const [priceRows, setPriceRows] = useState<ModelPriceRow[]>([]);
    const [nextPriceRowId, setNextPriceRowId] = useState(0);

    // Notifications
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
    const [retryResult, setRetryResult] = useState<string | null>(null);
    const [deletingKeyIndex, setDeletingKeyIndex] = useState<number | null>(null);

    const handleDeleteKey = async (index: number) => {
        const confirmed = await confirm({
            title: "Xóa API Key?",
            message: `API Key #${index + 1} sẽ bị xóa khỏi danh sách.`,
            confirmText: "Xóa key",
            tone: "danger",
        });
        if (!confirmed) return;
        setDeletingKeyIndex(index);
        setFeedback(null);
        try {
            const updated = await adminApi.deleteAIKey(index);
            setSettings(updated);
            setFeedback({
                type: "success",
                message: `Đã xóa Key #${index + 1} thành công. Hệ thống còn lại ${updated.key_count} keys.`,
            });
            onSettingsUpdated();
        } catch (err: unknown) {
            setFeedback({ type: "error", message: getErrorMessage(err) });
        } finally {
            setDeletingKeyIndex(null);
        }
    };


    useEffect(() => {
        let isCancelled = false;
        adminApi
            .getAISettings()
            .then((data) => {
                if (!isCancelled) {
                    setSettings(data);
                    setTemperatureEval(data.temperature_eval ?? 0.2);
                    setTemperatureGen(data.temperature_gen ?? 0.7);
                    setCooldownSeconds(data.cooldown_seconds ?? 60);
                    setThinkingLevels(data.thinking_levels);
                    setModels(data.models);
                    const rows = toModelPriceRows(data.model_pricing);
                    setPriceRows(rows);
                    setNextPriceRowId(rows.length);
                }
            })
            .catch((err: unknown) => {
                if (!isCancelled) {
                    setFeedback({ type: "error", message: getErrorMessage(err) });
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
    }, []);

    const handleSaveSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setFeedback(null);

        try {
            const modelPricing = fromModelPriceRows(priceRows);
            // Process keys if input is provided
            let keysPayload: string[] | undefined = undefined;
            if (keysInput.trim()) {
                keysPayload = keysInput
                    .split(/[\n,]+/)
                    .map((k) => k.trim())
                    .filter(Boolean);
            }

            const updated = await adminApi.updateAISettings({
                models: models ?? undefined,
                model_pricing: modelPricing,
                api_keys: keysPayload,
                temperature_eval: Number(temperatureEval),
                temperature_gen: Number(temperatureGen),
                cooldown_seconds: Number(cooldownSeconds),
                thinking_levels: thinkingLevels ?? undefined,
            });

            setSettings(updated);
            setThinkingLevels(updated.thinking_levels);
            setModels(updated.models);
            const rows = toModelPriceRows(updated.model_pricing);
            setPriceRows(rows);
            setNextPriceRowId(rows.length);
            setKeysInput("");
            setFeedback({
                type: "success",
                message: `Cập nhật thành công! Hệ thống đang có ${updated.key_count} keys hoạt động.`,
            });
            onSettingsUpdated();
        } catch (err: unknown) {
            setFeedback({ type: "error", message: getErrorMessage(err) });
        } finally {
            setIsSaving(false);
        }
    };

    const handleRetryPending = async () => {
        setIsRetrying(true);
        setRetryResult(null);
        try {
            const res = await adminApi.retryPendingEvaluations();
            setRetryResult(
                `Đã xử lý: Thành công ${res.success_count}/${res.total_pending} phòng. Thất bại: ${res.failed_count}.`
            );
            onPendingRetried();
        } catch (err: unknown) {
            const errorMsg = getErrorMessage(err);
            setRetryResult(`Lỗi: ${errorMsg}`);
        } finally {
            setIsRetrying(false);
        }
    };

    if (isLoading) {
        return (
            <div className="bg-white rounded-xl border border-gray-200 p-8 shadow-xs flex items-center justify-center">
                <div className="flex items-center gap-2 text-gray-500 text-sm">
                    <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                    <span>Đang tải cấu hình AI...</span>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Feedback alert */}
            {feedback && (
                <div
                    className={`p-4 rounded-xl text-sm flex items-start gap-3 border shadow-xs ${
                        feedback.type === "success"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-rose-50 text-rose-800 border-rose-200"
                    }`}
                >
                    {feedback.type === "success" ? (
                        <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                        <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span className="font-medium">{feedback.message}</span>
                </div>
            )}

            {/* Pending evaluations recovery card */}
            {pendingRoomsCount > 0 && (
                <div className="bg-rose-50/80 border border-rose-200 rounded-xl p-5 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="p-2 rounded-lg bg-rose-100 text-rose-700 shrink-0">
                                <ShieldAlert className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-rose-900">
                                    Có {pendingRoomsCount} phòng đang chờ chấm bù
                                </h3>
                                <p className="text-xs text-rose-700 mt-0.5">
                                    Các phòng thi đấu này đã nộp bài an toàn nhưng chưa hoàn tất chấm điểm do giới hạn quota hoặc AI quá tải tạm thời.
                                </p>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={handleRetryPending}
                            disabled={isRetrying}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? "animate-spin" : ""}`} />
                            <span>{isRetrying ? "Đang chấm bù..." : "Chấm bù tất cả ngay"}</span>
                        </button>
                    </div>

                    {retryResult && (
                        <div className="mt-3 pt-3 border-t border-rose-200/60 text-xs font-medium text-rose-900">
                            {retryResult}
                        </div>
                    )}
                </div>
            )}

            {/* Main AI Settings Form */}
            <form onSubmit={handleSaveSettings} className="bg-white rounded-xl border border-gray-200 shadow-xs divide-y divide-gray-100">
                {/* Section 1: Model & Engine */}
                <div className="p-6 space-y-4">
                    <div className="flex items-center gap-2 pb-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                            <Cpu className="w-4 h-4" />
                        </div>
                        <div>
                            <h2 className="text-sm font-bold text-gray-900">Mô hình AI & Tham số</h2>
                            <p className="text-xs text-gray-500">Tham số chung cho mọi tác vụ AI</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                                Temperature Chấm điểm ({temperatureEval})
                            </label>
                            <input
                                type="range"
                                min="0.0"
                                max="1.0"
                                step="0.05"
                                value={temperatureEval}
                                onChange={(e) => setTemperatureEval(parseFloat(e.target.value))}
                                className="w-full accent-blue-600 mt-2"
                            />
                            <p className="text-[11px] text-gray-400 mt-1">Thấp (0.1 - 0.3) giúp điểm số nhất quán, chuẩn xác</p>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                                Temperature Sinh đề ({temperatureGen})
                            </label>
                            <input
                                type="range"
                                min="0.0"
                                max="1.0"
                                step="0.05"
                                value={temperatureGen}
                                onChange={(e) => setTemperatureGen(parseFloat(e.target.value))}
                                className="w-full accent-blue-600 mt-2"
                            />
                            <p className="text-[11px] text-gray-400 mt-1">Cao hơn (0.6 - 0.8) giúp chủ đề sáng tạo, tự nhiên</p>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                                Cooldown khi Rate Limit (giây)
                            </label>
                            <input
                                type="number"
                                min="5"
                                max="600"
                                value={cooldownSeconds}
                                onChange={(e) => setCooldownSeconds(Math.max(5, parseInt(e.target.value) || 60))}
                                placeholder="60"
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-mono"
                                required
                            />
                            <p className="text-[11px] text-gray-400 mt-1">Mặc định: 60s (tối thiểu 5s)</p>
                        </div>
                    </div>
                </div>

                {/* Section: Model and thinking level per AI task */}
                {models && thinkingLevels && (
                    <AIActionModelsSection
                        models={models}
                        thinkingLevels={thinkingLevels}
                        pricedModels={priceRows.map((row) => row.model.trim()).filter(Boolean)}
                        onModelChange={(action, model) =>
                            setModels((prev) => (prev ? { ...prev, [action]: model } : prev))
                        }
                        onThinkingLevelChange={(action, level) =>
                            setThinkingLevels((prev) => (prev ? { ...prev, [action]: level } : prev))
                        }
                    />
                )}

                {/* Section: Model pricing */}
                <AIModelPricingSection
                    rows={priceRows}
                    onRowChange={(id, field, value) =>
                        setPriceRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
                    }
                    onAddRow={() => {
                        setPriceRows((prev) => [
                            ...prev,
                            { id: nextPriceRowId, model: "", input: "", cached: "", output: "" },
                        ]);
                        setNextPriceRowId((id) => id + 1);
                    }}
                    onRemoveRow={(id) => setPriceRows((prev) => prev.filter((row) => row.id !== id))}
                />

                {/* Section 2: Active Keys & Key Pool */}
                <div className="p-6 space-y-4">
                    <div className="flex items-center justify-between pb-2">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                <Key className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-bold text-gray-900">Danh Sách API Keys Hiện Tại</h2>
                                <p className="text-xs text-gray-500">
                                    Đang hoạt động: <span className="font-semibold text-gray-800">{settings?.key_count || 0} keys</span>
                                </p>
                            </div>
                        </div>

                        {settings && settings.key_count > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                Đã sẵn sàng xoay vòng
                            </span>
                        )}
                    </div>

                    {/* Masked keys chips */}
                    {settings?.api_keys_masked && settings.api_keys_masked.length > 0 ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                            {settings.api_keys_masked.map((maskedKey, idx) => (
                                <div
                                    key={idx}
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-50 border border-gray-200 text-xs font-mono text-gray-700 shadow-2xs hover:border-gray-300 transition-colors"
                                >
                                    <Key className="w-3.5 h-3.5 text-gray-400" />
                                    <span>{maskedKey}</span>
                                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-sans font-medium">
                                        Key #{idx + 1}
                                    </span>
                                    <button
                                        type="button"
                                        title={`Xóa Key #${idx + 1}`}
                                        disabled={deletingKeyIndex !== null}
                                        onClick={() => handleDeleteKey(idx)}
                                        className="p-1 rounded text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                        <Trash2 className={`w-3.5 h-3.5 ${deletingKeyIndex === idx ? "animate-spin" : ""}`} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>Chưa có API key nào được nạp vào hệ thống. Vui lòng thêm key bên dưới để kích hoạt AI.</span>
                        </div>
                    )}
                </div>

                {/* Section 3: Add / Replace Keys */}
                <div className="p-6 space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Cập nhật danh sách API Keys mới
                        </label>
                        <p className="text-xs text-gray-500 mb-2">
                            Dán các khóa API Google Gemini tại đây (mỗi dòng một key hoặc ngăn cách nhau bởi dấu phẩy). Khi lưu, hệ thống sẽ thay thế danh sách keys hiện tại.
                        </p>
                        <textarea
                            rows={3}
                            value={keysInput}
                            onChange={(e) => setKeysInput(e.target.value)}
                            placeholder="AQ.Ab8RN6KUMvTJ...&#10;AIzaSyAnotherKey..."
                            className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-mono"
                        />
                    </div>

                    <div className="flex items-center justify-between pt-2">
                        <div className="text-[11px] text-gray-400">
                            {settings?.updated_at ? `Cập nhật lần cuối: ${new Date(settings.updated_at).toLocaleString("vi-VN")}` : ""}
                        </div>

                        <button
                            type="submit"
                            disabled={isSaving}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                        >
                            <Save className={`w-3.5 h-3.5 ${isSaving ? "animate-spin" : ""}`} />
                            <span>{isSaving ? "Đang lưu..." : "Lưu cấu hình AI"}</span>
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
};
