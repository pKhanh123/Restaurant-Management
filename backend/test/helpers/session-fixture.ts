import { Role } from '@prisma/client';
import { prismaTest, validateTestEnvironment } from './database';

/** A real user record for route tests now that staff role comes from persistence. */
export function testSessionFixture(prefix: string) {
  const ids = new Map<string, number>();
  return {
    async prepare() {
      validateTestEnvironment();
      for (const role of [Role.ADMIN, Role.CASHIER, Role.KITCHEN]) {
        const username = prefix + '-' + role.toLowerCase();
        const user = await prismaTest.user.upsert({
          where: { username }, update: {},
          create: { username, name: 'Auth fixture', passwordHash: 'unused-fixture', role }
        });
        ids.set(role, user.id);
      }
    },
    subject(role: string) {
      const id = ids.get(role);
      if (!id) throw new Error('Missing persisted test user: ' + role);
      return String(id);
    }
  };
}