import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { ApiError } from './api-error';

export const staffSessionRoom = (id: number) => `staff-session:${id}`;

export async function resolveStaffSession(token: string) {
  let decoded: string | jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'], issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE
    });
  } catch {
    throw ApiError.unauthorized();
  }
  const id = typeof decoded !== 'string' && typeof decoded.sub === 'string' && /^\d+$/.test(decoded.sub)
    ? Number(decoded.sub) : NaN;
  if (typeof decoded === 'string' || !Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
    throw ApiError.unauthorized();
  }
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, name: true, role: true, lockedAt: true, sessionVersion: true }
  });
  // Existing tokens are version 0 until that account is locked for the first time.
  if (!user || user.lockedAt || (decoded.sessionVersion ?? 0) !== user.sessionVersion) {
    throw ApiError.unauthorized();
  }
  return { id: user.id, username: user.username, name: user.name, role: user.role };
}
