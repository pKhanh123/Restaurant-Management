import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { emitToAll, emitToRoom } from '../../lib/socket';
import {
  ConfirmOrderPaymentInput,
  AuthorizeReservationOrderPayLaterInput,
  CreateOrderInput,
  PayOrderInput,
  RejectOrderPaymentInput,
  ReservationOrderPaymentDeclarationInput,
  VoidOrderInput
} from './orders.schemas';
import { OrderStatus, PaymentMethod, PriceListScopeType, type Prisma, type TableStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { InventoryService, type OrderInventoryChange } from '../inventory/inventory.service';
import { checkOrderIngredientStock } from '../inventory/order-ingredient-stock';
import type { OrderPricingSnapshot } from './order-pricing-snapshot';
import { VouchersService } from '../vouchers/vouchers.service';
import { emitInventoryChanged } from '../inventory/inventory.events';
import { PriceListService } from '../price-lists/price-list.service';
import { createHash, randomUUID } from 'crypto';
import { ReservationsService } from '../reservations/reservations.service';
import { getVietQrInstructions } from '../../lib/vietqr';
import { CashbookPostingService, normalizeCashbookPersistenceError, resolveCashbookAccountForPayment } from '../cashbook/cashbook-posting.service';
import { cashbookChangedEvent } from '../cashbook/cashbook.events';
import { amountReceivedAfterCredit } from '../cashbook/cashbook.domain';
import { EmployeeCommissionRecognitionService } from '../employee-commissions/employee-commission.recognition.service';
import { assertCommissionEmployeeEligible } from '../employee-commissions/employee-commission.eligibility';
import { claimInitialOrderReceiver, resolveEmployeeForUser } from './order-receiver.service';
import { depositBalance } from '../reservations/reservation-deposit-balance';
import type { StaffPaymentQuote } from './orders.schemas';
import { isKitchenReady, kitchenVisibleOrders, syncOrderTable } from './order-workflow';
import { recordOrderVoidCancellations } from './order-cancellation.service';
import { settleCancellationInventory } from './cancellation-inventory';
import { addFinishedStock, finishedUnitsToReturn, type FinishedStockLine } from './order-finished-stock';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalize(entry)])
    );
  }
  return value;
}

function hashOrderRequest(input: CreateOrderInput): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize({ ...input, idempotencyKey: undefined })))
    .digest('hex');
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

type MenuStockChange = {
  menuItemId: number;
  stockQuantity: number;
  trackStock: boolean;
  isAvailable: boolean;
};

type StockOrderItem = {
  menuItemId: number;
  quantity: number;
};

function aggregateQuantities(items: StockOrderItem[]) {
  const quantities = new Map<number, number>();
  for (const item of items) {
    quantities.set(item.menuItemId, (quantities.get(item.menuItemId) ?? 0) + item.quantity);
  }
  return quantities;
}

async function validateTrackedMenuStockForOrder(
  tx: any,
  items: StockOrderItem[],
  trackedMenuItemIds: Set<number>
): Promise<void> {
  const quantities = aggregateQuantities(items);

  for (const menuItemId of [...quantities.keys()].sort((left, right) => left - right)) {
    const quantity = quantities.get(menuItemId)!;
    if (!trackedMenuItemIds.has(menuItemId)) continue;

    const menuItem = await tx.menuItem.findUnique({
      where: { id: menuItemId },
      select: { id: true, name: true, trackStock: true, stockQuantity: true }
    });

    if (!menuItem) {
      throw ApiError.notFound(`Món ăn ID ${menuItemId} không tồn tại trong thực đơn`);
    }

    if (menuItem.trackStock && menuItem.stockQuantity < quantity) {
      throw ApiError.badRequest(
        `Món ăn "${menuItem.name}" không đủ tồn kho (còn ${menuItem.stockQuantity}, cần ${quantity})`
      );
    }
  }
}

async function reserveMenuStockForOrder(
  tx: any,
  items: StockOrderItem[],
): Promise<MenuStockChange[]> {
  const stockChanges: MenuStockChange[] = [];
  const quantities = aggregateQuantities(items);

  for (const menuItemId of [...quantities.keys()].sort((left, right) => left - right)) {
    const quantity = quantities.get(menuItemId)!;
    // Check tracking on the locked row, not on an earlier non-locking catalog query.
    const rows = await tx.$queryRaw<Array<{
      id: number;
      name: string;
      trackStock: boolean;
      stockQuantity: number;
      isAvailable: boolean;
    }>>`SELECT id, name, trackStock, stockQuantity, isAvailable FROM MenuItem WHERE id = ${menuItemId} FOR UPDATE`;
    const menuItem = rows[0];

    if (!menuItem) {
      throw ApiError.notFound(`Món ăn ID ${menuItemId} không tồn tại trong thực đơn`);
    }

    if (!menuItem.trackStock) continue;

    if (menuItem.stockQuantity < quantity) {
      throw ApiError.badRequest(
        `Món ăn "${menuItem.name}" không đủ tồn kho (còn ${menuItem.stockQuantity}, cần ${quantity})`
      );
    }

    const updated = await tx.menuItem.update({
      where: { id: menuItemId },
      data: { stockQuantity: { decrement: quantity } },
      select: { id: true, stockQuantity: true, trackStock: true, isAvailable: true }
    });

    stockChanges.push({
      menuItemId: updated.id,
      stockQuantity: updated.stockQuantity,
      trackStock: updated.trackStock,
      isAvailable: updated.isAvailable
    });
  }

  return stockChanges;
}

async function restoreMenuStockForOrder(tx: Prisma.TransactionClient, items: FinishedStockLine[], mayHaveHeldStock: boolean) {
  const restoredFinishedStockByLine = new Map(items.map(item =>
    [item.id, item.finishedStockHeldQuantity === null && !mayHaveHeldStock ? 0 : finishedUnitsToReturn(item, item.quantity)] as const));
  const stockChanges = await addFinishedStock(tx, items.map(item => ({
    menuItemId: item.menuItemId, quantity: restoredFinishedStockByLine.get(item.id) ?? null,
  })));
  return { stockChanges, restoredFinishedStockByLine };
}

function emitMenuStockChanged(stockChanges: MenuStockChange[]) {
  if (stockChanges.length > 0) {
    emitToAll('menu:stockChanged', { items: stockChanges });
  }
}

function hasReservedMenuStock(order: {
  createdByUserId: number | null;
  orderType: string;
  payLaterAuthorized: boolean;
  paymentStatus: string;
}): boolean {
  const isUnconfirmedGuestDineIn =
    order.createdByUserId === null &&
    order.orderType === 'DINE_IN' &&
    !order.payLaterAuthorized &&
    order.paymentStatus !== 'PAID';
  return !isUnconfirmedGuestDineIn;
}

function isOrderCodeCollision(error: unknown): boolean {
  if (!isUniqueConstraintError(error)) return false;
  const meta = (error as { meta?: { modelName?: string; target?: string | string[] } }).meta;
  if (meta?.modelName && meta.modelName !== 'Order') return false;
  return meta?.target === 'Order_code_key' ||
    (meta?.modelName === 'Order' && Array.isArray(meta.target) && meta.target.length === 1 && meta.target[0] === 'code');
}

