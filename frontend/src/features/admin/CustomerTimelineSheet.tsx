import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchCustomerTimeline, type CustomerTimelineEvent } from '../../api/customerTimeline';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useCashDocumentLinks } from '../../navigation/CashDocumentLinks';
import { radii, spacing, typography } from '../../theme';
import { Button, InlineAlert } from '../../ui';

const labels: Record<CustomerTimelineEvent['kind'], string> = {
  RESERVATION: 'Đặt bàn', RESERVATION_DEPOSIT: 'Giao dịch cọc', ORDER: 'Đơn hàng',
  ORDER_PAYMENT: 'Giao dịch thanh toán', SALE_RETURN: 'Trả hàng'
};
const depositLabels: Record<string, string> = {
  DEPOSIT: 'Tiền cọc đặt bàn', REFUND: 'Hoàn cọc', PARTIAL_REFUND: 'Hoàn một phần cọc',
  FORFEIT: 'Giữ lại cọc theo chính sách', APPLY_TO_BILL: 'Áp cọc vào hóa đơn, không thu thêm'
};
const statuses: Record<string, string> = {
  PENDING_DEPOSIT: 'Chờ cọc', CONFIRMED: 'Đã xác nhận', CHECKED_IN: 'Đã nhận bàn', NO_SHOW: 'Khách không đến',
  COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy', PENDING: 'Đang chờ', DRAFT: 'Bản nháp', PREPARING: 'Đang chế biến',
  READY: 'Sẵn sàng phục vụ', SUCCESS: 'Đã ghi nhận', REJECTED: 'Đã từ chối', PAID: 'Đã thanh toán',
  UNPAID: 'Chưa thanh toán', VOIDED: 'Đã vô hiệu', WAITING_CONFIRMATION: 'Chờ xác nhận'
};
const methods: Record<string, string> = { CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản', CREDIT_CARD: 'Thẻ', E_WALLET: 'Ví điện tử' };
const sourceLabel = { reservation: 'Xem đặt bàn', invoice: 'Xem hóa đơn', return: 'Xem phiếu trả hàng' };
const date = (time: string) => new Date(time).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const vnd = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + ' đ';

export function CustomerTimelineSheet({ customer, onClose }: {
  customer: { id: number; name: string; code: string }; onClose: () => void;
}) {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { open } = useCashDocumentLinks();
  const [events, setEvents] = useState<CustomerTimelineEvent[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestNumber = useRef(0);
  const load = useCallback(async (after?: string) => {
    const version = ++requestNumber.current;
    setLoading(true); setError('');
    if (!after) { setEvents([]); setCursor(null); }
    try {
      if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      const result = await fetchCustomerTimeline(token, customer.id, after);
      if (version !== requestNumber.current) return;
      setEvents(previous => {
        if (!after) return result.events;
        const keys = new Set(previous.map(e => e.kind + ':' + e.id));
        return [...previous, ...result.events.filter(e => !keys.has(e.kind + ':' + e.id))];
      });
      setCursor(result.nextCursor);
    } catch (cause) {
      if (version === requestNumber.current) setError(cause instanceof Error ? cause.message : 'Không thể tải lịch sử.');
    } finally { if (version === requestNumber.current) setLoading(false); }
  }, [customer.id, token]);
  useEffect(() => {
    void load();
    return () => { ++requestNumber.current; };
  }, [load]);

  return <Modal transparent visible animationType="fade" onRequestClose={onClose}>
    <View style={styles.overlay}>
      <View style={[styles.sheet, { backgroundColor: theme.surfaceRaised, borderColor: theme.borderSubtle }]} testID="customer-timeline">
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>Lịch sử khách hàng</Text>
            <Text style={{ color: theme.textSecondary }}>{customer.code} · {customer.name}</Text>
          </View>
          <Button variant="quiet" label="Đóng lịch sử" onPress={onClose} />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={{ color: theme.textSecondary }}>Chỉ hiển thị chứng từ đã gắn với hồ sơ này. Số tiền chờ, bị từ chối và cọc đã áp không phải khoản thu mới.</Text>
          {error ? <InlineAlert tone="warning" title="Không tải được lịch sử" message={error} /> : null}
          {!events.length && !loading && !error ? <Text style={{ color: theme.textSecondary }}>Chưa có chứng từ gắn với khách hàng này.</Text> : null}
          {events.map(event => {
            const type = event.kind === 'RESERVATION_DEPOSIT' ? depositLabels[event.subtype ?? ''] ?? labels[event.kind] : labels[event.kind];
            const status = statuses[event.status] ?? 'Chưa xác định';
            const paymentStatus = event.paymentStatus ? statuses[event.paymentStatus] : null;
            const moneyPrefix = event.cashDirection === 'IN' ? '+' : event.cashDirection === 'OUT' ? '−' : event.kind === 'RESERVATION' ? 'Cọc yêu cầu: ' : event.kind === 'ORDER' ? 'Tổng đơn: ' : '';
            return <View key={event.kind + ':' + event.id} style={[styles.event, { borderColor: theme.borderSubtle }]}
              testID={`customer-event-${event.kind}-${event.id}`}>
              <View style={styles.line}>
                <Text style={[styles.eventTitle, { color: theme.textPrimary }]}>{type} · {event.code}</Text>
                {event.amount !== null ? <Text style={[styles.amount, { color: theme.textPrimary }]}>{moneyPrefix}{vnd(event.amount)}</Text> : null}
              </View>
              <Text style={{ color: theme.textSecondary }}>{date(event.occurredAt)} · {status}{paymentStatus ? ' · ' + paymentStatus : ''}
                {event.method && methods[event.method] ? ' · ' + methods[event.method] : ''}</Text>
              {event.scheduledAt ? <Text style={{ color: theme.textSecondary }}>Giờ đặt: {date(event.scheduledAt)}</Text> : null}
              <View style={styles.links}>
                <Button variant="quiet" label={sourceLabel[event.target.kind]} onPress={() => {
                  onClose(); open(event.target.kind, event.target.id);
                }} />
              </View>
            </View>;
          })}
          {loading ? <ActivityIndicator accessibilityLabel="Đang tải lịch sử" color={theme.primary} /> : null}
          <View style={styles.links}>
            {cursor ? <Button variant="secondary" label="Xem thêm mốc cũ" disabled={loading} onPress={() => void load(cursor)} /> : null}
            <Button variant="quiet" label="Tải lại lịch sử" disabled={loading} onPress={() => void load()} />
          </View>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(20, 20, 20, .55)', alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  sheet: { width: '100%', maxWidth: 720, maxHeight: '92%', borderWidth: 1, borderRadius: radii.lg, overflow: 'hidden' },
  header: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'space-between', padding: spacing.md },
  headerCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
  title: { fontSize: typography.sizes.xl, fontFamily: typography.families.operationalBold },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.sm, padding: spacing.md },
  event: { borderRadius: radii.md, borderWidth: 1, gap: spacing.xs, padding: spacing.sm },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'baseline', justifyContent: 'space-between' },
  eventTitle: { fontFamily: typography.families.bodySemibold, flexShrink: 1 },
  amount: { fontFamily: typography.families.bodyBold },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }
});
