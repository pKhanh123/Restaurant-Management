import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '../config/prisma';
import { operationalSampleTarget } from './operational-sample-config';
import { reportSampleKey as key, REPORT_SAMPLE_PREFIX as PREFIX, reportSampleOptions, reportSamplePlan, sampleTime, shiftSampleDate, type ReportSampleOptions } from './report-sample-plan';
import { retimeReportSampleOrder } from './report-sample-timestamps';
import { CashbookSettingsService } from '../modules/cashbook/cashbook-settings.service';
import { CashbookService } from '../modules/cashbook/cashbook.service';
import { CashbookBalanceService } from '../modules/cashbook/cashbook-balance.service';
import { CashDrawerService } from '../modules/cashbook/cash-drawer.service';
import { OrdersService } from '../modules/orders/orders.service';
import { SalesReturnService } from '../modules/orders/sales-return.service';
import { TablesService } from '../modules/tables/tables.service';
import { ReservationsService } from '../modules/reservations/reservations.service';
import { PurchaseReceiptService } from '../modules/inventory/purchase-receipt.service';
import { createPurchaseReceiptSchema } from '../modules/inventory/purchase-receipt.schemas';
import { InventoryWasteService } from '../modules/inventory/inventory-waste.service';
import { ApiError } from '../lib/api-error';
import type { MenuItem } from '@prisma/client';

const note = 'SYN-RPT · Lịch sử mô phỏng cho đồ án, không phải doanh số thật';
const plus = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

