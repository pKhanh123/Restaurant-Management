import type { PriceListItemDto } from '../../api/contracts';

export function averageBOMMargin(items: ReadonlyArray<Pick<PriceListItemDto, 'marginPercent'>>) {
  let sum = 0;
  let known = 0;
  for (const { marginPercent } of items) {
    if (marginPercent === null || !Number.isFinite(marginPercent)) continue;
    sum += marginPercent;
    known += 1;
  }
  return { value: known > 0 ? sum / known : null, known };
}
