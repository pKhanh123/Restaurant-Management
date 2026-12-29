import { KdsBoard, kdsStatuses, type KdsStatus } from './KdsBoard';
import { WasteMenuPicker } from './WasteMenuPicker';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions
} from 'react-native';
import {
  AlertTriangle,
  ChefHat,
  Moon,
  PackageX,
  RefreshCw,
  Sun,
  Trash2,
  X
} from 'lucide-react-native';
import { MenuItemDto, OrderDto } from '../../api/contracts';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { fetchKitchenWasteIngredientsApi, recordKitchenWasteApi, type KitchenWasteIngredient } from '../../api/inventory';
import { radii, spacing, typography } from '../../theme';
import {
  AppIcon,
  Button,
  InlineAlert,
  ScreenHeader,
  StatusBadge,
  Surface
} from '../../ui';
import type { StatusTone } from '../../ui';

const normalizeIngredientSearch = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const quantityUnitLabels = new Map([['g', 'gam'], ['gr', 'gam'], ['gram', 'gam'], ['kg', 'cân']]);

export const KDSScreen: React.FC = () => {
  const { theme, isDark, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const [workspaceWidth, setWorkspaceWidth] = useState<number | null>(null);
  const wideBoard = (workspaceWidth ?? width) >= 900;
  const {
    kdsOrders,
    isLoadingKDS,
    kdsError,
    fetchKDSOrders,
    updateOrderStatus,
    categories,
    isLoadingMenu,
    menuError,
    fetchMenu,
    toggleMenuItemSoldOut,
    lowStockAlerts,
    fetchLowStockAlerts
  } = useRestaurant();

  const { token } = useAuth();
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [isSoldOutModalOpen, setIsSoldOutModalOpen] = useState(false);
  const [togglingItemId, setTogglingItemId] = useState<number | null>(null);
  const [soldOutError, setSoldOutError] = useState<string | null>(null);

  const [isLowStockModalOpen, setIsLowStockModalOpen] = useState(false);

  const [isWasteModalOpen, setIsWasteModalOpen] = useState(false);
  const [wasteType, setWasteType] = useState<'MENU_ITEM' | 'INGREDIENT'>('MENU_ITEM');
  const [wasteMenuItemId, setWasteMenuItemId] = useState<number | null>(null);
  const [wasteIngredientId, setWasteIngredientId] = useState<number | null>(null);
  const [wasteIngredients, setWasteIngredients] = useState<KitchenWasteIngredient[] | null>(null);
  const [ingredientSearch, setIngredientSearch] = useState('');
  const [ingredientQuantity, setIngredientQuantity] = useState('');
  const [ingredientLoadError, setIngredientLoadError] = useState('');
  const [ingredientReload, setIngredientReload] = useState(0);
  const [wasteQuantity, setWasteQuantity] = useState(1);
  const [wasteReason, setWasteReason] = useState('Cháy khét trong lúc chiên');
  const [wasteNote, setWasteNote] = useState('');
  const [isSubmittingWaste, setIsSubmittingWaste] = useState(false);
  const [wasteError, setWasteError] = useState<string | null>(null);
  const wasteMenuItems = useMemo(() => categories.flatMap(category => category.menuItems ?? []), [categories]);
  const selectedWasteMenuItem = wasteMenuItems.find(item => item.id === wasteMenuItemId);
  const selectedIngredient = wasteIngredients?.find(ingredient => ingredient.id === wasteIngredientId);
  const ingredientUnit = selectedIngredient?.unit.trim();
  const quantityUnitLabel = ingredientUnit ? quantityUnitLabels.get(ingredientUnit.toLowerCase()) ?? ingredientUnit : '';
  const normalizedSearch = normalizeIngredientSearch(ingredientSearch);
  const ingredientMatches = wasteIngredients?.filter(ingredient =>
    normalizeIngredientSearch(`${ingredient.name} ${ingredient.sku}`).includes(normalizedSearch));

  useEffect(() => {
    if (!isWasteModalOpen || wasteType !== 'INGREDIENT' || !token) return;
    let active = true;
    setWasteIngredients(null);
    setIngredientLoadError('');
    fetchKitchenWasteIngredientsApi(token).then(ingredients => {
      if (active) setWasteIngredients(ingredients);
    }).catch((error: unknown) => {
      if (active) setIngredientLoadError(error instanceof Error ? error.message : 'Không tải được danh sách nguyên liệu');
    });
    return () => { active = false; };
  }, [isWasteModalOpen, wasteType, token, ingredientReload]);

  useEffect(() => {
    fetchLowStockAlerts();
    const interval = setInterval(fetchLowStockAlerts, 30000);
    return () => clearInterval(interval);
  }, [fetchLowStockAlerts]);

  useEffect(() => {
    fetchKDSOrders();
  }, [fetchKDSOrders]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const ordersByStatus = kdsStatuses.reduce<Record<KdsStatus, OrderDto[]>>(
    (grouped, status) => ({ ...grouped, [status]: kdsOrders.filter((order) => order.status === status) }),
    { PENDING: [], PREPARING: [], READY: [] }
  );

  const handleTransition = async (order: OrderDto) => {
    const nextStatus = ({
      PENDING: 'PREPARING',
      PREPARING: 'READY',
      READY: 'COMPLETED'
    } as Partial<Record<OrderDto['status'], 'PREPARING' | 'READY' | 'COMPLETED'>>)[order.status];

    if (!nextStatus) return;
    setUpdatingOrderId(order.id);
    const result = await updateOrderStatus(order.id, nextStatus);
    setUpdatingOrderId(null);
    if (!result.success) {
      showToast({
        type: 'error',
        title: 'Lỗi cập nhật',
        message: result.error || 'Không thể cập nhật trạng thái đơn'
      });
    } else {
      const destination = order.orderType === 'DINE_IN'
        ? `Bàn ${order.tableNumber ?? order.tableId ?? ''}`
        : `Mang đi (Số ${order.buzzerNumber ?? ''})`;
      if (nextStatus === 'PREPARING') {
        showToast({
          type: 'info',
          title: 'Bắt đầu nấu món 🍳',
          message: `Đơn ${order.code} (${destination}) đã chuyển sang Đang chế biến.`
        });
      } else if (nextStatus === 'READY') {
        showToast({
          type: 'success',
          title: 'Món đã nấu xong! 🎉',
          message: `Đơn ${order.code} (${destination}) đã sẵn sàng giao cho khách.`
        });
      } else if (nextStatus === 'COMPLETED') {
        showToast({
          type: 'success',
          title: 'Đã hoàn tất giao món ✨',
          message: `Đã giao thành công đơn ${order.code} (${destination}).`
        });
      }
    }
  };

  const handleToggleSoldOut = async (item: MenuItemDto) => {
    setTogglingItemId(item.id);
    setSoldOutError(null);
    const result = await toggleMenuItemSoldOut(item.id, !item.isAvailable);
    setTogglingItemId(null);
    if (!result.success) {
      setSoldOutError(result.error || 'Cập nhật món hết hàng thất bại');
      showToast({
        type: 'error',
        title: 'Cập nhật thất bại',
        message: result.error || 'Không thể cập nhật trạng thái món ăn'
      });
    } else {
      showToast({
        type: 'info',
        message: !item.isAvailable ? `Đã mở bán lại món "${item.name}"` : `Đã báo hết món (86) "${item.name}"`
      });
    }
  };

  const openSoldOutModal = () => {
    fetchMenu();
    setIsSoldOutModalOpen(true);
  };

  const handleSubmitWaste = async () => {
    if (isSubmittingWaste) return;
    if (wasteType === 'MENU_ITEM' && !selectedWasteMenuItem) {
      setWasteError('Vui lòng chọn món ăn bị hỏng');
      return;
    }
    if (wasteType === 'INGREDIENT' && !selectedIngredient) {
      setWasteError('Vui lòng chọn nguyên liệu bị hỏng');
      return;
    }
    const rawQuantity = ingredientQuantity.trim();
    const quantity = wasteType === 'MENU_ITEM' ? wasteQuantity :
      /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(rawQuantity) ? Number(rawQuantity.replace(',', '.')) : NaN;
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setWasteError('Số lượng phải lớn hơn 0');
      return;
    }
    if (wasteType === 'INGREDIENT' && selectedIngredient) {
      const stock = selectedIngredient.currentStock;
      const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(stock), quantity);
      if (stock <= 0 || quantity - stock > tolerance) {
        setWasteError(`Số lượng hao hụt vượt tồn hiện tại (${stock.toLocaleString('vi-VN')} ${selectedIngredient.unit})`);
        return;
      }
    }
    setIsSubmittingWaste(true);
    setWasteError(null);
    try {
      await recordKitchenWasteApi(token, {
        type: wasteType,
        menuItemId: wasteType === 'MENU_ITEM' ? selectedWasteMenuItem?.id : undefined,
        ingredientId: wasteType === 'INGREDIENT' ? selectedIngredient?.id : undefined,
        quantity,
        reason: wasteReason,
        note: wasteNote || undefined
      });
      showToast({
        type: 'success',
        title: 'Đã ghi nhận hao hụt! 🗑️',
        message: `Đã lưu phiếu hao hụt ${quantity.toLocaleString('vi-VN')} ${wasteType === 'MENU_ITEM' ? 'phần món' : selectedIngredient?.unit}.`
      });
      setIsWasteModalOpen(false);
      setWasteQuantity(1);
      setWasteNote('');
      fetchLowStockAlerts();
    } catch (err: any) {
      setWasteError(err.message || 'Ghi nhận hao hụt thất bại');
      if (wasteType === 'INGREDIENT') setIngredientReload(value => value + 1);
    } finally {
      setIsSubmittingWaste(false);
    }
  };

  const connectionTone: StatusTone = kdsError ? 'danger' : isLoadingKDS ? 'warning' : 'success';
  const connectionState = kdsError ? 'Đồng bộ thất bại' : isLoadingKDS ? 'Đang đồng bộ' : 'Đã đồng bộ';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.surfaceCanvas }]}
      onLayout={event => setWorkspaceWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.header, { backgroundColor: theme.surfaceBase, borderBottomColor: theme.borderSubtle }]}>
        <View testID="kds-screen-title">
          <ScreenHeader
            title="KDS bếp"
            description={`${kdsStatuses.reduce((sum, status) => sum + ordersByStatus[status].length, 0)} vé đang xử lý`}
            leading={<AppIcon icon={ChefHat} color={theme.primary} size={32} />}
          />
        </View>
        <View style={[styles.headerUtility, !isMobile && styles.headerUtilityWide]}>
          <View style={styles.connectionGroup}>
            <Text style={[styles.connectionLabel, { color: theme.textSecondary }]}>Đồng bộ ticket</Text>
            <StatusBadge tone={connectionTone} label={connectionState} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.headerActions}>
            {lowStockAlerts.length > 0 && (
              <Button
                variant="danger"
                label={`Cảnh báo kho (${lowStockAlerts.length})`}
                icon={AlertTriangle}
                onPress={() => setIsLowStockModalOpen(true)}
              />
            )}
            <Button
              variant="secondary"
              label="Báo hao hụt"
              icon={Trash2}
              onPress={() => {
                fetchMenu();
                setWasteMenuItemId(null);
                setWasteQuantity(1);
                setWasteIngredients(null);
                setIngredientLoadError('');
                setWasteIngredientId(null);
                setIngredientSearch('');
                setIngredientQuantity('');
                setWasteError(null);
                setIsWasteModalOpen(true);
              }}
            />
            <Button variant="secondary" label="Báo hết món" icon={PackageX} onPress={openSoldOutModal} />
            <Button variant="quiet" label="Làm mới" icon={RefreshCw} onPress={() => { fetchKDSOrders(); fetchLowStockAlerts(); }} />
            <Button
              variant="quiet"
              label={isDark ? 'Giao diện sáng' : 'Giao diện tối'}
              icon={isDark ? Sun : Moon}
              onPress={toggleTheme}
            />
          </ScrollView>
        </View>
      </View>

      {lowStockAlerts.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xem chi tiết nguyên liệu sắp hết"
          onPress={() => setIsLowStockModalOpen(true)}
          style={[styles.lowStockBanner, { backgroundColor: theme.surfaceRaised, borderColor: theme.warning }]}
        >
          <AppIcon icon={AlertTriangle} color={theme.warning} size={18} />
          <Text style={[styles.lowStockBannerText, { color: theme.textPrimary }]} numberOfLines={1}>
            Cảnh báo nguyên liệu sắp hết: {lowStockAlerts.map((i) => `${i.name} (còn ${i.currentStock} ${i.unit})`).join(' · ')}
          </Text>
        </Pressable>
      ) : null}

      {kdsError ? (
        <View style={styles.alertArea}>
          <InlineAlert title="Không thể đồng bộ ticket" message={`${kdsError}. Kiểm tra kết nối rồi thử lại.`} />
          <Button variant="secondary" label="Thử lại" icon={RefreshCw} onPress={fetchKDSOrders} />
        </View>
      ) : null}

      {isLoadingKDS && kdsOrders.length === 0 ? (
        <View style={styles.centerState} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.stateText, { color: theme.textSecondary }]}>Đang đồng bộ ticket bếp...</Text>
        </View>
      ) : kdsError && kdsOrders.length === 0 ? null : (
        <KdsBoard token={token} ordersByStatus={ordersByStatus} now={now} updatingOrderId={updatingOrderId}
          wide={wideBoard} onTransition={handleTransition} />
      )}
      <Modal visible={isSoldOutModalOpen} transparent animationType="slide" onRequestClose={() => setIsSoldOutModalOpen(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <Surface level="raised" style={styles.soldOutModal}>
            <SafeAreaView style={styles.modalSafeArea}>
              <View style={[styles.modalHeader, { borderBottomColor: theme.borderSubtle }]}>
                <View style={styles.modalTitleGroup}>
                  <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.textPrimary }]}>Trạng thái phục vụ món</Text>
                  <Text style={[styles.modalDescription, { color: theme.textSecondary }]}>Cập nhật món hết hàng cho quầy và khách đặt QR.</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Đóng quản lý món"
                  onPress={() => setIsSoldOutModalOpen(false)}
                  style={({ pressed }) => [styles.modalClose, { backgroundColor: pressed ? theme.surfaceSunken : theme.interactiveQuiet }]}
                >
                  <AppIcon icon={X} color={theme.textPrimary} />
                </Pressable>
              </View>

              {soldOutError ? (
                <View style={styles.modalAlert}>
                  <InlineAlert title="Chưa thể cập nhật" message={soldOutError} />
                </View>
              ) : null}

              <ScrollView contentContainerStyle={styles.soldOutList} showsVerticalScrollIndicator={false}>
                {categories.map((category) => (
                  <View key={category.id} style={styles.categorySection}>
                    <Text accessibilityRole="header" style={[styles.categoryTitle, { color: theme.textPrimary }]}>{category.name}</Text>
                    <View style={[styles.categoryItems, { borderColor: theme.borderSubtle }]}>
                      {(category.menuItems || []).map((item, index) => {
                        const isToggling = togglingItemId === item.id;
                        return (
                          <View
                            key={item.id}
                            style={[styles.soldOutRow, index > 0 && { borderTopColor: theme.borderSubtle, borderTopWidth: 1 }]}
                          >
                            <View style={styles.soldOutCopy}>
                              <Text style={[styles.soldOutName, { color: theme.textPrimary }]}>{item.name}</Text>
                              <StatusBadge tone={item.isAvailable ? 'success' : 'danger'} label={item.isAvailable ? 'Đang phục vụ' : 'Tạm hết món'} />
                            </View>
                            <Button
                              variant={item.isAvailable ? 'danger' : 'secondary'}
                              label={item.isAvailable ? 'Báo hết món' : 'Mở bán lại'}
                              loading={isToggling}
                              onPress={() => handleToggleSoldOut(item)}
                            />
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </SafeAreaView>
          </Surface>
        </View>
      </Modal>

      {/* Modal Cảnh Báo Tồn Kho Thấp */}
      <Modal visible={isLowStockModalOpen} transparent animationType="fade" onRequestClose={() => setIsLowStockModalOpen(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <Surface level="raised" style={[styles.soldOutModal, { backgroundColor: theme.surfaceBase, maxWidth: 520, borderRadius: radii.md, padding: spacing.lg }]}>
            <View style={[styles.alertModalHeading, { marginBottom: spacing.md }]}>
              <View style={styles.alertModalTitleGroup}>
                <AppIcon icon={AlertTriangle} color={theme.warning} size={22} />
                <Text style={[styles.modalTitle, styles.alertModalTitle, { color: theme.textPrimary }]}>Cảnh Báo Tồn Kho Thấp ⚠️</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={() => setIsLowStockModalOpen(false)} style={styles.modalClose}>
                <AppIcon icon={X} color={theme.textSecondary} size={22} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 260 }}>
              {lowStockAlerts.map((item) => (
                <View key={item.id} style={[styles.alertRow, { borderBottomColor: theme.borderSubtle }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: typography.families.bodySemibold, color: theme.textPrimary, fontSize: typography.sizes.sm }}>
                      {item.name} ({item.sku})
                    </Text>
                    <Text style={{ fontFamily: typography.families.body, color: theme.textSecondary, fontSize: typography.sizes.xs }}>
                      Ngưỡng an toàn: {item.minThreshold} {item.unit}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: typography.families.operationalBold, color: item.isDepleted ? theme.danger : theme.warning, fontSize: typography.sizes.md }}>
                    {item.currentStock} {item.unit}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <View style={[styles.alertModalActions, width < 400 && styles.alertModalActionsNarrow]}>
              <View style={width >= 400 ? { flex: 1 } : undefined}>
                <Button variant="secondary" label="Báo hết món liên quan" icon={PackageX} onPress={() => { setIsLowStockModalOpen(false); openSoldOutModal(); }} />
              </View>
              <View style={width >= 400 ? { width: 100 } : undefined}>
                <Button variant="primary" label="Đã hiểu" onPress={() => setIsLowStockModalOpen(false)} />
              </View>
            </View>
          </Surface>
        </View>
      </Modal>

      {/* Modal Báo Hao Hụt Bếp (Kitchen Waste) */}
      <Modal visible={isWasteModalOpen} transparent animationType="fade" onRequestClose={() => { if (!isSubmittingWaste) setIsWasteModalOpen(false); }}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <Surface level="raised" style={[styles.wasteModal, { backgroundColor: theme.surfaceBase, padding: isMobile ? spacing.md : spacing.lg }]}>
            <View style={[styles.alertModalHeading, { marginBottom: spacing.md }]}>
              <View style={styles.alertModalTitleGroup}>
                <AppIcon icon={Trash2} color={theme.danger} size={22} />
                <Text accessibilityRole="header" style={[styles.modalTitle, styles.alertModalTitle, { color: theme.textPrimary }]}>Ghi nhận hao hụt bếp</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Đóng" disabled={isSubmittingWaste} onPress={() => setIsWasteModalOpen(false)} style={styles.modalClose}>
                <AppIcon icon={X} color={theme.textSecondary} size={22} />
              </Pressable>
            </View>

            {/* Chuyển loại hao hụt */}
            <View style={{ flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.md }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: wasteType === 'MENU_ITEM' }}
                disabled={isSubmittingWaste}
                onPress={() => { setWasteType('MENU_ITEM'); setWasteError(null); }}
                style={[styles.wasteTypeTab, { backgroundColor: wasteType === 'MENU_ITEM' ? theme.interactiveSecondary : theme.surfaceSunken, borderColor: wasteType === 'MENU_ITEM' ? theme.primary : theme.borderSubtle }]}
              >
                <Text style={{ fontFamily: typography.families.bodySemibold, color: wasteType === 'MENU_ITEM' ? theme.primary : theme.textPrimary, fontSize: typography.sizes.xs }}>
                  Hao hụt theo Món ăn (BOM)
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: wasteType === 'INGREDIENT' }}
                disabled={isSubmittingWaste}
                onPress={() => { setWasteType('INGREDIENT'); setWasteError(null); }}
                style={[styles.wasteTypeTab, { backgroundColor: wasteType === 'INGREDIENT' ? theme.interactiveSecondary : theme.surfaceSunken, borderColor: wasteType === 'INGREDIENT' ? theme.primary : theme.borderSubtle }]}
              >
                <Text style={{ fontFamily: typography.families.bodySemibold, color: wasteType === 'INGREDIENT' ? theme.primary : theme.textPrimary, fontSize: typography.sizes.xs }}>
                  Hao hụt theo Nguyên liệu
                </Text>
              </Pressable>
            </View>

            <ScrollView style={styles.wasteBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
              {wasteType === 'MENU_ITEM' ? (
                isWasteModalOpen && <WasteMenuPicker items={wasteMenuItems} selectedId={wasteMenuItemId} busy={isSubmittingWaste}
                  loading={isLoadingMenu} error={menuError} onRetry={fetchMenu}
                  onSelect={id => {
                    if (id !== wasteMenuItemId) setWasteQuantity(1);
                    setWasteMenuItemId(id);
                    setWasteError(null);
                  }} />
              ) : (
                <View style={{ gap: spacing.xs, marginBottom: spacing.md }}>
                  <Text style={{ fontFamily: typography.families.bodySemibold, color: theme.textPrimary, fontSize: typography.sizes.xs }}>Chọn nguyên liệu bị đổ vỡ/hỏng:</Text>
                  <TextInput
                    accessibilityLabel="Tìm nguyên liệu theo tên hoặc mã"
                    placeholder="Tìm theo tên hoặc mã nguyên liệu"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.wasteInput, { backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle, color: theme.textPrimary }]}
                    value={ingredientSearch}
                    onChangeText={setIngredientSearch}
                  />
                  {ingredientLoadError ? <>
                    <InlineAlert message={ingredientLoadError} />
                    <Button variant="secondary" label="Tải lại nguyên liệu" onPress={() => setIngredientReload(value => value + 1)} />
                  </> : !ingredientMatches ? (
                    <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>Đang tải nguyên liệu…</Text>
                  ) : ingredientMatches.length === 0 ? (
                    <Text style={{ color: theme.textSecondary }}>
                      {normalizedSearch ? 'Không tìm thấy nguyên liệu phù hợp.' : 'Chưa có nguyên liệu đang hoạt động.'}
                    </Text>
                  ) : (
                    <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.xs, paddingVertical: spacing.xs }}>
                      {ingredientMatches.map((ing) => {
                        const selected = wasteIngredientId === ing.id;
                        return (
                          <Pressable
                            key={ing.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            disabled={isSubmittingWaste}
                            onPress={() => {
                              if (wasteIngredientId !== ing.id) setIngredientQuantity('');
                              setWasteIngredientId(ing.id);
                              setWasteError(null);
                            }}
                            style={[styles.wasteItemCard, { borderColor: selected ? theme.primary : theme.borderSubtle, backgroundColor: selected ? theme.interactiveSecondary : theme.surfaceSunken }]}
                          >
                            <Text style={{ fontFamily: typography.families.bodySemibold, color: selected ? theme.primary : theme.textPrimary, fontSize: typography.sizes.xs }} numberOfLines={1}>
                              {ing.name}
                            </Text>
                            <Text style={{ color: theme.textSecondary, fontSize: typography.sizes.xs }}>
                              {ing.sku} · Tồn {ing.currentStock.toLocaleString('vi-VN', { maximumFractionDigits: 12 })} {ing.unit}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  )}
                  {selectedIngredient && <Text style={{ color: theme.textPrimary }}>Đã chọn {selectedIngredient.name} ({selectedIngredient.unit})</Text>}
                </View>
              )}

              {/* Số lượng */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: spacing.sm }}>
                <Text style={{ fontFamily: typography.families.bodySemibold, color: theme.textPrimary, fontSize: typography.sizes.sm }}>
                  {wasteType === 'MENU_ITEM' ? 'Số phần hao hụt' : 'Số lượng hỏng:'}
                </Text>
                {wasteType === 'INGREDIENT' ? <TextInput
                  accessibilityLabel="Số lượng nguyên liệu hao hụt"
                  keyboardType="decimal-pad"
                  placeholder={quantityUnitLabel ? `Nhập số ${quantityUnitLabel}` : 'Nhập số lượng'}
                  placeholderTextColor={theme.textSecondary}
                  editable={!isSubmittingWaste}
                  value={ingredientQuantity}
                  onChangeText={value => { setIngredientQuantity(value); setWasteError(null); }}
                  style={[styles.wasteInput, { minWidth: 90, backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle, color: theme.textPrimary }]}
                /> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Giảm số lượng" onPress={() => setWasteQuantity((q) => Math.max(1, q - 1))} style={[styles.qtyBtn, { borderColor: theme.borderSubtle }]}>
                    <Text style={{ fontSize: 16, color: theme.textPrimary }}>-</Text>
                  </Pressable>
                  <Text style={{ fontFamily: typography.families.operationalBold, color: theme.textPrimary, fontSize: typography.sizes.md, minWidth: 28, textAlign: 'center' }}>
                    {wasteQuantity}
                  </Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Tăng số lượng" onPress={() => setWasteQuantity((q) => q + 1)} style={[styles.qtyBtn, { borderColor: theme.borderSubtle }]}>
                    <Text style={{ fontSize: 16, color: theme.textPrimary }}>+</Text>
                  </Pressable>
                </View>}
              </View>

              {/* Lý do nhanh */}
              <View style={{ gap: spacing.xs, marginVertical: spacing.xs }}>
                <Text style={{ fontFamily: typography.families.bodySemibold, color: theme.textPrimary, fontSize: typography.sizes.xs }}>Lý do hao hụt:</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                  {['Cháy khét trong lúc chiên', 'Rơi vỡ khay', 'Hết hạn bảo quản', 'Khách đổi món khác'].map((r) => {
                    const sel = wasteReason === r;
                    return (
                      <Pressable
                        key={r}
                        accessibilityRole="button"
                        onPress={() => setWasteReason(r)}
                        style={[styles.reasonPill, { borderColor: sel ? theme.primary : theme.borderSubtle, backgroundColor: sel ? theme.interactiveSecondary : theme.surfaceSunken }]}
                      >
                        <Text style={{ fontSize: typography.sizes.xs, color: sel ? theme.primary : theme.textPrimary }}>{r}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Ghi chú thêm */}
              <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
                <Text style={{ fontFamily: typography.families.bodySemibold, color: theme.textPrimary, fontSize: typography.sizes.xs }}>Ghi chú thêm (tùy chọn):</Text>
                <TextInput
                  accessibilityLabel="Ghi chú thêm (tùy chọn)"
                  style={[styles.wasteInput, { backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle, color: theme.textPrimary }]}
                  placeholder="Ghi chú chi tiết cho quản lý..."
                  placeholderTextColor={theme.textSecondary}
                  value={wasteNote}
                  onChangeText={setWasteNote}
                />
              </View>
            </ScrollView>

            {wasteError && <View style={{ marginTop: spacing.xs }}><InlineAlert message={wasteError} /></View>}

            <View style={[styles.alertModalActions, width < 400 && styles.alertModalActionsNarrow]}>
              <View style={width >= 400 ? { flex: 1 } : undefined}>
                <Button variant="quiet" label="Hủy bỏ" disabled={isSubmittingWaste} onPress={() => setIsWasteModalOpen(false)} />
              </View>
              <View style={width >= 400 ? { flex: 2 } : undefined}>
                <Button
                  testID="btn-confirm-submit-waste"
                  variant="danger"
                  label="Xác nhận hao hụt"
                  icon={Trash2}
                  loading={isSubmittingWaste}
                  disabled={wasteType === 'INGREDIENT' ? !selectedIngredient : !selectedWasteMenuItem}
                  onPress={() => void handleSubmitWaste()}
                />
              </View>
            </View>
          </Surface>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { borderBottomWidth: 1, gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  headerUtility: { gap: spacing.md },
  headerUtilityWide: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  connectionGroup: { alignItems: 'flex-start', gap: spacing.xs },
  connectionLabel: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.xs },
  headerActions: { gap: spacing.sm },
  alertArea: { alignItems: 'stretch', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  centerState: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center', padding: spacing.xl },
  stateText: { fontFamily: typography.families.body, fontSize: typography.sizes.sm },
  modalBackdrop: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.md },
  soldOutModal: { maxHeight: '90%', maxWidth: 720, overflow: 'hidden', width: '100%' },
  wasteModal: { maxHeight: '96%', maxWidth: 840, overflow: 'hidden', width: '100%' },
  wasteBody: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  modalSafeArea: { flexShrink: 1 },
  modalHeader: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', gap: spacing.md, padding: spacing.lg },
  modalTitleGroup: { flex: 1, gap: spacing.xs },
  alertModalHeading: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' },
  alertModalTitleGroup: { alignItems: 'center', flexDirection: 'row', flex: 1, gap: spacing.sm, minWidth: 0 },
  alertModalTitle: { flexShrink: 1, minWidth: 0 },
  alertModalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  alertModalActionsNarrow: { flexDirection: 'column' },
  modalTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl },
  modalDescription: { fontFamily: typography.families.body, fontSize: typography.sizes.sm, lineHeight: typography.lineHeights.sm },
  modalClose: { alignItems: 'center', borderRadius: radii.sm, height: 44, justifyContent: 'center', width: 44 },
  modalAlert: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  soldOutList: { padding: spacing.lg },
  categorySection: { gap: spacing.sm, marginBottom: spacing.lg },
  categoryTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.lg },
  categoryItems: { borderRadius: radii.md, borderWidth: 1, overflow: 'hidden' },
  soldOutRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between', minHeight: 68, padding: spacing.md },
  soldOutCopy: { flex: 1, gap: spacing.xs },
  soldOutName: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  lowStockBanner: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm
  },
  lowStockBannerText: {
    flex: 1,
    fontFamily: typography.families.bodySemibold,
    fontSize: typography.sizes.xs
  },
  alertRow: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm
  },
  wasteTypeTab: {
    alignItems: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    paddingVertical: spacing.sm
  },
  wasteItemCard: {
    borderRadius: radii.sm,
    borderWidth: 1,
    maxWidth: 160,
    minWidth: 110,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm
  },
  qtyBtn: {
    alignItems: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    width: 32
  },
  reasonPill: {
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4
  },
  wasteInput: {
    borderRadius: radii.sm,
    borderWidth: 1,
    fontFamily: typography.families.body,
    fontSize: typography.sizes.xs,
    padding: spacing.sm
  }
});
