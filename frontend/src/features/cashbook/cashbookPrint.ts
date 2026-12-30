import type { CashVoucherDto } from '../../api/cashbook';
import { getVoucherSourceTypeLabel } from './cashbookViewModel';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
const vnd = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + ' ₫';
const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const scales = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ'];

function readHundreds(value: number, full: boolean): string {
  const hundred = Math.floor(value / 100); const tens = Math.floor((value % 100) / 10); const unit = value % 10;
  const words: string[] = [];
  if (hundred || full) words.push(`${digits[hundred]} trăm`);
  if (tens === 0 && unit > 0) words.push(`${hundred || full ? 'lẻ ' : ''}${digits[unit]}`);
  else if (tens === 1) words.push(`mười${unit === 5 ? ' lăm' : unit ? ` ${digits[unit]}` : ''}`);
  else if (tens > 1) words.push(`${digits[tens]} mươi${unit === 1 ? ' mốt' : unit === 4 ? ' tư' : unit === 5 ? ' lăm' : unit ? ` ${digits[unit]}` : ''}`);
  return words.join(' ');
}

export function amountInVietnameseWords(amount: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (safe === 0) return 'Không đồng';
  const groups: number[] = []; let remaining = safe;
  while (remaining > 0) { groups.push(remaining % 1000); remaining = Math.floor(remaining / 1000); }
  const words = groups.map((group, index) => group ? `${readHundreds(group, index < groups.length - 1)}${scales[index] ? ` ${scales[index]}` : ''}` : '').filter(Boolean).reverse().join(' ');
  return `${words.charAt(0).toLocaleUpperCase('vi-VN')}${words.slice(1)} đồng`;
}

export function buildCashVoucherPrintHtml(voucher: CashVoucherDto): string {
  const direction = voucher.direction === 'RECEIPT' ? 'PHIẾU THU' : 'PHIẾU CHI';
  const rows: Array<[string, string]> = [
    ['Số phiếu', voucher.code],
    ['Ngày ghi nhận', new Date(voucher.occurredAt).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'})],
    ['Tài khoản quỹ', voucher.account?.name ?? `Quỹ #${voucher.accountId}`],
    ['Danh mục', voucher.category?.name ?? `Danh mục #${voucher.categoryId}`],
    ['Nghiệp vụ nguồn', getVoucherSourceTypeLabel(voucher.sourceType)],
    ['Chứng từ nguồn', voucher.sourceCode ?? '—'],
    ['Số hóa đơn', voucher.sourceInvoiceNumber ?? '—'],
    ...(voucher.sourceInvoiceDate ? [['Ngày hóa đơn', new Date(voucher.sourceInvoiceDate).toLocaleDateString('vi-VN')] as [string, string]] : []),
    ['Người nộp / nhận', voucher.counterpartyName ?? '—'],
    ['Nội dung', voucher.note ?? '—'],
    ['Trạng thái', voucher.status === 'POSTED' ? 'Đã ghi sổ' : 'Đã hủy']
  ];
  const fields = rows.map(([label, value]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('');
  const reversal = voucher.reversalOf ? `<p class="relation">Bút toán đảo của ${escapeHtml(voucher.reversalOf.code)}</p>` : voucher.reversal ? `<p class="relation">Đã được đảo bởi ${escapeHtml(voucher.reversal.code)}</p>` : '';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(direction)} ${escapeHtml(voucher.code)}</title><style>
    @page{size:A4;margin:14mm}
    *,*::before,*::after{box-sizing:border-box}
    body{font:15px/1.45 Inter,Arial,sans-serif;color:#211f1c;margin:0 auto;max-width:760px;padding:24px;overflow-wrap:anywhere}
    .voucher-header{text-align:center;margin-bottom:20px;break-inside:avoid}
    h1{font-size:22px;line-height:1.2;margin:4px 0}
    .sub{color:#625d57;margin:0}
    .amount{font-size:clamp(20px,6vw,28px);font-weight:700;font-variant-numeric:tabular-nums;margin:12px 0 2px}
    .relation{border:1px solid #c66a15;background:#fff1dd;color:#8a480b;margin:12px 0 0;padding:9px;break-inside:avoid}
    table{border-collapse:collapse;table-layout:fixed;width:100%}
    th,td{border-bottom:1px solid #ddd;padding:8px 10px;text-align:left;vertical-align:top}
    th{color:#625d57;font-weight:500;width:34%}
    td{white-space:pre-wrap}
    .signatures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;text-align:center;margin-top:26px;break-inside:avoid}
    .signatures div{display:flex;flex-direction:column;justify-content:space-between;gap:55px;break-inside:avoid}
    .signatures small{display:block;color:#625d57}
    @media screen and (max-width:420px){
      body{padding:16px}
      th,td{padding:7px 6px}
      .signatures{gap:8px;font-size:13px}
      .signatures div{gap:42px}
    }
    @media print{
      body{padding:0;max-width:none;font-size:11pt}
      .amount{font-size:20pt}
      .signatures{margin-top:8mm}
      .signatures div{gap:17mm}
    }
  </style></head><body><header class="voucher-header"><p class="sub">SỔ QUỸ</p><h1>${escapeHtml(direction)}</h1><p class="sub">${escapeHtml(voucher.code)}</p><div class="amount">${escapeHtml(vnd(voucher.amount))}</div><p class="sub">Bằng chữ: ${escapeHtml(amountInVietnameseWords(voucher.amount))}</p></header><table>${fields}</table>${reversal}<div class="signatures"><div>Người lập<small>(Ký, ghi rõ họ tên)</small></div><div>Người nộp / nhận<small>(Ký, ghi rõ họ tên)</small></div><div>Quản lý<small>(Ký, ghi rõ họ tên)</small></div></div><script>window.onload=()=>window.print()</script></body></html>`;
}

export function printCashVoucher(voucher: CashVoucherDto): boolean {
  if (typeof window === 'undefined') return false;
  const target = window.open('', '_blank', 'width=900,height=700');
  if (!target) return false;
  target.opener = null;
  target.document.open(); target.document.write(buildCashVoucherPrintHtml(voucher)); target.document.close();
  return true;
}
