import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LayoutGrid, ShoppingBag, Truck } from 'lucide-react-native';
import type { DiningTableDto, OrderInvoiceDetailDto, OrderInvoiceListDataDto, OrderInvoiceListItemDto, OrderStatus, OrderType, PaymentStatus } from '../../api/contracts';
import { fetchOrderInvoiceDetailApi, fetchOrderInvoicesApi } from '../../api/orderInvoices';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { awaitsKitchenPayment, canCollectSavedOrder, orderPaymentLabel } from '../../lib/orderWorkflow';
import { radii, spacing, typography } from '../../theme';
import { AppIcon, Button, EmptyState, InlineAlert, ScreenHeader, StatusBadge, Surface } from '../../ui';
import { formatInvoiceDate, formatInvoiceMoney, getOrderStatusPresentation } from '../orders/invoiceViewModel';
import { OrderFulfillmentEditor } from '../orders/OrderFulfillmentEditor';
import { TableVisitSummary } from '../tables/TableVisitSummary';
import { PosOrderPayment } from './PosOrderPayment';

export const posTableName = (table: DiningTableDto) => table.displayName || `Bàn ${String(table.tableNumber).padStart(2, '0')}`;

function FilterRow<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const { theme } = useTheme();
  return <View accessibilityLabel={label} style={styles.filters}>
    {options.map(option => <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: value === option.value }}
      onPress={() => onChange(option.value)} style={[styles.filter, { backgroundColor: value === option.value ? theme.interactiveSecondary : theme.surfaceCanvas }]}>
      <Text style={[styles.strong, { color: value === option.value ? theme.primary : theme.textSecondary }]}>{option.label}</Text>
    </Pressable>)}
  </View>;
}

const tableStatuses = [
  { value: 'all', label: 'Mọi trạng thái' }, { value: 'AVAILABLE', label: 'Trống' },
  { value: 'OCCUPIED', label: 'Đang phục vụ' }, { value: 'cleaning', label: 'Cần dọn' }
] as const;

export function PosTablesPane({ tables, loading, area, status, selectedId, onArea, onStatus, onTable, onTakeaway, onDelivery, onRefresh }: {
  tables: DiningTableDto[];
  loading: boolean;
  area: string;
  status: typeof tableStatuses[number]['value'];
  selectedId: number | null;
  onArea: (value: string) => void;
  onStatus: (value: typeof tableStatuses[number]['value']) => void;
  onTable: (value: DiningTableDto) => void;
  onTakeaway: () => void;
  onDelivery: () => void;
  onRefresh: () => void;
}) {
  const { theme } = useTheme();
  const activeTables = tables.filter(table => table.isActive !== false);
  const areas = new Map<string, string>();
  for (const table of activeTables) areas.set(String(table.area?.id ?? 'unassigned'), table.area?.name ?? 'Chưa xếp khu vực');
  const visible = activeTables.filter(table => (area === 'all' || String(table.area?.id ?? 'unassigned') === area) &&
    (status === 'all' || (status === 'cleaning' ? ['DIRTY', 'NEED_CLEANING'].includes(table.status) : status === table.status)));

  return <ScrollView contentContainerStyle={styles.pane}>
    <ScreenHeader title="Sơ đồ bàn" />
    <View style={styles.filters}>
      <Button variant="secondary" icon={ShoppingBag} label="Đơn mang đi" onPress={onTakeaway} />
      <Button variant="secondary" icon={Truck} label="Tạo đơn giao" onPress={onDelivery} />
    </View>
    {areas.size > 0 && <FilterRow label="Khu vực bàn" options={[{ value: 'all', label: 'Mọi khu vực' }, ...Array.from(areas, ([value, label]) => ({ value, label }))]} value={area} onChange={onArea} />}
    <FilterRow label="Trạng thái bàn" options={tableStatuses} value={status} onChange={onStatus} />
    {loading && activeTables.length === 0 ? <ActivityIndicator accessibilityLabel="Đang tải sơ đồ bàn" color={theme.primary} /> : visible.length === 0 ? <>
      <EmptyState title="Không có bàn phù hợp" description="Đổi khu vực hoặc trạng thái để xem các bàn khác." />
      {activeTables.length === 0 && <Button variant="secondary" label="Tải lại sơ đồ bàn" onPress={onRefresh} />}
    </> : <View style={styles.tableGrid}>
      {visible.map(table => {
        const needsCleaning = table.status === 'DIRTY' || table.status === 'NEED_CLEANING';
        const occupied = table.status === 'OCCUPIED';
        const selectable = !needsCleaning && (!occupied || !!(table.currentOrderId || table.orders?.length || table.visitOrders?.length));
        const selected = table.id === selectedId;
        const label = needsCleaning ? 'Cần dọn' : occupied ? 'Đang phục vụ' : 'Trống';
        return <Pressable key={table.id} testID={`pos-floor-table-${table.id}`} accessibilityRole="button" disabled={!selectable}
          accessibilityState={{ disabled: !selectable, selected }} onPress={() => onTable(table)}
          style={({ pressed }) => [styles.table, { borderColor: selected ? theme.primary : theme.borderSubtle,
            backgroundColor: selected || pressed ? theme.interactiveSecondary : theme.surfaceCanvas }]}>
          <AppIcon icon={LayoutGrid} color={selected || occupied ? theme.primary : theme.textSecondary} size={20} />
          <Text style={[styles.tableTitle, { color: theme.textPrimary }]}>{posTableName(table)}</Text>
          <StatusBadge label={label} tone={needsCleaning ? 'warning' : occupied ? 'info' : 'neutral'} />
        </Pressable>;
      })}
    </View>}
  </ScrollView>;
}

