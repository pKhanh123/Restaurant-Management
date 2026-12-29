import { describe,expect,it,vi } from 'vitest';
vi.mock('react-native',()=>({Platform:{OS:'web'}}));
import type { EndOfDayReportResponse } from '../../api/endOfDayReports';
import { createNativeReportHtml } from './nativeReportHtml';
describe('native report document',()=>{
  it('preserves page scope, snapshot time, summaries and escapes invoice data',()=>{
    const stamp='2026-12-29T03:00:00Z';
    const report={metadata:{date:'2026-12-29',from:stamp,to:'2026-12-29T04:00:00Z',asOf:stamp,generatedAt:stamp,concern:'SALES',view:'VERTICAL'},
      pagination:{page:2,totalPages:3,totalRows:11,pageSize:5},hasData:true,
      summary:{netInvoiceValue:100,byAccount:[{label:'Cash <private>',amount:100}],invariantCounters:{historicalFallbackRows:1}},
      rows:[{recordType:'INVOICE',occurredAt:stamp,documentCode:'<img src=x onerror=alert(1)>',customerName:'Fixture <customer>',amount:100}],filterOptions:{}} as unknown as EndOfDayReportResponse;
    const html=createNativeReportHtml(report);
    expect(html).toContain('Trang 2/3');expect(html).toContain('1/11 dòng');expect(html).toContain('Chỉ in dữ liệu trên trang hiện tại');
    expect(html).toContain('Cash &lt;private&gt;');expect(html).toContain('Giá trị hóa đơn thuần');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');expect(html).not.toContain('<img src=x');
    expect(html).toContain('Dữ liệu hủy lịch sử: 1');
  });
});
