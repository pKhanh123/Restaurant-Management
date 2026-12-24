import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EndOfDayReportFilter, EndOfDayReportSummary } from '../../api/endOfDayReports';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing } from '../../theme';
import { Button } from '../../ui/Button';
import { InlineAlert } from '../../ui/Feedback';
import { EndOfDayReportView } from './EndOfDayReportView';
import { formatNumber } from './endOfDayReportViewModel';
import { ReportDocumentPreview } from './ReportDocumentPreview';
import { reportDomainBasis, type ReportDocumentTarget } from './reportDrilldown';
import { useEndOfDayReport } from './useEndOfDayReport';

export type ReportTraceEntry = { filter: EndOfDayReportFilter } | { target: ReportDocumentTarget };

function detailTotal(summary: EndOfDayReportSummary) {
  const vnd = (amount: number) => formatNumber(amount) + ' đ';
  if ('netInvoiceValue' in summary) return 'Giá trị hóa đơn thuần: ' + vnd(summary.netInvoiceValue);
  if ('netCashFlow' in summary) return 'Tổng thu: ' + vnd(summary.totalReceipts) + ' · Tổng chi: ' + vnd(summary.totalPayments)
    + ' · Thu chi thuần: ' + vnd(summary.netCashFlow);
  if ('cancelledLineAmount' in summary) return 'Số phần hủy: ' + formatNumber(summary.cancelledQuantity) + ' · Giá trị dòng hủy: ' + vnd(summary.cancelledLineAmount);
  if ('inventoryEventCount' in summary) return 'Dòng món đã phục vụ: ' + formatNumber(summary.saleItemCount) + ' · Biến động kho: ' + formatNumber(summary.inventoryEventCount);
  return null;
}

function DrilldownDetails({ filter, onOpen }: { filter: EndOfDayReportFilter; onOpen: (target: ReportDocumentTarget) => void }) {
  const { token } = useAuth();
  const { theme } = useTheme();
  const report = useEndOfDayReport(token, filter);
  const { snapshot, load } = report;
  const initial = useRef(filter);
  useEffect(() => { void load(initial.current); }, [load]);
  return <>
    {report.loading ? <ActivityIndicator /> : null}
    {report.error ? <InlineAlert title="Không tải được dòng báo cáo" message={report.error} /> : null}
    {report.error && !report.loading ? <Button label="Tải lại dòng báo cáo" variant="secondary" onPress={report.refresh} /> : null}
    {snapshot ? <>
      <Text style={{ color: theme.textSecondary }}>{reportDomainBasis[snapshot.metadata.concern]}</Text>
      <Text style={{ color: theme.textPrimary }} testID="report-drill-total">{detailTotal(snapshot.summary)}</Text>
      <EndOfDayReportView snapshot={snapshot} compact onOpenDocument={onOpen}
        onPageChange={page => { if (report.committedFilter) void load({ ...report.committedFilter, page }); }} />
    </> : null}
  </>;
}

export function ReportTraceModal({ entry, onClose }: { entry: ReportTraceEntry; onClose: () => void }) {
  const { theme } = useTheme();
  const [target, setTarget] = useState<ReportDocumentTarget | null>('target' in entry ? entry.target : null);
  const hasDetails = 'filter' in entry;
  const back = target && hasDetails ? () => setTarget(null) : onClose;
  return <Modal visible animationType="none" transparent onRequestClose={back}>
    <View style={styles.overlay}>
      <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: theme.surfaceBase }]}>
        {hasDetails ? <View style={[styles.content, target && styles.hidden]}>
          <View style={styles.actions}>
            <Button label="Quay lại báo cáo" testID="report-drill-back" variant="quiet" onPress={onClose} />
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.detailContent}>
            <DrilldownDetails filter={entry.filter} onOpen={setTarget} />
          </ScrollView>
        </View> : null}
        {target ? <ReportDocumentPreview target={target} key={target.kind + ':' + target.id}
          onBack={back} backLabel={hasDetails ? 'Quay lại dòng báo cáo' : 'Quay lại báo cáo'} /> : null}
      </View>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.48)', padding: spacing.sm },
  dialog: { width: '100%', maxWidth: 1100, maxHeight: '94%', borderRadius: radii.md, padding: spacing.sm, minHeight: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  content: { flexShrink: 1, minHeight: 0, gap: spacing.sm },
  scroll: { flexShrink: 1, minHeight: 0 },
  detailContent: { gap: spacing.sm },
  hidden: { display: 'none' }
});
