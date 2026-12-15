import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { getSocketIO, markStaffSocketRevoked } from '../../lib/socket';
import { staffSessionRoom } from '../../lib/staff-session';
import type { AuthUser } from '../../middlewares/authenticate';

export async function setAccountLock(actor: AuthUser, id: number, locked: boolean) {
  if (actor.role !== Role.ADMIN) throw ApiError.forbidden();
  const result = await prisma.$transaction(async tx => {
    const target = await tx.user.findUnique({
      where: { id }, select: { id: true, role: true, lockedAt: true, sessionVersion: true }
    });
    if (!target) throw ApiError.notFound();
    if (locked && target.role === Role.ADMIN) {
      throw ApiError.forbidden('Administrator accounts cannot be locked in this release');
    }
    if (Boolean(target.lockedAt) === locked) return { id, locked, changed: false };
    const changed = await tx.user.updateMany({
      where: { id, role: target.role, sessionVersion: target.sessionVersion },
      data: { lockedAt: locked ? new Date() : null, sessionVersion: { increment: 1 } }
    });
    if (changed.count !== 1) throw ApiError.conflict('Account state changed; retry');
    await tx.auditLog.create({
      data: { action: locked ? 'USER_LOCKED' : 'USER_UNLOCKED', targetType: 'User', targetId: id,
        actorId: actor.id, actorName: actor.name, metadata: { locked } }
    });
    return { id, locked, changed: true };
  });
  if (locked) {
    markStaffSocketRevoked(id);
    getSocketIO()?.in(staffSessionRoom(id)).disconnectSockets(true);
  }
  return result;
}
