import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ClipboardList, ShoppingCart } from 'lucide-react-native';
import { fetchCashbookSettingsApi, type CashbookSettingsDto } from '../../api/cashbook';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing } from '../../theme';
import { Button, InlineAlert, ScreenHeader } from '../../ui';
import { CashDrawerPanel } from './CashDrawerPanel';
import { DailyReconciliationPanel } from './CashTracePanels';
import { traceActions } from './CashTraceParts';

interface Props {
  onNavigate: (tab: 'pos' | 'reservations') => void;
}

export function CashierWorkspaceScreen({ onNavigate }: Props) {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const { cashbookRevision, latestDrawerChange, latestCashbookAccounts, documentReconnectRevision = 0 } = useRestaurant();
  const [section, setSection] = useState<'drawer' | 'reconciliation'>('drawer');
  const [settings, setSettings] = useState<CashbookSettingsDto | null>(null);
  const [settingsError, setSettingsError] = useState('');
  const [settingsRetry, setSettingsRetry] = useState(0);

  useEffect(() => {
    if (!token || section !== 'drawer') return;
    let active = true;
    setSettingsError('');
    fetchCashbookSettingsApi(token).then(value => {
      if (active) setSettings(value);
    }).catch(error => {
      if (active) setSettingsError(error instanceof Error ? error.message : 'Không tải được tài khoản tiền mặt.');
    });
    return () => { active = false; };
  }, [token, section, cashbookRevision, documentReconnectRevision, settingsRetry]);

  return <ScrollView style={{ backgroundColor: theme.surfaceCanvas }} contentContainerStyle={styles.content}>
    <ScreenHeader title="Ca thu ngân" description="Mở két khi nhận ca, kiểm đếm và chốt két khi bàn giao." actions={
      <>
        <Button variant="secondary" icon={ShoppingCart} label="Bán hàng" onPress={() => onNavigate('pos')} />
        <Button variant="secondary" icon={ClipboardList} label="Đặt bàn và tiền cọc" onPress={() => onNavigate('reservations')} />
      </>
    } />
    <View style={traceActions}>
      <Button label="Phiên két" variant={section === 'drawer' ? 'primary' : 'secondary'} onPress={() => setSection('drawer')} />
      <Button label="Đối soát theo ngày" variant={section === 'reconciliation' ? 'primary' : 'secondary'} onPress={() => setSection('reconciliation')} />
    </View>
    {section === 'reconciliation' ? <DailyReconciliationPanel token={token} revision={cashbookRevision + documentReconnectRevision} /> : <>
      {settingsError && <>
        <InlineAlert message={settingsError} />
        <Button variant="secondary" label="Thử lại" onPress={() => setSettingsRetry(value => value + 1)} />
      </>}
      {(settings || !settingsError) && <CashDrawerPanel token={token} userId={user?.id} isAdmin={false} settings={settings}
        revision={cashbookRevision} target={null} drawerChange={latestDrawerChange} voucherChange={latestCashbookAccounts}
        reconnectRevision={documentReconnectRevision} />}
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: 960, alignSelf: 'center' }
});
