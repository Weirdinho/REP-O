import React, { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { passwordProblem } from '@shared/utils/password';
import { PasswordBarbell } from '@/components/auth/PasswordBarbell';
import { Button, Card, ConfirmSheet, Field, Header, Screen, Text } from '@/components/ui';
import { ApiError, api, errorMessage, setUserToken } from '@/lib/api';
import { loadPref, saveToken } from '@/lib/storage';
import { useApp } from '@/state/AppContext';

const EMPTY = { currentPassword: '', newPassword: '', confirmNewPassword: '' };

export default function SecurityScreen() {
  const { notify } = useApp();
  const [info, setInfo] = useState<{ hasPassword: boolean; google: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [v, setV] = useState(EMPTY);
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ hasPassword: boolean; google: boolean }>('/api/account/security').then(setInfo).catch((e) => setErr({ message: errorMessage(e) })); }, []);

  /** The server ends every session and answers with a new token for this phone. */
  const send = async (path: string, body: object) => {
    const r = await api<{ token: string }>(path, { method: 'POST', body: { ...body, pushToken: await loadPref('push_token') } });
    setUserToken(r.token);
    await saveToken(r.token);
  };
  const change = async () => {
    const weak = passwordProblem(v.newPassword);
    if (!v.currentPassword) return setErr({ field: 'currentPassword', message: 'Enter your current password.' });
    if (weak) return setErr({ field: 'newPassword', message: weak });
    if (v.newPassword !== v.confirmNewPassword) return setErr({ field: 'confirmNewPassword', message: 'Passwords do not match.' });
    setBusy(true); setErr(null);
    try { await send('/api/account/password', v); setV(EMPTY); setOpen(false); notify('Password changed. Other devices were signed out.', 'success'); }
    catch (e) { setErr({ field: e instanceof ApiError ? (e.data?.field as string | undefined) : undefined, message: errorMessage(e) }); }
    finally { setBusy(false); }
  };
  const others = async () => {
    setBusy(true);
    try { await send('/api/account/sign-out-others', {}); notify('Your other devices were signed out.', 'success'); setConfirm(false); }
    catch (e) { notify(errorMessage(e), 'error'); }
    finally { setBusy(false); }
  };
  const field = (k: keyof typeof EMPTY, label: string, ac: 'current-password' | 'new-password') => (
    <Field label={label} accessibilityLabel={label} secureTextEntry autoCapitalize="none" autoComplete={ac} value={v[k]} onChangeText={(x) => { setV({ ...v, [k]: x }); setErr(null); }} error={err?.field === k ? err.message : null} />
  );
  return (
    <Screen keyboard edges={['top', 'bottom']}>
      <Header title="Sign-in and security" onBack={() => router.back()} />
      <Card>
        <Text v="heading">Password</Text>
        <Text v="small" tone="muted">{!info ? 'Checking how you sign in.' : info.hasPassword ? (info.google ? 'You sign in with your password or Google.' : 'You sign in with your email and password.') : 'You sign in with Google. To add a password, sign out and use “Forgot password?”.'}</Text>
        {info?.hasPassword && !open ? <Button title="Change password" variant="secondary" onPress={() => { setErr(null); setOpen(true); }} /> : null}
        {open ? (
          <>
            {field('currentPassword', 'Current password', 'current-password')}
            {field('newPassword', 'New password', 'new-password')}
            <PasswordBarbell value={v.newPassword} />
            {field('confirmNewPassword', 'Repeat the new password', 'new-password')}
            <Text v="small" tone="muted">You stay signed in here. Every other device is signed out.</Text>
            <Button title="Save new password" loading={busy} onPress={() => void change()} />
            <Button title="Cancel" variant="ghost" onPress={() => { setOpen(false); setV(EMPTY); setErr(null); }} />
          </>
        ) : null}
        {err && !err.field ? <Text v="small" tone="danger" accessibilityRole="alert">{err.message}</Text> : null}
      </Card>
      <Card>
        <Text v="heading">Other devices</Text>
        <Text v="small" tone="muted">Lost a phone or used a shared computer? Sign out everywhere except here.</Text>
        <Button title="Sign out other devices" variant="secondary" onPress={() => setConfirm(true)} />
      </Card>
      <ConfirmSheet visible={confirm} onClose={() => setConfirm(false)} title="Sign out other devices?" body="You will need to sign in again on each of them." confirmLabel="Sign them out" loading={busy} onConfirm={() => void others()} />
    </Screen>
  );
}
