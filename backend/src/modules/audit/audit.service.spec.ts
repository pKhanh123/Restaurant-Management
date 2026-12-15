import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditService } from './audit.service';
import { getAuditLogsSchema } from './audit.schemas';

const { count, findMany } = vi.hoisted(() => ({
  count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([])
}));

vi.mock('../../config/prisma', () => ({ prisma: { auditLog: { count, findMany } } }));

describe('AuditService journal filters', () => {
  beforeEach(() => vi.clearAllMocks());

  it('intersects category and exact filters and consistently orders tied timestamps', async () => {
    await AuditService.getLogs(getAuditLogsSchema.parse({ category: 'ACCOUNT', action: 'USER_LOCKED', page: '2' }));
    const where = { AND: [{ targetType: 'User' }, { action: 'USER_LOCKED' }] };
    expect(count).toHaveBeenCalledWith({ where });
    expect(findMany).toHaveBeenCalledWith({
      where, skip: 20, take: 20, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    });
  });

  it('includes operational order targets beyond voids', async () => {
    await AuditService.getLogs(getAuditLogsSchema.parse({ category: 'ORDER' }));
    expect(count).toHaveBeenCalledWith({
      where: { AND: [{ OR: [{ targetType: { in: ['Order', 'OrderItem', 'OrderReturn'] } }, { action: 'TABLE_TRANSFERRED' }] }] }
    });
  });
});
