/** Advisory quantities only. No purchase receipt or stock mutation. */
import { grossQuantityRequired } from '../inventory/inventory.math';
export type PortionForecast = { date: string; menuItemId: number; portions: number };
export type RecipeLine = { menuItemId: number; ingredientId: number; quantityRequired: number; yieldPercent?: number };
export type IngredientPosition = { id: number; name: string; unit: string; currentStock: number; minThreshold: number };

export type IngredientSuggestion = {
  ingredientId: number;
  name: string;
  unit: string;
  demandSevenDays: number;
  currentStock: number;
  safetyStock: number;
  suggestedQuantity: number;
  preArrivalShortage: number;
  reason: string;
};

export function suggestPurchases(
  forecasts: PortionForecast[], recipes: RecipeLine[], ingredients: IngredientPosition[], leadDays: number,
): { suggestions: IngredientSuggestion[]; missingRecipeItemIds: number[]; warnings: string[] } {
  if (!Number.isInteger(leadDays) || leadDays < 0) throw new Error('Supplier lead days must be a nonnegative integer');
  const dates = [...new Set(forecasts.map(row => row.date))].sort();
  if (dates.length !== 7) throw new Error('Exactly seven forecast dates are required');
  const timestamps = dates.map(date => {
    const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00.000Z`) : NaN;
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new Error('Invalid forecast date');
    return time;
  });
  if (timestamps.some((time, index) => index > 0 && time - timestamps[index - 1] !== 86_400_000)) throw new Error('Forecast dates must be consecutive');
  if (forecasts.some(row => !Number.isFinite(row.portions) || row.portions < 0)) throw new Error('Forecast portions must be nonnegative');
  if (new Set(forecasts.map(row => `${row.date}:${row.menuItemId}`)).size !== forecasts.length) throw new Error('Duplicate item forecast');
  const recipeByItem = new Map<number, RecipeLine[]>();
  for (const line of recipes) {
    if (!Number.isFinite(line.quantityRequired) || line.quantityRequired <= 0) throw new Error('Invalid recipe quantity');
    if (line.yieldPercent !== undefined && (!Number.isFinite(line.yieldPercent) || line.yieldPercent <= 0 || line.yieldPercent > 100)) throw new Error('Invalid recipe yield');
    recipeByItem.set(line.menuItemId, [...(recipeByItem.get(line.menuItemId) ?? []), line]);
  }
  const missingRecipeItemIds = [...new Set(forecasts.filter(row => row.portions > 0 && !recipeByItem.has(row.menuItemId)).map(row => row.menuItemId))].sort((a, b) => a - b);
  const ingredientById = new Map(ingredients.map(row => [row.id, row]));
  const demand = new Map<number, number>();
  const preArrivalDemand = new Map<number, number>();
  for (const row of forecasts) {
    for (const recipe of recipeByItem.get(row.menuItemId) ?? []) {
      if (!ingredientById.has(recipe.ingredientId)) throw new Error(`Missing ingredient ${recipe.ingredientId}`);
      const quantity = row.portions * grossQuantityRequired(recipe.quantityRequired, recipe.yieldPercent);
      demand.set(recipe.ingredientId, (demand.get(recipe.ingredientId) ?? 0) + quantity);
      if (dates.indexOf(row.date) < leadDays) preArrivalDemand.set(recipe.ingredientId, (preArrivalDemand.get(recipe.ingredientId) ?? 0) + quantity);
    }
  }
  const suggestions = ingredients.filter(row => demand.has(row.id)).map(row => {
    if (!Number.isFinite(row.currentStock) || !Number.isFinite(row.minThreshold) || row.minThreshold < 0) throw new Error('Invalid stock position');
    const rawDemand = demand.get(row.id)!;
    const demandSevenDays = Math.round((rawDemand + Number.EPSILON) * 10_000) / 10_000;
    const safetyStock = row.minThreshold;
    const suggestedQuantity = Math.max(0, Math.ceil((rawDemand + safetyStock - row.currentStock - 1e-9) * 1000) / 1000);
    const preArrivalShortage = Math.max(0, Math.ceil(((preArrivalDemand.get(row.id) ?? 0) - row.currentStock - 1e-9) * 1000) / 1000);
    return {
      ingredientId: row.id, name: row.name, unit: row.unit, demandSevenDays,
      currentStock: row.currentStock, safetyStock, suggestedQuantity, preArrivalShortage,
      reason: `${demandSevenDays} ${row.unit} dự kiến cho 7 ngày + ${safetyStock} dự phòng − ${row.currentStock} tồn hiện tại`,
    };
  }).filter(row => row.suggestedQuantity > 0 || row.preArrivalShortage > 0);
  const warnings = [
    ...(missingRecipeItemIds.length ? ['Một số món chưa có công thức; nhu cầu nguyên liệu chưa đầy đủ.'] : []),
    ...(leadDays > 7 ? ['Thời gian chờ vượt quá 7 ngày dự báo; cần dự báo dài hơn để chốt lượng nhập.'] : []),
    'Chưa có dữ liệu đơn đặt hàng nhà cung cấp đang về; cần quản lý kiểm tra trước khi duyệt.',
  ];
  return { suggestions, missingRecipeItemIds, warnings };
}
