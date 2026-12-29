import type { Prisma } from '@prisma/client';
import { ApiError } from '../../lib/api-error';
import { lockCurrentIngredients } from './ingredient-stock-lock';
import { grossQuantityRequired } from './inventory.math';

export type RecipeOrderLine = { id?: number; menuItemId: number; quantity: number };

const formatStock = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 12 });

export async function checkOrderIngredientStock(
  tx: Prisma.TransactionClient,
  lines: RecipeOrderLine[],
  options: { forDeduction?: boolean; publicOrder?: boolean } = {}
) {
  const ids = [...new Set(lines.map(line => line.menuItemId))];
  const recipes = ids.length ? await tx.menuItemIngredient.findMany({
    where: { menuItemId: { in: ids } },
    select: { menuItemId: true, ingredientId: true, quantityRequired: true, yieldPercent: true },
    orderBy: [{ menuItemId: 'asc' }, { ingredientId: 'asc' }]
  }) : [];
  const byMenu = new Map<number, typeof recipes>();
  for (const recipe of recipes) {
    const entries = byMenu.get(recipe.menuItemId) ?? [];
    entries.push(recipe);
    byMenu.set(recipe.menuItemId, entries);
  }

  // Preserve one ledger entry per existing order line × recipe entry.
  const uses = lines.flatMap(line => (byMenu.get(line.menuItemId) ?? []).map(recipe => ({
    orderItemId: line.id,
    ingredientId: recipe.ingredientId,
    quantity: grossQuantityRequired(recipe.quantityRequired, recipe.yieldPercent) * line.quantity
  })));
  const required = new Map<number, number>();
  for (const use of uses) required.set(use.ingredientId, (required.get(use.ingredientId) ?? 0) + use.quantity);
  const ingredientIds = [...required.keys()].sort((a, b) => a - b);
  const ingredients = options.forDeduction
    ? await lockCurrentIngredients(tx, ingredientIds)
    : new Map(ingredientIds.length ? (await tx.ingredient.findMany({
      where: { id: { in: ingredientIds } },
      select: { id: true, sku: true, name: true, unit: true, currentStock: true, costPerUnit: true, isActive: true }
    })).map(ingredient => [ingredient.id, ingredient] as const) : []);
  const remaining = new Map<number, number>();
  const publicMessage = 'Không đủ nguyên liệu để chuẩn bị số lượng đã chọn. Vui lòng giảm số lượng hoặc liên hệ nhân viên.';
  for (const id of ingredientIds) {
    const ingredient = ingredients.get(id);
    if (!ingredient?.isActive) {
      throw ApiError.conflict(options.publicOrder ? publicMessage : `Nguyên liệu “${ingredient?.name ?? `#${id}`}” không còn khả dụng cho món trong đơn.`);
    }
    const need = required.get(id)!;
    const have = ingredient.currentStock;
    // Float arithmetic (e.g. 0.1 + 0.2) must not reject exactly enough stock.
    const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(have), Math.abs(need));
    if (!Number.isFinite(need) || !(need > 0) || !Number.isFinite(have) || have <= 0 || need - have > tolerance) {
      throw ApiError.conflict(options.publicOrder ? publicMessage
        : `Không đủ nguyên liệu “${ingredient.name}”: cần ${formatStock.format(need)} ${ingredient.unit}, còn ${formatStock.format(have)} ${ingredient.unit}.`);
    }
    remaining.set(id, Math.max(0, have - need <= tolerance ? 0 : have - need));
  }

  return { uses, ingredients, remaining, ingredientIds };
}
