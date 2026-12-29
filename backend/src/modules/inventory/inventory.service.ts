import { PrismaClient, Prisma } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma';
import { ApiError } from '../../lib/api-error';
import { emitToRoom } from '../../lib/socket';
import { AuditService } from '../audit/audit.service';
import {
  createIngredientSchema,
  CreateIngredientDto,
  UpdateIngredientDto,
  StockInDto,
  ExcelCommitDto,
  KitchenWasteDto
} from './inventory.schemas';
import {
  calculateNewWeightedAverageCost,
  grossQuantityRequired,
  menuItemCosting
} from './inventory.math';
import {
  parseExcelBuffer,
  generateTemplateWorkbook,
  exportInventoryWorkbook
} from './inventory.excel';
import { lockCurrentIngredients } from './ingredient-stock-lock';
import { checkOrderIngredientStock } from './order-ingredient-stock';
import { emitInventoryChanged } from './inventory.events';

export interface IngredientFilter {
  search?: string;
  lowStockOnly?: boolean;
  negativeStockOnly?: boolean;
}

export interface ExcelPreviewRow {
  rowNumber: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  costPerUnit: number;
  projectedStock: number;
  projectedCost: number;
  note?: string;
}

export interface ExcelErrorRow {
  rowNumber: number;
  sku: string;
  name?: string;
  unit?: string;
  quantity: number;
  costPerUnit: number;
  error: string;
}

export interface ExcelPreviewResult {
  fileName: string;
  totalRows: number;
  validRows: ExcelPreviewRow[];
  errorRows: ExcelErrorRow[];
}

export type OrderInventoryChange = { totalOrderCogs:number; ingredientIds:number[]; lowStockAlerts:Array<{
  id:number;sku:string;name:string;unit:string;currentStock:number;minThreshold:number;isDepleted:boolean
}> };

export class InventoryService {
  /**
   * Lay danh sach nguyen vat lieu kem bo loc va trang thai canh bao
   */
  static async getIngredients(filter?: IngredientFilter, db: PrismaClient = defaultPrisma) {
    const where: Prisma.IngredientWhereInput = {
      isActive: true
    };

    if (filter?.search) {
      const s = filter.search.trim();
      where.OR = [
        { sku: { contains: s } },
        { name: { contains: s } }
      ];
    }

    const items = await db.ingredient.findMany({
      where,
      orderBy: { sku: 'asc' }
    });

    // Tinh toan metadata & badges
    const processed = items.map((ing) => {
      const isNegative = ing.currentStock < 0;
      const isLowStock = !isNegative && ing.currentStock <= ing.minThreshold;
      const totalValue = Math.round(ing.currentStock * ing.costPerUnit);

      return {
        ...ing,
        isNegative,
        isLowStock,
        totalValue
      };
    });

    if (filter?.negativeStockOnly) {
      return processed.filter(i => i.isNegative);
    }
    if (filter?.lowStockOnly) {
      return processed.filter(i => i.isLowStock || i.isNegative);
    }

    return processed;
  }

  /**
   * Chi tiet 1 nguyen lieu kem lich su giao dich gan nhat
   */
  static async getIngredientById(id: number, db: PrismaClient = defaultPrisma) {
    const ing = await db.ingredient.findUnique({
      where: { id },
      include: {
        inventoryTransactions: {
          orderBy: { createdAt: 'desc' },
          take: 30
        }
      }
    });

    if (!ing) {
      throw ApiError.notFound('Nguyên liệu không tồn tại');
    }

    return {
      ...ing,
      isNegative: ing.currentStock < 0,
      isLowStock: ing.currentStock >= 0 && ing.currentStock <= ing.minThreshold,
      totalValue: Math.round(ing.currentStock * ing.costPerUnit)
    };
  }

