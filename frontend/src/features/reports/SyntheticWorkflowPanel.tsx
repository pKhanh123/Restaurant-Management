import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  fetchSyntheticWorkflow, type SyntheticMetric, type SyntheticModel,
  type SyntheticPrediction, type SyntheticWorkflow
} from '../../api/syntheticWorkflow';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { Button } from '../../ui/Button';
import { InlineAlert } from '../../ui/Feedback';

type Phase = 'quality' | 'model' | 'replay' | 'procurement' | 'monitoring';
const phases: Array<{ key: Phase; label: string }> = [
  { key: 'quality', label: 'Dữ liệu & chất lượng' },
  { key: 'model', label: 'So sánh mô hình' },
  { key: 'replay', label: 'Dự báo 7 ngày' },
  { key: 'procurement', label: 'Gợi ý mua hàng' },
  { key: 'monitoring', label: 'Theo dõi & dự phòng' }
];
const models: Array<[SyntheticModel, keyof Pick<SyntheticPrediction, 'previousWeek' | 'fourWeekMean' | 'randomForest'>, string]> = [
  ['previous_week', 'previousWeek', 'Cùng thứ tuần trước'],
  ['four_week_mean', 'fourWeekMean', 'Trung bình 4 tuần'],
  ['random_forest_global_v1', 'randomForest', 'Random Forest']
];
const number = (v: number | null | undefined) => typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('vi-VN', { maximumFractionDigits: 3 }) : 'Chưa biết';
const percent = (v: number | null | undefined) => typeof v === 'number' && Number.isFinite(v) ? number(v * 100) + '%' : 'Không tính được';
const qtd = (v: number | null | undefined, unit: string) => typeof v === 'number' && Number.isFinite(v) ? number(v) + ' ' + unit : 'Chưa biết';
const day = (v?: string | null) => v?.split('-').reverse().join('/') || 'Chưa biết';
const niceModel = (m: SyntheticModel | 'none') => models.find(x => x[0] === m)?.[2] ?? 'Không có mô hình đủ điều kiện';

function Copy({ children, header = false, testID }: React.PropsWithChildren<{ header?: boolean; testID?: string }>) {
  const { theme } = useTheme();
  return <Text accessibilityRole={header ? 'header' : undefined} testID={testID}
    style={[styles.copy, header && styles.heading, { color: header ? theme.textPrimary : theme.textSecondary }]}>{children}</Text>;
}
function Card({ children, testID }: React.PropsWithChildren<{ testID?: string }>) {
  const { theme } = useTheme();
  return <View testID={testID} style={[styles.card, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceBase }]}>{children}</View>;
}
function Pair({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  return <View style={styles.pair}><Text style={[styles.pairLabel, { color: theme.textSecondary }]}>{label}</Text>
    <Text style={[styles.pairValue, { color: theme.textPrimary }]}>{value}</Text></View>;
}
function Pager({ value, label, index, total, onChange, id }: {
  value: string; label: string; index: number; total: number; onChange: (index: number) => void; id: string
}) {
  return <View style={styles.pager}>
    <Copy header>{label}: {value}</Copy>
    <View style={styles.actions}>
      <Button variant="quiet" label={label + ' trước'} testID={id + '-prev'} disabled={index <= 0} onPress={() => onChange(index - 1)} />
      <Copy>{total ? index + 1 : 0}/{total}</Copy>
      <Button variant="quiet" label={label + ' sau'} testID={id + '-next'} disabled={index + 1 >= total} onPress={() => onChange(index + 1)} />
    </View>
  </View>;
}
function Metrics({ values, diagnostic = false }: { values: SyntheticMetric[]; diagnostic?: boolean }) {
  return <View style={styles.tiles}>{values.map(row => <Card key={row.id}>
    <Copy header>{niceModel(row.id)}</Copy>
    <Pair label="WAPE" value={percent(row.wape)} />
    {diagnostic && <><Pair label="MAE" value={qtd(row.mae, 'phần')} />
      <Pair label="Sai lệch có dấu" value={qtd(row.bias, 'phần')} />
      <Pair label="Dự báo thiếu" value={reportUnderforecast(row.underforecast)} /></>}
  </Card>)}</View>;
}
const reportUnderforecast = (v: number | null | undefined) => v == null ? 'Không tính được' : qtd(v, 'phần');

function DishCards({ data, rows, future }: { data: SyntheticWorkflow; rows: SyntheticPrediction[]; future: boolean }) {
  return <View style={styles.tiles}>{rows.map(row => <Card key={row.sku} testID={`synthetic-${future ? 'replay' : 'history'}-row-${row.sku}`}>
    <Copy header>{data.dishes.find(dish => dish.sku === row.sku)?.name || row.sku}</Copy>
    <Pair label={future ? 'Số phần quan sát' : 'Số phần mô phỏng đã quan sát'} value={future ? 'Chưa có quan sát' : qtd(row.actual, 'phần')} />
    {models.map(([id, key, name]) => <Pair key={id} label={name} value={qtd(row[key], 'phần')} />)}
  </Card>)}</View>;
}

export function SyntheticWorkflowPanel({ token }: { token: string }) {
  const [data, setData] = useState<SyntheticWorkflow | null>(null);
  const [error, setError] = useState('');
  const [revision, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(''); setData(null);
    void fetchSyntheticWorkflow(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }, reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Không tải được bộ bài tập.');
    });
    return () => controller.abort();
  }, [token, revision]);
  return <Card testID="synthetic-workflow-panel">
    <Copy header>Luồng bài tập mô phỏng</Copy>
    <Copy testID="synthetic-workflow-source">Dữ liệu mô phỏng · Chỉ đọc · Không dùng để vận hành nhà hàng</Copy>
    <Copy>Không dùng doanh số, tồn kho hay đơn nhập thật. Không đặt mua, không ghi phiếu hay thay đổi tồn kho.</Copy>
    {error ? <View accessibilityLiveRegion="polite"><InlineAlert title="Chưa tải được bài tập mô phỏng" message={error} />
      <Button variant="quiet" label="Tải lại bài tập" testID="synthetic-workflow-retry" onPress={() => retry(n => n + 1)} /></View>
      : data ? <WorkflowDetails data={data} /> : <View accessibilityLiveRegion="polite" style={styles.actions}><ActivityIndicator /><Copy>Đang tải bộ mẫu…</Copy></View>}
  </Card>;
}

