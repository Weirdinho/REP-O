import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Badge, Button, Card, ChipRow, Chip, EmptyState, ErrorBanner, Field, Loading, ProgressBar, Text, success, tap } from '@/components/ui';
import { CATEGORY_LABEL, CountNote, fmtRange, num, type RefreshRef } from './common';
import type { Challenge } from '@shared/types/engagement';

type Status = 'active' | 'upcoming' | 'ended' | 'mine';
const OPTIONS: Array<{ id: Status; label: string }> = [
  { id: 'active', label: 'Active' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'ended', label: 'Completed' }, { id: 'mine', label: 'Mine' },
];
const EMPTY: Record<Status, string> = {
  active: 'No challenges are running right now.',
  upcoming: 'No upcoming challenges yet.',
  ended: 'No finished challenges yet.',
  mine: 'You have not joined or created any challenges yet.',
};

export const ChallengeCard: React.FC<{ c: Challenge; busy: boolean; onAct: (c: Challenge, a: 'join' | 'leave') => void }> = ({ c, busy, onAct }) => {
  const t = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <Pressable
        onPress={() => { tap(); router.push({ pathname: '/community/challenge/[id]', params: { id: c.id } }); }}
        accessibilityRole="button"
        accessibilityLabel={`${c.name}. Open details`}
        style={({ pressed }) => ({ gap: 10, opacity: pressed ? 0.8 : 1 })}
      >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Badge label={CATEGORY_LABEL[c.category] ?? c.category} tone="muted" />
        {c.kind === 'official' ? <Badge label="Official" tone="muted" /> : null}
        {c.visibility === 'private' ? <Badge label="Private" tone="muted" /> : null}
        {c.me?.completed ? <Badge label="Completed" /> : c.me ? <Badge label="Joined" tone="muted" /> : null}
      </View>
      <View>
        <Text v="heading">{c.name}</Text>
        {c.description ? <Text v="small" tone="muted" numberOfLines={2}>{c.description}</Text> : null}
      </View>
      </Pressable>
      <View style={{ gap: 3 }}>
        <Text v="small" tone="muted">{fmtRange(c.startDate, c.endDate)}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text v="caption">Goal: {num(c.target)} {c.unit}{c.muscleGroup ? ` (${c.muscleGroup})` : ''}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="people-outline" size={13} color={t.muted} />
            <Text v="caption" tone="muted">{num(c.participantCount, 0)} joined</Text>
          </View>
        </View>
      </View>
      {c.me ? (
        <View style={{ gap: 4 }} accessible accessibilityLabel={`Your progress in ${c.name}: ${num(c.me.progress)} of ${num(c.target)} ${c.unit}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text v="caption" tone="muted">Your progress</Text>
            <Text v="caption">{num(c.me.progress)} / {num(c.target)} {c.unit}</Text>
          </View>
          <ProgressBar value={c.me.fraction} />
        </View>
      ) : null}
      {c.status !== 'ended' && (!c.me || !c.me.completed) ? (
        <View style={{ flexDirection: 'row' }}>
          {!c.me ? (
            <Button title="Join" icon="add" small loading={busy} onPress={() => onAct(c, 'join')} />
          ) : (
            <Button title="Leave" small variant="secondary" loading={busy} onPress={() => onAct(c, 'leave')} />
          )}
        </View>
      ) : null}
    </Card>
  );
};

export const ChallengesTab: React.FC<{ refreshRef: RefreshRef }> = ({ refreshRef }) => {
  const t = useTheme();
  const { user, notify } = useApp();
  const isPro = user?.planTier === 'pro';
  const [status, setStatus] = useState<Status>('active');
  const [list, setList] = useState<Challenge[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setList((await api<{ challenges: Challenge[] }>(`/api/challenges?status=${status}`)).challenges); }
    catch (e) { setError(errorMessage(e, 'Could not load challenges.')); }
  }, [status]);
  useEffect(() => { setList(null); void load(); }, [load]);
  useEffect(() => { refreshRef.current = load; return () => { refreshRef.current = null; }; }, [load, refreshRef]);

  const act = async (c: Challenge, path: 'join' | 'leave') => {
    setBusyId(c.id);
    setActionError(null);
    try {
      await api(`/api/challenges/${encodeURIComponent(c.id)}/${path}`, { method: 'POST', body: {} });
      if (path === 'join') { success(); notify(`You joined “${c.name}”.`, 'success'); } else notify(`You left “${c.name}”.`, 'info');
      await load();
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setBusyId(null); }
  };

  const joinByCode = async () => {
    const v = code.trim().toUpperCase();
    if (!v) return;
    setCodeBusy(true);
    setCodeMsg(null);
    try {
      const res = await api<{ challenge: Challenge }>('/api/challenges/join-by-code', { method: 'POST', body: { code: v } });
      success();
      setCodeMsg({ ok: true, text: `You joined “${res.challenge.name}”.` });
      setCode('');
      await load();
    } catch (e) { setCodeMsg({ ok: false, text: errorMessage(e) }); }
    finally { setCodeBusy(false); }
  };

  return (
    <View style={{ gap: 14 }}>
      <ChipRow>
        {OPTIONS.map((o) => <Chip key={o.id} label={o.label} selected={status === o.id} onPress={() => setStatus(o.id)} />)}
      </ChipRow>

      {isPro ? (
        <Button title="Create a challenge" icon="add" variant="secondary" onPress={() => router.push('/community/create')} />
      ) : (
        <Card alt>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <Ionicons name="lock-closed-outline" size={20} color={t.muted} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text v="bodyStrong">Create a challenge</Text><Badge label="Pro" tone="muted" /></View>
              <Text v="small" tone="muted">Joining official and public challenges is free. Hosting your own with a custom goal and invite code needs REPWISE Pro.</Text>
            </View>
          </View>
          <Button title="Upgrade to Pro" small variant="secondary" onPress={() => router.push('/subscription')} />
        </Card>
      )}

      <Card>
        <Text v="bodyStrong">Join with code</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field value={code} onChangeText={(v) => setCode(v.toUpperCase())} maxLength={12} autoCapitalize="characters" autoCorrect={false} placeholder="Invite code" accessibilityLabel="Invite code" returnKeyType="go" onSubmitEditing={() => void joinByCode()} />
          </View>
          <Button title="Join" variant="secondary" loading={codeBusy} disabled={!code.trim()} onPress={() => void joinByCode()} />
        </View>
        {codeMsg ? <Text v="small" tone={codeMsg.ok ? 'accent' : 'danger'} accessibilityLiveRegion="polite">{codeMsg.text}</Text> : null}
      </Card>

      <ErrorBanner message={actionError} />
      {error ? (
        <ErrorBanner message={error} onRetry={() => void load()} />
      ) : list === null ? (
        <View style={{ height: 180 }}><Loading label="Loading challenges…" /></View>
      ) : list.length === 0 ? (
        <EmptyState icon="flag-outline" title={EMPTY[status]} />
      ) : (
        list.map((c) => <ChallengeCard key={c.id} c={c} busy={busyId === c.id} onAct={(x, a) => void act(x, a)} />)
      )}
      <CountNote />
    </View>
  );
};
