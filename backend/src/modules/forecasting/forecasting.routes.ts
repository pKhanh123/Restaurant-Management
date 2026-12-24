import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { readWeeklyDemoForecast } from './weekly-forecast';
import { readCurrentProcurementPreview } from './operational-procurement';

export const forecastingRouter = Router();

forecastingRouter.get('/weekly', authenticate, authorize('ADMIN'), async (_req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: await readWeeklyDemoForecast() });
  } catch (error) {
    next(error);
  }
});

forecastingRouter.get('/procurement-preview', authenticate, authorize('ADMIN'), (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ data: readCurrentProcurementPreview() });
});