const deliveryStatuses: ReadonlyArray<{ value: OrderStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Mọi tiến độ' }, { value: 'PENDING', label: 'Mới' }, { value: 'PREPARING', label: 'Đang chuẩn bị' },
  { value: 'READY', label: 'Sẵn sàng' }, { value: 'COMPLETED', label: 'Hoàn tất' }, { value: 'CANCELLED', label: 'Đã hủy' }
];
const deliveryPayments: ReadonlyArray<{ value: PaymentStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Mọi thanh toán' }, { value: 'UNPAID', label: 'Chưa thanh toán' },
  { value: 'PAID', label: 'Đã thanh toán' }
];

function OrderBadges({ order }: { order: Pick<OrderInvoiceListItemDto, 'status' | 'paymentStatus'> }) {
  const stage = getOrderStatusPresentation(order.status);
  return <View style={styles.filters}>
    <StatusBadge {...stage} />
    <StatusBadge label={orderPaymentLabel(order.paymentStatus)} tone={order.paymentStatus === 'PAID' ? 'success' : 'neutral'} />
  </View>;
}

export function PosDeliveryPane({ selectedId, newOrderId, onSelect, onCreate }: {
  selectedId: number | null;
  newOrderId: number | undefined;
  onSelect: (id: number) => void;
  onCreate: () => void;
}) {
  const { token } = useAuth();
  const { theme } = useTheme();
  const { latestOrderStatusChanged, latestOrderPaymentChanged, latestOrderFulfillmentChange, documentReconnectRevision } = useRestaurant();
  const [status, setStatus] = useState<OrderStatus | 'all'>('all');
  const [payment, setPayment] = useState<PaymentStatus | 'all'>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<OrderInvoiceListDataDto | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void fetchOrderInvoicesApi(token, {
        orderTypes: ['DELIVERY'], statuses: status === 'all' ? undefined : [status],
        paymentStatuses: payment === 'all' ? undefined : [payment], search: query.trim(), page, pageSize: 20
      }).then(result => {
        if (!active) return;
        setError('');
        const lastPage = Math.max(1, result.pagination.totalPages);
        if (page > lastPage) setPage(lastPage);
        else setData(result);
      }).catch(cause => { if (active) setError(cause.message || 'Không thể tải đơn giao.'); });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [documentReconnectRevision, latestOrderPaymentChanged, latestOrderFulfillmentChange, latestOrderStatusChanged, newOrderId, page, payment, query, reload, status, token]);

  const resetResults = () => { setData(null); setError(''); };
  const resetPage = () => { resetResults(); setPage(1); };
  const changePage = (value: number) => { resetResults(); setPage(value); };

  return <View style={styles.deliveryPane}>
    <View style={styles.pane}>
      <View style={styles.headingRow}>
        <ScreenHeader title="Đơn giao" />
        <View style={styles.filters}>
          <Button label="Tải lại" variant="quiet" onPress={() => { resetResults(); setReload(value => value + 1); }} />
          <Button icon={Truck} label="Tạo đơn giao" variant="secondary" onPress={onCreate} />
        </View>
      </View>
      <TextInput accessibilityLabel="Tìm đơn giao" placeholder="Tìm theo mã đơn"
        placeholderTextColor={theme.textSecondary} maxLength={120} value={query} onChangeText={value => { resetPage(); setQuery(value); }}
        style={[styles.search, { borderColor: theme.borderSubtle, color: theme.textPrimary, backgroundColor: theme.surfaceCanvas }]} />
      <FilterRow label="Tiến độ đơn giao" options={deliveryStatuses} value={status} onChange={value => { if (value !== status) { resetPage(); setStatus(value); } }} />
      <FilterRow label="Thanh toán đơn giao" options={deliveryPayments} value={payment} onChange={value => { if (value !== payment) { resetPage(); setPayment(value); } }} />
    </View>
    {error ? <View style={styles.pane}>
      <InlineAlert title="Không thể tải đơn giao" message={error} />
      <Button label="Thử lại" variant="secondary" onPress={() => { resetResults(); setReload(value => value + 1); }} />
    </View> : !data ? <ActivityIndicator accessibilityLabel="Đang tải đơn giao" color={theme.primary} /> :
      <FlatList data={data.items} keyExtractor={item => String(item.id)} contentContainerStyle={styles.deliveryList} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<EmptyState title="Không có đơn giao phù hợp" description="Đổi bộ lọc hoặc tạo đơn giao mới." />}
        ListFooterComponent={data.pagination.totalPages > 1 ? <View style={styles.headingRow}>
          <Button variant="secondary" label="Trang trước" disabled={page <= 1} onPress={() => changePage(page - 1)} />
          <Text style={{ color: theme.textSecondary }}>{page}/{data.pagination.totalPages}</Text>
          <Button variant="secondary" label="Trang sau" disabled={page >= data.pagination.totalPages} onPress={() => changePage(page + 1)} />
        </View> : null}
        renderItem={({ item }) => <Pressable testID={`pos-delivery-order-${item.id}`} accessibilityRole="button" accessibilityState={{ selected: item.id === selectedId }}
          onPress={() => onSelect(item.id)} style={({ pressed }) => [styles.orderCard, {
            backgroundColor: item.id === selectedId || pressed ? theme.interactiveSecondary : theme.surfaceCanvas,
            borderColor: item.id === selectedId ? theme.primary : theme.borderSubtle
          }]}>
          <View style={styles.headingRow}>
            <Text style={[styles.strong, { color: theme.textPrimary }]}>{item.code}</Text>
            <Text style={[styles.strong, { color: theme.textPrimary }]}>{formatInvoiceMoney(item.finalAmount)}</Text>
          </View>
          <Text style={{ color: theme.textSecondary }}>{item.customerName || 'Khách lẻ'} · {formatInvoiceDate(item.createdAt)}</Text>
          <OrderBadges order={item} />
        </Pressable>} />}
  </View>;
}

