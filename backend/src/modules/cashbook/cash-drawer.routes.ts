import { Router } from 'express';
import { z } from 'zod';
import { emitToRoom } from '../../lib/socket';
import { ApiError } from '../../lib/api-error';
import { parseCashbookRouteId } from './cashbook.schemas';
import { CashDrawerService } from './cash-drawer.service';

const id = z.number().int().min(1).max(2_147_483_647);
const vnd = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const requestId = z.string().trim().min(8).max(128);
const pagination = z.object({ page: z.coerce.number().int().min(1).max(10_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25) }).strict();
const list = pagination.extend({ accountId: z.coerce.number().int().min(1).max(2_147_483_647).optional(), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const open = z.object({ accountId: id, openingFloat: vnd, requestId }).strict();
const close = z.object({ countedCash: vnd, expectedCash: z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER).optional(), varianceReason: z.string().trim().max(500).optional(), requestId }).strict();
function checked<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw ApiError.badRequest('Thông tin phiên két không hợp lệ: ' + result.error.issues.map(e => e.path.join('.')).join(', '));
  return result.data;
}

// Parent cashbook router authenticates and restricts access to ADMIN / CASHIER.
export const cashDrawerRouter = Router();
cashDrawerRouter.get('/', async (req, res, next) => {
  try { res.json({ data: await CashDrawerService.list(checked(list, req.query)) }); } catch (e) { next(e); }
});
cashDrawerRouter.get('/:id', async (req, res, next) => {
  try { res.json({ data: await CashDrawerService.detail(parseCashbookRouteId(req.params.id), checked(pagination, req.query),req.user!.role) }); } catch (e) { next(e); }
});
cashDrawerRouter.post('/', async (req, res, next) => {
  try {
    const data = await CashDrawerService.open(req.user!, checked(open, req.body));
    emitToRoom('restaurant:cash-documents', 'drawer:changed', { shiftId: data.id, accountId: data.accountId, revision: new Date().toISOString() });
    res.status(201).json({ data });
  } catch (e) { next(e); }
});
cashDrawerRouter.post('/:id/close', async (req, res, next) => {
  try {
    const data = await CashDrawerService.close(req.user!, parseCashbookRouteId(req.params.id), checked(close, req.body));
    emitToRoom('restaurant:cash-documents', 'drawer:changed', { shiftId: data.id, accountId: data.accountId, revision: new Date().toISOString() });
    res.json({ data });
  } catch (e) { next(e); }
});
