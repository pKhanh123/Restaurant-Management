import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';

const positiveId = z.number().int().positive().max(2147483647);
const cursorSchema = z.object({
  customerId: positiveId,
  time: z.string().datetime({ precision: 3 }),
  rank: z.number().int().min(1).max(5),
  id: positiveId
}).strict();
type Cursor = z.infer<typeof cursorSchema>;
export const timelineQuerySchema = z.object({
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(320).regex(/^[A-Za-z0-9_-]+$/).optional()
});

type EventKind = 'RESERVATION' | 'RESERVATION_DEPOSIT' | 'ORDER' | 'ORDER_PAYMENT' | 'SALE_RETURN';
type TraceKind = 'reservation' | 'invoice' | 'return';
type TimelineRow = {
  id: number;
  sortRank: number | bigint;
  occurredAt: Date;
  kind: EventKind;
  subtype: string | null;
  code: string;
  status: string;
  paymentStatus: string | null;
  method: string | null;
  amount: number | null;
  targetKind: TraceKind;
  targetId: number;
  scheduledAt: Date | null;
};

function parseCursor(customerId: number, value: string): Cursor {
  try {
    const cursor = cursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
    if (cursor.customerId !== customerId) throw new Error('Customer mismatch');
    return cursor;
  } catch {
    throw ApiError.badRequest('Mốc phân trang không hợp lệ. Hãy tải lại lịch sử.');
  }
}

function encodeCursor(customerId: number, event: TimelineRow) {
  return Buffer.from(JSON.stringify({
    customerId, time: event.occurredAt.toISOString(), rank: Number(event.sortRank), id: event.id
  }), 'utf8').toString('base64url');
}

// Orders link by Customer.id, not by phone, name, table or a nearby booking.
// Children follow their own persisted ownership chain through their parent.
// No guest token, phone, name, raw bank reference/account or internal note is returned.
export class CustomerTimelineService {
  static async list(customerId: number, input: z.infer<typeof timelineQuerySchema>) {
    const cursor = input.cursor ? parseCursor(customerId, input.cursor) : null;
    return prisma.$transaction(async (tx) => {
      if (!await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } })) {
        throw ApiError.notFound('Không tìm thấy khách hàng');
      }

