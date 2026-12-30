import React from 'react';
import { Text, View } from 'react-native';
import type { DiningTableDto, OrderDto } from '../../api/contracts';
import { useTheme } from '../../contexts/ThemeContext';
import { Button } from '../../ui';

export function canAddToVisit(table: DiningTableDto, order: OrderDto) {
  return table.status === 'OCCUPIED' && !!table.currentSessionId && order.tableSessionId === table.currentSessionId &&
    order.tableId === table.id && order.orderType === 'DINE_IN' && order.status !== 'CANCELLED' && ['UNPAID', 'PAID'].includes(order.paymentStatus) &&
    (order.paymentStatus === 'PAID' || order.payLaterAuthorized || order.status !== 'PENDING');
}

export function TableVisitSummary({ table, onAddon, onSelect }: {
  table: DiningTableDto; onAddon: (order: OrderDto) => void; onSelect?: (order: OrderDto) => void;
}) {
  const { theme } = useTheme();
  const summary = table.visitSummary;
  const orders = table.visitOrders ?? [];
  const parent = [...orders].reverse().find(order => canAddToVisit(table, order));
  const money = (amount: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
  if (!summary) return null;
  return <View testID="table-visit-summary" style={{ gap: 10, paddingVertical: 12 }}>
    <Text accessibilityRole="header" style={{ color: theme.textPrimary, fontWeight: '700' }}>Lượt dùng bàn hiện tại · {orders.length} đơn</Text>
    <Text style={{ color: theme.textPrimary }}>Đã thanh toán ròng (gồm cọc đã áp): {money(summary.settledAmount)}</Text>
    {summary.refundedAmount > 0 && <Text style={{ color: theme.textSecondary }}>Đã hoàn: {money(summary.refundedAmount)}</Text>}
    <Text testID="table-visit-outstanding" style={{ color: theme.primary, fontWeight: '700' }}>{summary.availableDepositCredit ? 'Còn phải thanh toán: ' : 'Còn phải thu: '}{money(summary.outstandingAmount)}</Text>
    {!!summary.availableDepositCredit && <>
      <Text style={{ color: theme.textSecondary }}>Cọc có thể áp (chưa ghi thanh toán): {money(summary.availableDepositCredit)}</Text>
      <Text style={{ color: theme.primary, fontWeight: '700' }}>Cần thu thêm dự kiến: {money(summary.collectionEstimate ?? summary.outstandingAmount)}</Text>
      <Text style={{ color: theme.textSecondary }}>Chọn từng đơn để đối chiếu cọc và xác nhận số cần thu.</Text>
    </>}
    {summary.pendingConfirmationAmount > 0 && <Text style={{ color: theme.textSecondary }}>Trong đó chờ đối soát: {money(summary.pendingConfirmationAmount)}</Text>}
    {!!summary.unverifiedPaidAmount && <Text style={{ color: theme.textSecondary }}>Đã ghi thanh toán, thiếu chứng từ đối soát: {money(summary.unverifiedPaidAmount)}</Text>}
    {onSelect && orders.map(order => <Button key={order.id} variant="quiet" label={`${order.parentOrderId ? 'Bổ sung · ' : ''}${order.code} · ${order.status === 'CANCELLED' ? 'Đã hủy · ' : ''}${order.paymentStatus === 'PAID' ? 'Đã thanh toán' : order.paymentStatus === 'WAITING_CONFIRMATION' ? 'Chờ đối soát' : 'Chưa thanh toán'}`}
      onPress={() => onSelect(order)} />)}
    {parent && <Button testID="table-add-more" label="Gọi thêm" onPress={() => onAddon(parent)} />}
  </View>;
}
