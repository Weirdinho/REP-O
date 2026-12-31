import React, { useCallback, useRef, useState } from 'react';
import { type TextInputInstance, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Text } from '@/components/ui';
import { AUTH_BUTTON, AuthShell, LinkText, authDraft, buzzError, errorField } from '@/components/authShell';
import { AuthField } from '@/components/auth/AuthField';
import { GoogleButton } from '@/components/googleButton';
import type { User } from '@shared/types/repwise';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { signIn, notify } = useApp();
  const [email, setEmail] = useState(authDraft.email);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  // This screen stays open underneath Create account and Reset password, so pick up an email typed there.
  useFocusEffect(useCallback(() => setEmail(authDraft.email), []));

  const fail = (next: typeof errors) => {
    setErrors(next);
    buzzError();
    (next.email ? emailRef : passwordRef).current?.focus();
  };

  const submit = async () => {
    const next: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    setError(null);
    if (next.email || next.password) return fail(next);
    setBusy(true);
    try {
      const res = await api<{ user: User; token: string }>('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      authDraft.email = '';
      await signIn(res.token, res.user);
      notify(`Welcome back, ${res.user.name}.`, 'success');
    } catch (err) {
      const message = errorMessage(err, 'Authentication failed.');
      const field = errorField(err);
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
      onBack={null}
      title="Welcome back."
      subtitle="Sign in and pick up at your next set."
      error={error}
      footer={
        <>
          <Text tone="soft">New to REPWISE?</Text>
          <LinkText title="Create an account" onPress={() => router.push('/signup?swap=1')} />
        </>
      }
    >
      <AuthField
        ref={emailRef}
        label="Email"
        icon="mail-outline"
        value={email}
        onChangeText={(v) => { setEmail(v); authDraft.email = v; if (errors.email) setErrors((e) => ({ ...e, email: undefined })); }}
        error={errors.email}
        keyboardType="email-address"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <AuthField
        ref={passwordRef}
        label="Password"
        icon="lock-closed-outline"
        value={password}
        onChangeText={(v) => { setPassword(v); if (errors.password) setErrors((e) => ({ ...e, password: undefined })); }}
        error={errors.password}
        reveal={{ shown: show, toggle: () => setShow((x) => !x) }}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <View style={{ alignItems: 'flex-end', marginVertical: -8 }}>
        <LinkText title="Forgot password?" onPress={() => router.push('/forgot')} />
      </View>
      <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={submit} loading={busy} style={AUTH_BUTTON} />
      <GoogleButton disabled={busy} onError={setError} />
    </AuthShell>
  );
}
