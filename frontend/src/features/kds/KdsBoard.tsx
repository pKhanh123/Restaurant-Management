import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChefHat, Clock3, Utensils } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { OrderDto } from '../../api/contracts';
import { useTheme } from '../../contexts/ThemeContext';
import { orderPaymentLabel } from '../../lib/orderWorkflow';
import { radii, spacing, typography } from '../../theme';
import { Button, Surface, type StatusTone } from '../../ui';

import { OrderKitchenStockTrace } from './OrderKitchenStockTrace';

export const kdsStatuses = ['PENDING', 'PREPARING', 'READY'] as const;
export type KdsStatus = typeof kdsStatuses[number];
const statusConfig: Record<KdsStatus, { title: string; emptyDescription: string; actionLabel: string; icon: LucideIcon }> = {
  PENDING: { title: 'Chờ chế biến', emptyDescription: 'Chưa có vé chờ chế biến.', actionLabel: 'Bắt đầu chế biến', icon: Clock3 },
  PREPARING: { title: 'Đang chế biến', emptyDescription: 'Chưa có vé đang chế biến.', actionLabel: 'Chuyển sang sẵn sàng', icon: ChefHat },
  READY: { title: 'Sẵn sàng phục vụ', emptyDescription: 'Chưa có vé chờ giao.', actionLabel: 'Đã giao khách', icon: Utensils }
};

function getElapsedInfo(createdAt: string, now: number): { text: string; label: string; tone: StatusTone } {
  const elapsedSeconds = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 1000));
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;
  const text = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  if (minutes < 3) return { text, label: 'Đúng tiến độ', tone: 'success' };
  if (minutes < 5) return { text, label: 'Cần chú ý', tone: 'warning' };
  return { text, label: 'Trễ đơn', tone: 'danger' };
}

interface TicketProps {
  token?: string | null;
  order: OrderDto;
  status: KdsStatus;
  now: number;
  updating: boolean;
  onTransition: (order: OrderDto) => void;
}

function OrderTicket({ order, status, now, updating, onTransition, token }: TicketProps) {
  const { theme } = useTheme();
  const config = statusConfig[status];
  const elapsed = getElapsedInfo(order.createdAt, now);
  const edgeColor = status === 'PENDING' ? theme.warning : status === 'READY' ? theme.success : theme.borderStrong;
  const elapsedColor = elapsed.tone === 'danger' ? theme.danger : elapsed.tone === 'warning' ? theme.warning : theme.textPrimary;
  const serviceLabel = order.orderType === 'DINE_IN'
    ? `Bàn ${order.tableNumber ?? order.tableId ?? 'chưa gán'}`
    : order.orderType === 'DELIVERY' ? 'Giao hàng' : 'Mang đi';
  const parts = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <View testID={`kds-card-${order.code}`}>
      <Surface level="raised" style={[styles.ticket, { borderTopColor: edgeColor }]}>
        <View style={styles.ticketHeader}>
          <View style={styles.ticketIdentity}>
            <Text accessibilityRole="header" style={[styles.serviceName, { color: theme.textPrimary }]}>{serviceLabel}</Text>
            {order.orderType === 'TAKE_AWAY' && (
              <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>Số nhận món {order.buzzerNumber ?? 'chưa gán'}</Text>
            )}
            <Text style={[styles.orderCode, { color: theme.textSecondary }]}>{order.code}</Text>
            <Text testID="kds-order-payment-status" style={[styles.paymentStatus, { color: theme.textSecondary }]}>
              {orderPaymentLabel(order.paymentStatus)}
            </Text>
          </View>
          <View style={styles.timerGroup}>
            <Text accessibilityLabel={`Thời gian chờ ${elapsed.text}`} style={[styles.timer, { color: elapsedColor }]}>{elapsed.text}</Text>
            <Text style={[styles.timerLabel, { color: theme.textSecondary }]}>{elapsed.label}</Text>
          </View>
        </View>
        <Text style={[styles.parts, { color: theme.textSecondary }]}>{parts} phần</Text>
        <View style={styles.itemList}>
          {order.items.map((item, index) => (
            <View key={item.id || index} style={[styles.itemRow, { borderTopColor: theme.borderSubtle }]}>
              <Text style={[styles.quantity, { color: theme.textPrimary }]}>{item.quantity}×</Text>
              <View style={styles.itemDetails}>
                <Text style={[styles.itemName, { color: theme.textPrimary }]}>{item.menuItemName || `Món #${item.menuItemId}`}</Text>
                {(item.selectedModifiersJson || []).map((modifier, modifierIndex) => (
                  <Text key={`${modifier.optionId}-${modifierIndex}`} style={[styles.itemMeta, { color: theme.textSecondary }]}>
                    {modifier.groupName}: {modifier.optionName}
                  </Text>
                ))}
                {!!item.notes && <Text style={[styles.itemNote, { color: theme.textPrimary, backgroundColor: theme.surfaceSunken }]}>Ghi chú món: {item.notes}</Text>}
              </View>
            </View>
          ))}
        </View>
        {!!order.notes && (
          <View style={[styles.orderNote, { backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.noteLabel, { color: theme.textPrimary }]}>Lời dặn đơn</Text>
            <Text style={[styles.itemMeta, { color: theme.textPrimary }]}>{order.notes}</Text>
          </View>
        )}
        <OrderKitchenStockTrace orderId={order.id} token={token ?? null} revision={order.updatedAt + ':' + order.status + ':' + order.paymentStatus + ':' + parts} />
        <Button testID={`kds-action-btn-${order.code}`} variant="primary" label={config.actionLabel}
          icon={config.icon} loading={updating} onPress={() => onTransition(order)} />
      </Surface>
    </View>
  );
}

