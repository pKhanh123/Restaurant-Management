import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { formatVnd } from './cashbookViewModel';

export const traceStack = { gap: 8, minWidth: 0 } as const;
export const traceActions = { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' } as const;
export function TraceText({ children, title = false }: React.PropsWithChildren<{ title?: boolean }>) {
  const { theme } = useTheme();
  return <Text style={{ color: title ? theme.textPrimary : theme.textSecondary, fontSize: title ? 16 : 14, fontWeight: title ? '700' : '400', flexShrink: 1 }}>{children}</Text>;
}
export const vnd = (amount: number | null) => amount == null ? 'Chưa đủ dữ liệu' : formatVnd(amount);
export const vnStamp = (time: string) => new Date(time).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export function MoneyLine({ label, amount }: { label: string; amount: number | null }) {
  return <View style={{ ...traceActions, justifyContent: 'space-between' }}><TraceText>{label}</TraceText><TraceText title>{vnd(amount)}</TraceText></View>;
}
export { vietnamDate } from '../../lib/vietnamDate';
export function isCashDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '1000-01-02' || s > '9999-12-30') return false;
  const utc = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === s;
}
export function parseVnd(input: string): number | null {
  if (!/^\d+$/.test(input)) return null;
  const value = Number(input);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
