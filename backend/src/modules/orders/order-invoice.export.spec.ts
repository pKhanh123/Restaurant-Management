import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { serializeOrderInvoicesCsv, serializeOrderInvoicesWorkbook, type OrderInvoiceExportRow } from './order-invoice.export';

const row: OrderInvoiceExportRow = {
  code: 'HD-TEST', createdAt: '2026-12-25T12:00:00.000Z', orderType: 'DINE_IN', status: 'COMPLETED',
  paymentStatus: 'PAID', customerName: null, totalGoods: 10000, discountAmount: 0,
  totalAfterDiscount: 10000, vatAmount: 800, finalAmount: 10800, paidAmount: 10800
};

describe('invoice spreadsheet exports', () => {
  it.each([
    ['=Tên mẫu', "'=Tên mẫu"],
    ['  +Tên mẫu', "'  +Tên mẫu"],
    ['＠Tên mẫu', "'＠Tên mẫu"],
    ['\tTên mẫu', '"\'\tTên mẫu"'],
    ['Tên; "mẫu"', '"Tên; ""mẫu"""']
  ])('writes %j as a text cell in CSV', (customerName, expected) => {
    const csv = serializeOrderInvoicesCsv([{ ...row, customerName }]).toString('utf8');
    expect(csv).toContain(`,${expected},10000,0,10000,800,10800,10800\r\n`);
  });

  it('preserves regular names and signed numeric amounts', () => {
    const csv = serializeOrderInvoicesCsv([{ ...row, customerName: 'Khách mẫu', discountAmount: -120 }]).toString('utf8');
    expect(csv).toContain(',Khách mẫu,10000,-120,');
  });

  it('keeps names typed as text and money typed as numeric in XLSX', () => {
    const workbook = XLSX.read(serializeOrderInvoicesWorkbook([{ ...row, customerName: '=Tên mẫu' }]));
    const sheet = workbook.Sheets.Hoa_don;
    expect(sheet.F2).toMatchObject({ t: 's', v: '=Tên mẫu' });
    expect(sheet.F2).not.toHaveProperty('f');
    expect(sheet.G2).toMatchObject({ t: 'n', v: 10000 });
  });
});
