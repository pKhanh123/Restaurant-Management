import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchCashVoucherDetailApi } from '../../api/cashbook';
import { getApiBaseUrl } from '../../api/config';
import type { AuditLogsPageDto } from '../../api/contracts';
import { fetchOrderInvoiceDetailApi } from '../../api/orderInvoices';
import { fetchSalesReturnDetailApi } from '../../api/salesReturns';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing, typography } from '../../theme';
import { Button } from '../../ui/Button';
import { InlineAlert } from '../../ui/Feedback';
import { auditActionTitle, auditActorLabel, auditReason, auditTimestamp } from '../admin/auditLogViewModel';
import { formatNumber, formatTimestamp } from './endOfDayReportViewModel';
import { auditTargetType, type ReportDocumentTarget } from './reportDrilldown';

type DocumentPreview = { title: string; entries: { label: string; value: string }[] };
type Load<T> = { value?: T; error?: string };
type Props = { target: ReportDocumentTarget; onBack: () => void; backLabel: string };
const vnd = (amount: number) => formatNumber(amount) + ' đ';
const at = (date: string | null) => date ? formatTimestamp(date) : 'Chưa ghi nhận';
const entry = (label: string, value: string) => ({ label, value });

async function readDocument(token: string, target: ReportDocumentTarget): Promise<DocumentPreview> {
  switch (target.kind) {
    case 'invoice': {
      const order = await fetchOrderInvoiceDetailApi(token, target.id);
      if (order.id !== target.id) throw new Error('Phản hồi không khớp hóa đơn yêu cầu.');
      return { title: 'Hóa đơn / đơn hàng ' + order.code, entries: [
        entry('Tạo đơn', at(order.createdAt)), entry('Thanh toán đủ', at(order.paidAt)),
        entry('Giá trị hóa đơn', vnd(order.finalAmount)),
        ...(order.voidReason ? [entry('Lý do hủy', order.voidReason)] : []),
        ...order.items.map(line => entry(line.menuItemName, formatNumber(line.quantity) + ' × ' + vnd(line.unitPrice)))
      ] };
    }
    case 'return': {
      const receipt = await fetchSalesReturnDetailApi(token, target.id);
      if (receipt.id !== target.id) throw new Error('Phản hồi không khớp phiếu trả yêu cầu.');
      return { title: 'Phiếu trả ' + receipt.returnCode, entries: [
        entry('Đơn nguồn', receipt.sourceOrderCode), entry('Ngày phát sinh trả hàng (Bán hàng)', at(receipt.returnedAt)),
        entry('Hoàn tất phiếu trả (mốc hoàn tiền trong Thu chi)', at(receipt.completedAt)),
        entry('Số tiền phải hoàn', vnd(receipt.totalRefundDue)), entry('Số tiền đã hoàn', vnd(receipt.refundedAmount)),
        ...(receipt.note ? [entry('Ghi chú', receipt.note)] : [])
      ] };
    }
    case 'voucher': {
      const voucher = await fetchCashVoucherDetailApi(token, target.id);
      if (voucher.id !== target.id) throw new Error('Phản hồi không khớp phiếu quỹ yêu cầu.');
      return { title: (voucher.direction === 'RECEIPT' ? 'Phiếu thu ' : 'Phiếu chi ') + voucher.code, entries: [
        entry('Ngày phát sinh thu/chi', at(voucher.occurredAt)), entry('Số tiền', vnd(voucher.amount)),
        entry('Tài khoản', voucher.account?.name ?? 'Chưa xác định'),
        ...(voucher.reversalOf ? [entry('Đảo phiếu', voucher.reversalOf.code)] : []),
        ...(voucher.note ? [entry('Ghi chú', voucher.note)] : [])
      ] };
    }
  }
}

async function readJournal(token: string, target: ReportDocumentTarget, page: number, signal: AbortSignal): Promise<AuditLogsPageDto> {
  const params = new URLSearchParams({ targetType: auditTargetType[target.kind], targetId: String(target.id), page: String(page), limit: '20' });
  const response = await fetch(getApiBaseUrl() + '/api/audit?' + params, { headers: { Authorization: 'Bearer ' + token }, signal });
  if (!response.ok) throw new Error('Không tải được nhật ký của chứng từ (' + response.status + ').');
  const { data } = await response.json() as { data: AuditLogsPageDto };
  if (!data.logs.every(log => log.targetType === auditTargetType[target.kind] && log.targetId === target.id)) {
    throw new Error('Máy chủ trả về nhật ký ngoài chứng từ đã chọn.');
  }
  return data;
}

