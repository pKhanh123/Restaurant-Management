import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { parseCashbookRouteId } from './cashbook.schemas';
import { reconcileSalesDay, sourceForVoucher, vnDay } from './sales-reconciliation.service';
export const salesReconciliationRouter = Router();
salesReconciliationRouter.get('/vouchers/:id/source', async (req, res, next) => {
  try {
    const id = parseCashbookRouteId(req.params.id);
    const {
      prisma
    } = await import('../../config/prisma');
    const data = await prisma.$transaction(tx => sourceForVoucher(tx, id, req.user?.role === 'ADMIN'), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead
    });
    res.json({
      data
    });
  } catch (err) {
    next(err);
  }
});
salesReconciliationRouter.get('/reconciliation', async (req, res, next) => {
  try {
    vnDay(req.query.date);
    const date = req.query.date as string;
    const {
      prisma
    } = await import('../../config/prisma');
    const data = await prisma.$transaction(tx => reconcileSalesDay(tx, date), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: 15000
    });
    res.json({
      data
    });
  } catch (err) {
    next(err);
  }
});
