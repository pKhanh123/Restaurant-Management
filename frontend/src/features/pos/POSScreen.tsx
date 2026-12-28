import { StaffOrderPricingSnapshot } from '../orders/OrderPricingSnapshotPanel';
import React, { useEffect, useState } from 'react';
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
  Minus,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Utensils,
  UserRound,
  X
} from 'lucide-react-native';
import { MenuItemDto, OrderDto, OrderType, VoucherValidationResultDto } from '../../api/contracts';
import { DeliveryPartnerDto, fetchSelectableDeliveryPartnersApi } from '../../api/deliveryPartners';
import { fetchCommissionAssigneesApi, type CommissionAssigneeDto } from '../../api/employeeCommissions';
import { fetchSelectableCustomersApi, SelectableCustomerDto } from '../../api/customers';
import { fetchOrderInvoiceDetailApi } from '../../api/orderInvoices';
import { orderWorkflowLabel } from '../../lib/orderWorkflow';
import { CashbookAccountChoice } from '../cashbook/CashbookAccountChoice';
import { POSCashShiftLink } from '../cashbook/POSCashShiftLink';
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
import { posCartTotal, posCheckoutTotal } from './posTotals';

const formatVND = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

interface CartPanelProps {
  cart: CartItem[];
  cartItemCount: number;
  cartSubtotal: number;
  cartVat: number;
  cartTotal: number;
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
  cart,
  cartItemCount,
  cartSubtotal,
  cartVat,
  cartTotal,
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
  // On a short viewport only the action belongs in the fixed footer. Voucher
  // details and totals must be able to scroll instead of displacing that action.
  const renderCartBody = (content: React.ReactNode) => width ? (
    <View style={styles.cartItems}>{content}</View>
  ) : (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.cartItems}>{content}</ScrollView>
  );
  const renderCartRows = (rows: React.ReactNode) => width ? (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.cartItems} contentContainerStyle={styles.cartItemsContent}>
      {rows}
    </ScrollView>
  ) : (
    <View style={styles.cartItemsContent}>{rows}</View>
  );

  return (
    <Surface level="base" style={[styles.cartPanel, width ? { width, borderLeftColor: theme.borderSubtle, backgroundColor: theme.surfaceCanvas } : styles.cartPanelMobile]}>
      {renderCartBody(<>
      {backToCatalog && <View style={styles.cartBack}><Button testID="pos-return-to-menu" variant="quiet" label="Về thực đơn" onPress={backToCatalog} /></View>}
      <View testID="pos-cart-summary" style={[styles.cartHeader, { borderBottomColor: theme.borderSubtle }]}>
        <View style={styles.cartHeadingCopy}>
          <View style={styles.cartHeadingRow}>
            <AppIcon icon={ShoppingCart} color={theme.primary} size={20} />
            <Text accessibilityRole="header" style={[styles.cartTitle, { color: theme.textPrimary }]}>Giỏ hàng</Text>
          </View>
          <Text style={[styles.cartCount, { color: theme.textSecondary }]}>{cartItemCount} món đã chọn</Text>
        </View>
        {cart.length > 0 && <Button variant="quiet" label="Xóa giỏ" onPress={onClear} />}
      </View>

      {cart.length === 0 ? (
        <EmptyState title="Giỏ hàng trống" description="Chọn một món trong thực đơn để bắt đầu tạo đơn." />
      ) : renderCartRows(cart.map((item, index) => (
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
      )))}

      <View style={[styles.cartTotals, { borderTopColor: theme.borderSubtle }]}>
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
        <View style={styles.grandTotalRow}>
          <Text style={[styles.grandTotalLabel, { color: theme.textPrimary }]}>Tổng thanh toán</Text>
          <Text testID="pos-cart-total" accessibilityLiveRegion="polite" style={[styles.grandTotalValue, { color: theme.primary }]}>
            {voucherPending ? 'Đang tính...' : formatVND(posCartTotal(cartTotal, appliedVoucher))}
          </Text>
        </View>
        {width ? checkoutButton : null}
      </View>
      </>)}
      {!width && (
        <View style={[styles.mobileCartFooter, { borderTopColor: theme.borderSubtle }]}>
          {checkoutButton}
        </View>
      )}
    </Surface>
  );
};

