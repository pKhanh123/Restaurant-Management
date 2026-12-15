import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { prismaTest } from '../helpers/database';
import { loadDailyDemandPanel } from '../../src/modules/forecasting/sales-panel';
import { parseEndOfDayQuery } from '../../src/modules/reports/end-of-day/end-of-day.schemas';
import { GoodsReportAdapter } from '../../src/modules/reports/end-of-day/goods.adapter';
import { CancelledItemsReportAdapter } from '../../src/modules/reports/end-of-day/cancelled-items.adapter';

describe('forecast partial item cancellation safety on MySQL', () => {
  it('keeps reports separate and refuses an ambiguous forecast without inventory or purchase mutations', async () => {
    const rolledBack = new Error('rollback synthetic fixture');
    await expect(prismaTest.$transaction(async tx => {
      const tag = `TEST-CANCEL-${randomUUID().slice(0, 8)}`;
      const category = await tx.category.create({ data: { name: tag } });
      const menu = await tx.menuItem.create({ data: { categoryId: category.id, sku: tag, name: tag, basePrice: 100 } });
      const date = '2026-11-22';
      const completedAt = new Date('2026-11-21T18:00:00Z');
      const asOf = new Date('2026-11-22T16:59:59.999Z');
      const sale = await tx.order.create({ data: {
        code: tag, orderType: 'TAKE_AWAY', status: 'COMPLETED', paymentStatus: 'PAID', paymentMethod: 'CASH',
        totalAmount: 500, vatAmount: 0, finalAmount: 500, completedAt,
        items: { create: { menuItemId: menu.id, quantity: 5, unitPrice: 100, subtotal: 500 } },
      }, include: { items: true } });
      const dto = parseEndOfDayQuery({ date, concern: 'GOODS', search: tag, recordTypes: ['SALE_ITEM'] });
      const counts = async () => [await tx.inventoryTransaction.count(), await tx.purchaseReceipt.count()];
      const before = await counts();
      expect((await loadDailyDemandPanel([date], [menu.id], asOf, tx))[0].quantity).toBe(5);
      const item = sale.items[0];
      // Synthetic evidence only, not an operational POS writer.
      const cancelledAt = new Date('2026-11-22T18:00:00Z');
      await tx.orderItemCancellation.create({ data: {
        sourceKey: tag, source: 'ITEM_CANCEL', orderId: sale.id, orderItemId: item.id, menuItemId: menu.id,
        menuItemSku: tag, menuItemName: tag, quantity: 2, unitPrice: 100, lineAmount: 200,
        reason: 'Synthetic fixture', cancelledAt, orderStatusSnapshot: 'COMPLETED',
        preparationStateSnapshot: 'UNKNOWN', inventoryEffect: 'NONE',
      } });
      expect((await GoodsReportAdapter.read(tx, dto)).summary.soldMenuItemQuantity).toBe(5);
      const cancellationReport = await CancelledItemsReportAdapter.read(tx, parseEndOfDayQuery({
        date: '2026-11-23', concern: 'CANCELLED_ITEMS', search: tag,
      }));
      expect(cancellationReport.records).toEqual([expect.objectContaining({ source: 'ITEM_CANCEL', quantity: 2 })]);
      // The order quantity could already have been rewritten. Do not infer its state even before the recorded event.
      await expect(loadDailyDemandPanel([date], [menu.id], asOf, tx))
        .rejects.toMatchObject({ name: 'UnreconciledItemCancellationError', date, menuItemId: menu.id });
      await expect(loadDailyDemandPanel([date], [menu.id], new Date('2026-11-22T19:00:00Z'), tx))
        .rejects.toMatchObject({ name: 'UnreconciledItemCancellationError' });
      expect(await counts()).toEqual(before);
      throw rolledBack;
    }, { timeout: 20_000 })).rejects.toBe(rolledBack);
  });
});
