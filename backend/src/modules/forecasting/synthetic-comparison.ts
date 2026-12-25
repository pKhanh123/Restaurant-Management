import { z } from 'zod';
import artifact from './synthetic-replay-v1.json';

// Version 1 is a fixed teaching example, not a rolling clock or a production model.
const dates = Array.from({ length: 7 }, (_, n) => `2026-12-0${n + 1}`);
const portions = z.number().finite().nonnegative();
const schema = z.object({
  version: z.literal('syn-shadow-v1'), source: z.literal('synthetic'), readOnly: z.literal(true),
  historyThrough: z.literal('2026-11-30'), days: z.array(z.string()).length(7),
  model: z.literal('random_forest_global_v1'), defaultModel: z.literal('four_week_mean'),
  holdout: z.object({
    sampleCount: z.literal(392), weekCount: z.literal(8), baselineWape: portions.positive(),
    randomForestWape: portions, rfWinWeeks: z.number().int().min(0).max(8),
    relativeGain: z.number().finite(), requiredGain: z.literal(0.05)
  }).strict(),
  dishes: z.array(z.object({
    sku: z.string(), name: z.string().min(1).max(64),
    baseline: z.array(portions).length(7), randomForest: z.array(portions).length(7)
  }).strict()).length(7)
}).strict().superRefine((value, ctx) => {
  const h = value.holdout;
  if (value.days.some((d, i) => d !== dates[i]) ||
      value.dishes.some((d, i) => d.sku !== `SYN-MENU-${i + 1}`) ||
      Math.abs(h.relativeGain - (1 - h.randomForestWape / h.baselineWape)) > 1e-8 ||
      h.relativeGain >= h.requiredGain) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Inconsistent fixed synthetic replay' });
  }
});

export function readSyntheticComparison(value: unknown = artifact) {
  // A damaged or unrecognised artifact must not masquerade as real or zero demand.
  return schema.parse(value);
}
