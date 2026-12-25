import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { forecastingRouter } from './forecasting.routes';
import { buildWeeklyDemoForecast, isSyntheticForecastDatabase, readWeeklyDemoForecast } from './weekly-forecast';

vi.mock('../../config/prisma', () => ({ prisma: {} }));
vi.mock('../../middlewares/authenticate', () => ({
  authenticate(req: express.Request, res: express.Response, next: express.NextFunction) {
    const role = req.get('x-fixture-role') as 'ADMIN' | 'CASHIER' | 'KITCHEN' | undefined;
    if (!role) return res.sendStatus(401);
    req.user = { id: 1, name: 'fixture', username: 'fixture', role };
    return next();
  },
}));

const dishes = Array.from({ length: 7 }, (_, i) => ({ id: 10 + i, sku: `SYN-MENU-${i + 1}`, name: `dish ${i + 1}` }));
const now = new Date('2026-12-15T01:00:00Z');
function fixtureOrders() {
  return Array.from({ length: 7 }, (_, i) => {
    const day = 24 + i;
    const completedAt = new Date(`2026-11-${day}T05:00:00Z`);
    const weekend = [0, 6].includes(completedAt.getUTCDay());
    return Array.from({ length: weekend ? 20 : 15 }, (_, slot) => ({
      code: `SYN-202611${day}-${String(slot + 1).padStart(3, '0')}`,
      completedAt,
      items: [{ menuItemId: dishes[slot < 7 ? slot : 6].id, quantity: 1,
        returnLines: slot === 0 ? [{ quantity: 1, orderReturn: { status: 'COMPLETED', completedAt } }] : [] }],
    }));
  }).flat();
}

describe('weekly synthetic forecast', () => {
  it('rejects real or other schemas explicitly', () => {
    expect(isSyntheticForecastDatabase('mysql://fixture@localhost/crispy_bite_forecast_demo')).toBe(true);
    expect(isSyntheticForecastDatabase('mysql://fixture@localhost/crispy_bite_dev')).toBe(false);
    expect(isSyntheticForecastDatabase('https://localhost/crispy_bite_forecast_demo')).toBe(false);
    expect(isSyntheticForecastDatabase('not an URL')).toBe(false);
  });

  it('anchors fixed demo dates, treats observed net zero as zero, and missing days as unknown', () => {
    const orders = fixtureOrders();
    const ready = buildWeeklyDemoForecast(dishes, orders, now);
    expect(ready).toMatchObject({ status: 'ready', source: 'synthetic', model: 'same-weekday', modelVersion: 'synthetic-same-weekday-v1',
      generatedAt: now.toISOString(), historyThrough: '2026-11-30',
      days: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'] });
    expect(ready.items[0].values).toEqual([0, 0, 0, 0, 0, 0, 0]);
    const incomplete = buildWeeklyDemoForecast(dishes, orders.slice(1), now);
    expect(incomplete.status).toBe('insufficient-data');
    expect(incomplete.items[0].values).toEqual([null, 0, 0, 0, 0, 0, 0]);
    expect(incomplete.historyDayStatus.slice(0, 3)).toEqual(['missing', 'observed-open', 'observed-open']);
    const closed = buildWeeklyDemoForecast(dishes, orders.slice(1), now, { '2026-11-24': 'closed' });
    expect(closed.historyDayStatus.slice(0, 3)).toEqual(['closed', 'observed-open', 'observed-open']);
    expect(closed.items[0].values[0]).toBeNull();
  });

  it('keeps proven quantities when another dish is missing or unsafe', () => {
    const orders = fixtureOrders();
    orders[0].items[0].quantity = Number.MAX_SAFE_INTEGER;
    const forecast = buildWeeklyDemoForecast(dishes.slice(0, 6), orders, now);
    expect(forecast.items.length).toBe(6);
    expect(forecast.items[0].values[0]).toBeNull();
    expect(forecast.items[1].values[0]).toBe(1);
  });

  it('withholds only the affected day and dish when a partial cancellation is not reconciled', () => {
    const orders = fixtureOrders();
    const affected = orders[0].items[0];
    orders[0].items[0] = Object.assign(affected, { cancellations: [{ id: 10 }] });
    const result = buildWeeklyDemoForecast(dishes, orders, now);
    expect(result.status).toBe('insufficient-data');
    expect(result.message).toMatch(/hủy một phần/i);
    expect(result.items[0].values.slice(0, 2)).toEqual([null, 0]);
    expect(result.items[1].values[0]).toBe(1);
    expect(result.historyDayStatus[0]).toBe('observed-open');
  });

  it('only calls findMany on synthetic, bounded selections, never writes to inventory or orders', async () => {
    const findMenus = vi.fn().mockResolvedValue(dishes);
    const findOrders = vi.fn().mockResolvedValue(fixtureOrders());
    const readonlyFixture = { menuItem: { findMany: findMenus }, order: { findMany: findOrders } } as unknown as Parameters<typeof readWeeklyDemoForecast>[1];
    expect((await readWeeklyDemoForecast(now, readonlyFixture)).status).toBe('ready');
    expect(findMenus).toHaveBeenCalledOnce();
    expect(findOrders).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: 'COMPLETED', notes: 'SYNTHETIC_FORECAST_DEMO_v1', code: { startsWith: 'SYN-' },
        completedAt: { gte: new Date('2026-11-23T17:00:00Z'), lte: new Date('2026-11-30T16:59:59.999Z') } },
    }));
  });

  it('permits only Admin and serves an honest disabled state without the opt-in source', async () => {
    vi.stubEnv('FORECAST_DEMO_DATABASE_URL', '');
    try {
      const app = express();
      app.use('/api/forecasting', forecastingRouter);
      app.use((err: { statusCode?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
        res.sendStatus(err.statusCode ?? 500));
      await request(app).get('/api/forecasting/weekly').expect(401);
      await request(app).get('/api/forecasting/weekly').set('x-fixture-role', 'CASHIER').expect(403);
      await request(app).get('/api/forecasting/weekly').set('x-fixture-role', 'KITCHEN').expect(403);
      const admin = await request(app).get('/api/forecasting/weekly').set('x-fixture-role', 'ADMIN').expect(200);
      expect(admin.headers['cache-control']).toBe('no-store');
      expect(admin.body.data).toMatchObject({ source: 'synthetic', status: 'insufficient-data', items: [], days: expect.any(Array) });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
