import React, { useState } from 'react';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Text } from '@/components/ui';
import { AUTH_BUTTON, AuthShell, LinkText, authDraft, buzzError } from '@/components/authShell';
import { AuthField } from '@/components/auth/AuthField';
import { PasswordBarbell } from '@/components/auth/PasswordBarbell';
import { passwordProblem } from '@shared/utils/password';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Forgot() {
  const { notify } = useApp();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState(authDraft.email);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ code?: string; password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requestCode = async () => {
    setError(null);
    if (!EMAIL_RE.test(email.trim())) {
      buzzError();
      return setEmailError('Enter a valid email address.');
    }
    setEmailError(null);
    setBusy(true);
    try {
      const res = await api<{ sent: boolean; message: string; previewResetCode?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
      });
      setInfo(res.message);
      setPreview(res.previewResetCode ?? null);
      setStep('reset');
    } catch (err) {
      setError(errorMessage(err));
      buzzError();
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(null);
    const next: typeof errors = {};
    if (!/^\d{6}$/.test(code.trim())) next.code = 'Enter the 6-digit code from your email.';
    const weak = passwordProblem(newPassword);
    if (weak) next.password = weak;
    else if (confirm !== newPassword) next.confirm = 'Passwords do not match.';
    setErrors(next);
    if (Object.keys(next).length) return buzzError();
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { email: email.trim(), code: code.trim(), newPassword, confirmNewPassword: confirm },
      });
      notify(res.message || 'Password updated. Sign in with your new password.', 'success');
      router.replace('/login');
    } catch (err) {
      setError(errorMessage(err));
      buzzError();
    } finally {
      setBusy(false);
    }
  };

  const isReset = step === 'reset';
  const reveal = { shown: show, toggle: () => setShow((x) => !x) };
  return (
    <AuthShell
      title={isReset ? 'Check your email.' : 'Reset your password.'}
      subtitle={isReset ? 'Enter the code and choose a new password.' : 'Enter your email and we will send a 6-digit code.'}
      compact={isReset}
      error={error}
      info={isReset ? `${info ?? ''}${preview ? `\nLocal preview verification code: ${preview}` : ''}`.trim() || null : null}
      footer={
        <>
          {isReset ? <LinkText title="Resend code" disabled={busy} onPress={requestCode} /> : null}
          {isReset ? <Text tone="muted">·</Text> : null}
          <LinkText title="Back to sign in" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
        </>
      }
    >
      <AuthField label="Email" icon="mail-outline" value={email} onChangeText={(v) => { setEmail(v); authDraft.email = v; setEmailError(null); }} error={emailError} editable={!isReset} keyboardType="email-address" inputMode="email" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={isReset ? undefined : requestCode} />
      {isReset ? (
        <>
          <AuthField label="6-digit code" value={code} onChangeText={(v) => { setCode(v.replace(/\D/g, '')); setErrors((e) => ({ ...e, code: undefined })); }} error={errors.code} mono keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} />
          <AuthField label="New password" icon="lock-closed-outline" value={newPassword} onChangeText={(v) => { setNewPassword(v); setErrors((e) => ({ ...e, password: undefined })); }} error={errors.password} reveal={reveal} autoComplete="new-password" textContentType="newPassword" />
          <PasswordBarbell value={newPassword} />
          <AuthField label="Confirm new password" icon="lock-closed-outline" value={confirm} onChangeText={(v) => { setConfirm(v); setErrors((e) => ({ ...e, confirm: undefined })); }} error={errors.confirm} ok={confirm.length > 0 && confirm === newPassword ? 'Passwords match' : undefined} reveal={reveal} hideToggle autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={reset} />
          <Button title={busy ? 'Updating password…' : 'Update password'} onPress={reset} loading={busy} style={AUTH_BUTTON} />
          <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>Codes expire after a short time.</Text>
        </>
      ) : (
        <Button title={busy ? 'Sending code…' : 'Send reset code'} onPress={requestCode} loading={busy} style={AUTH_BUTTON} />
      )}
    </AuthShell>
  );
}