export function PosOrderDetail({ id, width, onBack, onFulfillmentChanged, onAddon, onSelect }: { id: number; width?: number; onBack: () => void; onFulfillmentChanged: (type: OrderType) => void; onAddon?: (table: DiningTableDto, orderId: number) => void; onSelect?: (id: number) => void }) {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { tables, latestOrderStatusChanged, latestOrderPaymentChanged, latestOrderFulfillmentChange, latestReturnChange, documentReconnectRevision } = useRestaurant();
  const table = tables.find(value => value.orders?.some(order => order.id === id) || value.visitOrders?.some(order => order.id === id));
  const [detail, setDetail] = useState<OrderInvoiceDetailDto | null>(null);
  const [editing, setEditing] = useState<OrderInvoiceDetailDto | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<OrderInvoiceDetailDto | null>(null);
  const paymentBusy = useRef(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const status = latestOrderStatusChanged?.orderId === id ? latestOrderStatusChanged : null;
  const payment = latestOrderPaymentChanged?.orderId === id ? latestOrderPaymentChanged : null;
  const returned = latestReturnChange?.orderId === id ? latestReturnChange : null;
  const fulfillment = latestOrderFulfillmentChange?.orderIds.includes(id) ? latestOrderFulfillmentChange : null;

  useEffect(() => {
    let active = true;
    void fetchOrderInvoiceDetailApi(token, id).then(result => {
      if (active) { setDetail(result); setError(''); }
    }).catch(cause => { if (active) setError(cause.message || 'Không thể tải chi tiết đơn.'); });
    return () => { active = false; };
  }, [documentReconnectRevision, fulfillment, id, payment, reload, returned, status, token]);

  const reloadAfterEdit = () => { setEditing(null); setDetail(null); setReload(value => value + 1); };

  return <Surface level="base" style={[styles.detail, { borderLeftColor: theme.borderSubtle }, width ? { width, borderLeftWidth: 1 } : { flex: 1 }]}>
    <View testID="pos-order-detail" style={[styles.headingRow, styles.detailHeader, { borderBottomColor: theme.borderSubtle }]}>
      <Text accessibilityRole="header" style={[styles.tableTitle, { color: theme.textPrimary }]}>Chi tiết đơn</Text>
      <Button label="Về đơn nháp" variant="quiet" onPress={onBack} />
    </View>
    {error ? <View style={styles.pane}><InlineAlert message={error} /><Button variant="secondary" label="Thử lại" onPress={() => { setError(''); setReload(value => value + 1); }} /></View> :
      !detail ? <ActivityIndicator accessibilityLabel="Đang tải chi tiết đơn" color={theme.primary} /> : <>
        <ScrollView contentContainerStyle={styles.pane}>
          <Text style={[styles.tableTitle, { color: theme.textPrimary }]}>{detail.code}</Text>
          <OrderBadges order={detail} />
          {awaitsKitchenPayment(detail) && <InlineAlert tone="info" message="Đơn đã lưu, chưa gửi bếp. Xác nhận thu tiền để tự gửi đơn xuống bếp; nếu khách trả sau, cần Admin duyệt." />}
          {table && onAddon && <TableVisitSummary table={table} onAddon={order => onAddon(table, order.id)} onSelect={order => onSelect?.(order.id)} />}
          {detail.fulfillmentEdit && <Button testID="pos-edit-order-fulfillment" variant="secondary" label="Đổi hình thức phục vụ" onPress={() => setEditing(detail)} />}
          <Text style={{ color: theme.textSecondary }}>{detail.customerName || 'Khách lẻ'} · {formatInvoiceDate(detail.createdAt)}</Text>
          {detail.orderType === 'DELIVERY' && <Text style={{ color: theme.textPrimary }}>
            {[detail.deliveryPartnerName, detail.deliveryAddress].filter(Boolean).join(' · ') || 'Đơn giao hàng'}
          </Text>}
          {detail.orderType === 'DINE_IN' && detail.tableNumber !== null && <Text style={{ color: theme.textPrimary }}>Bàn {detail.tableNumber}</Text>}
          {detail.orderType === 'TAKE_AWAY' && <Text style={{ color: theme.textPrimary }}>Mang đi</Text>}
          {detail.items.map(item => <View key={item.id} style={[styles.detailLine, { borderBottomColor: theme.borderSubtle }]}>
            <View style={styles.lineName}>
              <Text style={[styles.strong, { color: theme.textPrimary }]}>{item.quantity} × {item.menuItemName}</Text>
              {item.notes ? <Text style={{ color: theme.textSecondary }}>{item.notes}</Text> : null}
            </View>
            <Text style={{ color: theme.textPrimary }}>{formatInvoiceMoney(item.subtotal)}</Text>
          </View>)}
          {detail.discountAmount > 0 && <View style={styles.headingRow}>
            <Text style={{ color: theme.textSecondary }}>Giảm giá{detail.voucherCode ? ` · ${detail.voucherCode}` : ''}</Text>
            <Text style={{ color: theme.textPrimary }}>−{formatInvoiceMoney(detail.discountAmount)}</Text>
          </View>}
          {detail.vatAmount > 0 && <View style={styles.headingRow}>
            <Text style={{ color: theme.textSecondary }}>Thuế GTGT</Text>
            <Text style={{ color: theme.textPrimary }}>{formatInvoiceMoney(detail.vatAmount)}</Text>
          </View>}
          {detail.deliveryFee > 0 && <View style={styles.headingRow}>
            <Text style={{ color: theme.textSecondary }}>Phí giao hàng</Text>
            <Text style={{ color: theme.textPrimary }}>{formatInvoiceMoney(detail.deliveryFee)}</Text>
          </View>}
        </ScrollView>
        <View style={[styles.pane, styles.detailFooter, { borderColor: theme.borderSubtle }]}>
          {canCollectSavedOrder(user?.role, detail) && <Button testID="pos-collect-saved-order" label="Thu tiền" onPress={() => setPaymentOrder(detail)} />}
          <View style={styles.headingRow}>
            <Text style={[styles.strong, { color: theme.textSecondary }]}>Tổng thanh toán</Text>
            <Text style={[styles.tableTitle, { color: theme.primary }]}>{formatInvoiceMoney(detail.finalAmount)}</Text>
          </View>
        </View>
      </>}
    {paymentOrder && <Modal transparent visible animationType="fade" onRequestClose={() => { if (!paymentBusy.current) setPaymentOrder(null); }}>
      <View style={[styles.editorBackdrop, { backgroundColor: theme.overlay }]}>
        <Surface level="raised" style={styles.editorCard}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pane}>
            <PosOrderPayment order={paymentOrder} onBusyChange={value => { paymentBusy.current = value; }}
              onCancel={() => { if (!paymentBusy.current) setPaymentOrder(null); }}
              onPaid={paid => { setPaymentOrder(null); setDetail(current => current?.id === paid.id ? { ...current, paymentStatus: paid.paymentStatus } : current); setReload(value => value + 1); }} />
          </ScrollView>
        </Surface>
      </View>
    </Modal>}
    {editing && <Modal transparent visible animationType="fade" onRequestClose={() => setEditing(null)}>
      <View style={[styles.editorBackdrop, { backgroundColor: theme.overlay }]}>
        <Surface level="raised" style={styles.editorCard}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pane}>
            <OrderFulfillmentEditor order={editing} onCancel={() => setEditing(null)} onReload={reloadAfterEdit}
              onUpdated={type => { onFulfillmentChanged(type); reloadAfterEdit(); }} />
          </ScrollView>
        </Surface>
      </View>
    </Modal>}
  </Surface>;
}

