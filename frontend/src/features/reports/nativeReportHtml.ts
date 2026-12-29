import type { EndOfDayReportResponse } from '../../api/endOfDayReports';
import { escapeHtml } from '../../lib/pdfExport';
import { CONCERN_OPTIONS, DETAIL_HEADERS, detailCells, formatTimestamp, summarySections, formatNumber, qualityFlags } from './endOfDayReportViewModel';

export function createNativeReportHtml(report: EndOfDayReportResponse): string {
  const e = escapeHtml;
  const title = CONCERN_OPTIONS.find(item => item.value === report.metadata.concern)?.label ?? 'Báo cáo';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${e(title)}</title><style>
    @page{size:A4 landscape;margin:12mm}body{font:10px Arial;color:#24211f}table{width:100%;border-collapse:collapse;table-layout:fixed}
    thead{display:table-header-group}th,td{border:1px solid #aaa;padding:4px;overflow-wrap:anywhere}tr{break-inside:avoid}
    </style></head><body><h1>Crispy Bite · ${e(title)}</h1><p>Ngày ${e(report.metadata.date)} · Giờ Việt Nam</p>
    <p>Trang ${report.pagination.page}/${report.pagination.totalPages} · ${report.rows.length}/${report.pagination.totalRows} dòng. Chỉ in dữ liệu trên trang hiện tại.</p>
    <p>Từ ${e(formatTimestamp(report.metadata.from))} đến ${e(formatTimestamp(report.metadata.to))} · Dữ liệu tại ${e(formatTimestamp(report.metadata.asOf))}</p>
    ${qualityFlags(report.summary.invariantCounters).map(flag=>`<p>${e(flag)}</p>`).join('')}
    ${summarySections(report.summary).map(section=>`<h2>${e(section.title)}</h2>
      ${section.metrics.map(metric=>`<p>${e(metric.label)}: ${e(formatNumber(metric.value))}</p>`).join('')}
      ${section.breakdowns.map(group=>`<h3>${e(group.title)}</h3>${group.entries.map(entry=>`<p>${e(entry.label)}: ${entry.metrics.map(metric=>`${e(metric.label)} ${e(formatNumber(metric.value))}`).join(' · ')}</p>`).join('')}`).join('')}`).join('')}
    <table><thead><tr>${DETAIL_HEADERS.map(header => `<th>${e(header)}</th>`).join('')}</tr></thead>
    <tbody>${report.rows.map(row => `<tr>${detailCells(row).map(cell => `<td>${e(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p>Xuất lúc ${e(formatTimestamp(report.metadata.generatedAt))}</p></body></html>`;
}
