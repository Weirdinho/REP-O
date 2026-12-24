import React, { useState } from 'react';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Field, Row, Text } from '@/components/ui';
import { AuthShell } from '@/components/authShell';
import { PASSWORD_HINT, passwordProblem } from '@shared/utils/password';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Forgot() {
  const { notify } = useApp();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requestCode = async () => {
    setError(null);
    if (!EMAIL_RE.test(email.trim())) return setEmailError('Enter a valid email address.');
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
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(null);
    const weak = passwordProblem(newPassword);
    if (weak) return setError(weak);
    if (confirm !== newPassword) return setError('Passwords do not match.');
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
    } finally {
      setBusy(false);
    }
  };

  const isReset = step === 'reset';
  return (
    <AuthShell
      title={isReset ? 'Enter reset verification code' : 'Reset your password'}
      subtitle={isReset ? 'Enter the verification code and choose a new password.' : 'Enter your email to generate a 6-digit reset verification code.'}
      error={error}
      info={isReset ? `${info ?? ''}${preview ? `\nLocal preview verification code: ${preview}` : ''}`.trim() || null : null}
    >
      <Field label="Email Address" value={email} onChangeText={setEmail} error={emailError} editable={!isReset} placeholder="athlete@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" returnKeyType="go" onSubmitEditing={isReset ? undefined : requestCode} accessibilityLabel="Email address" />
      {isReset ? (
        <>
          <Field label="6-Digit Verification Code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} accessibilityLabel="Verification code" />
          <Field label="New Password" value={newPassword} onChangeText={setNewPassword} placeholder={PASSWORD_HINT} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" accessibilityLabel="New password" />
          <Field label="Confirm New Password" value={confirm} onChangeText={setConfirm} placeholder="Re-enter your new password" secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={reset} accessibilityLabel="Confirm new password" />
          <Button title="Update Password" onPress={reset} loading={busy} disabled={code.trim().length < 6} />
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button title="Resend code" variant="ghost" small disabled={busy} onPress={requestCode} />
          </Row>
        </>
      ) : (
        <Button title="Send Reset Code" onPress={requestCode} loading={busy} />
      )}
      <Button title="Return to Sign In" variant="ghost" onPress={() => router.replace('/login')} />
      {!isReset ? null : <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>Codes expire after a short time.</Text>}
    </AuthShell>
  );
}
