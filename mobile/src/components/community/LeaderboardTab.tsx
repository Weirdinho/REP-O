import React, { useCallback, useEffect, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Card, EmptyState, ErrorBanner, Segmented, Text, SkeletonRows } from '@/components/ui';
import { SHARED_NOTE, fmtDay, num, type RefreshRef } from './common';
import { LeaderboardRowView, ProfileForm } from './LeaderboardParts';
import type { FriendRow, LeaderboardBoard, LeaderboardCohort, LeaderboardPeriod, LeaderboardProfile, LeaderboardResponse, LeaderboardScope } from '@shared/types/engagement';

export const LeaderboardTab: React.FC<{ refreshRef: RefreshRef }> = ({ refreshRef }) => {
  const t = useTheme();
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('community');
  const [kind, setKind] = useState<LeaderboardBoard>('xp');
  const [cohort, setCohort] = useState<LeaderboardCohort>('level');
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<LeaderboardProfile | null>(null);
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [showScoring, setShowScoring] = useState(false);

  const loadBoard = useCallback(async () => {
    setError(null);
    try { setBoard(await api<LeaderboardResponse>(`/api/leaderboard?period=${period}&scope=${scope}&board=${kind}&cohort=${cohort}`)); }
    catch (e) { setError(errorMessage(e, 'Could not load the leaderboard.')); }
  }, [period, scope, kind, cohort]);
  const loadMeta = useCallback(async () => {
    await Promise.all([
      api<{ profile: LeaderboardProfile }>('/api/leaderboard/profile').then((r) => setProfile(r.profile)).catch(() => {}),
      api<{ friends: FriendRow[] }>('/api/leaderboard/friends').then((r) => setFriends(r.friends)).catch(() => setFriends([])),
    ]);
  }, []);
  useEffect(() => { setBoard(lastAnswer(`/api/leaderboard?period=${period}&scope=${scope}&board=${kind}&cohort=${cohort}`)); void loadBoard(); }, [loadBoard]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void loadMeta(); }, [loadMeta]);
  useEffect(() => {
    refreshRef.current = async () => { await Promise.all([loadBoard(), loadMeta()]); };
    return () => { refreshRef.current = null; };
  }, [loadBoard, loadMeta, refreshRef]);

  const unit = kind === 'xp' ? 'XP' : 'pts';
  const inRows = board?.rows.some((r) => r.isMe) ?? false;

  return (
    <View style={{ gap: 14 }}>
      {profile && !profile.optedIn ? (
        <Card>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <Ionicons name="shield-checkmark-outline" size={22} color={t.muted} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text v="heading">Join the leaderboard</Text>
              <Text v="small" tone="muted">You are not on the leaderboard and nobody can see you. {SHARED_NOTE}</Text>
            </View>
          </View>
          <ProfileForm profile={profile} joining onSaved={(p) => { setProfile(p); void loadBoard(); void loadMeta(); }} />
        </Card>
      ) : null}

      <Segmented options={[{ value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }]} value={period} onChange={(v) => setPeriod(v as LeaderboardPeriod)} />
      <Segmented options={[{ value: 'xp', label: 'XP' }, { value: 'consistency', label: 'Consistency' }]} value={kind} onChange={(v) => setKind(v as LeaderboardBoard)} />
      {kind === 'xp' && scope === 'community' ? <Segmented options={[{ value: 'level', label: 'My level' }, { value: 'all', label: 'Everyone' }]} value={cohort} onChange={(v) => setCohort(v as LeaderboardCohort)} /> : null}
      <Segmented options={[{ value: 'community', label: 'Community' }, { value: 'friends', label: 'Friends' }]} value={scope} onChange={(v) => setScope(v as LeaderboardScope)} />

      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadBoard()} />
      ) : !board ? (
        <SkeletonRows rows={6} label="Loading leaderboard" />
      ) : (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text v="small" tone="muted">{board.cohortLabel ? `${board.cohortLabel} · ` : ''}{fmtDay(board.startDate)} – {fmtDay(board.endDate)}</Text>
            <Text v="small" tone="muted" accessibilityLiveRegion="polite">{num(board.totalRanked, 0)} {board.totalRanked === 1 ? 'person' : 'people'} ranked</Text>
          </View>
          {board.rows.length === 0 ? (
            <EmptyState
              icon="podium-outline"
              title={scope === 'friends' ? (friends && friends.length === 0 ? 'No friends yet' : 'No points from friends yet') : 'Nobody has joined yet'}
              body={scope === 'friends'
                ? friends && friends.length === 0
                  ? 'Add friends by handle in your leaderboard profile to compare with them.'
                  : 'None of your friends have earned points in this period yet.'
                : 'Nobody has joined the leaderboard yet.'}
              action={scope === 'friends' && friends && friends.length === 0 ? { label: 'Add friends', onPress: () => router.push('/community/leaderboard-settings') } : undefined}
            />
          ) : (
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }} >
              {board.rows.map((r, i) => <LeaderboardRowView unit={unit} key={`${r.rank}-${r.handle ?? r.displayName}-${i}`} r={r} last={i === board.rows.length - 1} />)}
            </Card>
          )}
          {board.me && !inRows ? (
            <View style={{ gap: 6 }}>
              <Text v="label" tone="muted" style={{ paddingHorizontal: 4 }}>Your position</Text>
              <Card style={{ padding: 0, overflow: 'hidden' }}><LeaderboardRowView unit={unit} r={board.me} last /></Card>
            </View>
          ) : null}
          {profile?.optedIn && !board.me ? <Text v="small" tone="muted">You are on the leaderboard but have no points in this period yet.</Text> : null}

          <Card>
            <Button title={showScoring ? 'Hide how scoring works' : 'How scoring works'} variant="ghost" small icon={showScoring ? 'chevron-up' : 'chevron-down'} onPress={() => setShowScoring((s) => !s)} />
            {showScoring ? board.scoring.map((s) => (
              <View key={s} style={{ flexDirection: 'row', gap: 8 }}>
                <Text v="small" tone="muted">•</Text>
                <Text v="small" tone="muted" style={{ flex: 1 }}>{s}</Text>
              </View>
            )) : null}
          </Card>
        </View>
      )}

      <Card onPress={() => router.push('/community/leaderboard-settings')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="person-circle-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Leaderboard profile & friends</Text>
            <Text v="small" tone="muted">{profile ? (profile.optedIn ? `Visible as ${profile.displayName}${profile.handle ? ` (@${profile.handle})` : ''}` : 'Private: not on the leaderboard') : 'Manage what you share and who you follow'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </View>
      </Card>
    </View>
  );
};
