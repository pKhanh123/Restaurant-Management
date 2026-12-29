import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, UserRound, UserRoundPlus, X } from 'lucide-react-native';
import { createPosCustomerApi, fetchSelectableCustomersApi, type SelectableCustomerDto } from '../../api/customers';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { AppIcon, Button, InlineAlert, Surface } from '../../ui';

export function PosCustomerField({ customer, onSelect }: {
  customer: SelectableCustomerDto | null;
  onSelect: (customer: SelectableCustomerDto | null) => void;
}) {
  const { token } = useAuth();
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SelectableCustomerDto[]>([]);
  const [searchMessage, setSearchMessage] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    const search = query.trim();
    if (customer || search.length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      void fetchSelectableCustomersApi(token, search).then(items => {
        if (!active) return;
        setResults(items);
        setSearchMessage(items.length ? '' : 'Không tìm thấy khách phù hợp.');
      }).catch(() => {
        if (active) setSearchMessage('Không thể tìm khách. Vui lòng thử lại.');
      });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [customer, query, token]);

  const changeQuery = (value: string) => {
    setQuery(value);
    setResults([]);
    setSearchMessage(value.trim().length >= 2 ? 'Đang tìm khách…' : '');
  };

  const select = (value: SelectableCustomerDto | null) => {
    changeQuery('');
    setFormOpen(false);
    onSelect(value);
  };

  return (
    <View style={styles.customer}>
      <View style={styles.row}>
        <View style={[styles.field, { borderColor: theme.borderSubtle, backgroundColor: theme.surfaceBase }]}>
          <AppIcon icon={customer ? UserRound : Search} color={theme.textSecondary} size={18} />
          {customer ? <>
            <Text testID="pos-selected-customer" numberOfLines={2} style={[styles.grow, { color: theme.textPrimary }]}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Bỏ chọn khách hàng" style={styles.iconButton} onPress={() => select(null)}>
              <AppIcon icon={X} size={18} color={theme.textSecondary} />
            </Pressable>
          </> : <TextInput testID="pos-customer-search" accessibilityLabel="Tìm khách hàng" placeholder="Khách lẻ · Tìm tên hoặc số điện thoại"
            placeholderTextColor={theme.textSecondary} value={query} onChangeText={changeQuery} maxLength={160}
            style={[styles.grow, styles.input, { color: theme.textPrimary }]} />}
        </View>
        <Pressable testID="pos-add-customer" accessibilityRole="button" accessibilityLabel="Thêm khách hàng" onPress={() => setFormOpen(true)}
          style={[styles.iconButton, { backgroundColor: theme.interactiveSecondary, borderRadius: radii.md }]}>
          <AppIcon icon={UserRoundPlus} size={20} color={theme.primary} />
        </Pressable>
      </View>
      {!customer && query.trim().length >= 2 && <>
        {searchMessage ? <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>{searchMessage}</Text> : null}
        {results.length > 0 && <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={styles.results}>
          {results.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => select(item)}
            style={[styles.result, { borderBottomColor: theme.borderSubtle }]}>
            <Text style={[styles.strong, { color: theme.textPrimary }]}>{item.name}</Text>
            <Text style={{ color: theme.textSecondary }}>{item.phone ?? item.code}</Text>
          </Pressable>)}
        </ScrollView>}
      </>}
      {formOpen && <CreateCustomerDialog initialQuery={query.trim()} onClose={() => setFormOpen(false)} onSelect={select} />}
    </View>
  );
}

function CreateCustomerDialog({ initialQuery, onClose, onSelect }: {
  initialQuery: string;
  onClose: () => void;
  onSelect: (customer: SelectableCustomerDto) => void;
}) {
  const { token } = useAuth();
  const { theme } = useTheme();
  const initialPhone = /^\+?[\d .()-]+$/.test(initialQuery);
  const [name, setName] = useState(initialPhone ? '' : initialQuery);
  const [phone, setPhone] = useState(initialPhone ? initialQuery.slice(0, 30) : '');
  const [existing, setExisting] = useState<SelectableCustomerDto | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const digits = phone.replace(/\D/g, '');
    if (name.trim().length < 2 || !/^\+?[\d .()-]+$/.test(phone.trim()) || digits.length < 8 || digits.length > 15) {
      setError('Nhập tên khách hàng và số điện thoại từ 8 đến 15 chữ số.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await createPosCustomerApi(token, { name: name.trim(), phone: phone.trim() });
      if (result.created) onSelect(result.customer);
      else setExisting(result.customer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể thêm khách hàng.');
    } finally { setSaving(false); }
  };

  const inputStyle = [styles.formInput, { borderColor: theme.borderSubtle, color: theme.textPrimary, backgroundColor: theme.surfaceCanvas }];
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!saving) onClose(); }}>
    <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
      <Surface level="raised" style={styles.dialog}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary }]}>Thêm khách hàng</Text>
          <Text style={[styles.strong, { color: theme.textPrimary }]}>Tên khách hàng</Text>
          <TextInput autoFocus accessibilityLabel="Tên khách hàng" testID="pos-customer-name" value={name} maxLength={160}
            editable={!saving} onChangeText={value => { setName(value); setError(''); }} style={inputStyle} />
          <Text style={[styles.strong, { color: theme.textPrimary }]}>Số điện thoại</Text>
          <TextInput accessibilityLabel="Số điện thoại" testID="pos-customer-phone" value={phone} maxLength={30} keyboardType="phone-pad"
            editable={!saving} onChangeText={value => { setPhone(value); setExisting(null); setError(''); }} style={inputStyle} />
          {error ? <InlineAlert message={error} /> : null}
          {existing && <InlineAlert tone="info" title="Số điện thoại đã có hồ sơ" message={`${existing.name} · ${existing.phone}`} />}
          <View style={styles.actions}>
            <Button label="Bỏ qua" variant="secondary" disabled={saving} onPress={onClose} />
            {existing ? <Button label="Gắn khách hiện có" onPress={() => onSelect(existing)} /> :
              <Button testID="pos-save-customer" label="Lưu và gắn vào đơn" loading={saving} onPress={() => void save()} />}
          </View>
        </ScrollView>
      </Surface>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  customer: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  field: { alignItems: 'center', borderWidth: 1, borderRadius: radii.md, flex: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 46, paddingLeft: spacing.sm },
  grow: { flex: 1, minWidth: 0 },
  input: { minHeight: 44, paddingRight: spacing.sm },
  iconButton: { alignItems: 'center', justifyContent: 'center', height: 44, width: 44 },
  results: { maxHeight: 145 },
  result: { borderBottomWidth: 1, justifyContent: 'center', minHeight: 44, paddingVertical: spacing.xs },
  strong: { fontFamily: typography.families.bodySemibold },
  backdrop: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.md },
  dialog: { maxHeight: '94%', maxWidth: 460, width: '100%' },
  form: { gap: spacing.sm, padding: spacing.lg },
  formInput: { borderRadius: radii.sm, borderWidth: 1, minHeight: 44, paddingHorizontal: spacing.md },
  title: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xl, marginBottom: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'flex-end', paddingTop: spacing.sm }
});
