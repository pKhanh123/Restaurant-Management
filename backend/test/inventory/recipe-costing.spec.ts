import { describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
  db: {
    menuItem: { findUnique: vi.fn(), findMany: vi.fn() },
    menuItemIngredient: { findMany: vi.fn() },
    priceList: { findFirst: vi.fn(), findUnique: vi.fn() },
    priceListItem: { findMany: vi.fn() }
  }
}));
vi.mock('../../src/config/prisma', () => ({ prisma: db }));

import { InventoryService } from '../../src/modules/inventory/inventory.service';
import { InventoryCatalogService } from '../../src/modules/inventory/inventory-catalog.service';
import { PriceListService } from '../../src/modules/price-lists/price-list.service';

const line = (costPerUnit: number, quantityRequired = 2, yieldPercent = 100) => ({
  id: 1, ingredientId: 1, quantityRequired, yieldPercent,
  ingredient: { sku: 'NG-01', name: 'Nguyên liệu', unit: 'g', costPerUnit }
});

function loadItem(lines: ReturnType<typeof line>[], trackStock = false, listPrice = 100, basePrice = 100) {
  const item = {
    id: 1, categoryId: 1, category: { name: 'Đồ ăn' }, sku: 'MON-01', name: 'Món thử',
    basePrice, trackStock, menuItemIngredients: lines, updatedAt: new Date(0), stockQuantity: 5
  };
  db.menuItem.findUnique.mockResolvedValue(item);
  db.menuItem.findMany.mockResolvedValue([item]);
  db.menuItemIngredient.findMany.mockResolvedValue(lines);
  db.priceList.findFirst.mockResolvedValue({ id: 1 });
  db.priceList.findUnique.mockResolvedValue({ id: 1, isActive: true, code: 'GENERAL' });
  db.priceListItem.findMany.mockResolvedValue([{
    id: 1, priceListId: 1, menuItemId: 1, salePrice: listPrice, menuItem: item
  }]);
}

describe('recipe costing displayed by inventory and pricing', () => {
  it.each([
    { trackStock: false, status: 'NO_BOM' },
    { trackStock: true, status: 'NO_FINISHED_GOODS_COST' }
  ])('does not claim 100% margin when cost is unknown: $status', async ({ trackStock, status }) => {
    loadItem([], trackStock);
    expect(await InventoryService.getRecipe(1)).toMatchObject({
      totalCost: 0, profitMargin: 0, costing: { status, totalCost: null, marginPercent: null }
    });
    expect((await PriceListService.getGeneralPriceListData()).items[0]).toMatchObject({
      costPrice: null, marginPercent: null
    });
  });

  it('does not present an unpriced ingredient as free, or understate the cost of a mixed BOM', async () => {
    loadItem([line(10), line(0)]);
    expect((await InventoryService.getRecipe(1)).costing).toEqual({
      status: 'UNPRICED_INGREDIENT', totalCost: null, marginPercent: null
    });
    expect((await PriceListService.getGeneralPriceListData()).items[0]).toMatchObject({
      costPrice: null, marginPercent: null
    });
  });

  it('retains a genuine rounded 0₫ cost only when all ingredient prices are known', async () => {
    loadItem([line(1, 0.1)]);
    expect((await InventoryService.getRecipe(1)).costing).toEqual({
      status: 'PRICED', totalCost: 0, marginPercent: 100
    });
    expect((await PriceListService.getGeneralPriceListData()).items[0]).toMatchObject({
      costPrice: 0, marginPercent: 100
    });
  });

  it('matches the same cost in the inventory catalog without treating tracked stock as a price', async () => {
    const getRows = async () => (await InventoryCatalogService.getCatalog({
      page: 1, pageSize: 25, sortBy: 'sku', sortOrder: 'asc', managementGroup: 'SELLABLE'
    })).rows;
    loadItem([], true);
    expect((await getRows())[0]).toMatchObject({ costPrice: null, stockQuantity: 5 });
    loadItem([line(1, 0.1)], true);
    expect((await getRows())[0]).toMatchObject({ costPrice: 0, stockQuantity: 5 });
  });

  it('exports blank for unknown costs and a real zero for a rounded priced BOM', async () => {
    loadItem([line(0)]);
    expect((await PriceListService.exportPriceList(1)).toString('utf8')).toContain('MON-01,Món thử,Đồ ăn,,100');
    loadItem([line(1, 0.1)]);
    expect((await PriceListService.exportPriceList(1)).toString('utf8')).toContain('MON-01,Món thử,Đồ ăn,0,100');
  });

  it('uses gross ingredient quantity, preserves total cost when price is zero, and computes margin per sale price', async () => {
    loadItem([line(20, 2, 80)], true, 0, 40);
    expect((await InventoryService.getRecipe(1)).costing).toEqual({
      status: 'PRICED', totalCost: 50, marginPercent: -25
    });
    expect((await PriceListService.getGeneralPriceListData()).items[0]).toMatchObject({
      costPrice: 50, marginPercent: null
    });
    loadItem([line(20, 2, 80)], true, 200, 40);
    expect((await PriceListService.getGeneralPriceListData()).items[0]).toMatchObject({
      costPrice: 50, marginPercent: 75
    });
  });
});
