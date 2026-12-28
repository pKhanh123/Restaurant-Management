import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest, truncateAllTables, validateTestEnvironment } from '../helpers/database';
import { CashbookPostingService } from '../../src/modules/cashbook/cashbook-posting.service';

const base = '/api/cashbook/drawer-shifts';
const account = (type: 'CASH' | 'BANK' | 'E_WALLET', code: string) => prismaTest.financialAccount.create({
  data: { type, code, name: code, openingAt: new Date(Date.now() - 86_400_000), openingBalance: 1_000_000 }
});
let seq = 0;
async function user(role: 'ADMIN' | 'CASHIER' | 'KITCHEN') {
  const actor = await prismaTest.user.create({ data: { username: 'shift-' + (++seq), role, name: role, passwordHash: 'test-only' } });
  const token = jwt.sign({ sub: String(actor.id), role, username: actor.username, name: actor.name, sessionVersion: 0 }, env.JWT_SECRET,
    { expiresIn: '1h', issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE });
  return { id: actor.id, role, name: actor.name, auth: 'Bearer ' + token };
}
const post = (auth: string, path: string, body: object) => request(app).post(path).set('Authorization', auth).send(body);
const open = (auth: string, accountId: number, key: string) => post(auth, base, { accountId, requestId: key, openingFloat: 100_000 });
const close = (auth: string, shiftId: number, countedCash: number, key: string, varianceReason?: string, expectedCash?: number) =>
  post(auth, base + '/' + shiftId + '/close', { requestId: key, countedCash, varianceReason, expectedCash });
async function record(accountId: number, actorId: number, amount: number, at = new Date(), method: 'CASH' | 'BANK_TRANSFER' | 'E_WALLET' = 'CASH') {
  const category = await prismaTest.cashFlowCategory.findUniqueOrThrow({ where: { code: 'CUSTOMER_PAYMENT' } });
  return prismaTest.$transaction(tx => CashbookPostingService.post(tx, {
    direction: 'RECEIPT', accountId, categoryId: category.id, paymentMethod: method, amount,
    occurredAt: at, sourceType: 'ORDER_PAYMENT', sourceTransactionId: ++seq
  }, { id: actorId, role: 'CASHIER' }));
}

