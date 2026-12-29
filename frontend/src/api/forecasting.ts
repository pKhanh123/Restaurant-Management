import { getApiBaseUrl } from './config';
import type { ApiErrorResponse } from './contracts';

export type WeeklyForecast = {
  source: 'synthetic';
  model: 'same-weekday';
  modelVersion?: string;
  generatedAt: string;
  status: 'ready' | 'insufficient-data';
  days: string[];
  items: Array<{ menuItemId: number; name: string; values: Array<number | null> }>;
  historyThrough?: string;
  historyDayStatus?: Array<'observed-open' | 'closed' | 'missing'>;
  anchorDate?: string;
  message?: string;
};

export async function fetchWeeklyForecast(token: string, signal?: AbortSignal): Promise<WeeklyForecast> {
  const response = await fetch(`${getApiBaseUrl()}/api/forecasting/weekly`, {
    headers: { Authorization: `Bearer ${token}` }, signal
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as ApiErrorResponse | null;
    throw new Error(payload?.error?.message || 'Không thể tải dự báo.');
  }
  return (await response.json() as { data: WeeklyForecast }).data;
}

export type ProcurementPreview = {
  provenance?: { model: string; confirmedAt: string; revision: number; historyThrough: string; note: string; performanceValidated: false };
  readOnly: true;
  asOf: string;
  status: 'blocked' | 'ready';
  blockers: Array<{ code: string; detail: string }>;
  sources: { forecast: 'synthetic' | 'verified-operational' | 'not-connected'; inbound: 'verified' | 'not-connected'; leadTime: 'verified' | 'not-connected' };
  items: Array<{
    ingredientId: number; name: string; unit: string; sevenDayDemand: number; currentStock: number; safetyStock: number;
    arrivalForNewPurchase: string; arrivingWithinHorizon: number; suggestedQuantity: number; shortageBeforeArrival: number;
    incoming: Array<{ id: string; eta: string | null; outstanding: number; counted: boolean; reason: string }>;
  }>;
};

export type PlanningSources = {
  asOf: string; expectedRevision: number; menuItemIds: number[]; calendar: { date: string; open: boolean }[];
  incoming: { id: string; ingredientId: number; eta: string; expected: number; alreadyReceived: number;
    state: 'in-transit' | 'draft' | 'unconfirmed' | 'received' | 'cancelled' }[];
  leadDaysByIngredient: Record<number, number>; confirmationNote: string; confirmed: true;
};
export type PlanningSourceData = { today: string; dates: string[]; snapshot: PlanningSources | null; revision: number; confirmedAt: string | null;
  menus: { id:number; name:string }[]; ingredients:{ id:number; name:string; unit:string }[] };
export async function planningSourcesRequest(token: string, input?: PlanningSources): Promise<PlanningSourceData | { revision: number }> {
  const response = await fetch(`${getApiBaseUrl()}/api/forecasting/planning-sources`, {
    method: input ? 'PUT' : 'GET', headers:{ Authorization:`Bearer ${token}`, 'Content-Type':'application/json' },
    ...(input ? { body:JSON.stringify(input) } : {})
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || 'Không thể xác nhận nguồn lập kế hoạch.');
  return payload.data as PlanningSourceData | { revision:number };
}

export async function fetchProcurementPreview(token: string, signal?: AbortSignal): Promise<ProcurementPreview> {
  const response = await fetch(`${getApiBaseUrl()}/api/forecasting/procurement-preview`, {
    headers: { Authorization: `Bearer ${token}` }, signal
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as ApiErrorResponse | null;
    throw new Error(payload?.error?.message || 'Không thể tải kế hoạch mua.');
  }
  const { data } = await response.json() as { data: ProcurementPreview };
  if (data.readOnly !== true) throw new Error('Phản hồi không xác nhận đây là bản xem trước chỉ đọc.');
  return data;
}

export type SyntheticComparison = {
  version: 'syn-shadow-v1'; source: 'synthetic'; readOnly: true; historyThrough: string; days: string[];
  model: 'random_forest_global_v1'; defaultModel: 'four_week_mean';
  holdout: { sampleCount: number; weekCount: number; baselineWape: number; randomForestWape: number;
    rfWinWeeks: number; relativeGain: number; requiredGain: number };
  dishes: { sku: string; name: string; baseline: number[]; randomForest: number[] }[];
};

export async function fetchSyntheticComparison(token: string, signal?: AbortSignal): Promise<SyntheticComparison> {
  const r = await fetch(`${getApiBaseUrl()}/api/forecasting/synthetic-comparison`, {
    headers: { Authorization: `Bearer ${token}` }, signal
  });
  if (!r.ok) throw new Error('Không thể tải kết quả so sánh mô phỏng.');
  const { data } = await r.json() as { data: SyntheticComparison };
  // Null numeric values are unknown, not zero (Intl.NumberFormat would coerce null to 0).
  const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const portions = (v: unknown) => Array.isArray(v) && v.length === 7 && v.every(n => finite(n) && n >= 0);
  const h = data?.holdout;
  if (data?.version !== 'syn-shadow-v1' || data.source !== 'synthetic' || data.readOnly !== true ||
      data.defaultModel !== 'four_week_mean' || data.model !== 'random_forest_global_v1' || data.historyThrough !== '2026-11-30' ||
      !Array.isArray(data.days) || data.days.length !== 7 || !data.days.every((day, i) => day === '2026-12-0' + (i + 1)) ||
      !Array.isArray(data.dishes) || data.dishes.length !== 7 || !data.dishes.every((d, i) =>
        d?.sku === 'SYN-MENU-' + (i + 1) && typeof d.name === 'string' && d.name.trim().length > 0 &&
        portions(d.baseline) && portions(d.randomForest)) ||
      !h || h.weekCount !== 8 || h.sampleCount !== 392 || !Number.isInteger(h.rfWinWeeks) ||
      h.rfWinWeeks < 0 || h.rfWinWeeks > h.weekCount || !finite(h.baselineWape) || h.baselineWape <= 0 ||
      !finite(h.randomForestWape) || h.randomForestWape < 0 || !finite(h.relativeGain) ||
      h.requiredGain !== .05 || h.relativeGain >= h.requiredGain ||
      Math.abs(h.relativeGain - (1 - h.randomForestWape / h.baselineWape)) > 1e-8) {
    throw new Error('Bản so sánh mô phỏng không hợp lệ.');
  }
  return data;
}