  /**
   * Tao moi nguyen vat lieu
   */
  static async createIngredient(
    rawDto: CreateIngredientDto,
    db: PrismaClient = defaultPrisma,
    userId?: number,
    userName?: string
  ) {
    const dto = createIngredientSchema.parse(rawDto);
    const existing = await db.ingredient.findUnique({
      where: { sku: dto.sku }
    });

    if (existing) {
      throw ApiError.conflict(`Mã nguyên liệu SKU '${dto.sku}' đã tồn tại`);
    }

    const created = await db.ingredient.create({
      data: {
        sku: dto.sku,
        name: dto.name,
        unit: dto.unit,
        currentStock: dto.currentStock,
        minThreshold: dto.minThreshold,
        costPerUnit: dto.costPerUnit,
        isActive: true
      }
    });

    // Neu co ton kho ban dau > 0, tao transaction STOCK_IN
    if (dto.currentStock > 0) {
      await db.inventoryTransaction.create({
        data: {
          ingredientId: created.id,
          type: 'STOCK_IN',
          quantity: dto.currentStock,
          costAmount: Math.round(dto.currentStock * dto.costPerUnit),
          note: 'Tồn kho ban đầu khi tạo nguyên liệu',
          createdByUserId: userId
        }
      });
    }

    await AuditService.log({
      action: 'INGREDIENT_CREATED',
      targetType: 'Ingredient',
      targetId: created.id,
      actorId: userId,
      actorName: userName,
      metadata: {
        sku: created.sku,
        name: created.name,
        unit: created.unit,
        stock: created.currentStock,
        costPerUnit: created.costPerUnit,
        minThreshold: created.minThreshold
      }
    });

    return created;
  }

  /**
   * Cap nhat thong tin nguyen lieu
   */
  static async updateIngredient(
    id: number,
    dto: UpdateIngredientDto,
    userId?: number,
    userName?: string,
    db: PrismaClient = defaultPrisma
  ) {
    const existing = await db.ingredient.findUnique({ where: { id } });
    if (!existing) {
      throw ApiError.notFound('Nguyên liệu không tồn tại');
    }

    const updated = await db.ingredient.update({
      where: { id },
      data: {
        name: dto.name,
        unit: dto.unit,
        minThreshold: dto.minThreshold,
        costPerUnit: dto.costPerUnit,
        isActive: dto.isActive
      }
    });

    await AuditService.log({
      action: 'INGREDIENT_UPDATED',
      targetType: 'Ingredient',
      targetId: updated.id,
      actorId: userId,
      actorName: userName,
      metadata: {
        name: updated.name,
        unit: updated.unit,
        old: {
          name: existing.name,
          unit: existing.unit,
          costPerUnit: existing.costPerUnit,
          minThreshold: existing.minThreshold,
          isActive: existing.isActive
        },
        updated: dto
      }
    });

    emitInventoryChanged({
      sourceType: 'INGREDIENT',
      sourceIds: [updated.id],
      reason: 'INGREDIENT_UPDATED',
      updatedAt: updated.updatedAt.toISOString()
    });

    return updated;
  }

  /**
   * Nhap kho thu cong 1 nguyen lieu (Atomic Transaction)
   */
  static async stockIn(
    dto: StockInDto,
    userId?: number,
    userName?: string,
    db: PrismaClient = defaultPrisma
  ) {
    const updated = await db.$transaction(async (tx) => {
      const ing = (await lockCurrentIngredients(tx, [dto.ingredientId])).get(dto.ingredientId);

      if (!ing) {
        throw ApiError.notFound('Nguyên liệu không tồn tại');
      }

      // Tinh toan gia von binh quan & ton moi theo cong thuc dong bang Q1 & Q3
      const { newStock, newCost } = calculateNewWeightedAverageCost({
        currentStock: ing.currentStock,
        currentCost: ing.costPerUnit,
        incomingQty: dto.quantity,
        incomingCost: dto.costPerUnit
      });

      const updated = await tx.ingredient.update({
        where: { id: dto.ingredientId },
        data: {
          currentStock: newStock,
          costPerUnit: newCost
        }
      });

      const transactionCost = Math.round(dto.quantity * dto.costPerUnit);

      await tx.inventoryTransaction.create({
        data: {
          ingredientId: ing.id,
          type: 'STOCK_IN',
          quantity: dto.quantity,
          costAmount: transactionCost,
          note: dto.note || 'Nhập kho thủ công',
          createdByUserId: userId
        }
      });

      await AuditService.logInTransaction(tx, {
        action: 'INVENTORY_STOCK_IN',
        targetType: 'Ingredient',
        targetId: ing.id,
        actorId: userId,
        actorName: userName,
        metadata: {
          ingredientName: ing.name,
          unit: ing.unit,
          qty: dto.quantity,
          cost: dto.costPerUnit,
          oldStock: ing.currentStock,
          newStock,
          oldCost: ing.costPerUnit,
          newCost,
          note: dto.note
        }
      });

      return updated;
    });

    emitInventoryChanged({
      sourceType: 'INGREDIENT',
      sourceIds: [updated.id],
      reason: 'STOCK_IN',
      updatedAt: updated.updatedAt.toISOString()
    });

    return updated;
  }

