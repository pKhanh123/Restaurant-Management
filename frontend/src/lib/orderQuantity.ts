export const MAX_ORDER_LINE_QUANTITY = 2_147_483_647;

// Keep incomplete digit-only edits (including the empty string), but never coerce mixed text.
export function isOrderQuantityDraft(text: string): boolean {
  return !/[^0-9]/.test(text);
}

export function parseOrderQuantity(text: string): number | null {
  const raw = text.trim();
  if (!raw || !isOrderQuantityDraft(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_ORDER_LINE_QUANTITY ? value : null;
}