export const POSScreen: React.FC = () => {
  const { theme } = useTheme();
  const { token } = useAuth();
  const { showToast } = useToast();
  const { width } = useWindowDimensions();
  const [workspaceWidth, setWorkspaceWidth] = useState<number | null>(null);
  const { split: isSplitLayout, menuColumns, cartWidth } = posWorkspaceLayout(workspaceWidth ?? width);
  const [menuQuery, setMenuQuery] = useState('');
  const [showMobileCart, setShowMobileCart] = useState(false);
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
    tables,
    createOrder, payOrder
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
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSuggestions, setCustomerSuggestions] = useState<SelectableCustomerDto[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<SelectableCustomerDto | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successOrderCode, setSuccessOrderCode] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<OrderDto | null>(null);
  const [collectionMethod, setCollectionMethod] = useState<PaymentMethod>('CASH');
  const [collectionAccountId, setCollectionAccountId] = useState<number | null>(null);
  const [isCollecting, setIsCollecting] = useState(false);
  const [paymentReviewRequired, setPaymentReviewRequired] = useState(false);
  const [isReloadingPayment, setIsReloadingPayment] = useState(false);
  const deposit = useStaffDepositQuote(token, createdOrder, isConfirmModalOpen && createdOrder?.paymentStatus === 'UNPAID');
  const depositOnly = deposit.quote?.amountDue === 0;

  const reloadCreatedInvoice = async (order: OrderDto, conflictMessage?: string) => {
    setIsReloadingPayment(true);
    try {
      const invoice = await fetchOrderInvoiceDetailApi(token, order.id);
      const originalItems = new Map(order.items.map(item => [item.id, item]));
      setCreatedOrder(current => current?.id === invoice.id ? {
        ...current,
        status: invoice.status,
        paymentStatus: invoice.paymentStatus,
        paymentMethod: invoice.paymentMethod,
        payLaterAuthorized: invoice.payLaterAuthorized,
        paidAt: invoice.paidAt,
        reservationId: invoice.reservationId,
        totalAmount: invoice.totalGoods,
        discountAmount: invoice.discountAmount,
        vatAmount: invoice.vatAmount,
        finalAmount: invoice.finalAmount,
        receiptPayment: invoice.reconciliation?.totals,
        items: invoice.items.map(item => ({
          ...originalItems.get(item.id), id: item.id, orderId: invoice.id, menuItemId: item.menuItemId,
          menuItemName: item.menuItemName, quantity: item.quantity, unitPrice: item.unitPrice,
          subtotal: item.subtotal, notes: item.notes
        }))
      } : current);
      setPaymentReviewRequired(false);
      setSubmitError(invoice.paymentStatus === 'UNPAID'
        ? order.reservationId && order.finalAmount === invoice.finalAmount && conflictMessage
          ? conflictMessage
          : 'Hóa đơn đã được tải lại. Kiểm tra số tiền trước khi xác nhận lại.'
        : 'Trạng thái hóa đơn đã được cập nhật.');
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Không thể tải lại hóa đơn.');
    } finally { setIsReloadingPayment(false); }
  };

  const collectCreatedOrder = async () => {
    if (!createdOrder || createdOrder.paymentStatus !== 'UNPAID' || isCollecting || paymentReviewRequired || (deposit.required && !deposit.quote)) return;
    setIsCollecting(true); setSubmitError(null);
    try {
      const result = await payOrder(createdOrder.id, depositOnly ? undefined : collectionMethod, depositOnly ? undefined : collectionAccountId, deposit.quote ?? undefined, createdOrder.finalAmount);
      if (!result.success || !result.order) {
        if (deposit.required) deposit.invalidate();
        if (result.status === 409) {
          setPaymentReviewRequired(true);
          await reloadCreatedInvoice(createdOrder, result.error);
          return;
        }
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

  const selectableTables = tables.filter(table => table.status !== 'NEED_CLEANING' && table.status !== 'DIRTY');
  const selectableVisits = selectableTables.find(table => table.id === selectedTableId)?.reservations ?? [];
  const deliveryFee = Number(deliveryFeeText || 0);
  const checkoutTotal = posCheckoutTotal(cartTotal, appliedVoucher, orderType, deliveryFee);

  useEffect(() => {
    if (!isConfirmModalOpen || orderType !== 'DELIVERY') return;
    void fetchSelectableDeliveryPartnersApi(token).then(setDeliveryPartners).catch(error => setSubmitError(error.message || 'Không thể tải đối tác giao hàng.'));
  }, [isConfirmModalOpen, orderType, token]);

  useEffect(() => {
    const search = customerSearch.trim();
    if (!isConfirmModalOpen || search.length < 2) { setCustomerSuggestions([]); return; }
    let active = true;
    const timer = setTimeout(() => {
      void fetchSelectableCustomersApi(token, search).then(result => { if (active) setCustomerSuggestions(result); }).catch(error => { if (active) setSubmitError(error.message || 'Không thể tra cứu khách hàng.'); });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [customerSearch, isConfirmModalOpen, token]);

  const handleOpenConfirmModal = () => {
    if (cart.length === 0 || voucherPending) return;
    setSubmitError(null);
    setSuccessOrderCode(null);
    const firstAvailable = selectableTables.find((table) => table.status === 'AVAILABLE');
    setSelectedReservationId(null);
    setSelectedTableId(firstAvailable ? firstAvailable.id : selectableTables[0]?.id ?? null);
    setIsConfirmModalOpen(true);
  };

  const handleConfirmOrder = async () => {
    if (cart.length === 0 || voucherPending) {
      setSubmitError('Vui lòng chờ tính lại voucher trước khi xác nhận đơn.');
      return;
    }
    if (orderType === 'DINE_IN' && !selectedTableId) {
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
      orderType,
      tableId: orderType === 'DINE_IN' ? selectedTableId : undefined,
      reservationId: orderType === 'DINE_IN' ? selectedReservationId ?? undefined : undefined,
      customerId: selectedCustomer?.id,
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
      setPaymentReviewRequired(false);
      clearVoucher();
      setSelectedCustomer(null); setCustomerSearch('');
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
    if (isSubmitting || isCollecting || isReloadingPayment) return;
    setIsConfirmModalOpen(false);
    setSuccessOrderCode(null);
    setSubmitError(null);
  };

  const isMobileBasket = !isSplitLayout && showMobileCart;
  const visibleItems = filteredMenuItems.filter(item => matchesPosMenuQuery(item.name, menuQuery));
  const quantities = new Map<number, number>();
  for (const line of cart) quantities.set(line.menuItem.id, (quantities.get(line.menuItem.id) ?? 0) + line.quantity);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.surfaceCanvas }]}>
      <View style={styles.workspace} onLayout={event => setWorkspaceWidth(event.nativeEvent.layout.width)}>
        {!isMobileBasket && <View testID="pos-catalog-pane" style={[styles.catalogPane, { backgroundColor: theme.surfaceBase }]}>
          <View style={styles.catalogHeader}>
            <ScreenHeader
              title="Thực đơn"
              description="Chọn món để thêm vào đơn"
              actions={<POSCashShiftLink />}
            />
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
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.listContent}
              columnWrapperStyle={menuColumns > 1 ? styles.menuRow : undefined}
              renderItem={({ item }) => <MenuItemCard item={item} variant="compact" selectedQuantity={quantities.get(item.id)} onPress={handleCardPress} />}
            />
          )}
        </View>}

        {(isSplitLayout || isMobileBasket) && (
          <CartPanel
            width={isSplitLayout ? cartWidth : undefined}
            backToCatalog={isMobileBasket ? () => setShowMobileCart(false) : undefined}
            cart={cart}
            cartItemCount={cartItemCount}
            cartSubtotal={cartSubtotal}
            cartVat={cartVat}
            cartTotal={cartTotal}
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
            <Text testID="pos-cart-total" accessibilityLiveRegion="polite" style={[styles.mobileCartTotal, { color: theme.textPrimary }]}>
              {voucherPending ? 'Đang tính...' : formatVND(posCartTotal(cartTotal, appliedVoucher))}
            </Text>
          </View>
          <Button testID="pos-open-mobile-cart" variant={cartItemCount > 0 ? 'primary' : 'secondary'} label="Xem giỏ" onPress={() => setShowMobileCart(true)} />
          {cartItemCount > 0 && <Button testID="btn-open-checkout" variant="secondary" label="Xác nhận" disabled={voucherPending} onPress={handleOpenConfirmModal} />}
        </Surface>
      )}
      <Modal visible={isConfirmModalOpen} transparent animationType="slide" onRequestClose={handleCloseConfirmModal}>
        <View style={[styles.modalBackdrop, isSplitLayout && styles.modalBackdropCentered, { backgroundColor: theme.overlay }]}>
          <Surface level="raised" style={[styles.checkoutModal, isSplitLayout && styles.checkoutModalWide]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.borderSubtle }]}>
              <View style={styles.modalHeadingCopy}>
                <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.textPrimary }]}>Xác nhận đơn</Text>
                {!successOrderCode && <Text testID="pos-checkout-total" style={[styles.modalSubtitle, { color: theme.textSecondary }]}>{cartItemCount} món · {voucherPending ? 'Đang tính...' : formatVND(checkoutTotal)}</Text>}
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
                {submitError && <Text accessibilityRole="alert" style={{ color: theme.danger }}>{submitError}</Text>}
                {createdOrder && <StaffOrderPricingSnapshot key={createdOrder.id} orderId={createdOrder.id} token={token} />}
            {createdOrder?.paymentStatus === 'UNPAID' && createdOrder.orderType !== 'DELIVERY' && <View style={{ gap: 8 }}>
                  <StaffDepositQuote state={deposit} busy={isCollecting} />
                  {!deposit.required && <Text testID="pos-amount-due" style={{ color: theme.textPrimary }}>Cần thu: {formatVND(createdOrder.finalAmount)}</Text>}
                  {paymentReviewRequired && <Button variant="secondary" label="Tải lại hóa đơn" loading={isReloadingPayment}
                    onPress={() => void reloadCreatedInvoice(createdOrder)} />}
                  {(!deposit.required || (deposit.quote && !depositOnly)) && <>
                  <Text style={{ color: theme.textPrimary }}>Chỉ xác nhận khi đã nhận đủ số tiền cần thu.</Text>
                  <View accessibilityRole="radiogroup" style={styles.successActionsRow}>
                    {(['CASH', 'BANK_TRANSFER', 'E_WALLET'] as const).map(method => <Pressable key={method} accessibilityRole="radio" accessibilityState={{ checked: collectionMethod === method, disabled: isCollecting }} disabled={isCollecting} onPress={() => { setCollectionMethod(method); setCollectionAccountId(null); }}>
                      <Text style={{ color: collectionMethod === method ? theme.primary : theme.textSecondary }}>{method === 'CASH' ? 'Tiền mặt' : method === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Ví điện tử'}</Text>
                    </Pressable>)}
                  </View>
                  <CashbookAccountChoice token={token} paymentMethod={collectionMethod} value={collectionAccountId} onChange={setCollectionAccountId} />
                  </>}
                  <Button testID="pos-collect-created-order" label={depositOnly ? 'Xác nhận áp cọc' : 'Xác nhận đã nhận tiền'} loading={isCollecting}
                    disabled={paymentReviewRequired || (deposit.required && !deposit.quote)} onPress={() => void collectCreatedOrder()} />
                  <PayLaterApproval key={createdOrder.id} order={createdOrder} disabled={isCollecting} onApproved={() => setCreatedOrder(order => order ? { ...order, payLaterAuthorized: true } : order)} />
                </View>}
                <Text style={[styles.successDescription, { color: theme.textSecondary }]}>Bạn có thể xem hóa đơn hoặc hoàn tất để tạo đơn mới.</Text>
                <View style={styles.successActionsRow}>
                  <Button testID="btn-view-receipt" variant="primary" label="Xem hóa đơn" icon={FileText} onPress={() => setIsReceiptModalOpen(true)} />
                  <Button testID="btn-done-order" variant="secondary" label="Hoàn tất" onPress={handleCloseConfirmModal} />
                </View>
              </ScrollView>
            ) : (
              <ScrollView contentContainerStyle={styles.checkoutBody} keyboardShouldPersistTaps="handled">
                <View style={styles.checkoutSection}>
                  <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Hình thức phục vụ</Text>
                  <View style={styles.orderTypeRow}>
                    <Pressable
                      testID="btn-dinein"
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

                <View style={styles.checkoutSection}>
                  <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Khách hàng (không bắt buộc)</Text>
                  {selectedCustomer ? <View style={[styles.selectedCustomer, { backgroundColor: theme.interactiveSecondary, borderColor: theme.primary }]}>
                    <AppIcon icon={UserRound} color={theme.primary} size={17} /><View style={{ flex: 1 }}><Text style={{ color: theme.textPrimary, fontFamily: typography.families.bodySemibold }}>{selectedCustomer.name}</Text><Text style={{ color: theme.textSecondary }}>{selectedCustomer.code}{selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ''}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Bỏ chọn khách hàng" onPress={() => { setSelectedReservationId(null); setSelectedCustomer(null); setCustomerSearch(''); }}><AppIcon icon={X} color={theme.textSecondary} size={18} /></Pressable>
                  </View> : <TextInput accessibilityLabel="Tìm khách theo mã, tên, số điện thoại" value={customerSearch} onChangeText={setCustomerSearch} placeholder="Tìm theo mã, tên, số điện thoại" placeholderTextColor={theme.textSecondary} style={[styles.customerInput, { color: theme.textPrimary, borderColor: theme.borderSubtle }]} />}
                  {!selectedCustomer && customerSuggestions.map(customer => <Pressable key={customer.id} accessibilityRole="button" onPress={() => { setSelectedReservationId(null); setSelectedCustomer(customer); setCustomerSuggestions([]); setSubmitError(null); }} style={[styles.customerSuggestion, { borderBottomColor: theme.borderSubtle }]}><View style={{ flex: 1 }}><Text style={{ color: theme.textPrimary, fontFamily: typography.families.bodySemibold }}>{customer.name}</Text><Text style={{ color: theme.textSecondary }}>{customer.code}{customer.phone ? ` · ${customer.phone}` : ''}{customer.group?.name ? ` · ${customer.group.name}` : ''}</Text></View><AppIcon icon={UserRound} color={theme.primary} size={17} /></Pressable>)}
                  {!!customerSearch.trim() && customerSearch.trim().length >= 2 && !customerSuggestions.length && <Text style={{ color: theme.textSecondary }}>Không tìm thấy khách hàng phù hợp.</Text>}
                </View>

                {orderType === 'DINE_IN' && (
                  <View style={styles.checkoutSection}>
                    <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Chọn bàn ({selectableTables.length} bàn)</Text>
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled showsVerticalScrollIndicator={true}>
                      <View style={styles.tableGrid}>
                        {selectableTables.map((table) => {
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
                              <Text style={[styles.tableNumber, { color: isSelected ? theme.primary : theme.textPrimary }]}>Bàn {table.tableNumber.toString().padStart(2, '0')}</Text>
                              <Text style={[styles.tableStatus, { color: theme.textSecondary }]}>{table.status === 'OCCUPIED' ? 'Đang phục vụ' : 'Sẵn sàng'}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </ScrollView>
                    {selectableVisits.length > 0 && <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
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
                <Button testID="btn-confirm-order" variant="primary" label="Gửi đơn xuống bếp" loading={isSubmitting} disabled={voucherPending || cart.length === 0} onPress={() => void handleConfirmOrder()} />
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
  catalogPane: { flex: 1, minWidth: 0 },
  catalogHeader: { paddingBottom: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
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
  cartHeadingCopy: { gap: 2 },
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
  customerInput: { borderRadius: radii.sm, borderWidth: 1, minHeight: 44, paddingHorizontal: spacing.md },
  customerSuggestion: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', minHeight: 48, paddingVertical: spacing.xs },
  selectedCustomer: { alignItems: 'center', borderRadius: radii.sm, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 54, paddingHorizontal: spacing.md },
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
  successActionsRow: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', marginTop: spacing.md, width: '100%' },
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