  /**
   * Preview file Excel nhap hang: Parse & validate tung dong, khong block dong hop le
   */
  static async previewExcelStockIn(
    fileBase64: string,
    fileName: string,
    db: PrismaClient = defaultPrisma
  ): Promise<ExcelPreviewResult> {
    const buffer = Buffer.from(fileBase64, 'base64');
    const parsedRows = parseExcelBuffer(buffer);

    if (parsedRows.length === 0) {
      throw ApiError.badRequest('File Excel không có dữ liệu hợp lệ để nhập');
    }

    const allIngredients = await db.ingredient.findMany({
      where: { isActive: true }
    });
    const ingBySku = new Map(allIngredients.map(i => [i.sku.toUpperCase(), i]));

    const validRows: ExcelPreviewRow[] = [];
    const errorRows: ExcelErrorRow[] = [];

    for (const row of parsedRows) {
      const ing = ingBySku.get(row.sku.toUpperCase());

      if (!ing) {
        errorRows.push({
          rowNumber: row.rowNumber,
          sku: row.sku,
          name: row.name,
          unit: row.unit,
          quantity: row.quantity,
          costPerUnit: row.costPerUnit,
          error: `Mã nguyên liệu '${row.sku}' không tồn tại trong hệ thống`
        });
        continue;
      }

      if (row.unit && row.unit.toLowerCase() !== ing.unit.toLowerCase()) {
        errorRows.push({
          rowNumber: row.rowNumber,
          sku: row.sku,
          name: row.name,
          unit: row.unit,
          quantity: row.quantity,
          costPerUnit: row.costPerUnit,
          error: `Đơn vị tính '${row.unit}' không khớp với hệ thống ('${ing.unit}')`
        });
        continue;
      }

      if (row.quantity <= 0) {
        errorRows.push({
          rowNumber: row.rowNumber,
          sku: row.sku,
          name: row.name,
          unit: row.unit,
          quantity: row.quantity,
          costPerUnit: row.costPerUnit,
          error: 'Số lượng nhập phải lớn hơn 0'
        });
        continue;
      }

      if (row.costPerUnit < 0) {
        errorRows.push({
          rowNumber: row.rowNumber,
          sku: row.sku,
          name: row.name,
          unit: row.unit,
          quantity: row.quantity,
          costPerUnit: row.costPerUnit,
          error: 'Đơn giá không được nhỏ hơn 0'
        });
        continue;
      }

      // Tinh gia va ton du phong
      const { newStock, newCost } = calculateNewWeightedAverageCost({
        currentStock: ing.currentStock,
        currentCost: ing.costPerUnit,
        incomingQty: row.quantity,
        incomingCost: row.costPerUnit
      });

      validRows.push({
        rowNumber: row.rowNumber,
        sku: ing.sku,
        name: ing.name,
        unit: ing.unit,
        quantity: row.quantity,
        costPerUnit: row.costPerUnit,
        projectedStock: newStock,
        projectedCost: newCost,
        note: row.note
      });
    }

    return {
      fileName,
      totalRows: parsedRows.length,
      validRows,
      errorRows
    };
  }

