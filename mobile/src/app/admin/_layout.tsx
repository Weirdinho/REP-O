import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Slot, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdminProvider, useAdmin, type AdminAnswer } from '@/components/admin/AdminContext';
import { BrandMark, Button, Card, Chip, ChipRow, Field, IconButton, Icon, Loading, Screen, Segmented, Text, ErrorBanner } from '@/components/ui';
import { errorMessage, type ApiError } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';

const NAV = [
  { path: '/admin', label: 'Overview' },
  { path: '/admin/studio', label: 'AI Studio' },
  { path: '/admin/content', label: 'Content' },
  { path: '/admin/users', label: 'Users' },
  { path: '/admin/exercises', label: 'Exercises' },
  { path: '/admin/programs', label: 'Programs' },
  { path: '/admin/payments', label: 'Payments' },
  { path: '/admin/settings', label: 'Settings' },
] as const;

type Step = { at: 'passcode' } | { at: 'code' } | { at: 'setup'; secret: string; link: string; setupToken: string } | { at: 'recovery'; codes: string[] };

/** A REPWISE account with the role, the passcode, then a code from an authenticator app. */
function Gate() {
  const { allowed, needsClaim, signIn, confirmSecondStep, reload, loadError } = useAdmin();
  const { notify } = useApp();
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: 'passcode' });
  const [passcode, setPasscode] = useState('');
  const [code, setCode] = useState('');
  const [role, setRole] = useState<'admin' | 'content_manager'>('admin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const arrive = async (a: AdminAnswer) => {
    setCode('');
    if (a.step === 'code') return setStep({ at: 'code' });
    if (a.step === 'setup') return setStep({ at: 'setup', secret: a.secret, link: a.link, setupToken: a.setupToken });
    setPasscode('');
    if (a.recoveryCodes) return setStep({ at: 'recovery', codes: a.recoveryCodes });
    await reload();
    notify(a.recoveryLeft !== undefined ? `Signed in with a recovery code. ${a.recoveryLeft} left.` : 'Signed in to REPWISE Admin.', 'success');
  };
  const submit = async () => {
    if (step.at === 'passcode' ? !passcode : !code.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await arrive(step.at === 'setup' ? await confirmSecondStep(step.setupToken, code) : await signIn({ passcode, role, ...(step.at === 'code' ? { code } : {}) }));
    } catch (err) {
      setError(errorMessage(err, 'That did not work. Please try again.'));
      if ((err as ApiError).data?.restart) setStep({ at: 'passcode' });
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  const copy = (text: string) => void Clipboard.setStringAsync(text).then(() => notify('Copied.', 'success'));

  const title = !allowed ? 'No access' : step.at === 'passcode' ? (needsClaim ? 'Choose the admin passcode' : 'Admin & Content Studio') : step.at === 'code' ? 'Your second step' : step.at === 'setup' ? 'Set up your second step' : 'Keep these codes';
  const line = !allowed
    ? 'This account is not an administrator. Somebody who is can give it access under Users.'
    : step.at === 'passcode' ? (needsClaim ? 'First-run setup: at least 12 characters.' : 'Enter the administrator passcode.')
      : step.at === 'code' ? 'Enter the 6-digit code from your authenticator app, or one of your recovery codes.'
        : step.at === 'setup' ? 'From now on a passcode alone is not enough. Add REPWISE to an authenticator app, then enter the code it shows.'
          : 'If you lose your phone, each of these opens the admin area once. They are not shown again.';

  return (
    <Screen keyboard contentStyle={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <BrandMark />
        <Button title="Back to app" variant="ghost" small icon="chevron-back" onPress={() => router.back()} />
      </View>
      <Card style={{ gap: 16, padding: 20 }}>
        <Text v="title">{title}</Text>
        <Text v="small" tone="muted">{line}</Text>
        <ErrorBanner message={error ?? (step.at === 'passcode' && allowed ? loadError : null)} />
        {allowed && step.at === 'passcode' && !needsClaim && (
          <View style={{ gap: 6 }}>
            <Text v="caption" tone="soft">Work as</Text>
            <Segmented
              options={[{ value: 'admin', label: 'Administrator' }, { value: 'content_manager', label: 'Content Manager' }]}
              value={role}
              onChange={(v) => setRole(v as typeof role)}
            />
          </View>
        )}
        {allowed && step.at === 'passcode' && (
          <Field
            label={needsClaim ? 'New admin passcode' : 'Admin passcode'}
            value={passcode}
            onChangeText={setPasscode}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={submit}
            returnKeyType="go"
          />
        )}
        {step.at === 'setup' && (
          <View style={{ gap: 10 }}>
            <Text v="small" tone="muted">In the app choose “enter a setup key”, paste this key and pick “time based”:</Text>
            <Text v="bodyStrong" selectable style={{ textAlign: 'center' }}>{step.secret.replace(/(.{4})(?=.)/g, '$1 ')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Copy key" variant="secondary" small icon="copy-outline" onPress={() => copy(step.secret)} style={{ flex: 1 }} />
              <Button title="Open in the app" variant="secondary" small onPress={() => void Linking.openURL(step.link).catch(() => setError('No authenticator app answered. Install one, or copy the key.'))} style={{ flex: 1 }} />
            </View>
          </View>
        )}
        {(step.at === 'setup' || step.at === 'code') && (
          <Field
            label={step.at === 'setup' ? '6-digit code' : 'Code'}
            value={code}
            onChangeText={setCode}
            keyboardType={step.at === 'setup' ? 'number-pad' : 'default'}
            textContentType="oneTimeCode"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            onSubmitEditing={submit}
            returnKeyType="go"
          />
        )}
        {step.at === 'recovery' ? (
          <View style={{ gap: 12 }}>
            {step.codes.map((c) => <Text key={c} v="bodyStrong" selectable style={{ textAlign: 'center' }}>{c}</Text>)}
            <Button title="Copy all" variant="secondary" icon="copy-outline" onPress={() => copy(step.codes.join('\n'))} />
            <Button title="I keep them somewhere safe" onPress={() => void reload()} />
          </View>
        ) : allowed ? (
          <Button title={step.at === 'passcode' ? 'Continue' : 'Confirm'} onPress={submit} loading={busy} />
        ) : null}
      </Card>
    </Screen>
  );
}

function Shell() {
  const { phase, overview, lock } = useAdmin();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const t = useTheme();

  if (phase === 'checking') return <Loading label="Checking administrative access..." />;
  if (phase === 'gate' || !overview) return <Gate />;

  const current = NAV.find((n) => (n.path === '/admin' ? pathname === '/admin' : pathname.startsWith(n.path)))?.path ?? '/admin';
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <IconButton name="chevron-back" label="Back to app" onPress={() => router.back()} style={{ marginLeft: -8 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <BrandMark size={22} />
          </View>
          <Text v="caption" tone="accent" style={{ marginRight: 8 }}>
            {overview.adminRole === 'content_manager' ? 'CONTENT MGR' : 'ADMIN'}
          </Text>
          <Button title="Lock" icon="lock-closed-outline" variant="secondary" small onPress={() => void lock()} />
        </View>
        <ChipRow>
          {NAV.map((n) => (
            <Chip key={n.path} label={n.label} selected={current === n.path} onPress={() => router.replace(n.path)} />
          ))}
        </ChipRow>
      </View>
      <View style={{ flex: 1 }}>
        <Slot />
      </View>
    </View>
  );
}

export default function AdminLayout() {
  return (
    <AdminProvider>
      <Shell />
    </AdminProvider>
  );
}
