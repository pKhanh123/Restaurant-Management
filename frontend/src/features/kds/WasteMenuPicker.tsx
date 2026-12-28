import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import type { MenuItemDto } from '../../api/contracts';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { AppIcon, Button, InlineAlert } from '../../ui';

interface Props {
  items: MenuItemDto[];
  selectedId: number | null;
  busy: boolean;
  loading: boolean;
  error: string | null;
  onSelect: (id: number) => void;
  onRetry: () => void;
}

function searchText(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export function WasteMenuPicker({ items, selectedId, busy, loading, error, onSelect, onRetry }: Props) {
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [offset, setOffset] = useState(0);
  const scroll = useRef<ScrollView>(null);
  const normalizedQuery = searchText(query);
  const matches = useMemo(() => items.filter(item => searchText(`${item.name} ${item.sku}`).includes(normalizedQuery)), [items, normalizedQuery]);
  const selected = items.find(item => item.id === selectedId);
  const maxOffset = Math.max(0, contentWidth - viewportWidth);
  const hasOverflow = viewportWidth > 0 && maxOffset > 1 && matches.length > 1;

  useEffect(() => {
    scroll.current?.scrollTo({ x: 0, animated: false });
    setOffset(0);
  }, [normalizedQuery]);

  const move = (direction: -1 | 1) => {
    const x = Math.min(maxOffset, Math.max(0, offset + direction * viewportWidth * 0.8));
    scroll.current?.scrollTo({ x, animated: true });
  };

  return <View style={styles.group}>
    <Text style={[styles.title, { color: theme.textPrimary }]}>Chọn món hao hụt</Text>
    <TextInput
      accessibilityLabel="Tìm món theo tên hoặc mã"
      placeholder="Tìm theo tên hoặc mã món"
      placeholderTextColor={theme.textSecondary}
      value={query}
      onChangeText={setQuery}
      style={[styles.search, { backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle, color: theme.textPrimary }]}
    />
    {error && <View style={styles.group}>
      <InlineAlert message={error} />
      <Button variant="secondary" label="Tải lại danh sách món" onPress={onRetry} />
    </View>}
    {matches.length > 0 ? <View style={styles.rail}>
      <ScrollView
        ref={scroll}
        testID="waste-menu-scroll"
        horizontal
        showsHorizontalScrollIndicator
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={setContentWidth}
        onScroll={event => setOffset(event.nativeEvent.contentOffset.x)}
        contentContainerStyle={styles.items}
      >
        {matches.map(item => {
          const active = selectedId === item.id;
          return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: active }}
            disabled={busy} onPress={() => onSelect(item.id)}
            style={[styles.item, { borderColor: active ? theme.primary : theme.borderSubtle, backgroundColor: active ? theme.interactiveSecondary : theme.surfaceSunken }]}>
            <Text style={[styles.title, { color: active ? theme.primary : theme.textPrimary }]}>{item.name}</Text>
            <Text style={{ color: theme.textSecondary, fontSize: typography.sizes.xs }}>{item.sku}</Text>
          </Pressable>;
        })}
      </ScrollView>
      {hasOverflow && <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Cuộn món sang trái" disabled={offset <= 1} onPress={() => move(-1)}
          style={[styles.arrow, { backgroundColor: theme.interactiveSecondary, opacity: offset <= 1 ? 0.45 : 1 }]}>
          <AppIcon icon={ChevronLeft} color={theme.textPrimary} size={20} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Cuộn món sang phải" disabled={offset >= maxOffset - 1} onPress={() => move(1)}
          style={[styles.arrow, { backgroundColor: theme.interactiveSecondary, opacity: offset >= maxOffset - 1 ? 0.45 : 1 }]}>
          <AppIcon icon={ChevronRight} color={theme.textPrimary} size={20} />
        </Pressable>
      </View>}
    </View> : !error && <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>
      {loading ? 'Đang tải danh sách món…' : normalizedQuery ? 'Không tìm thấy món phù hợp.' : 'Chưa có món trong thực đơn.'}
    </Text>}
    {selected && <Text style={{ color: theme.textPrimary }}>Đã chọn {selected.name}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  title: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm },
  search: { borderRadius: radii.sm, borderWidth: 1, minHeight: 44, paddingHorizontal: spacing.sm, fontSize: typography.sizes.sm },
  rail: { minWidth: 0 },
  items: { gap: spacing.sm, paddingBottom: spacing.sm },
  item: { width: 168, minHeight: 80, borderRadius: radii.sm, borderWidth: 1, gap: spacing.xs, padding: spacing.sm },
  controls: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
  arrow: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: radii.sm }
});
