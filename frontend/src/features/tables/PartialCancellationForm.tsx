import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { cancellationRequestId, cancelOrderItemPartially, PartialCancellationError } from '../../api/partialOrderCancellation';
import type { OrderDto, OrderItemDto } from '../../api/contracts';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing } from '../../theme';
import { Button, Field, InlineAlert } from '../../ui';

type Props = {
  token: string; orderId: number; item: OrderItemDto;
  onCancelled: (order: OrderDto) => void;
  onConflict: () => void;
  onClose: () => void;
};

export function PartialCancellationForm({ token, orderId, item, onCancelled, onConflict, onClose }: Props) {
  const { theme } = useTheme();
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef<{ quantity: number; reason: string; requestId: string } | null>(null);
  const submitting = useRef(false);
  const count = /^\d+$/.test(quantity) ? Number(quantity) : NaN;
  const valid = Number.isSafeInteger(count) && count >= 1 && count < item.quantity && Boolean(reason.trim());

  const submit = async () => {
    if (submitting.current || (!valid && !attempt.current)) return;
    submitting.current = true;
    setBusy(true); setError('');
    const input = attempt.current ?? { quantity: count, reason: reason.trim(), requestId: cancellationRequestId() };
    attempt.current = input;
    try {
      const order = await cancelOrderItemPartially(token, orderId, item.id, input);
      onCancelled(order);
    } catch (failure) {
      if (failure instanceof PartialCancellationError && failure.status && failure.status < 500 && failure.status !== 408) {
        attempt.current = null;
        setUncertain(false);
        setError(failure.message);
        if (failure.status === 409 || failure.status === 422) onConflict();
      } else {
        setUncertain(true);
        setError('Chưa xác nhận được kết quả. Hãy gửi lại cùng yêu cầu để tránh hủy trùng.');
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return <View style={{ gap: spacing.sm, padding: spacing.sm }}>
    <Text style={{ color: theme.textPrimary }}>Hủy bớt {item.menuItemName || 'món đã chọn'}: tối đa {item.quantity - 1} phần.</Text>
    <Field label="Số phần hủy" testID="partial-cancel-quantity" keyboardType="number-pad"
      value={quantity} onChangeText={setQuantity} editable={!busy && !uncertain} />
    <Field label="Lý do hủy" testID="partial-cancel-reason" value={reason} onChangeText={setReason}
      maxLength={1000} editable={!busy && !uncertain} />
    {error && <View testID="partial-cancel-error"><InlineAlert message={error} /></View>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      <Button label="Đóng" variant="quiet" testID="partial-cancel-close" disabled={busy || uncertain} onPress={onClose} />
      <Button label={uncertain ? 'Gửi lại yêu cầu' : 'Xác nhận hủy bớt'} testID="partial-cancel-confirm"
        loading={busy} disabled={busy || (!valid && !uncertain)} onPress={() => void submit()} />
    </View>
  </View>;
}
