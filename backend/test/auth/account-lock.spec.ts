import { createServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { io as connectSocket } from 'socket.io-client';
import { setupSocketServer } from '../../src/config/socket';
import { setSocketIO } from '../../src/lib/socket';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../../src/app';
import { prismaTest, validateTestEnvironment } from '../helpers/database';
import { seedDatabase } from '../../prisma/seed';

const login = (username: string, password: string, ip: string) =>
  request(app).post('/api/auth/login').set('X-Forwarded-For', ip).send({ username, password });

describe('Admin account lock REST flow', () => {
  beforeAll(async () => {
    validateTestEnvironment();
    await seedDatabase(prismaTest);
  });
  afterAll(async () => prismaTest.$disconnect());
  it('revokes a live token, denies cashier lock requests, and requires fresh login after unlock', async () => {
    const admin = await login('admin', process.env.SEED_ADMIN_PASSWORD || 'admin123', '192.0.2.1');
    const password = process.env.SEED_CASHIER_PASSWORD || 'cashier123';
    const cashier = await login('cashier', password, '192.0.2.2');
    expect(admin.status).toBe(200);
    expect(cashier.status).toBe(200);
    const id = cashier.body.data.user.id;
    const adminToken = admin.body.data.token;
    const oldToken = cashier.body.data.token;
    const change = (token: string, locked: boolean) =>
      request(app).patch('/api/auth/accounts/' + id + '/lock').set('Authorization', 'Bearer ' + token).send({ locked });
    const me = (token: string) => request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + token);
    expect((await change(oldToken, true)).status).toBe(403);
    expect((await me(oldToken)).status).toBe(200);
    expect((await change(adminToken, true)).status).toBe(200);
    try {
      expect((await me(oldToken)).status).toBe(401);
      expect((await login('cashier', password, '192.0.2.2')).status).toBe(401);
      expect((await me(adminToken)).status).toBe(200);
      expect(await prismaTest.auditLog.count({ where: { action: 'USER_LOCKED', targetType: 'User', targetId: id } })).toBeGreaterThan(0);
    } finally {
      expect((await change(adminToken, false)).status).toBe(200);
    }
    expect((await me(oldToken)).status).toBe(401);
    const fresh = await login('cashier', password, '192.0.2.2');
    expect(fresh.status).toBe(200);
    expect((await me(fresh.body.data.token)).status).toBe(200);
  });
  it('disconnects the locked staff socket without disconnecting another staff session', async () => {
    const admin = await login('admin', process.env.SEED_ADMIN_PASSWORD || 'admin123', '192.0.2.3');
    const kitchen = await login('kitchen', process.env.SEED_KITCHEN_PASSWORD || 'kitchen123', '192.0.2.4');
    expect(admin.status).toBe(200);
    expect(kitchen.status).toBe(200);
    const http = createServer(app);
    const io = new SocketServer(http);
    setupSocketServer(io);
    setSocketIO(io);
    await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
    const address = http.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to listen');
    const endpoint = 'http://127.0.0.1:' + address.port;
    const options = { autoConnect: false, reconnection: false, timeout: 3000 };
    const kitchenClient = connectSocket(endpoint, { ...options, auth: { token: kitchen.body.data.token } });
    const adminClient = connectSocket(endpoint, { ...options, auth: { token: admin.body.data.token } });
    const setLock = (locked: boolean) => request(app)
      .patch('/api/auth/accounts/' + kitchen.body.data.user.id + '/lock')
      .set('Authorization', 'Bearer ' + admin.body.data.token).send({ locked });
    const connect = (client: typeof kitchenClient) => new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
      client.connect();
    });
    try {
      await Promise.all([connect(kitchenClient), connect(adminClient)]);
      const disconnected = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Locked socket was not disconnected')), 3000);
        kitchenClient.once('disconnect', reason => { clearTimeout(timer); resolve(reason); });
      });
      const [response, reason] = await Promise.all([setLock(true), disconnected]);
      expect(response.status).toBe(200);
      expect(reason).toBe('io server disconnect');
      expect(adminClient.connected).toBe(true);
    } finally {
      kitchenClient.disconnect();
      adminClient.disconnect();
      setSocketIO(null);
      await new Promise<void>(resolve => { void io.close(() => resolve()); });
      await setLock(false);
    }
  });

});
