import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { KeyRound } from 'lucide-react-native';
import { accountRequest } from '../../api/accounts';
import { useAuth } from '../../contexts/AuthContext';
import { AppIcon, Button, Field, InlineAlert, Surface } from '../../ui';
export function ChangePassword() {
  const { token, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(''); const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) { setOpen(false); setCurrent(''); setPassword(''); setConfirm(''); setError(''); } };
  const submit = async () => {
    if (busy) return;
    if (password !== confirm) { setError('Xác nhận mật khẩu không khớp.'); return; }
    setBusy(true); setError('');
    try { await accountRequest(token, '/password', 'POST', { currentPassword: current, password }); logout(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể đổi mật khẩu.'); }
    finally { setBusy(false); }
  };
  return <><Pressable accessibilityRole="button" accessibilityLabel="Đổi mật khẩu" onPress={() => setOpen(true)}
    style={{ width:44,height:44,alignItems:'center',justifyContent:'center',backgroundColor:'#fff',borderRadius:8 }}><AppIcon icon={KeyRound} color="#B42318" size={20}/></Pressable>
    <Modal visible={open} transparent onRequestClose={close} animationType="fade"><View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: '#0008' }}>
      <Surface level="raised" style={{ width: '100%', maxWidth: 460, maxHeight: '90%', padding: 20 }}><ScrollView contentContainerStyle={{ gap: 12 }}>
        <Field label="Mật khẩu hiện tại" secureTextEntry value={current} onChangeText={setCurrent} editable={!busy} />
        <Field label="Mật khẩu mới (ít nhất 12 ký tự)" secureTextEntry value={password} onChangeText={setPassword} editable={!busy} />
        <Field label="Xác nhận mật khẩu mới" secureTextEntry value={confirm} onChangeText={setConfirm} editable={!busy} />
        {!!error && <InlineAlert message={error} />}<InlineAlert tone="info" message="Đổi thành công sẽ kết thúc các phiên hiện tại. Đăng nhập lại bằng mật khẩu mới." />
        <Button label="Lưu mật khẩu" loading={busy} onPress={() => void submit()} /><Button variant="quiet" label="Đóng đổi mật khẩu" disabled={busy} onPress={close} />
      </ScrollView></Surface>
    </View></Modal></>;
}
