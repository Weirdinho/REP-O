import Constants from 'expo-constants';
import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { Avatar, Badge, Card, ConfirmSheet, ListRow, Screen, Stat, Text } from '@/components/ui';

export default function ProfileScreen() {
  const { user, theme, toggleTheme, sessions, plans, personalRecords, signOut, refreshUser } = useApp();
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const isPro = user?.planTier === 'pro';

  const doSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      setConfirmOut(false);
    }
  };

  return (
    <Screen onRefresh={async () => { await refreshUser(); }}>
      <Text v="display">Profile</Text>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={user?.profile.name ?? user?.name ?? 'R'} size={56} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text v="heading" numberOfLines={1}>{user?.profile.name || user?.name}</Text>
            <Text v="small" tone="muted" numberOfLines={1}>{user?.email}</Text>
            <Badge label={isPro ? 'REPWISE Pro' : 'Free Plan'} tone={isPro ? 'accent' : 'muted'} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat style={{ flex: 1 }} label="Workouts" value={String(sessions.length)} />
          <Stat style={{ flex: 1 }} label="Plans" value={String(plans.length)} />
          <Stat style={{ flex: 1 }} label="PRs" value={String(personalRecords.length)} />
        </View>
      </Card>

      <Card>
        <ListRow icon="person-outline" title="Account" subtitle="Profile, body & training preferences" onPress={() => router.push('/account')} />
        <ListRow icon="card-outline" title="Subscription" subtitle={isPro ? 'REPWISE Pro active' : 'Free plan · upgrade to Pro'} onPress={() => router.push('/subscription')} />
        <ListRow icon="stats-chart-outline" title="Progress" subtitle="Charts, records and body measurements" onPress={() => router.push('/progress')} />
        <ListRow icon="sparkles-outline" title="AI Coach" subtitle="Ask REPWISE anything about training" onPress={() => router.push('/coach')} />
        <ListRow icon="flask-outline" title="Supplements & performance drugs (education)" subtitle="Evidence-based facts and risks" onPress={() => router.push('/learn')} />
        {user?.canAccessAdmin ? (
          <ListRow icon="shield-checkmark-outline" title="Admin Studio" subtitle="Manage content, programs and platform settings" onPress={() => router.push('/admin')} />
        ) : null}
      </Card>

      <Card>
        <ListRow
          icon={theme === 'dark' ? 'sunny-outline' : 'moon-outline'}
          title="Appearance"
          subtitle={theme === 'dark' ? 'Dark · tap for Light' : 'Light · tap for Dark'}
          onPress={toggleTheme}
        />
        <ListRow icon="log-out-outline" title="Sign Out" destructive onPress={() => setConfirmOut(true)} />
      </Card>

      <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>
        REPWISE {Constants.expoConfig?.version ?? '1.0.0'} · build anim-5
      </Text>

      <ConfirmSheet
        visible={confirmOut}
        title="Sign out?"
        body="You can sign back in any time. Your workouts and plans are saved to your account."
        confirmLabel="Sign Out"
        destructive
        loading={signingOut}
        onConfirm={doSignOut}
        onClose={() => setConfirmOut(false)}
      />
    </Screen>
  );
}
