import Constants from 'expo-constants';
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { useNotifications } from '@/lib/notifications';
import type { BadgeStatus } from '@shared/types/engagement';
import { Avatar, Badge, Card, ConfirmSheet, ListRow, Screen, Stat, Text } from '@/components/ui';

export default function ProfileScreen() {
  const { user, theme, toggleTheme, sessions, plans, personalRecords, signOut, refreshUser } = useApp();
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const isPro = user?.planTier === 'pro';
  const { unreadCount } = useNotifications();
  const [badgeCounts, setBadgeCounts] = useState<{ earned: number; total: number } | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    api<{ badges: BadgeStatus[]; unlockedCount: number }>('/api/badges')
      .then((r) => { if (live) setBadgeCounts({ earned: r.unlockedCount, total: r.badges.length }); })
      .catch(() => {});
    return () => { live = false; };
  }, []));
  const badgeSub = badgeCounts ? `${badgeCounts.earned} of ${badgeCounts.total} earned` : 'Milestones you have unlocked';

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
      <Text v="display">More</Text>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={user?.profile.name ?? user?.name ?? 'R'} avatarId={user?.profile.avatarId} seed={user?.id ?? ''} size={56} />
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
        <ListRow icon="stats-chart-outline" title="Progress" subtitle="Charts, records, body measurements and weekly review" onPress={() => router.push('/progress')} />
        <ListRow icon="sparkles-outline" title="AI Coach" subtitle="Ask REPWISE anything about training" onPress={() => router.push('/coach')} />
        <ListRow icon="play-circle-outline" title="Explore" subtitle="Videos, guides and programmes" onPress={() => router.push('/explore')} />
        <ListRow icon="heart-outline" title="Cardio" subtitle="Runs, rides and other cardio" onPress={() => router.push('/cardio')} />
        <ListRow icon="trophy-outline" title="Community" subtitle="Challenges, leaderboards and friends" onPress={() => router.push('/community')} />
      </Card>

      <Card>
        <ListRow icon="person-outline" title="Account" subtitle="Profile, body & training preferences" onPress={() => router.push('/account')} />
        <ListRow icon="options-outline" title="Preferences" subtitle="Units, rest timer and appearance" onPress={() => router.push('/preferences')} />
        <ListRow icon="key-outline" title="Sign-in and security" subtitle="Password and signed-in devices" onPress={() => router.push('/security')} />
        <ListRow icon="card-outline" title="Subscription" subtitle={isPro ? 'REPWISE Pro active' : 'Free plan · upgrade to Pro'} onPress={() => router.push('/subscription')} />
        <ListRow icon="ribbon-outline" title="Badges" subtitle={badgeSub} onPress={() => router.push({ pathname: '/community', params: { section: 'badges' } })} />
        <ListRow icon="notifications-outline" title="Notifications" subtitle={unreadCount > 0 ? `${unreadCount} unread · settings and reminders` : 'Inbox, settings and reminders'} onPress={() => router.push('/notifications')} />
        <ListRow icon="podium-outline" title="Leaderboard profile" subtitle="Choose what you share and who you follow" onPress={() => router.push('/community/leaderboard-settings')} />
        <ListRow icon="lock-closed-outline" title="Privacy and data" subtitle="Export your data, delete your account, policies" onPress={() => router.push('/privacy-data')} />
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
        REPWISE {Constants.expoConfig?.version ?? '1.0.0'} · build anim-6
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
