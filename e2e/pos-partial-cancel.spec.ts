import { extendedTarget } from './fixtures/extended-target';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';

async function signIn(page: Page, role: 'cashier' | 'kitchen' | 'admin') {
  const pending = page.waitForResponse(response => response.url().endsWith('/api/auth/login') && response.request().method() === 'POST');
  await page.getByTestId(`demo-btn-${role}`).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  return (await response.json()).data.token as string;
}

function isIntegrationTitle() {
  return process.env.PLAYWRIGHT_COVERAGE === 'extended' || process.env.PLAYWRIGHT_INTEGRATION_TEST === '1'
    ? 'C01/C02: cancel two portions, transfer cashier and kitchen shifts, settle and serve remaining three'
    : 'POS cancels only part of a line, updates the live KDS, and records the amount cancelled in the report';
}
test(isIntegrationTitle(), async ({ browser, request, baseURL }, testInfo) => {
  const extended = extendedTarget(baseURL);
  const isIntegration = Boolean(extended) || process.env.PLAYWRIGHT_INTEGRATION_TEST === '1';
  test.skip(!isIntegration && process.env.PLAYWRIGHT_PARTIAL_CANCEL_TEST !== '1', 'Requires a seeded isolated test server');
  test.setTimeout(60_000);
  const dbUrl = extended?.db ?? new URL(process.env.DATABASE_URL!);
  if (!extended && (dbUrl.protocol !== 'mysql:' || dbUrl.hostname !== '127.0.0.1' || dbUrl.pathname !== (process.env.PLAYWRIGHT_UI_A_TEST === '1' ? '/crispy_bite_dot_ui_a_browser_test' : isIntegration ? '/crispy_bite_dot_integration_browser_test' : '/crispy_bite_dot_e2e_test'))) {
    throw new Error('Refusing to create fixtures outside the dedicated local E2E schema');
  }
  const db = new PrismaClient({ datasources: { db: { url: dbUrl.href } } });
  const origin = new URL(baseURL!).origin;
  const contexts = await Promise.all(Array.from({ length: 3 }, () =>
    browser.newContext({ baseURL, viewport: testInfo.project.use.viewport })));
  let guest: Socket | undefined;
  try {
    await Promise.all(contexts.map(context => context.addInitScript(value => {
      if (window.location.origin === value) window.localStorage.setItem('@crispy_bite_custom_server_host', value);
    }, origin)));
    const [pos, kds, admin] = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all([pos.goto('/'), kds.goto('/'), admin.goto('/')]);
    const [cashierToken, kitchenToken, adminToken] = await Promise.all([signIn(pos, 'cashier'), signIn(kds, 'kitchen'), signIn(admin, 'admin')]);
    const cashier = { Authorization: `Bearer ${cashierToken}` };
    const kitchen = { Authorization: `Bearer ${kitchenToken}` };
    const audit = { Authorization: `Bearer ${adminToken}` };
    await expect(kds.getByTestId('kds-screen-title')).toBeVisible();

    const tag = `E2E-${randomUUID().slice(0, 8)}`;
    const lastTable = await db.diningTable.findFirst({ orderBy: { tableNumber: 'desc' }, select: { tableNumber: true } });
    const table = await db.diningTable.create({ data: { tableNumber: (lastTable?.tableNumber ?? 0) + 1, qrCodeToken: randomUUID() } });
    const category = await db.category.create({ data: { name: `Kiểm thử giao ca (${tag.slice(-8)})` } });
    const menu = await db.menuItem.create({ data: { categoryId: category.id, sku: tag, name: 'Món mẫu giao ca', basePrice: 20_000, trackStock: false } });
    const orderResponse = await request.post('/api/orders', {
      headers: cashier, data: { orderType: 'DINE_IN', tableId: table.id, items: [{ menuItemId: menu.id, quantity: 5 }], idempotencyKey: randomUUID() },
    });
    expect(orderResponse.status(), await orderResponse.text()).toBe(201);
    const { data: { order } } = await orderResponse.json();
    const itemId = order.items[0].id as number;
    const ticket = kds.getByTestId(`kds-card-${order.code}`);
    await expect(ticket).toHaveCount(0);
    const blockPath = `/api/orders/${order.id}/items/${itemId}/cancel`;
    const stockBefore = await db.inventoryTransaction.count({ where: { orderId: order.id } });
    expect((await request.post(blockPath, { headers: kitchen, data: { quantity: 1, reason: 'Forbidden test', requestId: randomUUID() } })).status()).toBe(403);

    guest = io(origin, { autoConnect: false, transports: ['websocket'], reconnection: false, forceNew: true });
    let guestDenied = false, guestReceived = false;
    guest.on('error', (error: { code?: string }) => { if (error.code === 'FORBIDDEN') guestDenied = true; });
    guest.on('order:itemsChanged', () => { guestReceived = true; });
    guest.once('connect', () => guest!.emit('join:room', 'restaurant:staff'));
    guest.connect();
    await expect.poll(() => guestDenied).toBe(true);

    await pos.reload();
    await expect(pos.getByTestId('tab-tables')).toBeVisible();
    await pos.getByTestId('tab-tables').click();
    await pos.getByTestId(`table-card-${table.tableNumber}`).click();
    await pos.getByTestId(`partial-cancel-item-${itemId}`).click();
    await pos.getByTestId('partial-cancel-quantity').fill('2');
    const reason = `Khách đổi số lượng ${tag}`;
    await pos.getByTestId('partial-cancel-reason').fill(reason);
    const cancelling = pos.waitForResponse(response => response.url().endsWith(blockPath) && response.request().method() === 'POST');
    await pos.getByTestId('partial-cancel-confirm').click();
    const result = await cancelling;
    expect(result.status(), await result.text()).toBe(200);
    expect((await result.json()).data.items.find((line: { id: number }) => line.id === itemId).quantity).toBe(3);
    await expect(pos.getByTestId('partial-cancel-success')).toBeVisible();
    await expect(ticket).toHaveCount(0);
    expect(guestReceived).toBe(false);

    const replay = await request.post(blockPath, { headers: cashier, data: result.request().postDataJSON() });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).data.items.find((line: { id: number }) => line.id === itemId).quantity).toBe(3);
    expect(await db.orderItemCancellation.count({ where: { orderId: order.id, source: 'ITEM_CANCEL' } })).toBe(1);
    expect(await db.inventoryTransaction.count({ where: { orderId: order.id } })).toBe(stockBefore);
    const auditApi = await request.get('/api/reports/end-of-day', { headers: audit, params: { concern: 'CANCELLED_ITEMS', search: tag } });
    expect(auditApi.status()).toBe(200);
    expect((await auditApi.json()).data.rows).toEqual([
      expect.objectContaining({ source: 'ITEM_CANCEL', orderId: order.id, orderItemId: itemId, quantity: 2, reason }),
    ]);

    if (isIntegration) {
      const cashierA = await db.user.findUniqueOrThrow({ where: { username: 'cashier' } });
      const cashierB = await db.user.create({ data: {
        username: `cashier-${tag.toLowerCase()}`, name: 'Thu ngan ca sau',
        role: 'CASHIER', passwordHash: cashierA.passwordHash,
      } });
      const signInReplacement = await request.post('/api/auth/login', {
        data: { username: cashierB.username, password: 'cashier123' },
      });
      expect(signInReplacement.status()).toBe(200);
      const replacement = { Authorization: `Bearer ${(await signInReplacement.json()).data.token}` };
      const lockPath = `/api/auth/accounts/${cashierA.id}/lock`;
      let locked = false;
      try {
        const lock = await request.patch(lockPath, { headers: audit, data: { locked: true } });
        expect(lock.status()).toBe(200);
        locked = true;
        await expect(pos.getByTestId('demo-btn-cashier')).toBeVisible();
        expect((await request.get('/api/auth/me', { headers: cashier })).status()).toBe(401);
        const pay = await request.post(`/api/orders/${order.id}/pay`, {
          headers: replacement, data: { paymentMethod: 'CASH' },
        });
        expect(pay.status(), await pay.text()).toBe(200);
        expect((await pay.json()).data.order).toMatchObject({ status: 'PENDING', paymentStatus: 'PAID' });
        const paid = await db.order.findUniqueOrThrow({ where: { id: order.id } });
        expect(Number(paid.totalAmount)).toBe(60000);
        expect(paid.completedAt).toBeNull();
        const charges = await db.orderPaymentTransaction.findMany({ where: { orderId: order.id, status: 'SUCCESS' } });
        expect(charges.map(charge => Number(charge.amount))).toEqual([Number(paid.finalAmount)]);
        expect((await db.diningTable.findUniqueOrThrow({ where: { id: table.id } })).status).toBe('OCCUPIED');
        await expect(ticket).toContainText(/3\s*[x\u00d7]/);
        await kds.reload();
        await expect(ticket).toContainText(/3\s*[x\u00d7]/);
        await expect(ticket).toContainText(/thanh toa|thanh to\u00e1n/i);

        const prepare = await request.patch(`/api/orders/${order.id}/status`, {
          headers: kitchen, data: { status: 'PREPARING' },
        });
        expect(prepare.status(), await prepare.text()).toBe(200);
        const kitchenA = await db.user.findUniqueOrThrow({ where: { username: 'kitchen' } });
        const kitchenB = await db.user.create({ data: {
          username: `kitchen-${tag.toLowerCase()}`, name: 'Bep ca sau',
          role: 'KITCHEN', passwordHash: kitchenA.passwordHash,
        } });
        const kitchenLogin = await request.post('/api/auth/login', {
          data: { username: kitchenB.username, password: 'kitchen123' },
        });
        expect(kitchenLogin.status()).toBe(200);
        const nextKitchen = { Authorization: `Bearer ${(await kitchenLogin.json()).data.token}` };
        const kitchenLockPath = `/api/auth/accounts/${kitchenA.id}/lock`;
        let kitchenLocked = false;
        try {
          expect((await request.patch(kitchenLockPath, { headers: audit, data: { locked: true } })).status()).toBe(200);
          kitchenLocked = true;
          await expect(kds.getByTestId('demo-btn-kitchen')).toBeVisible();
          expect((await request.get('/api/auth/me', { headers: kitchen })).status()).toBe(401);
          for (const status of ['READY', 'COMPLETED']) {
            const change = await request.patch(`/api/orders/${order.id}/status`, {
              headers: nextKitchen, data: { status },
            });
            expect(change.status(), await change.text()).toBe(200);
          }
          expect((await request.patch(kitchenLockPath, { headers: audit, data: { locked: false } })).status()).toBe(200);
          kitchenLocked = false;
          expect((await request.get('/api/auth/me', { headers: kitchen })).status()).toBe(401);
          await signIn(kds, 'kitchen');
          await expect(kds.getByTestId('kds-screen-title')).toBeVisible();
        } finally {
          if (kitchenLocked) await request.patch(kitchenLockPath, { headers: audit, data: { locked: false } });
        }

        await expect(ticket).toHaveCount(0);
        expect((await db.diningTable.findUniqueOrThrow({ where: { id: table.id } })).status).toBe('OCCUPIED');
        for (const [concern, expected] of [
          ['SALES', { recordType: 'INVOICE', orderId: order.id, finalAmount: Number(paid.finalAmount) }],
          ['GOODS', { recordType: 'SALE_ITEM', orderId: order.id, quantity: 3 }],
        ]) {
          const report = await request.get('/api/reports/end-of-day', {
            headers: audit, params: { concern: String(concern), search: order.code },
          });
          expect(report.status()).toBe(200);
          expect((await report.json()).data.rows).toEqual([expect.objectContaining(expected)]);
        }
        const reopen = await request.patch(lockPath, { headers: audit, data: { locked: false } });
        expect(reopen.status()).toBe(200);
        locked = false;
        expect((await request.get('/api/auth/me', { headers: cashier })).status()).toBe(401);
        await signIn(pos, 'cashier');
        await expect(pos.getByTestId('tab-tables')).toBeVisible();
      } finally {
        if (locked) await request.patch(lockPath, { headers: audit, data: { locked: false } });
      }
    }

    await admin.getByTestId('reports-workspace-end-of-day').click();
    await admin.getByTestId('concern-CANCELLED_ITEMS').click();
    await admin.getByTestId('view-HORIZONTAL').click();
    await admin.getByTestId('report-apply').click();
    await expect(admin.getByTestId('report-detail-scroll')).toContainText(reason);
  } finally {
    guest?.disconnect();
    await Promise.all(contexts.map(context => context.close()));
    await db.$disconnect();
  }
});
