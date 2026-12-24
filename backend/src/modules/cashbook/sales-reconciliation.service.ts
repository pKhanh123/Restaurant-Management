import { isProcurementType, procurementSource, type ProcurementSource } from '../inventory/procurement-links.service';
import { Prisma, type CashVoucherSourceType } from '@prisma/client';
import { ApiError } from '../../lib/api-error';
import { sourceTransactionKey } from './cashbook.domain';
import { analyzeLinks, invoiceOutstanding, invoiceTotals, isSalesType, salesTypes, voucherSourceId, type Issue, type MoneySource } from './sales-reconciliation.domain';
type Db = Prisma.TransactionClient;
const voucherFields = {
  id: true,
  occurredAt: true,
  code: true,
  amount: true,
  direction: true,
  status: true,
  accountId: true,
  paymentMethod: true,
  sourceType: true,
  sourceKey: true,
  sourceTransactionId: true
} as const;
const paymentFields = {
  id: true,
  orderId: true,
  status: true,
  amount: true,
  paymentMethod: true,
  financialAccountId: true,
  confirmedAt: true,
  createdAt: true
} as const;
const depositFields = {
  id: true,
  orderId: true,
  type: true,
  status: true,
  amount: true,
  paymentMethod: true,
  financialAccountId: true,
  confirmedAt: true,
  createdAt: true,
  reservation: {
    select: {
      code: true
    }
  }
} as const;
const refundFields = {
  id: true,
  orderId: true,
  status: true,
  refundedAmount: true,
  totalRefundDue: true,
  refundMethod: true,
  financialAccountId: true,
  completedAt: true,
  returnedAt: true
} as const;
type P = Prisma.OrderPaymentTransactionGetPayload<{
  select: typeof paymentFields;
}>;
type D = Prisma.ReservationDepositTransactionGetPayload<{
  select: typeof depositFields;
}>;
type R = Prisma.OrderReturnGetPayload<{
  select: typeof refundFields;
}>;
function payment(r: P): MoneySource {
  return {
    kind: 'PAYMENT',
    sourceType: 'ORDER_PAYMENT',
    id: r.id,
    orderId: r.orderId,
    amount: r.amount,
    status: r.status,
    occurredAt: r.confirmedAt ?? r.createdAt,
    method: r.paymentMethod,
    accountId: r.financialAccountId,
    refundDue: 0,
    reservationCode: null
  };
}
function deposits(rows: D[]): MoneySource[] {
  return rows.flatMap(r => {
    if (r.type === 'FORFEIT') return [];
    const common = {
      id: r.id,
      amount: r.amount,
      status: r.status,
      occurredAt: r.confirmedAt ?? r.createdAt,
      method: r.paymentMethod,
      accountId: r.financialAccountId,
      orderId: r.orderId,
      refundDue: 0,
      reservationCode: r.reservation.code
    };
    const classification: Pick<MoneySource, 'kind' | 'sourceType'> = r.type === 'APPLY_TO_BILL' ? {
      kind: 'DEPOSIT_APPLIED',
      sourceType: null
    } : r.type === 'DEPOSIT' ? {
      kind: 'DEPOSIT_RECEIVED',
      sourceType: 'RESERVATION_DEPOSIT'
    } : {
      kind: 'DEPOSIT_REFUND',
      sourceType: 'RESERVATION_REFUND'
    };
    return [{
      ...common,
      ...classification
    }];
  });
}
function refund(r: R): MoneySource {
  return {
    kind: 'SALES_REFUND',
    sourceType: 'SALES_RETURN_REFUND',
    id: r.id,
    orderId: r.orderId,
    amount: r.refundedAmount,
    status: r.status,
    occurredAt: r.completedAt ?? r.returnedAt,
    method: r.refundMethod,
    accountId: r.financialAccountId,
    refundDue: r.totalRefundDue,
    reservationCode: null
  };
}
function voucherConditions(sources: MoneySource[]): Prisma.CashVoucherWhereInput[] {
  const groups = new Map<CashVoucherSourceType, number[]>();
  for (const s of sources) {
    if (!s.sourceType) continue;
    const group = groups.get(s.sourceType);
    if (group) group.push(s.id);else groups.set(s.sourceType, [s.id]);
  }
  return Array.from(groups).flatMap(([sourceType, ids]) => [{
    sourceType,
    sourceTransactionId: {
      in: ids
    }
  }, {
    sourceKey: {
      in: ids.map(id => sourceTransactionKey(sourceType, id))
    }
  }]);
}

