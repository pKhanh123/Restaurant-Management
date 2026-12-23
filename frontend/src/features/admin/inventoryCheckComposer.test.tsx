import React from 'react';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';

const { createNativeComponent } = vi.hoisted(() => ({
  createNativeComponent: (name: string) => {
    const Component = (props: any) => React.createElement(name, props, props.children);
    Component.displayName = name;
    return Component;
  }
}));

vi.mock('react-native', () => ({
  ActivityIndicator: createNativeComponent('ActivityIndicator'),
  Alert: { alert: vi.fn() },
  Modal: createNativeComponent('Modal'),
  Platform: { OS: 'web' },
  Pressable: createNativeComponent('Pressable'),
  ScrollView: createNativeComponent('ScrollView'),
  StyleSheet: { create: (styles: any) => styles },
  Text: createNativeComponent('Text'),
  TextInput: createNativeComponent('TextInput'),
  View: createNativeComponent('View'),
  useWindowDimensions: () => ({ width: 1200, height: 800 })
}));
vi.mock('lucide-react-native', () => {
  const Icon = createNativeComponent('Icon');
  return { ArrowLeft: Icon, FileSpreadsheet: Icon, Plus: Icon, Trash2: Icon };
});
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'token' }) }));
vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: {
    surfaceCanvas: '#fff', surfaceBase: '#fff', surfaceRaised: '#fff', surfaceSunken: '#f7f7f7',
    borderSubtle: '#ddd', borderStrong: '#aaa', textPrimary: '#111', textSecondary: '#555',
    textTertiary: '#777', primary: '#06f', interactivePrimary: '#06f', interactivePrimaryPressed: '#05c',
    interactiveSecondary: '#eef', interactiveSecondaryPressed: '#dde', interactiveQuiet: '#fff', focusRing: '#06f',
    interactiveDanger: '#f00', interactiveDangerPressed: '#c00', surfaceWarning: '#fff4db'
  }, isDark: false })
}));
vi.mock('../../ui', () => ({
  AppIcon: () => React.createElement('Icon'),
  Button: ({ label, onPress, disabled, testID }: any) => React.createElement('Pressable', { onPress, disabled, testID }, React.createElement('Text', null, label)),
  EmptyState: ({ title }: any) => React.createElement('Text', null, title),
  InlineAlert: ({ title, message }: any) => React.createElement('Text', null, String(title || '') + ': ' + message),
  ScreenHeader: ({ title, leading }: any) => React.createElement('View', null, leading, title),
  StatusBadge: ({ label }: any) => React.createElement('Text', null, label),
  Surface: ({ children }: any) => React.createElement('View', null, children)
}));
vi.mock('../../api/inventory', () => ({
  fetchIngredientsApi: vi.fn(async () => [{
    id: 2, sku: 'NL-02', name: 'Dầu ăn', unit: 'lít', currentStock: 3, minThreshold: 0,
    costPerUnit: 12000, isActive: true, isLowStock: false, isNegative: false, totalValue: 36000,
    createdAt: '', updatedAt: ''
  }])
}));
vi.mock('../../api/inventoryChecks', () => ({
  balanceInventoryCheckApi: vi.fn(),
  fetchInventoryCheckDetailApi: vi.fn(),
  previewInventoryCheckImportApi: vi.fn(),
  saveInventoryCheckDraftApi: vi.fn()
}));


import { InventoryCheckComposerScreen } from './InventoryCheckComposerScreen';
import { fetchInventoryCheckDetailApi, saveInventoryCheckDraftApi, balanceInventoryCheckApi } from '../../api/inventoryChecks';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

it('opens a recent check read-only without replacing the current unsaved draft', async () => {
  const detail = (id: number, note: string): Awaited<ReturnType<typeof fetchInventoryCheckDetailApi>> => ({
    id, checkCode: 'KK-00' + id, status: 'DRAFT', countedAt: '2026-12-15T07:00:00Z',
    note, lines: [], balancedAt: null, createdByUserId: null, balancedByUserId: null,
    cancelledByUserId: null, cancelledAt: null, createdAt: '', updatedAt: '',
    totalActualQuantity: 0, totalVarianceQuantity: 0, increasedQuantity: 0,
    decreasedQuantity: 0, totalVarianceValue: 0, uncheckedCount: 0
  });
  vi.mocked(fetchInventoryCheckDetailApi).mockImplementation(async (_token, id) => id === 1
    ? { ...detail(1, 'Old current note'), recentChecks: [detail(2, 'Saved reference note')] }
    : detail(2, 'Saved reference note'));
  let screen!: ReturnType<typeof create>;
  await act(async () => {
    screen = create(<InventoryCheckComposerScreen mode="edit" checkId={1} onFinished={vi.fn()} onCancel={vi.fn()} />);
  });
  const input = (value: string) => screen.root.findAllByType('TextInput' as any).find(item => item.props.value === value)!;
  await act(async () => input('Old current note').props.onChangeText('Unsaved working note'));
  await act(async () => screen.root.findAllByType('Pressable' as any).find(item => item.props.accessibilityLabel?.endsWith('KK-002'))!.props.onPress());
  expect(fetchInventoryCheckDetailApi).toHaveBeenCalledWith('token', 2);
  expect(input('Saved reference note').props.editable).toBe(false);
  expect(input('Unsaved working note').props.editable).toBe(true);
  await act(async () => screen.root.findAllByType('Modal' as any)[0].props.onRequestClose());
  expect(input('Saved reference note')).toBeUndefined();
  expect(input('Unsaved working note').props.value).toBe('Unsaved working note');
  expect(saveInventoryCheckDraftApi).not.toHaveBeenCalled();
  expect(balanceInventoryCheckApi).not.toHaveBeenCalled();
  await act(async () => (screen as typeof screen & { unmount(): void }).unmount());
});
