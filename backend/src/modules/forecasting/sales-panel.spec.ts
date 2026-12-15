import { describe, expect, it, vi } from 'vitest';
import { buildDailyDemandPanel, loadDailyDemandPanel, type CompletedSale } from './sales-panel';

vi.mock('../../config/prisma', () => ({ prisma: {} }));

const sale: CompletedSale = {
  completedAt: new Date('2026-11-01T18:00:00Z'),
  items: [{ menuItemId: 7, quantity: 5, returnLines: [
    { quantity: 2, orderReturn: { status: 'COMPLETED', completedAt: new Date('2026-11-04T00:00:00Z') } },
    { quantity: 1, orderReturn: { status: 'CANCELLED', completedAt: new Date('2026-11-03T00:00:00Z') } },
  ] }],
};

describe('daily demand snapshots', () => {
  it('uses Vietnam sale date and only returns known at the snapshot', () => {
    const days = ['2026-11-02', '2026-11-03'];
    expect(buildDailyDemandPanel([sale], days, [7], new Date('2026-11-03T00:00:00Z'))).toEqual([
      { date: '2026-11-02', menuItemId: 7, quantity: 5 },
      { date: '2026-11-03', menuItemId: 7, quantity: 0 },
    ]);
    expect(buildDailyDemandPanel([sale], days, [7], new Date('2026-11-05T00:00:00Z'))[0].quantity).toBe(3);
  });

  it.each([5, 3])('does not interpret ambiguous stored quantity %i when a partial cancel exists', quantity => {
    const candidate = structuredClone(sale);
    candidate.items[0].quantity = quantity;
    candidate.items[0].cancellations = [{ id: 101 }];
    expect(() => buildDailyDemandPanel([candidate], ['2026-11-02'], [7], new Date('2026-11-05T00:00:00Z')))
      .toThrow('Cannot reconcile partial item cancellation');
  });

  it('rejects sales on unverified days inside the selected calendar', () => {
    expect(() => buildDailyDemandPanel([sale], ['2026-11-01', '2026-11-03'], [7], new Date('2026-11-05T00:00:00Z'))).toThrow('unverified date');
  });

  it('refuses negative net sales after excessive returns', () => {
    const excessive = structuredClone(sale);
    excessive.items[0].returnLines[0].quantity = 6;
    expect(() => buildDailyDemandPanel([excessive], ['2026-11-02'], [7], new Date('2026-11-05T00:00:00Z'))).toThrow('Returns exceed');
  });
});

describe('read-only daily demand extraction', () => {
  it('queries completed orders in a bounded Vietnam window and completed returns as of the cutoff', async () => {
    const findMany = vi.fn().mockResolvedValue([sale]);
    const asOf = new Date('2026-11-05T00:00:00Z');
    const result = await loadDailyDemandPanel(['2026-11-03', '2026-11-02'], [7], asOf, { order: { findMany } } as unknown as Parameters<typeof loadDailyDemandPanel>[3]);
    expect(result.map(day => day.quantity)).toEqual([3, 0]);
    expect(findMany).toHaveBeenCalledOnce();
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: 'COMPLETED', completedAt: { gte: new Date('2026-11-01T17:00:00Z'), lt: new Date('2026-11-03T17:00:00Z'), lte: asOf } },
      select: expect.objectContaining({
        items: expect.objectContaining({
          where: { menuItemId: { in: [7] } },
          select: expect.objectContaining({
            cancellations: { where: { source: 'ITEM_CANCEL' }, take: 1, select: { id: true } },
            returnLines: expect.objectContaining({
              where: { orderReturn: { status: 'COMPLETED', completedAt: { lte: asOf } } },
            }),
          }),
        }),
      }),
    }));
  });

  it('rejects impossible calendar dates before querying MySQL', async () => {
    const findMany = vi.fn();
    const client = { order: { findMany } } as unknown as Parameters<typeof loadDailyDemandPanel>[3];
    await expect(loadDailyDemandPanel(['2026-02-30'], [7], new Date('2026-03-01'), client)).rejects.toThrow('Invalid verified');
    expect(findMany).not.toHaveBeenCalled();
  });
});