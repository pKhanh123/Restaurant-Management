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
    expect(buildDailyDemandPanel([sale], days, [7], new Date('2026-11-03T16:59:59.999Z'))).toEqual([
      { date: '2026-11-02', menuItemId: 7, quantity: 5 },
      { date: '2026-11-03', menuItemId: 7, quantity: 0 },
    ]);
    expect(buildDailyDemandPanel([sale], days, [7], new Date('2026-11-05T00:00:00Z'))[0].quantity).toBe(3);
  });

  const noonVietnam = new Date('2026-12-15T05:00:00Z');
  it.each(['2026-12-15', '2026-12-16'])('refuses unclosed business date %s instead of assuming zero', day => {
    expect(() => buildDailyDemandPanel([], [day], [7], noonVietnam)).toThrow('Unclosed business day');
  });

  it('records zero for a verified day only after the last Vietnam millisecond elapses', () => {
    const lastMillisecond = new Date('2026-12-15T16:59:59.999Z');
    expect(() => buildDailyDemandPanel([], ['2026-12-15'], [7], new Date(lastMillisecond.getTime() - 1)))
      .toThrow('Unclosed business day');
    expect(buildDailyDemandPanel([], ['2026-12-15'], [7], lastMillisecond))
      .toEqual([{ date: '2026-12-15', menuItemId: 7, quantity: 0 }]);
  });

  it.each([5, 3])('does not interpret ambiguous stored quantity %i when a partial cancel exists', quantity => {
    const candidate = structuredClone(sale);
    candidate.items[0].quantity = quantity;
    candidate.items[0].cancellations = [{ id: 101 }];
    expect(() => buildDailyDemandPanel([candidate], ['2026-11-02'], [7], new Date('2026-11-05T00:00:00Z')))
      .toThrow('Cannot reconcile partial item cancellation');
  });

  it('uses the remaining quantity once for a proven V1 cancel, then applies completed returns', () => {
    const candidate = structuredClone(sale);
    Object.assign(candidate.items[0], {
      id: 12, orderId: 34, quantity: 3, cancellations: [{
        id: 101, sourceKey: 'ITEM_CANCEL_V1:34:12:16afbe2a-3810-43fc-a81b-b305e135db6e',
        cancelledAt: new Date('2026-11-01T17:30:00Z'), orderStatusSnapshot: 'PENDING',
      }],
    });
    const input = [candidate], days = ['2026-11-02'], ids = [7], cutoff = new Date('2026-11-05T00:00:00Z');
    expect(buildDailyDemandPanel(input, days, ids, cutoff)[0].quantity).toBe(1);
    candidate.items[0].cancellations = [...candidate.items[0].cancellations!, { id: 102 }];
    expect(() => buildDailyDemandPanel(input, days, ids, cutoff)).toThrow('Cannot reconcile');
  });

  it('rejects a V1-shaped event dated after the order completed', () => {
    const candidate = structuredClone(sale);
    Object.assign(candidate.items[0], {
      id: 12, orderId: 34, cancellations: [{
        id: 101, sourceKey: 'ITEM_CANCEL_V1:34:12:16afbe2a-3810-43fc-a81b-b305e135db6e',
        cancelledAt: new Date('2026-11-03T00:00:00Z'), orderStatusSnapshot: 'PENDING',
      }],
    });
    expect(() => buildDailyDemandPanel([candidate], ['2026-11-02'], [7], new Date('2026-11-05T00:00:00Z')))
      .toThrow('Cannot reconcile');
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
            cancellations: { where: { source: 'ITEM_CANCEL' }, select: { id: true, sourceKey: true, cancelledAt: true, orderStatusSnapshot: true } },
            returnLines: expect.objectContaining({
              where: { orderReturn: { status: 'COMPLETED', completedAt: { lte: asOf } } },
            }),
          }),
        }),
      }),
    }));
  });

  it('rejects an unclosed business date before querying MySQL', async () => {
    const findMany = vi.fn();
    const client = { order: { findMany } } as unknown as Parameters<typeof loadDailyDemandPanel>[3];
    await expect(loadDailyDemandPanel(['2026-12-15', '2026-12-16'], [7], new Date('2026-12-15T05:00:00Z'), client))
      .rejects.toThrow('Unclosed business day');
    expect(findMany).not.toHaveBeenCalled();
  });

  it('rejects impossible calendar dates before querying MySQL', async () => {
    const findMany = vi.fn();
    const client = { order: { findMany } } as unknown as Parameters<typeof loadDailyDemandPanel>[3];
    await expect(loadDailyDemandPanel(['2026-02-30'], [7], new Date('2026-03-01'), client)).rejects.toThrow('Invalid verified');
    expect(findMany).not.toHaveBeenCalled();
  });
});