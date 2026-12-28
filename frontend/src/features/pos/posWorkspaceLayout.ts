import { normalizeVietnameseSearch } from '../../lib/vietnameseSearch';

export function matchesPosMenuQuery(name: string, query: string): boolean {
  return normalizeVietnameseSearch(name).includes(normalizeVietnameseSearch(query));
}

export function posWorkspaceLayout(width: number) {
  const split = width >= 900;
  return { split, menuColumns: split ? 2 : 1, cartWidth: Math.min(500, Math.max(360, Math.floor(width * 0.38))) };
}
