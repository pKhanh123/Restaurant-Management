import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { OrderDto } from '../../api/contracts';
import { fetchStaffPaymentQuoteApi, type StaffPaymentQuote } from '../../api/reservations';
import { useTheme } from '../../contexts/ThemeContext';
import { Button, InlineAlert } from '../../ui';

export function useStaffDepositQuote(token: string | null, order: Pick<OrderDto, 'id' | 'reservationId' | 'finalAmount'> | null | undefined, enabled: boolean) {
  const id = enabled && order?.reservationId ? order.id : null;
  const reservationId = order?.reservationId;
  const finalAmount = order?.finalAmount;
  const [quote, setQuote] = useState<StaffPaymentQuote | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const version = useRef(0);
  const invalidate = useCallback(() => {
    version.current++;
    setQuote(null);
    setLoading(false);
    setError('');
  }, []);
  const refresh = useCallback(async () => {
    const v = ++version.current;
    setQuote(null); setError(''); setLoading(false);
    if (!token || id === null) return;
    setLoading(true);
    try {
      const next = await fetchStaffPaymentQuoteApi(token, id);
      if (version.current === v && next.orderId === id && next.reservationId === reservationId) setQuote(next);
    } catch (cause) {
      if (version.current === v) setError(cause instanceof Error ? cause.message : 'Không tải được số tiền cần thu.');
    } finally { if (version.current === v) setLoading(false); }
  }, [token, id, reservationId, finalAmount]);
  useEffect(() => {
    void refresh();
    return () => { version.current++; };
  }, [refresh]);
  // Do not render a previous order's quote during transition.
  const current = quote && id === quote.orderId && reservationId === quote.reservationId && finalAmount === quote.totalAmount ? quote : null;
  return { required: id !== null, quote: current, loading, error, refresh, invalidate };
}

export function StaffDepositQuote({ state, busy }: { state: ReturnType<typeof useStaffDepositQuote>; busy?: boolean }) {
  const { theme } = useTheme();
  if (!state.required) return null;
  const { quote, loading, error } = state;
  const money = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + ' đ';
  return <View style={{ gap: 8 }}>
    {error ? <InlineAlert tone="warning" message={error} /> : null}
    {quote ? <>
      <Text style={{ color: theme.textSecondary }}>Tổng hóa đơn: {money(quote.totalAmount)}</Text>
      <Text style={{ color: theme.textSecondary }}>Cọc áp vào hóa đơn: {money(quote.appliedDeposit)}</Text>
      <Text testID="staff-deposit-amount-due" style={{ color: theme.textPrimary }}>{quote.amountDue ? 'Cần nhận thêm: ' + money(quote.amountDue) : 'Cọc đủ, không thu thêm.'}</Text>
    </> : <Text style={{ color: theme.textSecondary }}>{loading ? 'Đang đối chiếu cọc…' : 'Tải lại số cần thu trước khi xác nhận.'}</Text>}
    <Button variant="quiet" label="Tải số cần thu" onPress={() => void state.refresh()} loading={loading} disabled={busy} />
  </View>;
}
