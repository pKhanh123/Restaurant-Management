import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { fetchSyntheticComparison, type SyntheticComparison } from '../../api/forecasting';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing, radii, typography } from '../../theme';
import { Button } from '../../ui/Button';
import { InlineAlert } from '../../ui/Feedback';

const pct = (n: number) => new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 2 }).format(n);
const amount = (n: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(n);
const dateLabel = (day: string) => day.split('-').reverse().join('/');

export function SyntheticComparisonPanel({ token }: { token: string }) {
  const { theme } = useTheme();
  const [data, setData] = useState<SyntheticComparison | null>(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [dayIndex, selectDay] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(false); selectDay(0);
    void fetchSyntheticComparison(token, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value);
    }, () => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [token, revision]);
  const primary = { color: theme.textPrimary };
  const secondary = { color: theme.textSecondary };
  return <View testID="forecast-shadow-panel" style={[styles.card, { backgroundColor: theme.surfaceBase, borderColor: theme.borderSubtle }]}>
    <Text accessibilityRole="header" style={[styles.title, primary]}>So sánh dự báo · Bài tập mô phỏng</Text>
    <Text style={secondary}>Kịch bản phát lại, không phải 7 ngày sắp tới. Không dùng để lập phiếu nhập.</Text>
    {error ? <>
      <InlineAlert title="Chưa thể hiện so sánh" message="Không có kết quả hợp lệ để hiển thị." />
      <Button variant="secondary" label="Tải lại so sánh" onPress={() => setRevision(n => n + 1)} />
    </> : !data ? <ActivityIndicator accessibilityLabel="Đang tải so sánh" /> : <>
      <Text style={secondary}>Kỳ {dateLabel(data.days[0])}–{dateLabel(data.days[6])} · Chốt dữ liệu {dateLabel(data.historyThrough)} (giờ Việt Nam) · {data.version}</Text>
      <Text style={[styles.title, primary]}>Đối chiếu trên {data.holdout.weekCount} tuần kiểm định</Text>
      <Text style={secondary}>WAPE (càng thấp càng tốt) · {data.holdout.sampleCount} lượt món/ngày: trung bình cùng thứ 4 tuần {pct(data.holdout.baselineWape)}, Random Forest {pct(data.holdout.randomForestWape)}.</Text>
      <Text testID="shadow-decision" style={primary}>Giữ trung bình 4 tuần. Random Forest thắng {data.holdout.rfWinWeeks}/{data.holdout.weekCount} tuần nhưng chỉ giảm sai số tương đối {pct(data.holdout.relativeGain)}, chưa đạt ngưỡng {pct(data.holdout.requiredGain)}.</Text>
      <Text style={secondary}>Chọn ngày phát lại để xem số phần ước tính. Không có doanh số thực tế của kỳ này.</Text>
      <View style={styles.choices}>{data.days.map((day, index) => <Button key={day} testID={'shadow-day-' + day}
        label={dateLabel(day).slice(0, 5)} variant={dayIndex === index ? 'primary' : 'secondary'} onPress={() => selectDay(index)} />)}</View>
      <Text accessibilityRole="header" style={[styles.title, primary]}>Dự báo số phần · {dateLabel(data.days[dayIndex])}</Text>
      {data.dishes.map(dish => <View key={dish.sku} testID={'shadow-row-' + dish.sku} style={[styles.row, { borderColor: theme.borderSubtle }]}>
        <Text style={[styles.title, primary]}>{dish.name}</Text>
        <Text style={secondary}>Trung bình 4 tuần: {amount(dish.baseline[dayIndex])} · Random Forest: {amount(dish.randomForest[dayIndex])}</Text>
      </View>)}
    </>}
  </View>;
}
const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, borderWidth: 1 },
  title: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  row: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: 1 }
});
