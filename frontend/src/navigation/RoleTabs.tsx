import { CashDocumentLinks, type CashDocumentKind, type CashTarget } from './CashDocumentLinks';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  BarChart3,
  Banknote,
  ChefHat,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Moon,
  PanelTopClose,
  PanelTopOpen,
  ShoppingCart,
  Sun,
  Tag,
  Utensils,
  Warehouse,
  Tags,
  UserRound
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { Role } from '../api/contracts';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { radii, spacing, typography } from '../theme';
import { AppIcon, BrandMark, StatusBadge } from '../ui';
import { POSScreen } from '../features/pos/POSScreen';
import { TableScreen } from '../features/tables/TableScreen';
import { KDSScreen } from '../features/kds/KDSScreen';
import { ReportsWorkspaceScreen } from '../features/reports/ReportsWorkspaceScreen';
import { MenuManagementScreen } from '../features/admin/MenuManagementScreen';
import { AuditLogScreen } from '../features/admin/AuditLogScreen';
import { InventoryScreen } from '../features/admin/InventoryScreen';
import { VoucherManagementScreen } from '../features/admin/VoucherManagementScreen';
import { PriceListScreen } from '../features/admin/PriceListScreen';
import { OrdersScreen } from '../features/orders/OrdersScreen';
import { CustomerManagementScreen } from '../features/admin/CustomerManagementScreen';
import { ReservationManagementScreen } from '../features/admin/ReservationManagementScreen';
import { EmployeeWorkspaceScreen } from '../features/admin/EmployeeWorkspaceScreen';
import { CashbookScreen } from '../features/cashbook/CashbookScreen';
import { CashierWorkspaceScreen } from '../features/cashbook/CashierWorkspaceScreen';
import { ChangePassword } from '../features/auth/ChangePassword';

type TabKey = 'pos' | 'cashier' | 'tables' | 'kds' | 'reports' | 'menu' | 'pricing' | 'inventory' | 'orders' | 'vouchers' | 'audit' | 'customers' | 'reservations' | 'employees' | 'cashbook';

interface TabItem {
  key: TabKey;
  label: string;
  icon: LucideIcon;
  component: React.ComponentType<{ onNavigate: (tab: TabKey) => void }>;
}

const tabsByRole = {
  CASHIER: [
    { key: 'pos', label: 'Bán hàng', icon: ShoppingCart, component: POSScreen },
    { key: 'cashier', label: 'Ca thu ngân', icon: Banknote, component: CashierWorkspaceScreen },
    { key: 'tables', label: 'Bàn', icon: LayoutGrid, component: TableScreen },
    { key: 'reservations', label: 'Đặt bàn', icon: ClipboardList, component: ReservationManagementScreen },
    { key: 'orders', label: 'Đơn hàng', icon: ClipboardList, component: OrdersScreen },
    { key: 'cashbook', label: 'Sổ quỹ', icon: ClipboardList, component: CashbookScreen }
  ],
  KITCHEN: [
    { key: 'kds', label: 'Bếp', icon: ChefHat, component: KDSScreen }
  ],
  ADMIN: [
    { key: 'reports', label: 'Báo cáo', icon: BarChart3, component: ReportsWorkspaceScreen },
    { key: 'menu', label: 'Thực đơn', icon: Utensils, component: MenuManagementScreen },
    { key: 'pricing', label: 'Bảng giá', icon: Tags, component: PriceListScreen },
    { key: 'inventory', label: 'Kho hàng', icon: Warehouse, component: InventoryScreen },
    { key: 'orders', label: 'Đơn hàng', icon: ClipboardList, component: OrdersScreen },
    { key: 'vouchers', label: 'Ưu đãi', icon: Tag, component: VoucherManagementScreen },
    { key: 'customers', label: 'Khách hàng', icon: UserRound, component: CustomerManagementScreen },
    { key: 'employees', label: 'Nhân viên', icon: UserRound, component: EmployeeWorkspaceScreen },
    { key: 'reservations', label: 'Đặt bàn', icon: ClipboardList, component: ReservationManagementScreen },
    { key: 'tables', label: 'Bàn', icon: LayoutGrid, component: TableScreen },
    { key: 'audit', label: 'Nhật ký', icon: ClipboardList, component: AuditLogScreen },
    { key: 'cashbook', label: 'Sổ quỹ', icon: ClipboardList, component: CashbookScreen }
  ]
} satisfies Record<string, TabItem[]>;

export const getTabsForRole = (role: Role): TabItem[] => tabsByRole[role];

const operationBar = {
  surface: '#292521', divider: '#544A41', text: '#FFF9F1',
  muted: '#E2D8CD', marker: '#FF937D', pressed: '#433A33'
} as const;