interface BoardProps {
  token?: string | null;
  ordersByStatus: Record<KdsStatus, OrderDto[]>;
  now: number;
  updatingOrderId: number | null;
  wide: boolean;
  onTransition: (order: OrderDto) => void;
}

function StatusSegment({ status, count, selected, onPress }: { status: KdsStatus; count: number; selected: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const label = statusConfig[status].title;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${count} vé`}
      accessibilityState={{ selected }} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      testID={`kds-filter-${status.toLowerCase()}`}
      style={({ pressed }) => [
        styles.segment,
        { backgroundColor: selected || pressed ? theme.interactiveSecondary : theme.surfaceBase,
          borderColor: focused ? theme.focusRing : selected ? theme.primary : theme.borderSubtle }
      ]}>
      <Text style={[styles.segmentLabel, { color: theme.textPrimary }]}>{label}</Text>
      <Text style={[styles.countText, { color: theme.textSecondary }]}>{count}</Text>
    </Pressable>
  );
}

export function KdsBoard({ ordersByStatus, now, updatingOrderId, wide, onTransition, token }: BoardProps) {
  const { theme } = useTheme();
  const [activeStatus, setActiveStatus] = useState<KdsStatus>('PENDING');
  const renderTickets = (status: KdsStatus) => {
    const orders = ordersByStatus[status];
    return orders.length === 0 ? (
      <Text style={[styles.emptyLane, { color: theme.textSecondary, borderColor: theme.borderSubtle }]}>{statusConfig[status].emptyDescription}</Text>
    ) : orders.map(order => (
      <OrderTicket key={order.id} token={token} order={order} status={status} now={now} updating={updatingOrderId === order.id} onTransition={onTransition} />
    ));
  };

  return wide ? (
    <View testID="kds-board-wide" style={styles.wideBoard}>
      {kdsStatuses.map(status => (
        <View key={status} testID={`kds-lane-${status.toLowerCase()}`} style={[styles.lane, { backgroundColor: theme.surfaceSunken }]}>
          <View style={[styles.laneHeader, { borderBottomColor: theme.borderSubtle }]}>
            <Text accessibilityRole="header" style={[styles.laneTitle, { color: theme.textPrimary }]}>{statusConfig[status].title}</Text>
            <Text accessibilityLabel={`${ordersByStatus[status].length} vé`} style={[styles.countText, { color: theme.textPrimary }]}>
              {ordersByStatus[status].length}
            </Text>
          </View>
          <ScrollView style={styles.ticketScroll} contentContainerStyle={styles.tickets}>
            {renderTickets(status)}
          </ScrollView>
        </View>
      ))}
    </View>
  ) : (
    <View testID="kds-board-compact" style={styles.compactBoard}>
      <View accessibilityRole="toolbar" accessibilityLabel="Lọc trạng thái bếp" style={styles.segments}>
        {kdsStatuses.map(status => (
          <StatusSegment key={status} status={status} count={ordersByStatus[status].length}
            selected={status === activeStatus} onPress={() => setActiveStatus(status)} />
        ))}
      </View>
      <ScrollView style={styles.ticketScroll} contentContainerStyle={styles.tickets}>
        {renderTickets(activeStatus)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wideBoard: { flex: 1, minHeight: 0, flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  lane: { flex: 1, minWidth: 0, minHeight: 0, borderRadius: radii.sm },
  laneHeader: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1 },
  laneTitle: { flex: 1, minWidth: 0, fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md, lineHeight: typography.lineHeights.md },
  countText: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.md, fontVariant: [...typography.numeric.fontVariant] },
  ticketScroll: { flex: 1 },
  tickets: { padding: spacing.sm, gap: spacing.sm },
  emptyLane: { padding: spacing.sm, borderWidth: 1, borderRadius: radii.sm, fontFamily: typography.families.body, fontSize: typography.sizes.sm },
  ticket: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, borderTopWidth: 3 },
  ticketHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  ticketIdentity: { flex: 1, minWidth: 0, gap: 2 },
  serviceName: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl, lineHeight: typography.lineHeights.xl },
  orderCode: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.xs, fontVariant: [...typography.numeric.fontVariant] },
  paymentStatus: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.xs },
  timerGroup: { alignItems: 'flex-end' },
  timer: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl, lineHeight: typography.lineHeights.xl, fontVariant: [...typography.numeric.fontVariant] },
  timerLabel: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.xs },
  parts: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm, lineHeight: typography.lineHeights.sm, fontVariant: [...typography.numeric.fontVariant] },
  itemList: { minWidth: 0 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, paddingVertical: spacing.xs, borderTopWidth: 1 },
  quantity: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.md, minWidth: 28, fontVariant: [...typography.numeric.fontVariant] },
  itemDetails: { flex: 1, minWidth: 0, gap: 2 },
  itemName: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm, lineHeight: typography.lineHeights.sm },
  itemMeta: { fontFamily: typography.families.body, fontSize: typography.sizes.xs, lineHeight: typography.lineHeights.xs },
  itemNote: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm, lineHeight: typography.lineHeights.sm, padding: spacing.xs, borderRadius: radii.xs },
  orderNote: { gap: 2, padding: spacing.xs, borderWidth: 1, borderRadius: radii.xs },
  noteLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.xs },
  compactBoard: { flex: 1, minHeight: 0 },
  segments: { flexDirection: 'row', gap: spacing.xs, padding: spacing.sm },
  segment: { flex: 1, minWidth: 0, minHeight: 52, padding: spacing.xs, justifyContent: 'center', alignItems: 'center', borderRadius: radii.sm, borderWidth: 2 },
  segmentLabel: { textAlign: 'center', fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.xs },
});
