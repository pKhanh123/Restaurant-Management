import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../../middlewares/authorize';
import { setAccountLock } from './account-lock.service';
import { AuthController } from './auth.controller';
import { authenticate } from '../../middlewares/authenticate';
import { AccountsService } from './accounts.service';

export const authRouter = Router();

// POST /api/auth/login
authRouter.post('/login', AuthController.login);

// GET /api/auth/me (Protected)
authRouter.get('/me', authenticate, AuthController.getMe);

const password = z.string().min(12, 'Mật khẩu cần ít nhất 12 ký tự').max(72)
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Mật khẩu tối đa 72 byte UTF-8');
authRouter.get('/accounts', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const input = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), search: z.string().trim().max(120).default('') }).parse(req.query);
    res.json({ data: await AccountsService.list(input.page, input.search) });
  } catch (error) { next(error); }
});
authRouter.post('/accounts', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const input = z.object({ username: z.string().trim().min(3).max(60).regex(/^[a-zA-Z0-9._-]+$/), name: z.string().trim().min(1).max(100),
      role: z.enum(['CASHIER','KITCHEN','ADMIN']), password }).strict().parse(req.body);
    res.status(201).json({ data: await AccountsService.create(input, req.user!) });
  } catch (error) { next(error); }
});
authRouter.patch('/accounts/:id', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
    const input = z.object({ role: z.enum(['CASHIER','KITCHEN','ADMIN']).optional(), password: password.optional(), currentPassword: z.string().max(72).optional() })
      .strict().refine(value => Boolean(value.role || value.password), 'Cần chọn vai trò hoặc mật khẩu mới').parse(req.body);
    res.json({ data: await AccountsService.update(id, input, req.user!) });
  } catch (error) { next(error); }
});
authRouter.post('/password', authenticate, async (req, res, next) => {
  try {
    const input = z.object({ currentPassword: z.string().min(1).max(72), password }).strict().parse(req.body);
    res.json({ data: await AccountsService.update(req.user!.id, input, req.user!) });
  } catch (error) { next(error); }
});

authRouter.patch('/accounts/:id/lock', authenticate, authorize('ADMIN'), async (req, res, next) => {
  try {
    const id = z.coerce.number().int().min(1).max(2147483647).parse(req.params.id);
    const { locked } = z.object({ locked: z.boolean() }).strict().parse(req.body);
    const data = await setAccountLock(req.user!, id, locked);
    res.json({ data });
  } catch (error) {
    next(error);
  }
});
