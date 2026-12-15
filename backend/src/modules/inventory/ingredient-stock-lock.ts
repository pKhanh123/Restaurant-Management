import { Prisma } from '@prisma/client';

type LockedIngredient = {
  id: number; sku: string; name: string; unit: string; currentStock: number; costPerUnit: number; isActive: boolean;
};

/** Return current MySQL values under lock, not a later consistent read from an older snapshot. */
export async function lockCurrentIngredients(tx: Prisma.TransactionClient, rawIds: number[]) {
  const ids = [...new Set(rawIds)].sort((a, b) => a - b);
  if (!ids.length) return new Map<number, LockedIngredient>();
  const rows = await tx.$queryRaw<LockedIngredient[]>(Prisma.sql`
    SELECT id, sku, name, unit, currentStock, costPerUnit, isActive
    FROM Ingredient FORCE INDEX (PRIMARY) WHERE id IN (${Prisma.join(ids)})
    ORDER BY id FOR UPDATE
  `);
  return new Map(rows.map(row => [row.id, row]));
}
