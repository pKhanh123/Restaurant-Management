import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { prismaTest } from '../helpers/database';
import { testSessionFixture } from '../helpers/session-fixture';

const fixture = testSessionFixture('report-document-journal');
const targetId = 1624321;
const heldTime = new Date('2026-12-24T08:25:00.000Z');
const target = '/api/audit?targetType=OrderReturn&targetId=' + targetId;

beforeAll(async () => {
  await fixture.prepare();
  await prismaTest.auditLog.deleteMany({ where: { targetId: { in: [targetId, targetId + 1] }, targetType: { in: ['Order', 'OrderReturn'] } } });
  await prismaTest.auditLog.createMany({ data: [
    { targetType: 'Order', targetId, action: 'ORDER_VOIDED', actorName: 'Người hủy', createdAt: heldTime },
    { targetType: 'OrderReturn', targetId: targetId + 1, action: 'ORDER_RETURN_COMPLETED', actorName: 'Người xử lý phiếu khác', createdAt: heldTime },
    { targetType: 'OrderReturn', targetId, action: 'ORDER_RETURN_COMPLETED', actorName: 'Người xử lý phiếu đã chọn', createdAt: heldTime }
  ]});
});

function token(role: string) {
  return jwt.sign({ sub: fixture.subject(role), username: 'report-fixture', name: 'Kiểm thử', role }, env.JWT_SECRET,
    { issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, expiresIn: '1h' });
}
const authorized = (role: string, url = target) => request(app).get(url).set('Authorization', 'Bearer ' + token(role));

describe('GET /api/audit from report source document', () => {
  it('returns the exact actor and operation for only the selected type/id', async () => {
    const result = await authorized('ADMIN');
    expect(result.status).toBe(200);
    expect(result.body.data.logs).toMatchObject([
      { targetType: 'OrderReturn', targetId, action: 'ORDER_RETURN_COMPLETED', actorName: 'Người xử lý phiếu đã chọn' }
    ]);
    expect(result.body.data.total).toBe(1);
  });

  it('rejects a target id without the type instead of broadening the scope', async () => {
    expect((await authorized('ADMIN', '/api/audit?targetId=' + targetId)).status).toBe(400);
  });

  it.each(['CASHIER', 'KITCHEN'])('does not expose the journal to %s', async role => {
    expect((await authorized(role)).status).toBe(403);
  });

  it('does not expose the journal to a guest', async () => {
    expect((await request(app).get(target)).status).toBe(401);
  });
});
