import { describe, expect, it, vi } from 'vitest';
import { AuditService } from './audit.service';
import { getAuditLogsSchema } from './audit.schemas';

const { count, findMany } = vi.hoisted(() => ({
  count: vi.fn().mockResolvedValue(1), findMany: vi.fn()
}));
vi.mock('../../config/prisma', () => ({ prisma: { auditLog: { count, findMany } } }));

describe('audit journal from a report document', () => {
  it('rejects broad target-id lookups without a type and rejects non-integers', () => {
    expect(getAuditLogsSchema.safeParse({ targetId: '7' }).success).toBe(false);
    expect(getAuditLogsSchema.safeParse({ targetId: '7', targetType: ' ' }).success).toBe(false);
    expect(getAuditLogsSchema.safeParse({ targetId: '1e2', targetType: 'Order' }).success).toBe(false);
    expect(getAuditLogsSchema.safeParse({ targetId: ['7'], targetType: 'Order' }).success).toBe(false);
  });

  it('intersects id and type without losing actor/action on the exact document', async () => {
    const invoiceLog = { id: 17, targetType: 'Order', targetId: 7, actorName: 'Thu ngân A', action: 'ORDER_VOIDED' };
    const returnLog = { id: 18, targetType: 'OrderReturn', targetId: 7, actorName: 'Quản lý B', action: 'ORDER_RETURN_COMPLETED' };
    findMany.mockImplementation(({ where }) => Promise.resolve([invoiceLog, returnLog].filter(log =>
      where.AND.every((part: Record<string, unknown>) => Object.entries(part).every(([field, value]) =>
        (log as Record<string, unknown>)[field] === value)
      )
    )));
    const result = await AuditService.getLogs(getAuditLogsSchema.parse({ targetType: 'OrderReturn', targetId: '7' }));
    expect(result.logs).toEqual([returnLog]);
    expect(count).toHaveBeenCalledWith({ where: { AND: [{ targetType: 'OrderReturn' }, { targetId: 7 }] } });
  });
});
