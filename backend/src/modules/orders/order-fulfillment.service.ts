import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { emitToAll, emitToRoom } from '../../lib/socket';
import { AuditService } from '../audit/audit.service';
import { checkOrderIngredientStock } from '../inventory/order-ingredient-stock';
import { isKitchenReady, orderFulfillmentCapabilities, syncOrderTable, tableBlockingOrders } from './order-workflow';
import type { UpdateOrderFulfillmentInput } from './orders.schemas';
import { randomUUID } from 'crypto';

export class OrderFulfillmentService {
  static async update(id: number, input: UpdateOrderFulfillmentInput, actor: { id: number; name?: string | null }) {
    const initial = await prisma.order.findUnique({ where: { id }, select: { tableId: true } });
    if (!initial) throw ApiError.notFound('Không tìm thấy đơn hàng');

    const tableId = input.orderType === 'DINE_IN' ? input.tableId : null;
    const delivery = input.orderType === 'DELIVERY' ? input : null;
    const deliveryFee = delivery?.deliveryFee ?? 0;
    const deliveryPartnerId = delivery?.deliveryPartnerId ?? null;
    const deliveryAddress = delivery?.deliveryAddress ?? null;
    const tableIds = [...new Set([initial.tableId, tableId].filter((value): value is number => value !== null))].sort((a, b) => a - b);

    const result = await prisma.$transaction(async tx => {
      // Order creation, payment and KDS already lock the table before the order.
      if (tableIds.length) await tx.$queryRaw`SELECT id FROM DiningTable WHERE id IN (${Prisma.join(tableIds)}) ORDER BY id FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${id} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id } });
      if (!order) throw ApiError.notFound('Không tìm thấy đơn hàng');
      if (order.tableId !== initial.tableId || order.updatedAt.getTime() !== Date.parse(input.expectedUpdatedAt)) {
        throw ApiError.conflict('Đơn đã thay đổi ở phiên khác. Tải lại chi tiết đơn trước khi cập nhật.');
      }

      const movingTable = order.tableId !== tableId;
      const changingType = order.orderType !== input.orderType;
      const changingDelivery = order.deliveryPartnerId !== deliveryPartnerId || order.deliveryAddress !== deliveryAddress || order.deliveryFee !== deliveryFee;
      const capabilities = orderFulfillmentCapabilities(order);
      if ((changingType || changingDelivery) && !capabilities.canChangeType) {
        throw ApiError.orderStateInvalid('Chỉ đổi hình thức phục vụ hoặc thông tin giao của đơn POS chưa thu tiền và chưa chuẩn bị.');
      }
      if (!changingType && movingTable && !capabilities.canMoveTable) {
        throw ApiError.orderStateInvalid('Đơn này không đủ điều kiện chuyển bàn.');
      }
      if (!movingTable && !changingType && !changingDelivery) return { changed: false, tables: [] };
      if ((movingTable || changingType) && (order.parentOrderId || (order.tableSessionId && await tx.order.findFirst({ where: { parentOrderId: id }, select: { id: true } })))) {
        throw ApiError.conflict('Đơn đã có liên kết gọi thêm. Dùng Chuyển bàn cho toàn bộ lượt dùng bàn.');
      }

      if ((changingType || changingDelivery) && await tx.orderPaymentTransaction.findFirst({
        where: { orderId: id, status: { in: ['PENDING', 'SUCCESS'] } }, select: { id: true }
      })) throw ApiError.conflict('Đơn đã có giao dịch thu tiền cần đối soát.');

      if (movingTable && tableIds.length && await tx.reservation.findFirst({
        where: { tableId: { in: tableIds }, status: 'CHECKED_IN' }, select: { id: true }
      })) throw ApiError.conflict('Bàn nguồn hoặc bàn đích đang có lượt đặt bàn đã nhận khách.');

      if (movingTable && tableId !== null) {
        const target = await tx.diningTable.findUnique({ where: { id: tableId }, select: { isActive: true, status: true } });
        if (!target?.isActive || target.status !== 'AVAILABLE' || await tx.order.findFirst({
          where: { tableId, ...tableBlockingOrders }, select: { id: true }
        })) throw ApiError.conflict('Bàn đích không còn trống hoặc không khả dụng. Vui lòng chọn bàn khác.');
      }

      if (delivery) {
        await tx.$queryRaw`SELECT id FROM DeliveryPartner WHERE id = ${delivery.deliveryPartnerId} FOR UPDATE`;
        const partner = await tx.deliveryPartner.findUnique({ where: { id: delivery.deliveryPartnerId }, select: { isActive: true } });
        if (!partner?.isActive) throw ApiError.conflict('Đối tác giao hàng không khả dụng. Vui lòng chọn đối tác khác.');
      }

      const finalAmount = order.finalAmount - order.deliveryFee + deliveryFee;
      if (!Number.isSafeInteger(finalAmount) || finalAmount < 0 || finalAmount > 2_147_483_647) {
        throw ApiError.badRequest('Tổng tiền sau khi cập nhật phí giao hàng không hợp lệ.');
      }
      if (!isKitchenReady(order) && isKitchenReady({ ...order, orderType: input.orderType })) {
        const items = await tx.orderItem.findMany({ where: { orderId: id }, select: { menuItemId: true, quantity: true } });
        await checkOrderIngredientStock(tx, items);
      }

      const nextSessionId = movingTable ? (tableId === null ? null : randomUUID()) : order.tableSessionId;
      await tx.order.update({ where: { id }, data: {
        ...(movingTable ? { tableSessionId: nextSessionId } : {}),
        tableId, orderType: input.orderType, deliveryPartnerId, deliveryAddress, deliveryFee, finalAmount,
        ...(changingType ? { buzzerNumber: null } : {}),
        updatedAt: new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1))
      } });
      if (movingTable && tableId !== null) {
        await tx.diningTable.update({ where: { id: tableId }, data: { currentSessionId: nextSessionId } });
      }
      const tables = [];
      if (movingTable && order.tableId !== null) tables.push(await syncOrderTable(tx, order.tableId, true));
      if (movingTable && tableId !== null) tables.push(await syncOrderTable(tx, tableId));
      await AuditService.logInTransaction(tx, {
        action: 'ORDER_FULFILLMENT_CHANGED', targetType: 'Order', targetId: id, actorId: actor.id, actorName: actor.name,
        metadata: {
          orderCode: order.code,
          before: { orderType: order.orderType, tableId: order.tableId, deliveryPartnerId: order.deliveryPartnerId, deliveryFee: order.deliveryFee, finalAmount: order.finalAmount },
          after: { orderType: input.orderType, tableId, deliveryPartnerId, deliveryFee, finalAmount },
          deliveryAddressChanged: order.deliveryAddress !== deliveryAddress
        }
      });
      return { changed: true, tables };
    });

    for (const table of result.tables) emitToAll('table:statusChanged', table);
    if (result.changed) emitToRoom('restaurant:staff', 'order:fulfillmentChanged', { orderIds: [id] });
    return { orderId: id };
  }
}
