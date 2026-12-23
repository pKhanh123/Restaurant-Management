import React, { useState } from 'react';
import { View } from 'react-native';
import { authorizeReservationOrderPayLaterApi } from '../../api/reservations';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Field, InlineAlert } from '../../ui';
import type { OrderDto } from '../../api/contracts';
import { canApprovePayLater } from '../../lib/orderWorkflow';

export function PayLaterApproval({ order, onApproved, disabled }: {
  order: Pick<OrderDto, 'id' | 'orderType' | 'status' | 'paymentStatus' | 'payLaterAuthorized'>;
  onApproved: () => void;
  disabled?: boolean;
}) {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  if (!token || !canApprovePayLater(user?.role, order)) return null;
  async function submit() {
    if (reason.trim().length < 3 || busy || disabled) return;
    setBusy(true); setError('');
    try {
      await authorizeReservationOrderPayLaterApi(token, order.id, reason.trim());
      onApproved();
      setOpen(false); setReason('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể duyệt trả sau.'); }
    finally { setBusy(false); }
  }
  return open ? <View style={{ gap: 8 }}>
    <Field testID="pay-later-reason" label="Lý do duyệt trả sau" value={reason} onChangeText={setReason} maxLength={500} editable={!busy && !disabled} />
    {error ? <InlineAlert message={error} /> : null}
    <Button testID="confirm-pay-later" label="Xác nhận duyệt trả sau" loading={busy} disabled={Boolean(disabled) || reason.trim().length < 3} onPress={() => void submit()} />
    <Button label="Quay lại" variant="quiet" disabled={busy} onPress={() => { setOpen(false); setReason(''); setError(''); }} />
  </View> : <Button testID="open-pay-later" label="Duyệt trả sau" variant="secondary" disabled={disabled} onPress={() => setOpen(true)} />;
}
