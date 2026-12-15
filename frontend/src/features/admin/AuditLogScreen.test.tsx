import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator', RefreshControl: 'RefreshControl',
  useWindowDimensions: () => ({ width: 375 }), StyleSheet: { create: (value: unknown) => value }
}));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'test-token' }) }));
vi.mock('../../contexts/RestaurantContext', () => ({ useRestaurant: () => ({ allMenuItems: [] }) }));
vi.mock('../../api/config', () => ({ getApiBaseUrl: () => 'https://test.invalid' }));
vi.mock('lucide-react-native', () => {
  const icons = 'Ban ClipboardList Clock3 ImageIcon Pencil Plus RefreshCw SlidersHorizontal UserCheck Layers Package ArrowDownToLine FileSpreadsheet';
  return Object.fromEntries(icons.split(' ').map(name => [name, () => null]));
});
vi.mock('../../ui', () => ({
  AppIcon: () => null, Button: () => null, EmptyState: () => null, InlineAlert: () => null, ScreenHeader: () => null,
  StatusBadge: ({ label }: { label: string }) => label,
  Surface: ({ children }: { children: React.ReactNode }) => children
}));
import { AuditLogScreen } from './AuditLogScreen';

afterEach(() => vi.unstubAllGlobals());

it('shows sanitized operational rows and applies the Account filter from the mobile screen', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const seen: string[] = [];
  const base = { id: 1, actorId: 5, actorName: 'Ngọc', createdAt: '2026-12-15T02:05:06.000Z' };
  const staff = { ...base, action: 'USER_LOCKED', targetType: 'User', targetId: 9 };
  const legacy = { ...base, id: 2, action: 'LEGACY_EVENT', metadata: { credential: 'not-for-display' }, targetType: 'Order' };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    seen.push(url);
    const logs = url.includes('category=ACCOUNT') ? [staff] : [staff, legacy];
    return { ok: true, json: async () => ({ data: url.includes('/inventory/') ? [] : { logs, total: logs.length, page: 1, totalPages: 1 } }) };
  }));
  type RenderedScreen = ReactTestRenderer & { toJSON(): unknown; unmount(): void };
  let view!: RenderedScreen;
  await act(async () => { view = create(<AuditLogScreen />) as RenderedScreen; });
  const first = JSON.stringify(view.toJSON(), (key, value) => key === 'props' ? undefined : value);
  expect(first).toContain('Khóa tài khoản');
  expect(first).toContain('Ngọc #5');
  expect(first).toContain('Tài khoản #9');
  expect(first).toContain('UTC+7');
  expect(first).toContain('LEGACY_EVENT');
  expect(first).not.toContain('not-for-display');
  await act(async () => { view.root.findByProps({ testID: 'audit-filter-ACCOUNT' }).props.onPress(); });
  expect(seen.some(url => url.includes('category=ACCOUNT'))).toBe(true);
  expect(JSON.stringify(view.toJSON(), (key, value) => key === 'props' ? undefined : value)).not.toContain('LEGACY_EVENT');
  await act(async () => { view.unmount(); });
});
