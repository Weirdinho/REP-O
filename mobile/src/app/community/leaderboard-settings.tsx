import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Card, ConfirmSheet, ErrorBanner, Header, Screen, Text, SkeletonCards } from '@/components/ui';
import { FriendsPanel, ProfileForm } from '@/components/community/LeaderboardParts';
import { SHARED_NOTE } from '@/components/community/common';
import type { FriendRow, LeaderboardProfile } from '@shared/types/engagement';

export default function LeaderboardSettingsScreen() {
  const t = useTheme();
  const { notify } = useApp();
  const [profile, setProfile] = useState<LeaderboardProfile | null>(null);
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const loadFriends = useCallback(() => {
    api<{ friends: FriendRow[] }>('/api/leaderboard/friends').then((r) => setFriends(r.friends)).catch(() => setFriends([]));
  }, []);
  const load = useCallback(async () => {
    setError(null);
    try { setProfile((await api<{ profile: LeaderboardProfile }>('/api/leaderboard/profile')).profile); }
    catch (e) { setError(errorMessage(e, 'Could not load your leaderboard profile.')); }
    loadFriends();
  }, [loadFriends]);
  useEffect(() => { void load(); }, [load]);

  const leave = async () => {
    setLeaving(true);
    try {
      const res = await api<{ profile: LeaderboardProfile }>('/api/leaderboard/profile', { method: 'PUT', body: { optedIn: false } });
      setProfile(res.profile);
      setConfirmLeave(false);
      notify('You left the leaderboard. You are no longer visible.', 'info');
    } catch (e) { notify(errorMessage(e, 'Could not leave the leaderboard.'), 'error'); }
    finally { setLeaving(false); }
  };

  return (
    <Screen keyboard edges={['top', 'bottom']} onRefresh={load}>
      <Header title="Leaderboard profile" onBack={() => router.back()} />
      {error ? (
        <ErrorBanner message={error} onRetry={() => void load()} />
      ) : !profile ? (
        <SkeletonCards cards={2} lines={3} label="Loading your profile" />
      ) : (
        <>
          <Card alt>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Ionicons name="shield-checkmark-outline" size={20} color={t.muted} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text v="bodyStrong">{profile.optedIn ? 'You are visible on the leaderboard' : 'You are private'}</Text>
                <Text v="small" tone="muted">
                  {profile.optedIn
                    ? 'Shared with other leaderboard members: display name, optional handle, optional avatar and points. Never workout details.'
                    : `Nobody can see you on any board. ${SHARED_NOTE}`}
                </Text>
              </View>
            </View>
          </Card>

          <Card>
            <Text v="heading">{profile.optedIn ? 'Your profile' : 'Join the leaderboard'}</Text>
            <ProfileForm key={profile.optedIn ? 'in' : 'out'} profile={profile} joining={!profile.optedIn} onSaved={(p) => { setProfile(p); loadFriends(); }} />
          </Card>

          <FriendsPanel friends={friends} onChange={loadFriends} />

          {profile.optedIn ? (
            <Card>
              <Button title="Leave the leaderboard" variant="danger" onPress={() => setConfirmLeave(true)} />
              <Text v="small" tone="muted">You disappear from every board straight away. You can rejoin later.</Text>
            </Card>
          ) : null}
        </>
      )}
      <ConfirmSheet
        visible={confirmLeave}
        title="Leave the leaderboard?"
        body="You will disappear from every board straight away. You can rejoin any time."
        confirmLabel="Leave"
        destructive
        loading={leaving}
        onConfirm={() => void leave()}
        onClose={() => setConfirmLeave(false)}
      />
    </Screen>
  );
}
