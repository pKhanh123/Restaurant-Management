import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { z } from 'zod';
import { CustomerTimelineService, timelineQuerySchema } from './customer-timeline.service';
import { CustomersController } from './customers.controller';

export const customersRouter = Router();

customersRouter.get('/selectable', authenticate, authorize('CASHIER', 'ADMIN'), CustomersController.selectable);
customersRouter.post('/pos', authenticate, authorize('CASHIER', 'ADMIN'), CustomersController.createForPos);
customersRouter.get('/groups', authenticate, authorize('ADMIN'), CustomersController.groups);
customersRouter.get('/', authenticate, authorize('ADMIN'), CustomersController.list);
customersRouter.get('/:id/timeline', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
    const query = timelineQuerySchema.parse(req.query);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: await CustomerTimelineService.list(id, query) });
  } catch (error) { next(error); }
});
customersRouter.post('/', authenticate, authorize('ADMIN'), CustomersController.create);
customersRouter.post('/groups', authenticate, authorize('ADMIN'), CustomersController.createGroup);
