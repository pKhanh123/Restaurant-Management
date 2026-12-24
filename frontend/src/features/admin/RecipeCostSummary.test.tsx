import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MenuItemRecipeDto } from '../../api/contracts';
import { RecipeCostSummary } from './RecipeCostSummary';
import { averageBOMMargin } from './priceListCosting';

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: object) => styles },
  Text: (props: { children?: React.ReactNode }) => React.createElement('text', props),
  View: (props: { children?: React.ReactNode }) => React.createElement('view', props)
}));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: {
  textSecondary: '#555', textPrimary: '#111', surfaceRaised: '#fff', borderSubtle: '#aaa',
  success: '#071', danger: '#b11'
} }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const recipe: MenuItemRecipeDto = {
  menuItemId: 1, menuItemName: 'Món thử', basePrice: 100, totalCost: 0, profitMargin: 100, ingredients: []
};
let renderer: (ReactTestRenderer & { unmount(): void }) | undefined;
const renderText = (data: MenuItemRecipeDto) => {
  act(() => { renderer = create(<RecipeCostSummary recipe={data} />) as typeof renderer; });
  return renderer!.root.findAllByType('text').map(node => {
    const children = node.props.children;
    return Array.isArray(children) ? children.join('') : String(children);
  }).join(' ');
};
afterEach(() => {
  const mounted = renderer;
  if (mounted) act(() => mounted.unmount());
  renderer = undefined;
});

describe('Kho → Công thức → tóm tắt giá vốn', () => {
  it('does not show an invented 100% margin even on an older response without costing', () => {
    const text = renderText(recipe);
    expect(text).toContain('Chưa có công thức');
    expect(text).not.toContain('100%');
  });

  it.each([
    { status: 'NO_BOM' as const, label: 'Chưa có công thức' },
    { status: 'NO_FINISHED_GOODS_COST' as const, label: 'Chưa có giá vốn thành phẩm' },
    { status: 'UNPRICED_INGREDIENT' as const, label: 'Chưa đủ giá vốn nguyên liệu' }
  ])('explains unknown cost: $status', ({ status, label }) => {
    const text = renderText({ ...recipe, costing: { status, totalCost: null, marginPercent: null } });
    expect(text).toContain(label);
    expect(text).not.toContain('100%');
  });

  it('shows a priced zero separately from unknown cost', () => {
    const zero = renderText({ ...recipe, costing: { status: 'PRICED', totalCost: 0, marginPercent: 100 } });
    expect(zero).toContain('0 đ');
    expect(zero).toContain('100%');
  });

  it('shows a loss rather than clamping it to zero', () => {
    const loss = renderText({ ...recipe, basePrice: 40, costing: { status: 'PRICED', totalCost: 50, marginPercent: -25 } });
    expect(loss).toContain('-10 đ');
    expect(loss).toContain('-25%');
  });
});

describe('Bảng giá → Biên lợi nhuận TB', () => {
  it('excludes unknown margins but includes real zero and negative margins', () => {
    expect(averageBOMMargin([{ marginPercent: null }, { marginPercent: null }])).toEqual({ value: null, known: 0 });
    expect(averageBOMMargin([{ marginPercent: -25 }, { marginPercent: 0 }, { marginPercent: 100 }, { marginPercent: null }]))
      .toEqual({ value: 25, known: 3 });
  });
});