function WorkflowDetails({ data }: { data: SyntheticWorkflow }) {
  const { theme } = useTheme();
  const [phase, setPhase] = useState<Phase>('quality');
  const [week, setWeek] = useState(0);
  const [historyDay, setHistoryDay] = useState(0);
  const [forecastDay, setForecastDay] = useState(0);
  const [ingredient, setIngredient] = useState(0);
  const [monitorWeek, setMonitorWeek] = useState(0);
  const [dishDiagnostic, setDishDiagnostic] = useState(0);
  const [horizonDiagnostic, setHorizonDiagnostic] = useState(0);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(() => new Set());
  const activeWeek = data.history[week];
  const historyDays = [...new Set(activeWeek?.rows.map(r => r.date) ?? [])];
  const replayDay = data.replay.days[forecastDay];
  const activeIngredient = data.procurement.ingredients[ingredient];
  const isReviewed = activeIngredient != null && reviewed.has(String(activeIngredient.id));
  const allowDemoReview = data.procurement.status === 'ready' && !!activeIngredient && typeof activeIngredient.remainingNeed === 'number' &&
    Number.isFinite(activeIngredient.remainingNeed) && activeIngredient.remainingNeed > 0 && activeIngredient.leadDays != null;
  return <>
    <Copy>Phiên bản bài tập: {data.version} · Lịch sử đến hết {day(data.historyThrough)} (giờ Việt Nam). Các mốc cố định để chạy lại cùng bài tập.</Copy>
    <View style={styles.actions} accessibilityRole="tablist" accessibilityLabel="Năm bước của bài tập mô phỏng">
      {phases.map((step, i) => <Pressable key={step.key} testID={'synthetic-workflow-phase-' + step.key}
        accessibilityRole="tab" accessibilityState={{ selected: phase === step.key }} onPress={() => setPhase(step.key)}
        style={[styles.phase, { borderColor: phase === step.key ? theme.primary : theme.borderSubtle,
          backgroundColor: phase === step.key ? theme.interactiveSecondary : theme.surfaceBase }]}>
        <Text style={{ color: theme.textPrimary }}>{i + 1}. {step.label}</Text>
      </Pressable>)}
    </View>
    {phase === 'quality' && <View style={styles.stack} testID="synthetic-workflow-quality">
      <Copy header>1. Dữ liệu & chất lượng</Copy>
      <Card>
        <Pair label="Ngày lịch sử" value={number(data.quality.historyDays)} />
        {data.quality.historyFrom && <Pair label="Kỳ lịch sử" value={day(data.quality.historyFrom) + '–' + day(data.historyThrough)} />}
        {data.quality.observedDishDays != null && <Pair label="Cặp món-ngày được ghi nhận" value={number(data.quality.observedDishDays)} />}
        <Pair label="Món mô phỏng" value={number(data.quality.dishCount)} />
        <Pair label="Số phần bán ròng mô phỏng" value={number(data.quality.netPortions)} />
        <Pair label="Ngày mở bán có ghi nhận" value={number(data.quality.observedOpenDays)} />
        <Pair label="Ngày đóng cửa" value={number(data.quality.closedDays)} />
        <Pair label="Ngày thiếu dữ liệu" value={number(data.quality.missingDays)} />
        <Pair label="Cặp món-ngày mở bán có 0 phần" value={number(data.quality.observedZeroDishDays)} />
        <Pair label="Mốc kiểm thử cuốn chiếu" value={number(data.quality.foldCount)} />
      </Card>
      <Copy header>Ví dụ phân loại (tách riêng bộ lịch sử)</Copy>
      {data.quality.scenarios.map(x => <Card key={x.id}>
        <Copy header>{x.label}</Copy>
        <Pair label="Số phần đã bán" value={qtd(x.recordedSales, 'phần')} />
        <Pair label="Nhu cầu dùng được" value={qtd(x.demand, 'phần')} />
        <Pair label="Dùng để đánh giá" value={x.usable ? 'Có' : 'Không'} />
        <Copy>{x.reason}</Copy>
      </Card>)}
    </View>}
    {phase === 'model' && <View style={styles.stack} testID="synthetic-workflow-model">
      <Copy header>2. So sánh mô hình</Copy>
      <Copy>So trên cùng món và ngày của các tuần lịch sử kiểm định, không lấy số của tuần dự báo để tính điểm. WAPE càng thấp càng tốt.</Copy>
      <Metrics values={data.models} />
      <Card><Copy header>Phương án ưu tiên: {niceModel(data.decision.selected)}</Copy><Copy>{data.decision.reason}</Copy>
        <Pair label="Mức cải thiện tương đối của RF" value={percent(data.decision.relativeGain)} />
        <Pair label="Ngưỡng cải thiện của bài tập" value={percent(data.decision.requiredGain)} />
        {data.decision.minWinWeeks != null && <Pair label="Số tuần thắng tối thiểu" value={number(data.decision.minWinWeeks)} />}
        <Pair label="Tuần RF có WAPE thấp hơn" value={number(data.decision.rfWinWeeks) + '/' + number(data.decision.weekCount)} />
      </Card>
      {activeWeek ? <>
        <Pager label="Tuần kiểm định" value={day(activeWeek.week)} index={week} total={data.history.length}
          id="synthetic-workflow-history" onChange={value => { setWeek(value); setHistoryDay(0); }} />
        {activeWeek.origin && <Copy>Mốc tính của tuần kiểm định: hết ngày {day(activeWeek.origin)} (giờ Việt Nam).</Copy>}
        <Pager label="Ngày quan sát" value={day(historyDays[historyDay])} index={historyDay} total={historyDays.length}
          id="synthetic-workflow-history-day" onChange={setHistoryDay} />
        <DishCards data={data} rows={activeWeek.rows.filter(r => r.date === historyDays[historyDay])} future={false} />
      </> : <Copy>Chưa có tuần kiểm định đủ dữ liệu.</Copy>}
    </View>}
    {phase === 'replay' && <View style={styles.stack} testID="synthetic-workflow-replay">
      <Copy header>3. Dự báo 7 ngày</Copy>
      <Copy>Đây là lượt chạy lại trong bài tập. Mốc tính cố định: hết ngày {day(data.historyThrough)} (giờ Việt Nam), không phải thời điểm hôm nay.</Copy>
      <Copy testID="synthetic-replay-actual-unknown">Chưa có quan sát sau mốc lịch sử. Không dùng 0 hoặc dự báo để điền doanh số.</Copy>
      <Pager label="Ngày dự báo" value={day(replayDay)} index={forecastDay} total={data.replay.days.length}
        id="synthetic-workflow-replay" onChange={setForecastDay} />
      <DishCards data={data} rows={data.replay.rows.filter(r => r.date === replayDay)} future />
    </View>}
    {phase === 'procurement' && <View style={styles.stack} testID="synthetic-workflow-procurement">
      <Copy header>4. Gợi ý mua hàng</Copy>
      <Copy>Mốc mô phỏng {day(data.procurement.cutoff)} · {niceModel(data.procurement.model)}. Không phải kế hoạch mua đang thực hiện.</Copy>
      {data.procurement.status === 'blocked' && <InlineAlert tone="warning" message="Thiếu dữ liệu; không thể đưa ra lượng đề nghị an toàn cho bài tập." />}
      {data.procurement.blockers?.map((message, i) => <Copy key={i}>{message}</Copy>)}
      {activeIngredient ? <>
        <Pager label="Nguyên liệu" value={activeIngredient.name} index={ingredient} total={data.procurement.ingredients.length}
          id="synthetic-procurement" onChange={setIngredient} />
        <Card>
          <Pair label="Tồn mẫu" value={qtd(activeIngredient.onHand, activeIngredient.unit)} />
          <Pair label="Mức dự phòng mẫu" value={qtd(activeIngredient.safetyStock, activeIngredient.unit)} />
          <Pair label="Thời gian giao" value={qtd(activeIngredient.leadDays, 'ngày')} />
          <Pair label="Ngày sớm nhất lô mới về" value={day(activeIngredient.suggestedArrival)} />
          <Pair label="Nhu cầu nguyên liệu thô 7 ngày (đã tính hao hụt)" value={qtd(activeIngredient.plannedUsage, activeIngredient.unit)} />
          <Pair label="Hiệu suất nguyên liệu" value={activeIngredient.yieldPct == null ? 'Chưa biết' : qtd(activeIngredient.yieldPct, '%')} />
          <Pair label="Hàng đang về được tính" value={qtd(activeIngredient.arrivingWithinHorizon, activeIngredient.unit)} />
          <Pair label="Lượng đề nghị mua (mô phỏng)" value={qtd(activeIngredient.remainingNeed, activeIngredient.unit)} />
          <Pair label="Thiếu trước khi lô mới về" value={qtd(activeIngredient.shortageBeforeArrival, activeIngredient.unit)} />
          {activeIngredient.shortageBeforeArrival != null && activeIngredient.shortageBeforeArrival > 0 &&
            <InlineAlert tone="warning" message="Có thể thiếu trước ngày lô mới về. Lượng đề nghị không xóa được thiếu hụt sớm." />}
          {activeIngredient.leadDays == null && <InlineAlert tone="warning" message="Thiếu thời gian giao. Không giả lập duyệt cho nguyên liệu này." />}
        </Card>
        <Copy header>Công thức món và hao hụt</Copy>
        {activeIngredient.recipes.length ? activeIngredient.recipes.map(recipe => <Card key={recipe.sku}>
          <Copy header>{recipe.name}</Copy>
          <Pair label="Phần dùng được / suất" value={qtd(recipe.netPerPortion, activeIngredient.unit)} />
          <Pair label="Nguyên liệu cần trước hao hụt / suất" value={qtd(recipe.grossPerPortion, activeIngredient.unit)} />
          <Pair label="Hiệu suất" value={qtd(recipe.yieldPct, '%')} />
        </Card>) : <Copy>Không có công thức đủ dữ liệu.</Copy>}
        <Copy header>Hàng đang về (mô phỏng)</Copy>
        {activeIngredient.incoming.length ? activeIngredient.incoming.map(item => <Card key={item.id} testID={`synthetic-incoming-${item.id}`}>
          <Copy header>{item.id} · {item.counted ? 'Được tính' : 'Không tính'}{item.late ? ' · Trễ ETA' : ''}</Copy>
          <Pair label="Ngày dự kiến về (ETA)" value={item.eta ? day(item.eta) : 'Thiếu ETA'} />
          <Pair label="Dự kiến / đã nhận / còn về" value={[item.expected, item.alreadyReceived, item.outstanding].map(q => qtd(q, activeIngredient.unit)).join(' / ')} />
          <Copy>{item.reason}</Copy>
        </Card>) : <Copy>Không có lô hàng đang về trong dữ liệu mẫu.</Copy>}
        <Button variant="secondary" label={isReviewed ? 'Xóa duyệt mô phỏng' : 'Giả lập quản lý duyệt'} testID="synthetic-procurement-review"
          disabled={!allowDemoReview} onPress={() => {
            if (!allowDemoReview) return;
            const key = String(activeIngredient.id);
            setReviewed(current => {
              const next = new Set(current);
              if (next.has(key)) next.delete(key); else next.add(key);
              return next;
            });
          }} />
        <View accessibilityLiveRegion="polite"><Copy testID="synthetic-procurement-review-status">
          {isReviewed ? 'Đã duyệt mô phỏng trong phiên xem này. Không có thay đổi trên máy chủ.'
            : allowDemoReview ? 'Chưa duyệt mô phỏng. Nút chỉ thay đổi nội dung trên màn hình này.'
              : 'Không thể duyệt mô phỏng: thiếu dữ liệu hoặc không cần mua thêm.'}
        </Copy></View>
      </> : <Copy>Chưa có nguyên liệu đạt điều kiện để trình bày.</Copy>}
    </View>}
    {phase === 'monitoring' && <View style={styles.stack} testID="synthetic-workflow-monitoring">
      <Copy header>5. Theo dõi & dự phòng</Copy>
      <Copy>Chỉ kiểm tra lại từng tuần đã có số quan sát mô phỏng. Không có lịch chạy tự động, ghi số liệu mới hoặc đổi mô hình vận hành.</Copy>
      {data.history[monitorWeek] ? <>
        <Pager label="Tuần theo dõi" value={day(data.history[monitorWeek].week)} index={monitorWeek} total={data.history.length}
          id="synthetic-workflow-weekly" onChange={setMonitorWeek} />
        {data.history[monitorWeek].origin && <Copy>Mốc tính: hết ngày {day(data.history[monitorWeek].origin)} (giờ Việt Nam).</Copy>}
        <Copy>Số phần quan sát của tuần: {number(data.history[monitorWeek].actualPortions)}.</Copy>
        <Metrics values={data.history[monitorWeek].metrics} />
      </> : <Copy>Chưa có số liệu quan sát để báo WAPE theo tuần.</Copy>}
      <Copy>Không tính WAPE khi tổng quan sát bằng 0 hoặc không có cặp dự báo và quan sát khớp.</Copy>
      <Card><Copy header>Cảnh báo và mô hình dự phòng</Copy>
        <Pair label="Mức bao phủ kiểm định" value={percent(data.decision.coverage)} />
        {data.decision.alerts.map((alert, i) => <Copy key={i}>{alert}</Copy>)}
      </Card>
      {data.decision.scenarios.map(s => <Card key={s.id}><Copy header>{s.label ?? niceModel(s.selected)}</Copy><Pair label="Quyết định mô phỏng" value={niceModel(s.selected)} /><Copy>{s.reason}</Copy></Card>)}
      <Button variant="quiet" label={showDiagnostics ? 'Đóng chẩn đoán' : 'Xem chẩn đoán theo món và chân trời'}
        testID="synthetic-workflow-diagnostics-toggle" onPress={() => setShowDiagnostics(v => !v)} />
      {showDiagnostics && <>
        {data.diagnostics.byDish[dishDiagnostic] && <>
          <Pager label="Món phân tích" value={data.dishes.find(d => d.sku === data.diagnostics.byDish[dishDiagnostic].sku)?.name ?? data.diagnostics.byDish[dishDiagnostic].sku}
            index={dishDiagnostic} total={data.diagnostics.byDish.length} id="synthetic-workflow-dish-diagnostic" onChange={setDishDiagnostic} />
          <Metrics values={data.diagnostics.byDish[dishDiagnostic].metrics} diagnostic />
        </>}
        {data.diagnostics.byHorizon[horizonDiagnostic] && <>
          <Pager label="Chân trời" value={number(data.diagnostics.byHorizon[horizonDiagnostic].horizon) + ' ngày'} index={horizonDiagnostic}
            total={data.diagnostics.byHorizon.length} id="synthetic-workflow-horizon-diagnostic" onChange={setHorizonDiagnostic} />
          <Metrics values={data.diagnostics.byHorizon[horizonDiagnostic].metrics} diagnostic />
        </>}
      </>}
    </View>}
  </>;
}
const styles = StyleSheet.create({
  stack: { gap: spacing.sm, minWidth: 0 },
  card: { minWidth: 0, borderWidth: 1, borderRadius: radii.md, gap: spacing.sm, padding: spacing.md },
  copy: { flexShrink: 1, lineHeight: 21 },
  heading: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  phase: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  tiles: { gap: spacing.sm, minWidth: 0 },
  pager: { gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between', alignItems: 'baseline' },
  pairLabel: { flex: 1, minWidth: 0, lineHeight: 20 },
  pairValue: { flexShrink: 1, textAlign: 'right', maxWidth: '55%', lineHeight: 20 }
});
