import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Field, Text } from '@/components/ui';
import { AuthShell } from '@/components/authShell';
import { GoogleButton } from '@/components/googleButton';
import { PASSWORD_HINT, passwordProblem } from '@shared/utils/password';
import type { User } from '@shared/types/repwise';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Signup() {
  const { signIn, notify } = useApp();
  const { trial } = useLocalSearchParams<{ trial?: string }>();
  const startTrial = trial === '1';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next: Record<string, string | undefined> = {};
    if (!name.trim()) next.name = 'Enter your name.';
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    const weak = passwordProblem(password);
    if (weak) next.password = weak;
    else if (confirm !== password) next.confirm = 'Passwords do not match.';
    setErrors(next);
    setError(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const res = await api<{ user: User; token: string }>('/api/auth/signup', {
        method: 'POST',
        body: { name: name.trim(), email: email.trim(), password, confirmPassword: confirm, startTrial },
      });
      await signIn(res.token, res.user);
      notify(
        res.user.subscriptionStatus === 'trial'
          ? 'Account created and your Pro trial has started. Check your email to confirm your address.'
          : 'Account created. Check your email to confirm your address.',
        'success',
      );
    } catch (err) {
      setError(errorMessage(err, 'Authentication failed.'));
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create your athlete profile"
      subtitle={startTrial ? 'Start your free Pro trial—takes under a minute.' : 'Takes under a minute—personalize your goals next.'}
      error={error}
    >
      <Field label="Full Name" value={name} onChangeText={setName} error={errors.name} placeholder="Your full name" autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" accessibilityLabel="Full name" />
      <Field label="Email Address" value={email} onChangeText={setEmail} error={errors.email} placeholder="athlete@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" returnKeyType="next" accessibilityLabel="Email address" />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint={PASSWORD_HINT}
        placeholder={PASSWORD_HINT}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        accessibilityLabel="Password"
        right={<Button title={show ? 'Hide' : 'Show'} variant="ghost" small onPress={() => setShow((s) => !s)} />}
      />
      <Field label="Confirm Password" value={confirm} onChangeText={setConfirm} error={errors.confirm} placeholder="Re-enter your password" secureTextEntry={!show} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={submit} accessibilityLabel="Confirm password" />
      <Text v="caption" tone="muted">
        By creating an account you agree to the{' '}
        <Text v="caption" tone="accent" accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'terms' } })}>Terms of Service</Text> and{' '}
        <Text v="caption" tone="accent" accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'privacy' } })}>Privacy Policy</Text>.
      </Text>
      <Button title="Create Account" onPress={submit} loading={busy} />
      <GoogleButton disabled={busy} onError={setError} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 }}>
        <Text v="small" tone="muted">Already have an account?</Text>
        <Button title="Sign in" variant="ghost" small onPress={() => router.replace('/login')} />
      </View>
    </AuthShell>
  );
}
