import React, { useRef, useState } from 'react';
import { type TextInputInstance, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Text } from '@/components/ui';
import { AUTH_BUTTON, AuthShell, LinkText, authDraft, buzzError, errorField } from '@/components/authShell';
import { AuthField } from '@/components/auth/AuthField';
import { PasswordBarbell } from '@/components/auth/PasswordBarbell';
import { GoogleButton } from '@/components/googleButton';
import { passwordProblem } from '@shared/utils/password';
import type { User } from '@shared/types/repwise';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Signup() {
  const { signIn, notify, pricing } = useApp();
  const { trial } = useLocalSearchParams<{ trial?: string }>();
  const [startTrial, setStartTrial] = useState(trial === '1');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(authDraft.email);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const fail = (next: Record<string, string | undefined>) => {
    setErrors(next);
    buzzError();
    (next.name ? nameRef : next.email ? emailRef : next.password ? passwordRef : confirmRef).current?.focus();
  };
  const edit = (key: string, set: (v: string) => void) => (v: string) => {
    set(v);
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const reveal = { shown: show, toggle: () => setShow((x) => !x) };

  const submit = async () => {
    const next: Record<string, string | undefined> = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    const weak = passwordProblem(password, { email, name });
    if (weak) next.password = weak;
    else if (confirm !== password) next.confirm = 'Passwords do not match.';
    setErrors(next);
    setError(null);
    if (Object.keys(next).length) return fail(next);
    setBusy(true);
    try {
      const res = await api<{ user: User; token: string; trialUsed?: boolean }>('/api/auth/signup', {
        method: 'POST',
        body: { name: name.trim(), email: email.trim(), password, confirmPassword: confirm, startTrial },
      });
      authDraft.email = '';
      await signIn(res.token, res.user);
      notify(
        res.user.subscriptionStatus === 'trial'
          ? 'Account created and your Pro trial has started. Check your email to confirm your address.'
          : res.trialUsed ? 'Account created. This email address already had the free trial, so you start on Free.'
          : 'Account created. Check your email to confirm your address.',
        'success',
      );
    } catch (err) {
      const message = errorMessage(err, 'Authentication failed.');
      const field = errorField(err, true);
      if (field) fail({ [field]: message });
      else {
        setError(message);
        buzzError();
      }
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Start your log."
      subtitle={startTrial ? 'Your free Pro trial starts as soon as you join.' : 'Free to join. Your training plan comes next.'}
      photo="dumbbells"
      compact
      error={error}
      footer={
        <>
          <Text tone="soft">Already have an account?</Text>
          <LinkText title="Sign in" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login?swap=1'))} />
        </>
      }
    >
      <AuthField ref={nameRef} label="Full name" icon="person-outline" value={name} onChangeText={edit('name', setName)} error={errors.name} autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} />
      <AuthField ref={emailRef} label="Email" icon="mail-outline" value={email} onChangeText={edit('email', (v) => { setEmail(v); authDraft.email = v; })} error={errors.email} keyboardType="email-address" inputMode="email" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} />
      <AuthField ref={passwordRef} label="Password" icon="lock-closed-outline" value={password} onChangeText={edit('password', setPassword)} error={errors.password} reveal={reveal} autoComplete="new-password" textContentType="newPassword" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => confirmRef.current?.focus()} />
      <PasswordBarbell value={password} />
      <AuthField ref={confirmRef} label="Confirm password" icon="lock-closed-outline" value={confirm} onChangeText={edit('confirm', setConfirm)} error={errors.confirm} ok={confirm.length > 0 && confirm === password ? 'Passwords match' : undefined} reveal={reveal} hideToggle autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={submit} />
      <Button title={busy ? 'Creating account…' : 'Create account'} onPress={submit} loading={busy} style={AUTH_BUTTON} />
      <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>
        By creating an account you agree to the{' '}
        <Text v="caption" tone="soft" style={{ textDecorationLine: 'underline' }} accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'terms' } })}>Terms of Service</Text> and{' '}
        <Text v="caption" tone="soft" style={{ textDecorationLine: 'underline' }} accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'privacy' } })}>Privacy Policy</Text>.
      </Text>
      {pricing.trialDays > 0 && !startTrial ? (
        <View style={{ alignItems: 'center', marginVertical: -6 }}>
          <LinkText title={`Start with a ${pricing.trialDays}-day Pro trial`} onPress={() => setStartTrial(true)} />
        </View>
      ) : null}
      <GoogleButton disabled={busy} onError={setError} />
    </AuthShell>
  );
}
