import { OrderKitchenStockTrace } from '../kds/OrderKitchenStockTrace';
import { OrderPricingSnapshotPanel } from './OrderPricingSnapshotPanel';
import { InvoiceTracePanel } from '../cashbook/CashTracePanels';
import { useCashDocumentLinks } from '../../navigation/CashDocumentLinks';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Check, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Printer, ReceiptText, RefreshCw, Search, X } from 'lucide-react-native';
import { StaffDepositQuote, useStaffDepositQuote } from '../pos/StaffDepositQuote';
import { PayLaterApproval } from '../pos/PayLaterApproval';
import { CashbookAccountChoice } from '../cashbook/CashbookAccountChoice';
import { canCollectOrderPayment, orderWorkflowLabel } from '../../lib/orderWorkflow';
import type { PaymentMethod } from '../../api/contracts';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import type { OrderInvoiceDetailDto, OrderInvoiceFilter, OrderInvoiceListItemDto, OrderStatus, PaymentStatus } from '../../api/contracts';
import { downloadOrderInvoiceExportApi, fetchOrderInvoiceDetailApi, fetchOrderInvoicesApi } from '../../api/orderInvoices';
import { radii, spacing, typography } from '../../theme';
import { AppIcon, Button, EmptyState, InlineAlert, ScreenHeader, StatusBadge, Surface } from '../../ui';
import { canVoidUnpaidInvoice, formatInvoiceDate, formatInvoiceMoney, getInvoiceCustomerLabel, getOrderStatusPresentation, getPaymentStatusLabel } from './invoiceViewModel';
import { SalesReturnListScreen } from './SalesReturnListScreen';
import { DeliveryPartnersScreen } from './DeliveryPartnersScreen';
import { OrderFulfillmentEditor } from './OrderFulfillmentEditor';
import { createOrderInvoicePdfHtml } from '../pos/receiptPdf';
import { exportHtmlAsPdf } from '../../lib/pdfExport';
import { CancelPaidOrder } from './CancelPaidOrder';
import { CancellationDisposition } from './CancellationDisposition';

const orderStatuses: Array<{ value: OrderStatus; label: string }> = [
  { value: 'PENDING', label: 'Chờ xử lý' }, { value: 'PREPARING', label: 'Đang chuẩn bị' },
  { value: 'READY', label: 'Sẵn sàng' }, { value: 'COMPLETED', label: 'Hoàn thành' }, { value: 'CANCELLED', label: 'Đã hủy' }
];
const paymentStatuses: Array<{ value: PaymentStatus; label: string }> = [
  { value: 'UNPAID', label: 'Chưa thanh toán' }, { value: 'PAID', label: 'Đã thanh toán' }, { value: 'VOIDED', label: 'Đã hoàn tác' }
];
const initialFilter: OrderInvoiceFilter = { statuses: ['PENDING', 'PREPARING', 'READY', 'COMPLETED'], paymentStatuses: ['UNPAID', 'PAID'], page: 1, pageSize: 50 };

function triggerDownload(blob: Blob, fileName: string): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return false;
  const url = window.URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = fileName; document.body.appendChild(anchor); anchor.click(); document.body.removeChild(anchor); window.URL.revokeObjectURL(url); return true;
}

const CheckChoice = <T extends string>({ value, label, selected, onToggle }: { value: T; label: string; selected: boolean; onToggle: (value: T) => void }) => {
  const { theme } = useTheme();
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => onToggle(value)} style={styles.choice}>
    <View style={[styles.checkbox, { borderColor: selected ? theme.primary : theme.borderSubtle, backgroundColor: selected ? theme.primary : theme.surfaceBase }]}>{selected && <AppIcon icon={Check} color="#FFFFFF" size={14} />}</View>
    <Text style={[styles.choiceText, { color: theme.textPrimary }]}>{label}</Text>
  </Pressable>;
};

function InvoiceRow({ item, onPress }: { item: OrderInvoiceListItemDto; onPress: () => void }) {
  const { theme } = useTheme(); const status = getOrderStatusPresentation(item.status);
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, { borderBottomColor: theme.borderSubtle, backgroundColor: pressed ? theme.interactiveQuiet : theme.surfaceBase }]}>
    <Text style={[styles.codeCell, { color: theme.primary }]}>{item.code}</Text>
    <Text style={[styles.timeCell, { color: theme.textPrimary }]}>{formatInvoiceDate(item.createdAt)}</Text>
    <Text style={[styles.customerCell, { color: theme.textPrimary }]} numberOfLines={1}>{getInvoiceCustomerLabel(item)}</Text>
    <Text style={[styles.moneyCell, { color: theme.textPrimary }]}>{formatInvoiceMoney(item.totalGoods)}</Text>
    <Text style={[styles.moneyCell, { color: theme.textSecondary }]}>{formatInvoiceMoney(item.discountAmount)}</Text>
    <Text style={[styles.moneyCell, { color: theme.textPrimary }]}>{formatInvoiceMoney(item.totalAfterDiscount)}</Text>
    <Text style={[styles.moneyCell, { color: item.paidAmount ? theme.success : theme.textSecondary }]}>{formatInvoiceMoney(item.paidAmount)}{item.paymentStatus === 'PAID' && item.paidAmount !== item.finalAmount ? ' · Chưa đủ chứng từ' : ''}</Text>
    <View style={styles.statusCell}><StatusBadge tone={status.tone} label={orderWorkflowLabel(item.status, item.paymentStatus, item.payLaterAuthorized, item.orderType !== 'DELIVERY')} /></View>
  </Pressable>;
}

