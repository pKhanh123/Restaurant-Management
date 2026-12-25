import { z } from 'zod';
import { grossQuantityRequired } from '../inventory/inventory.math';
import { buildTeachingProcurementPreview, type ConfirmedSupply } from './operational-procurement';
import type { IngredientPosition, RecipeLine } from './procurement';
import { readSyntheticComparison } from './synthetic-comparison';
import artifact from './synthetic-history-v1.json';

const count = z.number().int().nonnegative();
const qty = z.number().finite().nonnegative();
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const frozen = z.object({
  version: z.literal('syn-history-v1'),
  quality: z.object({
    historyDays: z.literal(224), dishCount: z.literal(7),
    historyFrom: z.literal('2026-04-21'), historyThrough: z.literal('2026-11-30'),
    netPortions: z.literal(7286), observedOpenDays: z.literal(224), closedDays: z.literal(0), missingDays: z.literal(0),
    observedZeroDishDays: z.literal(3), observedDishDays: z.literal(1568), foldCount: z.literal(28)
  }).strict(),
  weeks: z.array(z.object({
    origin: iso, rows: z.array(z.tuple([iso, z.string(), count, qty, qty, qty])).length(49)
  }).strict()).length(8),
  previousWeekReplay: z.array(z.array(qty).length(7)).length(7)
}).strict();

const ids = ['previous_week', 'four_week_mean', 'random_forest_global_v1'] as const;
type ModelId = typeof ids[number];
const captions: Record<ModelId, string> = {
  previous_week: 'Cùng thứ tuần trước', four_week_mean: 'Trung bình cùng thứ 4 tuần',
  random_forest_global_v1: 'Random Forest'
};
type Row = { date: string; sku: string; actual: number | null; previousWeek: number; fourWeekMean: number; randomForest: number };
type ActualRow = Row & { actual: number };
const estimate = (r: Row, id: ModelId) =>
  id === 'previous_week' ? r.previousWeek : id === 'four_week_mean' ? r.fourWeekMean : r.randomForest;
const round = (n: number) => Number(n.toFixed(9));
const shift = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00.000Z') + n * 86_400_000).toISOString().slice(0, 10);
const total = (a: number[]) => a.reduce((sum, n) => sum + n, 0);

function statistics(rows: ActualRow[]) {
  const actual = total(rows.map(r => r.actual));
  return ids.map(id => {
    const errors = rows.map(r => estimate(r, id) - r.actual);
    const abs = total(errors.map(Math.abs));
    return { id, wape: actual > 0 ? abs / actual : null,
      mae: rows.length ? round(abs / rows.length) : null, bias: round(total(errors)),
      underforecast: round(total(errors.map(n => Math.max(0, -n)))) };
  });
}

type GateInput = {
  baselineWape: number | null; randomForestWape: number | null;
  coverage: number; baselineUsable: boolean; candidateUsable: boolean; rfWinWeeks: number; weekCount: number;
};
const requiredGain = .05;
const minWinWeeks = 6;
const minWeeks = 8;

export function decideTeachingModel(gate: GateInput) {
  const baselineWape = gate.baselineWape;
  const rf = gate.randomForestWape;
  const valid = (v: number | null): v is number => v !== null && Number.isFinite(v) && v >= 0;
  const gain = valid(baselineWape) && baselineWape > 0 && valid(rf) ? 1 - rf / baselineWape : null;
  const chosen = (selected: 'none' | 'four_week_mean' | 'random_forest_global_v1', reason: string, alerts: string[]) =>
    ({ selected, reason, alerts, relativeGain: gain === null ? null : round(gain), requiredGain, minWinWeeks, coverage: gate.coverage,
      rfWinWeeks: gate.rfWinWeeks, weekCount: gate.weekCount });
  if (!gate.baselineUsable || !valid(baselineWape)) return chosen('none',
    'Chưa có baseline đủ tin cậy; không hiển thị phương án mua theo mô hình.',
    ['Thiếu nguồn chuẩn để quay về. Cần đối soát lại kỳ dữ liệu.']);
  if (!gate.candidateUsable || !valid(rf)) return chosen('four_week_mean',
    'Không có kết quả Random Forest hợp lệ, giữ baseline.',
    ['Mô hình thử nghiệm không khả dụng.']);
  if (gate.coverage !== 1 || gate.weekCount < minWeeks) return chosen('four_week_mean',
    'Chưa đủ lượt hoặc số tuần kiểm định để đánh giá Random Forest.',
    ['Độ bao phủ kiểm định thấp; chưa được đổi mô hình.']);
  if (gain === null || gain < requiredGain || gate.rfWinWeeks < minWinWeeks) return chosen('four_week_mean',
    'Random Forest chưa giảm sai số đủ và ổn định theo ngưỡng bài tập; giữ trung bình cùng thứ 4 tuần.',
    ['Random Forest chưa qua ngưỡng thay thế baseline.']);
  return chosen('random_forest_global_v1', 'Random Forest qua ngưỡng trong kịch bản mô phỏng; chưa phê duyệt cho vận hành.', []);
}

