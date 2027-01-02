import { totalIn, unitName } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Badge, Button, Card, Chip, ChipRow, ErrorBanner, Header, ProgressBar, Screen, Text, success, SkeletonCards } from '@/components/ui';
import { CopyCode, CountNote, DIFFICULTY_LABEL, UserAvatar, fmtRange, num, timeLeftLabel } from '@/components/community/common';
import type { Challenge, ChallengeParticipantRow, FriendRow } from '@shared/types/engagement';

export default function ChallengeDetailScreen() {
  const t = useTheme();
  const { notify } = useApp();
  const { id } = useLocalSearchParams<{ id: string }>();
  const cid = String(id ?? '');
  const [data, setData] = useState<{ challenge: Challenge; participants: ChallengeParticipantRow[] } | null>(() => lastAnswer(`/api/challenges/${encodeURIComponent(cid)}`));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [friend, setFriend] = useState('');
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api<{ challenge: Challenge; participants: ChallengeParticipantRow[] }>(`/api/challenges/${encodeURIComponent(cid)}`)); }
    catch (e) { setError(errorMessage(e, 'Could not load this challenge.')); }
  }, [cid]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    api<{ friends: FriendRow[] }>('/api/leaderboard/friends').then((r) => setFriends(r.friends)).catch(() => setFriends([]));
  }, []);

  const act = async (path: 'join' | 'leave') => {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/api/challenges/${encodeURIComponent(cid)}/${path}`, { method: 'POST', body: {} });
      if (path === 'join') { success(); notify('You joined the challenge.', 'success'); } else notify('You left the challenge.', 'info');
      await load();
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const invite = async () => {
    if (!friend) return;
    setBusy(true);
    setInviteMsg(null);
    setActionError(null);
    try {
      await api(`/api/challenges/${encodeURIComponent(cid)}/invite`, { method: 'POST', body: { handle: friend } });
      success();
      setInviteMsg(`Invitation sent to @${friend}.`);
      setFriend('');
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  const c = data?.challenge;
  return (
    <Screen edges={['top', 'bottom']} onRefresh={load}>
      <Header title={c?.name ?? 'Challenge'} subtitle={c ? fmtRange(c.startDate, c.endDate) : undefined} onBack={() => router.back()} />
      {error ? (
        <ErrorBanner message={error} onRetry={() => void load()} />
      ) : !data || !c ? (
        <SkeletonCards cards={2} lines={4} label="Loading challenge" />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Badge label={c.status === 'ended' ? 'Ended' : c.status === 'active' ? 'Active' : 'Upcoming'} tone={c.status === 'active' ? 'accent' : 'muted'} />
            <Badge label={DIFFICULTY_LABEL[c.difficulty]} tone="muted" />
            {c.tags.includes('limited') ? <Badge label="Limited time" /> : null}
            <Badge label={c.kind === 'official' ? 'Official' : 'Custom'} tone="muted" />
            <Badge label={c.visibility === 'private' ? 'Private' : 'Public'} tone="muted" />
            {c.me?.completed ? <Badge label="Completed" /> : null}
          </View>
          {c.description ? <Text>{c.description}</Text> : null}

          <Card>
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
              <View style={{ gap: 2 }}><Text v="label" tone="muted">Goal</Text><Text v="bodyStrong">{num(totalIn(c.target, c.unit))} {unitName(c.unit)}{c.muscleGroup ? ` · ${c.muscleGroup}` : ''}</Text></View>
              <View style={{ gap: 2 }}><Text v="label" tone="muted">People joined</Text><Text v="bodyStrong">{num(c.participantCount, 0)}</Text></View>
              <View style={{ gap: 2 }}><Text v="label" tone="muted">Completion reward</Text><Text v="bodyStrong">{c.xp > 0 ? `+${c.xp} XP` : 'Bragging rights'}{c.rewardBadgeName ? ` and the “${c.rewardBadgeName}” badge` : ''}</Text></View>
              <View style={{ gap: 2 }}><Text v="label" tone="muted">Dates</Text><Text v="bodyStrong">{fmtRange(c.startDate, c.endDate)}</Text></View>
              <View style={{ gap: 2 }}><Text v="label" tone="muted">Time</Text><Text v="bodyStrong">{timeLeftLabel(c)}</Text></View>
              {c.communityTotal !== undefined ? <View style={{ gap: 2 }}><Text v="label" tone="muted">Community total</Text><Text v="bodyStrong">{num(totalIn(c.communityTotal, c.unit), 0)} {unitName(c.unit)} together</Text></View> : null}
            </View>
            {c.me ? (
              <View style={{ gap: 6 }} accessible accessibilityLabel={`Your progress: ${num(totalIn(c.me.progress, c.unit))} of ${num(totalIn(c.target, c.unit))} ${unitName(c.unit)}`}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text v="caption">Your progress</Text>
                  <Text v="caption">{num(totalIn(c.me.progress, c.unit))} / {num(totalIn(c.target, c.unit))} {unitName(c.unit)}</Text>
                </View>
                <ProgressBar value={c.me.fraction} />
              </View>
            ) : null}
          </Card>

          <ErrorBanner message={actionError} />
          {c.status !== 'ended' && (c.me ? (!c.me.completed ? <Button title="Leave challenge" variant="secondary" loading={busy} onPress={() => void act('leave')} /> : null) : <Button title="Join challenge" icon="add" loading={busy} onPress={() => void act('join')} />)}

          <CountNote />

          {c.createdByMe && c.visibility === 'private' && c.inviteCode ? (
            <Card>
              <Text v="bodyStrong">Invite code</Text>
              <CopyCode code={c.inviteCode} />
              <Text v="small" tone="muted">Share this code. Anyone with it can join from “Join with code”.</Text>
            </Card>
          ) : null}

          {c.me && c.status !== 'ended' ? (
            <Card>
              <Text v="bodyStrong">Invite a friend</Text>
              {friends.length === 0 ? (
                <>
                  <Text v="small" tone="muted">You are not following anyone yet. Add friends by handle in your leaderboard profile, then invite them here.</Text>
                  <Button title="Add friends" small variant="secondary" onPress={() => router.push('/community/leaderboard-settings')} />
                </>
              ) : (
                <>
                  <ChipRow wrap>
                    {friends.map((f) => <Chip key={f.handle} label={`${f.displayName} (@${f.handle})`} selected={friend === f.handle} onPress={() => setFriend(friend === f.handle ? '' : f.handle)} />)}
                  </ChipRow>
                  <Button title={friend ? `Send invite to @${friend}` : 'Choose a friend'} small variant="secondary" disabled={!friend || busy} onPress={() => void invite()} />
                </>
              )}
              {inviteMsg ? <Text v="small" tone="accent" accessibilityLiveRegion="polite">{inviteMsg}</Text> : null}
            </Card>
          ) : null}

          <View style={{ gap: 6 }}>
            <Text v="heading">Top participants</Text>
            {data.participants.length === 0 ? (
              <Text v="small" tone="muted">Nobody has joined yet.</Text>
            ) : (
              <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
                {data.participants.map((p, i) => (
                  <View
                    key={`${p.rank}-${i}`}
                    accessible
                    accessibilityLabel={`Rank ${p.rank}, ${p.displayName}${p.isMe ? ', you' : ''}, ${num(totalIn(p.progress, c.unit))} ${unitName(c.unit)}${p.completed ? ', completed' : ''}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: p.isMe ? (t.isDark ? 'rgba(183,243,107,0.10)' : 'rgba(183,243,107,0.25)') : 'transparent', borderBottomWidth: i === data.participants.length - 1 ? 0 : 1, borderBottomColor: t.border }}
                  >
                    <Text v="bodyStrong" style={{ width: 24, textAlign: 'center' }}>{p.rank}</Text>
                    <UserAvatar name={p.displayName} url={p.avatarUrl} avatarId={p.avatarId} size={30} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text v="bodyStrong" numberOfLines={1}>{p.displayName}{p.isMe ? ' (you)' : ''}</Text>
                      <ProgressBar value={p.fraction} />
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text v="caption">{num(totalIn(p.progress, c.unit))}</Text>
                      {p.completed ? <Ionicons name="checkmark-circle" size={16} color={t.accentText} /> : null}
                    </View>
                  </View>
                ))}
              </Card>
            )}
          </View>
        </>
      )}
    </Screen>
  );
}
