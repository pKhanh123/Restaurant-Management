import { Request, Response, NextFunction } from 'express';
import { resolveStaffSession } from '../lib/staff-session';

import { ApiError } from '../lib/api-error';
import { Role } from '@prisma/client';

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  let token: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else if (typeof req.query.token === 'string' && req.query.token.length > 0) {
    token = req.query.token;
  }

  if (!token) {
    return next(ApiError.unauthorized('Yêu cầu cung cấp Bearer Token hợp lệ'));
  }

  void resolveStaffSession(token).then(user => { req.user = user; next(); }, next);
}

export function optionalAuthenticate(req: Request, res: Response, next: NextFunction): void {
  if (!req.headers.authorization && !req.query.token) {
    next();
    return;
  }

  authenticate(req, res, next);
}

