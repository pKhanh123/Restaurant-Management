import { getApiBaseUrl } from './config';
import type { Role } from './contracts';
export type Account = { id: number; username: string; name: string; role: Role; lockedAt: string | null };
export async function accountRequest<T>(token: string | null, path: string, method = 'GET', input?: unknown): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth${path}`, { method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || 'Không thể xử lý tài khoản.');
  return payload.data as T;
}
