import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify: vi.fn(), findUnique: vi.fn() }));
vi.mock('jsonwebtoken', () => ({ default: { verify: mocks.verify } }));
vi.mock('../config/env', () => ({ env: {} }));
vi.mock('../config/prisma', () => ({ prisma: { user: { findUnique: mocks.findUnique } } }));
import { resolveStaffSession } from './staff-session';

const user = { id: 3, username: 'tester', name: 'Tester', role: 'CASHIER', lockedAt: null, sessionVersion: 0 };
describe('staff session', () => {
  beforeEach(() => { mocks.verify.mockReturnValue({ sub: '3', role: 'ADMIN' }); mocks.findUnique.mockResolvedValue(user); });
  it('honors legacy sessions only at version zero and uses the stored role', async () => {
    await expect(resolveStaffSession('test')).resolves.toMatchObject({ id: 3, role: 'CASHIER' });
  });
  it('rejects a locked account', async () => {
    mocks.findUnique.mockResolvedValue({ ...user, lockedAt: new Date() });
    await expect(resolveStaffSession('test')).rejects.toMatchObject({ statusCode: 401 });
  });
  it('does not restore revoked sessions after unlock', async () => {
    mocks.findUnique.mockResolvedValue({ ...user, sessionVersion: 2 });
    await expect(resolveStaffSession('test')).rejects.toMatchObject({ statusCode: 401 });
    mocks.verify.mockReturnValue({ sub: '3', sessionVersion: 2 });
    await expect(resolveStaffSession('test')).resolves.toMatchObject({ id: 3 });
  });
});