const roleLabels = {
  CASHIER: 'Thu ngân',
  KITCHEN: 'Bếp',
  ADMIN: 'Quản trị'
} as const;

interface NavigationItemsProps {
  tabs: TabItem[];
  activeTab: TabKey;
  onSelect: (tab: TabKey) => void;
  scrollable?: boolean;
  command?: boolean;
}

const NavigationItems: React.FC<NavigationItemsProps> = ({ tabs, activeTab, onSelect, scrollable = false, command = false }) => {
  const { theme } = useTheme();

  return (
    <View accessibilityRole="tablist" style={command ? styles.commandNav : styles.horizontalNav}>
      {tabs.map((tab) => {
        const active = tab.key === activeTab;
        return (
          <Pressable
            key={tab.key}
            testID={`tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            accessibilityLabel={tab.label}
            onPress={() => onSelect(tab.key)}
            style={({ pressed }) => [
              command ? styles.commandTab : styles.tabItem,
              scrollable && styles.scrollableTabItem,
              command
                ? { backgroundColor: pressed ? operationBar.pressed : 'transparent', borderColor: active ? operationBar.marker : 'transparent' }
                : { backgroundColor: active ? theme.interactiveSecondary : pressed ? theme.interactiveQuiet : 'transparent', borderColor: active ? theme.primary : 'transparent' }
            ]}
          >
            {!command && <AppIcon icon={tab.icon} color={active ? theme.primary : theme.textSecondary} size={20} />}
            <Text style={[styles.navLabel, { color: command ? (active ? operationBar.text : operationBar.muted) : active ? theme.textPrimary : theme.textSecondary }]} numberOfLines={1}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

export const RoleTabs: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, isDark, toggleTheme } = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1200;
  const isMobile = width < 768;
  const tabs = useMemo(() => getTabsForRole(user?.role || 'ADMIN'), [user?.role]);
  const [navigationVisible, setNavigationVisible] = useState(true);
  const [target, setTarget] = useState<CashTarget | null>(null);
  const selectTab = (tab: TabKey) => { setTarget(null); setActiveTab(tab); };
  const openCashDocument = (kind: CashDocumentKind, id: number) => {
    const tab = kind === 'tableAddon' ? 'pos' : kind === 'invoice' || kind === 'return' ? 'orders' : kind === 'reservation' ? 'reservations' : kind === 'purchaseReceipt' || kind === 'purchaseReturn' || kind === 'supplier' ? 'inventory' : 'cashbook';
    if (!Number.isSafeInteger(id) || id < 1 || !tabs.some(item => item.key === tab)) return;
    setTarget(previous => ({ kind, id, serial: 1 + (previous?.serial || 0) }));
    setActiveTab(tab);
  };
  const [activeTab, setActiveTab] = useState<TabKey>(() => tabsByRole[user?.role || 'ADMIN'][0]?.key || 'reports');

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((tab) => tab.key === activeTab)) {
      setActiveTab(tabs[0].key);
    }
  }, [tabs, activeTab]);

  const selected = tabs.find((tab) => tab.key === activeTab) || tabs[0];
  const ActiveComponent = selected.component;
  const roleLabel = roleLabels[user?.role || 'ADMIN'];
  const isOperations = user?.role === 'CASHIER' || user?.role === 'KITCHEN';
  const inlineCashierTabs = isDesktop && user?.role === 'CASHIER';
  const hasSeparateNavigation = tabs.length > 1 && !inlineCashierTabs;
  const barText = isOperations ? operationBar.text : theme.textPrimary;
  const barDivider = isOperations ? operationBar.divider : theme.borderSubtle;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.surfaceCanvas }]}>
      <View testID={isOperations ? 'operation-command-bar' : undefined}
        style={[styles.commandBar, isOperations && styles.operationBar, { backgroundColor: isOperations ? operationBar.surface : theme.surfaceBase, borderBottomColor: barDivider }]}>
        <View style={styles.identity}>
          {isOperations ? (
            <View style={styles.operationBrand}>
              <View style={styles.operationLogoPlate}>
                <BrandMark compact={isMobile} size={isMobile ? 'small' : 'medium'} />
              </View>
              {!inlineCashierTabs && !isMobile &&
                <Text style={[styles.roleText, { color: operationBar.muted }]} numberOfLines={1}>{roleLabel}</Text>}
            </View>
          ) : (
            <>
              <BrandMark compact={isMobile} size={isMobile ? 'small' : 'medium'} />
              {!isMobile && <View style={[styles.separator, { backgroundColor: theme.borderSubtle }]} />}
              <View style={styles.userCopy}>
                <StatusBadge tone="info" label={roleLabel} />
                {!isMobile && <Text style={[styles.userName, { color: theme.textSecondary }]} numberOfLines={1}>{user?.name}</Text>}
              </View>
            </>
          )}
        </View>
        {inlineCashierTabs && <NavigationItems tabs={tabs} activeTab={selected.key} onSelect={selectTab} command />}
        {!isMobile && inlineCashierTabs && <Text style={[styles.roleText, { color: operationBar.muted }]}>{roleLabel}</Text>}
        <View style={styles.actions}>
          <ChangePassword />
          {hasSeparateNavigation && (
            <Pressable
              testID="workspace-navigation-toggle"
              accessibilityRole="button"
              accessibilityLabel={navigationVisible ? 'Ẩn điều hướng' : 'Hiện điều hướng'}
              accessibilityState={{ expanded: navigationVisible }}
              aria-expanded={navigationVisible}
              onPress={() => setNavigationVisible(visible => !visible)}
              style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? (isOperations ? operationBar.pressed : theme.surfaceSunken) : 'transparent', borderColor: barDivider }]}
            >
              <AppIcon icon={navigationVisible ? PanelTopClose : PanelTopOpen} color={barText} size={18} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            onPress={toggleTheme}
            style={({ pressed }) => [styles.iconButton, { backgroundColor: isOperations ? (pressed ? operationBar.pressed : 'transparent') : pressed ? theme.surfaceSunken : theme.interactiveQuiet, borderColor: barDivider }]}
          >
            <AppIcon icon={isDark ? Sun : Moon} color={barText} size={18} />
          </Pressable>
          <Pressable
            testID="btn-logout"
            accessibilityRole="button"
            accessibilityLabel="Đăng xuất"
            onPress={logout}
            style={({ pressed }) => [styles.logoutButton, { backgroundColor: pressed ? (isOperations ? operationBar.pressed : theme.surfaceSunken) : 'transparent', borderColor: barDivider }]}
          >
            <AppIcon icon={LogOut} color={isOperations ? barText : theme.danger} size={18} />
            {!isMobile && <Text style={[styles.logoutLabel, { color: isOperations ? barText : theme.danger }]}>Đăng xuất</Text>}
          </Pressable>
        </View>
      </View>

      {!isMobile && hasSeparateNavigation && navigationVisible && (
        <View testID="workspace-navigation" style={[styles.tabletNav, { backgroundColor: theme.surfaceBase, borderBottomColor: theme.borderSubtle }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <NavigationItems tabs={tabs} activeTab={selected.key} onSelect={selectTab} scrollable />
          </ScrollView>
        </View>
      )}

      <View testID="workspace-active-screen" style={styles.screenContainer}>
        <CashDocumentLinks.Provider value={{ target, open: openCashDocument }}><ActiveComponent onNavigate={selectTab} /></CashDocumentLinks.Provider>
      </View>

      {isMobile && hasSeparateNavigation && navigationVisible && (
        <View testID="workspace-navigation" style={[styles.bottomNav, { backgroundColor: theme.surfaceBase, borderTopColor: theme.borderSubtle }]}>
          {tabs.length > 5 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <NavigationItems tabs={tabs} activeTab={selected.key} onSelect={selectTab} scrollable />
            </ScrollView>
          ) : (
            <NavigationItems tabs={tabs} activeTab={selected.key} onSelect={selectTab} />
          )}
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  commandBar: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 64, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  operationBar: { minHeight: 56, paddingVertical: 0, gap: spacing.md },
  operationBrand: { flexDirection: 'row', alignItems: 'center', minWidth: 0, gap: spacing.sm },
  operationLogoPlate: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: radii.sm, padding: spacing.xs },
  roleText: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.sm },
  commandNav: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  commandTab: { minHeight: 52, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  identity: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.sm, minWidth: 0, flexShrink: 1 },
  separator: { height: 32, width: 1 },
  userCopy: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, minWidth: 0 },
  userName: { flexShrink: 1, fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.sm },
  actions: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  iconButton: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  logoutButton: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md },
  logoutLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  screenContainer: { flex: 1, minWidth: 0, minHeight: 0 },
  tabletNav: { flexShrink: 0, borderBottomWidth: 1, paddingHorizontal: spacing.md },
  horizontalNav: { flexDirection: 'row', gap: spacing.xs },
  tabItem: { alignItems: 'center', borderBottomWidth: 3, borderRadius: radii.sm, flex: 1, gap: 2, justifyContent: 'center', minHeight: 54, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
  scrollableTabItem: { flexGrow: 0, flexBasis: 'auto', minWidth: 76, paddingHorizontal: spacing.sm },
  navLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.xs },
  bottomNav: { flexShrink: 0, borderTopWidth: 1, paddingHorizontal: spacing.xs },
});
