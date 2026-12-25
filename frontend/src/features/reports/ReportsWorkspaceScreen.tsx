import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { ForecastScreen } from './ForecastScreen';
import { DashboardScreen } from './DashboardScreen';
import { EndOfDayReportScreen } from './EndOfDayReportScreen';

export type ReportsWorkspaceSection = 'end-of-day' | 'sales' | 'forecast' | 'goods' | 'finance';
const sections: { key: ReportsWorkspaceSection; label: string }[] = [
  { key: 'end-of-day', label: 'Cuối ngày' },
  { key: 'sales', label: 'Bán hàng' },
  { key: 'forecast', label: 'Dự báo 7 ngày' },
  { key: 'goods', label: 'Hàng hóa' },
  { key: 'finance', label: 'Thu chi' }
];

export const ReportsWorkspaceScreen: React.FC = () => {
  const { theme } = useTheme();
  const [section, setSection] = useState<ReportsWorkspaceSection>('end-of-day');
  return <View style={[styles.container, { backgroundColor: theme.surfaceCanvas }]}>
    <ScrollView horizontal style={[styles.subnav, { backgroundColor: theme.surfaceBase, borderBottomColor: theme.borderSubtle }]} contentContainerStyle={styles.tabs}>
      <View accessibilityRole="tablist" accessibilityLabel="Các báo cáo" style={styles.tablist}>
        {sections.map(item => <Pressable
          key={item.key}
          testID={`reports-workspace-${item.key}`}
          accessibilityRole="tab"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: section === item.key }}
          onPress={() => setSection(item.key)}
          style={[styles.tab, section === item.key && { backgroundColor: theme.interactiveSecondary, borderBottomColor: theme.primary }]}
        >
          <Text style={[styles.tabText, { color: section === item.key ? theme.textPrimary : theme.textSecondary }]}>{item.label}</Text>
        </Pressable>)}
      </View>
    </ScrollView>
    <View style={styles.content}>
      {section === 'sales' ? <DashboardScreen /> : section === 'forecast' ? <ForecastScreen /> : <EndOfDayReportScreen key={section}
        initialFilter={section === 'goods' ? { concern: 'GOODS', view: 'VERTICAL' } : section === 'finance' ? { concern: 'CASHFLOW', view: 'VERTICAL' } : undefined}
        fixedConcern={section === 'goods' || section === 'finance'} />}
    </View>
  </View>;
};

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  subnav: { flexGrow: 0, borderBottomWidth: 1 },
  tabs: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  tablist: { flexDirection: 'row', gap: spacing.xs },
  tab: { justifyContent: 'center', minHeight: 48, paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: 'transparent', borderTopLeftRadius: radii.sm, borderTopRightRadius: radii.sm },
  tabText: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  content: { flex: 1, minHeight: 0 },
});
