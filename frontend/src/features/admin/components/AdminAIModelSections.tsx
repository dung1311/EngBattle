import React from "react";
import { Brain, Plus, Receipt, Trash2 } from "lucide-react";
import type { AIActionType, AIThinkingLevel } from "../types";
import type { ModelPriceRow } from "../aiPricing";
import { AI_ACTION_LABELS, AI_ACTION_TYPES, AI_THINKING_LEVEL_OPTIONS } from "../aiConstants";
import { Dropdown } from "../../../components/ui/Dropdown";

const INPUT_CLASS =
    "w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-mono";
const MODEL_OPTIONS_LIST_ID = "ai-priced-model-options";

interface AIActionModelsSectionProps {
    models: Record<AIActionType, string>;
    thinkingLevels: Record<AIActionType, AIThinkingLevel>;
    pricedModels: string[];
    onModelChange: (action: AIActionType, model: string) => void;
    onThinkingLevelChange: (action: AIActionType, level: AIThinkingLevel) => void;
}

/**
 * Form section choosing the Gemini model and thinking level of every AI task.
 *
 * @param models - Model ID per task
 * @param thinkingLevels - Thinking level per task
 * @param pricedModels - Model IDs present in the pricing table, suggested in the model inputs
 * @param onModelChange - Updates the model of a task
 * @param onThinkingLevelChange - Updates the thinking level of a task
 */
export const AIActionModelsSection: React.FC<AIActionModelsSectionProps> = ({
    models,
    thinkingLevels,
    pricedModels,
    onModelChange,
    onThinkingLevelChange,
}) => (
    <div className="p-6 space-y-4">
        <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
                <Brain className="w-4 h-4" />
            </div>
            <div>
                <h2 className="text-sm font-bold text-gray-900">Model & mức suy luận theo tác vụ</h2>
                <p className="text-xs text-gray-500">
                    Model phải có trong bảng giá bên dưới. Mức suy luận cao giúp AI chính xác hơn nhưng chậm hơn; token
                    suy luận tính giá như token đầu ra. Mức suy luận chỉ áp dụng cho model Gemini 3 trở lên.
                </p>
            </div>
        </div>
        <datalist id={MODEL_OPTIONS_LIST_ID}>
            {pricedModels.map((model) => (
                <option key={model} value={model} />
            ))}
        </datalist>
        <div className="rounded-xl border border-gray-200 overflow-x-auto">
            <table className="w-full text-sm">
                <thead>
                    <tr className="bg-gray-50 text-xs text-gray-500 text-left">
                        <th className="px-4 py-2.5 font-semibold">Tác vụ</th>
                        <th className="px-3 py-2.5 font-semibold min-w-56">Model</th>
                        <th className="px-3 py-2.5 font-semibold min-w-52">Mức suy luận</th>
                    </tr>
                </thead>
                <tbody>
                    {AI_ACTION_TYPES.map((action) => (
                        <tr key={action} className="border-t border-gray-100">
                            <td className="px-4 py-2 font-semibold text-gray-700">{AI_ACTION_LABELS[action]}</td>
                            <td className="px-3 py-2">
                                <input
                                    type="text"
                                    list={MODEL_OPTIONS_LIST_ID}
                                    value={models[action]}
                                    onChange={(e) => onModelChange(action, e.target.value)}
                                    className={INPUT_CLASS}
                                    aria-label={`Model: ${AI_ACTION_LABELS[action]}`}
                                    required
                                />
                            </td>
                            <td className="px-3 py-2">
                                <Dropdown
                                    value={thinkingLevels[action]}
                                    options={AI_THINKING_LEVEL_OPTIONS}
                                    onChange={(level) => onThinkingLevelChange(action, level)}
                                    className="w-full"
                                    ariaLabel={`Mức suy luận: ${AI_ACTION_LABELS[action]}`}
                                />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    </div>
);

interface AIModelPricingSectionProps {
    rows: ModelPriceRow[];
    onRowChange: (id: number, field: keyof Omit<ModelPriceRow, "id">, value: string) => void;
    onAddRow: () => void;
    onRemoveRow: (id: number) => void;
}

const PRICE_FIELDS: Array<{ key: "input" | "cached" | "output"; label: string }> = [
    { key: "input", label: "Đầu vào" },
    { key: "cached", label: "Đầu vào (cache)" },
    { key: "output", label: "Đầu ra + suy luận" },
];

/**
 * Editable table of the USD price per million tokens of every Gemini model, used for cost estimates.
 *
 * @param rows - Pricing rows
 * @param onRowChange - Updates one field of a row
 * @param onAddRow - Appends an empty row
 * @param onRemoveRow - Removes a row
 */
export const AIModelPricingSection: React.FC<AIModelPricingSectionProps> = ({
    rows,
    onRowChange,
    onAddRow,
    onRemoveRow,
}) => (
    <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Receipt className="w-4 h-4" />
                </div>
                <div>
                    <h2 className="text-sm font-bold text-gray-900">Bảng giá model (USD / 1 triệu token)</h2>
                    <p className="text-xs text-gray-500">
                        Dùng để ước tính chi phí AI. Cập nhật khi Google đổi giá (ai.google.dev/gemini-api/docs/pricing).
                    </p>
                </div>
            </div>
            <button
                type="button"
                onClick={onAddRow}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer shrink-0"
            >
                <Plus className="w-3.5 h-3.5" />
                Thêm model
            </button>
        </div>
        <div className="rounded-xl border border-gray-200 overflow-x-auto">
            <table className="w-full text-sm">
                <thead>
                    <tr className="bg-gray-50 text-xs text-gray-500 text-left">
                        <th className="px-4 py-2.5 font-semibold min-w-56">Model</th>
                        {PRICE_FIELDS.map((field) => (
                            <th key={field.key} className="px-3 py-2.5 font-semibold min-w-28">
                                {field.label}
                            </th>
                        ))}
                        <th className="px-3 py-2.5" />
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="border-t border-gray-100">
                            <td className="px-4 py-2">
                                <input
                                    type="text"
                                    value={row.model}
                                    onChange={(e) => onRowChange(row.id, "model", e.target.value)}
                                    placeholder="gemini-..."
                                    className={INPUT_CLASS}
                                    aria-label="Tên model"
                                />
                            </td>
                            {PRICE_FIELDS.map((field) => (
                                <td key={field.key} className="px-3 py-2">
                                    <input
                                        type="number"
                                        min={0}
                                        step="0.001"
                                        value={row[field.key]}
                                        onChange={(e) => onRowChange(row.id, field.key, e.target.value)}
                                        className={`${INPUT_CLASS} text-right`}
                                        aria-label={`${field.label}: ${row.model}`}
                                    />
                                </td>
                            ))}
                            <td className="px-3 py-2 text-right">
                                <button
                                    type="button"
                                    onClick={() => onRemoveRow(row.id)}
                                    className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Xóa model khỏi bảng giá"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    </div>
);
