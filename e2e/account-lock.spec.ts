import { expect, test, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';

type Session = { token: string; user: { id: number; name: string } };
const headers = (session: Session) => ({ Authorization: `Bearer ${session.token}` });

async function login(page: Page, role: 'admin' | 'cashier' | 'kitchen'): Promise<Session> {
  const response = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.getByTestId(`demo-btn-${role}`).click();
  const result = await response;
  expect(result.status()).toBe(200);
  return (await result.json()).data;
}

for (const targetRole of ['cashier', 'kitchen'] as const) {
  const otherRole = targetRole === 'cashier' ? 'kitchen' : 'cashier';
  const targetScreen = targetRole === 'cashier' ? 'tab-pos' : 'kds-screen-title';
  const otherScreen = otherRole === 'cashier' ? 'tab-pos' : 'kds-screen-title';
  const fixtureName = targetRole === 'cashier' ? 'E2E POS Account Lock' : 'E2E KDS Account Lock';
  const fixturePhone = targetRole === 'cashier' ? '0900000715' : '0900000716';

  test(`Admin can lock and reopen ${targetRole} without restoring their revoked session`, async ({ browser, request, baseURL }, testInfo) => {
    test.skip(!process.env.CI && process.env.PLAYWRIGHT_ACCOUNT_LOCK_TEST !== '1',
      'Run against a freshly seeded disposable database with PLAYWRIGHT_ACCOUNT_LOCK_TEST=1');
    test.setTimeout(60000);
    const contexts = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({ baseURL, viewport: testInfo.project.use.viewport })));
    const serverOrigin = new URL(baseURL!).origin;
    // Configure the actual frontend client to use the same isolated server as Playwright.
    await Promise.all(contexts.map(context => context.addInitScript(origin => {
      if (window.location.origin === origin) {
        window.localStorage.setItem('@crispy_bite_custom_server_host', origin);
      }
    }, serverOrigin)));
    const [admin, target, other] = await Promise.all(contexts.map(context => context.newPage()));
    const sockets: Socket[] = [];
    let cleanup: { accountId: number; adminSession: Session } | undefined;
    try {
      await Promise.all([admin.goto('/'), target.goto('/'), other.goto('/')]);
      const [adminSession, oldSession, otherSession] = await Promise.all([
        login(admin, 'admin'), login(target, targetRole), login(other, otherRole),
      ]);
      await expect(target.getByTestId(targetScreen)).toBeVisible();
      await expect(other.getByTestId(otherScreen)).toBeVisible();

      const employeeHeaders = headers(adminSession);
      const employees = await request.get('/api/employees', {
        headers: employeeHeaders, params: { search: fixturePhone, pageSize: 100 },
      });
      expect(employees.ok()).toBeTruthy();
      const matches = (await employees.json()).data.items.filter((item: { name: string; phone: string }) =>
        item.name === fixtureName && item.phone === fixturePhone);
      expect(matches.length).toBeLessThanOrEqual(1);
      let employeeId: number;
      if (matches.length === 1) {
        employeeId = matches[0].id;
      } else {
        const fixture = await request.post('/api/employees', {
          headers: employeeHeaders, data: { name: fixtureName, phone: fixturePhone, userId: oldSession.user.id },
        });
        expect(fixture.status()).toBe(201);
        employeeId = (await fixture.json()).data.id;
      }
      // The list endpoint omits linked users. Verify this exact fixture through employee detail.
      const detail = await request.get('/api/employees/' + employeeId, { headers: employeeHeaders });
      expect(detail.status()).toBe(200);
      const employee = (await detail.json()).data;
      expect(employee).toMatchObject({ id: employeeId, name: fixtureName, phone: fixturePhone,
        user: { id: oldSession.user.id, username: targetRole, role: targetRole.toUpperCase() } });
      const live = [oldSession, otherSession].map(session => io(baseURL!, {
        auth: { token: session.token }, transports: ['websocket'], reconnection: false, forceNew: true,
      }));
      sockets.push(...live);
      await expect.poll(() => live.map(socket => socket.connected)).toEqual([true, true]);
      let targetDisconnect: string | undefined;
      live[0].on('disconnect', reason => { targetDisconnect = reason; });

      await admin.getByTestId('tab-employees').click();
      await admin.getByTestId('employee-search').fill(employee.name);
      await admin.getByTestId(`employee-row-${employee.id}`).click();
      const status = admin.getByTestId('employee-account-lock-status');
      await expect(status).toHaveText('Đang hoạt động');

      const changeLock = async (locked: boolean) => {
        await admin.getByTestId('employee-account-lock-toggle').click();
        const saving = admin.waitForResponse(response =>
          response.request().method() === 'PATCH' &&
          response.url().endsWith(`/api/auth/accounts/${oldSession.user.id}/lock`) &&
          response.request().postDataJSON()?.locked === locked,
        );
        await admin.getByTestId('employee-account-lock-confirm').click();
        expect((await saving).status()).toBe(200);
        await expect(status).toHaveText(locked ? 'Đã khóa' : 'Đang hoạt động');
      };

      cleanup = { accountId: oldSession.user.id, adminSession };
      await changeLock(true);
      await expect.poll(() => targetDisconnect).toBe('io server disconnect');
      await expect(target.getByTestId(`demo-btn-${targetRole}`)).toBeVisible();
      await expect(target.getByText(/Phiên đăng nhập đã bị thu hồi|Phiên đăng nhập đã hết hạn/)).toBeVisible();
      expect((await request.get('/api/auth/me', { headers: headers(oldSession) })).status()).toBe(401);
      expect((await request.get('/api/auth/me', { headers: headers(otherSession) })).status()).toBe(200);
      expect(live[1].connected).toBe(true);
      await expect(other.getByTestId(otherScreen)).toBeVisible();

      await changeLock(false);
      cleanup = undefined;
      expect((await request.get('/api/auth/me', { headers: headers(oldSession) })).status()).toBe(401);
      const staleSocket = io(baseURL!, { autoConnect: false, auth: { token: oldSession.token },
        transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(staleSocket);
      let staleRejected = false;
      staleSocket.on('connect_error', () => { staleRejected = true; });
      staleSocket.connect();
      await expect.poll(() => staleRejected).toBe(true);
      expect(staleSocket.connected).toBe(false);

      const freshSession = await login(target, targetRole);
      expect(freshSession.token).not.toBe(oldSession.token);
      await expect(target.getByTestId(targetScreen)).toBeVisible();
    } finally {
      // Only recovery for this disposable fixture if the test stops after locking.
      if (cleanup) {
        await request.patch(`/api/auth/accounts/${cleanup.accountId}/lock`, {
          headers: headers(cleanup.adminSession), data: { locked: false },
        });
      }
      sockets.forEach(socket => socket.disconnect());
      await Promise.all(contexts.map(context => context.close()));
    }
  });
}