export const OrdersScreen: React.FC = () => {
  const { theme } = useTheme(); const { token, user } = useAuth(); const { latestOrderStatusChanged, latestOrderPaymentChanged, latestOrderFulfillmentChange, latestReturnChange, documentReconnectRevision, payOrder, voidOrder } = useRestaurant(); const { width } = useWindowDimensions();
  const compact = width < 980;
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [showVoidConfirm, setShowVoidConfirm] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [cancellationSuccess,setCancellationSuccess] = useState('');
  const [voidDisposition, setVoidDisposition] = useState<'RESTOCK' | 'DISCARD'>();
  const [voidChoices,setVoidChoices] = useState<Record<number,'RESTOCK'|'DISCARD'>>({});
  const [activeSection, setActiveSection] = useState<'invoices' | 'returns' | 'partners'>('invoices');
  const [filter, setFilter] = useState<OrderInvoiceFilter>(initialFilter); const [search, setSearch] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchOrderInvoicesApi>> | null>(null); const [detail, setDetail] = useState<OrderInvoiceDetailDto | null>(null);
  const [editingFulfillment, setEditingFulfillment] = useState<OrderInvoiceDetailDto | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [detailError, setDetailError] = useState<string | null>(null); const [exporting, setExporting] = useState<'csv' | 'xlsx' | 'pdf' | null>(null);
  const query = useMemo(() => ({ ...filter, search, from: from || undefined, to: to || undefined }), [filter, from, search, to]);
  const listRequest = useRef(0);
  const load = useCallback(async () => {
    const request = ++listRequest.current;
    setLoading(true); setError(null);
    try {
      const result = await fetchOrderInvoicesApi(token, query);
      if (request === listRequest.current) setData(result);
    } catch (e: unknown) {
      if (request === listRequest.current) setError(e instanceof Error ? e.message : 'Không thể tải danh sách hóa đơn');
    } finally { if (request === listRequest.current) setLoading(false); }
  }, [query, token]);
  useEffect(() => { void load(); }, [load, latestOrderStatusChanged, latestOrderPaymentChanged, latestOrderFulfillmentChange, documentReconnectRevision]);
  const setFilterPatch = (patch: Partial<OrderInvoiceFilter>) => setFilter(current => ({ ...current, page: 1, ...patch }));
  const toggle = <T extends string>(field: 'statuses' | 'paymentStatuses', value: T) => {
    const selected = (filter[field] || []) as T[]; setFilterPatch({ [field]: selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value] } as Partial<OrderInvoiceFilter>);
  };
  const wantedDetail = useRef<number | null>(null);
  const requestVersion = useRef(0);
  const changeVersion = useRef(0);
  const previouslySeen = useRef({ status: latestOrderStatusChanged, payment: latestOrderPaymentChanged, fulfillment: latestOrderFulfillmentChange, returned: latestReturnChange, reconnect: documentReconnectRevision });
  const [detailStale, setDetailStale] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRevision, setDetailRevision] = useState(0);
  const invalidateDetail = useCallback(() => {
    changeVersion.current++;
    setDetailStale(true);
  }, []);
  useEffect(() => {
    const prev = previouslySeen.current;
    previouslySeen.current = { status: latestOrderStatusChanged, payment: latestOrderPaymentChanged, fulfillment: latestOrderFulfillmentChange, returned: latestReturnChange, reconnect: documentReconnectRevision };
    const id = wantedDetail.current;
    if (id !== null && ((prev.reconnect !== documentReconnectRevision) || (prev.returned !== latestReturnChange && latestReturnChange?.orderId === id) || (prev.status !== latestOrderStatusChanged && latestOrderStatusChanged?.orderId === id) ||
                       (prev.payment !== latestOrderPaymentChanged && latestOrderPaymentChanged?.orderId === id) ||
                       (prev.fulfillment !== latestOrderFulfillmentChange && latestOrderFulfillmentChange?.orderIds.includes(id)))) {
      invalidateDetail();
    }
  }, [documentReconnectRevision, invalidateDetail, latestOrderPaymentChanged, latestOrderFulfillmentChange, latestOrderStatusChanged, latestReturnChange]);
  const readDetail = useCallback(async (id: number, opening: boolean) => {
    const seq = ++requestVersion.current;
    const changesAtStart = changeVersion.current;
    setDetailLoading(true);
    setDetailError(null);
    try {
      const result = await fetchOrderInvoiceDetailApi(token, id);
      if (seq !== requestVersion.current || id !== wantedDetail.current || result.id !== id) return;
      setDetail(result);
      setDetailRevision(rev => rev+1);
      const noNewChanges = changesAtStart === changeVersion.current;
      setDetailStale(!noNewChanges);
      return noNewChanges;
    } catch (e: unknown) {
      if (seq !== requestVersion.current || id !== wantedDetail.current) return;
      const message = e instanceof Error ? e.message : 'Không tải được chi tiết hóa đơn.';
      if (opening) setError(message); else { setDetailStale(true); setDetailError(message); }
    } finally {
      if (seq === requestVersion.current) setDetailLoading(false);
    }
  }, [token]);
  useEffect(() => {
    const id = wantedDetail.current;
    if (id !== null && latestOrderFulfillmentChange?.orderIds.includes(id)) void readDetail(id, false);
  }, [latestOrderFulfillmentChange, readDetail]);
  const closeDetail = useCallback(() => {
    wantedDetail.current = null; ++requestVersion.current;
    setDetail(null); setDetailStale(false); setDetailLoading(false); setEditingFulfillment(null);
  }, []);
  const openDetail = useCallback((id: number) => {
    wantedDetail.current = id;
    setDetail(null); setDetailStale(false); setEditingFulfillment(null);
    setMethod('CASH'); setAccountId(null); setShowVoidConfirm(false); setVoidReason('');
    setVoidDisposition(undefined); setVoidChoices({});
    return readDetail(id, true);
  }, [readDetail]);
  const { target } = useCashDocumentLinks();
  useEffect(() => {
    if (target?.kind === 'return') { closeDetail(); setDetailError(null); setActiveSection('returns'); return; }
    if (target?.kind !== 'invoice') return;
    setActiveSection('invoices');
    void openDetail(target.id);
    return () => { ++requestVersion.current; };
  }, [closeDetail, openDetail, target]);
  const refreshTraceAfterSave = async (id: number) => {
    if (id === wantedDetail.current) await readDetail(id, false);
  };
  const exportFile = async (format: 'csv' | 'xlsx') => { setExporting(format); try { const blob = await downloadOrderInvoiceExportApi(token, query, format); if (!triggerDownload(blob, `Hoa_don_${new Date().toISOString().slice(0, 10)}.${format}`)) setError('File đã được tạo. Tải file hiện hỗ trợ trên giao diện Web.'); } catch (e: any) { setError(e.message || 'Không thể xuất hóa đơn'); } finally { setExporting(null); } };
  const canCollectInvoice = !!detail && canCollectOrderPayment(user?.role, detail.status, detail.paymentStatus) &&
    (detail.orderType === 'TAKE_AWAY' || detail.orderType === 'DELIVERY' || (detail.orderType === 'DINE_IN' && !!detail.reservationId &&
      (detail.createdByUser != null || detail.payLaterAuthorized === true)));
  const deposit = useStaffDepositQuote(token, detail, canCollectInvoice);
  const depositOnly = deposit.quote?.amountDue === 0;
  const collectInvoice = async () => {
    if (!detail || detailStale || detailLoading || collecting || voiding || showVoidConfirm || !canCollectInvoice || (deposit.required && !deposit.quote)) return;
    setCollecting(true); setDetailError(null);
    try {
      const result = await payOrder(detail.id, depositOnly ? undefined : method, depositOnly ? undefined : accountId, deposit.quote ?? undefined, detail.finalAmount);
      if (!result.success || !result.order) {
        if (wantedDetail.current !== detail.id) return;
        if (deposit.required) deposit.invalidate();
        invalidateDetail();
        setDetailError(result.error || 'Không thể ghi nhận thanh toán.'); return;
      }
      setDetail(current => current?.id === detail.id ? { ...current, paymentStatus: result.order!.paymentStatus, reconciliation: undefined, paymentMethod: result.order!.paymentMethod ?? null } : current);
      if (detail.reconciliation) await refreshTraceAfterSave(detail.id);
      void load();
    } catch (e) {
      if (deposit.required) deposit.invalidate();
      setDetailError(e instanceof Error ? e.message : 'Không thể ghi nhận thanh toán.');
    }
    finally { setCollecting(false); }
  };
  const voidUnpaidInvoice = async () => {
    if (!detail || detailStale || detailLoading || voiding || collecting || !canVoidUnpaidInvoice(user?.role, detail)) return;
    if (voidReason.trim().length < 3) { setDetailError('Lý do hủy đơn phải có ít nhất 3 ký tự.'); return; }
    setVoiding(true); setDetailError(null);
    try {
      const result = await voidOrder(detail.id, voidReason.trim(), detail.status === 'PENDING' ? undefined : voidDisposition, ...(Object.keys(voidChoices).length ? [Object.entries(voidChoices).map(([id,disposition])=>({orderItemId:Number(id),disposition}))] : []));
      if (!result.success || !result.order) { setDetailError(result.error || 'Không thể hủy đơn.'); return; }
      setDetail(current => current?.id === detail.id ? { ...current, status: result.order!.status, paymentStatus: result.order!.paymentStatus, voidReason: result.order!.voidReason ?? voidReason.trim(), reconciliation: undefined } : current);
      if (detail.reconciliation) await refreshTraceAfterSave(detail.id);
      setShowVoidConfirm(false);
      void load();
    } catch (cause) { setDetailError(cause instanceof Error ? cause.message : 'Không thể hủy đơn.'); }
    finally { setVoiding(false); }
  };
  const exportDetailPdf = async () => { if (!detail || exporting) return; setDetailError(null); setExporting('pdf'); try { await exportHtmlAsPdf(createOrderInvoicePdfHtml(detail), `Hoa_don_${detail.code}.pdf`); } catch (e) { setDetailError(e instanceof Error ? e.message : 'Không thể xuất hóa đơn PDF.'); } finally { setExporting(null); } };
  const items = data?.items || [];
  return <ScrollView style={[styles.screen, { backgroundColor: theme.surfaceCanvas }]} contentContainerStyle={styles.content}>
    {activeSection === 'invoices' && <ScreenHeader title="Hóa đơn" description="Tra cứu đơn hàng, thanh toán và tổng tiền theo bộ lọc" leading={<View style={[styles.headerMark, { backgroundColor: theme.interactiveSecondary }]}><AppIcon icon={ReceiptText} color={theme.primary} /></View>} actions={<View style={styles.headerActions}><Button variant="secondary" label="CSV" icon={Download} loading={exporting === 'csv'} onPress={() => void exportFile('csv')} /><Button variant="secondary" label="XLSX" icon={FileSpreadsheet} loading={exporting === 'xlsx'} onPress={() => void exportFile('xlsx')} /></View>} />}
    <View style={[styles.subNav, { borderBottomColor: theme.borderSubtle }]}><Pressable accessibilityRole="tab" accessibilityState={{ selected: activeSection === 'invoices' }} onPress={() => setActiveSection('invoices')} style={[styles.subNavItem, activeSection === 'invoices' && styles.subNavItemActive, activeSection === 'invoices' && { borderBottomColor: theme.primary }]}><Text style={[styles.subNavText, { color: activeSection === 'invoices' ? theme.primary : theme.textSecondary }]}>Hóa đơn</Text></Pressable><Pressable accessibilityRole="tab" accessibilityState={{ selected: activeSection === 'returns' }} onPress={() => setActiveSection('returns')} style={[styles.subNavItem, activeSection === 'returns' && styles.subNavItemActive, activeSection === 'returns' && { borderBottomColor: theme.primary }]}><Text style={[styles.subNavText, { color: activeSection === 'returns' ? theme.primary : theme.textSecondary }]}>Trả hàng</Text></Pressable><Pressable accessibilityRole="tab" accessibilityState={{ selected: activeSection === 'partners' }} onPress={() => setActiveSection('partners')} style={[styles.subNavItem, activeSection === 'partners' && styles.subNavItemActive, activeSection === 'partners' && { borderBottomColor: theme.primary }]}><Text style={[styles.subNavText, { color: activeSection === 'partners' ? theme.primary : theme.textSecondary }]}>Đối tác giao hàng</Text></Pressable></View>
    {activeSection === 'returns' ? <SalesReturnListScreen /> : activeSection === 'partners' ? <DeliveryPartnersScreen /> : <>
    {!!cancellationSuccess && <InlineAlert tone="success" message={cancellationSuccess} />}
    {error && <InlineAlert title="Không thể tải dữ liệu" message={error} />}
    <View style={[styles.layout, compact && styles.layoutCompact]}>
      <Surface level="base" style={[styles.filters, compact && styles.filtersCompact, { borderColor: theme.borderSubtle }]}>
        <Text style={[styles.panelTitle, { color: theme.textPrimary }]}>Bộ lọc hóa đơn</Text>
        <Text style={[styles.filterLabel, { color: theme.textSecondary }]}>Thời gian</Text>
        <View style={styles.dateRow}><TextInput accessibilityLabel="Từ ngày hóa đơn" value={from} onChangeText={value => { setFrom(value); setFilterPatch({ from: value || undefined }); }} placeholder="Từ ngày" placeholderTextColor={theme.textSecondary} style={[styles.dateInput, { color: theme.textPrimary, borderColor: theme.borderSubtle }]} /><TextInput accessibilityLabel="Đến ngày hóa đơn" value={to} onChangeText={value => { setTo(value); setFilterPatch({ to: value || undefined }); }} placeholder="Đến ngày" placeholderTextColor={theme.textSecondary} style={[styles.dateInput, { color: theme.textPrimary, borderColor: theme.borderSubtle }]} /></View>
        <Text style={[styles.filterLabel, { color: theme.textSecondary }]}>Trạng thái đơn</Text>
        {orderStatuses.map(option => <CheckChoice key={option.value} {...option} selected={filter.statuses?.includes(option.value) || false} onToggle={value => toggle('statuses', value)} />)}
        <Text style={[styles.filterLabel, { color: theme.textSecondary }]}>Thanh toán</Text>
        {paymentStatuses.map(option => <CheckChoice key={option.value} {...option} selected={filter.paymentStatuses?.includes(option.value) || false} onToggle={value => toggle('paymentStatuses', value)} />)}
        <Text style={[styles.futureNote, { color: theme.textSecondary, borderTopColor: theme.borderSubtle }]}>Khách hàng, giao hàng và kênh bán sẽ được bổ sung khi dữ liệu nghiệp vụ tương ứng được kết nối.</Text>
      </Surface>
      <Surface level="raised" style={styles.tableSurface}>
        <View style={styles.toolbar}><View style={[styles.searchBox, { backgroundColor: theme.surfaceBase, borderColor: theme.borderSubtle }]}><AppIcon icon={Search} color={theme.textSecondary} size={18} /><TextInput accessibilityLabel="Tìm theo mã hóa đơn" value={search} onChangeText={value => { setSearch(value); setFilterPatch({ page: 1 }); }} placeholder="Theo mã hóa đơn" placeholderTextColor={theme.textSecondary} style={[styles.searchInput, { color: theme.textPrimary }]} /></View><Button variant="quiet" label="Làm mới" icon={RefreshCw} loading={loading} onPress={() => void load()} /></View>
        {loading && !data ? <View style={styles.state}><ActivityIndicator color={theme.primary} size="large" /><Text style={[styles.muted, { color: theme.textSecondary }]}>Đang tải danh sách hóa đơn...</Text></View> : items.length === 0 ? <EmptyState title="Chưa có hóa đơn phù hợp" description="Thử đổi bộ lọc hoặc tạo đơn hàng mới từ màn hình bán hàng." /> : <ScrollView horizontal showsHorizontalScrollIndicator><View style={styles.tableMinWidth}>
          <View style={[styles.headerRow, { backgroundColor: theme.interactiveSecondary, borderBottomColor: theme.primary }]}><Text style={[styles.codeCell, styles.headerText, { color: theme.textPrimary }]}>Mã hóa đơn</Text><Text style={[styles.timeCell, styles.headerText, { color: theme.textPrimary }]}>Thời gian</Text><Text style={[styles.customerCell, styles.headerText, { color: theme.textPrimary }]}>Khách hàng</Text><Text style={[styles.moneyCell, styles.headerText, { color: theme.textPrimary }]}>Tổng tiền hàng</Text><Text style={[styles.moneyCell, styles.headerText, { color: theme.textPrimary }]}>Giảm giá</Text><Text style={[styles.moneyCell, styles.headerText, { color: theme.textPrimary }]}>Sau giảm giá</Text><Text style={[styles.moneyCell, styles.headerText, { color: theme.textPrimary }]}>Đã xác minh</Text><Text style={[styles.statusCell, styles.headerText, { color: theme.textPrimary }]}>Trạng thái</Text></View>
          {items.map(item => <InvoiceRow key={item.id} item={item} onPress={() => void openDetail(item.id)} />)}
          <View style={[styles.summary, { borderTopColor: theme.borderSubtle }]}><Text style={[styles.muted, { color: theme.textSecondary }]}>Tổng theo bộ lọc</Text><Text style={[styles.summaryValue, { color: theme.textPrimary }]}>{formatInvoiceMoney(data?.summary.totalFinal || 0)}</Text><Text style={[styles.muted, { color: theme.textSecondary }]}>Tổng thu đã xác minh (gồm cọc áp dụng)</Text><Text style={[styles.summaryValue, { color: theme.success }]}>{formatInvoiceMoney(data?.summary.totalPaid || 0)}</Text></View>
          <View style={[styles.pagination, { borderTopColor: theme.borderSubtle }]}><Text style={[styles.muted, { color: theme.textSecondary }]}>Trang {data?.pagination.page} / {Math.max(data?.pagination.totalPages || 1, 1)} · {(data?.pagination.totalRows || 0).toLocaleString('vi-VN')} hóa đơn</Text><View style={styles.paginationActions}><Button variant="quiet" label="Trước" icon={ChevronLeft} disabled={(data?.pagination.page || 1) <= 1} onPress={() => setFilterPatch({ page: (data?.pagination.page || 1) - 1 })} /><Button variant="quiet" label="Sau" icon={ChevronRight} disabled={(data?.pagination.page || 1) >= (data?.pagination.totalPages || 1)} onPress={() => setFilterPatch({ page: (data?.pagination.page || 1) + 1 })} /></View></View>
        </View></ScrollView>}
      </Surface>
    </View>
    <Modal visible={Boolean(detail)} transparent animationType="slide" onRequestClose={editingFulfillment ? () => setEditingFulfillment(null) : closeDetail}>
      <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
        <Surface level="raised" style={styles.detailCard}>
          {!editingFulfillment && <View style={[styles.detailHeader, { borderBottomColor: theme.borderSubtle }]}>
            <View style={styles.detailHeaderCopy}>
              <Text style={[styles.detailTitle, { color: theme.textPrimary }]}>{detail?.code}</Text>
              <Text style={[styles.muted, { color: theme.textSecondary }]}>{detail ? formatInvoiceDate(detail.createdAt) : ''}</Text>
            </View>
            <Pressable accessibilityRole="button" style={styles.closeButton} accessibilityLabel="Đóng chi tiết hóa đơn" onPress={closeDetail}><AppIcon icon={X} color={theme.textPrimary} /></Pressable>
          </View>}
          {editingFulfillment ? <ScrollView style={styles.detailScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.detailContent}>
            <OrderFulfillmentEditor order={editingFulfillment} onCancel={() => setEditingFulfillment(null)} onReload={() => {
              setEditingFulfillment(null); void readDetail(editingFulfillment.id, false);
            }} onUpdated={() => {
              setEditingFulfillment(null); void refreshTraceAfterSave(editingFulfillment.id); void load();
            }} />
          </ScrollView> : detail && <ScrollView style={styles.detailScroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.detailContent}>
            {detailStale && <View testID="invoice-detail-stale"><InlineAlert tone="warning" message="Dữ liệu đã đổi ở máy khác. Tải lại hóa đơn trước khi thao tác; nội dung đang nhập được giữ." /><Button variant="quiet" loading={detailLoading} label="Tải lại hóa đơn" onPress={() => { if (detail) { if (deposit.required) deposit.invalidate(); const id = detail.id; const request = readDetail(id, false); const seq = requestVersion.current; void request.then(current => { if (current && wantedDetail.current === id && requestVersion.current === seq && deposit.required) void deposit.refresh(); }); } }} /></View>}

            {detailError ? <InlineAlert title="Không thể xử lý hóa đơn" message={detailError} /> : null}
            {detail.fulfillmentEdit && <Button testID="invoice-edit-order-fulfillment" variant="secondary" label="Đổi hình thức phục vụ"
              disabled={detailStale || detailLoading || collecting || voiding || showVoidConfirm} onPress={() => setEditingFulfillment(detail)} />}
                        {canCollectInvoice && <View style={{ gap: spacing.sm }}>
              <Text style={{ color: theme.textPrimary }}>{orderWorkflowLabel(detail.status, detail.paymentStatus, detail.payLaterAuthorized)}</Text>
              <StaffDepositQuote state={deposit} busy={collecting} />
              {(!deposit.required || (deposit.quote && !depositOnly)) && <>
              <View accessibilityRole="radiogroup" style={styles.detailMethods}>
                {(['CASH', 'BANK_TRANSFER', 'E_WALLET'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: method === value }} disabled={collecting} onPress={() => { setMethod(value); setAccountId(null); }}>
                  <Text style={{ color: value === method ? theme.primary : theme.textSecondary }}>{value === 'CASH' ? 'Tiền mặt' : value === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Ví điện tử'}</Text>
                </Pressable>)}
              </View>
              <CashbookAccountChoice token={token} paymentMethod={method} value={accountId} onChange={setAccountId} />
              </>}
              <Button testID={detail.reservationId ? 'invoice-collect-booking' : detail.orderType === 'DELIVERY' ? 'invoice-collect-delivery' : 'invoice-collect-takeaway'}
                label={depositOnly ? 'Xác nhận áp cọc' : 'Xác nhận đã nhận tiền'} loading={collecting}
                disabled={detailStale || detailLoading || voiding || showVoidConfirm || (deposit.required && !deposit.quote)} onPress={() => void collectInvoice()} />
              <PayLaterApproval key={detail.id} order={detail} disabled={collecting || detailStale || detailLoading} onApproved={() => {
                const approvedId = detail.id;
                setDetail(current => current?.id === approvedId && wantedDetail.current === approvedId ? { ...current, payLaterAuthorized: true } : current); void load();
              }} />
            </View>}
            <CancelPaidOrder key={detail.id} order={detail} disabled={detailStale || detailLoading || collecting || voiding}
              onComplete={result => { closeDetail(); setCancellationSuccess(`Đã dừng phục vụ ${detail.code}, hoàn ${formatInvoiceMoney(result.refundedAmount)}. Phiếu ${result.returnCode}.`); void load(); }} />
            {canVoidUnpaidInvoice(user?.role, detail) && <View style={{ gap: spacing.sm }}>
              {!showVoidConfirm ? <Button testID="invoice-open-void" variant="danger" label="Hủy đơn chưa thanh toán" disabled={detailStale || detailLoading || collecting || voiding} onPress={() => { setDetailError(null); setShowVoidConfirm(true); }} /> : <Surface level="sunken" style={{ gap: spacing.sm, padding: spacing.md }}>
                <Text style={{ color: theme.textPrimary }}>Xác nhận hủy đơn {detail.code}. Thao tác sẽ lưu lý do và hoàn tác đơn chưa thanh toán.</Text>
                {detail.status !== 'PENDING' && <CancellationDisposition value={voidDisposition} onChange={value=>{setVoidDisposition(value);setVoidChoices({});}} lines={detail.items.map(item=>({id:item.id,name:item.menuItemName}))} choices={voidChoices} onLineChange={(id,value)=>setVoidChoices(old=>({...old,[id]:value}))} disabled={voiding} />}
                <TextInput testID="invoice-void-reason" accessibilityLabel="Lý do hủy đơn" value={voidReason} onChangeText={setVoidReason} placeholder="Lý do hủy đơn" placeholderTextColor={theme.textSecondary} style={[styles.dateInput, { color: theme.textPrimary, borderColor: theme.borderSubtle }]} />
                <View style={styles.detailActions}><Button variant="quiet" label="Giữ đơn" disabled={voiding} onPress={() => { setShowVoidConfirm(false); setVoidReason(''); setDetailError(null); }} /><Button testID="invoice-confirm-void" variant="danger" label="Xác nhận hủy đơn" loading={voiding} disabled={detailStale || detailLoading} onPress={() => void voidUnpaidInvoice()} /></View>
              </Surface>}
            </View>}
            <View style={styles.detailMeta}>
              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Trạng thái đơn</Text>
              <StatusBadge tone={getOrderStatusPresentation(detail.status).tone} label={getOrderStatusPresentation(detail.status).label} />
              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Thanh toán</Text>
              <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{getPaymentStatusLabel(detail.paymentStatus)}{detail.paymentMethod ? ` · ${detail.paymentMethod === 'BANK_TRANSFER' ? 'Chuyển khoản' : detail.paymentMethod === 'CREDIT_CARD' ? 'Thẻ' : detail.paymentMethod === 'E_WALLET' ? 'Ví điện tử' : 'Tiền mặt'}` : ''}</Text>
              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Khách hàng</Text>
              <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{getInvoiceCustomerLabel(detail)}</Text>
              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Hình thức</Text>
              <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{detail.orderType === 'DINE_IN' ? `Dùng tại bàn ${detail.tableNumber ?? '—'}` : detail.orderType === 'DELIVERY' ? `Giao hàng${detail.deliveryPartnerName ? ` · ${detail.deliveryPartnerName}` : ''}` : 'Mang đi'}</Text>
              {detail.deliveryAddress ? <><Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Địa chỉ giao</Text><Text style={[styles.detailValue, { color: theme.textPrimary }]}>{detail.deliveryAddress}</Text></> : null}
            </View>
            {detail.items.map(item => <View key={item.id} style={[styles.detailRow, { borderBottomColor: theme.borderSubtle }]}>
              <View style={styles.detailItem}>
                <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{item.menuItemName}</Text>
                <Text style={[styles.muted, { color: theme.textSecondary }]}>{item.sku} · {item.quantity} × {formatInvoiceMoney(item.unitPrice)}</Text>
                {item.notes ? <Text style={[styles.muted, { color: theme.textSecondary }]}>Ghi chú: {item.notes}</Text> : null}
              </View>
              <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{formatInvoiceMoney(item.subtotal)}</Text>
            </View>)}
            {detail.notes ? <Text style={[styles.muted, { color: theme.textSecondary, marginTop: spacing.md }]}>Ghi chú đơn: {detail.notes}</Text> : null}
            <View style={styles.detailBreakdown}>
              <View style={styles.detailSummaryRow}><Text style={[styles.muted, { color: theme.textSecondary }]}>Cộng tiền món</Text><Text style={[styles.detailValue, { color: theme.textPrimary }]}>{formatInvoiceMoney(detail.totalGoods)}</Text></View>
              {detail.discountAmount > 0 ? <View style={styles.detailSummaryRow}><Text style={[styles.muted, { color: theme.textSecondary }]}>Giảm giá{detail.voucherCode ? ` · ${detail.voucherCode}` : ''}</Text><Text style={[styles.detailValue, { color: theme.textPrimary }]}>−{formatInvoiceMoney(detail.discountAmount)}</Text></View> : null}
              {detail.deliveryFee > 0 ? <View style={styles.detailSummaryRow}><Text style={[styles.muted, { color: theme.textSecondary }]}>Phí giao hàng</Text><Text style={[styles.detailValue, { color: theme.textPrimary }]}>{formatInvoiceMoney(detail.deliveryFee)}</Text></View> : null}
              <View style={styles.detailSummaryRow}><Text style={[styles.muted, { color: theme.textSecondary }]}>Thuế GTGT</Text><Text style={[styles.detailValue, { color: theme.textPrimary }]}>{formatInvoiceMoney(detail.vatAmount)}</Text></View>
              <View style={styles.detailTotal}><Text style={[styles.detailValue, { color: theme.textPrimary }]}>Tổng thanh toán</Text><Text style={[styles.summaryValue, { color: theme.primary }]}>{formatInvoiceMoney(detail.finalAmount)}</Text></View>
            </View>
            <OrderPricingSnapshotPanel key={'price:'+detail.id} invoice={detail} />
            <InvoiceTracePanel invoiceId={detail.id} data={detail.reconciliation} />
            <OrderKitchenStockTrace key={detail.id} orderId={detail.id} token={token} revision={String(detailRevision)} />
          </ScrollView>}
          {!editingFulfillment && <View style={[styles.detailActions, { borderTopColor: theme.borderSubtle }]}>
            <Button variant="secondary" label="Đóng" onPress={closeDetail} />
            <Button variant="primary" label="In / lưu PDF" icon={Printer} loading={exporting === 'pdf'} disabled={!detail} onPress={() => void exportDetailPdf()} />
          </View>}
        </Surface>
      </View>
    </Modal>
    </>}
  </ScrollView>;
};

