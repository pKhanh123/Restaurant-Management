import { grossQuantityRequired } from '../inventory/inventory.math';
import type { IngredientPosition, RecipeLine } from './procurement';

type ForecastDay = { date: string; status: 'open' | 'closed' | 'missing'; portions: { menuItemId: number; portions: number }[] };
export type ProcurementForecast = {
  source: 'synthetic' | 'verified-operational';
  days: ForecastDay[];
  menuItemIds: number[];
};
export type ConfirmedSupply = {
  id: string; ingredientId: number; eta: string | null;
  state: 'in-transit' | 'draft' | 'unconfirmed' | 'received' | 'cancelled';
  expected: number; alreadyReceived: number;
};
export type OperationalProcurementInputs = {
  forecast: ProcurementForecast | null;
  incoming: ConfirmedSupply[] | null;
  leadDaysByIngredient: Record<number, number> | null;
  recipes: RecipeLine[];
  positions: IngredientPosition[];
};
type BlockCode = 'NO_OPERATIONAL_FORECAST' | 'SYNTHETIC_FORECAST' | 'INBOUND_UNKNOWN' | 'LEAD_TIME_UNKNOWN'
  | 'LEAD_TIME_OUT_OF_HORIZON' | 'INCOMPLETE_FORECAST' | 'MISSING_RECIPE_OR_STOCK' | 'INVALID_INPUT';
type PreviewState = {
  readOnly: true;
  asOf: string;
  status: 'blocked' | 'ready';
  blockers: Array<{ code: BlockCode; detail: string }>;
  sources: { forecast: 'synthetic' | 'verified-operational' | 'not-connected'; inbound: 'verified' | 'not-connected'; leadTime: 'verified' | 'not-connected' };
  items: Array<{
    ingredientId: number; name: string; unit: string; sevenDayDemand: number; currentStock: number; safetyStock: number;
    arrivalForNewPurchase: string; arrivingWithinHorizon: number; suggestedQuantity: number; shortageBeforeArrival: number;
    incoming: Array<{ id: string; eta: string | null; outstanding: number; counted: boolean; reason: string }>;
  }>;
};
const dayMs = 86_400_000;
function dayKey(value: string) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00.000Z') : NaN;
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed : NaN;
}
const integerId = (id: number) => Number.isSafeInteger(id) && id > 0;
const nonNegative = (value: number) => Number.isFinite(value) && value >= 0;
const ceiling = (value: number) => Math.max(0, Math.ceil((value - 1e-9) * 1000) / 1000);
const display = (value: number) => Math.round(value * 10000) / 10000;
const reason = {
  noForecast: 'Chưa có dự báo từ doanh số vận hành đã đối soát. Dự báo SYN chỉ dùng để minh họa.',
  synthetic: 'Không dùng dự báo SYN/mô phỏng để tính lượng mua hoặc ghép với tồn kho vận hành.',
  inbound: 'Chưa có đơn mua đã xác nhận kèm ETA và lượng chưa nhận. Phiếu nhập nháp không phải hàng đang về.',
  lead: 'Nhà cung cấp chưa có dữ liệu thời gian giao được xác minh. Không tự mặc định số ngày.',
  missingDay: 'Có ngày thiếu dữ liệu hoặc thiếu món; ngày mở bán 0 vẫn phải có số 0 được xác nhận.',
  invalid: 'Ngày hoặc định lượng đầu vào không hợp lệ. Cần đối chiếu nguồn trước khi tính.',
  noRecipeOrStock: 'Thiếu định lượng hoặc số tồn đã xác nhận cho nguyên liệu cần bán.'
};

export function buildOperationalProcurementPreview(input: OperationalProcurementInputs, now = new Date()): PreviewState {
  return calculatePreview(input, now, 'verified-operational');
}

// A separate, explicit entry point for fixtures. Do not mark synthetic supply as verified operational.
type TeachingSupply = Omit<PreviewState, 'sources'> & {
  sources: { forecast: 'synthetic' | 'not-connected'; inbound: 'synthetic'; leadTime: 'synthetic' };
};
export function buildTeachingProcurementPreview(input: OperationalProcurementInputs, now: Date): TeachingSupply {
  const result = calculatePreview(input, now, 'synthetic');
  return { ...result, sources: {
    forecast: input.forecast?.source === 'synthetic' ? 'synthetic' : 'not-connected',
    inbound: 'synthetic', leadTime: 'synthetic'
  } };
}

