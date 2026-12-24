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