const styles = StyleSheet.create({
  pane: { gap: spacing.sm, padding: spacing.lg },
  filters: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  filter: { borderRadius: radii.pill, justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.md },
  strong: { fontFamily: typography.families.bodySemibold },
  tableGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  table: { alignItems: 'flex-start', borderRadius: radii.md, borderWidth: 1, flexBasis: 140, flexGrow: 1, gap: spacing.xs, maxWidth: 220, minHeight: 105, padding: spacing.md },
  tableTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.lg },
  headingRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'space-between' },
  deliveryPane: { flex: 1, minHeight: 0 },
  deliveryList: { gap: spacing.sm, padding: spacing.lg, paddingTop: 0 },
  orderCard: { borderRadius: radii.md, borderWidth: 1, gap: spacing.sm, padding: spacing.md },
  search: { borderRadius: radii.md, borderWidth: 1, minHeight: 44, paddingHorizontal: spacing.md },
  detail: { minWidth: 0, minHeight: 0, borderRadius: 0 },
  detailHeader: { borderBottomWidth: 1, padding: spacing.md },
  detailFooter: { borderTopWidth: 1 },
  detailLine: { alignItems: 'flex-start', borderBottomWidth: 1, flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between', paddingVertical: spacing.sm },
  lineName: { flex: 1, gap: spacing.xs },
  editorBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  editorCard: { width: '100%', maxWidth: 620, maxHeight: '94%' }
});
