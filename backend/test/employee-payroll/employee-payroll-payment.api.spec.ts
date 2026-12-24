import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest, seedEmployeeSettingsBaselines, truncateAllTables } from '../helpers/database';

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe('employee payroll payment API', () => {
  let token = '';
  let batchId = 0;
  let lineId = 0;

  beforeEach(async () => {
    await truncateAllTables();
    const admin = await prismaTest.user.create({
      data: { username: `pay-api-${Date.now()}`, passwordHash: 'hash', name: 'Payroll Admin', role: 'ADMIN' }
    });
    token = jwt.sign(
      { sub: String(admin.id), username: admin.username, name: admin.name, role: admin.role },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE }
    );
    const branchId = (await prismaTest.branch.findUniqueOrThrow({ where: { code: 'MAIN' } })).id;
    await seedEmployeeSettingsBaselines(branchId, admin.id);
    const employee = await prismaTest.employee.create({
      data: { code: 'NV-PAYAPI-001', attendanceCode: 'CC-PAYAPI-001', name: 'Nhân viên', phone: '0900000501', startDate: day('2026-01-01') }
    });
    await prismaTest.employeeCompensation.create({
      data: { employeeId: employee.id, payBasis: 'MONTHLY', baseRate: 12_000_000, effectiveFrom: day('2026-01-01'), createdByUserId: admin.id }
    });
    const shift = await prismaTest.workShift.create({ data: { code:'QA_SHIFTFROZEN', name: 'Ca chốt lương sớm', startMinute: 420, endMinute: 600 } });
    const schedule = await prismaTest.employeeScheduleRule.create({ data: { employeeId: employee.id, branchId, shiftId: shift.id, recurrenceType: 'ONCE', startDate: day('2026-09-08'), createdByUserId: admin.id } });
    await prismaTest.employeeAttendanceSession.create({ data: { employeeId: employee.id, branchId, checkInSource: 'ADMIN_MANUAL', checkInAt: new Date('2026-09-08T00:00:00.000Z'), checkOutAt: new Date('2026-09-08T03:00:00.000Z'), scheduleLinkStatus: 'SCHEDULED', scheduleRuleId: schedule.id, scheduleDate: day('2026-09-08'), plannedShiftName: shift.name, plannedStartMinute: 420, plannedEndMinute: 600 } });
    const auth = { Authorization: `Bearer ${token}` };
    const created = await request(app).post('/api/employee-payrolls').set(auth).set('Idempotency-Key', 'payment-api-create').send({
      branchId, month: '2026-09', scope: 'CUSTOM', employeeIds: [employee.id]
    });
    batchId = created.body.data.id;
    lineId = (await prismaTest.employeePayrollLine.findFirstOrThrow({ where: { payrollBatchId: batchId } })).id;
    const finalized = await request(app).post(`/api/employee-payrolls/${batchId}/finalize`)
      .set(auth).set('Idempotency-Key', 'payment-api-finalize').send({});
    expect(finalized.status).toBe(200);
  });

  const payment = (key: string, amount: number) => request(app)
    .post(`/api/employee-payrolls/${batchId}/lines/${lineId}/payments`)
    .set('Authorization', `Bearer ${token}`).set('Idempotency-Key', key)
    .send({ amount, method: 'CASH' });

  it('preserves shift evidence after attendance/resignation edits and resolves only proven payroll voucher pairs', async () => {
    const auth = { Authorization: 'Bearer ' + token };
    const detail = () => request(app).get('/api/employee-payrolls/' + batchId).set(auth);
    const original = (await detail()).body.data.lines[0];
    expect(original.sourceSnapshot.scheduledOccurrences).toMatchObject([{workDate: '2026-09-08', shiftName: 'Ca chốt lương sớm', startMinute:420, endMinute:600}]);
    await prismaTest.employeeAttendanceSession.updateMany({ data: {checkOutAt: new Date('2026-09-08T04:00:00.000Z')} });
    await prismaTest.employee.update({where: {id:original.employeeId}, data: {status:'RESIGNED',endDate: day('2026-09-15')}});
    expect((await detail()).body.data.lines[0]).toMatchObject({actualMinutes:180, sourceSnapshot:original.sourceSnapshot, netAmount:original.netAmount});
    const account = await prismaTest.financialAccount.update({where:{code:'CASH'},data:{openingBalance:20_000_000}});
    await prismaTest.cashbookSetting.update({where:{id:1}, data:{activatedAt:new Date()}});
    const staff = await prismaTest.user.create({data:{username:'trace-cashier',passwordHash:'fixture',name:'Test cashier',role:'CASHIER'}});
    const cashier = { Authorization:'Bearer ' + jwt.sign({sub:String(staff.id),username:staff.username,name:staff.name,role:staff.role},env.JWT_SECRET,{algorithm:'HS256',expiresIn:'1h',issuer:env.JWT_ISSUER,audience:env.JWT_AUDIENCE}) };
    const opened=await request(app).post('/api/cashbook/drawer-shifts').set(auth).send({accountId:account.id,openingFloat:20_000_000,requestId:'test-payroll-drawer'}); expect(opened.status).toBe(201);
    const first = await payment('trace-payment-first',2_000_000); const second = await payment('trace-payment-second',1_000_000);
    expect([first.status,second.status]).toEqual([201,201]);
    const reversed = await request(app).post('/api/employee-payrolls/' + batchId + '/lines/' + lineId + '/payments/' + first.body.data.id + '/reverse').set(auth).set('Idempotency-Key','trace-payment-reverse').send({reason:'Đối chiếu chi nhầm'});
    expect(reversed.status).toBe(200);
    const line=(await detail()).body.data.lines[0]; expect(line.paidAmount).toBe(1_000_000);
    const [v1,v2]=[first,second].map(pmt=>line.payments.find((v:any)=>v.id===pmt.body.data.id));
    expect(v1.voucher.id).not.toEqual(v2.voucher.id); expect(v1.reversalVoucher.id).toBeGreaterThan(0); expect(v2.reversalVoucher).toBeNull();
    for(const vid of [v1.voucher.id,v1.reversalVoucher.id,v2.voucher.id]){
      const link='/api/employee-payrolls/from-voucher/'+vid;
      expect((await request(app).get(link).set(auth)).body.data).toMatchObject({batchId,lineId,paymentId:vid===v2.voucher.id?v2.id:v1.id});
      expect((await request(app).get(link).set(cashier)).status).toBe(403);
      expect((await request(app).get('/api/cashbook/vouchers/'+vid).set(cashier)).status).toBe(404);
      expect((await request(app).get('/api/cashbook/vouchers/'+vid+'/print').set(cashier)).status).toBe(404);
    }
    const visible=(await request(app).get('/api/cashbook').set(cashier)).body.data;
    expect(visible.items).toEqual([]);expect(visible.filteredSummary.rowCount).toBe(0);
    const sought=(await request(app).get('/api/cashbook').query({search:v1.voucher.code,page:1,pageSize:1}).set(cashier)).body.data;expect(sought.items).toEqual([]);expect(sought.filteredSummary.rowCount).toBe(0);
    expect(visible.balanceSummary.closingBalance).toBe(19_000_000);
    expect((await request(app).get('/api/cashbook/export?format=csv').set(cashier)).text).not.toContain(v1.voucher.code);
    const view=(await request(app).get('/api/cashbook/drawer-shifts/'+opened.body.data.id).set(cashier)).body.data;
    expect(view.vouchers.items).toEqual([]);expect(view.shift.expectedCash).toBe(19_000_000);
    expect((await request(app).get('/api/employee-payrolls/'+batchId).set(cashier)).status).toBe(403);
  });

  it('serializes concurrent payments so committed totals never overpay or become negative', async () => {
    const responses = await Promise.all([
      payment('concurrent-payment-a', 8_000_000),
      payment('concurrent-payment-b', 7_000_000)
    ]);

    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    expect(responses.find(response => response.status === 409)?.body.error.code).toBe('PAYROLL_PAYMENT_EXCEEDS_REMAINING');
    const line = await prismaTest.employeePayrollLine.findUniqueOrThrow({ where: { id: lineId } });
    const batch = await prismaTest.employeePayrollBatch.findUniqueOrThrow({ where: { id: batchId } });
    expect([7_000_000, 8_000_000]).toContain(line.paidAmount);
    expect(line.remainingAmount).toBe(12_000_000 - line.paidAmount);
    expect(line.remainingAmount).toBeGreaterThanOrEqual(0);
    expect(batch.totalPaidAmount).toBe(line.paidAmount);
    expect(batch.totalRemainingAmount).toBe(line.remainingAmount);
    expect(await prismaTest.employeePayrollPayment.count({ where: { status: 'SUCCESS' } })).toBe(1);
  });

  it('records and reverses a payment with required idempotency identities and audit history', async () => {
    const recorded = await payment('payment-api-record', 2_000_000);
    expect(recorded.status).toBe(201);
    expect(recorded.body.data).toMatchObject({ amount: 2_000_000, linePaidAmount: 2_000_000, lineRemainingAmount: 10_000_000 });

    const reversed = await request(app)
      .post(`/api/employee-payrolls/${batchId}/lines/${lineId}/payments/${recorded.body.data.id}/reverse`)
      .set('Authorization', `Bearer ${token}`).set('Idempotency-Key', 'payment-api-reverse')
      .send({ reason: 'Hoàn tác giao dịch nhập nhầm' });
    expect(reversed.status).toBe(200);
    expect(reversed.body.data).toMatchObject({ status: 'REVERSED', linePaidAmount: 0, lineRemainingAmount: 12_000_000 });
    expect(await prismaTest.employeePayrollPayment.count()).toBe(1);
    expect(await prismaTest.auditLog.count({ where: { action: { in: ['EMPLOYEE_PAYROLL_PAYMENT_RECORDED', 'EMPLOYEE_PAYROLL_PAYMENT_REVERSED'] } } })).toBe(2);

    const missingKey = await request(app)
      .post(`/api/employee-payrolls/${batchId}/lines/${lineId}/payments`)
      .set('Authorization', `Bearer ${token}`).send({ amount: 1_000, method: 'CASH' });
    expect(missingKey.status).toBe(400);
  });
});
