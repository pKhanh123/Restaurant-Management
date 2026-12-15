import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { EmployeeUserDto } from '../../api/employeeManagement';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { Button, InlineAlert } from '../../ui';

type Props = {
  user: EmployeeUserDto;
  enabled: boolean;
  onChange: (id: number, locked: boolean) => Promise<boolean>;
};

export function EmployeeAccountLockPanel({ user, enabled, onChange }: Props) {
  const { theme } = useTheme();
  const [locked, setLocked] = useState(Boolean(user.lockedAt));
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setConfirm(false);
      setError('');
    }
  }, [enabled]);

  if (!enabled || user.role === 'ADMIN') return null;
  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      setLocked(await onChange(user.id, !locked));
      setConfirm(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không thể cập nhật tài khoản. Vui lòng thử lại.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  return <View style={[styles.panel, { backgroundColor: theme.surfaceSunken, borderColor: theme.borderSubtle }]}>
    <View style={styles.copy}>
      <Text style={[styles.title, { color: theme.textPrimary }]}>Tài khoản đăng nhập · {user.username}</Text>
      <Text accessibilityLiveRegion="polite" testID="employee-account-lock-status" style={{ color: theme.textSecondary }}>
        {locked ? 'Đã khóa' : 'Đang hoạt động'}
      </Text>
      {confirm && <Text style={{ color: theme.textSecondary }}>{locked
        ? 'Nhân viên có thể đăng nhập lại bằng mật khẩu hiện tại. Phiên cũ vẫn bị thu hồi.'
        : 'Nhân viên sẽ bị đăng xuất khỏi POS/KDS và không thể đăng nhập đến khi mở khóa.'}</Text>}
      {error ? <InlineAlert message={error} /> : null}
    </View>
    <View style={styles.actions}>
      {confirm ? <>
        <Button variant="quiet" label="Hủy" testID="employee-account-lock-cancel" disabled={saving}
          onPress={() => { setConfirm(false); setError(''); }} />
        <Button variant="primary" label={locked ? 'Xác nhận mở khóa' : 'Xác nhận khóa'} testID="employee-account-lock-confirm"
          loading={saving} disabled={saving} onPress={() => void submit()} />
      </> : <Button variant="secondary" label={locked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'} testID="employee-account-lock-toggle"
        onPress={() => { setConfirm(true); setError(''); }} />}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: spacing.md },
  copy: { gap: spacing.xs },
  title: { fontFamily: typography.families.bodySemibold },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }
});
