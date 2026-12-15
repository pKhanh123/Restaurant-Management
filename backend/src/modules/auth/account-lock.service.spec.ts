import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@prisma/client';
const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(), updateMany: vi.fn(), audit: vi.fn(), disconnect: vi.fn(), room: vi.fn()
}));
vi.mock('../../config/prisma', () => ({ prisma: {
  $transaction: (fn: (tx: unknown) => unknown) => fn({
    user: { findUnique: mocks.findUnique, updateMany: mocks.updateMany },
    auditLog: { create: mocks.audit }
  })
} }));
vi.mock('../../lib/socket', () => ({ getSocketIO: () => ({ in: mocks.room }), markStaffSocketRevoked: vi.fn() }));
vi.mock('../../lib/staff-session', () => ({ staffSessionRoom: (id: number) => `staff-session:${id}` }));
import { setAccountLock } from './account-lock.service';

const actor = { id: 1, username: 'admin', name: 'Admin', role: Role.ADMIN };
const target = { id: 3, role: Role.KITCHEN, lockedAt: null, sessionVersion: 0 };
describe('account lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue(target);
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.room.mockReturnValue({ disconnectSockets: mocks.disconnect });
  });
  it('locks, records an audit event and disconnects the target', async () => {
    await expect(setAccountLock(actor, target.id, true)).resolves.toMatchObject({ changed: true });
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { lockedAt: expect.any(Date), sessionVersion: { increment: 1 } }
    }));
    expect(mocks.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'USER_LOCKED', actorId: actor.id }) });
    expect(mocks.room).toHaveBeenCalledWith('staff-session:3');
    expect(mocks.disconnect).toHaveBeenCalledWith(true);
  });
  it('prevents all administrator locks and rejects non-administrators', async () => {
    mocks.findUnique.mockResolvedValue({ ...target, role: Role.ADMIN });
    await expect(setAccountLock(actor, target.id, true)).rejects.toMatchObject({ statusCode: 403 });
    await expect(setAccountLock({ ...actor, role: Role.CASHIER }, target.id, true)).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it('advances the version on unlock as well', async () => {
    mocks.findUnique.mockResolvedValue({ ...target, lockedAt: new Date(), sessionVersion: 1 });
    await expect(setAccountLock(actor, target.id, false)).resolves.toMatchObject({ changed: true });
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { lockedAt: null, sessionVersion: { increment: 1 } }
    }));
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });
});
