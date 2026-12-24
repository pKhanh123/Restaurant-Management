import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchOrderKitchenStockTrace, type OrderKitchenStockTraceDto } from '../../api/orderKitchenStockTrace';
import { useTheme } from '../../contexts/ThemeContext';

type LinkProps = { orderId: number; token: string | null; revision?: string };
const movementLabel: Record<string, string> = {
  AUTO_DEDUCT: 'Xuất nguyên liệu cho đơn', VOID_RESTORE: 'Hoàn kho do hủy', SALES_RETURN: 'Nhập lại do trả hàng',
  KITCHEN_WASTE: 'Hao hụt đã ghi sổ', MANUAL_ADJUST: 'Điều chỉnh kho', STOCK_IN: 'Nhập kho', PURCHASE_RETURN: 'Trả nhà cung cấp',
};
const stageLabel: Record<string, string> = { NOT_STARTED: 'chưa chế biến', PREPARING: 'đang chế biến', READY: 'đã sẵn sàng', UNKNOWN: 'chưa xác định' };
const wasteLabel: Record<string, string> = { DRAFT: 'Nháp', COMPLETED: 'Hoàn tất', CANCELLED: 'Đã hủy' };
const date = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

function Details({ orderId, token, revision }: LinkProps) {
  const { theme } = useTheme();
  const [data, setData] = useState<OrderKitchenStockTraceDto | null>(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    if (!token) return;
    fetchOrderKitchenStockTrace(token, orderId).then(next => {
      if (active && next.id === orderId) setData(next);
      else if (active) setError('Dữ liệu trả về không khớp với đơn.');
    }).catch(() => { if (active) setError('Chưa tải được dữ liệu. Kiểm tra kết nối hoặc quyền xem đơn.'); });
    return () => { active = false; };
  }, [orderId, token, revision, attempt]);
  const line = (key: string, label: string) => <Text key={key} style={{ color: theme.textPrimary }}>{label}</Text>;
  if (error) return <View>{line('error', error)}<Pressable accessibilityRole="button" onPress={() => retry(n => n + 1)} style={s.trigger}>{line('retry', 'Thử lại')}</Pressable></View>;
  if (!data) return line('loading', 'Đang tải truy vết…');
  const steps = [['Tạo đơn', data.createdAt], ['Bắt đầu chế biến', data.preparingAt], ['Sẵn sàng', data.readyAt],
    ['Đã phục vụ', data.completedAt], ['Đã hủy đơn', data.cancelledAt], ['Vô hiệu hóa', data.voidedAt]] as const;
  return <View style={s.body} testID={`kitchen-stock-result-${orderId}`}>
    {line('order', 'Đơn ' + data.code)}
    {steps.map(([label, at]) => at ? line(label, label + ': ' + date(at)) : null)}
    {data.voidReason ? line('void', 'Lý do vô hiệu hóa: ' + data.voidReason) : null}
    {data.paidAt ? line('paid', 'Thời điểm ghi nhận thanh toán: ' + date(data.paidAt)) : null}
    {data.itemCancellations.map(c => <View key={c.id} style={s.body}>
      {line('cancel', `Hủy ${c.quantity} phần ${c.menuItemName} (${stageLabel[c.preparationStateSnapshot] ?? 'chưa xác định'}) · ${date(c.cancelledAt)}`)}
      {line('reason', 'Lý do: ' + c.reason)}
      {c.inventoryEffect === 'NONE' ? line('effect', 'Lần hủy này không ghi thay đổi kho.') : c.inventoryEffect === 'RESTORED' ? line('effect', 'Nhật ký hủy ghi nhận đã hoàn tồn.') : null}
      {c.inventoryWaste ? line('waste', `Phiếu xuất hủy ${c.inventoryWaste.wasteCode} · ${wasteLabel[c.inventoryWaste.status] ?? c.inventoryWaste.status} · ${c.inventoryWaste._count.inventoryTransactions} dòng kho của toàn phiếu.`) : null}
    </View>)}
    {data.finishedStock ? <View style={s.body} testID="finished-stock-evidence">
      {line('finished-heading', 'Tồn thành phẩm · tách với sổ nguyên liệu')}
      {data.finishedStock.items?.map(item => line('held-' + item.id, item.menuItem.name + ': ' +
        (item.finishedStockHeldQuantity === null ? 'chưa có dấu vết xuất thành phẩm'
          : item.finishedStockHeldQuantity === 0 ? 'không giữ thành phẩm'
            : `đã giữ ${item.finishedStockHeldQuantity} phần${item.finishedStockHeldAt ? ' · ' + date(item.finishedStockHeldAt) : ''}`)))}
      {data.itemCancellations.filter(c => c.finishedStockRestoredQuantity !== undefined).map(c => line('void-finished-' + c.id,
        `Lần hủy ${c.menuItemName}: ${c.finishedStockRestoredQuantity === null ? 'chưa xác minh tồn thành phẩm, cần đối soát' : 'đã hoàn ' + c.finishedStockRestoredQuantity + ' phần thành phẩm'}`))}
      {data.finishedStock.returns?.flatMap(r => r.lines.map(l => line('return-finished-' + l.id,
        `Phiếu ${r.returnCode} · ${l.menuItemName}: ${l.finishedStockRestoredQuantity === null ? 'chưa xác minh tồn thành phẩm, cần đối soát' : 'đã nhập lại ' + l.finishedStockRestoredQuantity + ' phần thành phẩm'}`)))}
    </View> : null}
    {line('ledger', data.movementCount ? `Sổ kho: ${data.movementCount} dòng giao dịch liên kết với đơn.` : 'Chưa có giao dịch nguyên liệu liên kết với đơn.')}
    {data.movements?.map(m => line('movement-' + m.id, `${movementLabel[m.type] ?? 'Giao dịch kho'}: ${m.ingredient.name} · ${m.quantity > 0 ? '+' : ''}${m.quantity.toLocaleString('vi-VN', { maximumFractionDigits: 8 })} ${m.ingredient.unit} · ${date(m.createdAt)}`))}
    {line('scope', 'Hao hụt bếp ghi riêng, không có liên kết với đơn, không được cộng vào đây.')}
  </View>;
}

/** Explicit open only: rendering the ticket board must not fetch once per ticket or every timer tick. */
export function OrderKitchenStockTrace(props: LinkProps) {
  const { theme } = useTheme();
  const [expanded, setExpanded] = useState(false);
  if (!props.token) return null;
  return <View>
    <Pressable testID={`kitchen-stock-toggle-${props.orderId}`} accessibilityRole="button" accessibilityState={{ expanded }}
      onPress={() => setExpanded(v => !v)} style={s.trigger}>
      <Text style={{ color: theme.primary, fontWeight: '600' }}>{expanded ? 'Thu gọn truy vết bếp và kho' : 'Xem truy vết bếp và kho'}</Text>
    </Pressable>
    {expanded && <Details key={props.orderId + ':' + props.token} {...props} />}
  </View>;
}

const s = StyleSheet.create({ trigger: { paddingVertical: 10, minHeight: 44, justifyContent: 'center' }, body: { gap: 4, paddingVertical: 4 } });
