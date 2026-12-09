import { describe, expect, it } from 'vitest';
import { buildDailyDemandPanel, type CompletedSale } from './sales-panel';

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

  it('rejects sales on unverified days inside the selected calendar', () => {
    expect(() => buildDailyDemandPanel([sale], ['2026-11-01', '2026-11-03'], [7], new Date('2026-11-05T00:00:00Z'))).toThrow('unverified date');
  });

  it('refuses negative net sales after excessive returns', () => {
    const excessive = structuredClone(sale);
    excessive.items[0].returnLines[0].quantity = 6;
    expect(() => buildDailyDemandPanel([excessive], ['2026-11-02'], [7], new Date('2026-11-05T00:00:00Z'))).toThrow('Returns exceed');
  });
});
