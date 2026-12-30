import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma';
import { operationalSampleTarget, SAMPLE_PREFIX, sampleCode } from './operational-sample-config';
import { CashbookSettingsService } from '../modules/cashbook/cashbook-settings.service';
import { CashbookService } from '../modules/cashbook/cashbook.service';
import { CashDrawerService } from '../modules/cashbook/cash-drawer.service';
import { CashbookBalanceService } from '../modules/cashbook/cashbook-balance.service';
import { PurchaseReceiptService } from '../modules/inventory/purchase-receipt.service';
import { createPurchaseReceiptSchema } from '../modules/inventory/purchase-receipt.schemas';
import { PurchaseReturnService } from '../modules/inventory/purchase-return.service';
import { createPurchaseReturnSchema } from '../modules/inventory/purchase-return.schemas';
import { InventoryCheckService } from '../modules/inventory/inventory-check.service';
import { InventoryWasteService } from '../modules/inventory/inventory-waste.service';
import { OrdersService } from '../modules/orders/orders.service';
import { SalesReturnService } from '../modules/orders/sales-return.service';
import { ReservationsService } from '../modules/reservations/reservations.service';
import { EmployeeSchedulesService } from '../modules/employee-schedules/employee-schedules.service';
import { parseCreateScheduleBatchInput } from '../modules/employee-schedules/employee-schedules.schemas';
import { EmployeeAttendanceAdminService, PrismaAttendanceAdminStore } from '../modules/employee-attendance/employee-attendance-admin.service';
import { EmployeePayrollMutationService } from '../modules/employee-payroll/employee-payroll.mutation.service';
import { EmployeePayrollPaymentService } from '../modules/employee-payroll/employee-payroll.payment.service';
import { EmployeeCommissionMutationService } from '../modules/employee-commissions/employee-commission.mutation.service';
import { businessDateAt } from '../modules/employee-attendance/attendance-domain';
import { ApiError } from '../lib/api-error';

const key = sampleCode;
const marker = (kind: string, index: number) => `${key(kind, index)} · Dữ liệu mô phỏng, không phải doanh số thật`;

export async function operationalSampleCounts() {
  const owned = { startsWith: SAMPLE_PREFIX };
  const [customers, menuItems, ingredients, suppliers, deliveryPartners, tables, vouchers, priceLists, employees,
    reservations, orders, receipts, purchaseReturns, checks, wastes, returns, cashVouchers, schedules, attendance, payrollLines, commissionRules, commissionEntries, drawerShifts] = await Promise.all([
    prisma.customer.count({ where: { code: owned } }), prisma.menuItem.count({ where: { sku: owned } }),
    prisma.ingredient.count({ where: { sku: owned } }), prisma.supplier.count({ where: { code: owned } }),
    prisma.deliveryPartner.count({ where: { code: owned } }), prisma.diningTable.count({ where: { displayName: owned } }),
    prisma.voucher.count({ where: { code: owned } }), prisma.priceList.count({ where: { code: owned } }),
    prisma.employee.count({ where: { code: owned } }), prisma.reservation.count({ where: { code: owned } }),
    prisma.order.count({ where: { code: owned } }), prisma.purchaseReceipt.count({ where: { receiptCode: owned } }),
    prisma.purchaseReturn.count({ where: { returnCode: owned } }), prisma.inventoryCheck.count({ where: { checkCode: owned } }),
    prisma.inventoryWaste.count({ where: { wasteCode: owned } }), prisma.orderReturn.count({ where: { note: owned } }),
    prisma.cashVoucher.count({ where: { account: { code: owned } } }),
    prisma.employeeScheduleRule.count({ where: { employee: { code: owned } } }),
    prisma.employeeAttendanceSession.count({ where: { employee: { code: owned } } }),
    prisma.employeePayrollLine.count({ where: { payrollBatch: { code: owned } } }),
    prisma.commissionRule.count({ where: { plan: { code: owned } } }), prisma.commissionEntry.count({ where: { employee: { code: owned } } }),
    prisma.cashDrawerShift.count({ where: { account: { code: owned } } })
  ]);
  return { customers, menuItems, ingredients, suppliers, deliveryPartners, tables, vouchers, priceLists, employees,
    reservations, orders, receipts, purchaseReturns, checks, wastes, returns, cashVouchers, schedules, attendance, payrollLines, commissionRules, commissionEntries, drawerShifts };
}

