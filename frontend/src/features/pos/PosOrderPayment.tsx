import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { OrderDto, OrderInvoiceDetailDto, PaymentMethod } from '../../api/contracts';
import { fetchOrderInvoiceDetailApi } from '../../api/orderInvoices';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { awaitsKitchenPayment, canCollectSavedOrder } from '../../lib/orderWorkflow';
import { Button, InlineAlert } from '../../ui';
import { CashbookAccountChoice } from '../cashbook/CashbookAccountChoice';
import { formatInvoiceMoney } from '../orders/invoiceViewModel';
import { StaffDepositQuote, useStaffDepositQuote } from './StaffDepositQuote';

export function PosOrderPayment({ order, onPaid, onCancel, onBusyChange }: {
  order: OrderInvoiceDetailDto;
  onPaid: (order: OrderDto) => void;
  onCancel: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { user, token } = useAuth();
  const { theme } = useTheme();
  const { payOrder, latestOrderStatusChanged, latestOrderPaymentChanged, latestOrderFulfillmentChange, latestReturnChange, documentReconnectRevision } = useRestaurant();
  const [current, setCurrent] = useState(order);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const requestVersion = useRef(0), inFlight = useRef(false);
  const status = latestOrderStatusChanged?.orderId === order.id ? latestOrderStatusChanged : null;
  const payment = latestOrderPaymentChanged?.orderId === order.id ? latestOrderPaymentChanged : null;
  const fulfillment = latestOrderFulfillmentChange?.orderIds.includes(order.id) ? latestOrderFulfillmentChange : null;
  const returned = latestReturnChange?.orderId === order.id ? latestReturnChange : null;
  const observed = useRef<unknown[]>([status, payment, fulfillment, returned, documentReconnectRevision]);
  const collectible = canCollectSavedOrder(user?.role, current);
  const deposit = useStaffDepositQuote(token, current, collectible);
  const invalidateDeposit = deposit.invalidate;
  const depositOnly = deposit.quote?.amountDue === 0;
  useEffect(() => {
    const events = [status, payment, fulfillment, returned, documentReconnectRevision];
    if (events.some((value, index) => value !== observed.current[index])) {
      observed.current = events; requestVersion.current++; setRefreshing(false); setStale(true); invalidateDeposit();
    }
  }, [status, payment, fulfillment, returned, documentReconnectRevision, invalidateDeposit]);
  useEffect(() => () => { requestVersion.current++; }, []);

  async function reload() {
    if (inFlight.current) return;
    const version = ++requestVersion.current;
    setRefreshing(true); setError('');
    try {
      const next = await fetchOrderInvoiceDetailApi(token, order.id);
      if (version === requestVersion.current) {
        setCurrent(next); setStale(false); deposit.invalidate();
        if (next.reservationId && canCollectSavedOrder(user?.role, next)) await deposit.refresh();
      }
    } catch (cause) {
      if (version === requestVersion.current) { setStale(true); setError(cause instanceof Error ? cause.message : 'Không tải được số tiền cần thu.'); }
    } finally { if (version === requestVersion.current) setRefreshing(false); }
  }

  async function collect() {
    if (inFlight.current || busy || refreshing || stale || !collectible || (deposit.required && !deposit.quote)) return;
    inFlight.current = true; setBusy(true); onBusyChange(true); setError('');
    let paid: OrderDto | undefined;
    try {
      const result = await payOrder(current.id, depositOnly ? undefined : method, depositOnly ? undefined : accountId, deposit.quote ?? undefined, current.finalAmount);
      if (result.success && result.order) paid = result.order;
      else { setError(result.error || 'Không thể ghi nhận thanh toán.'); setStale(true); deposit.invalidate(); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể ghi nhận thanh toán.'); setStale(true); deposit.invalidate();
    } finally { inFlight.current = false; setBusy(false); onBusyChange(false); }
    if (paid) onPaid(paid);
  }

  return <View testID="pos-order-payment-form" style={{ gap: 12 }}>
    <Text accessibilityRole="header" style={{ color: theme.textPrimary, fontSize: 20, fontWeight: '700' }}>Xác nhận thanh toán tại bàn</Text>
    <Text style={{ color: theme.textPrimary }}>{current.code} · {formatInvoiceMoney(current.finalAmount)}</Text>
    {error && <InlineAlert message={error} />}
    {stale && <InlineAlert tone="warning" message="Thông tin đơn hoặc giao dịch đã thay đổi. Tải lại trước khi xác nhận thanh toán." />}
    {!collectible && <InlineAlert tone="info" message="Đơn không còn thuộc luồng thu tiền này. Kiểm tra trạng thái thanh toán mới nhất." />}
    <StaffDepositQuote state={deposit} busy={busy} />
    {collectible && (!deposit.required || (deposit.quote && !depositOnly)) && <>
      <Text style={{ color: theme.textPrimary }}>Chỉ xác nhận khi đã nhận đủ số tiền cần thu.</Text>
      <Text style={{ color: theme.textSecondary }}>Thu tiền mặt cần ca thu ngân đang mở. Chọn đúng quỹ hoặc ngân hàng đã nhận tiền.</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {(['CASH', 'BANK_TRANSFER', 'E_WALLET'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: method === value, disabled: busy }} disabled={busy}
          onPress={() => { setMethod(value); setAccountId(null); }} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: method === value ? theme.primary : theme.textSecondary }}>{value === 'CASH' ? 'Tiền mặt' : value === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Ví điện tử'}</Text>
        </Pressable>)}
      </View>
      <View pointerEvents={busy ? 'none' : 'auto'}><CashbookAccountChoice token={token} paymentMethod={method} value={accountId} onChange={setAccountId} /></View>
    </>}
    {collectible && <Button testID="pos-confirm-saved-payment"
      label={awaitsKitchenPayment(current) ? depositOnly ? 'Áp cọc và gửi bếp' : 'Xác nhận thu tiền và gửi bếp' : depositOnly ? 'Xác nhận áp cọc' : 'Xác nhận đã nhận tiền'}
      loading={busy} disabled={refreshing || stale || (deposit.required && !deposit.quote)} onPress={() => void collect()} />}
    {stale && <Button testID="pos-reload-saved-payment" variant="secondary" label="Tải lại thông tin thanh toán" loading={refreshing} disabled={busy} onPress={() => void reload()} />}
    <Button variant="quiet" label="Đóng thanh toán" disabled={busy} onPress={onCancel} />
  </View>;
}
