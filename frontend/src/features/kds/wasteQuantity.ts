const wasteQuantityFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 12 });

export function formatWasteQuantity(quantity: number): string {
  return wasteQuantityFormat.format(quantity);
}

export function parseWasteQuantity(input: string): number | null {
  const text = input.trim();
  if (!/^(?:(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d+)?|,\d+)$/.test(text)) return null;
  const quantity = Number(text.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}
