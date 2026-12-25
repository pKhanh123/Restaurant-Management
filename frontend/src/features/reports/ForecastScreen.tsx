import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fetchWeeklyForecast, type WeeklyForecast } from '../../api/forecasting';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { Button } from '../../ui/Button';
import { InlineAlert } from '../../ui/Feedback';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SyntheticWorkflowPanel } from "./SyntheticWorkflowPanel";
import { SyntheticComparisonPanel } from './SyntheticComparisonPanel';
import { ProcurementPreviewPanel } from './ProcurementPreviewPanel';

const dateLabel = (day: string) => {
  const [year, month, date] = day.split('-');
  return year && month && date ? `${date}/${month}/${year}` : day;
};
const timeLabel = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'
}).format(new Date(value));

export function ForecastScreen() {
  const { theme } = useTheme();
  const { token, user } = useAuth();
  const [showSyntheticWorkflow, setShowSyntheticWorkflow] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showProcurement, setShowProcurement] = useState(false);
  const [data, setData] = useState<WeeklyForecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    if (!token) {
      setError('Bạn cần đăng nhập bằng tài khoản quản trị.');
      setLoading(false);
      return;
    }
    setLoading(true);
    void fetchWeeklyForecast(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }, failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Không thể tải dự báo.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, revision]);

  const anchor = data?.historyThrough ?? data?.anchorDate;
  const hasRows = Boolean(data?.days.length && data.items.length);
  return <ScrollView testID="forecast-screen" style={{ backgroundColor: theme.surfaceCanvas }} contentContainerStyle={styles.content}>
    <ScreenHeader title="Dự báo nhu cầu 7 ngày" description="Số phần theo món và ngày. Chỉ xem, không tạo đơn nhập hoặc thay đổi tồn kho."
      actions={<Button variant="secondary" label="Tải lại" testID="forecast-retry" disabled={loading} onPress={() => setRevision(value => value + 1)} />} />
    <View style={[styles.card, { backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle }]}>
      <Text testID="forecast-source" style={[styles.title, { color: theme.textPrimary }]}>Dữ liệu mô phỏng · Không phải doanh số thật</Text>
      <Text style={{ color: theme.textSecondary }}>Mô hình đơn giản: lấy số phần của cùng thứ tuần trước.</Text>
      {data && <Text testID="forecast-provenance" style={{ color: theme.textSecondary }}>
        Mã mô hình: {data.modelVersion ?? data.model} · Tính lúc: {timeLabel(data.generatedAt)} (giờ Việt Nam)
      </Text>}
      {data && <Text testID="forecast-anchor" style={{ color: theme.textSecondary }}>
        {anchor ? `Mốc dữ liệu demo: ${dateLabel(anchor)}`
          : data.days[0] ? `Kỳ dự báo demo bắt đầu: ${dateLabel(data.days[0])}` : 'Chưa xác định kỳ dự báo demo.'}
        {' · Giờ Việt Nam'}
      </Text>}
    </View>
    {user?.role === 'ADMIN' && token && <>
      <Button variant="secondary" testID="forecast-synthetic-workflow-toggle"
        label={showSyntheticWorkflow ? 'Đóng bài tập mô phỏng' : 'Luồng bài tập mô phỏng'}
        onPress={() => setShowSyntheticWorkflow(value => !value)} />
      {showSyntheticWorkflow && <SyntheticWorkflowPanel key={token} token={token} />}
    </>}
    {user?.role === 'ADMIN' && <>
      <Button variant="secondary" testID="forecast-shadow-toggle" label={showComparison ? 'Đóng so sánh mô hình' : 'So sánh mô hình (mô phỏng)'}
        onPress={() => setShowComparison(value => !value)} />
      {showComparison && token ? <SyntheticComparisonPanel key={token} token={token} /> : null}
    </>}
    {user?.role === 'ADMIN' ? <Button variant="secondary" testID="forecast-procurement-toggle"
      label={showProcurement ? 'Đóng kế hoạch mua' : 'Xem kế hoạch mua'}
      onPress={() => setShowProcurement(value => !value)} /> : null}
    {showProcurement ? <ProcurementPreviewPanel /> : null}
    {loading && <View testID="forecast-status" style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={theme.primary} /><Text style={{ color: theme.textSecondary }}>Đang tải dự báo…</Text>
    </View>}
    {error ? <View testID="forecast-status" accessibilityLiveRegion="polite"><InlineAlert title="Không tải được dự báo" message={error} /></View> : null}
    {!loading && !error && data?.status !== 'ready' && <View testID="forecast-status" accessibilityLiveRegion="polite" style={[styles.card, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceBase }]}>
      <Text style={[styles.title, { color: theme.textPrimary }]}>Chưa đủ dữ liệu dự báo</Text>
      <Text style={{ color: theme.textSecondary }}>{data?.message || 'Không có số phần dự báo để hiển thị.'}</Text>
    </View>}
    {!loading && !error && data?.status === 'ready' && !hasRows && <View testID="forecast-status" accessibilityLiveRegion="polite" style={[styles.card, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceBase }]}>
      <Text style={{ color: theme.textSecondary }}>Không có số phần dự báo để hiển thị.</Text>
    </View>}
    {!loading && !error && hasRows && data && <>
      <Text style={{ color: theme.textSecondary }}>Đơn vị: phần · 0 = dự báo không bán · — = không đủ dữ liệu</Text>
      <View style={styles.days}>{data.days.map((day, index) => (
        <View key={day} testID={`forecast-day-${day}`} style={[styles.card, styles.day, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceBase }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>{dateLabel(day)}</Text>
          {data.historyDayStatus?.[index] === 'closed' || data.historyDayStatus?.[index] === 'missing' ? (
            <Text testID={`forecast-history-status-${day}`} style={{ color: theme.textSecondary }}>
              {data.historyDayStatus[index] === 'closed' ? 'Ngày đối chiếu tuần trước: đóng cửa' : 'Ngày đối chiếu tuần trước: thiếu dữ liệu'}
            </Text>
          ) : null}
          {data.items.map(item => {
            const value = item.values[index];
            return <View key={item.menuItemId} style={[styles.row, { borderTopColor: theme.borderSubtle }]}>
              <Text style={[styles.itemName, { color: theme.textPrimary }]}>{item.name}</Text>
              <Text testID={`forecast-cell-${item.menuItemId}-${day}`}
                accessibilityLabel={value == null ? `${item.name}: không đủ dữ liệu` : `${item.name}: ${value} phần`}
                style={{ color: value == null ? theme.textSecondary : theme.textPrimary }}>{value ?? '—'}</Text>
            </View>;
          })}
        </View>
      ))}</View>
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md },
  card: { gap: spacing.sm, borderRadius: radii.md, borderWidth: 1, padding: spacing.md },
  title: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  day: { flexBasis: 270, flexGrow: 1, maxWidth: '100%' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1 },
  itemName: { flexShrink: 1 }
});