// Collect cash receipts and deposit allocations as separate sources. Only an
// allocation matching BOTH the invoice and its reservation can pay that invoice.
export async function collectInvoiceCredits(tx: Db, orders: {
  id: number;
  reservationId: number | null;
}[], includeRefunds = false) {
  const result = new Map<number, {
    directReceived: number;
    depositApplied: number;
    refunded: number;
  }>();
  for (let i = 0; i < orders.length; i += 500) {
    const batch = orders.slice(i, i + 500),
      ids = batch.map(o => o.id);
    const reservations = new Map(batch.map(o => [o.id, o.reservationId]));
    const [receipts, allocations, refunds] = await Promise.all([tx.orderPaymentTransaction.groupBy({
      by: ['orderId'],
      where: {
        orderId: {
          in: ids
        },
        status: 'SUCCESS'
      },
      _sum: {
        amount: true
      }
    }), tx.reservationDepositTransaction.groupBy({
      by: ['orderId', 'reservationId'],
      where: {
        orderId: {
          in: ids
        },
        type: 'APPLY_TO_BILL',
        status: 'SUCCESS'
      },
      _sum: {
        amount: true
      }
    }), includeRefunds ? tx.orderReturn.groupBy({
      by: ['orderId'],
      where: {
        orderId: {
          in: ids
        },
        status: 'COMPLETED'
      },
      _sum: {
        refundedAmount: true
      }
    }) : []]);
    for (const o of batch) result.set(o.id, {
      directReceived: 0,
      depositApplied: 0,
      refunded: 0
    });
    for (const p of receipts) result.get(p.orderId)!.directReceived = p._sum.amount ?? 0;
    for (const c of allocations) if (c.orderId !== null && reservations.get(c.orderId) === c.reservationId) {
      result.get(c.orderId)!.depositApplied += c._sum.amount ?? 0;
    }
    for (const r of refunds) result.get(r.orderId)!.refunded = r._sum.refundedAmount ?? 0;
  }
  return result;
}
async function invoiceCohort(tx: Db, day: {
  gte: Date;
  lt: Date;
}, activatedAt: Date | null) {
  const orders = bounded(await tx.order.findMany({
    where: {
      createdAt: day
    },
    select: {
      id: true,
      finalAmount: true,
      status: true,
      paymentStatus: true,
      reservationId: true,
      createdAt: true,
      paidAt: true
    },
    take: CAP + 1
  }));
  const credits = await collectInvoiceCredits(tx, orders, true);
  const summary = {
    invoiceCount: orders.length,
    invoiceAmount: 0,
    directReceived: 0,
    depositApplied: 0,
    refunded: 0,
    netReceived: 0,
    outstanding: 0 as number | null,
    unverifiedCount: 0
  };
  const issues: Issue[] = [];
  for (const o of orders) {
    const c = credits.get(o.id)!,
      paid = c.directReceived + c.depositApplied;
    const voided = o.status === 'CANCELLED' || o.paymentStatus === 'VOIDED';
    if (!voided) summary.invoiceAmount += o.finalAmount;
    summary.directReceived += c.directReceived;
    summary.depositApplied += c.depositApplied;
    summary.refunded += c.refunded;
    if (c.refunded > paid) issues.push(refundEvidenceGap(o.id));
    const balance = invoiceOutstanding(o.finalAmount, o.paymentStatus, o.status, paid);
    if (balance === null) {
      summary.unverifiedCount++;
      summary.outstanding = null;
      if (coveredByCashbook(o, activatedAt)) issues.push(paymentGap(o.id));
    } else if (summary.outstanding !== null) summary.outstanding += balance;
  }
  summary.netReceived = summary.directReceived + summary.depositApplied - summary.refunded;
  return {
    summary,
    issues
  };
}
function coveredByCashbook(order: {
  paidAt: Date | null;
  createdAt: Date;
}, activatedAt: Date | null) {
  // A missing legacy payment record makes the balance unknown, not an
  // exception to retroactively repair. Creation is a lower bound when paidAt is absent.
  return !!activatedAt && (order.paidAt ?? order.createdAt) >= activatedAt;
}
function refundEvidenceGap(orderId: number): Issue {
  return {code:'REFUND_EXCEEDS_VERIFIED_CREDIT', message:'Tổng đã hoàn vượt số tiền có chứng từ thu và cọc đã áp. Kiểm tra chứng từ nguồn trước khi hoàn tiếp.', orderId, voucherId:null, sourceType:'ORDER', sourceTransactionId:orderId};
}
function paymentGap(orderId: number): Issue {
  return {
    code: 'PAID_EVIDENCE_GAP',
    message: 'Hóa đơn ghi đã thanh toán nhưng tổng giao dịch thành công và cọc áp dụng không khớp.',
    orderId,
    voucherId: null,
    sourceType: 'ORDER',
    sourceTransactionId: orderId
  };
}
type InvoiceHeader = {
  id: number;
  finalAmount: number;
  paymentStatus: string;
  status: string;
  reservationId: number | null;
  createdAt: Date;
  paidAt: Date | null;
};
export async function reconcileInvoice(tx: Db, order: InvoiceHeader) {
  const [payments, dep, returns, settings] = await Promise.all([tx.orderPaymentTransaction.findMany({
    where: {
      orderId: order.id
    },
    select: paymentFields
  }), order.reservationId === null ? [] : tx.reservationDepositTransaction.findMany({
    where: {
      reservationId: order.reservationId,
      OR: [{
        type: 'APPLY_TO_BILL',
        orderId: order.id
      }, {
        type: {
          in: ['DEPOSIT', 'REFUND', 'PARTIAL_REFUND']
        }
      }]
    },
    select: depositFields
  }), tx.orderReturn.findMany({
    where: {
      orderId: order.id
    },
    select: refundFields
  }), tx.cashbookSetting.findUnique({
    where: {
      id: 1
    },
    select: {
      activatedAt: true
    }
  })]);
  const sources = [...payments.map(payment), ...deposits(dep), ...returns.map(refund)];
  const conditions = voucherConditions(sources);
  const vouchers = conditions.length ? await tx.cashVoucher.findMany({
    where: {
      OR: conditions
    },
    select: voucherFields
  }) : [];
  const {
    entries,
    issues
  } = analyzeLinks(sources, vouchers, settings?.activatedAt ?? null);
  const totals = invoiceTotals(order.finalAmount, order.paymentStatus, order.status, sources);
  if (totals.outstanding === null && coveredByCashbook(order, settings?.activatedAt ?? null)) {
    issues.push(paymentGap(order.id));
  }
  if (totals.refunded > totals.directReceived + totals.depositApplied) {
    issues.push(refundEvidenceGap(order.id));
  }
  return {
    reservationId: order.reservationId,
    totals,
    entries,
    issues
  };
}
type SourceLink = {
  procurement?: ProcurementSource;
  salesReturn?: { id: number; code: string };
  orders: {
    id: number;
    code: string;
  }[];
  reservation: {
    id: number;
    code: string;
  } | null;
  reason: string | null;
};
export async function sourceForVoucher(tx: Db, id: number, canReadInventory = false): Promise<SourceLink> {
  const missing = (reason: string): SourceLink => ({
    orders: [],
    reservation: null,
    reason
  });
  const row = await tx.cashVoucher.findUnique({
    where: {
      id
    },
    select: {
      ...voucherFields,
      reversalOf: {
        select: voucherFields
      }
    }
  });
  if (!row) throw ApiError.notFound('Không tìm thấy phiếu sổ quỹ.');
  const v = row.sourceType === 'REVERSAL' ? row.reversalOf : row;
  if (v && isProcurementType(v.sourceType)) {
    if (!canReadInventory) return missing('Chứng từ nguồn thuộc phân quyền quản lý kho.');
    if (row.sourceType === 'REVERSAL' && row.sourceKey !== 'REVERSAL:' + v.id) return missing('Không xác minh được phiếu gốc của bút toán đảo.');
    const procurement = await procurementSource(tx,v);
    return procurement ? {orders:[],reservation:null,procurement,reason:v.sourceType==='SUPPLIER_PAYMENT'?'Khoản trả công nợ chung, không phân bổ cho một phiếu nhập.':null} : missing('Không xác minh được chứng từ mua hàng nguồn.');
  }
  if (!v || !isSalesType(v.sourceType)) return missing('Phiếu này không có liên kết xác thực với hóa đơn bán hàng.');
  const tid = voucherSourceId(v);
  if (tid === null) return missing('Không xác minh được khóa giao dịch nguồn.');
  const ref = {
    select: {
      id: true,
      code: true
    }
  } as const;
  if (v.sourceType === 'SALES_RETURN_REFUND') {
    const row = await tx.orderReturn.findUnique({where:{ id: tid },select:{ id:true, returnCode:true, order:ref }});
    return row ? { orders:[row.order], salesReturn:{ id:row.id, code:row.returnCode }, reservation:null, reason:null } : missing('Không tìm thấy phiếu trả hàng nguồn.');
  }
  if (v.sourceType === 'ORDER_PAYMENT') {
    const s = await tx.orderPaymentTransaction.findUnique({
      where: {
        id: tid
      },
      select: {
        order: ref
      }
    });
    return s ? {
      orders: [s.order],
      reservation: null,
      reason: null
    } : missing('Không tìm thấy giao dịch nguồn.');
  }
  const d = await tx.reservationDepositTransaction.findUnique({
    where: {
      id: tid
    },
    select: {
      type: true,
      reservation: ref
    }
  });
  if (!d || (v.sourceType === 'RESERVATION_DEPOSIT' ? d.type !== 'DEPOSIT' : !['REFUND', 'PARTIAL_REFUND'].includes(d.type))) return missing('Không tìm thấy giao dịch cọc đúng loại.');
  // These invoices applied credit from the reservation, NOT this individual receipt.
  const applied = await tx.reservationDepositTransaction.findMany({
    where: {
      reservationId: d.reservation.id,
      type: 'APPLY_TO_BILL',
      status: 'SUCCESS',
      orderId: {
        not: null
      }
    },
    select: {
      orderId: true
    }
  });
  const ids = applied.flatMap(a => a.orderId === null ? [] : [a.orderId]);
  const orders = ids.length ? await tx.order.findMany({
    where: {
      id: {
        in: ids
      },
      reservationId: d.reservation.id
    },
    select: {
      id: true,
      code: true
    },
    orderBy: {
      id: 'asc'
    }
  }) : [];
  return {
    orders,
    reservation: d.reservation,
    reason: orders.length ? 'Hóa đơn đã sử dụng cọc của đặt bàn này.' : null
  };
}
export function vnDay(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-02' || value > '9999-12-30') throw ApiError.badRequest('Chọn một ngày theo dạng YYYY-MM-DD.');
  const utc = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+utc) || utc.toISOString().slice(0, 10) !== value) throw ApiError.badRequest('Ngày đối soát không hợp lệ.');
  const start = new Date(+utc - 7 * 3600000);
  return {
    gte: start,
    lt: new Date(+start + 86400000)
  };
}
const CAP = 2500;
function bounded<T>(rows: T[]) {
  if (rows.length > CAP) throw ApiError.badRequest('Ngày có quá nhiều giao dịch để đối soát trong một lần. Chưa trả kết quả một phần.');
  return rows;
}
const uniq = <T extends {
  id: number;
},>(rows: T[]) => Array.from(new Map(rows.map(x => [x.id, x])).values());
export async function reconcileSalesDay(tx: Db, date: string) {
  const day = vnDay(date);
  const onDay = {
    OR: [{
      confirmedAt: day
    }, {
      confirmedAt: null,
      createdAt: day
    }]
  };
  const [p, d, r, v, settings] = await Promise.all([tx.orderPaymentTransaction.findMany({
    where: onDay,
    select: paymentFields,
    take: CAP + 1
  }), tx.reservationDepositTransaction.findMany({
    where: onDay,
    select: depositFields,
    take: CAP + 1
  }), tx.orderReturn.findMany({
    where: {
      OR: [{
        completedAt: day
      }, {
        completedAt: null,
        returnedAt: day
      }]
    },
    select: refundFields,
    take: CAP + 1
  }), tx.cashVoucher.findMany({
    where: {
      sourceType: {
        in: [...salesTypes]
      },
      occurredAt: day
    },
    select: voucherFields,
    take: CAP + 1
  }), tx.cashbookSetting.findUnique({
    where: {
      id: 1
    },
    select: {
      activatedAt: true
    }
  })]);
  const base = [...bounded(p).map(payment), ...deposits(bounded(d)), ...bounded(r).map(refund)];
  bounded(v);
  const ids = (t: typeof salesTypes[number]) => v.filter(x => x.sourceType === t).flatMap(x => {
    const id = voucherSourceId(x);
    return id === null ? [] : [id];
  });
  const conditions = voucherConditions(base);
  // Match across midnight by identity, not by applying the date filter to both sides.
  const [extraP, extraD, extraR, extraV] = await Promise.all([tx.orderPaymentTransaction.findMany({
    where: {
      id: {
        in: ids('ORDER_PAYMENT')
      }
    },
    select: paymentFields
  }), tx.reservationDepositTransaction.findMany({
    where: {
      id: {
        in: [...ids('RESERVATION_DEPOSIT'), ...ids('RESERVATION_REFUND')]
      }
    },
    select: depositFields
  }), tx.orderReturn.findMany({
    where: {
      id: {
        in: ids('SALES_RETURN_REFUND')
      }
    },
    select: refundFields
  }), conditions.length ? tx.cashVoucher.findMany({
    where: {
      OR: conditions
    },
    select: voucherFields,
    take: CAP * 4 + 1
  }) : []]);
  if (extraV.length > CAP * 4) throw ApiError.badRequest('Vượt giới hạn kiểm tra chứng từ. Không hiển thị kết quả một phần.');
  const sources = [...uniq([...p, ...extraP]).map(payment), ...deposits(uniq([...d, ...extraD])), ...uniq([...r, ...extraR]).map(refund)];
  const activatedAt = settings?.activatedAt ?? null;
  const {
    issues
  } = analyzeLinks(sources, uniq([...v, ...extraV]), activatedAt);
  // A mismatched source *outside* this day is not independently missing on this day.
  const inDay = new Set(base.filter(x => x.sourceType).map(x => sourceTransactionKey(x.sourceType!, x.id)));
  const visible = issues.filter(x => x.code !== 'MISSING_VOUCHER' || x.sourceTransactionId !== null && inDay.has(sourceTransactionKey(x.sourceType, x.sourceTransactionId)));
  const cohort = await invoiceCohort(tx, day, activatedAt);
  // A refund can occur weeks after the sale. Surface it on the refund day too.
  const alerted = new Set(cohort.issues.filter(i=>i.code==='REFUND_EXCEEDS_VERIFIED_CREDIT').map(i=>i.orderId));
  const refundedOrderIds = [...new Set(r.filter(row=>row.status==='COMPLETED').map(row=>row.orderId))].filter(id=>!alerted.has(id));
  if (refundedOrderIds.length) {
    const heads = await tx.order.findMany({where:{id:{in:refundedOrderIds}},select:{id:true,reservationId:true}});
    const credits = await collectInvoiceCredits(tx,heads,true);
    for (const [id,c] of credits) if (c.refunded > c.depositApplied + c.directReceived) visible.push(refundEvidenceGap(id));
  }
  return {
    date,
    activatedAt,
    invoiceSummary: cohort.summary,
    issues: [...visible, ...cohort.issues]
  };
}
