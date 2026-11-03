/**
 * Conversion between the AI model pricing table and its editable form rows.
 */
import type { AIModelPrice } from "./types";

export interface ModelPriceRow {
    id: number;
    model: string;
    input: string;
    cached: string;
    output: string;
}

/**
 * Converts the stored pricing table into editable rows.
 *
 * @param pricing - Price per model ID
 * @returns Form rows in model ID order
 */
export const toModelPriceRows = (pricing: Record<string, AIModelPrice>): ModelPriceRow[] =>
    Object.entries(pricing)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([model, price], index) => ({
            id: index,
            model,
            input: String(price.input_per_1m_usd),
            cached: String(price.cached_input_per_1m_usd),
            output: String(price.output_per_1m_usd),
        }));

/**
 * Parses editable rows into the pricing table.
 *
 * @param rows - Form rows
 * @returns Price per model ID
 * @throws Error when a model ID is empty or duplicated, or a price is not a non-negative number
 */
export const fromModelPriceRows = (rows: ModelPriceRow[]): Record<string, AIModelPrice> => {
    const pricing: Record<string, AIModelPrice> = {};
    rows.forEach((row) => {
        const model = row.model.trim();
        if (!model) throw new Error("Tên model trong bảng giá không được để trống.");
        if (pricing[model]) throw new Error(`Model ${model} bị lặp trong bảng giá.`);
        const values = [row.input, row.cached, row.output].map((value) => Number(value.trim()));
        if (values.some((value, i) => [row.input, row.cached, row.output][i].trim() === "" || !(value >= 0))) {
            throw new Error(`Đơn giá của ${model} phải là số không âm.`);
        }
        pricing[model] = {
            input_per_1m_usd: values[0],
            cached_input_per_1m_usd: values[1],
            output_per_1m_usd: values[2],
        };
    });
    return pricing;
};
