import { getApiBaseUrl } from './config';

export type SyntheticModel = 'previous_week' | 'four_week_mean' | 'random_forest_global_v1';
export type SyntheticMetric = { id: SyntheticModel; wape: number | null; mae?: number | null; bias?: number | null; underforecast?: number | null };
export type SyntheticPrediction = {
  date: string; sku: string; actual: number | null;
  previousWeek: number | null; fourWeekMean: number | null; randomForest: number | null;
};
export type SyntheticWeek = { week: string; origin?: string; actualPortions: number; rows: SyntheticPrediction[]; metrics: SyntheticMetric[] };
export type SyntheticIngredient = {
  id: string | number; name: string; unit: string; onHand: number | null; safetyStock: number | null; leadDays: number | null;
  yieldPct: number | null; plannedUsage: number | null; remainingNeed: number | null; shortageBeforeArrival: number | null;
  suggestedArrival: string | null; arrivingWithinHorizon: number | null;
  recipes: { sku: string; name: string; netPerPortion: number; grossPerPortion: number; yieldPct: number }[];
  incoming: { id: string; eta: string | null; state: string; late?: boolean; expected: number; alreadyReceived: number; outstanding: number; counted: boolean; reason: string }[];
};
export type SyntheticWorkflow = {
  version: 'syn-workflow-v1'; source: 'synthetic'; readOnly: true; historyThrough: string;
  dishes: { sku: string; name: string }[];
  quality: {
    historyDays: number; dishCount: number; netPortions: number; observedOpenDays: number;
    closedDays: number; missingDays: number; observedZeroDishDays: number; foldCount: number;
    historyFrom?: string; observedDishDays?: number;
    scenarios: { id: string; label: string; demand: number | null; recordedSales?: number | null; usable: boolean; reason: string }[];
  };
  models: (SyntheticMetric & { label: string })[];
  history: SyntheticWeek[];
  replay: { days: string[]; rows: SyntheticPrediction[] };
  decision: {
    selected: SyntheticModel | 'none'; reason: string; relativeGain: number | null; requiredGain: number;
    rfWinWeeks: number; weekCount: number; coverage: number | null; minWinWeeks?: number; about?: string; alerts: string[];
    scenarios: { id: string; label?: string; selected: SyntheticModel | 'none'; reason: string }[];
  };
  diagnostics: { byDish: { sku: string; metrics: SyntheticMetric[] }[]; byHorizon: { horizon: number; metrics: SyntheticMetric[] }[] };
  procurement: { ingredients: SyntheticIngredient[]; status: 'ready' | 'blocked'; cutoff: string; model: SyntheticModel | 'none'; reviewOnly: true; managerCanWrite: false; blockers?: string[] };
};

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const quantity = (v: unknown) => v === null || (finite(v) && v >= 0);
const asArray = (v: unknown): boolean => Array.isArray(v);

// Fail closed on the scope, the anchor or accidental future actuals. Never fall
// back to the operational procurement endpoint when the fixture fails.
export function parseSyntheticWorkflow(payload: unknown): SyntheticWorkflow {
  const { data: d } = (payload ?? {}) as { data?: SyntheticWorkflow };
  if (!d || d.version !== 'syn-workflow-v1' || d.source !== 'synthetic' || d.readOnly !== true ||
      !isDate(d.historyThrough) || !d.procurement || d.procurement.reviewOnly !== true || d.procurement.managerCanWrite !== false ||
      !['ready', 'blocked'].includes(d.procurement.status) || !isDate(d.procurement.cutoff) ||
      !Array.isArray(d.dishes) || !d.dishes.length || !d.dishes.every(x => typeof x?.sku === 'string' && x.sku.startsWith('SYN-') && typeof x.name === 'string') ||
      !Array.isArray(d.models) || !Array.isArray(d.history) || !d.history.every(w => isDate(w?.week) && Array.isArray(w.rows) && asArray(w.metrics) &&
        w.rows.every(row => isDate(row?.date) && row.date <= d.historyThrough && quantity(row.actual) &&
          quantity(row.previousWeek) && quantity(row.fourWeekMean) && quantity(row.randomForest))) ||
      !Array.isArray(d.replay?.days) || !d.replay.days.length || !d.replay.days.every(day => isDate(day) && day > d.historyThrough) ||
      !Array.isArray(d.replay.rows) || !d.replay.rows.every(row => row?.actual === null && d.replay.days.includes(row.date) &&
        quantity(row.previousWeek) && quantity(row.fourWeekMean) && quantity(row.randomForest)) ||
      !d.quality || !asArray(d.quality.scenarios) || !d.decision || !asArray(d.decision.alerts) || !asArray(d.decision.scenarios) ||
      !d.diagnostics || !asArray(d.diagnostics.byDish) || !asArray(d.diagnostics.byHorizon) ||
      !Array.isArray(d.procurement.ingredients) || !d.procurement.ingredients.every(i => typeof i?.name === 'string' && asArray(i.recipes) && asArray(i.incoming))) {
    throw new Error('Bộ dữ liệu bài tập mô phỏng không hợp lệ hoặc không xác nhận chỉ đọc.');
  }
  return d;
}

export async function fetchSyntheticWorkflow(token: string, signal?: AbortSignal): Promise<SyntheticWorkflow> {
  const response = await fetch(`${getApiBaseUrl()}/api/forecasting/synthetic-workflow`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }, signal
  });
  if (!response.ok) throw new Error(response.status === 403
    ? 'Bài tập mô phỏng chỉ dành cho quản trị viên.'
    : 'Không tải được bộ dữ liệu bài tập mô phỏng.');
  return parseSyntheticWorkflow(await response.json());
}
