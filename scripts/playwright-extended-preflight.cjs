const { PrismaClient } = require('@prisma/client');
const { resolveExtendedPlaywrightTarget } = require('./playwright-target.cjs');

module.exports = async () => {
  const { db, forecast } = resolveExtendedPlaywrightTarget(process.env);
  const primary = new PrismaClient({ datasources: { db: { url: db.href } } });
  const demo = new PrismaClient({ datasources: { db: { url: forecast.href } } });
  const identity = async (client, url) => {
    const [row] = await client.$queryRaw`SELECT DATABASE() AS schemaName, @@port AS port, @@server_uuid AS uuid`;
    if (row?.schemaName !== url.pathname.slice(1) || Number(row?.port) !== Number(url.port)) {
      throw new Error('The extended Playwright fixture does not match its configured MySQL identity.');
    }
    return row.uuid;
  };
  try {
    const [primaryInstance, demoInstance] = await Promise.all([identity(primary, db), identity(demo, forecast)]);
    if (!primaryInstance || primaryInstance !== demoInstance) {
      throw new Error('Extended browser and forecast fixtures must use the same isolated MySQL instance.');
    }
    const [roleCount, fixtureMenuCount, syntheticOrderCount, everyDemoOrder] = await Promise.all([
      primary.user.count({ where: { username: { in: ['admin', 'cashier', 'kitchen'] }, lockedAt: null } }),
      demo.menuItem.count({ where: { sku: { startsWith: 'SYN-MENU-' } } }),
      demo.order.count({ where: { notes: 'SYNTHETIC_FORECAST_DEMO_v1', code: { startsWith: 'SYN-' } } }),
      demo.order.count()
    ]);
    if (roleCount !== 3 || fixtureMenuCount !== 7 || syntheticOrderCount !== 3365 || syntheticOrderCount !== everyDemoOrder) {
      throw new Error('Extended Playwright requires the base role seed and the separate, exact synthetic forecast fixture.');
    }
  } finally {
    await Promise.all([primary.$disconnect(), demo.$disconnect()]);
  }
};