/** Dedicated local samples only. Existing rows/passwords are never overwritten. */
export async function seedOperationalSamples(count = 100) {
  const target = operationalSampleTarget(process.env, count);
  const [connected] = await prisma.$queryRaw<Array<{ name: string }>>`SELECT DATABASE() AS name`;
  if (connected.name !== target.database) throw new Error('Connected database does not match the guarded sample target.');
  const completion = await prisma.auditLog.findFirst({ where: { action: 'OPERATIONAL_SAMPLES_COMPLETED', targetType: SAMPLE_PREFIX }, orderBy: { id: 'desc' } });
  const priorCount = Number((completion?.metadata as { count?: number } | null)?.count ?? 0);
  if (priorCount >= count) return { replay: true, count, samples: await operationalSampleCounts() };
  const administrator = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN', lockedAt: null }, select: { id: true, name: true } });
  const actor = { ...administrator, role: 'ADMIN' as const };
  const today = businessDateAt(new Date());
  const previous = new Date(`${today}T00:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 1);
  const workDate = previous.toISOString().slice(0, 10);
  const month = workDate.slice(0, 7), startDate = `${month}-01`;
  const effectiveFrom = new Date(`${startDate}T00:00:00Z`);
  const note = `${SAMPLE_PREFIX} · Dữ liệu mẫu được người dùng yêu cầu; không phải bán hàng thật`;
  const main = await prisma.branch.findUnique({ where: { code: 'MAIN' } }) ?? await prisma.branch.create({ data: { id: 1, code: 'MAIN', name: 'Chi nhánh chính', isDefault: true } });
  if (main.id !== 1) throw new Error('The supported MAIN branch must have id 1.');
  if (!await prisma.branchAttendancePolicyVersion.findFirst({ where: { branchId: main.id, effectiveFrom: { lte: effectiveFrom } } })) await prisma.branchAttendancePolicyVersion.create({ data: {
    branchId: main.id, effectiveFrom, revision: 1, createdByUserId: actor.id
  } });
  if (!await prisma.branchPayrollPolicyVersion.findFirst({ where: { branchId: main.id, effectiveFrom: { lte: effectiveFrom } } })) await prisma.branchPayrollPolicyVersion.create({ data: {
    branchId: main.id, effectiveFrom, revision: 1, createdByUserId: actor.id
  } });
  if (!await prisma.branchWorkweekPolicyVersion.findFirst({ where: { branchId: main.id, effectiveFrom: { lte: effectiveFrom } } })) await prisma.branchWorkweekPolicyVersion.create({ data: {
    branchId: main.id, effectiveFrom, revision: 1, createdByUserId: actor.id
  } });
  await prisma.branchEmployeeSettingsRevision.upsert({ where: { branchId: main.id }, update: {}, create: { branchId: main.id } });
  const bank = await prisma.financialAccount.upsert({ where: { code: key('BANK', 1) }, update: {}, create: {
    code: key('BANK', 1), name: 'SYN-OPS Ngân hàng mô phỏng', type: 'BANK', openingBalance: 200_000_000,
    openingAt: new Date(Date.now() - 86_400_000), bankName: 'SYN — không phải tài khoản ngân hàng thật', accountNumber: 'SYN-DEMO-ONLY', isDefault: false
  } });
  const cash = await prisma.financialAccount.upsert({ where: { code: key('CASH', 1) }, update: {}, create: {
    code: key('CASH', 1), name: 'SYN-OPS Tiền mặt mô phỏng', type: 'CASH', openingBalance: 1_000_000,
    openingAt: new Date(Date.now() - 86_400_000), isDefault: false
  } });
  if (!(await prisma.cashbookSetting.findUnique({ where: { id: 1 } }))?.activatedAt) {
    const accounts = await prisma.financialAccount.findMany({ where: { isActive: true } });
    await CashbookSettingsService.activate({ accounts: accounts.map(account => ({ accountId: account.id, openingBalance: account.openingBalance, openingAt: account.openingAt.toISOString() })) }, actor);
  }
  const receiptCategory = await prisma.cashFlowCategory.upsert({ where: { code: key('THU', 1) }, update: {}, create: { code: key('THU', 1), name: 'SYN-OPS Thu mẫu', direction: 'RECEIPT' } });
  const paymentCategory = await prisma.cashFlowCategory.upsert({ where: { code: key('CHI', 1) }, update: {}, create: { code: key('CHI', 1), name: 'SYN-OPS Chi mẫu', direction: 'PAYMENT' } });
  const category = await prisma.category.findFirst({ where: { name: 'SYN-OPS Thực đơn mô phỏng' } }) ?? await prisma.category.create({ data: { name: 'SYN-OPS Thực đơn mô phỏng', displayOrder: 100 } });
  const department = await prisma.department.upsert({ where: { name: 'SYN-OPS Vận hành mẫu' }, update: {}, create: { name: 'SYN-OPS Vận hành mẫu' } });
  const jobTitle = await prisma.jobTitle.upsert({ where: { name: 'SYN-OPS Nhân viên mẫu' }, update: {}, create: { name: 'SYN-OPS Nhân viên mẫu' } });
  const area = await prisma.tableArea.upsert({ where: { name: 'SYN-OPS Khu bàn mẫu' }, update: {}, create: { name: 'SYN-OPS Khu bàn mẫu' } });
  const shift = await prisma.workShift.upsert({ where: { code: key('CA', 1) }, update: {}, create: { code: key('CA', 1), name: 'SYN-OPS Ca sáng mẫu', startMinute: 480, endMinute: 960, createdByUserId: actor.id } });
  const plan = await prisma.commissionPlan.findUnique({ where: { branchId_code: { branchId: 1, code: key('HH', 1) } } }) ?? await EmployeeCommissionMutationService.createPlan({ branchId: 1, code: key('HH', 1), name: 'SYN-OPS Hoa hồng mô phỏng', effectiveFrom: startDate }, actor);
  if (!plan) throw new Error('Cannot initialize sample commission plan.');
  const existingNumbers = (await prisma.diningTable.aggregate({ _max: { tableNumber: true } }))._max.tableNumber ?? 0;
  const customers = [], menus = [], ingredients = [], suppliers = [], employees = [], tables = [], partners = [];
  console.log(JSON.stringify({ phase: 'catalog', requestedPerGroup: count, previousCompletedCount: priorCount }));
  for (let i = 1; i <= count; i++) {
    const group = await prisma.customerGroup.upsert({ where: { code: key('NK', i) }, update: {}, create: { code: key('NK', i), name: `SYN-OPS Nhóm khách ${i}` } });
    const customer = await prisma.customer.upsert({ where: { code: key('KH', i) }, update: {}, create: {
      code: key('KH', i), name: `SYN-OPS Khách mẫu ${String(i).padStart(3, '0')}`, phone: `00008${String(i).padStart(5, '0')}`, email: `sample${i}@example.invalid`, groupId: group.id,
      address: 'SYN — địa chỉ mô phỏng', birthDate: new Date(`1995-${String((i % 12) + 1).padStart(2, '0')}-15T00:00:00Z`)
    } }); customers.push(customer);
    const ingredient = await prisma.ingredient.upsert({ where: { sku: key('NL', i) }, update: {}, create: { sku: key('NL', i), name: `SYN-OPS Nguyên liệu ${i}`, unit: 'kg', currentStock: 0, costPerUnit: 5000 } }); ingredients.push(ingredient);
    const menu = await prisma.menuItem.upsert({ where: { sku: key('MON', i) }, update: {}, create: {
      sku: key('MON', i), name: `SYN-OPS ${['Gà giòn', 'Burger', 'Combo', 'Cơm', 'Salad'][i % 5]} mẫu ${i}`, categoryId: category.id,
      description: note, basePrice: 30000 + (i % 20) * 5000, menuItemIngredients: { create: { ingredientId: ingredient.id, quantityRequired: 0.2 } },
      modifierGroups: { create: { name: 'SYN-OPS Tùy chọn', isRequired: false, minSelect: 0, maxSelect: 1, options: { create: [{ name: 'SYN-OPS Thêm sốt', priceDelta: 2000 }, { name: 'SYN-OPS Thêm rau', priceDelta: 3000 }] } } }
    } }); menus.push(menu);
    const priceList = await prisma.priceList.upsert({ where: { code: key('GIA', i) }, update: {}, create: { code: key('GIA', i), name: `SYN-OPS Giá nhóm ${i}`, type: 'CUSTOM', scopeType: 'CUSTOMER_GROUP', scopeKey: String(group.id) } });
    await prisma.priceListItem.upsert({ where: { priceListId_menuItemId: { priceListId: priceList.id, menuItemId: menu.id } }, update: {}, create: { priceListId: priceList.id, menuItemId: menu.id, salePrice: menu.basePrice - 1000 } });
    const supplier = await prisma.supplier.upsert({ where: { code: key('NCC', i) }, update: {}, create: { code: key('NCC', i), name: `SYN-OPS Nhà cung cấp ${i}`, note, phone: `00007${String(i).padStart(5, '0')}`, email: `supplier${i}@example.invalid` } }); suppliers.push(supplier);
    const partner = await prisma.deliveryPartner.upsert({ where: { code: key('SHIP', i) }, update: {}, create: { code: key('SHIP', i), name: `SYN-OPS Đối tác giao ${i}`, note, partnerType: i % 2 ? 'INDIVIDUAL' : 'COMPANY' } }); partners.push(partner);
    const table = await prisma.diningTable.findFirst({ where: { displayName: key('BAN', i) } }) ?? await prisma.diningTable.create({ data: { tableNumber: existingNumbers + i, displayName: key('BAN', i), areaId: area.id, capacity: 4 + (i % 3) * 2, qrCodeToken: randomUUID(), note } }); tables.push(table);
    await prisma.voucher.upsert({ where: { code: key('MA', i) }, update: {}, create: { code: key('MA', i), title: `SYN-OPS Ưu đãi ${i}`, discountType: i % 2 ? 'PERCENTAGE' : 'FIXED_AMOUNT', discountValue: i % 2 ? 5 : 3000, startDate: new Date(Date.now() - 86_400_000), endDate: new Date(Date.now() + 90 * 86_400_000), usageLimit: 1000 } });
    let user = await prisma.user.findUnique({ where: { username: `syn_ops_${i}` } });
    if (!user) user = await prisma.user.create({ data: { username: `syn_ops_${i}`, name: `SYN-OPS Tài khoản khóa ${i}`, role: i % 2 ? 'CASHIER' : 'KITCHEN', lockedAt: new Date(), passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10) } });
    const employee = await prisma.employee.upsert({ where: { code: key('NV', i) }, update: {}, create: { code: key('NV', i), attendanceCode: key('CC', i), name: `SYN-OPS Nhân viên ${String(i).padStart(3, '0')}`, phone: `00006${String(i).padStart(5, '0')}`, userId: user.id, departmentId: department.id, jobTitleId: jobTitle.id, startDate: effectiveFrom, note } }); employees.push(employee);
    if (i > priorCount) await prisma.employeeCompensation.upsert({ where: { employeeId_effectiveFrom: { employeeId: employee.id, effectiveFrom } }, update: {}, create: { employeeId: employee.id, effectiveFrom, payBasis: 'HOURLY', baseRate: 40000, note, createdByUserId: actor.id } });
    if (!await prisma.commissionRule.findFirst({ where: { planId: plan.id, menuItemId: menu.id } })) await EmployeeCommissionMutationService.createRule(plan.id, { menuItemId: menu.id, type: 'FIXED_PER_UNIT', fixedAmount: 1000, effectiveFrom: startDate }, actor);
    if (!await prisma.commissionPlanEmployee.findFirst({ where: { planId: plan.id, employeeId: employee.id } })) await EmployeeCommissionMutationService.createAssignment(plan.id, { employeeId: employee.id, effectiveFrom: startDate, autoAssignOwnPos: false }, actor);
    if (!await prisma.financialParty.findFirst({ where: { name: key('DT', i) } })) await prisma.financialParty.create({ data: { name: key('DT', i), note } });
  }
  if (plan.status === 'DRAFT') await EmployeeCommissionMutationService.activatePlan(plan.id, actor);
  console.log(JSON.stringify({ phase: 'transactions' }));
  for (let index = priorCount; index < count; index++) {
    const i = index + 1, ingredient = ingredients[index], supplier = suppliers[index], menu = menus[index], customer = customers[index], employee = employees[index];
    let receipt = await prisma.purchaseReceipt.findFirst({ where: { note: marker('PN', i) } });
    if (!receipt) {
      const draft = await PurchaseReceiptService.create(createPurchaseReceiptSchema.parse({ supplierId: supplier.id, paidAmount: 500000, paymentMethod: 'BANK_TRANSFER', financialAccountId: bank.id, paymentExternalReference: key('PNPAY', i), note: marker('PN', i), lines: [{ ingredientId: ingredient.id, quantity: 100, unitCost: 5000 }] }), actor);
      receipt = await prisma.purchaseReceipt.update({ where: { id: draft.id }, data: { receiptCode: key('PN', i) } });
    }
    if (receipt.status === 'DRAFT') await PurchaseReceiptService.postReceipt(receipt.id, actor);
    let purchaseReturn = await prisma.purchaseReturn.findFirst({ where: { note: marker('TN', i) } });
    if (!purchaseReturn) {
      const draft = await PurchaseReturnService.create(createPurchaseReturnSchema.parse({ supplierId: supplier.id, sourceReceiptId: receipt.id, refundAmount: 10000, refundMethod: 'BANK_TRANSFER', financialAccountId: bank.id, refundExternalReference: key('TNREF', i), note: marker('TN', i), lines: [{ ingredientId: ingredient.id, quantity: 2, returnUnitPrice: 5000 }] }), actor);
      purchaseReturn = await prisma.purchaseReturn.update({ where: { id: draft.id }, data: { returnCode: key('TN', i) } });
    }
    if (purchaseReturn.status === 'DRAFT') await PurchaseReturnService.complete(purchaseReturn.id, purchaseReturn.version, actor, bank.id);
    let order = await prisma.order.findUnique({ where: { code: key('HD', i) } });
    if (!order) {
      const created = await OrdersService.createOrder({ orderType: i % 3 === 0 ? 'DELIVERY' : 'TAKE_AWAY', customerId: customer.id,
        ...(i % 3 === 0 ? { deliveryPartnerId: partners[index].id, deliveryAddress: 'SYN — Địa chỉ giao mô phỏng', deliveryFee: 10000 } : {}),
        notes: marker('HD', i), idempotencyKey: key('CREATE', i), items: [{ menuItemId: menu.id, quantity: 3, commissionEmployeeId: employee.id, selectedModifiers: [] }] }, actor.id);
      order = await prisma.order.update({ where: { id: created.order.id }, data: { code: key('HD', i) } });
    }
    if (order.paymentStatus === 'UNPAID' && order.status !== 'CANCELLED') await OrdersService.payOrder(order.id, { paymentMethod: 'BANK_TRANSFER', financialAccountId: bank.id }, actor.id, actor.name, 'ADMIN');
    for (const status of ['PREPARING', 'READY', 'COMPLETED'] as const) {
      const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      if (current.status === (status === 'PREPARING' ? 'PENDING' : status === 'READY' ? 'PREPARING' : 'READY')) await OrdersService.updateOrderStatus(order.id, status, actor.id);
    }
    if (!await prisma.orderReturn.findFirst({ where: { note: marker('TH', i) } })) {
      const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
      await SalesReturnService.create({ orderId: order.id, lines: [{ orderItemId: item.id, quantity: 1 }], refundMethod: 'BANK_TRANSFER', financialAccountId: bank.id, note: marker('TH', i) }, actor, key('RETURN', i));
    }
    let waste = await prisma.inventoryWaste.findFirst({ where: { note: marker('HH', i) } });
    if (!waste) { const draft = await InventoryWasteService.create({ note: marker('HH', i), reasonCode: 'SPILL', lines: [{ ingredientId: ingredient.id, quantity: 0.1 }] }, actor); waste = await prisma.inventoryWaste.update({ where: { id: draft.id }, data: { wasteCode: key('HAO', i) } }); }
    if (waste.status === 'DRAFT') await InventoryWasteService.complete(waste.id, actor);
    let check = await prisma.inventoryCheck.findFirst({ where: { note: marker('KK', i) } });
    if (!check) {
      const current = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } });
      const draft = await InventoryCheckService.create({ note: marker('KK', i), lines: [{ ingredientId: ingredient.id, actualQuantity: current.currentStock }] }, actor);
      check = await prisma.inventoryCheck.update({ where: { id: draft.id }, data: { checkCode: key('KK', i) } });
    }
    if (check.status === 'DRAFT') await InventoryCheckService.balance(check.id, actor);
    let drawer = await prisma.cashDrawerShift.findUnique({ where: { accountId_openedById_openRequestId: { accountId: cash.id, openedById: actor.id, openRequestId: key('KET', i) } } });
    if (!drawer) {
      const openingFloat = await prisma.$transaction(tx => CashbookBalanceService.balanceAt(tx, cash.id, new Date()));
      const opened = await CashDrawerService.open(actor, { accountId: cash.id, openingFloat, requestId: key('KET', i) });
      drawer = await prisma.cashDrawerShift.findUniqueOrThrow({ where: { id: opened.id } });
    }
    if (drawer.status === 'OPEN') {
      await CashbookService.createManual({ clientRequestId: key('MANUAL', i), direction: i % 2 ? 'RECEIPT' : 'PAYMENT', accountId: cash.id, categoryId: i % 2 ? receiptCategory.id : paymentCategory.id,
        amount: 10000 + i * 100, paymentMethod: 'CASH', reason: marker('QUY', i), note, counterpartyType: 'OTHER', counterpartyName: key('DT', i) }, actor);
      const live = await CashDrawerService.detail(drawer.id, { page: 1, pageSize: 1 });
      await CashDrawerService.close(actor, drawer.id, { countedCash: live.shift.expectedCash, expectedCash: live.shift.expectedCash, requestId: key('CHOT', i) });
    }
    let reservation = await prisma.reservation.findUnique({ where: { code: key('DB', i) } });
    if (!reservation) {
      const policy = await prisma.reservationPolicy.upsert({ where: { name: 'SYN-OPS Chính sách cọc mẫu' }, update: {}, create: { name: 'SYN-OPS Chính sách cọc mẫu', depositAmount: 100000 } });
      reservation = await prisma.reservation.create({ data: { code: key('DB', i), accessToken: randomBytes(32).toString('hex'), customerId: customer.id, policyId: policy.id,
        scheduledAt: new Date(Date.now() + ((i % 28) + 1) * 86_400_000), partySize: 2 + i % 3, contactName: customer.name, contactPhone: customer.phone!, note: marker('DB', i), depositAmount: policy.depositAmount } });
    }
    if (reservation.depositStatus === 'UNPAID') await ReservationsService.declarePayment(reservation.accessToken);
    if ((await prisma.reservation.findUniqueOrThrow({ where: { id: reservation.id } })).depositStatus === 'WAITING_CONFIRMATION') await ReservationsService.confirmDeposit(reservation.id, { amount: reservation.depositAmount, paymentMethod: 'BANK_TRANSFER', financialAccountId: bank.id, externalReference: key('COC', i) }, actor.id, actor.name, 'ADMIN');
    if (i % 20 === 0 || i === count) console.log(JSON.stringify({ phase: 'transactions', completed: i, count }));
  }
  console.log(JSON.stringify({ phase: 'staff' }));
  const attendanceAdmin = new EmployeeAttendanceAdminService(new PrismaAttendanceAdminStore(prisma));
  for (const employee of employees.slice(priorCount)) {
    if (!await prisma.employeeScheduleRule.findFirst({ where: { employeeId: employee.id, shiftId: shift.id, startDate: new Date(`${workDate}T00:00:00Z`) } })) await EmployeeSchedulesService.createBatch(parseCreateScheduleBatchInput({ employeeIds: [employee.id], shiftIds: [shift.id], startDate: workDate, repeatWeekly: false, calendarWarningAcknowledged: true }), actor, `${SAMPLE_PREFIX}-SCHEDULE-${employee.id}`);
    const rule = await prisma.employeeScheduleRule.findFirstOrThrow({ where: { employeeId: employee.id, shiftId: shift.id } });
    if (!await prisma.employeeAttendanceSession.findFirst({ where: { employeeId: employee.id, scheduleRuleId: rule.id } })) await attendanceAdmin.createManualSession({ employeeId: employee.id, branchId: 1, scheduleRuleId: rule.id, scheduleDate: workDate,
      checkInAt: `${workDate}T08:00:00+07:00`, checkOutAt: `${workDate}T16:00:00+07:00`, reason: note }, actor);
  }
  const payroll = new EmployeePayrollMutationService(prisma);
  let batch = await prisma.employeePayrollBatch.findUnique({ where: { code: key('LUONG', count) } });
  if (!batch) {
    const created = await payroll.create({ branchId: 1, month, scope: 'CUSTOM', employeeIds: employees.slice(priorCount).map(employee => employee.id) }, actor, `${SAMPLE_PREFIX}-PAYROLL-${month}-${priorCount + 1}-${count}`);
    batch = await prisma.employeePayrollBatch.update({ where: { id: created.id }, data: { code: key('LUONG', count), name: `SYN-OPS Bảng lương mẫu ${priorCount + 1}–${count}` } });
  }
  if (batch.status === 'CALCULATED') await payroll.finalize(batch.id, actor, `${SAMPLE_PREFIX}-FINALIZE-${month}-${priorCount + 1}-${count}`);
  const paymentService = new EmployeePayrollPaymentService(prisma);
  for (const line of await prisma.employeePayrollLine.findMany({ where: { payrollBatchId: batch.id } })) {
    if (line.remainingAmount > 0 && !await prisma.employeePayrollPayment.findFirst({ where: { payrollBatchId: batch.id, employeeId: line.employeeId, status: 'SUCCESS' } })) await paymentService.recordPayment(batch.id, line.id, {
      amount: line.remainingAmount, method: 'BANK_TRANSFER', financialAccountId: bank.id, externalReference: `${SAMPLE_PREFIX}-SALARY-${line.employeeId}`, note
    }, actor, `${SAMPLE_PREFIX}-SALARY-${line.employeeId}`);
  }
  // A few live examples keep POS/KDS usable alongside the completed report data.
  for (let i = 1; i <= Math.min(count, 10); i++) {
    if (await prisma.order.findUnique({ where: { code: key('LIVE', i) } })) continue;
    const created = await OrdersService.createOrder({ orderType: 'DINE_IN', tableId: tables[i - 1].id, customerId: customers[i - 1].id,
      ...(i > 5 ? { payLaterOverride: true, payLaterReason: note } : {}), notes: marker('LIVE', i), idempotencyKey: key('LIVE-CREATE', i), items: [{ menuItemId: menus[i - 1].id, quantity: 1, selectedModifiers: [] }] }, actor.id);
    await prisma.order.update({ where: { id: created.order.id }, data: { code: key('LIVE', i) } });
    if (i > 7) await OrdersService.updateOrderStatus(created.order.id, 'PREPARING', actor.id);
  }
  const samples = await operationalSampleCounts();
  await prisma.auditLog.create({ data: { action: 'OPERATIONAL_SAMPLES_COMPLETED', targetType: SAMPLE_PREFIX, actorId: actor.id, metadata: { count, samples, synthetic: true } } });
  return { replay: false, count, samples };
}

if (require.main === module) {
  const count = Number(process.argv.find(argument => argument.startsWith('--count='))?.slice(8) ?? 100);
  seedOperationalSamples(count).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(JSON.stringify({ failed: true, code: error.code ?? error.constructor.name,
      message: error instanceof ApiError || error.constructor === Error ? error.message : 'Sample initialization failed; review schema/domain validations.' })); process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}
