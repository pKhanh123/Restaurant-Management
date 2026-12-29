type OriginalDeduction = { id: number; ingredientId: number; quantity: number; costAmount: number };
type PriorReversal = Pick<OriginalDeduction, 'ingredientId' | 'quantity' | 'costAmount'>;

const manualReasons = [
  'UNATTRIBUTED_ORDER', 'MISSING_DEDUCTIONS', 'INVALID_DEDUCTIONS',
  'PRIOR_STOCK_MISMATCH', 'UNKNOWN_LEGACY_HISTORY'
] as const;
type ManualReason = typeof manualReasons[number];

export type InventoryReversalDecision =
  | { status: 'CANCELLATION_SETTLED'; disposition: 'RESTOCK' | 'DISCARD' | 'MIXED'; inventoryWasteId: number | null }
  | { status: 'APPLIED'; sourceTransactionIds: number[] }
  | { status: 'MANUAL_REVIEW'; reason: ManualReason };

export const manualInventoryReview = (reason: ManualReason): InventoryReversalDecision =>
  ({ status: 'MANUAL_REVIEW', reason });

export function readInventoryDecision(value: unknown): InventoryReversalDecision {
  const decision = value as Partial<InventoryReversalDecision> | null | undefined;
  if (decision?.status === 'CANCELLATION_SETTLED' && ['RESTOCK','DISCARD','MIXED'].includes(decision.disposition ?? '') &&
    (decision.inventoryWasteId === null || Number.isSafeInteger(decision.inventoryWasteId))) {
    return decision as InventoryReversalDecision;
  }
  if (decision?.status === 'APPLIED' && Array.isArray(decision.sourceTransactionIds) &&
    decision.sourceTransactionIds.length && decision.sourceTransactionIds.every(id => Number.isSafeInteger(id) && id > 0)) {
    return { status: 'APPLIED', sourceTransactionIds: decision.sourceTransactionIds };
  }
  if (decision?.status === 'MANUAL_REVIEW' && decision.reason && manualReasons.includes(decision.reason)) {
    return manualInventoryReview(decision.reason);
  }
  return manualInventoryReview('UNKNOWN_LEGACY_HISTORY');
}

type InventoryPlan = { decision: InventoryReversalDecision; adjustments: PriorReversal[] };

const skip = (reason: ManualReason): InventoryPlan => ({ decision: manualInventoryReview(reason), adjustments: [] });
const validVnd = (value: number) => Number.isSafeInteger(value) && value >= 0;

// A legacy AUTO_DEDUCT row points only to the order. The caller must first
// establish that the invoice has one line, so every deduction belongs to it.
export function planSingleLineInventoryReversal(
  sold: number, previouslyReturned: number, requested: number,
  deductions: OriginalDeduction[], priorReversals: PriorReversal[],
): InventoryPlan {
  if (!deductions.length) return skip('MISSING_DEDUCTIONS');
  if (![sold, previouslyReturned, requested].every(Number.isSafeInteger) || sold <= 0 ||
    previouslyReturned < 0 || requested <= 0 || previouslyReturned + requested > sold) return skip('INVALID_DEDUCTIONS');

  const byIngredient = new Map<number, OriginalDeduction>();
  for (const deduction of deductions) {
    if (byIngredient.has(deduction.ingredientId) || !Number.isFinite(deduction.quantity) ||
      deduction.quantity >= 0 || !validVnd(deduction.costAmount)) return skip('INVALID_DEDUCTIONS');
    byIngredient.set(deduction.ingredientId, deduction);
  }

  const priorByIngredient = new Map<number, PriorReversal>();
  for (const prior of priorReversals) {
    if (!byIngredient.has(prior.ingredientId) || !Number.isFinite(prior.quantity) ||
      prior.quantity <= 0 || !validVnd(prior.costAmount)) return skip('PRIOR_STOCK_MISMATCH');
    const aggregate = priorByIngredient.get(prior.ingredientId);
    priorByIngredient.set(prior.ingredientId, {
      ingredientId: prior.ingredientId,
      quantity: (aggregate?.quantity ?? 0) + prior.quantity,
      costAmount: (aggregate?.costAmount ?? 0) + prior.costAmount
    });
  }

  const fraction = (quantity: number, count: number) => (count / sold) * quantity;
  const cumulativeCost = (cost: number, count: number) => Number(BigInt(cost) * BigInt(count) / BigInt(sold));
  const adjustments: PriorReversal[] = [];
  for (const deduction of [...byIngredient.values()].sort((a, b) => a.ingredientId - b.ingredientId)) {
    const originalQuantity = -deduction.quantity;
    const expectedPriorQuantity = fraction(originalQuantity, previouslyReturned);
    const expectedPriorCost = cumulativeCost(deduction.costAmount, previouslyReturned);
    const prior = priorByIngredient.get(deduction.ingredientId);
    const actualPriorQuantity = prior?.quantity ?? 0;
    if ((previouslyReturned === 0 && prior) || (previouslyReturned > 0 && !prior) ||
      Math.abs(actualPriorQuantity - expectedPriorQuantity) > originalQuantity * (32 * Number.EPSILON) ||
      (prior?.costAmount ?? 0) !== expectedPriorCost) return skip('PRIOR_STOCK_MISMATCH');

    // Subtract the actual prior stock entries; a complete return closes the
    // original deduction and its recorded VND exactly, including rounding.
    const cumulativeQuantity = fraction(originalQuantity, previouslyReturned + requested);
    const quantity = cumulativeQuantity - actualPriorQuantity;
    if (!(quantity > 0)) return skip('INVALID_DEDUCTIONS');
    adjustments.push({
      ingredientId: deduction.ingredientId,
      quantity,
      costAmount: cumulativeCost(deduction.costAmount, previouslyReturned + requested) - expectedPriorCost
    });
  }
  return {
    decision: { status: 'APPLIED', sourceTransactionIds: deductions.map(row => row.id).sort((a, b) => a - b) },
    adjustments
  };
}
