import { describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
import { checkOrderIngredientStock } from '../../src/modules/inventory/order-ingredient-stock';
import { updateRecipeSchema } from '../../src/modules/inventory/inventory.schemas';

describe('recipe yield and raw stock', () => {
  it('defaults old recipes to 100% and rejects impossible yields', () => {
    expect(updateRecipeSchema.parse({ ingredients: [{ ingredientId: 1, quantityRequired: 100 }] }).ingredients[0].yieldPercent).toBe(100);
    expect(() => updateRecipeSchema.parse({ ingredients: [{ ingredientId: 1, quantityRequired: 100, yieldPercent: 0 }] })).toThrow();
    expect(() => updateRecipeSchema.parse({ ingredients: [{ ingredientId: 1, quantityRequired: 100, yieldPercent: 101 }] })).toThrow();
    expect(() => updateRecipeSchema.parse({ ingredients: [{ ingredientId: 1, quantityRequired: 100, yieldPercent: Number.MIN_VALUE }] })).toThrow();
  });

  it('checks and plans 250 g raw stock for two 100 g usable portions at 80% yield', async () => {
    const tx = {
      menuItemIngredient: { findMany: async () => [{ menuItemId: 1, ingredientId: 2, quantityRequired: 100, yieldPercent: 80 }] },
      ingredient: { findMany: async () => [{ id: 2, sku: 'RAW', name: 'Rau thô', unit: 'g', currentStock: 250, costPerUnit: 10, isActive: true }] }
    } as unknown as Prisma.TransactionClient;
    const plan = await checkOrderIngredientStock(tx, [{ menuItemId: 1, quantity: 2 }]);
    expect(plan.uses).toEqual([{ ingredientId: 2, quantity: 250 }]);
    expect(plan.remaining.get(2)).toBe(0);
  });
});
