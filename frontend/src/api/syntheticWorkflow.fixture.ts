import type { SyntheticWorkflow } from './syntheticWorkflow';

export function teachingWorkflowFixture(): SyntheticWorkflow {
  const dish = { sku: 'SYN-MENU-1', name: 'Món mẫu' };
  const models = [
    { id: 'previous_week' as const, label: 'Cùng thứ tuần trước', wape: 0.51, mae: 2, bias: -1, underforecast: 4 },
    { id: 'four_week_mean' as const, label: 'Trung bình 4 tuần', wape: 0.40, mae: 1, bias: 0, underforecast: 2 },
    { id: 'random_forest_global_v1' as const, label: 'Random Forest', wape: 0.39, mae: 1, bias: 0, underforecast: 2 }
  ];
  const row = { sku: dish.sku, actual: 0, previousWeek: 3, fourWeekMean: 2, randomForest: 2.4 };
  return {
    version: 'syn-workflow-v1', source: 'synthetic', readOnly: true, historyThrough: '2026-11-30', dishes: [dish],
    quality: { historyDays: 224, dishCount: 1, netPortions: 28, observedOpenDays: 224, closedDays: 0, missingDays: 0,
      observedZeroDishDays: 1, foldCount: 28, observedDishDays: 224, historyFrom: '2026-04-21',
      scenarios: [
        { id: 'zero', label: 'Có mở bán, bán 0', demand: 0, recordedSales: 0, usable: true, reason: 'Số 0 quan sát được.' },
        { id: 'closed', label: 'Đóng cửa', demand: null, recordedSales: null, usable: false, reason: 'Không dùng.' },
        { id: 'stockout', label: 'Hết hàng', demand: null, recordedSales: 2, usable: false, reason: 'Không biết nhu cầu.' }
      ] },
    models,
    history: [
      { week: '2026-11-17', origin: '2026-11-16', actualPortions: 3, metrics: models,
        rows: [{ ...row, date: '2026-11-17' }, { ...row, date: '2026-11-18', actual: 3 }] },
      { week: '2026-11-24', actualPortions: 4, metrics: models, rows: [{ ...row, date: '2026-11-24', actual: 4 }] }
    ],
    replay: { days: ['2026-12-01', '2026-12-02'], rows: [{ ...row, date: '2026-12-01', actual: null }, { ...row, date: '2026-12-02', actual: null }] },
    decision: { selected: 'four_week_mean', reason: 'Random Forest chưa đủ tốt', relativeGain: .025, requiredGain: .05,
      rfWinWeeks: 4, weekCount: 8, coverage: 1, minWinWeeks: 6, alerts: ['Chưa đổi baseline'],
      scenarios: [{ id: 'missing-baseline', label: 'Thiếu baseline xác minh', selected: 'none', reason: 'Không hiển thị gợi ý.' }] },
    diagnostics: { byDish: [{ sku: dish.sku, metrics: models }], byHorizon: [{ horizon: 1, metrics: models }] },
    procurement: { status: 'ready', model: 'four_week_mean', cutoff: '2026-12-01', reviewOnly: true, managerCanWrite: false,
      ingredients: [
        { id: 1, name: 'Thịt gà mẫu', unit: 'kg', onHand: 1.5, safetyStock: 2, leadDays: 2, yieldPct: 80,
          plannedUsage: 10, remainingNeed: 8, shortageBeforeArrival: 4, suggestedArrival: '2026-12-03', arrivingWithinHorizon: 2,
          recipes: [{ ...dish, netPerPortion: .16, grossPerPortion: .2, yieldPct: 80 }],
          incoming: [{ id: 'SYN-PO-01', counted: false, eta: '2026-11-30', state: 'in-transit', expected: 4, alreadyReceived: 0,
            outstanding: 4, late: true, reason: 'Lô đến trễ; không tính.' }] },
        { id: 2, name: 'Rau mẫu', unit: 'kg', onHand: 1, safetyStock: 1, leadDays: null, yieldPct: 75,
          plannedUsage: null, remainingNeed: null, shortageBeforeArrival: null, suggestedArrival: null, arrivingWithinHorizon: null,
          recipes: [], incoming: [{ id: 'SYN-PO-02', counted: false, eta: null, state: 'in-transit', expected: 2, alreadyReceived: 1,
            outstanding: 1, late: false, reason: 'Thiếu ETA, không tính.' }] }
      ] }
  };
}
