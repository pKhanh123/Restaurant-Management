import { StaffOrderPricingSnapshot } from '../orders/OrderPricingSnapshotPanel';
import React, { useEffect, useRef, useState } from 'react';
import { OrderQuantityInput } from '../../ui/OrderQuantityInput';
import { MAX_ORDER_LINE_QUANTITY } from '../../lib/orderQuantity';
import {
  ActivityIndicator,
  FlatList,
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
  CheckCircle2,
  FileText,
  LayoutGrid,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Utensils,
  X
} from 'lucide-react-native';
import { DiningTableDto, MenuItemDto, OrderDto, OrderType, VoucherValidationResultDto } from '../../api/contracts';
import { DeliveryPartnerDto, fetchSelectableDeliveryPartnersApi } from '../../api/deliveryPartners';
import { fetchCommissionAssigneesApi, type CommissionAssigneeDto } from '../../api/employeeCommissions';
import type { SelectableCustomerDto } from '../../api/customers';
import { awaitsKitchenPayment, orderWorkflowLabel } from '../../lib/orderWorkflow';
import { CashbookAccountChoice } from '../cashbook/CashbookAccountChoice';
import { PayLaterApproval } from './PayLaterApproval';
import type { PaymentMethod } from '../../api/contracts';
import { useAuth } from '../../contexts/AuthContext';
import { CartItem, useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { radii, spacing, typography } from '../../theme';
import { AppIcon, Button, EmptyState, InlineAlert, ScreenHeader, Surface } from '../../ui';
import { MenuCategoryPills } from './MenuCategoryPills';
import { MenuItemCard } from './MenuItemCard';
import { ModifierModal } from './ModifierModal';
import { StaffDepositQuote, useStaffDepositQuote } from './StaffDepositQuote';
import { ReceiptModal } from './ReceiptModal';
import { validateDeliveryDraft } from '../orders/deliveryPartnerViewModel';
import { CommissionAssigneePicker } from './CommissionAssigneePicker';
import { matchesPosMenuQuery, posWorkspaceLayout } from './posWorkspaceLayout';
import { useCartVoucher } from './useCartVoucher';
import { posCheckoutTotal } from './posTotals';
import { PosCustomerField } from './PosCustomerField';
import { PosDeliveryPane, PosOrderDetail, PosTablesPane, posTableName } from './PosWorkspacePanes';
import { useCashDocumentLinks } from '../../navigation/CashDocumentLinks';
import { canAddToVisit } from '../tables/TableVisitSummary';

type AddonDraft = { parentOrderId: number; tableSessionId: string; code: string };

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

interface CartPanelProps {
  addon?: boolean;
  cart: CartItem[];
  cartItemCount: number;
  cartSubtotal: number;
  cartVat: number;
  checkoutTotal: number;
  orderContext: string;
  customer: SelectableCustomerDto | null;
  onCustomer: (customer: SelectableCustomerDto | null) => void;
  appliedVoucher: VoucherValidationResultDto | null;
  voucherPending: boolean;
  voucherError: string | null;
  onApplyVoucher: (code: string) => void;
  onRemoveVoucher: () => void;
  onClear: () => void;
  onCheckout: () => void;
  onRemove: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  assignees: CommissionAssigneeDto[];
  onUpdateAssignee: (index: number, employeeId: number | null) => void;
  width?: number;
  backToCatalog?: () => void;
}

const CartPanel: React.FC<CartPanelProps> = ({
  addon,
  cart,
  cartItemCount,
  cartSubtotal,
  cartVat,
  checkoutTotal,
  orderContext,
  customer,
  onCustomer,
  appliedVoucher,
  voucherPending,
  voucherError,
  onApplyVoucher,
  onRemoveVoucher,
  onClear,
  onCheckout,
  onRemove,
  onUpdateQuantity,
  assignees,
  onUpdateAssignee,
  width,
  backToCatalog
}) => {
  const { theme } = useTheme();
  const [voucherInput, setVoucherInput] = useState('');
  const handleApplyVoucher = () => {
    const code = voucherInput.trim().toUpperCase();
    if (!code) return;
    onApplyVoucher(code);
    setVoucherInput('');
  };

  const checkoutButton = (
    <Button testID="btn-open-checkout" variant="primary" label="Xác nhận đơn" disabled={cart.length === 0 || voucherPending} onPress={onCheckout} />
  );
  const customerField = addon ? <Text style={{ color: theme.textSecondary }}>Khách và lượt đặt theo đơn gốc</Text> : <PosCustomerField customer={customer} onSelect={onCustomer} />;
  return (
    <Surface level="base" style={[styles.cartPanel, width ? { width, borderLeftColor: theme.borderSubtle, backgroundColor: theme.surfaceCanvas } : styles.cartPanelMobile]}>
      {backToCatalog && <View style={styles.cartBack}><Button testID="pos-return-to-menu" variant="quiet" label="Về thực đơn" onPress={backToCatalog} /></View>}
      <View testID="pos-cart-summary" style={[styles.cartHeader, { borderBottomColor: theme.borderSubtle }]}>
        <View style={styles.cartHeadingCopy}>
          <View style={styles.cartHeadingRow}>
            <AppIcon icon={ShoppingCart} color={theme.primary} size={20} />
            <Text accessibilityRole="header" style={[styles.cartTitle, { color: theme.textPrimary }]}>Giỏ hàng</Text>
          </View>
          <Text testID="pos-order-context" style={[styles.cartCount, { color: theme.textSecondary }]}>{orderContext}</Text>
          <Text style={[styles.cartCount, { color: theme.textSecondary }]}>{cartItemCount} món đã chọn</Text>
        </View>
        {cart.length > 0 && <Button variant="quiet" label="Xóa giỏ" onPress={onClear} />}
      </View>

      {width ? customerField : null}
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.cartItems}>
      {width ? null : customerField}
      {cart.length === 0 ? (
        <EmptyState title="Giỏ hàng trống" description="Chọn một món trong thực đơn để bắt đầu tạo đơn." />
      ) : <View style={styles.cartItemsContent}>{cart.map((item, index) => (
            <View key={`${item.menuItem.id}-${index}`} style={[styles.cartItem, { borderBottomColor: theme.borderSubtle }]}>
              <View style={styles.cartItemTop}>
                <View style={styles.cartItemCopy}>
                  <Text style={[styles.cartItemName, { color: theme.textPrimary }]}>{item.menuItem.name}</Text>
                  {item.selectedModifiers.map((modifier) => (
                    <Text key={`${modifier.modifierGroupId}-${modifier.optionId}`} style={[styles.cartItemMeta, { color: theme.textSecondary }]}>
                      {modifier.groupName}: {modifier.optionName}
                    </Text>
                  ))}
                  {item.notes && <Text style={[styles.cartItemMeta, { color: theme.textSecondary }]}>Ghi chú: {item.notes}</Text>}
                  <CommissionAssigneePicker lineIndex={index} value={item.commissionEmployeeId} assignees={assignees} onChange={employeeId => onUpdateAssignee(index, employeeId)} />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Xóa ${item.menuItem.name}`}
                  onPress={() => onRemove(index)}
                  style={({ pressed }) => [styles.iconAction, { backgroundColor: pressed ? theme.surfaceSunken : 'transparent' }]}
                >
                  <AppIcon icon={Trash2} color={theme.danger} size={18} />
                </Pressable>
              </View>
              <View style={styles.cartItemBottom}>
                <View style={styles.quantityControls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Giảm số lượng ${item.menuItem.name}`}
                    onPress={() => onUpdateQuantity(index, item.quantity - 1)}
                    style={({ pressed }) => [styles.quantityButton, { backgroundColor: pressed ? theme.surfaceSunken : theme.interactiveQuiet, borderColor: theme.borderSubtle }]}
                  >
                    <AppIcon icon={Minus} color={theme.textPrimary} size={16} />
                  </Pressable>
                  <OrderQuantityInput quantity={item.quantity} onChange={value => onUpdateQuantity(index, value)} label={`Số lượng ${item.menuItem.name}`} testID={`pos-quantity-${index}`} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Tăng số lượng ${item.menuItem.name}`}
                    onPress={() => onUpdateQuantity(index, Math.min(MAX_ORDER_LINE_QUANTITY, item.quantity + 1))}
                    style={({ pressed }) => [styles.quantityButton, { backgroundColor: pressed ? theme.surfaceSunken : theme.interactiveQuiet, borderColor: theme.borderSubtle }]}
                  >
                    <AppIcon icon={Plus} color={theme.textPrimary} size={16} />
                  </Pressable>
                </View>
                <Text style={[styles.cartItemPrice, { color: theme.textPrimary }]}>{formatVND(item.subtotal)}</Text>
              </View>
            </View>
      ))}</View>}

      {cart.length > 0 && <View style={[styles.cartTotals, { borderTopColor: theme.borderSubtle }]}>
        {/* Voucher Section */}
        {appliedVoucher ? (
          <View style={[styles.posVoucherBadge, { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: typography.families.operationalBold, fontSize: typography.sizes.sm, color: theme.primary }}>
                🎟️ {appliedVoucher.code} (-{formatVND(appliedVoucher.discountAmount)})
              </Text>
              <Text style={{ fontFamily: typography.families.body, fontSize: typography.sizes.xs, color: theme.textSecondary }}>
                {appliedVoucher.title}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gỡ voucher"
              onPress={onRemoveVoucher}
              style={styles.posVoucherRemoveBtn}
            >
              <AppIcon icon={X} color={theme.danger} size={16} />
            </Pressable>
          </View>
        ) : voucherPending ? (
          <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>Đang kiểm tra voucher...</Text>
        ) : (
          <View style={styles.posVoucherInputRow}>
            <TextInput
              style={[
                styles.posVoucherInput,
                {
                  backgroundColor: theme.surfaceSunken,
                  borderColor: voucherError ? theme.danger : theme.borderSubtle,
                  color: theme.textPrimary
                }
              ]}
              accessibilityLabel="Mã voucher"
              placeholder="Mã voucher (VD: CRISPY10)"
              placeholderTextColor={theme.textSecondary}
              value={voucherInput}
              onChangeText={(t: string) => {
                setVoucherInput(t.toUpperCase());
              }}
              autoCapitalize="characters"
            />
            <Button
              variant="secondary"
              label="Áp dụng"
              disabled={!voucherInput.trim() || cart.length === 0}
              onPress={handleApplyVoucher}
            />
          </View>
        )}
        {voucherError && (
          <Text style={{ fontFamily: typography.families.body, fontSize: typography.sizes.xs, color: theme.danger }}>
            ⚠️ {voucherError}
          </Text>
        )}

        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>Cộng tiền món</Text>
          <Text style={[styles.totalValue, { color: theme.textPrimary }]}>{formatVND(cartSubtotal)}</Text>
        </View>
        <Text style={{ color: theme.textSecondary, fontSize: 12 }}>Đã gồm tùy chọn món. Giá theo khách hàng và hiệu lực mã sẽ được kiểm tra khi tạo đơn.</Text>
        {appliedVoucher && (
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: theme.success }]}>
              Giảm giá ({appliedVoucher.code})
            </Text>
            <Text style={[styles.totalValue, { color: theme.success }]}>
              - {formatVND(appliedVoucher.discountAmount)}
            </Text>
          </View>
        )}
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>VAT 8%</Text>
          <Text style={[styles.totalValue, { color: theme.textPrimary }]}>
            {voucherPending ? 'Đang tính...' : formatVND(appliedVoucher ? appliedVoucher.vatAmount : cartVat)}
          </Text>
        </View>
      </View>}
      </ScrollView>
      <View style={[styles.mobileCartFooter, { borderTopColor: theme.borderSubtle }]}>
        <View style={styles.grandTotalRow}>
          <Text style={[styles.grandTotalLabel, { color: theme.textPrimary }]}>Tổng thanh toán</Text>
          <Text testID="pos-cart-total" accessibilityLiveRegion="polite" style={[styles.grandTotalValue, { color: theme.primary }]}>
            {voucherPending ? 'Đang tính...' : formatVND(checkoutTotal)}
          </Text>
        </View>
        {checkoutButton}
      </View>
    </Surface>
  );
};

const workspaceTabs = [
  { id: 'floor', label: 'Sơ đồ bàn', icon: LayoutGrid },
  { id: 'menu', label: 'Thực đơn', icon: Utensils },
  { id: 'delivery', label: 'Đơn giao', icon: Truck }
] as const;

const orderTypeNames: Record<OrderType, string> = { DINE_IN: 'Tại bàn', TAKE_AWAY: 'Mang đi', DELIVERY: 'Giao hàng' };

export const POSScreen: React.FC = () => {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { showToast } = useToast();
  const { width, height } = useWindowDimensions();
  const [workspaceWidth, setWorkspaceWidth] = useState<number | null>(null);
  const { split: isSplitLayout, menuColumns, cartWidth } = posWorkspaceLayout(workspaceWidth ?? width);
  const compactHeight = !isSplitLayout && height < 550;
  const [menuQuery, setMenuQuery] = useState('');
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<typeof workspaceTabs[number]['id']>('menu');
  const [floorArea, setFloorArea] = useState('all');
  const [floorStatus, setFloorStatus] = useState<'all' | 'AVAILABLE' | 'OCCUPIED' | 'cleaning'>('all');
  const [viewedOrder, setViewedOrder] = useState<{ id: number; type: OrderType } | null>(null);
  const [draftChange, setDraftChange] = useState<{ type: OrderType; table?: DiningTableDto; addon?: AddonDraft } | null>(null);
  const [addon, setAddon] = useState<AddonDraft | null>(null);
  const { target } = useCashDocumentLinks();
  const handledAddonTarget = useRef<number | null>(null);
  const {
    categories,
    allMenuItems,
    filteredMenuItems,
    selectedCategoryId,
    selectCategory,
    isLoadingMenu,
    menuError,
    fetchMenu,
    selectedMenuItemForModal,
    isModifierModalOpen,
    openModifierModal,
    closeModifierModal,
    cart,
    cartSubtotal,
    cartVat,
    cartItemCount,
    cartTotal,
    addToCart,
    updateCartQuantity,
    updateCartCommissionEmployee,
    removeFromCart,
    clearCart,
    tables, fetchTables, isLoadingTables,
    createOrder, payOrder, latestOrderFulfillmentChange
  } = useRestaurant();

  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [selectedReservationId, setSelectedReservationId] = useState<number | null>(null);
  const { appliedVoucher, pending: voucherPending, error: voucherError, apply: applyVoucher, clear: clearVoucher } = useCartVoucher(cartSubtotal, cart.length > 0);
  const [deliveryPartners, setDeliveryPartners] = useState<DeliveryPartnerDto[]>([]);
  const [selectedDeliveryPartnerId, setSelectedDeliveryPartnerId] = useState<number | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFeeText, setDeliveryFeeText] = useState('0');
  const [selectedCustomer, setSelectedCustomer] = useState<SelectableCustomerDto | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successOrderCode, setSuccessOrderCode] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<OrderDto | null>(null);
  const [createdFulfillmentStale, setCreatedFulfillmentStale] = useState(false);
  const [collectionMethod, setCollectionMethod] = useState<PaymentMethod>('CASH');
  const [collectionAccountId, setCollectionAccountId] = useState<number | null>(null);
  const [isCollecting, setIsCollecting] = useState(false);
  const deposit = useStaffDepositQuote(token, createdOrder, isConfirmModalOpen && createdOrder?.paymentStatus === 'UNPAID');
  const depositOnly = deposit.quote?.amountDue === 0;
  const fulfillmentStale = createdFulfillmentStale || !!(createdOrder && latestOrderFulfillmentChange?.orderIds.includes(createdOrder.id));

  useEffect(() => {
    if (createdOrder && latestOrderFulfillmentChange?.orderIds.includes(createdOrder.id)) setCreatedFulfillmentStale(true);
  }, [createdOrder, latestOrderFulfillmentChange]);

  const collectCreatedOrder = async () => {
    if (!createdOrder || createdOrder.paymentStatus !== 'UNPAID' || fulfillmentStale || isCollecting || (deposit.required && !deposit.quote)) return;
    setIsCollecting(true); setSubmitError(null);
    try {
      const result = await payOrder(createdOrder.id, depositOnly ? undefined : collectionMethod, depositOnly ? undefined : collectionAccountId, deposit.quote ?? undefined, createdOrder.finalAmount);
      if (!result.success || !result.order) {
        if (deposit.required) deposit.invalidate();
        setSubmitError(result.error || 'Không thể ghi nhận thanh toán.');
        return;
      }
      setCreatedOrder(deposit.quote ? { ...result.order, receiptPayment: {
        depositApplied: deposit.quote.appliedDeposit, directReceived: deposit.quote.amountDue
      } } : result.order);
    } catch (error) {
      if (deposit.required) deposit.invalidate();
      setSubmitError(error instanceof Error ? error.message : 'Không thể ghi nhận thanh toán.');
    } finally { setIsCollecting(false); }
  };
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  useEffect(() => { if (fulfillmentStale) setIsReceiptModalOpen(false); }, [fulfillmentStale]);
  const [commissionAssignees, setCommissionAssignees] = useState<CommissionAssigneeDto[]>([]);
  const [safeDefaultCommissionEmployeeId, setSafeDefaultCommissionEmployeeId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetchCommissionAssigneesApi(token, 1).then(result => {
      if (!active) return;
      setCommissionAssignees(result.assignees);
      setSafeDefaultCommissionEmployeeId(result.safeDefaultEmployeeId);
    }).catch(() => {
      if (!active) return;
      setCommissionAssignees([]);
      setSafeDefaultCommissionEmployeeId(null);
    });
    return () => { active = false; };
  }, [token]);

  const handleCardPress = (item: MenuItemDto) => {
    if (item.modifierGroups && item.modifierGroups.length > 0) {
      openModifierModal(item);
    } else {
      addToCart(item, 1, [], undefined, safeDefaultCommissionEmployeeId);
      showToast({
        type: 'success',
        message: `Đã thêm "${item.name}" vào giỏ hàng`
      });
    }
  };

  const selectableTables = tables.filter(table => table.isActive !== false && table.status !== 'NEED_CLEANING' && table.status !== 'DIRTY');
  const selectedTable = selectableTables.find(table => table.id === selectedTableId);
  const selectableVisits = selectedTable?.reservations ?? [];
  const orderContext = orderType === 'DINE_IN'
    ? selectedTable ? `${addon ? 'Gọi thêm · ' : 'Tại bàn · '}${posTableName(selectedTable)}${addon ? ' · ' + addon.code : ''}` : 'Tại bàn · Chưa chọn bàn'
    : orderTypeNames[orderType];
  const deliveryFee = Number(deliveryFeeText || 0);
  const checkoutTotal = posCheckoutTotal(cartTotal, appliedVoucher, orderType, deliveryFee);

  useEffect(() => {
    if (!isConfirmModalOpen || orderType !== 'DELIVERY') return;
    void fetchSelectableDeliveryPartnersApi(token).then(setDeliveryPartners).catch(error => setSubmitError(error.message || 'Không thể tải đối tác giao hàng.'));
  }, [isConfirmModalOpen, orderType, token]);

  const selectCustomer = (customer: SelectableCustomerDto | null) => {
    setSelectedReservationId(null);
    setSelectedCustomer(customer);
  };

  const changeDraftContext = (type: OrderType, table?: DiningTableDto, nextAddon?: AddonDraft) => {
    setAddon(nextAddon ?? null);
    if (nextAddon) { setSelectedCustomer(null); clearVoucher(); }
    setOrderType(type);
    setSelectedTableId(table?.id ?? null);
    setSelectedReservationId(null);
    setSubmitError(null);
    setDraftChange(null);
    setViewedOrder(null);
    setWorkspaceTab('menu');
  };

  const openDraftContext = (type: OrderType, table?: DiningTableDto) => {
    if (!addon && type === orderType && (table?.id ?? null) === selectedTableId) {
      setViewedOrder(null);
      setWorkspaceTab('menu');
      return;
    }
    if ((cart.length || selectedCustomer || selectedReservationId || deliveryAddress.trim()) &&
      (orderType !== 'DINE_IN' || selectedTableId !== null || type !== 'DINE_IN')) {
      setDraftChange({ type, table });
      return;
    }
    changeDraftContext(type, table);
  };

  const openAddon = (table: DiningTableDto, orderId: number) => {
    const parent = table.visitOrders?.find(order => order.id === orderId);
    if (!parent || !canAddToVisit(table, parent)) {
      showToast({ type: 'error', message: 'Lượt dùng bàn đã thay đổi. Tải lại bàn trước khi gọi thêm.' });
      return;
    }
    const nextAddon = { parentOrderId: parent.id, tableSessionId: table.currentSessionId!, code: parent.code };
    if (cart.length || selectedCustomer || appliedVoucher) setDraftChange({ type: 'DINE_IN', table, addon: nextAddon });
    else changeDraftContext('DINE_IN', table, nextAddon);
    setShowMobileCart(false);
  };

  useEffect(() => {
    if (target?.kind !== 'tableAddon' || handledAddonTarget.current === target.serial || isLoadingTables) return;
    const table = tables.find(value => value.visitOrders?.some(order => order.id === target.id));
    if (!table) {
      handledAddonTarget.current = target.serial;
      showToast({ type: 'error', message: 'Không tìm thấy đơn trong lượt dùng bàn hiện tại. Mở lại sơ đồ bàn.' });
      return;
    }
    handledAddonTarget.current = target.serial;
    openAddon(table, target.id);
    // A navigation intent is consumed once; edits to the draft must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, tables, isLoadingTables]);

  const openTable = (table: DiningTableDto) => {
    const orderId = table.currentOrderId ?? table.orders?.[0]?.id ?? table.visitOrders?.at(-1)?.id;
    if (table.status === 'OCCUPIED' && orderId) setViewedOrder({ id: orderId, type: 'DINE_IN' });
    else if (table.status === 'AVAILABLE') openDraftContext('DINE_IN', table);
  };

  const handleOpenConfirmModal = () => {
    if (cart.length === 0 || voucherPending) return;
    setSubmitError(null);
    setSuccessOrderCode(null);
    if (orderType === 'DINE_IN' && selectedTableId === null) {
      setSelectedTableId(selectableTables.find(table => table.status === 'AVAILABLE')?.id ?? null);
    }
    setIsConfirmModalOpen(true);
  };

  const handleConfirmOrder = async () => {
    if (cart.length === 0 || voucherPending) {
      setSubmitError('Vui lòng chờ tính lại voucher trước khi xác nhận đơn.');
      return;
    }
    if (orderType === 'DINE_IN' && !selectedTable) {
      setSubmitError('Vui lòng chọn bàn ăn cho đơn phục vụ tại chỗ.');
      return;
    }
    if (orderType === 'DINE_IN' && selectedReservationId && !selectableVisits.some(visit => visit.id === selectedReservationId)) {
      setSubmitError('Lượt đặt đã thay đổi. Chọn lại bàn và lượt đặt trước khi tạo đơn.');
      return;
    }
    if (orderType === 'DELIVERY') {
      const deliveryError = validateDeliveryDraft({ partnerId: selectedDeliveryPartnerId, address: deliveryAddress, fee: deliveryFee });
      if (deliveryError) { setSubmitError(deliveryError); return; }
    }

    setIsSubmitting(true);
    setSubmitError(null);
    const result = await createOrder({
      parentOrderId: addon?.parentOrderId,
      tableSessionId: addon?.tableSessionId,
      orderType,
      tableId: orderType === 'DINE_IN' ? selectedTableId : undefined,
      reservationId: orderType === 'DINE_IN' ? selectedReservationId ?? undefined : undefined,
      customerId: addon ? undefined : selectedCustomer?.id,
      voucherCode: appliedVoucher?.code,
      deliveryPartnerId: orderType === 'DELIVERY' ? selectedDeliveryPartnerId ?? undefined : undefined,
      deliveryAddress: orderType === 'DELIVERY' ? deliveryAddress.trim() : undefined,
      deliveryFee: orderType === 'DELIVERY' ? deliveryFee : undefined
    });
    setIsSubmitting(false);

    if (result.success && result.order) {
      setCollectionMethod('CASH');
      setCollectionAccountId(null);
      setSuccessOrderCode(result.order.code);
      setCreatedOrder(result.order);
      setCreatedFulfillmentStale(false);
      clearVoucher();
      setSelectedCustomer(null);
      showToast({
        type: 'success',
        title: 'Tạo đơn thành công! 🎉',
        message: orderWorkflowLabel(result.order.status, result.order.paymentStatus, result.order.payLaterAuthorized, result.order.orderType !== 'DELIVERY')
      });
    } else {
      setSubmitError(result.error || 'Gửi đơn thất bại. Vui lòng thử lại.');
      showToast({
        type: 'error',
        title: 'Không thể tạo đơn',
        message: result.error || 'Vui lòng thử lại.'
      });
    }
  };

  const handleCloseConfirmModal = () => {
    if (isSubmitting || isCollecting) return;
    setIsConfirmModalOpen(false);
    setSuccessOrderCode(null);
    setSubmitError(null);
    if (successOrderCode) {
      setAddon(null);
      setOrderType('DINE_IN');
      setSelectedTableId(null);
      setSelectedReservationId(null);
      setSelectedDeliveryPartnerId(null);
      setDeliveryAddress('');
      setDeliveryFeeText('0');
    }
  };

  const isMobileBasket = !isSplitLayout && (showMobileCart || viewedOrder !== null);
  const visibleItems = filteredMenuItems.filter(item => matchesPosMenuQuery(item.name, menuQuery));
  const quantities = new Map<number, number>();
  for (const line of cart) quantities.set(line.menuItem.id, (quantities.get(line.menuItem.id) ?? 0) + line.quantity);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.surfaceCanvas }]}>
      <View style={styles.workspace} onLayout={event => setWorkspaceWidth(event.nativeEvent.layout.width)}>
        <View style={[styles.catalogPane, { backgroundColor: theme.surfaceBase }, isMobileBasket && styles.hidden]}>
          <View accessibilityRole="tablist" accessibilityLabel="Không gian bán hàng" style={[styles.workspaceTabs, { borderBottomColor: theme.borderSubtle }]}>
            {workspaceTabs.map(tab => {
              const selected = workspaceTab === tab.id;
              return <Pressable key={tab.id} testID={`pos-workspace-${tab.id}`} accessibilityRole="tab" aria-selected={selected} accessibilityState={{ selected }}
                onPress={() => { setWorkspaceTab(tab.id); if (tab.id === 'menu') setViewedOrder(null); }}
                style={({ pressed }) => [styles.workspaceTab, !isSplitLayout && styles.workspaceTabCompact, { backgroundColor: selected || pressed ? theme.interactiveSecondary : theme.surfaceBase }]}>
                <AppIcon icon={tab.icon} size={16} color={selected ? theme.primary : theme.textSecondary} />
                <Text numberOfLines={1} style={[styles.workspaceTabLabel, { color: selected ? theme.primary : theme.textPrimary }]}>{tab.label}</Text>
              </Pressable>;
            })}
          </View>
          {workspaceTab === 'floor' && <PosTablesPane tables={tables} loading={isLoadingTables} area={floorArea} status={floorStatus}
            selectedId={orderType === 'DINE_IN' ? selectedTableId : null} onArea={setFloorArea} onStatus={setFloorStatus}
            onTable={openTable} onTakeaway={() => openDraftContext('TAKE_AWAY')} onDelivery={() => openDraftContext('DELIVERY')}
            onRefresh={() => void fetchTables()} />}
          {workspaceTab === 'delivery' && <PosDeliveryPane selectedId={viewedOrder?.type === 'DELIVERY' ? viewedOrder.id : null}
            newOrderId={createdOrder?.orderType === 'DELIVERY' ? createdOrder.id : undefined} onSelect={id => setViewedOrder({ id, type: 'DELIVERY' })}
            onCreate={() => openDraftContext('DELIVERY')} />}
          {workspaceTab === 'menu' && <View testID="pos-catalog-pane" style={styles.catalogPane}>
          <View style={[styles.catalogHeader, compactHeight && styles.catalogHeaderCompact]}>
            {!compactHeight && <ScreenHeader title="Thực đơn" />}
            <View style={[styles.menuSearch, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceCanvas }]}>
              <AppIcon icon={Search} size={18} color={theme.textSecondary} />
              <TextInput
                testID="pos-menu-search"
                accessibilityLabel="Tìm món theo tên"
                placeholder="Tìm món theo tên"
                placeholderTextColor={theme.textSecondary}
                value={menuQuery}
                onChangeText={setMenuQuery}
                style={[styles.menuSearchInput, { color: theme.textPrimary }]}
                returnKeyType="search"
              />
              {menuQuery.length > 0 && (
                <Pressable accessibilityRole="button" accessibilityLabel="Xóa từ khóa tìm món" onPress={() => setMenuQuery('')} style={styles.iconAction}>
                  <AppIcon icon={X} size={18} color={theme.textSecondary} />
                </Pressable>
              )}
            </View>
          </View>

          <MenuCategoryPills compact categories={categories} selectedCategoryId={selectedCategoryId} onSelectCategory={selectCategory} totalItemCount={allMenuItems.length} />

          {isLoadingMenu ? (
            <View style={styles.centerContainer}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text style={[styles.loadingText, { color: theme.textSecondary }]}>Đang tải thực đơn...</Text>
            </View>
          ) : menuError ? (
            <View style={styles.centerContainer}>
              <InlineAlert title="Không thể tải thực đơn" message={menuError} />
              <Button variant="secondary" label="Thử lại" onPress={() => void fetchMenu()} />
            </View>
          ) : visibleItems.length === 0 ? (
            <EmptyState title="Không có món phù hợp" description={menuQuery.trim() ? 'Thử từ khóa khác hoặc chọn danh mục khác.' : 'Chọn danh mục khác để xem món.'} />
          ) : (
            <FlatList
              key={menuColumns}
              data={visibleItems}
              keyExtractor={(item) => item.id.toString()}
              numColumns={menuColumns}
              style={styles.cartItems}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.listContent}
              columnWrapperStyle={menuColumns > 1 ? styles.menuRow : undefined}
              renderItem={({ item }) => <MenuItemCard item={item} variant="compact" selectedQuantity={quantities.get(item.id)} onPress={handleCardPress} />}
            />
          )}
          </View>}
        </View>

        {viewedOrder && <PosOrderDetail key={viewedOrder.id} id={viewedOrder.id} width={isSplitLayout ? cartWidth : undefined}
          onAddon={openAddon} onSelect={id => setViewedOrder({ id, type: 'DINE_IN' })}
          onBack={() => { setViewedOrder(null); if (!isSplitLayout) setShowMobileCart(true); }}
          onFulfillmentChanged={type => setViewedOrder(current => current?.id === viewedOrder.id ? { ...current, type } : current)} />}
        {!viewedOrder && (isSplitLayout || isMobileBasket) && (
          <CartPanel
            addon={!!addon}
            width={isSplitLayout ? cartWidth : undefined}
            backToCatalog={isMobileBasket ? () => setShowMobileCart(false) : undefined}
            cart={cart}
            cartItemCount={cartItemCount}
            cartSubtotal={cartSubtotal}
            cartVat={cartVat}
            checkoutTotal={checkoutTotal}
            orderContext={orderContext}
            customer={selectedCustomer}
            onCustomer={selectCustomer}
            appliedVoucher={appliedVoucher}
            voucherPending={voucherPending}
            voucherError={voucherError}
            onApplyVoucher={applyVoucher}
            onRemoveVoucher={clearVoucher}
            onClear={() => {
              clearCart();
              clearVoucher();
            }}
            onCheckout={handleOpenConfirmModal}
            onRemove={removeFromCart}
            onUpdateQuantity={updateCartQuantity}
            assignees={commissionAssignees}
            onUpdateAssignee={updateCartCommissionEmployee}
          />
        )}
      </View>

      {!isSplitLayout && !isMobileBasket && (
        <Surface level="base" style={[styles.mobileCartSummary, { borderTopColor: theme.borderSubtle }]}>
          <View testID="pos-cart-summary" style={styles.mobileCartSummaryCopy}>
            <Text style={[styles.mobileCartLabel, { color: theme.textPrimary }]}>Giỏ hàng · {cartItemCount} món</Text>
            <Text testID="pos-order-context" style={[styles.cartCount, { color: theme.textSecondary }]}>{orderContext}</Text>
            <Text testID="pos-cart-total" accessibilityLiveRegion="polite" style={[styles.mobileCartTotal, { color: theme.textPrimary }]}>
              {voucherPending ? 'Đang tính...' : formatVND(checkoutTotal)}
            </Text>
          </View>
          <Button testID="pos-open-mobile-cart" variant={cartItemCount > 0 ? 'primary' : 'secondary'} label="Xem giỏ" onPress={() => setShowMobileCart(true)} />
          {cartItemCount > 0 && <Button testID="btn-open-checkout" variant="secondary" label="Xác nhận" disabled={voucherPending} onPress={handleOpenConfirmModal} />}
        </Surface>
      )}
      {draftChange && <Modal visible transparent animationType="fade" onRequestClose={() => setDraftChange(null)}>
        <View style={[styles.modalBackdrop, styles.modalBackdropCentered, { backgroundColor: theme.overlay }]}>
          <Surface level="raised" style={[styles.checkoutModal, styles.checkoutModalWide]}>
            <View style={styles.checkoutBody}>
              <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.textPrimary }]}>Đổi thông tin đơn nháp?</Text>
              <Text style={{ color: theme.textSecondary }}>{draftChange.addon ? `Dùng các món trong giỏ cho đơn bổ sung của ${draftChange.addon.code}. Khách và lượt đặt theo đơn gốc; gỡ voucher để tính lại.` : `Giữ các món và khách đã chọn, rồi đổi đơn sang ${draftChange.table ? posTableName(draftChange.table) : orderTypeNames[draftChange.type].toLocaleLowerCase('vi-VN')}.`}</Text>
              <View style={styles.successActionsRow}>
                <Button label="Bỏ qua" variant="secondary" onPress={() => setDraftChange(null)} />
                <Button label="Đổi đơn nháp" onPress={() => changeDraftContext(draftChange.type, draftChange.table, draftChange.addon)} />
              </View>
            </View>
          </Surface>
        </View>
      </Modal>}
      <Modal visible={isConfirmModalOpen} transparent animationType="slide" onRequestClose={handleCloseConfirmModal}>
        <View style={[styles.modalBackdrop, isSplitLayout && styles.modalBackdropCentered, { backgroundColor: theme.overlay }]}>
          <Surface level="raised" style={[styles.checkoutModal, isSplitLayout && styles.checkoutModalWide]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.borderSubtle }]}>
              <View style={styles.modalHeadingCopy}>
                <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.textPrimary }]}>Xác nhận đơn</Text>
                <Text testID="pos-checkout-total" style={[styles.modalSubtitle, { color: theme.textSecondary }]}>{cartItemCount} món · {voucherPending ? 'Đang tính...' : formatVND(checkoutTotal)}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng xác nhận đơn"
                onPress={handleCloseConfirmModal}
                style={({ pressed }) => [styles.modalClose, { backgroundColor: pressed ? theme.surfaceSunken : theme.interactiveQuiet }]}
              >
                <AppIcon icon={X} color={theme.textPrimary} size={20} />
              </Pressable>
            </View>

            {successOrderCode ? (
              <ScrollView contentContainerStyle={styles.successPanel} keyboardShouldPersistTaps="handled">
                <AppIcon icon={CheckCircle2} color={theme.success} size={40} />
                <Text style={[styles.successTitle, { color: theme.textPrimary }]}>Đã tạo đơn {successOrderCode}</Text>
                {createdOrder && <Text testID="pos-created-order-status" style={[styles.successDescription, { color: theme.textSecondary }]}>{orderWorkflowLabel(createdOrder.status, createdOrder.paymentStatus, createdOrder.payLaterAuthorized, createdOrder.orderType !== 'DELIVERY')}</Text>}
                {createdOrder && awaitsKitchenPayment(createdOrder) && <InlineAlert tone="info" message="Đơn đã lưu, chưa gửi bếp. Xác nhận đã nhận đủ tiền bên dưới để tự gửi bếp. Nếu khách trả sau, cần Admin duyệt." />}
                {submitError && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{submitError}</Text>}
                {fulfillmentStale && <InlineAlert tone="warning" message="Đơn đã đổi hình thức phục vụ. Mở chi tiết để xem thông tin mới nhất." />}
                {createdOrder && !fulfillmentStale && <StaffOrderPricingSnapshot key={createdOrder.id} orderId={createdOrder.id} token={token} />}
            {!fulfillmentStale && createdOrder?.paymentStatus === 'UNPAID' && createdOrder.orderType !== 'DELIVERY' && <View style={{ gap: 8 }}>
                  <StaffDepositQuote state={deposit} busy={isCollecting} />
                  {(!deposit.required || (deposit.quote && !depositOnly)) && <>
                  <Text style={{ color: theme.textPrimary }}>Chỉ xác nhận khi đã nhận đủ số tiền cần thu.</Text>
                  <View accessibilityRole="radiogroup" style={styles.successActionsRow}>
                    {(['CASH', 'BANK_TRANSFER', 'E_WALLET'] as const).map(method => <Pressable key={method} accessibilityRole="radio" accessibilityState={{ checked: collectionMethod === method, disabled: isCollecting }} disabled={isCollecting} onPress={() => { setCollectionMethod(method); setCollectionAccountId(null); }}>
                      <Text style={{ color: collectionMethod === method ? theme.primary : theme.textSecondary }}>{method === 'CASH' ? 'Tiền mặt' : method === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Ví điện tử'}</Text>
                    </Pressable>)}
                  </View>
                  <CashbookAccountChoice token={token} paymentMethod={collectionMethod} value={collectionAccountId} onChange={setCollectionAccountId} />
                  </>}
                  <Button testID="pos-collect-created-order" label={awaitsKitchenPayment(createdOrder) ? depositOnly ? 'Áp cọc và gửi bếp' : 'Xác nhận thu tiền và gửi bếp' : depositOnly ? 'Xác nhận áp cọc' : 'Xác nhận đã nhận tiền'} loading={isCollecting}
                    disabled={deposit.required && !deposit.quote} onPress={() => void collectCreatedOrder()} />
                  <PayLaterApproval key={createdOrder.id} order={createdOrder} disabled={isCollecting} onApproved={() => setCreatedOrder(order => order ? { ...order, payLaterAuthorized: true } : order)} />
                </View>}
                <Text style={[styles.successDescription, { color: theme.textSecondary }]}>Bạn có thể xem hóa đơn hoặc hoàn tất để tạo đơn mới.</Text>
                <View style={styles.successActionsRow}>
                  <Button testID="btn-view-receipt" variant="primary" label="Xem hóa đơn" icon={FileText} disabled={fulfillmentStale} onPress={() => setIsReceiptModalOpen(true)} />
                  {createdOrder && <Button testID="pos-open-created-order" variant="secondary" label="Xem chi tiết đơn" disabled={isCollecting} onPress={() => {
                    handleCloseConfirmModal();
                    setViewedOrder({ id: createdOrder.id, type: createdOrder.orderType });
                  }} />}
                  <Button testID="btn-done-order" variant="secondary" label="Hoàn tất" onPress={handleCloseConfirmModal} />
                </View>
              </ScrollView>
            ) : (
              <ScrollView contentContainerStyle={styles.checkoutBody} keyboardShouldPersistTaps="handled">
                <View style={styles.checkoutSection}>
                  <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Hình thức phục vụ</Text>
                  {addon && <InlineAlert tone="info" message={`Đơn bổ sung của ${addon.code}. Chỉ món trong giỏ được gửi bếp. Đơn mới chưa thanh toán, thu riêng sau khi tạo.`} />}
                  <View style={styles.orderTypeRow}>
                    <Pressable
                      testID="btn-dinein"
                      disabled={!!addon}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: orderType === 'DINE_IN' }}
                      onPress={() => { setSelectedReservationId(null); setOrderType('DINE_IN'); setSubmitError(null); }}
                      style={({ pressed }) => [
                        styles.typeButton,
                        { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: theme.borderSubtle },
                        orderType === 'DINE_IN' && { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }
                      ]}
                    >
                      <AppIcon icon={Utensils} color={orderType === 'DINE_IN' ? theme.primary : theme.textSecondary} />
                      <Text style={[styles.typeButtonText, { color: orderType === 'DINE_IN' ? theme.primary : theme.textPrimary }]}>Tại bàn</Text>
                    </Pressable>
                    <Pressable
                      testID="btn-delivery"
                      disabled={!!addon}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: orderType === 'DELIVERY' }}
                      onPress={() => { setSelectedReservationId(null); setOrderType('DELIVERY'); setSubmitError(null); }}
                      style={({ pressed }) => [
                        styles.typeButton,
                        { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: theme.borderSubtle },
                        orderType === 'DELIVERY' && { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }
                      ]}
                    >
                      <AppIcon icon={Truck} color={orderType === 'DELIVERY' ? theme.primary : theme.textSecondary} />
                      <Text style={[styles.typeButtonText, { color: orderType === 'DELIVERY' ? theme.primary : theme.textPrimary }]}>Giao hàng</Text>
                    </Pressable>
                    <Pressable
                      testID="btn-takeaway"
                      disabled={!!addon}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: orderType === 'TAKE_AWAY' }}
                      onPress={() => { setSelectedReservationId(null); setOrderType('TAKE_AWAY'); setSubmitError(null); }}
                      style={({ pressed }) => [
                        styles.typeButton,
                        { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: theme.borderSubtle },
                        orderType === 'TAKE_AWAY' && { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }
                      ]}
                    >
                      <AppIcon icon={ShoppingBag} color={orderType === 'TAKE_AWAY' ? theme.primary : theme.textSecondary} />
                      <Text style={[styles.typeButtonText, { color: orderType === 'TAKE_AWAY' ? theme.primary : theme.textPrimary }]}>Mang đi</Text>
                    </Pressable>
                  </View>
                </View>

                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Khách hàng · {addon ? 'Theo đơn gốc' : selectedCustomer?.name ?? 'Khách lẻ'}</Text>

                {orderType === 'DINE_IN' && (
                  <View style={styles.checkoutSection}>
                    <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Chọn bàn ({selectableTables.length} bàn)</Text>
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled showsVerticalScrollIndicator={true}>
                      <View style={styles.tableGrid}>
                        {selectableTables.filter(table => !addon || table.id === selectedTableId).map((table) => {
                          const isSelected = selectedTableId === table.id;
                          return (
                            <Pressable
                              testID={`pos-table-option-${table.tableNumber}`}
                              key={table.id}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: isSelected }}
                              onPress={() => { setSelectedReservationId(null); setSelectedTableId(table.id); setSubmitError(null); }}
                              style={({ pressed }) => [
                                styles.tableButton,
                                { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: theme.borderSubtle },
                                isSelected && { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }
                              ]}
                            >
                              <Text style={[styles.tableNumber, { color: isSelected ? theme.primary : theme.textPrimary }]}>{posTableName(table)}</Text>
                              <Text style={[styles.tableStatus, { color: theme.textSecondary }]}>{table.status === 'OCCUPIED' ? 'Đang phục vụ' : 'Sẵn sàng'}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </ScrollView>
                    {!addon && selectableVisits.length > 0 && <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
                      <Text style={{ color: theme.textSecondary }}>Chỉ chọn lượt đặt nếu đơn này thuộc đúng khách tại bàn.</Text>
                      <Pressable testID="pos-booking-none" accessibilityRole="radio" aria-checked={selectedReservationId === null} accessibilityState={{ checked: selectedReservationId === null }}
                        onPress={() => setSelectedReservationId(null)}><Text style={{ color: selectedReservationId === null ? theme.primary : theme.textSecondary }}>Không gắn lượt đặt</Text></Pressable>
                      {selectableVisits.map(visit => <Pressable key={visit.id} testID={`pos-booking-option-${visit.id}`}
                        accessibilityRole="radio" aria-checked={selectedReservationId === visit.id} accessibilityState={{ checked: selectedReservationId === visit.id }}
                        onPress={() => { setSelectedReservationId(visit.id); setSubmitError(null); }}>
                        <Text style={{ color: selectedReservationId === visit.id ? theme.primary : theme.textSecondary }}>
                          Dùng lượt đặt {visit.code}{visit.contactName ? ' · ' + visit.contactName : ''}
                        </Text>
                      </Pressable>)}
                    </View>}
                    {selectableTables.length === 0 && <InlineAlert message="Hiện không có bàn sẵn sàng nhận đơn." tone="warning" />}
                  </View>
                )}

                {orderType === 'DELIVERY' && (
                  <View style={styles.checkoutSection}>
                    <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Thông tin giao hàng</Text>
                    <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled showsVerticalScrollIndicator={true}>
                      <View style={styles.tableGrid}>
                        {deliveryPartners.map(partner => <Pressable key={partner.id} accessibilityRole="radio" accessibilityState={{ selected: selectedDeliveryPartnerId === partner.id }} onPress={() => { setSelectedDeliveryPartnerId(partner.id); setSubmitError(null); }} style={({ pressed }) => [styles.tableButton, { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: theme.borderSubtle }, selectedDeliveryPartnerId === partner.id && { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }]}><Text style={[styles.tableNumber, { color: selectedDeliveryPartnerId === partner.id ? theme.primary : theme.textPrimary }]}>{partner.name}</Text><Text style={[styles.tableStatus, { color: theme.textSecondary }]}>{partner.code}{partner.phone ? ` · ${partner.phone}` : ''}</Text></Pressable>)}
                      </View>
                    </ScrollView>
                    {deliveryPartners.length === 0 && <InlineAlert message="Chưa có đối tác giao hàng đang hoạt động." tone="warning" />}
                    <TextInput accessibilityLabel="Địa chỉ giao hàng" value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder="Địa chỉ giao hàng" placeholderTextColor={theme.textSecondary} style={[styles.deliveryInput, { color: theme.textPrimary, borderColor: theme.borderSubtle }]} />
                    <TextInput accessibilityLabel="Phí giao hàng" value={deliveryFeeText} onChangeText={value => setDeliveryFeeText(value.replace(/[^0-9]/g, ''))} keyboardType="numeric" placeholder="Phí giao hàng" placeholderTextColor={theme.textSecondary} style={[styles.deliveryInput, { color: theme.textPrimary, borderColor: theme.borderSubtle }]} />
                    <Text style={[styles.tableStatus, { color: theme.textSecondary }]}>Tổng đơn giao: {voucherPending ? 'Đang tính...' : formatVND(checkoutTotal)} (VAT chỉ tính trên tiền món)</Text>
                  </View>
                )}

                {voucherError && <InlineAlert title="Voucher không còn hợp lệ" message={voucherError} tone="warning" />}
                {submitError && <InlineAlert title="Chưa thể gửi đơn" message={submitError} />}
                <Button testID="btn-confirm-order" variant="primary" label={addon || orderType === 'DELIVERY' ? 'Gửi đơn xuống bếp' : 'Tạo đơn và tiếp tục thanh toán'} loading={isSubmitting} disabled={voucherPending || cart.length === 0} onPress={() => void handleConfirmOrder()} />
              </ScrollView>
            )}
          </Surface>
        </View>
      </Modal>

      <ModifierModal visible={isModifierModalOpen} item={selectedMenuItemForModal} onClose={closeModifierModal} onAddToCart={(item, quantity, modifiers, notes) => addToCart(item, quantity, modifiers, notes, safeDefaultCommissionEmployeeId)} />
      <ReceiptModal visible={isReceiptModalOpen} order={createdOrder} onClose={() => setIsReceiptModalOpen(false)} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  workspace: { flex: 1, minHeight: 0, flexDirection: 'row' },
  catalogPane: { flex: 1, minWidth: 0, minHeight: 0 },
  hidden: { display: 'none' },
  workspaceTabs: { borderBottomWidth: 1, flexDirection: 'row', gap: spacing.xs, padding: spacing.sm },
  workspaceTab: { alignItems: 'center', borderRadius: radii.sm, flexDirection: 'row', gap: spacing.xs, justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.sm },
  workspaceTabCompact: { flex: 1, minWidth: 0, paddingHorizontal: spacing.xs },
  workspaceTabLabel: { flexShrink: 1, fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  catalogHeader: { gap: spacing.sm, paddingBottom: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  catalogHeaderCompact: { paddingVertical: spacing.xs },
  centerContainer: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center', padding: spacing.xl },
  loadingText: { fontFamily: typography.families.body, fontSize: typography.sizes.sm },
  listContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl },
  menuSearch: { alignItems: 'center', borderRadius: radii.sm, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, marginHorizontal: spacing.lg, minHeight: 44, paddingLeft: spacing.md },
  menuSearchInput: { flex: 1, fontFamily: typography.families.body, minHeight: 44, minWidth: 0, paddingRight: spacing.sm },
  menuRow: { gap: spacing.md },
  cartPanel: { borderLeftWidth: 1, borderRadius: 0, minWidth: 0 },
  cartPanelMobile: { borderLeftWidth: 0, flex: 1, minHeight: 0 },
  cartBack: { alignItems: 'flex-start', paddingHorizontal: spacing.sm, paddingTop: spacing.xs },
  cartHeader: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 76, padding: spacing.lg },
  cartHeadingCopy: { flexShrink: 1, gap: 2 },
  cartHeadingRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  cartTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl },
  cartCount: { fontFamily: typography.families.body, fontSize: typography.sizes.xs },
  cartItems: { flex: 1, minHeight: 0 },
  cartItemsContent: { paddingHorizontal: spacing.lg },
  cartItem: { borderBottomWidth: 1, gap: spacing.sm, paddingVertical: spacing.lg },
  cartItemTop: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm },
  cartItemCopy: { flex: 1, gap: 2 },
  cartItemName: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  cartItemMeta: { fontFamily: typography.families.body, fontSize: typography.sizes.xs, lineHeight: typography.lineHeights.xs },
  iconAction: { alignItems: 'center', borderRadius: radii.sm, height: 44, justifyContent: 'center', width: 44 },
  cartItemBottom: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, justifyContent: 'space-between' },
  quantityControls: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  quantityButton: { alignItems: 'center', borderRadius: radii.sm, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  cartItemPrice: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm, fontVariant: [...typography.numeric.fontVariant] },
  cartTotals: { borderTopWidth: 1, gap: spacing.sm, padding: spacing.lg },
  totalRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  totalLabel: { fontFamily: typography.families.body, fontSize: typography.sizes.sm },
  totalValue: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.sm, fontVariant: [...typography.numeric.fontVariant] },
  grandTotalRow: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs },
  grandTotalLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md },
  grandTotalValue: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xxl, fontVariant: [...typography.numeric.fontVariant] },
  mobileCartFooter: { borderTopWidth: 1, flexShrink: 0, padding: spacing.sm },
  mobileCartSummary: { alignItems: 'center', borderRadius: 0, borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.sm },
  mobileCartSummaryCopy: { flex: 1, paddingLeft: spacing.xs },
  mobileCartLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  mobileCartTotal: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.lg, fontVariant: [...typography.numeric.fontVariant] },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end' },
  modalBackdropCentered: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  checkoutModal: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, maxHeight: '92%', overflow: 'hidden', width: '100%' },
  checkoutModalWide: { borderBottomLeftRadius: radii.md, borderBottomRightRadius: radii.md, maxWidth: 620 },
  modalHeader: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', padding: spacing.lg },
  modalHeadingCopy: { flex: 1, gap: 2 },
  modalTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl },
  modalSubtitle: { fontFamily: typography.families.body, fontSize: typography.sizes.sm },
  modalClose: { alignItems: 'center', borderRadius: radii.sm, height: 44, justifyContent: 'center', width: 44 },
  checkoutBody: { gap: spacing.lg, padding: spacing.lg },
  checkoutSection: { gap: spacing.sm },
  sectionTitle: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  orderTypeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  typeButton: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flex: 1, flexDirection: 'row', gap: spacing.sm, minHeight: spacing.touchTargetPOS, paddingHorizontal: spacing.md },
  typeButtonText: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md },
  tableList: { gap: spacing.sm, paddingBottom: spacing.xs },
  tableGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.xs },
  tableButton: { borderRadius: radii.md, borderWidth: 1, minHeight: spacing.touchTargetPOS, minWidth: 104, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  tableNumber: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.lg },
  tableStatus: { fontFamily: typography.families.body, fontSize: typography.sizes.xs },
  deliveryInput: { borderRadius: radii.sm, borderWidth: 1, fontFamily: typography.families.body, minHeight: 44, paddingHorizontal: spacing.md },
  successPanel: { alignItems: 'center', gap: spacing.sm, padding: spacing.xl },
  successTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl, textAlign: 'center' },
  successDescription: { fontFamily: typography.families.body, fontSize: typography.sizes.sm, lineHeight: typography.lineHeights.sm, maxWidth: 420, textAlign: 'center' },
  successActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginTop: spacing.md, width: '100%' },
  posVoucherBadge: {
    alignItems: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.sm
  },
  posVoucherRemoveBtn: {
    alignItems: 'center',
    borderRadius: radii.sm,
    height: 32,
    justifyContent: 'center',
    width: 32
  },
  posVoucherInputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs
  },
  posVoucherInput: {
    borderRadius: radii.sm,
    borderWidth: 1,
    flex: 1,
    fontFamily: typography.families.body,
    fontSize: typography.sizes.xs,
    height: 36,
    paddingHorizontal: spacing.sm
  }
});
