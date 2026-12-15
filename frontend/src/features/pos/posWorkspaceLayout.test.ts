import { describe, expect, it } from 'vitest';
import { matchesPosMenuQuery, posWorkspaceLayout } from './posWorkspaceLayout';

describe('POS workspace', () => {
  it('keeps search usable with Vietnamese accents and pasted whitespace', () => {
    expect(matchesPosMenuQuery('Gà sốt tỏi đậm vị', '  GA Sôt    tỏi ')).toBe(true);
    expect(matchesPosMenuQuery('Nước đá', 'nuoc da')).toBe(true);
    expect(matchesPosMenuQuery('Gà sốt tỏi', 'khoai')).toBe(false);
    expect(matchesPosMenuQuery('Gà sốt tỏi', '  ')).toBe(true);
  });

  it('keeps one column and a separate basket on narrow panes and reserves space on wide panes', () => {
    expect(posWorkspaceLayout(390)).toMatchObject({ split: false, menuColumns: 1 });
    expect(posWorkspaceLayout(899)).toMatchObject({ split: false, menuColumns: 1 });
    expect(posWorkspaceLayout(900)).toEqual({ split: true, menuColumns: 2, cartWidth: 360 });
    expect(posWorkspaceLayout(1680)).toEqual({ split: true, menuColumns: 2, cartWidth: 500 });
  });
});