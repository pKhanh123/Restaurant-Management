import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { readWeeklyDemoForecast } from './weekly-forecast';
import { readSyntheticComparison } from './synthetic-comparison';
import { readSyntheticWorkflow } from './synthetic-workflow';
import { planningSourcesSchema, readOperationalPlan, readPlanningSources, savePlanningSources } from './planning-sources';

export const forecastingRouter = Router();

forecastingRouter.get('/weekly', authenticate, authorize('ADMIN'), async (_req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: await readWeeklyDemoForecast() });
  } catch (error) {
    next(error);
  }
});

forecastingRouter.get('/procurement-preview', authenticate, authorize('ADMIN'), async (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try { res.json({ data: await readOperationalPlan() }); } catch (error) { next(error); }
});

forecastingRouter.get('/planning-sources', authenticate, authorize('ADMIN'), async (_req,res,next) => {
  try { res.setHeader('Cache-Control','no-store'); res.json({ data:await readPlanningSources() }); } catch(error) { next(error); }
});
forecastingRouter.put('/planning-sources', authenticate, authorize('ADMIN'), async (req,res,next) => {
  try { res.json({ data:await savePlanningSources(planningSourcesSchema.parse(req.body),req.user!) }); } catch(error) { next(error); }
});

// Fixed synthetic replay only. Never use this as a procurement or operational forecast.
forecastingRouter.get('/synthetic-comparison', authenticate, authorize('ADMIN'), (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ data: readSyntheticComparison() });
});

// Full teaching workflow, separate from production reporting and purchasing.
forecastingRouter.get('/synthetic-workflow', authenticate, authorize('ADMIN'), (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ data: readSyntheticWorkflow() });
});
