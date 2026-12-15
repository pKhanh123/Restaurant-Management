import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Pressable: 'Pressable', View: 'View', Text: 'Text', ScrollView: 'ScrollView', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator',
  Platform: { OS: 'web' }, useWindowDimensions: () => ({ width: 1200, height: 800 }),
  StyleSheet: { create: (styles: unknown) => styles }
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'admin' }) }));
vi.mock('../../api/endOfDayReports', () => ({ buildEndOfDayReportQuery: () => '', fetchEndOfDayReportApi: vi.fn().mockRejectedValue(new Error('Offline')), downloadEndOfDayReportApi: vi.fn() }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: { surfaceCanvas: '#fff', surfaceBase: '#fff', borderSubtle: '#ccc', textPrimary: '#111', textSecondary: '#555', primary: '#078', interactiveSecondary: '#eef' } }) }));
// The legacy Dashboard fetches daily data and subscribes to sockets; keep those outside shell tests.
vi.mock('./DashboardScreen', () => ({ DashboardScreen: () => React.createElement('Text', null, 'Legacy sales dashboard') }));
vi.mock('../../api/forecasting', () => ({ fetchWeeklyForecast: vi.fn() }));
import { fetchWeeklyForecast } from '../../api/forecasting';
import { DashboardScreen } from './DashboardScreen';
import { ReportsWorkspaceScreen } from './ReportsWorkspaceScreen';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('Reports workspace', () => {
  const days = ['2026-10-01', '2026-10-02'];
  it('renders the demo source and differentiates zero portions from missing values', async () => {
    vi.mocked(fetchWeeklyForecast).mockResolvedValueOnce({
      source: 'synthetic', model: 'same-weekday', status: 'ready', generatedAt: '2026-12-15T00:00:00Z',
      historyThrough: '2026-09-30', historyDayStatus: ['observed-open', 'closed'], days, items: [{ menuItemId: 7, name: 'Gà rán', values: [0, null] }]
    });
    let screen: any;
    await act(async () => { screen = create(<ReportsWorkspaceScreen />); });
    await act(async () => { screen.root.findByProps({ testID: 'reports-workspace-forecast' }).props.onPress(); });
    expect(fetchWeeklyForecast).toHaveBeenLastCalledWith('admin', expect.any(AbortSignal));
    expect(screen.root.findByProps({ testID: 'forecast-source' }).props.children).toContain('Dữ liệu mô phỏng');
    expect(JSON.stringify(screen.root.findByProps({ testID: 'forecast-anchor' }).props.children)).toContain('30/09/2026');
    expect(screen.root.findByProps({ testID: 'forecast-cell-7-2026-10-01' }).props.children).toBe(0);
    expect(screen.root.findByProps({ testID: 'forecast-cell-7-2026-10-02' }).props.children).toBe('—');
    expect(screen.root.findByProps({ testID: 'forecast-history-status-2026-10-02' }).props.children).toContain('đóng cửa');
    await act(async () => screen.unmount());
  });

  it('shows an error and allows retry into the insufficient-data state', async () => {
    vi.mocked(fetchWeeklyForecast).mockRejectedValueOnce(new Error('Mất kết nối')).mockResolvedValueOnce({
      source: 'synthetic', model: 'same-weekday', status: 'insufficient-data', generatedAt: '2026-12-15T00:00:00Z',
      days, items: [], message: 'Chưa quan sát đủ ngày bán.'
    });
    let screen: any;
    await act(async () => { screen = create(<ReportsWorkspaceScreen />); });
    await act(async () => { screen.root.findByProps({ testID: 'reports-workspace-forecast' }).props.onPress(); });
    expect(JSON.stringify(screen.toJSON())).toContain('Mất kết nối');
    await act(async () => { screen.root.findByProps({ testID: 'forecast-retry' }).props.onPress(); });
    expect(JSON.stringify(screen.toJSON())).toContain('Chưa quan sát đủ ngày bán.');
    expect(screen.root.findAllByProps({ testID: 'forecast-cell-7-2026-10-01' })).toHaveLength(0);
    await act(async () => screen.unmount());
  });
  it('defaults to Cuối ngày, switches Sales to the existing Dashboard, and returns to Cuối ngày', async () => {
    let screen: any;
    await act(async () => { screen = create(<ReportsWorkspaceScreen />); });
    expect(screen.root.findByProps({ testID: 'reports-workspace-end-of-day' }).props.accessibilityState.selected).toBe(true);
    expect(screen.root.findAllByType(DashboardScreen)).toHaveLength(0);
    await act(async () => { screen.root.findByProps({ testID: 'reports-workspace-sales' }).props.onPress(); });
    expect(screen.root.findAllByType(DashboardScreen)).toHaveLength(1);
    expect(screen.root.findByProps({ testID: 'reports-workspace-sales' }).props.accessibilityState.selected).toBe(true);
    await act(async () => { screen.root.findByProps({ testID: 'reports-workspace-end-of-day' }).props.onPress(); });
    expect(screen.root.findAllByType(DashboardScreen)).toHaveLength(0);
    await act(async () => screen.unmount());
  });

  it('accessibly disables the remaining six sections', async () => {
    let screen: any;
    await act(async () => { screen = create(<ReportsWorkspaceScreen />); });
    expect(screen.root.findAllByProps({ accessibilityRole: 'tab' })).toHaveLength(9);
    for (const [key, label] of [['goods', 'Hàng hóa'], ['customers', 'Khách hàng'], ['suppliers', 'Nhà cung cấp'], ['employees', 'Nhân viên'], ['channels', 'Kênh bán hàng'], ['finance', 'Tài chính']]) {
      const tab = screen.root.findByProps({ testID: `reports-workspace-${key}` });
      expect(tab.props.disabled).toBe(true);
      expect(tab.props.accessibilityState).toEqual({ selected: false, disabled: true });
      expect(tab.props.accessibilityLabel).toBe(label);
      expect(tab.props.accessibilityHint).toContain('Chưa khả dụng');
      expect(tab.props.onPress).toBeUndefined();
    }
    await act(async () => screen.unmount());
  });
});