function calculatePreview(input: OperationalProcurementInputs, now: Date, expected: ProcurementForecast['source']): PreviewState {
  const { forecast, incoming, leadDaysByIngredient, positions, recipes } = input;
  const state: PreviewState = {
    readOnly: true, asOf: now.toISOString(), status: 'blocked', blockers: [], items: [],
    sources: { forecast: forecast?.source ?? 'not-connected', inbound: incoming === null ? 'not-connected' : 'verified',
      leadTime: leadDaysByIngredient === null ? 'not-connected' : 'verified' }
  };
  const block = (code: BlockCode, detail: string) => { state.blockers.push({ code, detail }); return state; };
  if (forecast === null) block('NO_OPERATIONAL_FORECAST', reason.noForecast);
  if (forecast && forecast.source !== expected) {
    if (expected === 'verified-operational') block('SYNTHETIC_FORECAST', reason.synthetic);
    else block('INVALID_INPUT', 'Bài tập chỉ chấp nhận dữ liệu mô phỏng.');
  }
  if (incoming === null) block('INBOUND_UNKNOWN', reason.inbound);
  if (leadDaysByIngredient === null) block('LEAD_TIME_UNKNOWN', reason.lead);
  if (!forecast || state.blockers.length || incoming === null || leadDaysByIngredient === null) return state;

  const days = forecast.days;
  const cutoff = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dayNumbers = days.map(day => dayKey(day.date));
  const menu = new Set(forecast.menuItemIds);
  if (days.length !== 7 || days[0]?.date !== cutoff || dayNumbers.some((v, i) => !Number.isFinite(v) || (i > 0 && v - dayNumbers[i - 1] !== dayMs))
    || menu.size === 0 || menu.size !== forecast.menuItemIds.length || ![...menu].every(integerId)) {
    return block('INVALID_INPUT', reason.invalid);
  }
  for (const day of days) {
    if (day.status === 'missing') return block('INCOMPLETE_FORECAST', reason.missingDay);
    if (day.status !== 'open' && day.status !== 'closed') return block('INVALID_INPUT', reason.invalid);
    const seen = new Set(day.portions.map(row => row.menuItemId));
    if (seen.size !== day.portions.length || day.portions.some(row => !menu.has(row.menuItemId) || !nonNegative(row.portions))
      || (day.status === 'closed' && day.portions.some(row => row.portions !== 0))) {
      return block('INVALID_INPUT', reason.invalid);
    }
    if (day.status === 'open' && seen.size !== menu.size) return block('INCOMPLETE_FORECAST', reason.missingDay);
  }
  const ingredientById = new Map(positions.map(position => [position.id, position]));
  if (ingredientById.size !== positions.length || positions.some(position => !integerId(position.id))) {
    return block('INVALID_INPUT', reason.invalid);
  }
  const recipeByMenu = new Map<number, RecipeLine[]>();
  const recipeKeys = new Set<string>();
  for (const recipe of recipes) {
    if (!menu.has(recipe.menuItemId)) continue;
    const key = recipe.menuItemId + ':' + recipe.ingredientId;
    if (recipeKeys.has(key) || !integerId(recipe.ingredientId) || !(recipe.quantityRequired > 0) || !Number.isFinite(recipe.quantityRequired)
      || (recipe.yieldPercent !== undefined && !(recipe.yieldPercent > 0 && recipe.yieldPercent <= 100))) {
      return block('INVALID_INPUT', reason.invalid);
    }
    recipeKeys.add(key);
    const list = recipeByMenu.get(recipe.menuItemId) ?? [];
    list.push(recipe);
    recipeByMenu.set(recipe.menuItemId, list);
  }

  const demandByIngredient = new Map<number, number[]>();
  for (const [i, day] of days.entries()) {
    if (day.status === 'closed') continue;
    for (const forecastRow of day.portions) {
      const lines = recipeByMenu.get(forecastRow.menuItemId);
      if (!lines?.length) {
        if (forecastRow.portions > 0) return block('MISSING_RECIPE_OR_STOCK', reason.noRecipeOrStock);
        continue;
      }
      for (const line of lines) {
        if (!ingredientById.has(line.ingredientId)) return block('MISSING_RECIPE_OR_STOCK', reason.noRecipeOrStock);
        const demand = demandByIngredient.get(line.ingredientId) ?? Array<number>(7).fill(0);
        try {
          demand[i] += forecastRow.portions * grossQuantityRequired(line.quantityRequired, line.yieldPercent);
        } catch {
          return block('INVALID_INPUT', reason.invalid);
        }
        if (!Number.isFinite(demand[i])) return block('INVALID_INPUT', reason.invalid);
        demandByIngredient.set(line.ingredientId, demand);
      }
    }
  }
  if (new Set(incoming.map(row => row.id)).size !== incoming.length
    || incoming.some(row => !row.id || !integerId(row.ingredientId) || !nonNegative(row.expected) || !nonNegative(row.alreadyReceived)
      || row.alreadyReceived - row.expected > 8 * Number.EPSILON * Math.max(row.expected, row.alreadyReceived)
      || !['in-transit', 'draft', 'unconfirmed', 'received', 'cancelled'].includes(row.state)
      || (row.eta !== null && !Number.isFinite(dayKey(row.eta))))) return block('INVALID_INPUT', reason.invalid);

  const items: PreviewState['items'] = [];
  for (const [id, demand] of demandByIngredient) {
    const item = ingredientById.get(id)!;
    if (!Number.isFinite(item.currentStock) || !nonNegative(item.minThreshold)) return block('INVALID_INPUT', reason.invalid);
    if (!Object.prototype.hasOwnProperty.call(leadDaysByIngredient, id)) return block('LEAD_TIME_UNKNOWN', item.name + ': ' + reason.lead);
    const leadDays = leadDaysByIngredient[id];
    if (!Number.isSafeInteger(leadDays) || leadDays < 0) return block('INVALID_INPUT', reason.invalid);
    if (leadDays >= days.length) return block('LEAD_TIME_OUT_OF_HORIZON', item.name + ': Hàng mua mới về sau kỳ dự báo; cần kỳ dự báo dài hơn.');
    const arrivalByDay = Array<number>(7).fill(0);
    const events = incoming.filter(row => row.ingredientId === id).map(row => {
      const outstanding = Math.max(0, row.expected - row.alreadyReceived);
      const eta = row.eta ? dayKey(row.eta) : null;
      const notCounted = row.state !== 'in-transit' ? 'Chưa xác nhận đang vận chuyển hoặc đã đóng'
        : !outstanding ? 'Không còn số lượng chờ nhận'
        : eta === null ? 'Chưa có ETA đã xác minh'
        : eta < dayNumbers[0] ? 'Đã quá ETA, cần xác nhận lại'
        : eta > dayNumbers[6] ? 'Dự kiến về sau kỳ'
        : null;
      if (notCounted === null && eta !== null) arrivalByDay[(eta - dayNumbers[0]) / dayMs] += outstanding;
      return { id: row.id, eta: row.eta, outstanding, counted: notCounted === null,
        reason: notCounted ?? 'Chỉ tính số chưa nhận tại ngày ETA trong kỳ' };
    });
    if (!arrivalByDay.every(Number.isFinite)) return block('INVALID_INPUT', reason.invalid);
    let available = item.currentStock;
    let shortageEarly = 0;
    let shortagePostLead = 0;
    for (const [i, used] of demand.entries()) {
      available += arrivalByDay[i] - used;
      if (!Number.isFinite(available)) return block('INVALID_INPUT', reason.invalid);
      if (i < leadDays) shortageEarly = Math.max(shortageEarly, -available);
      else shortagePostLead = Math.max(shortagePostLead, -available);
    }
    items.push({
      ingredientId: id, name: item.name, unit: item.unit, currentStock: item.currentStock, safetyStock: item.minThreshold,
      sevenDayDemand: display(demand.reduce((sum, value) => sum + value, 0)), arrivalForNewPurchase: days[leadDays].date,
      arrivingWithinHorizon: display(arrivalByDay.reduce((sum, value) => sum + value, 0)),
      suggestedQuantity: ceiling(Math.max(shortagePostLead, item.minThreshold - available)),
      shortageBeforeArrival: ceiling(shortageEarly), incoming: events
    });
  }
  return { ...state, status: 'ready', items: items.sort((a, b) => a.ingredientId - b.ingredientId) };
}

// No verified operational forecast, purchase order ETA feed or supplier lead-time dataset
// exists in this version. Do not substitute demo data, receipt drafts, or guessed defaults.
export function readCurrentProcurementPreview() {
  return buildOperationalProcurementPreview({ forecast: null, incoming: null, leadDaysByIngredient: null, positions: [], recipes: [] });
}
