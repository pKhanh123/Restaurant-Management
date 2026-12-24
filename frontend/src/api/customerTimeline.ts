import { getApiBaseUrl } from './config';
import type { ApiErrorResponse } from './contracts';

export type CustomerTimelineEvent = {
  id: number;
  kind: 'RESERVATION' | 'RESERVATION_DEPOSIT' | 'ORDER' | 'ORDER_PAYMENT' | 'SALE_RETURN';
  subtype: string | null;
  code: string;
  status: string;
  paymentStatus: string | null;
  method: string | null;
  occurredAt: string;
  scheduledAt: string | null;
  amount: number | null;
  cashDirection: 'IN' | 'OUT' | null;
  target: { kind: 'reservation' | 'invoice' | 'return'; id: number };
};
export type CustomerTimelinePage = { events: CustomerTimelineEvent[]; nextCursor: string | null };

export async function fetchCustomerTimeline(token: string, customerId: number, cursor?: string): Promise<CustomerTimelinePage> {
  const params = new URLSearchParams({ pageSize: '20' });
  if (cursor) params.set('cursor', cursor);
  const response = await fetch(`${getApiBaseUrl()}/api/customers/${customerId}/timeline?${params}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as ApiErrorResponse | null;
    throw new Error(payload?.error?.message || 'Không thể tải lịch sử khách hàng.');
  }
  return (await response.json() as { data: CustomerTimelinePage }).data;
}
