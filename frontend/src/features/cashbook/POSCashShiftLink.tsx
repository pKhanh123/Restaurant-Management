import React, { useEffect, useState } from 'react';
import { fetchCashbookSettingsApi, fetchCashShiftsApi } from '../../api/cashbook';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useCashDocumentLinks } from '../../navigation/CashDocumentLinks';
import { Button } from '../../ui';
import { defaultCashDrawerAccount } from './cashbookViewModel';

export function POSCashShiftLink() {
  const { token, user } = useAuth();
  const { cashbookRevision, latestDrawerChange, documentReconnectRevision } = useRestaurant();
  const { open, openDrawer } = useCashDocumentLinks();
  const [status, setStatus] = useState<{ label: string; shiftId?: number } | null>(null);
  const userId = user?.id;
  const isAdmin = user?.role === 'ADMIN';

  useEffect(() => {
    if (!token) return;
    let active = true;
    async function load() {
      const settings = await fetchCashbookSettingsApi(token);
      if (!active) return;
      if (!settings.activatedAt) {
        setStatus(null);
        return;
      }
      const account = defaultCashDrawerAccount(settings.accounts);
      if (!account) {
        const hasCashAccounts = settings.accounts.some(item => item.type === 'CASH' && item.isActive);
        setStatus(hasCashAccounts ? { label: 'Ca tiền mặt · Chọn quỹ' } : null);
        return;
      }
      const { items } = await fetchCashShiftsApi(token, account.id);
      if (!active) return;
      const shift = items.find(item => item.status === 'OPEN');
      if (!shift) {
        setStatus({ label: 'Chưa mở ca tiền mặt · Mở ca' });
        return;
      }
      const action = isAdmin || shift.openedBy.id === userId ? 'Chốt ca' : 'Xem ca';
      setStatus({ label: `Ca tiền mặt đang mở · ${action}`, shiftId: shift.id });
    }
    void load().catch(() => { if (active) setStatus({ label: 'Ca tiền mặt · Xem Sổ quỹ' }); });
    return () => { active = false; };
  }, [token, userId, isAdmin, cashbookRevision, latestDrawerChange, documentReconnectRevision]);

  if (!token || !status) return null;
  return <Button testID="pos-cash-shift" variant="quiet" label={status.label}
    onPress={() => status.shiftId === undefined ? openDrawer() : open('shift', status.shiftId)} />;
}
