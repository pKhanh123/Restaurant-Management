import { z } from 'zod';

const integer = z.number().int().safe();
const nonnegative = integer.nonnegative();
const date = z.string().datetime();
const identity = integer.positive();
const option = z.object({ groupName: z.string(), optionName: z.string(), priceDelta: integer });
export const orderPricingSnapshotSchema = z.object({
  version: z.literal(1),
  vatPercent: nonnegative,
  pricedAt: date,
  promotion: z.object({
    id: identity, code: z.string(), title: z.string(), discountType: z.enum(['PERCENTAGE','FIXED_AMOUNT']),
    discountValue: nonnegative, minOrderValue: nonnegative, maxDiscount: nonnegative.nullable(),
    startsAt: date, endsAt: date, appliedAt: date
  }).nullable(),
  lines: z.array(z.object({
    menuItemId: identity, name: z.string(), unitBase: nonnegative, unitPrice: nonnegative, modifierDelta: integer,
    modifiers: z.array(option),
    priceList: z.object({id:identity,code:z.string(),name:z.string(),version:nonnegative.nullable()}).nullable()
  })).min(1)
});
export type OrderPricingSnapshot = z.infer<typeof orderPricingSnapshotSchema>;

/** No relation reads here. Legacy, incomplete or future-version data must not
 * be filled with a voucher or price list as configured today. */
export function readOrderPricingSnapshot(value: unknown): OrderPricingSnapshot | null {
  const parsed = orderPricingSnapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
