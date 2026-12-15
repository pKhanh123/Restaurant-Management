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
