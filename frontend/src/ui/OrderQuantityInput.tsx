import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import { radii, typography } from '../theme';

import { isOrderQuantityDraft, parseOrderQuantity } from '../lib/orderQuantity';

type Props = {
  quantity: number;
  onChange: (quantity: number) => void;
  label: string;
  testID?: string;
};

export function OrderQuantityInput({ quantity, onChange, label, testID }: Props) {
  const { theme } = useTheme();
  const [invalidDraft, setInvalidDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => setInvalidDraft(null), [quantity]);

  return (
    <TextInput
      value={invalidDraft ?? String(quantity)}
      testID={testID}
      accessibilityLabel={label}
      accessibilityHint="Nhập số nguyên lớn hơn hoặc bằng 1"
      inputMode="numeric"
      keyboardType="number-pad"
      selectTextOnFocus
      returnKeyType="done"
      submitBehavior="blurAndSubmit"
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); setInvalidDraft(null); }}
      onChangeText={(text) => {
        if (!isOrderQuantityDraft(text)) return;
        const value = parseOrderQuantity(text);
        setInvalidDraft(value === null ? text : null);
        if (value !== null && value !== quantity) onChange(value);
      }}
      style={[styles.input, {
        color: theme.textPrimary,
        backgroundColor: theme.surfaceBase,
        borderColor: invalidDraft ? theme.danger : focused ? theme.focusRing : theme.borderSubtle
      }]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    width: 48,
    minHeight: 38,
    paddingHorizontal: 3,
    paddingVertical: 4,
    flexShrink: 0,
    borderRadius: radii.sm,
    borderWidth: 1,
    fontFamily: typography.families.bodySemibold,
    fontSize: typography.sizes.md,
    textAlign: 'center',
    fontVariant: ['tabular-nums']
  }
});
