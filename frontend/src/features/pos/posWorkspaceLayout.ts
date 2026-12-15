// Search by the displayed dish name without making Vietnamese tone marks mandatory.
export function normalizePosMenuQuery(value: string): string {
  return value.toLocaleLowerCase('vi-VN')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesPosMenuQuery(name: string, query: string): boolean {
  return normalizePosMenuQuery(name).includes(normalizePosMenuQuery(query));
}

export function posWorkspaceLayout(width: number) {
  const split = width >= 900;
  return { split, menuColumns: split ? 2 : 1, cartWidth: Math.min(500, Math.max(360, Math.floor(width * 0.38))) };
}