export class OrdersService {
  /**
   * Tao don hang moi (Dat tai ban qua QR hoac POS)
   */
  static async createOrder(input: CreateOrderInput, createdByUserId?: number) {
    if (input.parentOrderId || input.tableSessionId) {
      if (createdByUserId === undefined) throw ApiError.forbidden('Chỉ thu ngân hoặc quản trị viên được gọi thêm');
      if (!input.parentOrderId || !input.tableSessionId || input.orderType !== 'DINE_IN' || !input.tableId ||
          input.reservationId || input.reservationAccessToken || input.qrCodeToken || input.payLaterOverride || input.customerId) {
        throw ApiError.badRequest('Gọi thêm cần đơn gốc và đúng lượt dùng bàn; khách và lượt đặt được kế thừa từ đơn gốc');
      }
    }
    const isGuestPrepayment = createdByUserId === undefined;
    if (input.reservationId !== undefined) {
      if (isGuestPrepayment) throw ApiError.forbidden('Khách đặt món phải dùng mã đặt bàn QR.');
      if (input.orderType !== 'DINE_IN' || input.reservationAccessToken || input.qrCodeToken || input.payLaterOverride) {
        throw ApiError.badRequest('Chọn lượt đặt chỉ dành cho đơn tại bàn do nhân viên tạo; không đồng thời duyệt trả sau.');
      }
    }
    const requiresReservationPrepayment = isGuestPrepayment && input.orderType === 'DINE_IN';
    if (input.payLaterOverride && createdByUserId === undefined) throw ApiError.forbidden('Chỉ nhân viên được cho phép trả sau');
    const idempotencyScope = createdByUserId === undefined ? 'guest' : `user:${createdByUserId}`;
    const requestHash = hashOrderRequest(input);
    const assertMatchingRequest = (existingHash: string | null) => {
      if (existingHash && existingHash !== requestHash) {
        throw ApiError.conflict('Idempotency key đã được dùng cho một nội dung đơn hàng khác');
      }
    };
    const findExisting = (client: any) => client.order.findUnique({
      where: {
        idempotencyScope_idempotencyKey: {
          idempotencyScope,
          idempotencyKey: input.idempotencyKey
        }
      },
      include: { items: { include: { menuItem: { select: { name: true } } } } }
    });
    if (input.parentOrderId && input.idempotencyKey) {
      const existing = await findExisting(prisma);
      if (existing) {
        assertMatchingRequest(existing.requestHash);
        return { order: withMenuItemNames(existing), isDuplicate: true };
      }
    }

    // 2. Kiem tra tinh hop le cua ban an neu la DINE_IN
    let targetTable: { id: number; tableNumber: number } | null = null;
    let resolvedTableId = input.tableId;
    if (input.orderType === 'DINE_IN') {
      if (createdByUserId === undefined) {
        if (!input.reservationAccessToken) {
          throw ApiError.conflict('Khách cần đặt bàn, check-in và đặt cọc trước khi gọi món');
        }
        if (!input.qrCodeToken) {
          throw ApiError.badRequest('Khách gọi món tại bàn cần có mã QR hợp lệ');
        }

        const table = await prisma.diningTable.findUnique({
          where: { qrCodeToken: input.qrCodeToken }
        });
        if (!table) {
          throw ApiError.notFound('Mã QR bàn không hợp lệ hoặc đã hết hạn');
        }
        // Kiem tra phong/ban dang hoat dong
        if (!table.isActive) {
          throw ApiError.notFound('Mã QR bàn không hợp lệ hoặc đã hết hạn');
        }
        if (input.tableId && input.tableId !== table.id) {
          throw ApiError.badRequest('Mã QR không khớp với bàn được chọn');
        }
        resolvedTableId = table.id;
        targetTable = table;
      } else {
        if (!input.tableId) {
          throw ApiError.badRequest('Vui lòng chọn bàn ăn cho đơn tại chỗ');
        }

        const table = await prisma.diningTable.findUnique({
          where: { id: input.tableId }
        });
        if (!table) {
          throw ApiError.badRequest(`Bàn ăn ID ${input.tableId} không tồn tại`);
        }
        if (!table.isActive) {
          throw ApiError.badRequest('Phòng/bàn đã ngừng hoạt động');
        }
        targetTable = table;
      }
    }

    const isDelivery = input.orderType === 'DELIVERY';
    if (isDelivery && (!input.deliveryPartnerId || !input.deliveryAddress)) {
      throw ApiError.badRequest('Đơn giao hàng cần có đối tác giao hàng và địa chỉ nhận');
    }
    if (!isDelivery && (input.deliveryPartnerId || input.deliveryAddress || input.deliveryFee)) {
      throw ApiError.badRequest('Thông tin giao hàng chỉ áp dụng cho đơn giao hàng');
    }
    const deliveryFee = isDelivery ? (input.deliveryFee ?? 0) : 0;

    // 3. Lay thong tin cac mon an tu Database de xac thuc gia va tinh toan
    const menuItemIds = input.items.map((i) => i.menuItemId);
    const dbMenuItems = await prisma.menuItem.findMany({
      where: { id: { in: menuItemIds } },
      include: {
        modifierGroups: {
          include: {
            options: true
          }
        }
      }
    });

    const dbItemMap = new Map(dbMenuItems.map((item) => [item.id, item]));

    // 4. Validate tung mon an, tinh tien va tao orderItemsData
    const orderItemsData: any[] = [];

    for (const itemInput of input.items) {
      const dbItem = dbItemMap.get(itemInput.menuItemId);
      if (!dbItem) {
        throw ApiError.notFound(`Món ăn ID ${itemInput.menuItemId} không tồn tại trong thực đơn`);
      }

      // Kiem tra het hang (86'd)
      if (!dbItem.isAvailable) {
        throw ApiError.badRequest(`Món ăn "${dbItem.name}" hiện đã hết hàng (86'd)`);
      }

      // Xac thuc modifier va tao snapshot hoan toan tu du lieu DB
      const requestedMods = itemInput.selectedModifiers || [];
      const groupMap = new Map(dbItem.modifierGroups.map((group) => [group.id, group]));
      const selectedOptionIds = new Set<number>();
      const selectedMods = requestedMods.map((requestedMod) => {
        const group = groupMap.get(requestedMod.modifierGroupId);
        if (!group) {
          throw ApiError.badRequest(
            `Nhóm modifier ID ${requestedMod.modifierGroupId} không thuộc món "${dbItem.name}"`
          );
        }

        const option = group.options.find((candidate) => candidate.id === requestedMod.optionId);
        if (!option) {
          throw ApiError.badRequest(
            `Lựa chọn modifier ID ${requestedMod.optionId} không thuộc nhóm "${group.name}"`
          );
        }

        if (!option.isAvailable) {
          throw ApiError.badRequest(`Lựa chọn "${option.name}" hiện không còn bán`);
        }

        if (selectedOptionIds.has(option.id)) {
          throw ApiError.badRequest(`Lựa chọn "${option.name}" bị chọn trùng`);
        }
        selectedOptionIds.add(option.id);

        return {
          modifierGroupId: group.id,
          groupName: group.name,
          optionId: option.id,
          optionName: option.name,
          priceDelta: option.priceDelta
        };
      });

      for (const group of dbItem.modifierGroups) {
        const selectedCount = selectedMods.filter((mod) => mod.modifierGroupId === group.id).length;
        if (selectedCount < group.minSelect) {
          throw ApiError.badRequest(
            `Món "${dbItem.name}" phải chọn tối thiểu ${group.minSelect} lựa chọn trong nhóm "${group.name}"`
          );
        }
        if (selectedCount > group.maxSelect) {
          throw ApiError.badRequest(
            `Món "${dbItem.name}" chỉ được chọn tối đa ${group.maxSelect} lựa chọn trong nhóm "${group.name}"`
          );
        }
      }

      orderItemsData.push({
        menuItemId: dbItem.id,
        quantity: itemInput.quantity,
        commissionEmployeeId: createdByUserId === undefined ? null : (itemInput.commissionEmployeeId ?? null),
        selectedModifiersJson: selectedMods.length > 0 ? selectedMods : null,
        notes: itemInput.notes
      });
    }

    // 6. Tao ma don hang duy nhat CRISPY-YYYYMMDD-XXXX
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    // Each attempt is an entire transaction: losing a code collision must not reserve stock or vouchers.
    let transactionResult: { order: any; isDuplicate: boolean; stockChanges: MenuStockChange[]; awaitingPayment?: boolean };
    const createWithCode = (code: string) => prisma.$transaction(async (tx) => {
        const commissionEmployeeIds = [...new Set(orderItemsData
          .map(item => item.commissionEmployeeId as number | null)
          .filter((id): id is number => id !== null))];
        if (commissionEmployeeIds.length) {
          for (const employeeId of commissionEmployeeIds) await assertCommissionEmployeeEligible(tx, employeeId);
        }
        let reservationContext: { id: number; customerId: number } | null = null;
        let lockedTableStatus: TableStatus | undefined;
        let tableSessionId: string | null = null;
        if (input.orderType === 'DINE_IN' && resolvedTableId) {
          const [lockedTable] = await tx.$queryRaw<Array<{ id: number; isActive: boolean; status: TableStatus; currentSessionId: string | null }>>`
            SELECT id, isActive, status, currentSessionId FROM DiningTable WHERE id = ${resolvedTableId} FOR UPDATE`;
          if (!lockedTable) throw ApiError.badRequest(`Bàn ăn ID ${resolvedTableId} không tồn tại`);
          if (!lockedTable.isActive) throw createdByUserId === undefined ? ApiError.notFound('Mã QR bàn không hợp lệ hoặc đã hết hạn') : ApiError.badRequest('Phòng/bàn đã ngừng hoạt động');
          lockedTableStatus = lockedTable.status;
          tableSessionId = lockedTable.currentSessionId ?? null;
        }

        // Recover a replay of the original booking before checking if it is still active.
        if ((input.reservationId || input.parentOrderId) && input.idempotencyKey) {
          const existing = await findExisting(tx);
          if (existing) {
            assertMatchingRequest(existing.requestHash);
            return { order: existing, isDuplicate: true, stockChanges: [] };
          }
        }
        let addonParent: Awaited<ReturnType<typeof tx.order.findUnique>> = null;
        if (input.parentOrderId) {
          await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${input.parentOrderId} FOR UPDATE`;
          addonParent = await tx.order.findUnique({ where: { id: input.parentOrderId } });
          if (lockedTableStatus !== 'OCCUPIED' || !tableSessionId || tableSessionId !== input.tableSessionId ||
              !addonParent || addonParent.orderType !== 'DINE_IN' || addonParent.tableId !== resolvedTableId ||
              addonParent.tableSessionId !== tableSessionId || !isKitchenReady(addonParent)) {
            throw ApiError.conflict('Đơn gốc hoặc lượt dùng bàn đã thay đổi. Tải lại bàn trước khi gọi thêm.');
          }
          if (addonParent.reservationId) reservationContext = await this.lockCheckedInReservation(tx, addonParent.reservationId, resolvedTableId ?? null, addonParent.customerId);
        }
        if (input.reservationId) {
          if (lockedTableStatus !== 'OCCUPIED') throw ApiError.conflict('Lượt đặt này không còn phục vụ tại bàn đã chọn.');
          reservationContext = await this.lockCheckedInReservation(tx, input.reservationId, resolvedTableId ?? null, input.customerId);
        }

        if (isGuestPrepayment && input.orderType === 'DINE_IN') {
          if (!resolvedTableId || !input.reservationAccessToken) throw ApiError.notFound('Mã đặt bàn không hợp lệ hoặc chưa được check-in');
          reservationContext = await ReservationsService.requireCheckedInToken(tx, input.reservationAccessToken, resolvedTableId);
        }

        const customerId = reservationContext?.customerId ?? addonParent?.customerId ?? input.customerId ?? null;
        const pricingCustomer = customerId ? await tx.customer.findUnique({ where: { id: customerId }, select: { id: true, groupId: true, isActive: true } }) : null;
        if ((input.customerId || input.reservationId) && (!pricingCustomer || !pricingCustomer.isActive)) throw ApiError.badRequest('Khách hàng không tồn tại hoặc đã ngừng hoạt động');
        if (input.payLaterOverride && (!pricingCustomer || !pricingCustomer.isActive)) throw ApiError.badRequest('Cho phép trả sau cần khách hàng đang hoạt động');

        if (input.idempotencyKey) {
          const existing = await findExisting(tx);
          if (existing) {
            assertMatchingRequest(existing.requestHash);
            return { order: existing, isDuplicate: true, stockChanges: [] };
          }
        }

        // Check a new order after idempotency replay so the original receipt stays recoverable.
        if (lockedTableStatus === 'DIRTY' || lockedTableStatus === 'NEED_CLEANING') {
          throw ApiError.conflict('Bàn đang chờ dọn. Đánh dấu đã dọn trước khi nhận đơn mới.');
        }

        const menuItemIdsForPricing = input.items.map(item => item.menuItemId);
        const generalPriceList = await PriceListService.getGeneralPriceList(tx);
        const generalPrices = await PriceListService.resolveEffectivePrices(
          tx, menuItemIdsForPricing, generalPriceList ? { priceListId: generalPriceList.id } : undefined
        );
        const customerGroupPriceList = pricingCustomer?.groupId ? await tx.priceList.findFirst({
          where: {
            scopeType: PriceListScopeType.CUSTOMER_GROUP,
            scopeKey: String(pricingCustomer.groupId),
            isActive: true
          },
          orderBy: { id: 'asc' },
          select: { id: true, code: true, name: true }
        }) : null;
        const customerGroupPrices = customerGroupPriceList
          ? await PriceListService.resolveEffectivePrices(tx, menuItemIdsForPricing, { priceListId: customerGroupPriceList.id })
          : new Map();
        const pricingLines: OrderPricingSnapshot['lines'] = [];
        let usedGroupPrice = false;
        let resolvedPriceListId = generalPriceList?.id ?? null;
        for (let index = 0; index < input.items.length; index += 1) {
          const itemInput = input.items[index];
          const groupPrice = customerGroupPrices.get(itemInput.menuItemId);
          const resolved = groupPrice?.source === 'PRICE_LIST' ? groupPrice : generalPrices.get(itemInput.menuItemId);
          if (!resolved) {
            throw ApiError.notFound(`Không thể xác định giá món ID ${itemInput.menuItemId}`);
          }
          if (groupPrice?.source === 'PRICE_LIST') usedGroupPrice = true;
          const selectedMods = (orderItemsData[index].selectedModifiersJson ?? []) as Array<{ groupName: string; optionName: string; priceDelta: number }>;
          const modifierDelta = selectedMods.reduce((sum, modifier) => sum + modifier.priceDelta, 0);
          const unitPrice = resolved.salePrice + modifierDelta;
          orderItemsData[index].unitPrice = unitPrice;
          orderItemsData[index].subtotal = unitPrice * itemInput.quantity;
          const list = resolved.source === 'BASE_PRICE' ? null :
            (resolved.priceListId === customerGroupPriceList?.id ? customerGroupPriceList : generalPriceList);
          pricingLines.push({
            menuItemId:itemInput.menuItemId, name:dbItemMap.get(itemInput.menuItemId)!.name,
            unitBase:resolved.salePrice, unitPrice, modifierDelta,
            modifiers:selectedMods.map(({groupName,optionName,priceDelta})=>({groupName,optionName,priceDelta})),
            priceList:list?{id:list.id,code:list.code,name:list.name,version:resolved.version}:null
          });
        }
        if (usedGroupPrice && customerGroupPriceList) resolvedPriceListId = customerGroupPriceList.id;
        const totalAmount = orderItemsData.reduce((sum, item) => sum + item.subtotal, 0);

        if (isDelivery) {
          await tx.$queryRaw`SELECT id FROM DeliveryPartner WHERE id = ${input.deliveryPartnerId!} FOR UPDATE`;
          const partner = await tx.deliveryPartner.findUnique({ where: { id: input.deliveryPartnerId! }, select: { id: true, isActive: true } });
          if (!partner) throw ApiError.notFound('Đối tác giao hàng không tồn tại');
          if (!partner.isActive) throw ApiError.badRequest('Đối tác giao hàng đã ngừng hoạt động');
        }

        const trackedMenuItemIds = new Set(
          dbMenuItems.filter((menuItem) => menuItem.trackStock).map((menuItem) => menuItem.id)
        );
        if (requiresReservationPrepayment) {
          await validateTrackedMenuStockForOrder(tx, input.items, trackedMenuItemIds);
        }
        const stockChanges = requiresReservationPrepayment ? [] : await reserveMenuStockForOrder(tx, input.items);
        if (!requiresReservationPrepayment) {
          const stockHeldAt = new Date();
          const reserved = new Set(stockChanges.map(change => change.menuItemId));
          for (const item of orderItemsData) {
            item.finishedStockHeldQuantity = reserved.has(item.menuItemId) ? item.quantity : 0;
            item.finishedStockHeldAt = stockHeldAt;
          }
        }
        await checkOrderIngredientStock(tx, input.items, { publicOrder: requiresReservationPrepayment });
        // Order amounts are stored as signed 32-bit VND integers.
        const maxStoredVnd = 2_147_483_647;
        if (!Number.isSafeInteger(totalAmount) || totalAmount > maxStoredVnd ||
            orderItemsData.some(item => !Number.isSafeInteger(item.subtotal) || Math.abs(item.subtotal) > maxStoredVnd)) {
          throw ApiError.badRequest('Giá trị đơn quá lớn. Vui lòng giảm số lượng hoặc chia thành nhiều đơn.');
        }

        const receivedByEmployeeId = await resolveEmployeeForUser(tx, createdByUserId);
        // Evaluate and reserve the voucher only after the final line prices are known.
        const voucher = input.voucherCode ? await VouchersService.reserveForOrder(tx, input.voucherCode, totalAmount) : null;
        const voucherDiscount = voucher?.discountAmount ?? 0;
        const taxableAmount = totalAmount - voucherDiscount;
        const vatAmount = Math.round(taxableAmount * 0.08);
        const finalAmount = taxableAmount + vatAmount + deliveryFee;
        if (!Number.isSafeInteger(finalAmount) || finalAmount > maxStoredVnd) {
          throw ApiError.badRequest('Giá trị đơn quá lớn. Vui lòng giảm số lượng hoặc chia thành nhiều đơn.');
        }

        const order = await tx.order.create({
          data: {
            code,
            orderType: input.orderType,
            status: 'PENDING',
            tableId: resolvedTableId,
            tableSessionId: input.orderType === 'DINE_IN' ? (tableSessionId ??= randomUUID()) : null,
            parentOrderId: addonParent?.id ?? null,
            customerId,
            reservationId: reservationContext?.id ?? null,
            deliveryPartnerId: isDelivery ? input.deliveryPartnerId : null,
            deliveryAddress: isDelivery ? input.deliveryAddress : null,
            deliveryFee,
            deliveryFeePaid: 0,
            priceListId: resolvedPriceListId,
            buzzerNumber: input.buzzerNumber,
            totalAmount,
            discountAmount: voucherDiscount,
            vatAmount,
            finalAmount,
            voucherId: voucher?.voucherId ?? null,
            voucherCode: voucher?.code ?? null,
            pricingEvidence: { create: { snapshot: {
              version:1, vatPercent:8, pricedAt:new Date().toISOString(),
              promotion:voucher?.terms ?? null, lines:pricingLines
            } satisfies OrderPricingSnapshot } },
            paymentStatus: 'UNPAID', // Mac dinh chua thanh toan (Post-Paid)
            payLaterAuthorized: input.payLaterOverride === true || addonParent !== null,
            notes: input.notes,
            idempotencyKey: input.idempotencyKey,
            idempotencyScope,
            requestHash,
            createdByUserId,
            receivedByEmployeeId,
            items: {
              create: orderItemsData
            }
          },
          include: {
            items: {
              include: {
                menuItem: true
              }
            },
            deliveryPartner: { select: { id: true, code: true, name: true } }
          }
        });

        if (addonParent) await AuditService.logInTransaction(tx, {
          action: 'ORDER_ADDON_CREATED', targetType: 'Order', targetId: order.id, actorId: createdByUserId,
          metadata: { parentOrderId: addonParent.id, tableSessionId, amount: finalAmount, paymentStatus: 'UNPAID' }
        });

        if (input.payLaterOverride) await AuditService.logInTransaction(tx, {
          action: 'ORDER_PAY_LATER_AUTHORIZED', targetType: 'Order', targetId: order.id,
          actorId: createdByUserId, metadata: { customerId, reason: input.payLaterReason, amount: finalAmount }
        });

        // Neu la don an tai ban -> cap nhat trang thai ban sang OCCUPIED
        if (!isGuestPrepayment && input.orderType === 'DINE_IN' && resolvedTableId) {
          await tx.diningTable.update({
            where: { id: resolvedTableId },
            data: {
              status: 'OCCUPIED',
              currentSessionId: tableSessionId,
              currentOrderId: order.id
            }
          });
        }
        if (isGuestPrepayment && resolvedTableId && tableSessionId) await tx.diningTable.update({
          where: { id: resolvedTableId }, data: { currentSessionId: tableSessionId }
        });

        return { order, isDuplicate: false, stockChanges, awaitingPayment: requiresReservationPrepayment };
    });

    for (let attempt = 0; ; attempt++) {
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      try {
        transactionResult = await createWithCode(`CRISPY-${dateStr}-${randomSuffix}`);
        break;
      } catch (error) {
        const voucherRejected = error instanceof ApiError &&
          (error.code.startsWith('VOUCHER_') || error.code === 'MIN_ORDER_VALUE_NOT_MET');
        // A concurrent replay can see the first request's committed voucher use before inserting its own order.
        if (input.idempotencyKey && (isUniqueConstraintError(error) || voucherRejected)) {
          const existing = await findExisting(prisma);
          if (existing) {
            assertMatchingRequest(existing.requestHash);
            transactionResult = { order: existing, isDuplicate: true, stockChanges: [] };
            break;
          }
        }
        if (!isOrderCodeCollision(error)) throw error;
        if (attempt >= 4) throw ApiError.conflict('Chưa cấp được mã đơn. Vui lòng gửi lại cùng yêu cầu.');
      }
    }

    if (transactionResult.isDuplicate) {
      return { order: withMenuItemNames(transactionResult.order), isDuplicate: true };
    }
    emitMenuStockChanged(transactionResult.stockChanges);
    const createdOrder = formatOrderDto(transactionResult.order);

    if (targetTable && !isGuestPrepayment) {
      emitToAll('table:statusChanged', {
        tableId: targetTable.id,
        tableNumber: targetTable.tableNumber,
        status: 'OCCUPIED',
        currentOrderId: createdOrder.id
      });
    }

    if (transactionResult.awaitingPayment || !isKitchenReady(transactionResult.order)) {
      return { order: withMenuItemNames(transactionResult.order), isDuplicate: false, awaitingPayment: true };
    }

    emitToRoom('restaurant:staff', 'order:new', { order: createdOrder });

    return { order: withMenuItemNames(transactionResult.order), isDuplicate: false };
  }

  private static async lockCheckedInReservation(tx: Prisma.TransactionClient, reservationId: number, tableId: number | null, customerId?: number | null) {
    const [visit] = await tx.$queryRaw<Array<{ id: number; customerId: number; tableId: number | null; status: string; depositStatus: string }>>`
      SELECT id, customerId, tableId, status, depositStatus FROM Reservation WHERE id = ${reservationId} FOR UPDATE`;
    if (!visit || tableId === null || visit.tableId !== tableId || visit.status !== 'CHECKED_IN' ||
        !['PAID', 'APPLIED_TO_BILL'].includes(visit.depositStatus) || (customerId !== undefined && visit.customerId !== customerId)) {
      throw ApiError.conflict('Lượt đặt không còn phục vụ đúng bàn hoặc không khớp khách. Vui lòng tải lại.');
    }
    return visit;
  }

  private static async reservationBalance(tx: Prisma.TransactionClient, reservationId: number) {
    const movements = await tx.reservationDepositTransaction.findMany({
      where: { reservationId, status: 'SUCCESS' }, select: { type: true, status: true, amount: true }
    });
    return depositBalance(movements).available;
  }

  private static async availableReservationCredit(tx: Prisma.TransactionClient, reservationId: number) {
    return Math.max(0, await this.reservationBalance(tx, reservationId));
  }

  private static async buildStaffPaymentQuote(tx: Prisma.TransactionClient, order: { id: number; finalAmount: number; reservationId: number }) {
    const availableDeposit = await this.reservationBalance(tx, order.reservationId);
    if (availableDeposit < 0) throw ApiError.conflict('Số dư cọc không hợp lệ. Cần đối soát trước khi thu.');
    const appliedDeposit = Math.min(order.finalAmount, availableDeposit);
    return { orderId: order.id, reservationId: order.reservationId, totalAmount: order.finalAmount, availableDeposit,
      appliedDeposit, amountDue: amountReceivedAfterCredit(order.finalAmount, appliedDeposit) };
  }

  static async staffPaymentQuote(orderId: number): Promise<StaffPaymentQuote> {
    // Single consistent snapshot; this read does not reserve the credit.
    return prisma.$transaction(async tx => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: {
        id: true, reservationId: true, tableId: true, customerId: true, finalAmount: true, status: true, paymentStatus: true,
        orderType: true, createdByUserId: true, payLaterAuthorized: true,
        reservation: { select: { tableId: true, customerId: true, status: true, depositStatus: true } }
      } });
      if (!order) throw ApiError.notFound('Không tìm thấy đơn hàng.');
      if (!order.reservationId || order.orderType !== 'DINE_IN' || order.status === 'CANCELLED' || order.paymentStatus !== 'UNPAID' ||
          (order.createdByUserId === null && !order.payLaterAuthorized)) throw ApiError.conflict('Đơn này không thể đối chiếu cọc để thu tại POS.');
      const visit = order.reservation;
      if (!visit || order.tableId === null || visit.status !== 'CHECKED_IN' || visit.tableId !== order.tableId || visit.customerId !== order.customerId ||
          !['PAID', 'APPLIED_TO_BILL'].includes(visit.depositStatus)) throw ApiError.conflict('Lượt đặt hoặc thông tin khách không còn khớp với đơn.');
      return this.buildStaffPaymentQuote(tx, { ...order, reservationId: order.reservationId });
    }, { isolationLevel: 'RepeatableRead' });
  }

  private static async reserveOrderItems(tx: Prisma.TransactionClient, items: FinishedStockLine[]) {
    if (items.some(item => item.finishedStockHeldQuantity !== null)) throw ApiError.conflict('Tồn thành phẩm của đơn đã được ghi nhận, cần đối soát.');
    const stockChanges = await reserveMenuStockForOrder(tx, items);
    const snapshotAt = new Date();
    const reserved = new Set(stockChanges.map(change => change.menuItemId));
    for (const item of items) await tx.orderItem.update({ where: { id: item.id }, data: {
      finishedStockHeldQuantity: reserved.has(item.menuItemId) ? item.quantity : 0,
      finishedStockHeldAt: snapshotAt,
    } });
    return stockChanges;
  }

  private static emitPrepaidOrder(order: any, stockChanges: MenuStockChange[], ingredientIds: number[] = [], lowStockAlerts:OrderInventoryChange['lowStockAlerts'] = []) {
    emitMenuStockChanged(stockChanges);
    InventoryService.emitOrderStockAlerts(lowStockAlerts);
    emitInventoryChanged({
      sourceType: 'INGREDIENT',
      sourceIds: ingredientIds,
      reason: 'ORDER_PAID',
      updatedAt: new Date().toISOString()
    });
    if (!isKitchenReady(order)) return;
    const orderDto = formatOrderDto(order);
    emitToRoom('restaurant:staff', 'order:new', { order: orderDto });
    if (order.table) emitToAll('table:statusChanged', {
      tableId: order.table.id, tableNumber: order.table.tableNumber, status: 'OCCUPIED', currentOrderId: order.id
    });
  }

  static async quoteReservationOrderPayment(orderId: number, input: ReservationOrderPaymentDeclarationInput) {
    return this.processReservationOrderPayment(orderId, input, 'QUOTE');
  }

  static async declareReservationOrderPayment(orderId: number, input: ReservationOrderPaymentDeclarationInput) {
    return this.processReservationOrderPayment(orderId, input, 'DECLARE');
  }

  private static async processReservationOrderPayment(
    orderId: number, input: ReservationOrderPaymentDeclarationInput, intent: 'QUOTE' | 'DECLARE'
  ) {
    const initial = await prisma.order.findUnique({ where: { id: orderId }, select: { tableId: true } });
    if (!initial?.tableId) throw ApiError.notFound('Không tìm thấy đơn gắn với bàn');
    const tableId = initial.tableId;
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${tableId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id: orderId }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
      if (!current || !current.reservationId || current.tableId !== tableId || current.createdByUserId !== null) throw ApiError.notFound('Không tìm thấy order đặt bàn');
      const reservation = await ReservationsService.requireCheckedInToken(tx, input.reservationAccessToken, current.tableId);
      if (reservation.id !== current.reservationId) throw ApiError.notFound('Order không thuộc mã đặt bàn này');
      if (current.status !== 'PENDING' || current.payLaterAuthorized) throw ApiError.conflict('Order không còn chờ thanh toán trước');
      if (current.paymentStatus === 'WAITING_CONFIRMATION') {
        const pending = await tx.orderPaymentTransaction.findFirst({ where: { orderId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
        if (!pending) throw ApiError.conflict('Không tìm thấy giao dịch chờ xác nhận');
        return { order: current, amountDue: pending.amount, changed: false };
      }
      if (current.paymentStatus !== 'UNPAID') throw ApiError.conflict('Order không còn chờ thanh toán trước');

      const availableCredit = await this.availableReservationCredit(tx, reservation.id);
      const appliedDeposit = Math.min(current.finalAmount, availableCredit);
      const amountDue = amountReceivedAfterCredit(current.finalAmount, appliedDeposit);
      if (intent === 'DECLARE' && input.expectedAmount !== undefined && input.expectedAmount !== amountDue) {
        throw ApiError.conflict('Số tiền đã thay đổi. Nếu đã chuyển khoản, vui lòng liên hệ thu ngân để đối chiếu, không chuyển lại.');
      }
      // Check before asking the guest to transfer; final settlement checks again under lock.
      if (amountDue > 0 && intent === 'QUOTE') {
        await checkOrderIngredientStock(tx, current.items, { publicOrder: true });
        const menuItems = await tx.menuItem.findMany({ where: { id: { in: current.items.map(item => item.menuItemId) } }, select: { id: true, trackStock: true } });
        await validateTrackedMenuStockForOrder(tx, current.items, new Set(menuItems.filter(item => item.trackStock).map(item => item.id)));
        return { order: current, amountDue, changed: false };
      }
      if (amountDue > 0) {
        await tx.orderPaymentTransaction.create({ data: { orderId, status: 'PENDING', amount: amountDue, paymentMethod: 'BANK_TRANSFER' } });
        const order = await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'WAITING_CONFIRMATION' }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
        await AuditService.logInTransaction(tx, {
          action: 'RESERVATION_ORDER_PAYMENT_DECLARED', targetType: 'Order', targetId: orderId,
          metadata: { reservationId: reservation.id, amountDue }
        });
        return { order, amountDue, changed: true };
      }

      const stockChanges = await this.reserveOrderItems(tx, current.items);
      if (appliedDeposit > 0) {
        await tx.reservationDepositTransaction.create({ data: {
          reservationId: reservation.id, orderId, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: appliedDeposit,
          reason: 'Dùng tiền cọc trả trước cho order', confirmedAt: new Date()
        } });
        await tx.reservation.update({ where: { id: reservation.id }, data: { depositStatus: 'APPLIED_TO_BILL' } });
      }
      const paidAt = new Date();
      const order = await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'PAID', paidAt }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
      const inventoryChange = await InventoryService.deductInventoryForOrder(tx, order.id, current.items, true);
      await tx.diningTable.update({ where: { id: current.tableId }, data: { currentOrderId: orderId, status: 'OCCUPIED' } });
      await AuditService.logInTransaction(tx, {
        action: 'RESERVATION_ORDER_PAID_BY_DEPOSIT', targetType: 'Order', targetId: orderId,
        metadata: { reservationId: reservation.id, appliedDeposit }
      });
      const commission = await EmployeeCommissionRecognitionService.recognizePaidOrder(tx, order.id, paidAt);
      return { order, amountDue: 0, changed: true, settled: { stockChanges, inventoryChange, commissionChanged: commission.changed } };
    });
    if (result.settled) {
      this.emitPrepaidOrder(result.order, result.settled.stockChanges, result.settled.inventoryChange.ingredientIds, result.settled.inventoryChange.lowStockAlerts);
      if (result.settled.commissionChanged) emitToAll('employee-commission:changed', { revision: Date.now(), branchId: 1, reason: 'PAYMENT_RECOGNIZED', affectedPlanIds: [], affectedEmployeeIds: [], affectedOrderItemIds: result.order.items.map((item: { id: number }) => item.id), updatedAt: new Date().toISOString() });
    }
    if (result.changed) {
      emitToAll('reservations:changed', { ids: [result.order.reservationId], updatedAt: new Date().toISOString() });
      emitToAll('order:paymentChanged', { orderId, paymentStatus: result.order.paymentStatus, updatedAt: new Date().toISOString() });
    }
    const transferContent = `THU ${result.order.code}`;
    return {
      order: withMenuItemNames(result.order), paymentStatus: result.order.paymentStatus, amountDue: result.amountDue, transferContent,
      paymentInstructions: result.order.paymentStatus === 'UNPAID' && result.amountDue > 0
        ? getVietQrInstructions(result.amountDue, transferContent) : null
    };
  }

  static async confirmReservationOrderPayment(orderId: number, input: ConfirmOrderPaymentInput, actorId: number, actorName: string, actorRole: 'ADMIN' | 'CASHIER' = 'CASHIER') {
    try {
      const initial = await prisma.order.findUnique({ where: { id: orderId }, select: { tableId: true } });
    if (!initial?.tableId) throw ApiError.notFound('Không tìm thấy đơn gắn với bàn');
    const tableId = initial.tableId;
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${tableId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
        const current = await tx.order.findUnique({ where: { id: orderId }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
        if (!current || !current.reservationId || current.tableId !== tableId || current.createdByUserId !== null) throw ApiError.notFound('Không tìm thấy order đặt bàn');
        await tx.$queryRaw`SELECT id FROM Reservation WHERE id = ${current.reservationId} FOR UPDATE`;
        const reservation = await tx.reservation.findUnique({ where: { id: current.reservationId } });
        if (!reservation || reservation.status !== 'CHECKED_IN' || reservation.tableId !== current.tableId) throw ApiError.conflict('Order không còn thuộc lượt đặt bàn đang check-in');
        if (current.status !== 'PENDING' || current.paymentStatus !== 'WAITING_CONFIRMATION') throw ApiError.conflict('Order không còn chờ xác nhận thanh toán');
        const pending = await tx.orderPaymentTransaction.findFirst({ where: { orderId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
        if (!pending) throw ApiError.conflict('Không tìm thấy giao dịch thanh toán đang chờ');

        const availableCredit = await this.availableReservationCredit(tx, reservation.id);
        const appliedDeposit = Math.min(current.finalAmount, availableCredit);
        const amountDue = amountReceivedAfterCredit(current.finalAmount, appliedDeposit);
        if (input.amount !== pending.amount || input.amount !== amountDue) throw ApiError.conflict('Số tiền chuyển khoản đã thay đổi; cần tạo lại yêu cầu thanh toán');
        const stockChanges = await this.reserveOrderItems(tx, current.items);
        const now = new Date();
        if (appliedDeposit > 0) {
          await tx.reservationDepositTransaction.create({ data: {
            reservationId: reservation.id, orderId, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: appliedDeposit,
            reason: 'Dùng tiền cọc trả trước cho order', confirmedByUserId: actorId, confirmedAt: now
          } });
          await tx.reservation.update({ where: { id: reservation.id }, data: { depositStatus: 'APPLIED_TO_BILL' } });
        }

        const financialAccountId = await resolveCashbookAccountForPayment(tx, 'BANK_TRANSFER', input.financialAccountId);
        const payment = await tx.orderPaymentTransaction.create({ data: {
          orderId, status: 'SUCCESS', amount: input.amount, paymentMethod: 'BANK_TRANSFER',
          financialAccountId, externalReference: input.externalReference, confirmedByUserId: actorId, confirmedAt: now
        } });
        const category = await tx.cashFlowCategory.findUniqueOrThrow({ where: { code: 'CUSTOMER_PAYMENT' } });
        const voucher = financialAccountId === null ? null : await CashbookPostingService.post(tx, {
          direction: 'RECEIPT', amount: payment.amount, accountId: financialAccountId, categoryId: category.id,
          paymentMethod: 'BANK_TRANSFER', occurredAt: now, sourceType: 'ORDER_PAYMENT',
          sourceTransactionId: payment.id, sourceCode: current.code,
          counterpartyType: current.customerId ? 'CUSTOMER' : null, counterpartyId: current.customerId,
          note: 'Khách thanh toán trước order đặt bàn'
        }, { id: actorId, name: actorName, role: actorRole });
        const order = await tx.order.update({ where: { id: orderId }, data: {
          paymentStatus: 'PAID', paymentMethod: 'BANK_TRANSFER', paidAt: now
        }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
        const inventoryChange = await InventoryService.deductInventoryForOrder(tx, order.id, current.items);
        await tx.diningTable.update({ where: { id: current.tableId }, data: { currentOrderId: orderId, status: 'OCCUPIED' } });
        await AuditService.logInTransaction(tx, {
          action: 'RESERVATION_ORDER_PREPAYMENT_CONFIRMED', targetType: 'Order', targetId: orderId,
          actorId, actorName, metadata: { reservationId: reservation.id, amount: input.amount, appliedDeposit, externalReference: input.externalReference }
        });
        const commission = await EmployeeCommissionRecognitionService.recognizePaidOrder(tx, order.id, now, { id: actorId, name: actorName });
        return { order, stockChanges, inventoryChange, voucher, commissionChanged: commission.changed };
      });
      this.emitPrepaidOrder(result.order, result.stockChanges, result.inventoryChange.ingredientIds, result.inventoryChange.lowStockAlerts);
      emitToAll('reservations:changed', { ids: [result.order.reservationId], updatedAt: new Date().toISOString() });
      if (result.voucher) emitToAll('cashbook:changed', cashbookChangedEvent(result.voucher));
      if (result.commissionChanged) emitToAll('employee-commission:changed', { revision: Date.now(), branchId: 1, reason: 'PAYMENT_RECOGNIZED', affectedPlanIds: [], affectedEmployeeIds: [], affectedOrderItemIds: result.order.items.map((item: { id: number }) => item.id), updatedAt: new Date().toISOString() });
      return result.order;
    } catch (error) {
      if (isUniqueConstraintError(error)) throw ApiError.conflict('Mã giao dịch đã được ghi nhận hoặc tiền cọc đã được áp dụng cho order này');
      normalizeCashbookPersistenceError(error);
    }
  }

  static async rejectReservationOrderPayment(orderId: number, input: RejectOrderPaymentInput, actorId: number, actorName: string) {
    const order = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id: orderId } });
      if (!current || !current.reservationId || current.createdByUserId !== null) throw ApiError.notFound('Không tìm thấy order đặt bàn');
      if (current.status !== 'PENDING' || current.paymentStatus !== 'WAITING_CONFIRMATION') throw ApiError.conflict('Order không còn chờ xác nhận thanh toán');
      const pending = await tx.orderPaymentTransaction.findFirst({ where: { orderId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
      if (!pending) throw ApiError.conflict('Không tìm thấy giao dịch thanh toán đang chờ');
      await tx.orderPaymentTransaction.create({ data: {
        orderId, status: 'REJECTED', amount: pending.amount, paymentMethod: 'BANK_TRANSFER', reason: input.reason,
        confirmedByUserId: actorId, confirmedAt: new Date()
      } });
      const updated = await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'UNPAID' } });
      await AuditService.logInTransaction(tx, {
        action: 'RESERVATION_ORDER_PREPAYMENT_REJECTED', targetType: 'Order', targetId: orderId,
        actorId, actorName, metadata: { reason: input.reason, amount: pending.amount }
      });
      return updated;
    });
    emitToAll('order:paymentChanged', { orderId, paymentStatus: order.paymentStatus, updatedAt: new Date().toISOString() });
    return order;
  }

  static async authorizeReservationOrderPayLater(orderId: number, input: AuthorizeReservationOrderPayLaterInput, actorId: number, actorName: string) {
    const initial = await prisma.order.findUnique({ where: { id: orderId }, select: { tableId: true } });
    if (!initial) throw ApiError.notFound('Không tìm thấy đơn gắn với bàn');
    const tableId = initial.tableId;
    const result = await prisma.$transaction(async tx => {
      if (tableId) await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${tableId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id: orderId }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
      if (!current || current.tableId !== tableId) throw ApiError.notFound('Không tìm thấy đơn hoặc đơn đã chuyển bàn');
      if (current.createdByUserId !== null) {
        if (!['DINE_IN', 'TAKE_AWAY'].includes(current.orderType) || current.status !== 'PENDING' ||
            current.paymentStatus !== 'UNPAID' || current.payLaterAuthorized) {
          throw ApiError.conflict('Đơn hiện không thể được cấp quyền trả sau');
        }
        await checkOrderIngredientStock(tx, current.items);
        const order = await tx.order.update({
          where: { id: orderId }, data: { payLaterAuthorized: true },
          include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } }
        });
        await AuditService.logInTransaction(tx, {
          action: 'ORDER_PAY_LATER_AUTHORIZED', targetType: 'Order', targetId: orderId,
          actorId, actorName, metadata: { reason: input.reason, customerId: order.customerId, amount: order.finalAmount }
        });
        return { order, stockChanges: [] as MenuStockChange[] };
      }
      if (!current.reservationId || !current.tableId) throw ApiError.notFound('Không tìm thấy đơn đặt bàn');
      if (current.status !== 'PENDING' || current.paymentStatus === 'PAID' || current.payLaterAuthorized) throw ApiError.conflict('Order hiện không thể được cấp quyền trả sau');
      await tx.$queryRaw`SELECT id FROM Reservation WHERE id = ${current.reservationId} FOR UPDATE`;
      const reservation = await tx.reservation.findUnique({ where: { id: current.reservationId } });
      if (!reservation || reservation.status !== 'CHECKED_IN' || reservation.tableId !== current.tableId || !['PAID', 'APPLIED_TO_BILL'].includes(reservation.depositStatus)) {
        throw ApiError.conflict('Chỉ được cấp trả sau cho lượt đặt bàn đã check-in và có tiền cọc xác nhận');
      }
      if (current.paymentStatus === 'WAITING_CONFIRMATION') {
        const pending = await tx.orderPaymentTransaction.findMany({ where: { orderId, status: 'PENDING' } });
        for (const transaction of pending) await tx.orderPaymentTransaction.create({ data: {
          orderId, status: 'REJECTED', amount: transaction.amount, paymentMethod: transaction.paymentMethod,
          reason: `Được phép trả sau: ${input.reason}`, confirmedByUserId: actorId, confirmedAt: new Date()
        } });
      }
      const order = await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'UNPAID', payLaterAuthorized: true }, include: { items: { include: { menuItem: { select: { name: true } } } }, table: { select: { id: true, tableNumber: true } } } });
      const stockChanges = await this.reserveOrderItems(tx, current.items);
      await checkOrderIngredientStock(tx, current.items);
      await tx.diningTable.update({ where: { id: current.tableId }, data: { currentOrderId: orderId, status: 'OCCUPIED' } });
      await AuditService.logInTransaction(tx, {
        action: 'RESERVATION_ORDER_PAY_LATER_AUTHORIZED', targetType: 'Order', targetId: orderId,
        actorId, actorName, metadata: { reservationId: reservation.id, customerId: reservation.customerId, reason: input.reason, amount: current.finalAmount }
      });
      return { order, stockChanges };
    });
    this.emitPrepaidOrder(result.order, result.stockChanges);
    emitToAll('order:paymentChanged', { orderId, paymentStatus: 'UNPAID', payLaterAuthorized: true, updatedAt: new Date().toISOString() });
    if (result.order.reservationId) emitToAll('reservations:changed', { ids: [result.order.reservationId], updatedAt: new Date().toISOString() });
    return formatOrderDto(result.order);
  }

  /**
   * Thanh toan don hang va tu dong reset ban an ve AVAILABLE khi het don UNPAID
   */
  static async payOrder(orderId: number, input: PayOrderInput, actorId?: number, actorName?: string, actorRole: 'ADMIN' | 'CASHIER' = 'CASHIER') {
    const existingOrder = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { menuItem: { select: { name: true } } } } }
    });

    if (!existingOrder) {
      throw ApiError.notFound(`Đơn hàng ID ${orderId} không tồn tại`);
    }

    if (existingOrder.reservationId && existingOrder.createdByUserId === null && !existingOrder.payLaterAuthorized && existingOrder.paymentStatus !== 'PAID') {
      throw ApiError.conflict('Order QR của khách phải được xác nhận prepayment trước khi vào bếp');
    }

    // Double-pay guard (FSM check): Nếu đơn đã trả thì ném 409 CONFLICT
    if (existingOrder.paymentStatus === 'PAID') {
      throw ApiError.conflict(`Đơn hàng ID ${orderId} đã được thanh toán từ trước`);
    }

    const { order: updatedOrder, tableState, inventoryChange, voucher, commissionChanged } = await prisma.$transaction(async (tx) => {
      if (existingOrder.tableId) {
        // Serialize create/pay operations on the same table before reading its unpaid orders.
        await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${existingOrder.tableId} FOR UPDATE`;
      }

      const [lock] = await tx.$queryRaw<Array<{ reservationId: number | null; tableId: number | null; customerId: number | null }>>`
        SELECT reservationId, tableId, customerId FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      if (lock && lock.tableId !== existingOrder.tableId) throw ApiError.conflict('Đơn đã chuyển bàn, vui lòng tải lại');
      if (lock?.reservationId) await this.lockCheckedInReservation(tx, lock.reservationId, lock.tableId, lock.customerId);

      const lockedOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: { include: { menuItem: { select: { name: true } } } },
          table: { select: { id: true, tableNumber: true } }
        }
      });
      if (!lockedOrder) {
        throw ApiError.notFound(`Đơn hàng ID ${orderId} không tồn tại`);
      }

      if (lockedOrder.tableId !== existingOrder.tableId) throw ApiError.conflict('Đơn đã chuyển bàn, vui lòng tải lại');
      if (lockedOrder.status === 'CANCELLED' || lockedOrder.paymentStatus !== 'UNPAID') {
        throw ApiError.conflict('Đơn không ở trạng thái có thể thu tiền tại POS');
      }

      if (lockedOrder.reservationId && lockedOrder.createdByUserId === null && !lockedOrder.payLaterAuthorized) {
        throw ApiError.conflict('Order QR của khách phải được xác nhận prepayment hoặc cấp quyền trả sau trước khi thu tiền');
      }

      if (input.expectedInvoiceTotal !== undefined && lockedOrder.finalAmount !== input.expectedInvoiceTotal) {
        throw ApiError.conflict('Tổng tiền hóa đơn đã đổi. Tải lại hóa đơn và kiểm tra số cần thu.');
      }
      let appliedDeposit = 0;
      if (lockedOrder.reservationId) {
        const fresh = await this.buildStaffPaymentQuote(tx, { ...lockedOrder, reservationId: lockedOrder.reservationId });
        if (!input.expectedQuote || Object.keys(fresh).some(key => fresh[key as keyof StaffPaymentQuote] !== input.expectedQuote![key as keyof StaffPaymentQuote])) {
          throw ApiError.conflict('Số cọc hoặc số tiền cần thu đã thay đổi. Vui lòng tải lại số cần thu và kiểm tra trước khi xác nhận.');
        }
        appliedDeposit = fresh.appliedDeposit;
        if (appliedDeposit > 0) {
          await tx.reservationDepositTransaction.create({ data: {
            reservationId: lockedOrder.reservationId, orderId, type: 'APPLY_TO_BILL', status: 'SUCCESS', amount: appliedDeposit,
            reason: 'Dùng tiền cọc trả cho order trả sau', confirmedByUserId: actorId, confirmedAt: new Date()
          } });
          await tx.reservation.update({ where: { id: lockedOrder.reservationId }, data: { depositStatus: 'APPLIED_TO_BILL' } });
          await AuditService.logInTransaction(tx, {
            action: 'RESERVATION_DEPOSIT_APPLIED_TO_ORDER', targetType: 'Order', targetId: orderId,
            actorId, actorName, metadata: { reservationId: lockedOrder.reservationId, appliedDeposit }
          });
        }
      }

      const now = new Date();
      if (!lockedOrder.reservationId && input.expectedQuote) throw ApiError.conflict('Báo giá cọc không thuộc đơn này.');
      const amountReceived = amountReceivedAfterCredit(lockedOrder.finalAmount, appliedDeposit);
      const method = lockedOrder.reservationId && amountReceived === 0 ? null : input.paymentMethod;
      if ((amountReceived > 0 || !lockedOrder.reservationId) && !method) throw ApiError.badRequest('Cần chọn phương thức cho khoản tiền thực nhận.');
      let voucher = null;
      if (amountReceived > 0 && method) {
        const financialAccountId = await resolveCashbookAccountForPayment(tx, method, input.financialAccountId);
        const payment = await tx.orderPaymentTransaction.create({ data: {
          orderId, status: 'SUCCESS', amount: amountReceived, paymentMethod: method as PaymentMethod,
          financialAccountId, confirmedByUserId: actorId ?? null, confirmedAt: now
        } });
        const category = await tx.cashFlowCategory.findUniqueOrThrow({ where: { code: 'CUSTOMER_PAYMENT' } });
        if (financialAccountId !== null) voucher = await CashbookPostingService.post(tx, {
          direction: 'RECEIPT', amount: payment.amount, accountId: financialAccountId, categoryId: category.id,
          paymentMethod: method, occurredAt: now, sourceType: 'ORDER_PAYMENT',
          sourceTransactionId: payment.id, sourceCode: lockedOrder.code,
          counterpartyType: lockedOrder.customerId ? 'CUSTOMER' : null, counterpartyId: lockedOrder.customerId,
          note: 'Khách thanh toán order'
        }, { id: actorId ?? 0, name: actorName ?? null, role: actorRole });
      }

      const order = await tx.order.update({
        where: { id: orderId },
        data: {
          paymentStatus: 'PAID',
          paymentMethod: method ?? null,
          paidAt: now
        },
        include: { items: { include: { menuItem: { select: { name: true } } } } }
      });

      // Tu dong tru kho nguyen lieu theo cong thuc dinh luong BOM (Atomic Transaction)
      const inventoryChange = await InventoryService.deductInventoryForOrder(tx, order.id, order.items);

      const nextTableState = order.tableId ? await syncOrderTable(tx, order.tableId) : null;

      const commission = await EmployeeCommissionRecognitionService.recognizePaidOrder(tx, order.id, order.paidAt!, { id: actorId, name: actorName });
      return { order, tableState: nextTableState, inventoryChange, voucher, commissionChanged: commission.changed };
    }).catch(normalizeCashbookPersistenceError);

    emitInventoryChanged({
      sourceType: 'INGREDIENT',
      sourceIds: inventoryChange.ingredientIds,
      reason: 'ORDER_PAID',
      updatedAt: new Date().toISOString()
    });
    InventoryService.emitOrderStockAlerts(inventoryChange.lowStockAlerts);
    if (voucher) emitToAll('cashbook:changed', cashbookChangedEvent(voucher));

    // Phat su kien WebSocket realtime
    emitToAll('order:paymentChanged', {
      orderId: updatedOrder.id, status: updatedOrder.status, paymentStatus: updatedOrder.paymentStatus,
      paidAt: updatedOrder.paidAt?.toISOString(), updatedAt: updatedOrder.updatedAt.toISOString(),
    });

    if (tableState) {
      emitToAll('table:statusChanged', tableState);
    }
    if (updatedOrder.reservationId) emitToAll('reservations:changed', { ids: [updatedOrder.reservationId], updatedAt: updatedOrder.updatedAt.toISOString() });
    if (commissionChanged) emitToAll('employee-commission:changed', {
      revision: Date.now(), branchId: 1, reason: 'PAYMENT_RECOGNIZED', affectedPlanIds: [], affectedEmployeeIds: [],
      affectedOrderItemIds: updatedOrder.items.map((item: { id: number }) => item.id), updatedAt: new Date().toISOString()
    });

    return { order: withMenuItemNames(updatedOrder) };
  }

  /**
   * Lay danh sach don hang cho man hinh bep KDS hoac quan ly
   */
  static async getOrders(filter?: { status?: string[] }) {
    const requested = filter?.status ?? [];
    const statuses = requested.filter((value): value is OrderStatus =>
      Object.values(OrderStatus).includes(value as OrderStatus));
    if (statuses.length !== requested.length) throw ApiError.badRequest('Bộ lọc trạng thái đơn không hợp lệ');
    const where: Prisma.OrderWhereInput = {
      AND: [kitchenVisibleOrders, ...(statuses.length ? [{ status: { in: statuses } }] : [])],
    };

    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      include: {
        items: { include: { menuItem: { select: { name: true } } } },
        table: { select: { id: true, tableNumber: true } }
      }
    });

    return orders.map(formatOrderDto);
  }

  static async getReservationPaymentConfirmations() {
    const orders = await prisma.order.findMany({
      where: {
        reservationId: { not: null }, createdByUserId: null, status: 'PENDING', paymentStatus: { in: ['UNPAID', 'WAITING_CONFIRMATION'] },
        payLaterAuthorized: false, reservation: { is: { status: 'CHECKED_IN' } }
      },
      orderBy: { updatedAt: 'asc' },
      include: {
        items: { include: { menuItem: { select: { name: true } } } },
        table: { select: { id: true, tableNumber: true } },
        customer: { select: { id: true, name: true, phone: true } },
        reservation: { select: { id: true, code: true, contactName: true, contactPhone: true } },
        paymentTransactions: {
          where: { status: 'PENDING' }, orderBy: { createdAt: 'desc' }, take: 1,
          select: { id: true, amount: true, paymentMethod: true, createdAt: true }
        }
      }
    });
    return orders.map(order => ({
      ...formatOrderDto(order),
      reservationId: order.reservationId,
      reservation: order.reservation,
      customer: order.customer,
      paymentDeclaration: order.paymentStatus === 'WAITING_CONFIRMATION' ? order.paymentTransactions[0] ?? null : null
    }));
  }

  /**
   * Chuyen trang thai don hang theo Finite State Machine (FSM):
   * PENDING -> PREPARING -> READY -> COMPLETED
   */
  static async updateOrderStatus(orderId: number, nextStatus: 'PREPARING' | 'READY' | 'COMPLETED', userId?: number) {
    const initial = await prisma.order.findUnique({ where: { id: orderId }, select: { tableId: true } });
    if (!initial) throw ApiError.notFound('Không tìm thấy đơn hàng');
    const { updatedOrder, tableState, ingredientIds, lowStockAlerts } = await prisma.$transaction(async tx => {
      if (initial.tableId) await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${initial.tableId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: { include: { menuItem: { select: { name: true } } } },
          table: { select: { id: true, tableNumber: true } }
        }
      });

      if (!order) {
        throw ApiError.notFound(`Đơn hàng ID ${orderId} không tồn tại`);
      }

      if (order.tableId !== initial.tableId) throw ApiError.conflict('Đơn đã chuyển bàn, vui lòng tải lại');
      if (!isKitchenReady(order)) throw ApiError.orderStateInvalid('Đơn chưa đủ điều kiện vào bếp');

      // FSM State transitions: PENDING -> PREPARING -> READY -> COMPLETED
      const validTransitions: Record<string, string[]> = {
        PENDING: ['PREPARING'],
        PREPARING: ['READY'],
        READY: ['COMPLETED']
      };

      const allowed = validTransitions[order.status];
      if (!allowed || !allowed.includes(nextStatus)) {
        throw ApiError.orderStateInvalid(
          `Không thể chuyển trạng thái từ ${order.status} sang ${nextStatus}. Luồng trạng thái hợp lệ: PENDING -> PREPARING -> READY -> COMPLETED`
        );
      }

      const now = new Date();
      const data: any = { status: nextStatus };

      if (nextStatus === 'PREPARING') {
        if (!order.preparingAt) {
          data.preparingAt = now;
        }
      } else if (nextStatus === 'READY') {
        if (!order.readyAt) {
          data.readyAt = now;
        }
      } else if (nextStatus === 'COMPLETED') {
        if (!order.completedAt) {
          data.completedAt = now;
        }
      }

      const inventory = nextStatus === 'PREPARING'
        ? await InventoryService.deductInventoryForOrder(tx, order.id, order.items)
        : { ingredientIds: [] as number[], lowStockAlerts: [] };
      await claimInitialOrderReceiver(tx, orderId, userId);
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data,
        include: {
          items: { include: { menuItem: { select: { name: true } } } },
          table: { select: { id: true, tableNumber: true } }
        }
      });
      const tableState = nextStatus === 'COMPLETED' && order.tableId ? await syncOrderTable(tx, order.tableId) : null;
      return { updatedOrder, tableState, ingredientIds: inventory.ingredientIds, lowStockAlerts:inventory.lowStockAlerts };
    });

    InventoryService.emitOrderStockAlerts(lowStockAlerts);
    if (ingredientIds.length) emitInventoryChanged({ sourceType: 'INGREDIENT', sourceIds: ingredientIds,
      reason: 'ORDER_PREPARING', updatedAt: new Date().toISOString() });
    const orderDto = formatOrderDto(updatedOrder);

    // Phat su kien Socket toi room restaurant:kds va toan he thong
    const socketPayload = {
      orderId: updatedOrder.id,
      code: updatedOrder.code,
      status: updatedOrder.status,
      tableId: updatedOrder.tableId ?? updatedOrder.table?.id,
      tableNumber: updatedOrder.table?.tableNumber,
      prepTimeSec: orderDto.prepTimeSec,
      preparingAt: orderDto.preparingAt,
      readyAt: orderDto.readyAt,
      completedAt: orderDto.completedAt
    };

    emitToRoom('restaurant:kds', 'order:statusChanged', socketPayload);
    emitToAll('order:statusChanged', socketPayload);

    if (tableState) emitToAll('table:statusChanged', tableState);
    return orderDto;
  }

  static async cancelOrderItem(orderId: number, itemId: number,
    input: { quantity: number; reason: string; requestId: string }, actorId: number) {
    const sourceKey = `ITEM_CANCEL_V1:${orderId}:${itemId}:${input.requestId.toLowerCase()}`;
    const include = {
      items: { include: { menuItem: { select: { id: true, name: true, sku: true } } } },
      table: { select: { id: true, tableNumber: true } },
      deliveryPartner: { select: { id: true, code: true, name: true } },
      createdByUser: { select: { role: true } },
      _count: { select: { inventoryTransactions: true, paymentTransactions: true, returns: true } }
    } as const;
    const result = await prisma.$transaction(async tx => {
      // The KDS, payment and whole-order cancellation transitions use the same row lock.
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id: orderId }, include });
      if (!order) throw ApiError.notFound('Không tìm thấy đơn hàng');
      const item = order.items.find(line => line.id === itemId);
      if (!item) throw ApiError.notFound('Không tìm thấy dòng món trong đơn hàng');
      const replay = await tx.orderItemCancellation.findUnique({ where: { sourceKey } });
      if (replay) {
        if (replay.source !== 'ITEM_CANCEL' || replay.cancelledByUserId !== actorId ||
          replay.quantity !== input.quantity || replay.reason !== input.reason) {
          throw ApiError.conflict('Mã yêu cầu hủy đã được dùng với nội dung khác', 'IDEMPOTENCY_KEY_REUSED');
        }
        return { order, changed: false };
      }
      if (order.status !== 'PENDING' || order.paymentStatus !== 'UNPAID' ||
        order.preparingAt || order.readyAt || order.completedAt || order.cancelledAt || order.paidAt || order.voidedAt) {
        throw ApiError.orderStateInvalid('Chỉ hủy bớt món khi đơn chưa thanh toán và bếp chưa bắt đầu');
      }
      const isOrdinaryPos = order.createdByUserId !== null && order.idempotencyScope === `user:${order.createdByUserId}` &&
        (order.createdByUser?.role === 'CASHIER' || order.createdByUser?.role === 'ADMIN') &&
        (order.orderType === 'DINE_IN' || order.orderType === 'TAKE_AWAY') &&
        !order.reservationId && !order.payLaterAuthorized && !order.paymentMethod && !order.voucherId && !order.voucherCode &&
        !order.discountAmount && !order.deliveryPartnerId && !order.deliveryFee && !order.deliveryFeePaid &&
        !order._count.inventoryTransactions && !order._count.paymentTransactions && !order._count.returns;
      if (!isOrdinaryPos) throw ApiError.conflict('Đơn này không thuộc phạm vi hủy một phần tại POS');
      if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity >= item.quantity) {
        throw ApiError.badRequest('Số phần hủy phải nhỏ hơn số phần còn lại của món');
      }

      // A tracked item may have reserved MenuItem stock at creation. No reversal is safe in this slice.
      // A later menu edit (including a tracking toggle) also invalidates the historical stock assumption.
      const [menu] = await tx.$queryRaw<Array<{ trackStock: boolean | number; updatedAt: Date }>>`SELECT trackStock, updatedAt FROM MenuItem WHERE id = ${item.menuItemId} FOR UPDATE`;
      if ((item.finishedStockHeldQuantity ?? 0) > 0 || !menu || Boolean(menu.trackStock) || !(menu.updatedAt < order.createdAt)) {
        throw ApiError.conflict('Không xác minh được món chưa giữ tồn kho; chưa hỗ trợ hủy một phần');
      }

      const intMoney = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;
      const lineTotal = order.items.reduce((sum, line) => sum + line.subtotal, 0);
      const cancelledAmount = item.unitPrice * input.quantity;
      const remaining = item.quantity - input.quantity;
      const remainingSubtotal = remaining * item.unitPrice;
      const totalAmount = order.totalAmount - cancelledAmount;
      const vatAmount = Math.round(totalAmount * 0.08);
      const finalAmount = totalAmount + vatAmount;
      if (order.items.some(line => !intMoney(line.subtotal) || !intMoney(line.unitPrice) ||
        !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.subtotal !== line.unitPrice * line.quantity) ||
        ![lineTotal, cancelledAmount, remainingSubtotal, totalAmount, vatAmount, finalAmount].every(intMoney) ||
        lineTotal !== order.totalAmount || order.vatAmount !== Math.round(lineTotal * 0.08) ||
        order.finalAmount !== lineTotal + order.vatAmount) {
        throw ApiError.conflict('Giá đơn có điều chỉnh chưa hỗ trợ hủy một phần');
      }
      await tx.orderItem.update({ where: { id: itemId }, data: { quantity: remaining, subtotal: remainingSubtotal } });
      await tx.orderItemCancellation.create({ data: {
        orderId, orderItemId: itemId, menuItemId: item.menuItemId,
        menuItemSku: item.menuItem.sku, menuItemName: item.menuItem.name,
        quantity: input.quantity, unitPrice: item.unitPrice, lineAmount: cancelledAmount,
        reason: input.reason, cancelledAt: new Date(), cancelledByUserId: actorId,
        orderStatusSnapshot: 'PENDING', preparationStateSnapshot: 'NOT_STARTED',
        inventoryEffect: 'NONE', finishedStockRestoredQuantity: 0, source: 'ITEM_CANCEL', sourceKey,
      } });
      const updated = await tx.order.update({
        where: { id: orderId }, data: { totalAmount, vatAmount, finalAmount }, include,
      });
      return { order: updated, changed: true };
    });
    const order = formatOrderDto(result.order);
    if (result.changed) emitToRoom('restaurant:staff', 'order:itemsChanged', { order });
    return order;
  }

  static async voidOrder(orderId: number, input: VoidOrderInput, voidedByUserId?: number, actorName?: string) {
    const existingOrder = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        table: true,
        items: { include: { menuItem: { select: { name: true } } } }
      }
    });

    if (!existingOrder) {
      throw ApiError.notFound(`Đơn hàng ID ${orderId} không tồn tại`);
    }

    if (existingOrder.status === 'CANCELLED') {
      throw ApiError.orderStateInvalid('Đơn hàng đã bị hủy trước đó');
    }

    if (existingOrder.status === 'COMPLETED') {
      throw ApiError.orderStateInvalid('Không thể hủy đơn hàng đã hoàn tất phục vụ');
    }

    if (existingOrder.paymentStatus === 'PAID') {
      throw ApiError.orderStateInvalid('Không thể hủy đơn hàng đã thanh toán');
    }

    const { order, tableState, stockChanges, ingredientIds } = await prisma.$transaction(async (tx) => {
      if (existingOrder.tableId) {
        await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${existingOrder.tableId} FOR UPDATE`;
      }

      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`;
      const lockedOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: { include: { menuItem: { select: { sku: true, name: true } } } }, table: true }
      });

      if (!lockedOrder) {
        throw ApiError.notFound(`Đơn hàng ID ${orderId} không tồn tại`);
      }
      if (lockedOrder.status === 'CANCELLED') {
        throw ApiError.orderStateInvalid('Đơn hàng đã bị hủy trước đó');
      }
      if (lockedOrder.status === 'COMPLETED') {
        throw ApiError.orderStateInvalid('Không thể hủy đơn hàng đã hoàn tất phục vụ');
      }
      if (lockedOrder.paymentStatus !== 'UNPAID') {
        throw ApiError.orderStateInvalid('Chỉ hủy đơn chưa thanh toán; cần đối soát giao dịch đang chờ trước khi hủy');
      }

      const { stockChanges: restoredStock, restoredFinishedStockByLine, inventoryWasteId, ingredientIds, wastedOrderItemIds } =
        await settleCancellationInventory(tx, lockedOrder, input.inventoryDisposition, input.reason, voidedByUserId, input.inventoryDispositions);
      const now = new Date();
      const updatedOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          status: 'CANCELLED',
          paymentStatus: 'VOIDED',
          voidedByUserId: voidedByUserId ?? null,
          voidReason: input.reason,
          voidedAt: now,
          cancelledAt: now
        },
        include: {
          items: { include: { menuItem: { select: { name: true } } } },
          table: true
        }
      });

      const nextTableState = lockedOrder.tableId ? await syncOrderTable(tx, lockedOrder.tableId) : null;

      await VouchersService.releaseOrderQuota(tx, lockedOrder.voucherId);

      await recordOrderVoidCancellations(tx, lockedOrder, {
        reason: input.reason,
        cancelledAt: now,
        cancelledByUserId: voidedByUserId ?? null,
        restoredMenuItemIds: restoredStock.map(change => change.menuItemId),
        restoredFinishedStockByLine, inventoryWasteId, wastedOrderItemIds
      });
      await AuditService.logInTransaction(tx, {
        action: 'ORDER_VOIDED',
        targetType: 'Order',
        targetId: updatedOrder.id,
        actorId: voidedByUserId,
        actorName,
        metadata: {
          code: updatedOrder.code,
          reason: input.reason,
          totalAmount: updatedOrder.totalAmount,
          tableNumber: updatedOrder.table?.tableNumber,
          source: 'ORDER_VOID',
          trigger: 'MANUAL'
        }
      });

      // Only this committed result may be used to publish inventory/KDS/order/table notifications.
      return { order: updatedOrder, tableState: nextTableState, stockChanges: restoredStock, ingredientIds };
    });

    emitInventoryChanged({
      sourceType: 'MENU_ITEM',
      sourceIds: [...new Set(order.items.map(item => item.menuItemId))],
      reason: 'ORDER_VOIDED',
      updatedAt: new Date().toISOString()
    });
    emitMenuStockChanged(stockChanges);
    if (ingredientIds.length) emitInventoryChanged({ sourceType: 'INGREDIENT', sourceIds: ingredientIds,
      reason: 'ORDER_VOIDED', updatedAt: new Date().toISOString() });
    const orderDto = formatOrderDto(order);

    const socketPayload = {
      orderId: orderDto.id,
      code: orderDto.code,
      status: orderDto.status,
      tableId: orderDto.tableId,
      tableNumber: orderDto.tableNumber,
      cancelledAt: orderDto.cancelledAt
    };

    emitToRoom('restaurant:kds', 'order:statusChanged', socketPayload);
    emitToAll('order:statusChanged', socketPayload);

    if (tableState) {
      emitToAll('table:statusChanged', tableState);
    }

    return { order: orderDto };
  }

  /**
   * Tu dong huy cac don hang PENDING qua timeoutMinutes (mac dinh 60 phut)
   * voi ly do qua gio, kem cap nhat giai phong ban va phat su kien Socket.io
   */
  static async autoCancelExpiredOrders(timeoutMinutes: number = 60) {
    if (!Number.isSafeInteger(timeoutMinutes) || timeoutMinutes < 1 || timeoutMinutes > 1440) {
      throw ApiError.badRequest('Thời gian hết hạn phải là số nguyên từ 1 đến 1440 phút');
    }
    const cutoffDate = new Date(Date.now() - timeoutMinutes * 60 * 1000);

    const expiredOrders = await prisma.order.findMany({
      where: {
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        payLaterAuthorized: false,
        orderType: { in: ['DINE_IN', 'TAKE_AWAY'] },
        createdAt: { lte: cutoffDate }
      },
      include: {
        table: true
      }
    });

    if (expiredOrders.length === 0) {
      return {
        cancelledCount: 0,
        cancelledOrderIds: []
      };
    }

    const cancelledOrderIds: number[] = [];
    const now = new Date();
    const defaultReason = timeoutMinutes === 60
      ? 'Quá thời gian: Hơn 1 giờ chưa cập nhật trạng thái'
      : `Quá thời gian: Hơn ${timeoutMinutes} phút chưa cập nhật trạng thái`;

    for (const expOrder of expiredOrders) {
      try {
        const transactionResult = await prisma.$transaction(async (tx) => {
          if (expOrder.tableId) {
            await tx.$queryRaw`SELECT id FROM DiningTable WHERE id = ${expOrder.tableId} FOR UPDATE`;
          }

          await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${expOrder.id} FOR UPDATE`;
          const lockedOrder = await tx.order.findUnique({
            where: { id: expOrder.id },
            include: { items: { include: { menuItem: { select: { sku: true, name: true } } } }, table: true }
          });

          if (!lockedOrder || lockedOrder.status !== 'PENDING' || lockedOrder.paymentStatus !== 'UNPAID') {
            return null;
          }
          if (lockedOrder.payLaterAuthorized || lockedOrder.orderType === 'DELIVERY' || lockedOrder.createdAt > cutoffDate) return null;

          const { stockChanges: restoredStock, restoredFinishedStockByLine } = await restoreMenuStockForOrder(
            tx, lockedOrder.items, hasReservedMenuStock(lockedOrder),
          );
          const updatedOrder = await tx.order.update({
            where: { id: lockedOrder.id },
            data: {
              status: 'CANCELLED',
              paymentStatus: 'VOIDED',
              voidedByUserId: null,
              voidReason: defaultReason,
              voidedAt: now,
              cancelledAt: now
            },
            include: {
              items: { include: { menuItem: { select: { name: true } } } },
              table: true
            }
          });

          const nextTableState = lockedOrder.tableId ? await syncOrderTable(tx, lockedOrder.tableId) : null;
          await VouchersService.releaseOrderQuota(tx, lockedOrder.voucherId);

          await recordOrderVoidCancellations(tx, lockedOrder, {
            reason: defaultReason,
            cancelledAt: now,
            cancelledByUserId: null,
            restoredMenuItemIds: restoredStock.map(change => change.menuItemId),
            restoredFinishedStockByLine
          });
          await AuditService.logInTransaction(tx, {
            action: 'ORDER_VOIDED',
            targetType: 'Order',
            targetId: updatedOrder.id,
            actorId: null,
            actorName: null,
            metadata: {
              code: updatedOrder.code,
              reason: defaultReason,
              totalAmount: updatedOrder.totalAmount,
              tableNumber: updatedOrder.table?.tableNumber,
              source: 'ORDER_VOID',
              trigger: 'AUTO_CANCEL_TIMEOUT',
              timeoutMinutes
            }
          });

          return { order: updatedOrder, tableState: nextTableState, stockChanges: restoredStock };
        });

