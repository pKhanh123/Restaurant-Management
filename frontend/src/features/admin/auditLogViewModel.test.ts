import { describe, expect, it } from 'vitest';
import type { AuditLogDto } from '../../api/contracts';
import { auditActionTitle, auditActorLabel, auditReason, auditTargetLabel, auditTimestamp } from './auditLogViewModel';

const entry: AuditLogDto = { id: 8, action: 'ORDER_VOIDED', targetType: 'Order', targetId: 9,
  actorName: 'Hà', actorId: 3, createdAt: '2026-12-15T02:05:06.000Z',
  metadata: { reason: '  Khách đổi ý  ', actorRole: 'CASHIER', token: 'private' } };

describe('audit journal presentation', () => {
  it('labels the action, recorded actor, role, target and explicit reason', () => {
    expect(auditActionTitle(entry.action)).toBe('Hủy đơn hàng');
    expect(auditActorLabel(entry)).toBe('Hà #3 · Thu ngân');
    expect(auditTargetLabel(entry)).toBe('Đơn hàng #9');
    expect(auditReason(entry)).toBe('Khách đổi ý');
  });

  it('does not infer roles, system identity, or secrets from legacy events', () => {
    const legacy = { ...entry, action: 'OLD_PUNCH_EVENT', targetType: 'OldRecord', actorName: null, actorId: null,
      metadata: { actorRole: 'ROOT', credential: 'secret', reason: 'private payload' } };
    expect(auditActionTitle(legacy.action)).toBe('Thao tác chưa có mô tả');
    expect(auditActionTitle('constructor')).toBe('Thao tác chưa có mô tả');
    expect(auditActorLabel(legacy)).toBe('Không ghi nhận');
    expect(auditActorLabel({ ...legacy, actorId: 23 })).toBe('Tài khoản #23');
    expect(auditTargetLabel(legacy)).toBe('OldRecord #9');
    expect(auditReason(legacy)).toBeUndefined();
    expect(auditReason({ ...entry, metadata: { reason: { token: 'secret' } } })).toBeUndefined();
  });

  it('names drawer movements and explains an approved count variance', () => {
    const closed = { ...entry, action:'CASHBOOK_DRAWER_CLOSED', targetType:'CashDrawerShift', metadata:{ reason:'Thiếu tiền lẻ' } };
    expect(auditActionTitle('CASHBOOK_DRAWER_OPENED')).toBe('Mở phiên két tiền mặt');
    expect(auditActionTitle(closed.action)).toBe('Chốt phiên két tiền mặt');
    expect(auditTargetLabel(closed)).toBe('Phiên két tiền mặt #9');
    expect(auditReason(closed)).toBe('Thiếu tiền lẻ');
  });

  it('displays the absolute audit timestamp in Vietnamese restaurant time', () => {
    expect(auditTimestamp(entry.createdAt)).toContain('09:05:06');
    expect(auditTimestamp(entry.createdAt)).toContain('15/12/2026');
    expect(auditTimestamp(entry.createdAt)).toContain('UTC+7');
    expect(auditTimestamp('invalid')).toBe('Không rõ thời gian');
  });
});
