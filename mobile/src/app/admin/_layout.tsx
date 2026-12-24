import React, { useState } from 'react';
import { View } from 'react-native';
import { Slot, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdminProvider, useAdmin } from '@/components/admin/AdminContext';
import { BrandMark, Button, Card, Chip, ChipRow, Field, IconButton, Icon, Loading, Screen, Segmented, Text, ErrorBanner } from '@/components/ui';
import { errorMessage } from '@/lib/api';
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

function Gate() {
  const { needsClaim, signIn, loadError } = useAdmin();
  const { notify } = useApp();
  const router = useRouter();
  const [passcode, setPasscode] = useState('');
  const [role, setRole] = useState<'admin' | 'content_manager'>('admin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (passcode.length < 8) return setError('Enter a passcode of at least 8 characters.');
    setBusy(true);
    setError(null);
    try {
      await signIn(passcode, role);
      setPasscode('');
      notify(needsClaim ? 'Admin passcode claimed and signed in.' : 'Signed in to REPWISE Admin.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Admin authentication failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard contentStyle={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <BrandMark />
        <Button title="Back to app" variant="ghost" small icon="chevron-back" onPress={() => router.back()} />
      </View>
      <Card style={{ gap: 16, padding: 20 }}>
        <Text v="title">{needsClaim ? 'Claim REPWISE Admin Access' : 'Admin & Content Studio Sign In'}</Text>
        <Text v="small" tone="muted">
          {needsClaim
            ? 'First-run setup: choose an administrator passcode (min. 8 characters).'
            : 'Enter your administrator passcode to unlock dashboard & AI studio.'}
        </Text>
        <ErrorBanner message={error ?? loadError} />
        {!needsClaim && (
          <View style={{ gap: 6 }}>
            <Text v="caption" tone="soft">Session Role</Text>
            <Segmented
              options={[{ value: 'admin', label: 'Administrator' }, { value: 'content_manager', label: 'Content Manager' }]}
              value={role}
              onChange={(v) => setRole(v as typeof role)}
            />
          </View>
        )}
        <Field
          label={needsClaim ? 'Create Admin Passcode' : 'Admin Passcode'}
          value={passcode}
          onChangeText={setPasscode}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Minimum 8 characters"
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        <Button title={needsClaim ? 'Claim Admin & Enter Studio' : 'Unlock Admin Portal'} onPress={submit} loading={busy} />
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
