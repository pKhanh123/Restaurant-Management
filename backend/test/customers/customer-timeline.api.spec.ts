import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { bearer } from '../helpers/cash-trace-fixture';
import { prismaTest, truncateAllTables } from '../helpers/database';

const stamp = new Date('2026-10-03T12:10:00.000Z');
const path = (id: number) => `/api/customers/${id}/timeline`;

describe('customer timeline', () => {
  beforeEach(truncateAllTables);
  async function fixture() {
    const admin = await prismaTest.user.create({ data: { username: 'customer-admin', passwordHash: 'x', name: 'Quản lý', role: 'ADMIN' } });
    const cashier = await prismaTest.user.create({ data: { username: 'customer-cashier', passwordHash: 'x', name: 'Thu ngân', role: 'CASHIER' } });
    const kitchen = await prismaTest.user.create({ data: { username: 'customer-kds', passwordHash: 'x', name: 'Bếp', role: 'KITCHEN' } });
    const a = await prismaTest.customer.create({ data: { code: 'KH-HISTORY-A', name: 'Cùng tên', phone: '0900000101' } });
    const b = await prismaTest.customer.create({ data: { code: 'KH-HISTORY-B', name: 'Cùng tên', phone: '0900000202' } });
    const visit = async (customerId: number, code: string) => prismaTest.reservation.create({ data: { customerId, code,
      accessToken: 'token-test-history-' + code + '-123456789', contactName: a.name, contactPhone: a.phone!,
      scheduledAt: new Date('2026-10-04T09:00:00.000Z'), status: 'COMPLETED', depositStatus: 'APPLIED_TO_BILL',
      depositAmount: 120000, partySize: 2, createdAt: stamp } });
    const bookingA = await visit(a.id, 'HIS-A');
    const bookingB = await visit(b.id, 'HIS-B-PRIVATE');
    const order = async (customerId: number | null, code: string, reservationId?: number) => prismaTest.order.create({ data: {
      customerId, code, reservationId, status: 'COMPLETED', paymentStatus: 'PAID', paymentMethod: 'CASH',
      finalAmount: 190000, totalAmount: 190000, vatAmount: 0, createdAt: stamp } });
    const orderA = await order(a.id, 'HD-HIS-A', bookingA.id), orderB = await order(b.id, 'HD-HIS-B-PRIVATE', bookingB.id);
    await order(null, 'HD-UNLINKED', bookingA.id);
    const transactions = await prismaTest.reservationDepositTransaction.createMany({ data: [
      { reservationId: bookingA.id, amount: 120000, type: 'DEPOSIT', status: 'SUCCESS', paymentMethod: 'BANK_TRANSFER', createdAt: stamp, confirmedAt: stamp, externalReference: 'INTERNAL-CODE-PRIVATE' },
      { reservationId: bookingA.id, orderId: orderA.id, amount: 70000, type: 'APPLY_TO_BILL', status: 'SUCCESS', createdAt: stamp, confirmedAt: stamp },
      { reservationId: bookingA.id, amount: 50000, type: 'PARTIAL_REFUND', status: 'PENDING', createdAt: stamp },
      { reservationId: bookingB.id, amount: 120000, type: 'DEPOSIT', status: 'SUCCESS', paymentMethod: 'BANK_TRANSFER', createdAt: stamp, confirmedAt: stamp }
    ] });
    expect(transactions.count).toBe(4);
    await prismaTest.orderPaymentTransaction.createMany({ data: [
      { orderId: orderA.id, amount: 120000, status: 'SUCCESS', paymentMethod: 'CASH', createdAt: stamp, confirmedAt: stamp },
      { orderId: orderA.id, amount: 40000, status: 'REJECTED', paymentMethod: 'BANK_TRANSFER', createdAt: stamp, confirmedAt: stamp },
      { orderId: orderB.id, amount: 190000, status: 'SUCCESS', paymentMethod: 'CASH', createdAt: stamp, confirmedAt: stamp }
    ] });
    const refund = await prismaTest.orderReturn.create({ data: {
      orderId: orderA.id, returnCode: 'TH-HIS-A', totalRefundDue: 30000, refundedAmount: 30000, status: 'COMPLETED',
      refundMethod: 'CASH', returnedAt: stamp, completedAt: stamp, createdAt: stamp
    } });
    return { admin, cashier, kitchen, a, b, bookingA, bookingB, orderA, refund };
  }

  it('denies table QR, unauthenticated requests, Cashier and Kitchen; detailed history is Admin only', async () => {
    const f = await fixture();
    await request(app).get(path(f.a.id)).expect(401);
    await request(app).get(path(f.a.id)).set('X-Reservation-Token', f.bookingB.accessToken).expect(401);
    for (const user of [f.cashier, f.kitchen]) await request(app).get(path(f.a.id)).set('Authorization', bearer(user)).expect(403);
    await request(app).get(path(f.a.id)).set('Authorization', bearer(f.admin)).expect(200);
  });

  it('uses explicit customer ownership, preserves same-time records and differentiates pending, applied and actual movements', async () => {
    const f = await fixture();
    const get = (id: number, query: object = {}) => request(app).get(path(id)).set('Authorization', bearer(f.admin)).query(query);
    const events: Array<Record<string, any>> = [];
    let nextCursor: string | null = null;
    let firstCursor: string | null = null;
    for (let i = 0; i < 6; i++) {
      const response: request.Response = await get(f.a.id, { pageSize: 2, ...(nextCursor ? { cursor: nextCursor } : {}) }).expect(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.data.events.length).toBeLessThanOrEqual(2);
      events.push(...response.body.data.events);
      nextCursor = response.body.data.nextCursor;
      if (!i) firstCursor = nextCursor;
      if (!nextCursor) break;
    }
    expect(firstCursor).not.toBeNull();
    expect(nextCursor).toBeNull();
    expect(events).toHaveLength(8);
    expect(new Set(events.map(e => e.kind + ':' + e.id)).size).toBe(8);
    expect(events.map(e => e.kind)).toEqual(['SALE_RETURN','ORDER_PAYMENT','ORDER_PAYMENT','ORDER','RESERVATION_DEPOSIT','RESERVATION_DEPOSIT','RESERVATION_DEPOSIT','RESERVATION']);
    expect(events.every(e => e.occurredAt === stamp.toISOString())).toBe(true);
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'RESERVATION', target: { kind: 'reservation', id: f.bookingA.id } }),
      expect.objectContaining({ kind: 'ORDER', status: 'COMPLETED', paymentStatus: 'PAID', target: { kind: 'invoice', id: f.orderA.id } }),
      expect.objectContaining({ kind: 'RESERVATION_DEPOSIT', subtype: 'APPLY_TO_BILL', amount: 70000, cashDirection: null }),
      expect.objectContaining({ kind: 'RESERVATION_DEPOSIT', subtype: 'PARTIAL_REFUND', status: 'PENDING', cashDirection: null }),
      expect.objectContaining({ kind: 'ORDER_PAYMENT', amount: 120000, status: 'SUCCESS', cashDirection: 'IN' }),
      expect.objectContaining({ kind: 'ORDER_PAYMENT', status: 'REJECTED', cashDirection: null }),
      expect.objectContaining({ kind: 'SALE_RETURN', target: { kind: 'return', id: f.refund.id }, amount: 30000, cashDirection: 'OUT' })
    ]));
    expect(JSON.stringify(events)).not.toMatch(/HIS-B|HD-UNLINKED|INTERNAL-CODE-PRIVATE|token-test-history|0900000101|contactPhone|confirmedByUserId/);
    await get(f.b.id, { cursor: firstCursor }).expect(400);
    await get(f.a.id, { cursor: 'malformed' }).expect(400);
    await get(f.a.id, { pageSize: 51 }).expect(400);
    await get(2147483647).expect(404);
  });
});
