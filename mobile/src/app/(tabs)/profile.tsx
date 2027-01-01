import Constants from 'expo-constants';
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { useNotifications } from '@/lib/notifications';
import type { BadgeStatus } from '@shared/types/engagement';
import { Avatar, Badge, Card, ConfirmSheet, ListRow, Screen, Text } from '@/components/ui';

export default function ProfileScreen() {
  const { user, sessions, plans, personalRecords, signOut, refreshUser } = useApp();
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
  const badgeSub = badgeCounts ? `Challenges, leaderboard and ${badgeCounts.earned} of ${badgeCounts.total} badges` : 'Challenges, badges and leaderboard';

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
        <Text v="small" tone="muted">{sessions.length} {sessions.length === 1 ? 'workout' : 'workouts'} · {plans.length} {plans.length === 1 ? 'plan' : 'plans'} · {personalRecords.length} {personalRecords.length === 1 ? 'record' : 'records'}</Text>
      </Card>

      <Card>
        <ListRow icon="barbell-outline" title="Exercises" subtitle="Library with demos, and videos" onPress={() => router.navigate('/library')} />
        <ListRow icon="sparkles-outline" title="AI Coach" subtitle="Ask about your training or food" onPress={() => router.push('/coach')} />
        <ListRow icon="trophy-outline" title="Community" subtitle={badgeSub} onPress={() => router.push('/community')} />
      </Card>

      <Card>
        <ListRow icon="person-outline" title="Account" subtitle="Profile, body and training details" onPress={() => router.push('/account')} />
        <ListRow icon="options-outline" title="Preferences" subtitle="Units, rest timer and appearance" onPress={() => router.push('/preferences')} />
        <ListRow icon="notifications-outline" title="Notifications" subtitle={unreadCount > 0 ? `${unreadCount} unread, settings and reminders` : 'Inbox, settings and reminders'} onPress={() => router.push('/notifications')} />
        <ListRow icon="card-outline" title="Subscription" subtitle={isPro ? 'REPWISE Pro active' : 'Free plan'} onPress={() => router.push('/subscription')} />
        <ListRow icon="key-outline" title="Sign-in and security" subtitle="Password and signed-in devices" onPress={() => router.push('/security')} />
        <ListRow icon="lock-closed-outline" title="Privacy and data" subtitle="Export your data, delete your account, policies" onPress={() => router.push('/privacy-data')} />
        {user?.canAccessAdmin ? (
          <ListRow icon="shield-checkmark-outline" title="Admin Studio" subtitle="Manage content, programs and platform settings" onPress={() => router.push('/admin')} />
        ) : null}
        <ListRow icon="log-out-outline" title="Sign out" destructive onPress={() => setConfirmOut(true)} />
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
