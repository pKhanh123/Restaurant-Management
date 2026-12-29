import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { accountRequest, type Account } from '../../api/accounts';
import type { Role } from '../../api/contracts';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Field, InlineAlert, Surface } from '../../ui';

export function AccountManagementScreen() {
  const { token, user } = useAuth();
  const [data, setData] = useState<{ items: Account[]; total: number }>();
  const [page, setPage] = useState(1); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<Account | null>(null); const [editing, setEditing] = useState(false);
  const [username, setUsername] = useState(''); const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('CASHIER'); const [password, setPassword] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setData(await accountRequest(token, `/accounts?page=${page}`)); } catch (failure) { setError(String(failure instanceof Error ? failure.message : failure)); } }, [token, page]);
  useEffect(() => { void load(); }, [load]);
  const edit = (account: Account | null) => { setSelected(account); setUsername(account?.username ?? ''); setName(account?.name ?? '');
    setRole(account?.role ?? 'CASHIER'); setPassword(''); setError(''); setMessage(''); setEditing(true); };
  const save = async () => {
    if (busy) return;
    if (selected && !password && role === selected.role) { setError('Nhập mật khẩu mới hoặc chọn vai trò khác.'); return; }
    setBusy(true); setError('');
    try {
      await accountRequest(token, selected ? `/accounts/${selected.id}` : '/accounts', selected ? 'PATCH' : 'POST',
        selected ? { ...(role !== selected.role ? { role } : {}), ...(password ? { password } : {}) } : { username, name, role, password });
      setEditing(false); setPassword(''); setMessage('Đã lưu tài khoản. Các phiên cũ bị thu hồi khi đổi quyền hoặc mật khẩu.'); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể lưu tài khoản.'); }
    finally { setBusy(false); }
  };
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
    <Text accessibilityRole="header">Tài khoản đăng nhập</Text>
    <Button label="Cấp tài khoản" disabled={busy} onPress={() => edit(null)} />
    {!!error && <InlineAlert message={error} />}{!!message && <InlineAlert tone="success" message={message} />}
    {editing && <Surface level="raised" style={{ padding: 16, gap: 12 }}>
      <Field label="Tên đăng nhập" value={username} onChangeText={setUsername} editable={!selected && !busy} autoCapitalize="none" />
      {!selected && <Field label="Tên người dùng" value={name} onChangeText={setName} editable={!busy} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{(['CASHIER','KITCHEN','ADMIN'] as const).map(value =>
        <Button key={value} label={{ CASHIER:'Thu ngân', KITCHEN:'Bếp', ADMIN:'Quản trị' }[value]} variant={role === value ? 'primary' : 'secondary'} disabled={busy} onPress={() => setRole(value)} />)}</View>
      <Field label={selected ? 'Mật khẩu mới (để trống nếu chỉ đổi quyền)' : 'Mật khẩu (ít nhất 12 ký tự)'} value={password} onChangeText={setPassword} secureTextEntry editable={!busy} />
      <Button label="Lưu tài khoản" loading={busy} onPress={() => void save()} /><Button label="Đóng form tài khoản" variant="quiet" disabled={busy} onPress={() => { setEditing(false); setPassword(''); }} />
    </Surface>}
    {data?.items.map(account => <Surface key={account.id} level="raised" style={{ padding: 12, gap: 8 }}>
      <Text>{account.name} · {account.username} · {{ADMIN:'Quản trị',CASHIER:'Thu ngân',KITCHEN:'Bếp'}[account.role]} · {account.lockedAt ? 'Đã khóa' : 'Đang hoạt động'}</Text>
      {account.id !== user?.id && <Button label={`Quyền / mật khẩu: ${account.username}`} variant="secondary" disabled={busy} onPress={() => edit(account)} />}
    </Surface>)}
    <View style={{ flexDirection: 'row', gap: 12 }}><Button label="Trang trước" disabled={page <= 1 || busy} onPress={() => setPage(value => value-1)} />
      <Text>Trang {page} · {data?.total ?? 0} tài khoản</Text><Button label="Trang sau" disabled={!data || page*25 >= data.total || busy} onPress={() => setPage(value => value+1)} /></View>
  </ScrollView>;
}
