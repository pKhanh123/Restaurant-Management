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
export const vietnamDate = (now = new Date()) => new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
export function isCashDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0,10) === s;
}
export function parseVnd(input: string): number | null {
  if (!/^\d+$/.test(input)) return null;
  const value = Number(input);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
