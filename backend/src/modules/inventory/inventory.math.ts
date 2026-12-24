export interface WeightedAverageParams {
  currentStock: number;
  currentCost: number;
  incomingQty: number;
  incomingCost: number;
}

export interface WeightedAverageResult {
  newStock: number;
  newCost: number;
}

/**
 * Tinh toan ton kho va gia von binh quan gia quyen theo quy tac nghiep vu Q1 & Q3:
 * - Khi ton kho hien tai >= 0: Ap dung cong thuc binh quan gia quyen tieu chuan.
 * - Khi ton kho hien tai < 0: Tuyet doi KHONG dua so am vao nhan phep tinh binh quan (tranh meo gia).
 *   Hang nhap moi se bu tru luong am. Neu sau bu tru co duong (newStock > 0), gia von moi se lay truc tiep
 *   theo gia cua lo hang moi (incomingCost).
 */
export function calculateNewWeightedAverageCost(params: WeightedAverageParams): WeightedAverageResult {
  const { currentStock, currentCost, incomingQty, incomingCost } = params;

  if (incomingQty <= 0) {
    throw new Error('Số lượng nhập kho phải lớn hơn 0');
  }
  if (incomingCost < 0) {
    throw new Error('Đơn giá nhập kho không được nhỏ hơn 0');
  }

  const newStock = Math.round((currentStock + incomingQty) * 1000) / 1000;

  // Truong hop 1: Ton kho hien tai am (Quy tac Q3)
  if (currentStock < 0) {
    // Luong nhap bu tru cho luong am. Du newStock <= 0 hay > 0, gia von hien tai lay theo lo moi
    return {
      newStock,
      newCost: Math.round(incomingCost)
    };
  }

  // Truong hop 2: Ton kho hien tai = 0 hoac duong
  if (currentStock === 0) {
    return {
      newStock,
      newCost: Math.round(incomingCost)
    };
  }

  // Cong thuc binh quan gia quyen tieu chuan
  const currentTotalValue = currentStock * currentCost;
  const incomingTotalValue = incomingQty * incomingCost;
  const newAverageCost = Math.round((currentTotalValue + incomingTotalValue) / newStock);

  return {
    newStock,
    newCost: newAverageCost
  };
}

/** Convert usable recipe quantity into raw stock quantity for one portion. */
export function grossQuantityRequired(quantityRequired: number, yieldPercent = 100): number {
  if (!Number.isFinite(quantityRequired) || quantityRequired <= 0 ||
      !Number.isFinite(yieldPercent) || yieldPercent <= 0 || yieldPercent > 100) {
    throw new Error('Định lượng hoặc tỷ lệ thu hồi không hợp lệ');
  }
  const gross = quantityRequired * 100 / yieldPercent;
  if (!Number.isFinite(gross) || gross <= 0) throw new Error('Lượng xuất kho sau quy đổi không hợp lệ');
  return gross;
}

/** Cost one menu portion using raw stock quantities after processing yield. */
export function calculateRecipeCost(
  bom: Array<{ quantityRequired: number; yieldPercent?: number; costPerUnit: number }>
): number {
  if (!bom || bom.length === 0) {
    return 0;
  }

  const total = bom.reduce((sum, item) => {
    return sum + grossQuantityRequired(item.quantityRequired, item.yieldPercent) * item.costPerUnit;
  }, 0);

  return Math.round(total);
}

/**
 * Tinh gia von BOM nhung phan biet cong thuc rong voi cong thuc co gia von 0.
 * Catalog va bang gia dung null de hien thi mon chua co du lieu BOM.
 */
export function calculateRecipeCostOrNull(
  bom: Array<{ quantityRequired: number; yieldPercent?: number; costPerUnit: number }>
): number | null {
  if (!bom || bom.length === 0) {
    return null;
  }

  return calculateRecipeCost(bom);
}

export type MenuItemCosting =
  | { status: 'PRICED'; totalCost: number; marginPercent: number | null }
  | { status: 'NO_BOM' | 'NO_FINISHED_GOODS_COST' | 'UNPRICED_INGREDIENT'; totalCost: null; marginPercent: null };

/** Current BOM estimate, not the historical cost of a sale. A zero unit price
 * has no known-price marker (Ingredient.costPerUnit defaults to zero).
 * A complete BOM with positive unit prices may still round to 0 VND/portion. */
export function menuItemCosting(
  bom: Parameters<typeof calculateRecipeCost>[0],
  trackStock: boolean,
  salePrice = 0
): MenuItemCosting {
  if (!bom.length) {
    return {
      status: trackStock ? 'NO_FINISHED_GOODS_COST' : 'NO_BOM',
      totalCost: null,
      marginPercent: null
    };
  }
  if (bom.some(line => !Number.isFinite(line.costPerUnit) || line.costPerUnit <= 0)) {
    return { status: 'UNPRICED_INGREDIENT', totalCost: null, marginPercent: null };
  }
  const totalCost = calculateRecipeCost(bom);
  return {
    status: 'PRICED',
    totalCost,
    marginPercent: salePrice > 0 ? Number((((salePrice - totalCost) / salePrice) * 100).toFixed(2)) : null
  };
}
