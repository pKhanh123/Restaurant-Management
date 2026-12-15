import { getApiBaseUrl } from './config';
import type { ApiErrorResponse, ApiResponse, OrderDto } from './contracts';

export class PartialCancellationError extends Error {
  constructor(message: string, public readonly status?: number) { super(message); }
}

export async function cancelOrderItemPartially(
  token: string, orderId: number, itemId: number,
  input: { quantity: number; reason: string; requestId: string }
): Promise<OrderDto> {
  const response = await fetch(`${getApiBaseUrl()}/api/orders/${orderId}/items/${itemId}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as ApiErrorResponse | null;
    throw new PartialCancellationError(payload?.error?.message || 'Không thể hủy bớt món.', response.status);
  }
  return (await response.json() as ApiResponse<OrderDto>).data;
}

export function cancellationRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  // An idempotency identifier, not a credential. Some React Native runtimes do not expose Web Crypto.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const nibble = Math.floor(Math.random() * 16);
    return (character === 'x' ? nibble : (nibble & 3) | 8).toString(16);
  });
}