  /**
   * Commit nhap kho hang loat tu file Excel
   */
  static async commitExcelStockIn(
    dto: ExcelCommitDto,
    userId?: number,
    userName?: string,
    db: PrismaClient = defaultPrisma
  ) {
    const result = await db.$transaction(async (tx) => {
      const results = [];
      const timestampStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

      // Resolve identities first, then lock all ingredient rows in numeric order before applying any quantity.
      const references = await Promise.all(dto.items.map(item => tx.ingredient.findUnique({
        where: { sku: item.sku }, select: { id: true, sku: true },
      })));
      const current = await lockCurrentIngredients(tx, references.flatMap(reference => reference ? [reference.id] : []));
      for (const [index, item] of dto.items.entries()) {
        const reference = references[index];
        const locked = reference ? current.get(reference.id) : undefined;
        const ing = locked?.sku === reference?.sku ? locked : undefined;

        if (!ing) {
          throw ApiError.badRequest(`Mã nguyên liệu '${item.sku}' không tồn tại`);
        }

        const { newStock, newCost } = calculateNewWeightedAverageCost({
          currentStock: ing.currentStock,
          currentCost: ing.costPerUnit,
          incomingQty: item.quantity,
          incomingCost: item.costPerUnit
        });

        const updated = await tx.ingredient.update({
          where: { id: ing.id },
          data: {
            currentStock: newStock,
            costPerUnit: newCost
          }
        });

        const txCost = Math.round(item.quantity * item.costPerUnit);
        const batchNote = `Nhập qua Excel - ${dto.sourceFileName} - ${timestampStr}${item.note ? ` (${item.note})` : ''}`;

        await tx.inventoryTransaction.create({
          data: {
            ingredientId: ing.id,
            type: 'STOCK_IN',
            quantity: item.quantity,
            costAmount: txCost,
            note: batchNote,
            createdByUserId: userId
          }
        });

        current.set(updated.id, updated);
        results.push(updated);
      }

      await AuditService.logInTransaction(tx, {
        action: 'INVENTORY_EXCEL_IMPORT',
        targetType: 'Ingredient',
        actorId: userId,
        actorName: userName,
        metadata: {
          sourceFileName: dto.sourceFileName,
          importedCount: dto.items.length
        }
      });

      return {
        importedCount: results.length,
        items: results
      };
    });

    emitInventoryChanged({
      sourceType: 'INGREDIENT',
      sourceIds: result.items.map(item => item.id),
      reason: 'STOCK_IN',
      updatedAt: new Date().toISOString()
    });

    return result;
  }

  /**
   * Lay cong thuc dinh luong BOM cua mot mon an
   */
  static async getRecipe(menuItemId: number, db: PrismaClient = defaultPrisma) {
    const menuItem = await db.menuItem.findUnique({
      where: { id: menuItemId }
    });

    if (!menuItem) {
      throw ApiError.notFound('Món ăn không tồn tại');
    }

    const items = await db.menuItemIngredient.findMany({
      where: { menuItemId },
      include: {
        ingredient: true
      },
      orderBy: { id: 'asc' }
    });

    const bomForCalculation = items.map(i => ({
      quantityRequired: i.quantityRequired,
      yieldPercent: i.yieldPercent,
      costPerUnit: i.ingredient.costPerUnit
    }));

    const costing = menuItemCosting(bomForCalculation, menuItem.trackStock, menuItem.basePrice);

    return {
      menuItemId: menuItem.id,
      menuItemName: menuItem.name,
      basePrice: menuItem.basePrice,
      // Keep these numeric for older clients. Nullable costing is authoritative.
      totalCost: costing.totalCost ?? 0,
      profitMargin: costing.marginPercent === null ? 0 : Math.round(costing.marginPercent * 10) / 10,
      costing,
      ingredients: items.map(i => ({
        id: i.id,
        ingredientId: i.ingredientId,
        sku: i.ingredient.sku,
        name: i.ingredient.name,
        unit: i.ingredient.unit,
        quantityRequired: i.quantityRequired,
        yieldPercent: i.yieldPercent,
        grossQuantity: grossQuantityRequired(i.quantityRequired, i.yieldPercent),
        costPerUnit: i.ingredient.costPerUnit,
        itemCost: Math.round(grossQuantityRequired(i.quantityRequired, i.yieldPercent) * i.ingredient.costPerUnit)
      }))
    };
  }

