import { describe, expect, it } from 'vitest';
import { buildOperationalProcurementPreview, readCurrentProcurementPreview, type OperationalProcurementInputs } from './operational-procurement';

const now = new Date('2026-12-24T07:30:00.000Z');
const dates = Array.from({ length: 7 }, (_, i) => '2026-12-' + (24 + i));
function input(): OperationalProcurementInputs {
  return {
    forecast: { source: 'verified-operational', menuItemIds: [2], days: dates.map((date, i) => ({
      date, status: i === 3 ? 'closed' : 'open',
      portions: i === 3 ? [] : [{ menuItemId: 2, portions: i === 2 ? 0 : 5 }]
    })) },
    recipes: [{ menuItemId: 2, ingredientId: 1, quantityRequired: 2 }],
    positions: [{ id: 1, name: 'Nguyên liệu thử', unit: 'g', currentStock: 12, minThreshold: 3 }],
    leadDaysByIngredient: { 1: 2 },
    incoming: [
      { id: 'ONTIME', ingredientId: 1, state: 'in-transit', eta: dates[1], expected: 12, alreadyReceived: 4 },
      { id: 'OVERDUE', ingredientId: 1, state: 'in-transit', eta: '2026-12-23', expected: 50, alreadyReceived: 0 },
      { id: 'AFTER', ingredientId: 1, state: 'in-transit', eta: '2026-12-31', expected: 20, alreadyReceived: 0 },
      { id: 'NO-ETA', ingredientId: 1, state: 'in-transit', eta: null, expected: 100, alreadyReceived: 0 },
      { id: 'DRAFT', ingredientId: 1, state: 'draft', eta: dates[0], expected: 99, alreadyReceived: 0 }
    ]
  };
}
describe('procurement from trustworthy operations data only', () => {
  it('returns blocker states for all missing feeds and never exposes a made-up draft', () => {
    const current = readCurrentProcurementPreview();
    expect(current.status).toBe('blocked');
    expect(current.readOnly).toBe(true);
    expect(current.items).toEqual([]);
    expect(current.blockers.map(b => b.code)).toEqual(['NO_OPERATIONAL_FORECAST', 'INBOUND_UNKNOWN', 'LEAD_TIME_UNKNOWN']);
  });

  it('prohibits mixing a synthetic forecast with trusted stock and ETA', () => {
    const data = input();
    data.forecast!.source = 'synthetic';
    const result = buildOperationalProcurementPreview(data, now);
    expect(result.status).toBe('blocked');
    expect(result.items).toEqual([]);
    expect(result.blockers.map(b => b.code)).toContain('SYNTHETIC_FORECAST');
  });

  it('requires observed zero values on open days, and keeps missing apart from closed', () => {
    const data = input();
    expect(buildOperationalProcurementPreview(data, now).status).toBe('ready');
    data.forecast!.days[2].portions = [];
    expect(buildOperationalProcurementPreview(data, now).blockers[0].code).toBe('INCOMPLETE_FORECAST');
    data.forecast!.days[2].status = 'missing';
    expect(buildOperationalProcurementPreview(data, now).blockers[0].code).toBe('INCOMPLETE_FORECAST');
    data.forecast!.days[2].status = 'closed';
    expect(buildOperationalProcurementPreview(data, now).status).toBe('ready');
  });

  it('counts only outstanding, in-window inbound, not late/missing/draft deliveries', () => {
    const result = buildOperationalProcurementPreview(input(), now);
    expect(result.status).toBe('ready');
    expect(result.items[0]).toMatchObject({
      sevenDayDemand: 50, currentStock: 12, safetyStock: 3, arrivingWithinHorizon: 8,
      arrivalForNewPurchase: dates[2], suggestedQuantity: 33, shortageBeforeArrival: 0
    });
    expect(result.items[0].incoming.filter(row => row.counted).map(row => row.id)).toEqual(['ONTIME']);
    expect(result.items[0].incoming.find(row => row.id === 'OVERDUE')?.reason).toContain('quá ETA');
    expect(result.items[0].incoming.find(row => row.id === 'AFTER')?.reason).toContain('sau kỳ');
  });

  it('warns shortage before a late qualifying incoming delivery even if total stock at end is positive', () => {
    const data = input();
    data.incoming = [{ id: 'DAY-7', ingredientId: 1, state: 'in-transit', eta: dates[6], expected: 80, alreadyReceived: 0 }];
    expect(buildOperationalProcurementPreview(data, now).items[0]).toMatchObject({
      sevenDayDemand: 50, arrivingWithinHorizon: 80, shortageBeforeArrival: 8, suggestedQuantity: 28
    });
  });

  it('differentiates unknown feed and lead time from explicitly confirmed none/zero', () => {
    const data = input();
    data.incoming = null;
    expect(buildOperationalProcurementPreview(data, now).blockers[0].code).toBe('INBOUND_UNKNOWN');
    data.incoming = [];
    data.leadDaysByIngredient = {};
    expect(buildOperationalProcurementPreview(data, now).blockers[0].code).toBe('LEAD_TIME_UNKNOWN');
    data.leadDaysByIngredient = { 1: 8 };
    expect(buildOperationalProcurementPreview(data, now).blockers[0].code).toBe('LEAD_TIME_OUT_OF_HORIZON');
    data.leadDaysByIngredient = { 1: 0 };
    expect(buildOperationalProcurementPreview(data, now).items[0]).toMatchObject({ suggestedQuantity: 41, arrivalForNewPurchase: dates[0] });
  });

  it('uses the same recipe yield conversion as inventory, and blocks missing recipe/stock', () => {
    const data = input();
    data.recipes[0].yieldPercent = 50;
    expect(buildOperationalProcurementPreview(data, now).items[0].sevenDayDemand).toBe(100);
    data.recipes = [];
    expect(buildOperationalProcurementPreview(data, now).blockers[0].code).toBe('MISSING_RECIPE_OR_STOCK');
  });

  it('blocks contradictory stock and confirmed purchase quantities', () => {
    const data = input();
    data.positions.push({ ...data.positions[0], currentStock: 100 });
    expect(buildOperationalProcurementPreview(data, now)).toMatchObject({ status: 'blocked', items: [],
      blockers: [{ code: 'INVALID_INPUT' }] });
    data.positions.pop();
    data.incoming![0].alreadyReceived = data.incoming![0].expected + 1;
    expect(buildOperationalProcurementPreview(data, now)).toMatchObject({ status: 'blocked', items: [],
      blockers: [{ code: 'INVALID_INPUT' }] });
  });

  it('accepts receive totals within floating-point roundoff and rejects a real excess', () => {
    const data = input();
    const shipment = data.incoming![0];
    shipment.expected = 0.3;
    shipment.alreadyReceived = 0.1 + 0.2;
    const preview = buildOperationalProcurementPreview(data, now);
    expect(preview.status).toBe('ready');
    expect(preview.items[0].incoming[0]).toMatchObject({ outstanding: 0, counted: false });

    shipment.alreadyReceived = 0.3001;
    expect(buildOperationalProcurementPreview(data, now)).toMatchObject({
      status: 'blocked', items: [], blockers: [{ code: 'INVALID_INPUT' }]
    });
  });
});