        if (!transactionResult) continue;
        const { order, tableState, stockChanges } = transactionResult;

        cancelledOrderIds.push(order.id);

        emitInventoryChanged({
          sourceType: 'MENU_ITEM',
          sourceIds: stockChanges.map(change => change.menuItemId),
          reason: 'ORDER_VOIDED',
          updatedAt: new Date().toISOString()
        });

        const orderDto = formatOrderDto(order);
        const socketPayload = {
          orderId: orderDto.id,
          code: orderDto.code,
          status: orderDto.status,
          tableId: orderDto.tableId,
          tableNumber: orderDto.tableNumber,
          cancelledAt: orderDto.cancelledAt,
          voidReason: defaultReason
        };

        emitToRoom('restaurant:kds', 'order:statusChanged', socketPayload);
        emitToAll('order:statusChanged', socketPayload);
        emitMenuStockChanged(stockChanges);

        if (tableState) {
          emitToAll('table:statusChanged', tableState);
        }
      } catch (err) {
        console.error(`[AutoCancel] Loi khi tu dong huy don ID ${expOrder.id}:`, err);
      }
    }

    return {
      cancelledCount: cancelledOrderIds.length,
      cancelledOrderIds
    };
  }
}

function withMenuItemNames(order: any) {
  if (!Array.isArray(order.items)) return order;
  return {
    ...order,
    items: order.items.map((item: any) => ({
      ...item,
      menuItemName: item.menuItem?.name ?? item.menuItemName ?? `Món #${item.menuItemId}`
    }))
  };
}

