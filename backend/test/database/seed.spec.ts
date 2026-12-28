import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { prismaTest, validateTestEnvironment, truncateAllTables } from '../helpers/database';
import { seedDatabase } from '../../prisma/seed';

describe('sample seed restrictions', () => {
  const queryDatabase = vi.fn();
  const createUsers = vi.fn();
  const prisma = { $queryRaw: queryDatabase, user: { createMany: createUsers } } as unknown as PrismaClient;

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it('refuses production before reading the database or creating any accounts', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await expect(seedDatabase(prisma)).rejects.toThrow('restricted to development and test');
    expect(queryDatabase).not.toHaveBeenCalled();
    expect(createUsers).not.toHaveBeenCalled();
  });

  it('refuses a client connected to a different database than the configured test target', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    queryDatabase.mockResolvedValue([{ databaseName: 'operational_data' }]);
    await expect(seedDatabase(prisma)).rejects.toThrow('dedicated development or test database');
    expect(createUsers).not.toHaveBeenCalled();
  });

  it('requires explicit, distinct passwords for development logins', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('SEED_ADMIN_PASSWORD', '');
    queryDatabase.mockResolvedValue([{ databaseName: 'crispy_bite_dev' }]);
    await expect(seedDatabase(prisma)).rejects.toThrow('three distinct SEED_*_PASSWORD');
    expect(createUsers).not.toHaveBeenCalled();
  });
});

