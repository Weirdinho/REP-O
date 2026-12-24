import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Field, Row, Text } from '@/components/ui';
import { AuthShell } from '@/components/authShell';
import { GoogleButton } from '@/components/googleButton';
import type { User } from '@shared/types/repwise';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { signIn, notify } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    setError(null);
    if (next.email || next.password) return;
    setBusy(true);
    try {
      const res = await api<{ user: User; token: string }>('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      await signIn(res.token, res.user);
      notify(`Welcome back, ${res.user.name}.`, 'success');
    } catch (err) {
      setError(errorMessage(err, 'Authentication failed.'));
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Sign in to REPWISE" subtitle="Sync your workouts, stick-figure guides, and PR history across devices." error={error}>
      <Field
        label="Email Address"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        placeholder="athlete@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        accessibilityLabel="Email address"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        placeholder="Your password"
        secureTextEntry={!show}
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        accessibilityLabel="Password"
        right={<Button title={show ? 'Hide' : 'Show'} variant="ghost" small onPress={() => setShow((s) => !s)} />}
      />
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button title="Forgot password?" variant="ghost" small onPress={() => router.push('/forgot')} />
      </Row>
      <Button title="Sign In" onPress={submit} loading={busy} />
      <GoogleButton disabled={busy} onError={setError} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 }}>
        <Text v="small" tone="muted">New to REPWISE?</Text>
        <Button title="Create an account" variant="ghost" small onPress={() => router.replace('/signup')} />
      </View>
    </AuthShell>
  );
}