function formatOrderDto(order: any) {
  const orderItems = Array.isArray(order.items) ? order.items : [];
  let prepTimeSec: number | null = null;
  if (order.readyAt && order.preparingAt) {
    prepTimeSec = Math.max(0, Math.round((new Date(order.readyAt).getTime() - new Date(order.preparingAt).getTime()) / 1000));
  } else if (order.readyAt) {
    prepTimeSec = Math.max(0, Math.round((new Date(order.readyAt).getTime() - new Date(order.createdAt).getTime()) / 1000));
  }

  return {
    id: order.id,
    code: order.code,
    parentOrderId: order.parentOrderId ?? null,
    tableSessionId: order.tableSessionId ?? null,
    orderType: order.orderType,
    status: order.status,
    receivedByEmployeeId: order.receivedByEmployeeId ?? null,
    tableId: order.tableId,
    tableNumber: order.table?.tableNumber ?? null,
    deliveryPartnerId: order.deliveryPartnerId ?? null,
    deliveryPartner: order.deliveryPartner ? { id: order.deliveryPartner.id, code: order.deliveryPartner.code, name: order.deliveryPartner.name } : null,
    deliveryAddress: order.deliveryAddress ?? null,
    deliveryFee: order.deliveryFee ?? 0,
    deliveryFeePaid: order.deliveryFeePaid ?? 0,
    buzzerNumber: order.buzzerNumber ?? null,
    totalAmount: order.totalAmount,
    discountAmount: order.discountAmount ?? 0,
    voucherId: order.voucherId ?? null,
    voucherCode: order.voucherCode ?? null,
    vatAmount: order.vatAmount,
    finalAmount: order.finalAmount,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    payLaterAuthorized: order.payLaterAuthorized ?? false,
    paidAt: order.paidAt ? (order.paidAt instanceof Date ? order.paidAt.toISOString() : order.paidAt) : null,
    notes: order.notes,
    createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : order.createdAt,
    updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : order.updatedAt,
    preparingAt: order.preparingAt ? (order.preparingAt instanceof Date ? order.preparingAt.toISOString() : order.preparingAt) : null,
    readyAt: order.readyAt ? (order.readyAt instanceof Date ? order.readyAt.toISOString() : order.readyAt) : null,
    completedAt: order.completedAt ? (order.completedAt instanceof Date ? order.completedAt.toISOString() : order.completedAt) : null,
    cancelledAt: order.cancelledAt ? (order.cancelledAt instanceof Date ? order.cancelledAt.toISOString() : order.cancelledAt) : null,
    prepTimeSec,
    voidedByUserId: order.voidedByUserId ?? null,
    voidReason: order.voidReason ?? null,
    voidedAt: order.voidedAt ? (order.voidedAt instanceof Date ? order.voidedAt.toISOString() : order.voidedAt) : null,
    items: orderItems.map((item: any) => ({
      id: item.id,
      orderId: item.orderId,
      menuItemId: item.menuItemId,
      menuItemName: item.menuItem?.name ?? item.menuItemName ?? `Món #${item.menuItemId}`,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
      selectedModifiersJson: item.selectedModifiersJson,
      notes: item.notes
    }))
  };
}
