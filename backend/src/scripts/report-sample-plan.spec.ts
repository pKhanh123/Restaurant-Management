import { describe, expect, it } from 'vitest';
import { reportSampleOptions, reportSamplePlan, sampleTime } from './report-sample-plan';

describe('multi-day report sample plan', () => {
  it('is reproducible, varies days and dishes, and keeps the 90-day range in Vietnam', () => {
    const options = reportSampleOptions({}, new Date('2026-12-30T01:00:00Z'));
    const plan = reportSamplePlan(options);
    expect(plan).toEqual(reportSamplePlan(options));
    expect(plan).toHaveLength(90); expect(plan[0].date).toBe('2026-10-01'); expect(plan.at(-1)?.date).toBe('2026-12-29');
    expect(new Set(plan.map(day => day.orders.length)).size).toBeGreaterThan(5);
    const orders = plan.flatMap(day => day.orders);
    expect(new Set(orders.map(order => order.kind))).toEqual(new Set(['SALE', 'VOID', 'RETURN', 'PAID_CANCEL']));
    expect(orders.some(order => order.booking)).toBe(true); expect(orders.some(order => order.payLater)).toBe(true);
    expect(orders.every(order => new Set(order.items.map(item => item.menu)).size === order.items.length)).toBe(true);
    expect(sampleTime('2026-10-01', 0).toISOString()).toBe('2026-09-30T17:00:00.000Z');
    expect(reportSamplePlan({ ...options, seed: 12 })).not.toEqual(plan);
  });
  it('rejects invalid ranges, future dates and unsafe random seeds', () => {
    const now = new Date('2026-12-30T01:00:00Z');
    for (const input of [{ days: 0 }, { days: 181 }, { endDate: '2026-02-31' }, { endDate: '2026-12-30' }, { seed: 0 }]) expect(() => reportSampleOptions(input, now)).toThrow();
  });
});
