import type { Prisma } from '@prisma/client';

export type FinishedStockSnapshot = { finishedStockHeldQuantity: number | null };
export type FinishedStockLine = FinishedStockSnapshot & { id: number; menuItemId: number; quantity: number };

/** A null snapshot is not evidence of sale with tracking off. Never re-create it from the current menu. */
export function finishedUnitsToReturn(line: FinishedStockLine, requested: number): number | null {
  const held = line.finishedStockHeldQuantity;
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > line.quantity) return null;
  if (held === null || !Number.isSafeInteger(held) || held < 0 || (held > 0 && held !== line.quantity)) return null;
  return held === 0 ? 0 : requested;
}

/** Apply positive finished stock changes in deterministic order, inside the caller's locked order transaction. */
export async function addFinishedStock(tx: Prisma.TransactionClient, lines: Array<{ menuItemId: number; quantity: number | null }>) {
  const units = new Map<number, number>();
  for (const { menuItemId, quantity } of lines) {
    if (!quantity || quantity < 0) continue;
    units.set(menuItemId, (units.get(menuItemId) ?? 0) + quantity);
  }
  const changes = [];
  for (const [menuItemId, quantity] of [...units].sort(([a], [b]) => a - b)) {
    const menu = await tx.menuItem.update({
      where: { id: menuItemId }, data: { stockQuantity: { increment: quantity } },
      select: { id: true, stockQuantity: true, trackStock: true, isAvailable: true },
    });
    changes.push({ menuItemId: menu.id, stockQuantity: menu.stockQuantity, trackStock: menu.trackStock, isAvailable: menu.isAvailable });
  }
  return changes;
}
