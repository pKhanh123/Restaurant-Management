import { describe, expect, it } from 'vitest';
import type { EndOfDayReportFilter, EndOfDayReportRow } from '../../api/endOfDayReports';
import { auditTargetType, documentTarget, drillFilter } from './reportDrilldown';

describe('report-to-document identity', () => {
  const lookup = (payload: object) => documentTarget(payload as EndOfDayReportRow);
  it('keeps invoice, return and voucher with the same numeric id distinct', () => {
    expect(lookup({ recordType: 'INVOICE', orderId: 7, orderReturnId: null })).toEqual({ kind: 'invoice', id: 7 });
    expect(lookup({ domain: 'SALES', detail: { recordType: 'SALES_RETURN', orderId: 17, orderReturnId: 7 } })).toEqual({ kind: 'return', id: 7 });
    expect(lookup({ direction: 'RECEIPT', sourceType: 'ORDER_PAYMENT', cashVoucherId: 7, sourceTransactionId: 42 })).toEqual({ kind: 'voucher', id: 7 });
    expect(auditTargetType).toEqual({ invoice: 'Order', return: 'OrderReturn', voucher: 'CashVoucher' });
  });

  it('does not reconstruct an order from a payment/stock id or from display code', () => {
    expect(lookup({ direction: 'RECEIPT', sourceType: 'ORDER_PAYMENT', cashVoucherId: null, sourceTransactionId: 7, documentCode: 'HD-7' })).toBeNull();
    expect(lookup({ quantityKind: 'INGREDIENT', orderId: null, inventoryTransactionId: 7 })).toBeNull();
    expect(lookup({ recordType: 'SALES_RETURN', orderId: 17, orderReturnId: null })).toBeNull();
    expect(lookup({ cancellationId: 7, orderId: 9 })).toEqual({ kind: 'invoice', id: 9 });
  });

  it('can open an actual refund source when no cash voucher exists', () => {
    expect(lookup({ direction: 'PAYMENT', sourceType: 'SALES_RETURN_REFUND', cashVoucherId: null, sourceTransactionId: 7 })).toEqual({ kind: 'return', id: 7 });
    expect(lookup({ direction: 'PAYMENT', sourceType: 'SALES_RETURN_REFUND', cashVoucherId: 3, sourceTransactionId: 7 })).toEqual({ kind: 'voucher', id: 3 });
  });
});

describe('report aggregate to records', () => {
  it('preserves the committed filters and date range when drilling within one concern', () => {
    const original: EndOfDayReportFilter = {
      concern: 'SALES', view: 'VERTICAL', fromTime: '07:00', toTime: '21:30',
      creatorUserId: 7, paymentMethods: ['CASH'], page: 3, pageSize: 25
    };
    Object.freeze(original);
    expect(drillFilter(original, { date: '2026-12-24', concern: 'SALES' }))
      .toEqual({ ...original, view: 'HORIZONTAL', date: '2026-12-24', page: 1 });
    expect(original.page).toBe(3);
    expect(original.date).toBeUndefined();
  });

  it('drills summary into one domain without copying foreign filters', () => {
    expect(drillFilter({ concern: 'SUMMARY', pageSize: 15, recordTypes: ['MANUAL'], creatorUserId: 7 }, { date: '2026-12-24', concern: 'SUMMARY' }, 'GOODS'))
      .toEqual({ concern: 'GOODS', date: '2026-12-24', fromTime: undefined, toTime: undefined, view: 'HORIZONTAL', page: 1, pageSize: 15 });
  });
});
