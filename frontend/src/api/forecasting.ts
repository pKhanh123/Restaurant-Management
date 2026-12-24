import { getApiBaseUrl } from './config';
import type { ApiErrorResponse } from './contracts';

export type WeeklyForecast = {
  source: 'synthetic';
  model: 'same-weekday';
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
