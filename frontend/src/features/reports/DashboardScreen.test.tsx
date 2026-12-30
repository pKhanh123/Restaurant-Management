import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { DashboardScreen } from './DashboardScreen';

const { fetchDailyReport } = vi.hoisted(() => ({ fetchDailyReport: vi.fn() }));
vi.mock('../../contexts/RestaurantContext', () => ({ useRestaurant: () => ({ fetchDailyReport, kdsOrders: [] }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: { primary: '#078' } }) }));
vi.mock('react-native', () => ({
  Pressable: 'Pressable', View: 'View', Text: 'Text', ScrollView: 'ScrollView', SafeAreaView: 'SafeAreaView',
  RefreshControl: 'RefreshControl', Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 393, height: 852 }),
  StyleSheet: { create: (styles: unknown) => styles }
}));
vi.mock('lucide-react-native', () => Object.fromEntries([
  'CalendarDays', 'ChevronDown', 'ChevronLeft', 'ChevronRight', 'Clock3', 'Eye', 'Gauge', 'ReceiptText',
  'RefreshCw', 'TrendingUp', 'Award', 'BarChart2', 'CreditCard', 'QrCode', 'Coins', 'FileDown'
].map(name => [name, name])));
vi.mock('react-native-gifted-charts', () => ({ BarChart: 'BarChart' }));
vi.mock('../../ui', () => ({
  AppIcon: 'AppIcon', Button: 'Button', EmptyState: 'EmptyState', InlineAlert: 'InlineAlert',
  ScreenHeader: 'ScreenHeader', StatusBadge: 'StatusBadge', Surface: 'Surface'
}));
vi.mock('../pos/ReceiptModal', () => ({ ReceiptModal: 'ReceiptModal' }));
vi.mock('./DatePickerModal', () => ({ DatePickerModal: 'DatePickerModal' }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('Daily cash reconciliation', () => {
  it('separates cash receipts from invoice value and never falls back to the invoice on an older API', async () => {
    const invoice = {
      totalOrders: 1, completedOrders: 1, cancelledOrders: 0, totalRevenue: 500000, averageOrderValue: 500000,
      averagePrepTimeSec: 0, topSellers: [], paymentBreakdown: { cash: { count: 1, total: 500000 } }
    };
    fetchDailyReport.mockImplementationOnce(async date => ({
      success: true, report: { ...invoice, date, salesReturnValue: 100000, netRevenue: 400000, cashDrawer: {
        orderReceipts: 300000, depositReceipts: 0, totalReceipts: 300000, totalPayments: 50000, netCashFlow: 250000
      } }
    })).mockImplementationOnce(async date => ({ success: true, report: { ...invoice, date } }));
    let screen: any;
    await act(async () => { screen = create(<DashboardScreen />); });
    const text = (root: any) => root.findAllByType('Text')
      .map((node: { children: string[] }) => node.children.join('')).join(' ');
    const drawerText = () => text(screen.root.findByProps({ testID: 'daily-cash-drawer' }));
    expect(drawerText()).toContain('300.000');
    expect(drawerText()).toContain('250.000');
    expect(drawerText()).not.toContain('500.000');
    expect(text(screen.root.findByProps({ testID: 'kpi-revenue' }))).toContain('500.000');
    const netText = text(screen.root.findByProps({ testID: 'kpi-net-revenue' }));
    expect(netText).toContain('Trả hàng trong ngày: 100.000');
    expect(netText).toContain('Giá trị thuần: 400.000');
    await act(async () => screen.root.findByProps({ accessibilityLabel: 'Ngày trước' }).props.onPress());
    expect(screen.root.findAllByProps({ testID: 'daily-cash-drawer' })).toHaveLength(0);
    expect(text(screen.root)).toContain('Chưa có dữ liệu thu chi tiền mặt');

    fetchDailyReport.mockImplementationOnce(async date => ({
      success: true, report: { ...invoice, date, totalRevenue: 0, paymentBreakdown: undefined, cashDrawer: {
        orderReceipts: 0, depositReceipts: 0, totalReceipts: 0, totalPayments: 50000, netCashFlow: -50000
      } }
    }));
    await act(async () => screen.root.findByProps({ accessibilityLabel: 'Ngày trước' }).props.onPress());
    expect(drawerText()).toContain('-50.000');
    await act(async () => screen.unmount());
  });
});
