import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', View: 'View', Text: 'Text',
  StyleSheet: { create: (v: unknown) => v }, Platform: { OS: 'web' }
}));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {
  primary: '#777', textPrimary: '#555', textSecondary: '#666', surfaceBase: '#fff', borderSubtle: '#999', interactiveSecondary: '#eee'
} }) }));
vi.mock('../../ui/Button', () => ({ Button: 'Button' }));
vi.mock('../../ui/Feedback', () => ({ InlineAlert: 'InlineAlert' }));
vi.mock('../../api/syntheticWorkflow', () => ({ fetchSyntheticWorkflow: vi.fn() }));

import { fetchSyntheticWorkflow } from '../../api/syntheticWorkflow';
import { teachingWorkflowFixture } from '../../api/syntheticWorkflow.fixture';
import { SyntheticWorkflowPanel } from './SyntheticWorkflowPanel';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const useFixture = () => vi.mocked(fetchSyntheticWorkflow);
// Our bundled test-renderer declaration exposes only findByProps. Describe the
// extra renderer methods exercised by this test without global augmentation.
type Rendered = { toJSON(): unknown; unmount(): void; root: {
  findAllByProps(props: { testID: string }): Array<{ props: { onPress(): void; disabled?: boolean } }>;
} };
async function press(rendered: Rendered, id: string) {
  await act(async () => { rendered.root.findAllByProps({ testID: id }).at(-1)?.props.onPress(); });
}

describe('synthetic exercise presentation', () => {
  beforeEach(() => { useFixture().mockReset(); });
  it('keeps five phases, historical zero and future unknown separate, and simulates review only in memory', async () => {
    useFixture().mockResolvedValue(teachingWorkflowFixture());
    let rendered!: Rendered;
    await act(async () => { rendered = create(<SyntheticWorkflowPanel token="admin" />) as unknown as Rendered; });
    const tree = () => JSON.stringify(rendered.toJSON());
    expect(tree()).toContain('Có mở bán, bán 0'); expect(tree()).toContain('Hết hàng');
    for (const [id, text] of [['model','Random Forest chưa đủ tốt'], ['replay','Chưa có quan sát sau mốc lịch sử'],
      ['procurement','Thiếu trước khi lô mới về'], ['monitoring','Thiếu baseline xác minh']]) {
      await press(rendered, 'synthetic-workflow-phase-' + id);
      expect(tree()).toContain(text);
    }
    await press(rendered, 'synthetic-workflow-weekly-next');
    expect(tree()).toContain('24/11/2026');
    await press(rendered, 'synthetic-workflow-phase-procurement');
    await press(rendered, 'synthetic-procurement-review');
    expect(tree()).toContain('Đã duyệt mô phỏng trong phiên xem này');
    expect(useFixture()).toHaveBeenCalledTimes(1);
    await press(rendered, 'synthetic-procurement-next');
    expect(tree()).toContain('Thiếu ETA');
    expect(rendered.root.findAllByProps({ testID: 'synthetic-procurement-review' }).at(-1)?.props.disabled).toBe(true);
    await act(async () => rendered.unmount());
  });
  it('recovers from an API failure without changing other report tools', async () => {
    useFixture().mockRejectedValueOnce(new Error('Mất kết nối')).mockResolvedValueOnce(teachingWorkflowFixture());
    let rendered!: Rendered;
    await act(async () => { rendered = create(<SyntheticWorkflowPanel token="admin" />) as unknown as Rendered; });
    expect(JSON.stringify(rendered.toJSON())).toContain('Mất kết nối');
    await press(rendered, 'synthetic-workflow-retry');
    expect(JSON.stringify(rendered.toJSON())).toContain('Dữ liệu & chất lượng');
    await act(async () => rendered.unmount());
  });
});
