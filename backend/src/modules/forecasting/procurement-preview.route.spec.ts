import { readCurrentProcurementPreview } from './operational-procurement';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { forecastingRouter } from './forecasting.routes';
import { ApiError } from '../../lib/api-error';

const { demo } = vi.hoisted(() => ({ demo: vi.fn() }));
vi.mock('./weekly-forecast', () => ({ readWeeklyDemoForecast: demo }));
vi.mock('../../middlewares/authenticate', () => ({
  authenticate: (req: Request, _res: Response, next: NextFunction) => {
    const role = req.get('x-fixture-role');
    if (role) Object.assign(req, { user: { role } });
    next();
  }
}));
vi.mock('./planning-sources', () => ({ readOperationalPlan: () => Promise.resolve(readCurrentProcurementPreview()),
  readPlanningSources: vi.fn(), savePlanningSources: vi.fn(), planningSourcesSchema: { parse: vi.fn() } }));
const app = express();
app.use('/api/forecasting', forecastingRouter);
app.use((error: Error, _req: Request, res: Response, _next: NextFunction) =>
  res.status(error instanceof ApiError ? error.statusCode : 500).json({ message: error.message })
);
const url = '/api/forecasting/procurement-preview';

describe('Admin procurement preview HTTP contract', () => {
  it('reads only, ignores client guesses and never reads the demo dataset', async () => {
    const response = await request(app).get(url).query({ leadDays: 0, inbound: 0, source: 'verified-operational' }).set('x-fixture-role', 'ADMIN');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data).toMatchObject({
      status: 'blocked', readOnly: true, items: [], sources: { forecast: 'not-connected', inbound: 'not-connected', leadTime: 'not-connected' }
    });
    expect(response.body.data.blockers).toHaveLength(3);
    expect(demo).not.toHaveBeenCalled();
    const post = await request(app).post(url).set('x-fixture-role', 'ADMIN').send({ approve: true });
    expect(post.status).toBe(404);
  });

  it.each([['guest', 401], ['CASHIER', 403], ['KITCHEN', 403]] as const)('denies preview to %s', async (role, status) => {
    const pending = request(app).get(url);
    if (role !== 'guest') pending.set('x-fixture-role', role);
    expect((await pending).status).toBe(status);
  });
});

describe('frozen synthetic comparison is an independent Admin-only GET', () => {
  const path = '/api/forecasting/synthetic-comparison';
  it('returns both forecasts without consulting the live demo or unlocking procurement', async () => {
    const result = await request(app).get(path).set('x-fixture-role', 'ADMIN');
    expect(result.status).toBe(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.body.data).toMatchObject({ source: 'synthetic', readOnly: true,
      defaultModel: 'four_week_mean', model: 'random_forest_global_v1', historyThrough: '2026-11-30',
      holdout: { sampleCount: 392, weekCount: 8, rfWinWeeks: 6, requiredGain: .05 } });
    expect(demo).not.toHaveBeenCalled();
    expect((await request(app).get(url).set('x-fixture-role', 'ADMIN')).body.data.status).toBe('blocked');
    expect((await request(app).post(path).set('x-fixture-role', 'ADMIN')).status).toBe(404);
  });
  it.each([['guest', 401], ['CASHIER', 403], ['KITCHEN', 403]] as const)('denies %s', async (role, status) => {
    const req = request(app).get(path);
    if (role !== 'guest') req.set('x-fixture-role', role);
    expect((await req).status).toBe(status);
  });
});

describe('teaching workflow HTTP boundary', () => {
  const target = '/api/forecasting/synthetic-workflow';
  it('does not query the demo DB or enable the operational purchasing route', async () => {
    const read = await request(app).get(target).set('x-fixture-role', 'ADMIN');
    expect(read.status).toBe(200);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(read.body.data).toMatchObject({ readOnly: true, source: 'synthetic', decision: { selected: 'four_week_mean' } });
    expect(demo).not.toHaveBeenCalled();
    expect((await request(app).post(target).set('x-fixture-role', 'ADMIN')).status).toBe(404);
    expect((await request(app).get(url).set('x-fixture-role', 'ADMIN')).body.data.status).toBe('blocked');
  });
  it.each([['guest', 401], ['CASHIER', 403], ['KITCHEN', 403]] as const)('denies %s', async (role, status) => {
    const req = request(app).get(target);
    if (role !== 'guest') req.set('x-fixture-role', role);
    expect((await req).status).toBe(status);
  });
});