export async function seedReportSamples(input: Partial<ReportSampleOptions> = {}) {
  const target = operationalSampleTarget(process.env, 100);
  const [connected] = await prisma.$queryRaw<Array<{ name: string }>>`SELECT DATABASE() AS name`;
  if (connected.name !== target.database) throw new Error('Report fixture target mismatch.');
  const manifest = await prisma.auditLog.findFirst({ where: { action: 'REPORT_SAMPLES_INITIALIZED', targetType: PREFIX }, orderBy: { id: 'asc' } });
  const saved = manifest?.metadata as unknown as { options: ReportSampleOptions } | undefined;
  const options = reportSampleOptions({ ...saved?.options, ...input });
  if (saved && (saved.options.days !== options.days || saved.options.endDate !== options.endDate || saved.options.seed !== options.seed)) throw new Error('This report dataset already has another configuration. Keep its days/endDate/seed to replay.');
  const completed = await prisma.auditLog.findFirst({ where: { action: 'REPORT_SAMPLES_COMPLETED', targetType: PREFIX } });
  if (completed) return { replay: true, ...completed.metadata as object };
  const days = reportSamplePlan(options), start = sampleTime(shiftSampleDate(days[0].date, -2), 0);
  const owner = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN', lockedAt: null }, select: { id: true, name: true } });
  const actor = { ...owner, role: 'ADMIN' as const };
  const setting = await prisma.cashbookSetting.findUnique({ where: { id: 1 } });
  if (!manifest) await prisma.auditLog.create({ data: { action: 'REPORT_SAMPLES_INITIALIZED', targetType: PREFIX, actorId: actor.id,
    metadata: { options: { ...options }, synthetic: true, previousCashbookActivation: setting?.activatedAt?.toISOString() ?? null, generatedAt: new Date().toISOString() } } });
  const accounts = [];
  for (const type of ['CASH', 'BANK', 'E_WALLET'] as const) accounts.push(await prisma.financialAccount.upsert({ where: { code: key(type, 1) }, update: {}, create: {
    code: key(type, 1), name: `SYN-RPT ${type === 'CASH' ? 'Tiền mặt' : type === 'BANK' ? 'Ngân hàng' : 'Ví điện tử'} đồ án`, type, openingBalance: 200_000_000,
    openingAt: start, isDefault: false, createdAt: start
  } }));
  if (!setting?.activatedAt) await CashbookSettingsService.activate({ accounts: (await prisma.financialAccount.findMany({ where: { isActive: true } })).map(row => ({ accountId: row.id, openingBalance: row.openingBalance, openingAt: row.openingAt.toISOString() })) }, actor);
  // The user requested historical FAKE operations. Only activation metadata moves; old balances/docs stay intact.
  if (!setting?.activatedAt || setting.activatedAt > start) await prisma.cashbookSetting.update({ where: { id: 1 }, data: { activatedAt: start } });
  const expense = await prisma.cashFlowCategory.upsert({ where: { code: key('CHI', 1) }, update: {}, create: { code: key('CHI', 1), name: 'SYN-RPT Chi phí vận hành giả', direction: 'PAYMENT', affectsBusinessResultDefault: true } });
  const category = await prisma.category.findFirst({ where: { name: 'SYN-RPT Thực đơn lịch sử' } }) ?? await prisma.category.create({ data: { name: 'SYN-RPT Thực đơn lịch sử', createdAt: start } });
  const supplier = await prisma.supplier.upsert({ where: { code: key('NCC', 1) }, update: {}, create: { code: key('NCC', 1), name: 'SYN-RPT NCC đồ án', note, createdAt: start } });
  const partner = await prisma.deliveryPartner.upsert({ where: { code: key('SHIP', 1) }, update: {}, create: { code: key('SHIP', 1), name: 'SYN-RPT Giao hàng đồ án', note, createdAt: start } });
  const area = await prisma.tableArea.upsert({ where: { name: 'SYN-RPT Khu đồ án' }, update: {}, create: { name: 'SYN-RPT Khu đồ án', createdAt: start } });
  const maxTable = (await prisma.diningTable.aggregate({ _max: { tableNumber: true } }))._max.tableNumber ?? 0;
  const table = await prisma.diningTable.findFirst({ where: { displayName: key('BAN', 1) } }) ?? await prisma.diningTable.create({ data: { displayName: key('BAN', 1), tableNumber: maxTable + 1, capacity: 8, areaId: area.id, qrCodeToken: randomUUID(), note, createdAt: start } });
  const ingredients = [], menus: MenuItem[] = [], customers = [];
  for (let i = 0; i < 12; i++) {
    const ingredient = await prisma.ingredient.upsert({ where: { sku: key('NL', i + 1) }, update: {}, create: { sku: key('NL', i + 1), name: `SYN-RPT Nguyên liệu ${i + 1}`, unit: 'kg', costPerUnit: 40_000, currentStock: 0, createdAt: start } }); ingredients.push(ingredient);
    menus.push(await prisma.menuItem.upsert({ where: { sku: key('MON', i + 1) }, update: {}, create: { sku: key('MON', i + 1), name: `SYN-RPT ${['Gà giòn', 'Burger bò', 'Cơm gà', 'Salad', 'Khoai tây', 'Combo'][i % 6]} ${i + 1}`,
      categoryId: category.id, basePrice: 30_000 + i * 5_000, description: note, createdAt: start,
      menuItemIngredients: { create: { ingredientId: ingredient.id, quantityRequired: 0.2 } } } }));
  }
  for (let i = 0; i < 20; i++) customers.push(await prisma.customer.upsert({ where: { code: key('KH', i + 1) }, update: {}, create: { code: key('KH', i + 1), name: `SYN-RPT Khách đồ án ${i + 1}`, phone: `00005${String(i + 1).padStart(5, '0')}`, createdAt: start } }));
  const bank = accounts[1], cash = accounts[0];
  const voucher = await prisma.voucher.upsert({ where: { code: key('MA', 1) }, update: {}, create: { code: key('MA', 1), title: 'SYN-RPT Giảm 5% đồ án',
    discountType: 'PERCENTAGE', discountValue: 5, startDate: start, endDate: new Date(Date.now() + 180 * 86_400_000), usageLimit: 10000, createdAt: start } });
  for (const [dayIndex, day] of days.entries()) {
    if (await prisma.auditLog.findFirst({ where: { action: 'REPORT_SAMPLE_DAY_COMPLETED', targetType: PREFIX, metadata: { path: '$.date', equals: day.date } } })) continue;
    if (dayIndex % 7 === 0) {
      const code = key('PN', day.date);
      let receipt = await prisma.purchaseReceipt.findUnique({ where: { receiptCode: code } });
      if (!receipt) {
        const quantity = dayIndex === 0 ? 24 : 12;
        const created = await PurchaseReceiptService.create(createPurchaseReceiptSchema.parse({ supplierId: supplier.id, paidAmount: quantity * 40_000 * 12,
          paymentMethod: 'BANK_TRANSFER', financialAccountId: bank.id, paymentExternalReference: key('PNPAY', day.date), note,
          lines: ingredients.map(row => ({ ingredientId: row.id, quantity, unitCost: 40_000 })) }), actor);
        receipt = await prisma.purchaseReceipt.update({ where: { id: created.id }, data: { receiptCode: code } });
      }
      if (receipt.status === 'DRAFT') await PurchaseReceiptService.postReceipt(receipt.id, actor);
      const time = sampleTime(day.date, 7 * 60);
      await prisma.$transaction(async tx => {
        await tx.purchaseReceipt.update({ where: { id: receipt.id }, data: { receivedAt: time, postedAt: time, createdAt: time, updatedAt: time } });
        await tx.inventoryTransaction.updateMany({ where: { purchaseReceiptId: receipt.id }, data: { createdAt: time } });
        await tx.supplierPayment.updateMany({ where: { purchaseReceiptId: receipt.id }, data: { paidAt: time, createdAt: time } });
        const payments = await tx.supplierPayment.findMany({ where: { purchaseReceiptId: receipt.id }, select: { id: true } });
        await tx.cashVoucher.updateMany({ where: { sourceType: 'PURCHASE_RECEIPT_PAYMENT', sourceTransactionId: { in: payments.map(row => row.id) } }, data: { sourceCode: code, occurredAt: time, createdAt: time, updatedAt: time } });
      });
    }
    let drawer = await prisma.cashDrawerShift.findUnique({ where: { accountId_openedById_openRequestId: { accountId: cash.id, openedById: actor.id, openRequestId: key('KET', day.date) } } });
    if (!drawer) {
      const openingFloat = await prisma.$transaction(tx => CashbookBalanceService.balanceAt(tx, cash.id, new Date()));
      const opened = await CashDrawerService.open(actor, { accountId: cash.id, openingFloat, requestId: key('KET', day.date) });
      drawer = await prisma.cashDrawerShift.findUniqueOrThrow({ where: { id: opened.id } });
    }
    // Real service posting is performed now; the NEW fixture graph is retimed below in guarded code.
    for (const spec of day.orders) {
      const code = key('HD', String(spec.id).padStart(5, '0'));
      let order = await prisma.order.findUnique({ where: { code } });
      if (!order) {
        let reservationId: number | undefined;
        if (spec.booking) {
          const reservation = await prisma.reservation.create({ data: { code: key('DB', spec.id), accessToken: randomBytes(32).toString('hex'), customerId: customers[spec.customer].id,
            scheduledAt: new Date(Date.now() + 86_400_000), partySize: 3, contactName: customers[spec.customer].name, contactPhone: customers[spec.customer].phone!, depositAmount: 20_000, note } });
          await ReservationsService.declarePayment(reservation.accessToken);
          await ReservationsService.confirmDeposit(reservation.id, { amount: 20_000, paymentMethod: 'BANK_TRANSFER', financialAccountId: bank.id, externalReference: key('COC', spec.id) }, actor.id, actor.name, 'ADMIN');
          await ReservationsService.checkIn(reservation.id, { tableId: table.id }, actor.id, actor.name);
          reservationId = reservation.id;
        }
        const created = await OrdersService.createOrder({ orderType: spec.orderType, customerId: customers[spec.customer].id,
          ...(spec.orderType === 'DINE_IN' ? { tableId: table.id } : {}), ...(reservationId ? { reservationId } : {}),
          ...(spec.orderType === 'DELIVERY' ? { deliveryPartnerId: partner.id, deliveryAddress: 'SYN — Địa chỉ giao đồ án', deliveryFee: 15_000 } : {}),
          ...(spec.payLater ? { payLaterOverride: true, payLaterReason: note } : {}),
          ...(spec.id % 7 === 0 ? { voucherCode: voucher.code } : {}),
          notes: note, idempotencyKey: key('CREATE', spec.id), items: spec.items.map(row => ({ menuItemId: menus[row.menu].id, quantity: row.quantity, selectedModifiers: [] })) }, actor.id);
        order = await prisma.order.update({ where: { id: created.order.id }, data: { code } });
      }
      const account = spec.method === 'CASH' ? cash : spec.method === 'BANK_TRANSFER' ? bank : accounts[2];
      if (spec.kind === 'VOID') {
        if (order.status !== 'CANCELLED') await OrdersService.voidOrder(order.id, { reason: note }, actor.id, actor.name);
      } else {
        if (spec.payLater && order.status === 'PENDING') await OrdersService.updateOrderStatus(order.id, 'PREPARING', actor.id);
        if (order.paymentStatus !== 'PAID') await OrdersService.payOrder(order.id, { paymentMethod: spec.method, financialAccountId: account.id,
          ...(order.reservationId ? { expectedQuote: await OrdersService.staffPaymentQuote(order.id) } : {}) }, actor.id, actor.name, 'ADMIN');
        const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
        if (current.status === 'PENDING') await OrdersService.updateOrderStatus(order.id, 'PREPARING', actor.id);
        if (spec.kind !== 'PAID_CANCEL') {
          const live = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
          if (live.status === 'PREPARING') await OrdersService.updateOrderStatus(order.id, 'READY', actor.id);
          if ((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status === 'READY') await OrdersService.updateOrderStatus(order.id, 'COMPLETED', actor.id);
        }
        if ((spec.kind === 'RETURN' || spec.kind === 'PAID_CANCEL') && !await prisma.orderReturn.findFirst({ where: { orderId: order.id } })) {
          const items = await prisma.orderItem.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
          // Delayed returns use bank refunds so physical cash remains in its actual daily drawer.
          await SalesReturnService.create({ orderId: order.id, lines: spec.kind === 'PAID_CANCEL' ? items.map(row => ({ orderItemId: row.id, quantity: row.quantity })) : [{ orderItemId: items[0].id, quantity: 1 }],
            refundMethod: 'BANK_TRANSFER', financialAccountId: bank.id, note,
            ...(spec.kind === 'PAID_CANCEL' ? { cancelUnserved: true, inventoryDisposition: spec.restock ? 'RESTOCK' as const : 'DISCARD' as const } : {}) }, actor, key('RETURN', spec.id));
        }
      }
      const created = sampleTime(day.date, spec.minute), preparing = plus(created, spec.minute > 23 * 60 ? 27 : 3), ready = plus(preparing, spec.prepMinutes), completedAt = plus(ready, 10);
      const paid = spec.payLater ? plus(completedAt, 2) : plus(created, spec.minute > 23 * 60 ? 25 : 1);
      await retimeReportSampleOrder(order.id, { created, preparing, ready, completed: completedAt, paid,
        returned: spec.kind === 'VOID' ? plus(created, 2) : spec.kind === 'PAID_CANCEL' ? plus(preparing, 2) : plus(completedAt, 60 + spec.returnDelay * 1440) });
      if (spec.orderType === 'DINE_IN') {
        await TablesService.updateTableStatus(table.id, 'DIRTY', actor);
        await TablesService.updateTableStatus(table.id, 'AVAILABLE', actor);
      }
    }
    const payment = await CashbookService.createManual({ clientRequestId: key('EXPENSE', day.date), direction: 'PAYMENT', amount: 30_000 + dayIndex % 11 * 5_000,
      paymentMethod: 'CASH', accountId: cash.id, categoryId: expense.id, reason: note, note, counterpartyType: 'OTHER', counterpartyName: 'SYN-RPT Cửa hàng vật tư giả' }, actor);
    const expenseTime = sampleTime(day.date, 21 * 60 + 40);
    await prisma.cashVoucher.update({ where: { id: payment.id }, data: { occurredAt: expenseTime, createdAt: expenseTime, updatedAt: expenseTime } });
    if (drawer.status === 'OPEN') {
      const live = await CashDrawerService.detail(drawer.id, { page: 1, pageSize: 1 });
      await CashDrawerService.close(actor, drawer.id, { countedCash: live.shift.expectedCash, expectedCash: live.shift.expectedCash, requestId: key('CHOT', day.date) });
    }
    await prisma.cashDrawerShift.update({ where: { id: drawer.id }, data: { openedAt: sampleTime(day.date, 8 * 60), closedAt: sampleTime(day.date, 23 * 60 + 59) } });
    if (dayIndex % 3 === 0) {
      const code = key('HAO', day.date);
      let waste = await prisma.inventoryWaste.findUnique({ where: { wasteCode: code } });
      if (!waste) { const created = await InventoryWasteService.create({ reasonCode: 'SPILL', note, lines: [{ ingredientId: ingredients[dayIndex % 12].id, quantity: 0.1 + dayIndex % 3 * 0.1 }] }, actor); waste = await prisma.inventoryWaste.update({ where: { id: created.id }, data: { wasteCode: code } }); }
      if (waste.status === 'DRAFT') await InventoryWasteService.complete(waste.id, actor);
      const time = sampleTime(day.date, 22 * 60);
      await prisma.$transaction(async tx => {
        await tx.inventoryWaste.update({ where: { id: waste.id }, data: { wastedAt: time, completedAt: time, createdAt: time, updatedAt: time } });
        await tx.inventoryTransaction.updateMany({ where: { inventoryWasteId: waste.id }, data: { createdAt: time } });
      });
    }
    await prisma.auditLog.create({ data: { action: 'REPORT_SAMPLE_DAY_COMPLETED', targetType: PREFIX, actorId: actor.id, metadata: { date: day.date, orders: day.orders.length, synthetic: true } } });
    console.log(JSON.stringify({ phase: 'historical-report-samples', day: dayIndex + 1, days: days.length, date: day.date }));
  }
  const summary = { options: { ...options }, from: days[0].date, to: days.at(-1)!.date, orders: days.reduce((sum, day) => sum + day.orders.length, 0), synthetic: true };
  await prisma.auditLog.create({ data: { action: 'REPORT_SAMPLES_COMPLETED', targetType: PREFIX, actorId: actor.id, metadata: summary } });
  return { replay: false, ...summary };
}

if (require.main === module) {
  const value = (name: string) => process.argv.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1];
  seedReportSamples({ ...(value('days') ? { days: Number(value('days')) } : {}), ...(value('end-date') ? { endDate: value('end-date') } : {}), ...(value('seed') ? { seed: Number(value('seed')) } : {}) })
    .then(result => console.log(JSON.stringify(result))).catch(error => { console.error(JSON.stringify({ failed: true, code: error.code ?? error.constructor.name,
      message: error instanceof ApiError || error.constructor === Error ? error.message : 'Report fixture generation failed; review domain validation.' })); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}