const qualityScenarios = [
  { id: 'open-observed-zero', label: 'Có mở bán, bán 0', recordedSales: 0, demand: 0, usable: true,
    reason: 'Số 0 được xác nhận là bán được 0, không phải thiếu dữ liệu.' },
  { id: 'closed', label: 'Đóng cửa', recordedSales: null, demand: null, usable: false,
    reason: 'Không dùng ngày đóng cửa làm ngày bán 0 để tính trung bình.' },
  { id: 'missing', label: 'Thiếu dữ liệu', recordedSales: null, demand: null, usable: false,
    reason: 'Chưa xác minh được dữ liệu; không điền số 0.' },
  { id: 'stockout', label: 'Hết hàng giữa ngày', recordedSales: 2, demand: null, usable: false,
    reason: 'Bán được 2 phần nhưng không biết nhu cầu bị bỏ lỡ; không dùng như nhu cầu đầy đủ.' },
];

const positions: IngredientPosition[] = [
  { id: 1, name: 'Thịt gà mẫu', unit: 'kg', currentStock: 1.5, minThreshold: 2 },
  { id: 2, name: 'Thịt bò mẫu', unit: 'kg', currentStock: 1, minThreshold: .5 },
  { id: 3, name: 'Khoai tây mẫu', unit: 'kg', currentStock: 6, minThreshold: 1 },
  { id: 4, name: 'Gạo mẫu', unit: 'kg', currentStock: 4, minThreshold: 1 },
  { id: 5, name: 'Rau mẫu', unit: 'kg', currentStock: 2.5, minThreshold: .5 }
];
const yieldByIngredient: Record<number, number> = { 1: 80, 2: 90, 3: 85, 4: 100, 5: 72 };
const leadDaysByIngredient: Record<number, number> = { 1: 2, 2: 2, 3: 2, 4: 3, 5: 1 };
const recipes: RecipeLine[] = [
  [1, 1, .18], [2, 1, .20], [3, 2, .12], [3, 5, .02], [4, 3, .12], [5, 1, .12],
  [5, 4, .09], [6, 5, .14], [7, 1, .16], [7, 3, .08], [7, 5, .03]
].map(([menuItemId, ingredientId, quantityRequired]) => ({
  menuItemId, ingredientId, quantityRequired, yieldPercent: yieldByIngredient[ingredientId]
}));
const incoming: ConfirmedSupply[] = [
  { id: 'SYN-PO-01', ingredientId: 1, eta: '2026-12-03', state: 'in-transit', expected: 10, alreadyReceived: 4 },
  { id: 'SYN-PO-02', ingredientId: 1, eta: '2026-11-30', state: 'in-transit', expected: 2, alreadyReceived: 0 },
  { id: 'SYN-PO-03', ingredientId: 1, eta: '2026-12-09', state: 'in-transit', expected: 5, alreadyReceived: 0 },
  { id: 'SYN-PO-04', ingredientId: 3, eta: '2026-12-02', state: 'draft', expected: 8, alreadyReceived: 0 },
  { id: 'SYN-PO-05', ingredientId: 5, eta: null, state: 'in-transit', expected: 2, alreadyReceived: 1 },
  { id: 'SYN-PO-06', ingredientId: 2, eta: '2026-12-01', state: 'received', expected: 1, alreadyReceived: 1 },
];

function supplyPlan(days: string[], dishes: { sku: string; name: string }[], replay: Row[], selected: ReturnType<typeof decideTeachingModel>['selected']) {
  const cutoff = days[0];
  const reviewed = { cutoff, model: selected, reviewOnly: true as const, managerCanWrite: false as const };
  if (selected === 'none') return { ...reviewed, status: 'blocked' as const, ingredients: [], blockers: ['Không có mô hình đủ dữ liệu.'] };
  const plan = buildTeachingProcurementPreview({
    forecast: { source: 'synthetic', menuItemIds: dishes.map((_, i) => i + 1), days: days.map(date => ({
      date, status: 'open', portions: replay.filter(r => r.date === date).map(r => ({
        menuItemId: dishes.findIndex(d => d.sku === r.sku) + 1, portions: estimate(r, selected)
      })) })) },
    recipes, positions, incoming, leadDaysByIngredient
  }, new Date(cutoff + 'T00:00:00+07:00'));
  return { ...reviewed, status: plan.status, blockers: plan.blockers.map(b => b.detail), ingredients: plan.items.map(item => ({
    id: item.ingredientId, name: item.name, unit: item.unit, leadDays: leadDaysByIngredient[item.ingredientId],
    yieldPct: yieldByIngredient[item.ingredientId], onHand: item.currentStock, safetyStock: item.safetyStock,
    plannedUsage: item.sevenDayDemand, arrivingWithinHorizon: item.arrivingWithinHorizon, suggestedArrival: item.arrivalForNewPurchase,
    remainingNeed: item.suggestedQuantity, shortageBeforeArrival: item.shortageBeforeArrival,
    recipes: recipes.filter(r => r.ingredientId === item.ingredientId).map(r => ({
      ...dishes[r.menuItemId - 1], netPerPortion: r.quantityRequired,
      grossPerPortion: round(grossQuantityRequired(r.quantityRequired, r.yieldPercent)), yieldPct: r.yieldPercent
    })),
    incoming: item.incoming.map(event => {
      const input = incoming.find(row => row.id === event.id)!;
      return { ...input, ...event, late: event.eta !== null && input.state === 'in-transit' && event.eta < cutoff };
    })
  })) };
}