describe('Database Seed & Schema Verification (Task 5)', () => {
  beforeAll(async () => {
    validateTestEnvironment();
    await truncateAllTables();
    await seedDatabase(prismaTest);
  });

  afterAll(async () => {
    await prismaTest.$disconnect();
  });

  it('tao it nhat 20 tai khoan user co bcrypt password va dung role', async () => {
    await seedDatabase(prismaTest);

    const users = await prismaTest.user.findMany({
      orderBy: { username: 'asc' }
    });

    expect(users.length).toBeGreaterThanOrEqual(20);
    
    const usernames = users.map(u => u.username);
    expect(usernames).toContain('admin');
    expect(usernames).toContain('cashier');
    expect(usernames).toContain('kitchen');

    const roles = users.map(u => u.role);
    expect(roles).toContain('CASHIER');
    expect(roles).toContain('KITCHEN');
    expect(roles).toContain('ADMIN');

    const managerHashes = users.filter(user => user.username.startsWith('manager_')).map(user => user.passwordHash);
    expect(managerHashes).toHaveLength(2);
    expect(new Set(managerHashes).size).toBe(2);
  });

  it('preserves existing staff credentials and roles on reruns', async () => {
    const existing = await prismaTest.user.update({
      where: { username: 'manager_01' },
      data: { passwordHash: 'fixture-existing-hash', role: 'CASHIER' }
    });
    await seedDatabase(prismaTest);
    expect(await prismaTest.user.findUniqueOrThrow({ where: { id: existing.id } })).toMatchObject({
      passwordHash: existing.passwordHash, role: existing.role
    });
  });

  it('tao it nhat 20 mon an kem danh muc va modifier bat buoc', async () => {
    await seedDatabase(prismaTest);

    const menuItems = await prismaTest.menuItem.findMany({
      include: {
        category: true,
        modifierGroups: {
          include: {
            options: true
          }
        }
      }
    });

    expect(menuItems.length).toBeGreaterThanOrEqual(20);

    // Kiem tra co it nhat 1 modifier group bat buoc (isRequired = true)
    const requiredGroup = await prismaTest.modifierGroup.findFirst({
      where: { isRequired: true }
    });

    expect(requiredGroup).not.toBeNull();
    expect(requiredGroup?.isRequired).toBe(true);
  });

  it('tao chinh sach dat coc mac dinh de booking snapshot quy dinh tai thoi diem tao', async () => {
    const policy = await prismaTest.reservationPolicy.findFirst({
      where: { isActive: true },
      orderBy: { id: 'asc' }
    });

    expect(policy).not.toBeNull();
    expect(policy).toMatchObject({
      depositAmount: 300000,
      freeCancelBeforeMinutes: 120,
      lateCancelRefundPercent: 0,
      noShowRefundPercent: 0,
      gracePeriodMinutes: 30,
      isActive: true
    });
  });

  it('tao it nhat 20 ban an voi QR token duy nhat', async () => {
    await seedDatabase(prismaTest);

    const tables = await prismaTest.diningTable.findMany({
      orderBy: { tableNumber: 'asc' }
    });

    expect(tables.length).toBeGreaterThanOrEqual(20);
    expect(tables[0].tableNumber).toBe(1);

    // Tat ca QR tokens phai la duy nhat va co do dai hop le
    const tokens = tables.map(t => t.qrCodeToken);
    const uniqueTokens = new Set(tokens);
    expect(uniqueTokens.size).toBe(tables.length);
    tokens.forEach(token => {
      expect(token).toMatch(/^qr_[A-Za-z0-9_-]{20,}$/);
      expect(token).not.toMatch(/^QR-TABLE-\d{2}$/);
    });
  });

  it('tao menu item voi SKU he thong duy nhat va metadata quan tri mac dinh', async () => {
    await seedDatabase(prismaTest);

    const menuItems = await prismaTest.$queryRaw<
      Array<{
        id: number;
        sku: string;
        menuType: string;
        itemType: string;
        trackStock: number | boolean;
        stockQuantity: number;
        position: string | null;
      }>
    >`SELECT id, sku, menuType, itemType, trackStock, stockQuantity, position FROM MenuItem ORDER BY id ASC`;

    expect(menuItems.length).toBeGreaterThanOrEqual(20);

    const skus = menuItems.map((item) => item.sku);
    expect(new Set(skus).size).toBe(skus.length);

    menuItems.forEach((item) => {
      expect(item.sku).toMatch(/^SP\d{6}$/);
      expect(item.menuType).toMatch(/^(FOOD|DRINK|SERVICE|OTHER)$/);
      expect(item.itemType).toMatch(/^(REGULAR|TOPPING|COMBO|SERVICE)$/);
      expect(item.stockQuantity).toBeGreaterThanOrEqual(0);
      expect(item.position === null || item.position.length > 0).toBe(true);
    });
  });

  it('seed it nhat 20 nguyen vat lieu va map BOM thanh cong cho tat ca mon an co dinh luong', async () => {
    await seedDatabase(prismaTest);

    // Kiem tra it nhat 20 nguyen lieu
    const ingredients = await prismaTest.ingredient.findMany();
    expect(ingredients.length).toBeGreaterThanOrEqual(20);

    // Kiem tra so mon an co BOM
    const bomItems = await prismaTest.menuItemIngredient.findMany({
      select: { menuItemId: true },
      distinct: ['menuItemId']
    });
    expect(bomItems.length).toBeGreaterThanOrEqual(20);

    // Kiem tra mon cu the: Combo 1 Nguoi co dung 4 nguyen lieu (ga, khoai, dau, lon nuoc)
    const combo = await prismaTest.menuItem.findFirst({
      where: { name: 'Combo 1 Người: Gà Giòn + Khoai + Nước' },
      include: {
        menuItemIngredients: {
          include: { ingredient: true }
        }
      }
    });
    expect(combo).not.toBeNull();
    expect(combo?.menuItemIngredients.length).toBe(4);

    // Kiem tra Burger Bo Nuong Pho Mai co dung 3 nguyen lieu (vo banh, bo, pho mai)
    const burger = await prismaTest.menuItem.findFirst({
      where: { name: 'Burger Bò Nướng Phô Mai' },
      include: {
        menuItemIngredients: {
          include: { ingredient: true }
        }
      }
    });
    expect(burger).not.toBeNull();
    expect(burger?.menuItemIngredients.length).toBe(3);
  });
});