  /**
   * Cap nhat cong thuc dinh luong BOM cho mon an
   */
  static async updateRecipe(
    menuItemId: number,
    ingredients: Array<{ ingredientId: number; quantityRequired: number; yieldPercent?: number }>,
    userId?: number,
    userName?: string,
    db: PrismaClient = defaultPrisma
  ) {
    const recipe = await db.$transaction(async (tx) => {
      const menuItem = await tx.menuItem.findUnique({ where: { id: menuItemId } });
      if (!menuItem) {
        throw ApiError.notFound('Món ăn không tồn tại');
      }

      const previousIngredients = await tx.menuItemIngredient.findMany({
        where: { menuItemId },
        select: { ingredientId: true, quantityRequired: true, yieldPercent: true },
        orderBy: { ingredientId: 'asc' }
      });

      // Xoa BOM cu
      await tx.menuItemIngredient.deleteMany({
        where: { menuItemId }
      });

      // Tao BOM moi
      for (const item of ingredients) {
        if (item.quantityRequired <= 0) continue;
        const yieldPercent = item.yieldPercent ?? 100;
        if (!Number.isFinite(item.quantityRequired) || !Number.isFinite(yieldPercent) || yieldPercent <= 0 || yieldPercent > 100 || !Number.isFinite(item.quantityRequired * 100 / yieldPercent)) {
          throw ApiError.badRequest('Định lượng hoặc tỷ lệ thu hồi không hợp lệ');
        }

        await tx.menuItemIngredient.create({
          data: {
            menuItemId,
            ingredientId: item.ingredientId,
            quantityRequired: item.quantityRequired,
            yieldPercent
          }
        });
      }

      await AuditService.logInTransaction(tx, {
        action: 'MENU_RECIPE_UPDATED',
        targetType: 'MenuItem',
        targetId: menuItemId,
        actorId: userId,
        actorName: userName,
        metadata: {
          menuItemId,
          menuItemName: menuItem.name,
          ingredientsCount: ingredients.filter((i) => i.quantityRequired > 0).length,
          previousIngredients,
          nextIngredients: ingredients.filter((i) => i.quantityRequired > 0).map(item => ({
            ingredientId: item.ingredientId,
            quantityRequired: item.quantityRequired,
            yieldPercent: item.yieldPercent ?? 100
          }))
        }
      });

      return await InventoryService.getRecipe(menuItemId, tx as any);
    });

    emitInventoryChanged({
      sourceType: 'MENU_ITEM',
      sourceIds: [menuItemId],
      reason: 'RECIPE_UPDATED',
      updatedAt: new Date().toISOString()
    });

    return recipe;
  }

  /**
   * Xuat file Excel template mau
   */
  static getTemplateBuffer(): Buffer {
    return generateTemplateWorkbook();
  }

  /**
   * Xuat file Excel toan bo ton kho
   */
  static async getExportBuffer(db: PrismaClient = defaultPrisma): Promise<Buffer> {
    const ingredients = await db.ingredient.findMany({
      where: { isActive: true },
      orderBy: { sku: 'asc' }
    });

    return exportInventoryWorkbook(ingredients);
  }

  /**
   * Tu dong tru kho khi don hang thanh toan thanh cong (Atomic Order Payment Integration)
   */
  static emitOrderStockAlerts(alerts:OrderInventoryChange['lowStockAlerts']) {
    for(const alert of alerts) emitToRoom('restaurant:kds','inventory:lowStockAlert',alert);
  }