      // At a tie, sort by source rank and source-table ID. A cursor is scoped to
      // its customer and the query still authorizes every source row afresh.
      const time = cursor ? new Date(cursor.time) : null;
      const window = (rank: number, at: Prisma.Sql, id: Prisma.Sql) => cursor && time ? Prisma.sql`
        AND (${at} < ${time} OR (${at} = ${time} AND (
          ${rank} < ${cursor.rank} OR (${rank} = ${cursor.rank} AND ${id} < ${cursor.id})
        )))` : Prisma.empty;
      const limit = input.pageSize + 1;
      // Bound each query and merge the small pages by timestamp/rank/ID. Keeping
      // source queries separate also supports the mixed collations of legacy tables.
      const sources = await Promise.all([
        tx.$queryRaw<TimelineRow[]>`
          SELECT r.id, 1 AS sortRank, r.createdAt AS occurredAt, 'RESERVATION' AS kind,
            NULL AS subtype, r.code, r.status, NULL AS paymentStatus, NULL AS method, r.depositAmount AS amount,
            'reservation' AS targetKind, r.id AS targetId, r.scheduledAt
          FROM Reservation r WHERE r.customerId = ${customerId} ${window(1, Prisma.sql`r.createdAt`, Prisma.sql`r.id`)}
          ORDER BY r.createdAt DESC, r.id DESC LIMIT ${limit}`,
        tx.$queryRaw<TimelineRow[]>`
          SELECT d.id, 2 AS sortRank, COALESCE(d.confirmedAt, d.createdAt) AS occurredAt, 'RESERVATION_DEPOSIT' AS kind,
            d.type AS subtype, r.code, d.status, NULL AS paymentStatus, d.paymentMethod AS method, d.amount,
            'reservation' AS targetKind, r.id AS targetId, NULL AS scheduledAt
          FROM ReservationDepositTransaction d INNER JOIN Reservation r ON r.id = d.reservationId
          WHERE r.customerId = ${customerId}
          ${window(2, Prisma.sql`COALESCE(d.confirmedAt, d.createdAt)`, Prisma.sql`d.id`)}
          ORDER BY occurredAt DESC, d.id DESC LIMIT ${limit}`,
        tx.$queryRaw<TimelineRow[]>`
          SELECT o.id, 3 AS sortRank, o.createdAt AS occurredAt, 'ORDER' AS kind, NULL AS subtype, o.code, o.status,
            o.paymentStatus, NULL AS method, o.finalAmount AS amount,
            'invoice' AS targetKind, o.id AS targetId, NULL AS scheduledAt
          FROM \`Order\` o WHERE o.customerId = ${customerId} ${window(3, Prisma.sql`o.createdAt`, Prisma.sql`o.id`)}
          ORDER BY o.createdAt DESC, o.id DESC LIMIT ${limit}`,
        tx.$queryRaw<TimelineRow[]>`
          SELECT p.id, 4 AS sortRank, COALESCE(p.confirmedAt, p.createdAt) AS occurredAt, 'ORDER_PAYMENT' AS kind,
            NULL AS subtype, o.code, p.status, NULL AS paymentStatus, p.paymentMethod AS method, p.amount,
            'invoice' AS targetKind, o.id AS targetId, NULL AS scheduledAt
          FROM OrderPaymentTransaction p INNER JOIN \`Order\` o ON o.id = p.orderId
          WHERE o.customerId = ${customerId}
          ${window(4, Prisma.sql`COALESCE(p.confirmedAt, p.createdAt)`, Prisma.sql`p.id`)}
          ORDER BY occurredAt DESC, p.id DESC LIMIT ${limit}`,
        tx.$queryRaw<TimelineRow[]>`
          SELECT h.id, 5 AS sortRank, h.returnedAt AS occurredAt, 'SALE_RETURN' AS kind,
            NULL AS subtype, h.returnCode AS code, h.status, NULL AS paymentStatus,
            CASE WHEN h.status = 'COMPLETED' AND h.refundedAmount > 0 THEN h.refundMethod ELSE NULL END AS method,
            h.refundedAmount AS amount, 'return' AS targetKind, h.id AS targetId, NULL AS scheduledAt
          FROM OrderReturn h INNER JOIN \`Order\` o ON o.id = h.orderId
          WHERE o.customerId = ${customerId} ${window(5, Prisma.sql`h.returnedAt`, Prisma.sql`h.id`)}
          ORDER BY h.returnedAt DESC, h.id DESC LIMIT ${limit}`
      ]);
      const rows = sources.flat().sort((a, b) =>
        b.occurredAt.getTime() - a.occurredAt.getTime() || Number(b.sortRank) - Number(a.sortRank) || b.id - a.id);
      const page = rows.slice(0, input.pageSize);
      return {
        events: page.map(({ sortRank: _rank, targetKind, targetId, ...event }) => {
          const deposit = event.kind === 'RESERVATION_DEPOSIT' && event.status === 'SUCCESS';
          const receipt = event.kind === 'ORDER_PAYMENT' && event.status === 'SUCCESS';
          const recordedRefund = event.kind === 'SALE_RETURN' && event.status === 'COMPLETED' && (event.amount ?? 0) > 0;
          const cashDirection = deposit && event.subtype === 'DEPOSIT' || receipt ? 'IN'
            : (deposit && (event.subtype === 'REFUND' || event.subtype === 'PARTIAL_REFUND')) || recordedRefund ? 'OUT' : null;
          return { ...event, cashDirection, target: { kind: targetKind, id: targetId } };
        }),
        nextCursor: rows.length > input.pageSize ? encodeCursor(customerId, page[page.length - 1]) : null
      };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
