import { prisma } from '../../config/prisma';
import { GetAuditLogsQuery } from './audit.schemas';
import { Prisma } from '@prisma/client';

export interface LogAuditInput {
  action: string;
  targetType: string;
  targetId?: number | null;
  actorId?: number | null;
  actorName?: string | null;
  metadata?: any;
}

export class AuditService {
  static async logInTransaction(tx: Prisma.TransactionClient, input: LogAuditInput) {
    let finalActorName = input.actorName;
    if (!finalActorName && input.actorId) {
      const user = await tx.user.findUnique({ where: { id: input.actorId }, select: { name: true, username: true } });
      finalActorName = user?.name || user?.username || null;
    }
    return tx.auditLog.create({ data: { action: input.action, targetType: input.targetType, targetId: input.targetId ?? null, actorId: input.actorId ?? null, actorName: finalActorName ?? null, metadata: input.metadata ?? undefined } });
  }

  /**
   * Ghi log he thong cho cac hanh dong quan tri (Menu, Image, Order Void)
   */
  static async log(input: LogAuditInput) {
    try {
      let finalActorName = input.actorName;
      if (!finalActorName && input.actorId) {
        const user = await prisma.user.findUnique({
          where: { id: input.actorId },
          select: { name: true, username: true }
        });
        finalActorName = user?.name || user?.username || null;
      }

      return await prisma.auditLog.create({
        data: {
          action: input.action,
          targetType: input.targetType,
          targetId: input.targetId ?? null,
          actorId: input.actorId ?? null,
          actorName: finalActorName ?? null,
          metadata: input.metadata ?? undefined
        }
      });
    } catch (error) {
      console.error('[AuditService.log] Failed to write audit log:', error);
      return null;
    }
  }

  /**
   * Lay danh sach audit log phan trang va loc theo action / targetType (Admin only)
   */
  static async getLogs(query: GetAuditLogsQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const filters: Prisma.AuditLogWhereInput[] = [];
    switch (query.category) {
      case 'MENU':
        filters.push({ OR: [
          { targetType: { in: ['MenuItem', 'MenuCategory'] }, action: { notIn: ['MENU_RECIPE_UPDATED', 'MENU_IMAGE_UPLOADED'] } },
          { action: { startsWith: 'PRICE_LIST_' } }
        ] });
        break;
      case 'INVENTORY':
        filters.push({ OR: [
          { targetType: { in: ['Ingredient', 'PurchaseReceipt', 'PurchaseReturn', 'Supplier', 'SupplierPayment'] } },
          { action: { startsWith: 'INVENTORY_' } },
          { action: { in: ['MENU_RECIPE_UPDATED', 'KITCHEN_WASTE_RECORDED'] } }
        ] });
        break;
      case 'IMAGE':
        filters.push({ action: { in: ['MENU_IMAGE_UPLOADED', 'EMPLOYEE_AVATAR_UPLOADED'] } });
        break;
      case 'ORDER':
        filters.push({ OR: [{ targetType: { in: ['Order', 'OrderItem', 'OrderReturn'] } }, { action: 'TABLE_TRANSFERRED' }] });
        break;
      case 'ACCOUNT':
        filters.push({ targetType: 'User' });
        break;
      case 'STAFF':
        filters.push({ OR: [{ action: { startsWith: 'EMPLOYEE_' } }, { action: { startsWith: 'ATTENDANCE_' } }] });
        break;
      case 'RESERVATION':
        filters.push({ OR: [{ targetType: 'Reservation' }, { action: { startsWith: 'RESERVATION_' } }] });
        break;
      case 'CASHBOOK':
        filters.push({ action: { startsWith: 'CASHBOOK_' } });
        break;
    }
    if (query.action) filters.push({ action: query.action });
    if (query.targetType) filters.push({ targetType: query.targetType });
    if (query.targetId !== undefined) filters.push({ targetId: query.targetId });
    const where: Prisma.AuditLogWhereInput = filters.length ? { AND: filters } : {};
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      })
    ]);

    return {
      logs,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }
}
