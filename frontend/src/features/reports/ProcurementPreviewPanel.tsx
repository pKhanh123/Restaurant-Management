import React, { useEffect, useState } from 'react';
import { PlanningSourcesEditor } from './PlanningSourcesEditor';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { fetchProcurementPreview, type ProcurementPreview } from '../../api/forecasting';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { Button } from '../../ui/Button';
import { InlineAlert } from '../../ui/Feedback';

const number = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(value);
const sourceNames = {
  'not-connected': 'Chưa kết nối',
  'verified': 'Đã xác minh',
  'verified-operational': 'Doanh số vận hành đã đối soát',
  'synthetic': 'Mô phỏng SYN, không dùng để lập kế hoạch'
};
const formatAsOf = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'
}).format(new Date(value));

export function ProcurementPreviewPanel() {
  const { token, user } = useAuth();
  const { theme } = useTheme();
  const [plan, setPlan] = useState<ProcurementPreview | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [editingSources, setEditingSources] = useState(false);

  useEffect(() => {
    if (!token || user?.role !== 'ADMIN') return;
    const controller = new AbortController();
    setPlan(null); setError('');
    void fetchProcurementPreview(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setPlan(result);
    }, failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Không thể tải kế hoạch mua.');
    });
    return () => controller.abort();
  }, [token, user?.role, revision]);

  if (!token || user?.role !== 'ADMIN') return null;

  return <View testID="procurement-preview" style={[styles.card, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceBase }]}>
    <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>Kế hoạch mua 7 ngày · Chỉ xem trước</Text>
    <Text style={{ color: theme.textSecondary }}>Không tạo đơn mua, phiếu nhập hoặc thay đổi tồn kho. Chỉ chuyển sang quy trình mua thủ công sau khi Admin xác minh dữ liệu và duyệt.</Text>
    <Button label={editingSources ? 'Đóng nguồn lập kế hoạch' : 'Xác nhận nguồn lập kế hoạch'} variant="secondary" onPress={()=>setEditingSources(value=>!value)} />
    {editingSources&&<PlanningSourcesEditor token={token} onSaved={()=>{setEditingSources(false);setRevision(value=>value+1);}}/>}
    {plan?.provenance&&<Text>Mô hình {plan.provenance.model} · dữ liệu tới {plan.provenance.historyThrough}. Chưa đánh giá độ chính xác trên doanh số thật.</Text>}
    {error ? <>
      <InlineAlert title="Không tải được kế hoạch mua" message={error} />
      <Button variant="secondary" label="Tải lại kế hoạch" onPress={() => setRevision(n => n + 1)} />
    </> : !plan ? <ActivityIndicator /> : <>
      <Text testID="procurement-plan-status" style={[styles.title, { color: theme.textPrimary }]}>
        {plan.status === 'blocked' ? 'Chưa đủ dữ liệu để đề xuất mua' : 'Gợi ý để quản lý đối chiếu'}
      </Text>
      <Text style={{ color: theme.textSecondary }}>Mốc kiểm tra: {formatAsOf(plan.asOf)} · giờ Việt Nam</Text>
      <Text style={{ color: theme.textSecondary }}>Dự báo vận hành: {sourceNames[plan.sources.forecast]}</Text>
      <Text style={{ color: theme.textSecondary }}>Hàng đang về: {sourceNames[plan.sources.inbound]}</Text>
      <Text style={{ color: theme.textSecondary }}>Thời gian giao: {sourceNames[plan.sources.leadTime]}</Text>
      {plan.blockers.map(blocker => <Text testID={'procurement-blocker-' + blocker.code} key={blocker.code} style={{ color: theme.textPrimary }}>
        • {blocker.detail}
      </Text>)}
      <Text style={{ color: theme.textSecondary }}>
        Khi đủ dữ liệu, hệ thống quy đổi số phần theo BOM và tỷ lệ thu hồi; đối chiếu tồn hiện tại, ngưỡng dự phòng và lượng chưa nhận có ETA đã xác minh. Không trừ phiếu nhập nháp, lô quá ETA chưa xác nhận lại hoặc lô sau kỳ. Ngày đóng cửa và ngày thiếu dữ liệu không được ghi là bán 0.
      </Text>
      {plan.status === 'ready' ? plan.items.map(item => (
        <View key={item.ingredientId} style={[styles.card, { borderColor: theme.borderSubtle }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>{item.name}</Text>
          <Text style={{ color: theme.textSecondary }}>
            Nhu cầu {number(item.sevenDayDemand)} · dự phòng {number(item.safetyStock)} · trừ tồn {number(item.currentStock)}
            {' · trừ hàng về trong kỳ '}{number(item.arrivingWithinHorizon)} {item.unit}
          </Text>
          <Text style={{ color: theme.textPrimary }}>
            Gợi ý {number(item.suggestedQuantity)} {item.unit} · thiếu trước ngày hàng mua mới về: {number(item.shortageBeforeArrival)} {item.unit}
          </Text>
          {item.incoming.map(row => <Text key={row.id} style={{ color: theme.textSecondary }}>
            {row.eta ?? 'Chưa có ETA'} · {number(row.outstanding)} {item.unit} · {row.reason}
          </Text>)}
        </View>
      )) : null}
    </>}
  </View>;
}
const styles = StyleSheet.create({
  card: { gap: spacing.sm, borderRadius: radii.md, borderWidth: 1, padding: spacing.md },
  title: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md }
});
