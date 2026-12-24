import { describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { readOrderKitchenStockTrace } from './order-kitchen-stock-trace';
import { kitchenVisibleOrders } from '../orders/order-workflow';

function fixture(order: object | null = { id: 8, code: 'DEMO-8', itemCancellations: [] }) {
  const ledger = [{ id: 19, type: 'AUTO_DEDUCT', quantity: -3 }, { id: 26, type: 'SALES_RETURN', quantity: 1 }];
  const tx = { order: { findFirst: vi.fn().mockResolvedValue(order) },
    inventoryTransaction: { findMany: vi.fn().mockResolvedValue(ledger), count: vi.fn().mockResolvedValue(2) } };
  const db = { $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)) } as unknown as PrismaClient;
  return { db, tx, ledger };
}
describe('order/kitchen/stock trace', () => {
  it('admin reads posted entries by exact original or return FK, once each; not by menu, note or event time', async () => {
    const { db, tx, ledger } = fixture();
    expect(await readOrderKitchenStockTrace(8, 'ADMIN', db)).toMatchObject({ movements: ledger, movementCount: 2 });
    expect(tx.inventoryTransaction.findMany.mock.calls[0][0].where).toEqual({ OR: [{ orderId: 8 }, { orderReturn: { orderId: 8 } }] });
    expect(tx.inventoryTransaction.count).not.toHaveBeenCalled();
  });
  it.each(['CASHIER', 'KITCHEN'] as const)('%s receives no ingredient breakdown and no inventory cost', async role => {
    const { db, tx } = fixture();
    expect(await readOrderKitchenStockTrace(8, role, db)).toMatchObject({ movements: null, movementCount: 2 });
    expect(tx.inventoryTransaction.findMany).not.toHaveBeenCalled();
    expect(tx.inventoryTransaction.count).toHaveBeenCalledWith({ where: { OR: [{ orderId: 8 }, { orderReturn: { orderId: 8 } }] } });
    expect(tx.order.findFirst.mock.calls[0][0].where).toEqual(role === 'KITCHEN' ? { id: 8, AND: [kitchenVisibleOrders, { status: { in: ['PENDING', 'PREPARING', 'READY'] } }] } : { id: 8 });
  });
  it('does not query stock for a hidden/missing ticket or invent unlinked waste', async () => {
    const { db, tx } = fixture(null);
    await expect(readOrderKitchenStockTrace(8, 'KITCHEN', db)).rejects.toThrow();
    expect(tx.inventoryTransaction.findMany).not.toHaveBeenCalled(); expect(tx.inventoryTransaction.count).not.toHaveBeenCalled();
  });
  it('rejects invalid ids before any query', async () => {
    const { db } = fixture();
    await expect(readOrderKitchenStockTrace(-1, 'ADMIN', db)).rejects.toThrow();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
