import { describe, expect, it, vi } from 'vitest';
import { createReceiptPdfHtml } from './receiptPdf';

vi.mock('../../lib/pdfExport', () => ({
  createBrandedPrintHtml: (_title: string, content: string) => content,
  escapeHtml: (value: string) => value
}));

describe('POS receipt PDF', () => {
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
