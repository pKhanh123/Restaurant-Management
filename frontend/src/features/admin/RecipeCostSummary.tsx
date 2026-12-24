import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { MenuItemRecipeDto } from '../../api/contracts';
import { useTheme } from '../../contexts/ThemeContext';
import { radii } from '../../theme';

const missingLabels = {
  NO_BOM: 'Chưa có công thức',
  NO_FINISHED_GOODS_COST: 'Chưa có giá vốn thành phẩm',
  UNPRICED_INGREDIENT: 'Chưa đủ giá vốn nguyên liệu'
};

function readCosting(recipe: MenuItemRecipeDto): NonNullable<MenuItemRecipeDto['costing']> {
  if (recipe.costing) return recipe.costing;
  // Older backends only supplied numbers. Do not treat an empty BOM or default
  // zero ingredient prices as priced, even if old profitMargin is 100.
  if (!recipe.ingredients.length) return { status: 'NO_BOM', totalCost: null, marginPercent: null };
  if (recipe.ingredients.some(ingredient => !(ingredient.costPerUnit > 0))) {
    return { status: 'UNPRICED_INGREDIENT', totalCost: null, marginPercent: null };
  }
  return {
    status: 'PRICED', totalCost: recipe.totalCost,
    marginPercent: recipe.basePrice > 0 ? recipe.profitMargin : null
  };
}

const money = (value: number) => value.toLocaleString('vi-VN') + ' đ';

export function RecipeCostSummary({ recipe }: { recipe: MenuItemRecipeDto }) {
  const { theme } = useTheme();
  const costing = readCosting(recipe);
  const card = [styles.card, { backgroundColor: theme.surfaceRaised, borderColor: theme.borderSubtle }];
  const label = [styles.label, { color: theme.textSecondary }];
  const grossProfit = costing.totalCost === null ? null : recipe.basePrice - costing.totalCost;
  const profitColor = grossProfit === null ? theme.textSecondary : grossProfit < 0 ? theme.danger : theme.success;

  return (
    <View style={styles.summary}>
      <View style={card}>
        <Text style={label}>GIÁ VỐN ƯỚC TÍNH</Text>
        <Text style={[costing.status === 'PRICED' ? styles.value : styles.note, { color: theme.textPrimary }]}>
          {costing.status === 'PRICED' ? money(costing.totalCost) : missingLabels[costing.status]}
        </Text>
      </View>
      <View style={card}>
        <Text style={label}>LỢI NHUẬN GỘP ƯỚC TÍNH</Text>
        <Text style={[styles.value, { color: profitColor }]}>{grossProfit === null ? '—' : money(grossProfit)}</Text>
        {costing.marginPercent !== null ? (
          <Text style={[styles.note, { color: profitColor }]}>
            ({costing.marginPercent.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%)
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, maxWidth: '100%' },
  card: { minWidth: 125, maxWidth: '100%', padding: 10, borderRadius: radii.sm, borderWidth: 1 },
  label: { fontSize: 10, fontWeight: '700' },
  value: { fontSize: 16, fontWeight: '800' },
  note: { fontSize: 12, fontWeight: '600' }
});
