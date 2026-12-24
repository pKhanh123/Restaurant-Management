import { describe, expect, it, vi } from 'vitest';
import { createReceiptPdfHtml } from './receiptPdf';

vi.mock('../../lib/pdfExport', () => ({
  createBrandedPrintHtml: (_title: string, content: string) => content,
  escapeHtml: (value: string) => value
}));

describe('POS receipt PDF', () => {
  const bookingReceipt = { code: 'POS-BOOKING', createdAt: '2026-12-24T08:00:00.000Z',
    orderType: 'DINE_IN', items: [], totalAmount: 150000, vatAmount: 0, finalAmount: 150000 } as const;
  it('does not infer a credit from the paid status or lack of method; full credit and cash top-up are explicit', () => {
    const base = { ...bookingReceipt, items: [] };
    const unknown = createReceiptPdfHtml({ ...base, paymentStatus: 'PAID', paymentMethod: null });
    expect(unknown).not.toContain('Cọc áp vào hóa đơn');
    expect(unknown).toContain('Không có phương thức ghi nhận');
    const unpaid = createReceiptPdfHtml({ ...base, paymentStatus: 'UNPAID', paymentMethod: null });
    expect(unpaid).toContain('Chưa thanh toán');
    expect(unpaid).not.toContain('Áp cọc');
    const fullyCredited = createReceiptPdfHtml({ ...base, paymentStatus: 'PAID', paymentMethod: null,
      receiptPayment: { depositApplied: 150000, directReceived: 0 } });
    expect(fullyCredited).toContain('Áp cọc, không thu thêm');
    expect(fullyCredited).not.toContain('Chưa thanh toán');
    const mixed = createReceiptPdfHtml({ ...base, paymentStatus: 'PAID', paymentMethod: 'CASH',
      receiptPayment: { depositApplied: 100000, directReceived: 50000 } });
    expect(mixed).toContain('Áp cọc + Tiền mặt');
    expect(mixed).toMatch(/Cọc áp vào hóa đơn<\/span><strong>100\.000\s*₫/);
    expect(mixed).toMatch(/Thu thêm<\/span><strong>50\.000\s*₫/);
  });
  it('shows the saved voucher discount and unpaid amount', () => {
    const html = createReceiptPdfHtml({
      code: 'TEST-ORDER', createdAt: '2026-12-23T08:00:00.000Z', orderType: 'TAKE_AWAY',
      paymentStatus: 'UNPAID', items: [{ menuItemId: 1, menuItemName: 'Combo 1 Người', quantity: 1,
        unitPrice: 77_000, subtotal: 77_000 }], totalAmount: 77_000,
      voucherCode: 'CRISPY10', discountAmount: 7_700, vatAmount: 5_544, finalAmount: 74_844
    });
    expect(html).toContain('Giảm giá - CRISPY10');
    expect(html).toMatch(/-7\.700\s*₫/);
    expect(html).toContain('74.844');
    expect(html).toContain('Còn phải thu');
    expect(html).toContain('Chưa thanh toán');
  });
});
