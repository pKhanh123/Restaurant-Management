import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check } from 'lucide-react-native';
import type { OrderInvoiceDetailDto, OrderType, UpdateOrderFulfillmentDto } from '../../api/contracts';
import { fetchSelectableDeliveryPartnersApi, type DeliveryPartnerDto } from '../../api/deliveryPartners';
import { updateOrderFulfillmentApi } from '../../api/orderInvoices';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { AppIcon, Button, InlineAlert } from '../../ui';
import { validateDeliveryDraft } from './deliveryPartnerViewModel';
import { formatInvoiceMoney } from './invoiceViewModel';

const orderTypes = [
  { value: 'DINE_IN', label: 'Tại bàn' },
  { value: 'DELIVERY', label: 'Giao hàng' },
  { value: 'TAKE_AWAY', label: 'Mang đi' }
] as const;

function Choice({ testID, label, selected, disabled, onPress }: { testID?: string; label: string; selected: boolean; disabled: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return <Pressable testID={testID} accessibilityRole="radio" aria-checked={selected} accessibilityState={{ checked: selected, disabled }}
    disabled={disabled} onPress={onPress} style={[styles.choice, {
      borderColor: selected ? theme.primary : theme.borderSubtle,
      backgroundColor: selected ? theme.interactiveSecondary : theme.surfaceBase
    }]}>
    {selected && <AppIcon icon={Check} color={theme.primary} size={16} />}
    <Text style={[styles.label, { color: disabled && !selected ? theme.textSecondary : theme.textPrimary }]}>{label}</Text>
  </Pressable>;
}

export function OrderFulfillmentEditor({ order, onCancel, onUpdated, onReload }: {
  order: OrderInvoiceDetailDto;
  onCancel: () => void;
  onUpdated: (type: OrderType) => void;
  onReload: () => void;
}) {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { tables, fetchTables } = useRestaurant();
  const revision = order.fulfillmentEdit;
  const [type, setType] = useState<OrderType>(order.orderType);
  const [tableId, setTableId] = useState(revision?.tableId ?? null);
  const [partnerId, setPartnerId] = useState(revision?.deliveryPartnerId ?? null);
  const [address, setAddress] = useState(order.deliveryAddress ?? '');
  const [feeText, setFeeText] = useState(String(order.deliveryFee || 0));
  const [partners, setPartners] = useState<DeliveryPartnerDto[]>([]);
  const [partnerQuery, setPartnerQuery] = useState('');
  const [partnerError, setPartnerError] = useState('');
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  useEffect(() => { void fetchTables(true); }, [fetchTables]);
  useEffect(() => {
    if (type !== 'DELIVERY') return;
    let active = true;
    setPartnerError('');
    void fetchSelectableDeliveryPartnersApi(token).then(result => {
      if (active) setPartners(result);
    }).catch(cause => { if (active) setPartnerError(cause.message || 'Không thể tải đối tác giao hàng.'); });
    return () => { active = false; };
  }, [retry, token, type]);

  const eligibleTables = tables.filter(table => table.id === revision?.tableId || (table.isActive !== false && table.status === 'AVAILABLE'));
  const shownPartners = partners.filter(partner => `${partner.name} ${partner.code}`.toLocaleLowerCase('vi-VN').includes(partnerQuery.trim().toLocaleLowerCase('vi-VN')));
  const fee = /^\d{0,10}$/.test(feeText.trim()) ? Number(feeText) : NaN;
  const projectedTotal = order.finalAmount - order.deliveryFee + (type === 'DELIVERY' ? fee : 0);
  const validTotal = Number.isSafeInteger(projectedTotal) && projectedTotal >= 0 && projectedTotal <= 2_147_483_647;
  const changed = type !== order.orderType || (type === 'DINE_IN' && tableId !== revision?.tableId) ||
    (type === 'DELIVERY' && (partnerId !== revision?.deliveryPartnerId || address.trim() !== order.deliveryAddress || fee !== order.deliveryFee));

  const submit = async () => {
    if (!revision || !changed || saving.current) return;
    let input: UpdateOrderFulfillmentDto;
    const expectedUpdatedAt = revision.updatedAt;
    if (type === 'DINE_IN') {
      if (tableId === null || !eligibleTables.some(table => table.id === tableId)) {
        setError('Chọn bàn còn trống để tiếp tục.');
        return;
      }
      input = { expectedUpdatedAt, orderType: type, tableId };
    } else if (type === 'DELIVERY') {
      const issue = validateDeliveryDraft({ partnerId, address, fee });
      if (issue || !partners.some(partner => partner.id === partnerId) || partnerId === null) {
        setError(issue ?? 'Chọn đối tác giao hàng đang hoạt động.');
        return;
      }
      if (!validTotal) {
        setError('Tổng tiền sau khi cộng phí giao hàng vượt giới hạn.');
        return;
      }
      input = { expectedUpdatedAt, orderType: type, deliveryPartnerId: partnerId, deliveryAddress: address.trim(), deliveryFee: fee };
    } else {
      input = { expectedUpdatedAt, orderType: type };
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await updateOrderFulfillmentApi(token, order.id, input);
      void fetchTables(true);
      onUpdated(type);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật đơn.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCanvas }];
  return <View testID="order-fulfillment-editor" style={styles.form}>
    <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>Đổi hình thức phục vụ</Text>
    <Text style={{ color: theme.textSecondary }}>{order.code}{order.customerName ? ` · ${order.customerName}` : ''}</Text>
    {revision && !revision.canChangeType && <InlineAlert tone="info" message="Đơn này vẫn có thể chuyển bàn. Đổi loại phục vụ áp dụng cho đơn chưa thu tiền và chưa bắt đầu chuẩn bị." />}
    <View accessibilityRole="radiogroup" accessibilityLabel="Hình thức phục vụ" style={styles.choices}>
      {orderTypes.map(option => <Choice key={option.value} label={option.label} selected={type === option.value}
        disabled={busy || !revision?.canChangeType} onPress={() => { setType(option.value); setError(''); }} />)}
    </View>
    {type === 'DINE_IN' && <>
      <Text style={[styles.label, { color: theme.textPrimary }]}>Phòng / bàn</Text>
      <ScrollView accessibilityRole="radiogroup" accessibilityLabel="Chọn bàn đích" nestedScrollEnabled keyboardShouldPersistTaps="handled"
        style={styles.optionsScroll} contentContainerStyle={styles.choices}>
        {eligibleTables.map(table => <Choice key={table.id} testID={`order-fulfillment-table-${table.id}`}
          label={`${table.displayName || `Bàn ${table.tableNumber}`}${table.area?.name ? ` · ${table.area.name}` : ''}${table.id === revision?.tableId ? ' (hiện tại)' : ''}`}
          selected={table.id === tableId} disabled={busy} onPress={() => { setTableId(table.id); setError(''); }} />)}
      </ScrollView>
      {!eligibleTables.length && <InlineAlert tone="info" message="Hiện chưa có bàn trống." />}
    </>}
    {type === 'DELIVERY' && <>
      <Text style={[styles.label, { color: theme.textPrimary }]}>Địa chỉ giao hàng</Text>
      <TextInput accessibilityLabel="Địa chỉ giao hàng" value={address} onChangeText={setAddress} maxLength={255} editable={!busy} style={inputStyle} />
      <Text style={[styles.label, { color: theme.textPrimary }]}>Đối tác giao hàng</Text>
      <TextInput accessibilityLabel="Tìm đối tác giao hàng" placeholder="Theo tên hoặc mã đối tác" placeholderTextColor={theme.textSecondary}
        value={partnerQuery} onChangeText={setPartnerQuery} editable={!busy} style={inputStyle} />
      {partnerError ? <>
        <InlineAlert message={partnerError} />
        <Button variant="quiet" label="Tải lại đối tác" disabled={busy} onPress={() => setRetry(value => value + 1)} />
      </> : <ScrollView accessibilityRole="radiogroup" accessibilityLabel="Chọn đối tác giao hàng" nestedScrollEnabled keyboardShouldPersistTaps="handled"
        style={styles.optionsScroll} contentContainerStyle={styles.choices}>
        {shownPartners.map(partner => <Choice key={partner.id} label={partner.name} selected={partner.id === partnerId}
          disabled={busy} onPress={() => setPartnerId(partner.id)} />)}
      </ScrollView>}
      <Text style={[styles.label, { color: theme.textPrimary }]}>Phí giao hàng</Text>
      <TextInput accessibilityLabel="Phí giao hàng" value={feeText} onChangeText={setFeeText} keyboardType="number-pad" editable={!busy} maxLength={10} style={inputStyle} />
    </>}
    <View style={styles.total}>
      <Text style={{ color: theme.textSecondary }}>Tổng sau cập nhật</Text>
      <Text style={[styles.label, { color: theme.primary }]}>{validTotal ? formatInvoiceMoney(projectedTotal) : '—'}</Text>
    </View>
    {error ? <InlineAlert message={error} actionLabel="Tải lại đơn" onAction={onReload} /> : null}
    <View style={styles.actions}>
      <Button label="Bỏ qua" variant="secondary" disabled={busy} onPress={onCancel} />
      <Button testID="save-order-fulfillment" label="Cập nhật" loading={busy} disabled={!changed || !revision} onPress={() => void submit()} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  title: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl },
  label: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.sm },
  optionsScroll: { maxHeight: 148 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md },
  total: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: spacing.sm }
});
