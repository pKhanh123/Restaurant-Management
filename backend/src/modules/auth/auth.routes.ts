import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../../middlewares/authorize';
import { setAccountLock } from './account-lock.service';
import { AuthController } from './auth.controller';
import { authenticate } from '../../middlewares/authenticate';

export const authRouter = Router();

// POST /api/auth/login
authRouter.post('/login', AuthController.login);

// GET /api/auth/me (Protected)
authRouter.get('/me', authenticate, AuthController.getMe);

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