describe('cash drawer API: counted cash is not turnover', () => {
  beforeEach(async () => {
    validateTestEnvironment();
    await truncateAllTables();
    await prismaTest.cashbookSetting.update({ where: { id: 1 }, data: { activatedAt: new Date(Date.now() - 3600_000) } });
  });

  it('opens once per physical cash account; unauthenticated/KDS/bank/inactive are rejected', async () => {
    const c = await user('CASHIER'), k = await user('KITCHEN');
    const cash = await account('CASH', 'TILL'), bank = await account('BANK', 'BANK');
    expect((await request(app).get(base)).status).toBe(401);
    expect((await open(k.auth, cash.id, 'kitchen-open')).status).toBe(403);
    expect((await open(c.auth, bank.id, 'bank-not-cash')).status).toBe(409);
    const attempts = await Promise.all([open(c.auth, cash.id, 'open-first'), open(c.auth, cash.id, 'open-second')]);
    expect(attempts.map(r => r.status).sort()).toEqual([201, 409]);
    const key = attempts[0].status === 201 ? 'open-first' : 'open-second';
    const original = attempts.find(r => r.status === 201)!.body.data;
    expect((await open(c.auth, cash.id, key)).body.data.id).toBe(original.id);
    expect(await prismaTest.cashVoucher.count()).toBe(0);
    await prismaTest.cashbookSetting.update({ where: { id: 1 }, data: { activatedAt: null } });
    const unused = await account('CASH', 'UNUSED');
    expect((await open(c.auth, unused.id, 'not-activated')).status).toBe(409);
  });

  it('counts 300k cash, not the 200k bank portion; close/reversal/late posting never rewrite an earlier shift', async () => {
    const c = await user('CASHIER'), admin = await user('ADMIN'), other = await user('CASHIER');
    const cash = await account('CASH', 'TILL'), bank = await account('BANK', 'BANK');
    const oldTime = new Date(Date.now() - 60_000);
    const shift = (await open(c.auth, cash.id, 'open-shift-one')).body.data;
    const cashLine = await record(cash.id, c.id, 300_000);
    const bankLine = await record(bank.id, c.id, 200_000, new Date(), 'BANK_TRANSFER');
    expect(cashLine?.drawerShiftId).toBe(shift.id);
    expect(bankLine?.drawerShiftId).toBeNull();
    expect((await close(other.auth, shift.id, 400_000, 'close-other-cashier')).status).toBe(403);
    expect((await close(c.auth, shift.id, 395_000, 'close-need-reason')).status).toBe(400);
    const closed = (await close(c.auth, shift.id, 395_000, 'close-accepted', 'Thiếu 5.000 khi đếm')).body.data;
    expect(closed).toMatchObject({ status: 'CLOSED', cashReceipts: 300_000, cashPayments: 0,
      expectedCash: 400_000, countedCash: 395_000, variance: -5_000, closedBy: { id: c.id } });
    expect((await close(c.auth, shift.id, 395_000, 'close-accepted', 'Thiếu 5.000 khi đếm')).body.data).toEqual(closed);
    expect((await close(c.auth, shift.id, 396_000, 'close-accepted', 'Sửa số')).status).toBe(409);
    const next = (await open(other.auth, cash.id, 'open-shift-two')).body.data;
    const late = await record(cash.id, c.id, 5_000, oldTime);
    expect(late?.drawerShiftId).toBeNull();
    const reversal = await prismaTest.$transaction(tx => CashbookPostingService.reverseSourceTransaction(tx, 'ORDER_PAYMENT',
      cashLine!.sourceTransactionId!, { id: admin.id, role: 'ADMIN' }, 'Đảo phiếu theo nghiệp vụ'));
    expect(reversal.drawerShiftId).toBe(next.id);
    const detail = await request(app).get(base + '/' + shift.id).set('Authorization', c.auth);
    expect(detail.body.data.shift).toEqual(closed);
    expect(detail.body.data.vouchers.items.map((v: { id: number }) => v.id)).toEqual([cashLine!.id]);
    const nextDetail = await request(app).get(base + '/' + next.id).set('Authorization', admin.auth);
    expect(nextDetail.body.data.shift.cashPayments).toBe(300_000);
    expect(await prismaTest.auditLog.count({ where: { targetId: shift.id, targetType: 'CashDrawerShift' } })).toBe(2);
  });

  it('keeps independent tills and wallets separate; paginates traceable vouchers and validates VND', async () => {
    const cashier = await user('CASHIER'), admin = await user('ADMIN');
    const a = await account('CASH', 'COUNTER-A'), b = await account('CASH', 'COUNTER-B'), wallet = await account('E_WALLET', 'WALLET');
    for (const bad of [-1, 1.5, '5000', Number.MAX_SAFE_INTEGER + 1]) {
      expect((await post(cashier.auth, base, { accountId: a.id, openingFloat: bad, requestId: 'invalid-float' })).status).toBe(400);
    }
    expect((await open(cashier.auth, wallet.id, 'wallet-refused')).status).toBe(409);
    const sa = (await open(cashier.auth, a.id, 'first-till')).body.data;
    const sb = (await open(cashier.auth, b.id, 'second-till')).body.data;
    expect((await post(cashier.auth, base, { accountId: a.id, openingFloat: 1, requestId: 'first-till' })).status).toBe(409);
    const deactivate = () => request(app).patch('/api/cashbook/accounts/' + a.id).set('Authorization', admin.auth).send({ isActive: false });
    expect((await deactivate()).status).toBe(409);
    const a1 = await record(a.id, cashier.id, 20_000), a2 = await record(a.id, cashier.id, 10_000);
    const b1 = await record(b.id, cashier.id, 30_000), w1 = await record(wallet.id, cashier.id, 90_000, new Date(), 'E_WALLET');
    expect([a1?.drawerShiftId,a2?.drawerShiftId,b1?.drawerShiftId,w1?.drawerShiftId]).toEqual([sa.id,sa.id,sb.id,null]);
    const detail = (await request(app).get(base + '/' + sa.id + '?page=2&pageSize=1').set('Authorization', cashier.auth)).body.data;
    expect(detail.vouchers).toMatchObject({ items: [{ id: a1!.id }], total: 2, page: 2, pageSize: 1 });
    const history = (await request(app).get(base + '?accountId=' + b.id).set('Authorization', cashier.auth)).body.data;
    expect(history).toMatchObject({items: [{id: sb.id, cashReceipts: 30_000, expectedCash: 130_000}], total: 1});
    const closed = await close(admin.auth, sa.id, 130_000, 'admin-takes-over');
    expect(closed.status).toBe(200);
    expect(closed.body.data.closedBy.id).toBe(admin.id);
    expect(closed.body.data.openedBy.id).toBe(cashier.id);
    expect((await deactivate()).status).toBe(200);
    expect((await open(cashier.auth, a.id, 'inactive-till')).status).toBe(409);
    expect(await prismaTest.cashVoucher.count()).toBe(4); // No float or variance posting.
  });

  it('keeps the drawer open when newly posted cash changes the expected balance before close', async () => {
    const cashier = await user('CASHIER'), secondCashier = await user('CASHIER');
    const cash = await account('CASH', 'STALE-TILL');
    const opened = await open(cashier.auth, cash.id, 'open-stale-till');
    expect(opened.status).toBe(201);
    const id = opened.body.data.id;
    await record(cash.id, cashier.id, 250_000);
    const getShift = () => request(app).get(base + '/' + id).set('Authorization', cashier.auth);
    const before = await getShift();
    expect(before.body.data.shift.expectedCash).toBe(350_000);

    await record(cash.id, secondCashier.id, 50_000);
    const attempt = await close(cashier.auth, id, 340_000, 'close-using-stale-balance', 'Thiếu tiền lẻ khi đếm', before.body.data.shift.expectedCash);
    expect(attempt.status).toBe(409);
    expect((await getShift()).body.data.shift).toMatchObject({ status: 'OPEN', expectedCash: 400_000, countedCash: null });
    expect(await prismaTest.auditLog.count({ where: { targetId: id, targetType: 'CashDrawerShift', action: 'CASHBOOK_DRAWER_CLOSED' } })).toBe(0);
  });

  it('a posting racing two closes belongs to exactly one side of the frozen total', async () => {
    const c = await user('CASHIER'), a = await account('CASH', 'RACE');
    const shift = (await open(c.auth, a.id, 'race-open')).body.data;
    const [v, x, y] = await Promise.all([record(a.id, c.id, 25_000), close(c.auth, shift.id, 100_000, 'race-close-a', 'Kiểm đếm'),
      close(c.auth, shift.id, 100_000, 'race-close-b', 'Kiểm đếm')]);
    expect([x.status,y.status].sort()).toEqual([200,409]);
    const frozen = [x,y].find(r => r.status === 200)!.body.data;
    expect(frozen.expectedCash).toBe(v?.drawerShiftId === shift.id ? 125_000 : 100_000);
    expect(frozen.variance).toBe(100_000 - frozen.expectedCash);
    const unassigned = await record(a.id, c.id, 10_000);
    expect(unassigned?.drawerShiftId).toBeNull();
    const final = await request(app).get(base + '/' + shift.id).set('Authorization', c.auth);
    expect(final.body.data.shift.expectedCash).toBe(frozen.expectedCash);
  });
});