const about = 'Chỉ mô phỏng trong bài tập, không chạy định kỳ và không gửi thông báo.';
export function readSyntheticWorkflow(data: unknown = artifact) {
  const source = frozen.parse(data);
  const comparison = readSyntheticComparison();
  const dishes = comparison.dishes.map(({ sku, name }) => ({ sku, name }));
  const days = comparison.days;
  const history = source.weeks.map((week, index) => {
    const origin = shift(comparison.historyThrough, (-7 * (source.weeks.length - index)));
    if (week.origin !== origin) throw new Error('Invalid synthetic holdout origin');
    const rows: ActualRow[] = week.rows.map(([date, sku, actual, previousWeek, fourWeekMean, randomForest], i) => {
      if (date !== shift(origin, Math.floor(i / dishes.length) + 1) || sku !== dishes[i % dishes.length].sku) {
        throw new Error('Invalid synthetic holdout sequence');
      }
      return { date, sku, actual, previousWeek, fourWeekMean, randomForest };
    });
    return { origin, week: rows[0].date, rows, actualPortions: total(rows.map(r => r.actual)), metrics: statistics(rows) };
  });
  const rows = history.flatMap(h => h.rows);
  const models = statistics(rows).map(m => ({ ...m, label: captions[m.id] }));
  const baselineWape = models[1].wape;
  const randomForestWape = models[2].wape;
  const rfWinWeeks = history.filter(w => w.metrics[2].wape! < w.metrics[1].wape!).length;
  if (total(history.map(w => w.actualPortions)) !== 1984 || Math.abs(baselineWape! - comparison.holdout.baselineWape) > 1e-8 ||
      Math.abs(randomForestWape! - comparison.holdout.randomForestWape) > 1e-8 || rfWinWeeks !== comparison.holdout.rfWinWeeks) {
    throw new Error('Synthetic holdout does not match published comparison v1');
  }
  const sampleCount = rows.length;
  const gate: GateInput = { baselineWape, randomForestWape, coverage: sampleCount / (8 * 7 * dishes.length),
    baselineUsable: true, candidateUsable: true, rfWinWeeks, weekCount: history.length };
  const decision = decideTeachingModel(gate);
  const scenarios: { id: string; label: string; changes: Partial<GateInput> }[] = [
    { id: 'missing-candidate', label: 'Mất kết quả Random Forest', changes: { candidateUsable: false } },
    { id: 'insufficient-coverage', label: 'Thiếu dữ liệu kiểm định', changes: { coverage: .75, weekCount: 6 } },
    { id: 'underperformance', label: 'Random Forest kém hơn', changes: { randomForestWape: .5, rfWinWeeks: 2 } },
    { id: 'passes-demo-gate', label: 'Đạt ngưỡng mô phỏng', changes: { randomForestWape: .39, rfWinWeeks: 7 } },
    { id: 'missing-baseline', label: 'Thiếu baseline xác minh', changes: { baselineUsable: false, baselineWape: null } },
  ];
  const lastKnown = new Map(history.at(-1)!.rows.map(r => [r.date + ':' + r.sku, r.actual]));
  if (days.some((date, i) => dishes.some((d, j) => source.previousWeekReplay[j][i] !== lastKnown.get(shift(date, -7) + ':' + d.sku)))) {
    throw new Error('Invalid previous-week teaching forecast');
  }
  const replay: Row[] = days.flatMap((date, i) => comparison.dishes.map((d, j) => ({
    date, sku: d.sku, actual: null, previousWeek: source.previousWeekReplay[j][i],
    fourWeekMean: d.baseline[i], randomForest: d.randomForest[i]
  })));
  return {
    version: 'syn-workflow-v1', source: 'synthetic', readOnly: true, historyThrough: comparison.historyThrough,
    quality: { ...source.quality, scenarios: qualityScenarios }, dishes, models, history, replay: { days, rows: replay },
    diagnostics: {
      byDish: dishes.map(d => ({ sku: d.sku, metrics: statistics(rows.filter(r => r.sku === d.sku)) })),
      byHorizon: days.map((_d, i) => ({ horizon: i + 1, metrics: statistics(history.flatMap(w => w.rows.slice(i * 7, (i + 1) * 7))) }))
    },
    decision: { ...decision, about, scenarios: scenarios.map(s => ({
      id: s.id, label: s.label, ...decideTeachingModel({ ...gate, ...s.changes })
    })) },
    procurement: supplyPlan(days, dishes, replay, decision.selected)
  };
}
