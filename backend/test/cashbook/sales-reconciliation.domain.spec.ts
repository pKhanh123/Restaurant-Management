import { describe, expect, it } from 'vitest';
import { analyzeLinks, invoiceTotals, type MoneySource, type VoucherLink } from '../../src/modules/cashbook/sales-reconciliation.domain';
const time = new Date('2026-12-24T02:00:00Z');
const sale: MoneySource = {
  kind: 'PAYMENT',
  sourceType: 'ORDER_PAYMENT',
  id: 6,
  amount: 300000,
  status: 'SUCCESS',
  occurredAt: time,
  method: 'CASH',
  accountId: 1,
  orderId: 17,
  reservationCode: null,
  refundDue: 0
};
const credit: MoneySource = {
  ...sale,
  kind: 'DEPOSIT_APPLIED',
  sourceType: null,
  id: 8,
  amount: 200000,
  method: null,
  accountId: null
};
const deposit: MoneySource = {
  ...sale,
  kind: 'DEPOSIT_RECEIVED',
  sourceType: 'RESERVATION_DEPOSIT',
  id: 7,
  amount: 200000,
  method: 'BANK_TRANSFER',
  accountId: 2,
  orderId: null
};
const v: VoucherLink = {
  id: 9,
  code: 'PT9',
  sourceType: 'ORDER_PAYMENT',
  sourceTransactionId: 6,
  sourceKey: 'ORDER_PAYMENT:6',
  occurredAt: time,
  amount: 300000,
  accountId: 1,
  direction: 'RECEIPT',
  status: 'POSTED',
  paymentMethod: 'CASH'
};
describe('Đối soát bằng chứng từ nguồn', () => {
  it('cọc 200k + thu 300k đủ 500k; không cộng lại lịch sử cọc, pending hay hoàn vào khoản phải thu', () => {
    const refund: MoneySource = {
      ...sale,
      kind: 'SALES_REFUND',
      sourceType: 'SALES_RETURN_REFUND',
      status: 'COMPLETED',
      amount: 100000,
      refundDue: 100000
    };
    expect(invoiceTotals(500000, 'PAID', 'COMPLETED', [sale, credit, deposit, {
      ...sale,
      status: 'PENDING'
    }, refund])).toEqual({
      invoiceAmount: 500000,
      directReceived: 300000,
      depositApplied: 200000,
      refundDue: 100000,
      refunded: 100000,
      netReceived: 400000,
      outstanding: 0
    });
  });
  it('không coi đơn PAID thiếu chứng cứ thu là nợ chắc chắn; đơn hủy không đòi tiền', () => {
    expect(invoiceTotals(500000, 'PAID', 'COMPLETED', []).outstanding).toBeNull();
    expect(invoiceTotals(500000, 'UNPAID', 'CANCELLED', []).outstanding).toBe(0);
  });
  it('gắn đúng ID, không đoán theo mã; cảnh báo sai số tiền và tài khoản', () => {
    const {
      entries,
      issues
    } = analyzeLinks([sale], [{
      ...v,
      amount: 299999,
      accountId: 8
    }], time);
    expect(entries[0].voucher?.id).toBe(9);
    expect(issues.map(x => x.code)).toEqual(expect.arrayContaining(['AMOUNT_MISMATCH', 'ACCOUNT_MISMATCH']));
  });
  it('không nối sai khóa xung đột; phiếu không có giao dịch bị cảnh báo', () => {
    const {
      entries,
      issues
    } = analyzeLinks([sale], [{
      ...v,
      sourceKey: 'ORDER_PAYMENT:12'
    }, {
      ...v,
      id: 10,
      sourceTransactionId: 18,
      sourceKey: 'ORDER_PAYMENT:18'
    }], time);
    expect(entries[0].voucher).toBeNull();
    expect(issues.map(x => x.code)).toEqual(expect.arrayContaining(['SOURCE_ID_CONFLICT', 'ORPHAN_VOUCHER']));
  });
  it('không yêu cầu phiếu cho trước kích hoạt, khoản áp cọc hay giao dịch pending; báo thiếu sau kích hoạt', () => {
    expect(analyzeLinks([sale, credit], [], new Date(+time + 1)).issues).toEqual([]);
    expect(analyzeLinks([{
      ...sale,
      status: 'PENDING'
    }, credit], [], time).issues).toEqual([]);
    expect(analyzeLinks([sale], [], time).issues[0].code).toBe('MISSING_VOUCHER');
  });
});