/** Key this view by kind/id to clear the old document and audit before loading another. */
export function ReportDocumentPreview({ target, onBack, backLabel }: Props) {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const [document, setDocument] = useState<Load<DocumentPreview>>({});
  const [attempt, setAttempt] = useState(0);
  const [journal, setJournal] = useState<Load<AuditLogsPageDto>>({});
  const [auditPage, setAuditPage] = useState<number | null>(null);
  const [auditAttempt, setAuditAttempt] = useState(0);
  const canAudit = user?.role === 'ADMIN';

  useEffect(() => {
    if (!token || !canAudit) return;
    let active = true;
    setDocument({});
    void readDocument(token, target).then(
      value => { if (active) setDocument({ value }); },
      error => { if (active) setDocument({ error: error.message }); }
    );
    return () => { active = false; };
  }, [token, target, attempt, canAudit]);

  useEffect(() => {
    if (!token || !canAudit || auditPage === null) return;
    const controller = new AbortController();
    setJournal({});
    void readJournal(token, target, auditPage, controller.signal).then(
      value => { if (!controller.signal.aborted) setJournal({ value }); },
      error => { if (!controller.signal.aborted) setJournal({ error: error.message }); }
    );
    return () => controller.abort();
  }, [token, target, auditPage, auditAttempt, canAudit]);

  const label = [styles.dim, { color: theme.textSecondary }];
  const text = { color: theme.textPrimary };
  return <View style={styles.stack}>
    <View style={styles.actions}><Button label={backLabel} testID="report-document-back" variant="quiet" onPress={onBack} /></View>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.stack}>
      {!token || !canAudit ? <Text style={label}>Báo cáo chi tiết chỉ dành cho quản trị viên.</Text>
        : document.error ? <><InlineAlert message={document.error} /><Button label="Thử lại" onPress={() => setAttempt(a => a + 1)} /></>
        : !document.value ? <ActivityIndicator />
        : <>
          <Text accessibilityRole="header" testID="report-document-title" style={[styles.heading, text]}>{document.value.title}</Text>
          <Text style={label}>Chứng từ ở trạng thái hiện tại; mốc tính báo cáo được giữ ở màn trước.</Text>
          {document.value.entries.map((line, i) => <View key={i} style={styles.line}>
            <Text style={label}>{line.label}</Text><Text style={text}>{line.value}</Text>
          </View>)}
          {auditPage === null
            ? <Button label="Xem nhật ký chứng từ" testID="report-document-audit" variant="secondary" onPress={() => setAuditPage(1)} />
            : <>
              <Text accessibilityRole="header" style={[styles.heading, text]}>Nhật ký chứng từ</Text>
              {journal.error ? <><InlineAlert message={journal.error} /><Button label="Thử lại nhật ký" onPress={() => setAuditAttempt(a => a + 1)} /></>
                : !journal.value ? <ActivityIndicator />
                : journal.value.total === 0 ? <Text style={label}>Chưa có nhật ký lưu trực tiếp cho chứng từ này.</Text>
                : <>
                  {journal.value.logs.map(log => <View key={log.id} style={styles.line}>
                    <Text style={text}>{auditActionTitle(log.action)}</Text>
                    <Text style={label}>{auditActorLabel(log)} · {auditTimestamp(log.createdAt)}</Text>
                    {auditReason(log) ? <Text style={label}>{auditReason(log)}</Text> : null}
                  </View>)}
                  <View style={styles.actions}>
                    <Button variant="quiet" label="Nhật ký trang trước" disabled={auditPage <= 1} onPress={() => setAuditPage(auditPage - 1)} />
                    <Button variant="quiet" label="Nhật ký trang sau" disabled={auditPage >= journal.value.totalPages} onPress={() => setAuditPage(auditPage + 1)} />
                  </View>
                </>}
            </>}
        </>}
    </ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  stack: { flexShrink: 1, minHeight: 0, gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  scroll: { flexShrink: 1, minHeight: 0 },
  heading: { fontSize: typography.sizes.lg, fontFamily: typography.families.bodyBold },
  dim: { fontSize: typography.sizes.sm },
  line: { paddingVertical: spacing.xs, gap: 2 }
});