  static async deductInventoryForOrder(
    tx: Prisma.TransactionClient,
    orderId: number,
    orderItems: Array<{ id?: number; menuItemId: number; quantity: number }>,
    publicOrder = false
  ): Promise<OrderInventoryChange> {
    // Every caller holds the order lock; payment after kitchen admission must not debit twice.
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { ingredientsDeductedAt: true } });
    if (!order) throw ApiError.notFound('Không tìm thấy đơn hàng để xuất nguyên liệu.');
    if (order.ingredientsDeductedAt) return { totalOrderCogs: 0, ingredientIds: [], lowStockAlerts: [] };
    const plan = await checkOrderIngredientStock(tx, orderItems, { forDeduction: true, publicOrder });
    let totalOrderCogs = 0;
    const lowStockAlerts:OrderInventoryChange['lowStockAlerts'] = [];

    for (const ingredientId of plan.ingredientIds) {
      const updatedIng = await tx.ingredient.update({
        where: { id: ingredientId },
        data: { currentStock: plan.remaining.get(ingredientId)! }
      });
      if (updatedIng.minThreshold > 0 && updatedIng.currentStock <= updatedIng.minThreshold) {
        lowStockAlerts.push({
          id: updatedIng.id, sku: updatedIng.sku, name: updatedIng.name, unit: updatedIng.unit,
          currentStock: updatedIng.currentStock, minThreshold: updatedIng.minThreshold,
          isDepleted: updatedIng.currentStock <= 0
        });
      }
    }

    for (const use of plan.uses) {
      const itemCogs = Math.round(use.quantity * plan.ingredients.get(use.ingredientId)!.costPerUnit);
      totalOrderCogs += itemCogs;
      await tx.inventoryTransaction.create({
        data: {
          ingredientId: use.ingredientId, orderItemId: use.orderItemId, type: 'AUTO_DEDUCT', quantity: -use.quantity,
          costAmount: itemCogs, orderId, note: `Tự động trừ kho cho Đơn #${orderId}`
        }
      });
    }

    await tx.order.update({ where: { id: orderId }, data: { ingredientsDeductedAt: new Date() } });
    return { totalOrderCogs, ingredientIds: plan.ingredientIds, lowStockAlerts };
  }

  /**
   * Ghi nhận hao hụt chế biến trong bếp (Kitchen Waste Log)
   */
  static async recordKitchenWaste(
    dto: KitchenWasteDto,
    actor: { id: number; name?: string | null },
    db: PrismaClient = defaultPrisma
  ) {
    const { directIngredient, ...result } = await db.$transaction(async (tx) => {
      let totalCostAmount = 0;
      let directIngredient: Awaited<ReturnType<typeof tx.ingredient.update>> | undefined;
      const deductedIngredients: Array<{ ingredientId: number; name: string; quantityDeducted: number; costAmount: number }> = [];

      if (dto.type === 'INGREDIENT') {
        const ingredientId = dto.ingredientId!;
        const ingredient = (await lockCurrentIngredients(tx, [ingredientId])).get(ingredientId);

        if (!ingredient) {
          throw ApiError.notFound(`Nguyên liệu ID ${dto.ingredientId} không tồn tại`);
        }
        if (!ingredient.isActive) throw ApiError.conflict('Nguyên liệu đã ngừng sử dụng');
        const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(ingredient.currentStock), dto.quantity);
        if (ingredient.currentStock <= 0 || dto.quantity - ingredient.currentStock > tolerance) {
          throw ApiError.conflict('Số lượng hao hụt vượt tồn hiện tại');
        }

        const costAmount = Math.round(dto.quantity * ingredient.costPerUnit);
        totalCostAmount += costAmount;

        directIngredient = await tx.ingredient.update({
          where: { id: ingredient.id },
          data: {
            currentStock: Math.max(0, ingredient.currentStock - dto.quantity)
          }
        });

        await tx.inventoryTransaction.create({
          data: {
            ingredientId: ingredient.id,
            type: 'KITCHEN_WASTE',
            quantity: -dto.quantity,
            costAmount,
            createdByUserId: actor.id,
            note: `${dto.reason}${dto.note ? ` - ${dto.note}` : ''}`
          }
        });

        deductedIngredients.push({
          ingredientId: ingredient.id,
          name: ingredient.name,
          quantityDeducted: dto.quantity,
          costAmount
        });

        await AuditService.logInTransaction(tx, {
          action: 'KITCHEN_WASTE_RECORDED',
          targetType: 'Ingredient',
          targetId: ingredient.id,
          actorId: actor.id,
          actorName: actor.name,
          metadata: {
            wasteType: 'INGREDIENT',
            ingredientName: ingredient.name,
            quantity: dto.quantity,
            unit: ingredient.unit,
            costAmount,
            reason: dto.reason
          }
        });
      } else {
        // MENU_ITEM
        const menuItem = await tx.menuItem.findUnique({
          where: { id: dto.menuItemId },
          include: {
            menuItemIngredients: {
              include: { ingredient: true }
            }
          }
        });

        if (!menuItem) {
          throw ApiError.notFound(`Món ăn ID ${dto.menuItemId} không tồn tại`);
        }

        if (menuItem.menuItemIngredients.length === 0) {
          throw ApiError.badRequest(`Món "${menuItem.name}" chưa được cấu hình định lượng BOM nguyên liệu`);
        }

        for (const bom of menuItem.menuItemIngredients) {
          const qtyNeeded = grossQuantityRequired(bom.quantityRequired, bom.yieldPercent) * dto.quantity;
          const costAmount = Math.round(qtyNeeded * bom.ingredient.costPerUnit);
          totalCostAmount += costAmount;

          const updatedBomIng = await tx.ingredient.update({
            where: { id: bom.ingredientId },
            data: {
              currentStock: { decrement: qtyNeeded }
            }
          });

          if (updatedBomIng.minThreshold > 0 && updatedBomIng.currentStock <= updatedBomIng.minThreshold) {
            emitToRoom('restaurant:kds', 'inventory:lowStockAlert', {
              id: updatedBomIng.id,
              sku: updatedBomIng.sku,
              name: updatedBomIng.name,
              unit: updatedBomIng.unit,
              currentStock: updatedBomIng.currentStock,
              minThreshold: updatedBomIng.minThreshold,
              isDepleted: updatedBomIng.currentStock <= 0
            });
          }

          await tx.inventoryTransaction.create({
            data: {
              ingredientId: bom.ingredientId,
              type: 'KITCHEN_WASTE',
              quantity: -qtyNeeded,
              costAmount,
              createdByUserId: actor.id,
              note: `Hao hụt bếp [${menuItem.name} x${dto.quantity}]: ${dto.reason}${dto.note ? ` - ${dto.note}` : ''}`
            }
          });

          deductedIngredients.push({
            ingredientId: bom.ingredientId,
            name: bom.ingredient.name,
            quantityDeducted: qtyNeeded,
            costAmount
          });
        }

        await AuditService.log({
          action: 'KITCHEN_WASTE_RECORDED',
          targetType: 'MenuItem',
          targetId: menuItem.id,
          actorId: actor.id,
          actorName: actor.name,
          metadata: {
            wasteType: 'MENU_ITEM',
            menuItemName: menuItem.name,
            portions: dto.quantity,
            totalCostAmount,
            reason: dto.reason,
            ingredientsCount: deductedIngredients.length
          }
        });
      }

      return {
        totalCostAmount,
        deductedIngredients,
        directIngredient
      };
    });
    if (directIngredient && directIngredient.minThreshold > 0 && directIngredient.currentStock <= directIngredient.minThreshold) {
      const { id, sku, name, unit, currentStock, minThreshold } = directIngredient;
      emitToRoom('restaurant:kds', 'inventory:lowStockAlert', {
        id, sku, name, unit, currentStock, minThreshold, isDepleted: currentStock <= 0
      });
    }
    return result;
  }

  static getKitchenWasteIngredients(db: PrismaClient = defaultPrisma) {
    return db.ingredient.findMany({
      where: { isActive: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, sku: true, name: true, unit: true, currentStock: true }
    });
  }

  /** Lấy danh sách cảnh báo tồn kho thấp (currentStock <= minThreshold). */
  static async getLowStockAlerts(db: PrismaClient = defaultPrisma) {
    const ingredients = await db.ingredient.findMany({
      where: {
        isActive: true
      },
      orderBy: { currentStock: 'asc' }
    });

    return ingredients
      .filter((ing) => ing.minThreshold > 0 && ing.currentStock <= ing.minThreshold)
      .map((ing) => ({
        id: ing.id,
        sku: ing.sku,
        name: ing.name,
        unit: ing.unit,
        currentStock: ing.currentStock,
        minThreshold: ing.minThreshold,
        isDepleted: ing.currentStock <= 0
      }));
  }
}