const styles = StyleSheet.create({
  closeButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
  detailHeaderCopy: { flex: 1, minWidth: 0 },
  detailScroll: { flexShrink: 1, minHeight: 0 },
  detailMethods: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  detailBreakdown: { borderTopColor: '#E2E8F0', borderTopWidth: 1, marginTop: spacing.lg, paddingTop: spacing.sm },
  detailSummaryRow: { flexWrap: 'wrap', columnGap: spacing.sm, alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.xs },
  detailActions: { flexWrap: 'wrap', flexShrink: 0, borderTopWidth: 1, flexDirection: 'row', gap: spacing.sm, justifyContent: 'flex-end', padding: spacing.lg },
  screen: { flex: 1 }, content: { gap: spacing.lg, padding: spacing.lg }, headerMark: { alignItems: 'center', borderRadius: radii.md, height: 44, justifyContent: 'center', width: 44 }, headerActions: { flexDirection: 'row', gap: spacing.sm }, subNav: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', gap: spacing.lg }, subNavItem: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs, minHeight: 38, paddingHorizontal: spacing.sm }, subNavItemActive: { borderBottomWidth: 2 }, subNavText: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm }, comingSoon: { fontFamily: typography.families.body, fontSize: typography.sizes.xs }, layout: { flexDirection: 'row', gap: spacing.lg }, layoutCompact: { flexDirection: 'column' }, filters: { borderRadius: radii.md, borderWidth: 1, gap: spacing.sm, padding: spacing.md, width: 260 }, filtersCompact: { width: '100%' }, panelTitle: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md, marginBottom: spacing.xs }, filterLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm, marginTop: spacing.sm }, dateRow: { flexDirection: 'row', gap: spacing.xs }, dateInput: { borderRadius: radii.sm, borderWidth: 1, flex: 1, minHeight: spacing.touchTargetMobile, minWidth: 0, paddingHorizontal: spacing.sm }, choice: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, minHeight: 32 }, checkbox: { alignItems: 'center', borderRadius: 4, borderWidth: 1, height: 19, justifyContent: 'center', width: 19 }, choiceText: { fontFamily: typography.families.body, fontSize: typography.sizes.sm }, futureNote: { borderTopWidth: 1, fontFamily: typography.families.body, fontSize: typography.sizes.xs, lineHeight: 18, marginTop: spacing.md, paddingTop: spacing.md }, tableSurface: { flex: 1, minWidth: 0, overflow: 'hidden' }, toolbar: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'space-between', padding: spacing.md }, searchBox: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flex: 1, flexDirection: 'row', gap: spacing.sm, maxWidth: 520, minHeight: 44, paddingHorizontal: spacing.md }, searchInput: { flex: 1, fontFamily: typography.families.body, fontSize: typography.sizes.md, minHeight: 40 }, state: { alignItems: 'center', gap: spacing.md, justifyContent: 'center', minHeight: 360 }, muted: { fontFamily: typography.families.body, fontSize: typography.sizes.sm }, tableMinWidth: { minWidth: 1250 }, headerRow: { borderBottomWidth: 1, flexDirection: 'row', minHeight: 44, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }, headerText: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.xs }, row: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', minHeight: 58, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }, codeCell: { width: 145 }, timeCell: { width: 155 }, customerCell: { paddingHorizontal: spacing.sm, width: 170 }, moneyCell: { textAlign: 'right', width: 155 }, statusCell: { alignItems: 'flex-start', paddingLeft: spacing.sm, width: 150 }, summary: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'flex-end', padding: spacing.md }, summaryValue: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.lg, fontVariant: [...typography.numeric.fontVariant] }, pagination: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md }, paginationActions: { flexDirection: 'row', gap: spacing.sm }, modalBackdrop: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.lg }, detailCard: { maxHeight: '88%', maxWidth: 720, width: '100%' }, detailHeader: { gap: spacing.sm, flexShrink: 0, alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', padding: spacing.lg }, detailTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl }, detailContent: { padding: spacing.lg }, detailMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg }, detailLabel: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.sm, marginLeft: spacing.md }, detailValue: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md }, detailRow: { gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.md }, detailItem: { flexGrow: 1, flexBasis: 118, minWidth: 0, gap: 3 }, detailTotal: { flexWrap: 'wrap', columnGap: spacing.sm, alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingTop: spacing.lg }
});
