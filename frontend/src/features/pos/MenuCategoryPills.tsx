import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CategoryDto } from '../../api/contracts';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';

interface Props {
  categories: CategoryDto[];
  selectedCategoryId: number | null;
  onSelectCategory: (id: number | null) => void;
  totalItemCount: number;
  compact?: boolean;
}

export const MenuCategoryPills: React.FC<Props> = ({
  categories,
  selectedCategoryId,
  onSelectCategory,
  totalItemCount,
  compact = false
}) => {
  const { theme } = useTheme();

  return (
    <View style={[styles.container, { borderBottomColor: theme.borderSubtle }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, compact && styles.compactScrollContent]}
      >
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: selectedCategoryId === null }}
          style={({ pressed }) => [
            styles.pill,
            compact && styles.compactPill,
            { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: compact ? 'transparent' : theme.borderSubtle },
            selectedCategoryId === null && { backgroundColor: compact ? theme.surfaceBase : theme.interactivePrimary, borderColor: compact ? 'transparent' : theme.interactivePrimary, borderBottomColor: theme.interactivePrimary }
          ]}
          onPress={() => onSelectCategory(null)}
        >
          <Text
            style={[
              styles.pillText,
              { color: selectedCategoryId === null ? (compact ? theme.primary : theme.textInverse) : theme.textPrimary },
              selectedCategoryId === null && styles.pillTextActive
            ]}
          >
            Tất cả ({totalItemCount})
          </Text>
        </Pressable>

        {/* Categories Pills */}
        {categories.map((cat) => {
          const isActive = selectedCategoryId === cat.id;
          const count = cat.menuItems?.length || 0;
          return (
            <Pressable
              key={cat.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              style={({ pressed }) => [
                styles.pill,
            compact && styles.compactPill,
                { backgroundColor: pressed ? theme.surfaceSunken : theme.surfaceBase, borderColor: compact ? 'transparent' : theme.borderSubtle },
                isActive && { backgroundColor: compact ? theme.surfaceBase : theme.interactivePrimary, borderColor: compact ? 'transparent' : theme.interactivePrimary, borderBottomColor: theme.interactivePrimary }
              ]}
              onPress={() => onSelectCategory(cat.id)}
            >
              <Text
                style={[
                  styles.pillText,
                  { color: isActive ? (compact ? theme.primary : theme.textInverse) : theme.textPrimary },
                  isActive && styles.pillTextActive
                ]}
              >
                {cat.name} ({count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm
  },
  compactScrollContent: { gap: spacing.md, paddingVertical: 0 },
  pill: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: spacing.touchTargetMobile
  },
  compactPill: { borderBottomWidth: 2, borderRadius: 0, paddingHorizontal: spacing.xs },
  pillText: {
    fontFamily: typography.families.bodySemibold,
    fontSize: typography.sizes.sm
  },
  pillTextActive: {
    fontFamily: typography.families.bodyBold
  }
});
