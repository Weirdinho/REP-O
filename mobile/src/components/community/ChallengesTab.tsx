import { totalIn, unitName } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Badge, Button, Card, ChipRow, Chip, EmptyState, ErrorBanner, Field, ProgressBar, Text, success, tap, SkeletonCards } from '@/components/ui';
import { DuelsPanel } from './DuelsPanel';
import { CATEGORY_LABEL, CountNote, DIFFICULTY_LABEL, PERIOD_LABEL, fmtRange, num, timeLeftLabel, type RefreshRef } from './common';
import type { Challenge, ChallengeDifficulty, RecommendedChallenge } from '@shared/types/engagement';
import { openPro } from '@/lib/pro';

type View_ = 'foryou' | 'friends' | 'browse' | 'upcoming' | 'completed';
type Kind = 'all' | 'day' | 'week' | 'month' | 'strength' | 'consistency' | 'event';
const VIEWS: Array<{ id: View_; label: string }> = [{ id: 'foryou', label: 'For you' }, { id: 'friends', label: 'Friends' }, { id: 'browse', label: 'Browse' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'completed', label: 'Completed' }];
const KINDS: Array<{ id: Kind; label: string }> = [{ id: 'all', label: 'All' }, { id: 'day', label: 'Daily' }, { id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }, { id: 'strength', label: 'Strength' }, { id: 'consistency', label: 'Consistency' }, { id: 'event', label: 'Special' }];
const DIFFS: Array<{ id: 'all' | ChallengeDifficulty; label: string }> = [{ id: 'all', label: 'Any level' }, { id: 'beginner', label: 'Beginner' }, { id: 'intermediate', label: 'Intermediate' }, { id: 'advanced', label: 'Advanced' }];
const matchesKind = (c: Challenge, k: Kind) => (k === 'all' ? true : k === 'strength' ? c.category === 'strength' || c.category === 'volume' : k === 'consistency' ? c.category === 'consistency' : c.period === k);

export const ChallengeCard: React.FC<{ c: Challenge; busy: boolean; reason?: string; onAct: (c: Challenge, a: 'join' | 'leave') => void }> = ({ c, busy, reason, onAct }) => {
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
        <Badge label={DIFFICULTY_LABEL[c.difficulty]} tone="muted" />
        <Badge label={PERIOD_LABEL[c.period]} tone="muted" />
        {c.tags.includes('limited') ? <Badge label="Limited time" /> : null}
        {c.tags.includes('community') ? <Badge label="Community" tone="muted" /> : null}
        {c.tags.includes('comeback') ? <Badge label="Gentle restart" tone="muted" /> : null}
        {c.kind === 'official' && c.period === 'custom' ? <Badge label="Official" tone="muted" /> : null}
        {c.visibility === 'private' ? <Badge label="Private" tone="muted" /> : null}
        {c.me?.completed ? <Badge label="Completed" /> : c.me ? <Badge label="Joined" tone="muted" /> : null}
      </View>
      {reason ? <Text v="small" tone="accent">{reason}</Text> : null}
      <View>
        <Text v="heading">{c.name}</Text>
        {c.description ? <Text v="small" tone="muted" numberOfLines={2}>{c.description}</Text> : null}
      </View>
      </Pressable>
      <View style={{ gap: 3 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text v="small" tone="muted">{c.period === 'day' ? timeLeftLabel(c) : `${timeLeftLabel(c)} · ${fmtRange(c.startDate, c.endDate)}`}</Text>
          <Text v="caption" tone="accent">{c.xp > 0 ? `+${c.xp} XP` : ''}</Text>
        </View>
        {c.rewardBadgeName ? <Text v="caption" tone="muted">Earn the “{c.rewardBadgeName}” badge</Text> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text v="caption">Goal: {num(totalIn(c.target, c.unit))} {unitName(c.unit)}{c.muscleGroup ? ` (${c.muscleGroup})` : ''}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="people-outline" size={13} color={t.muted} />
            <Text v="caption" tone="muted">{num(c.participantCount, 0)} joined</Text>
          </View>
        </View>
      </View>
      {c.me ? (
        <View style={{ gap: 4 }} accessible accessibilityLabel={`Your progress in ${c.name}: ${num(totalIn(c.me.progress, c.unit))} of ${num(totalIn(c.target, c.unit))} ${unitName(c.unit)}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text v="caption" tone="muted">Your progress</Text>
            <Text v="caption">{num(totalIn(c.me.progress, c.unit))} / {num(totalIn(c.target, c.unit))} {unitName(c.unit)}</Text>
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

export const ChallengesTab: React.FC<{ refreshRef: RefreshRef; focusFriends?: number }> = ({ refreshRef, focusFriends }) => {
  const t = useTheme();
  const { user, notify } = useApp();
  const isPro = user?.planTier === 'pro';
  const [view, setView] = useState<View_>(focusFriends ? 'friends' : 'foryou');
  useEffect(() => { if (focusFriends) setView('friends'); }, [focusFriends]);
  const [kind, setKind] = useState<Kind>('all');
  const [diff, setDiff] = useState<'all' | ChallengeDifficulty>('all');
  const [active, setActive] = useState<Challenge[] | null>(() => lastAnswer<{ challenges: Challenge[] }>('/api/challenges?status=active')?.challenges ?? null);
  const [upcoming, setUpcoming] = useState<Challenge[]>([]);
  const [mine, setMine] = useState<Challenge[]>([]);
  const [recs, setRecs] = useState<RecommendedChallenge[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, u, m, r] = await Promise.all([
        api<{ challenges: Challenge[] }>('/api/challenges?status=active'),
        api<{ challenges: Challenge[] }>('/api/challenges?status=upcoming'),
        api<{ challenges: Challenge[] }>('/api/challenges?status=mine'),
        api<{ recommended: RecommendedChallenge[] }>('/api/challenges/recommended').catch(() => ({ recommended: [] as RecommendedChallenge[] })),
      ]);
      setActive(a.challenges); setUpcoming(u.challenges); setMine(m.challenges); setRecs(r.recommended);
    } catch (e) { setError(errorMessage(e, 'Could not load challenges.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { refreshRef.current = load; return () => { refreshRef.current = null; }; }, [load, refreshRef]);

  const mineActive = useMemo(() => mine.filter((c) => c.me && !c.me.completed && c.status === 'active' && c.period !== 'day'), [mine]);
  const todays = useMemo(() => (active ?? []).filter((c) => c.period === 'day'), [active]);
  const completed = useMemo(() => mine.filter((c) => c.me?.completed || (c.me && c.status === 'ended')), [mine]);
  const browse = useMemo(() => (active ?? []).filter((c) => !c.me && matchesKind(c, kind) && (diff === 'all' || c.difficulty === diff)), [active, kind, diff]);
  const soon = useMemo(() => upcoming.filter((c) => matchesKind(c, kind) && (diff === 'all' || c.difficulty === diff)), [upcoming, kind, diff]);
  const list = (items: Challenge[], reasons?: Map<string, string>) => items.map((c) => <ChallengeCard key={c.id} c={c} busy={busyId === c.id} reason={reasons?.get(c.id)} onAct={(x, a) => void act(x, a)} />);
  const section = (title: string, hint: string | null, body: React.ReactNode) => (
    <View style={{ gap: 10 }}><View><Text v="heading" accessibilityRole="header">{title}</Text>{hint ? <Text v="small" tone="muted">{hint}</Text> : null}</View>{body}</View>
  );
  const filters = (
    <View style={{ gap: 8 }}>
      <ChipRow>{KINDS.map((k) => <Chip key={k.id} label={k.label} selected={kind === k.id} onPress={() => setKind(k.id)} />)}</ChipRow>
      <ChipRow>{DIFFS.map((k) => <Chip key={k.id} label={k.label} selected={diff === k.id} onPress={() => setDiff(k.id)} />)}</ChipRow>
    </View>
  );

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
        {VIEWS.map((o) => <Chip key={o.id} label={o.label} selected={view === o.id} onPress={() => setView(o.id)} />)}
      </ChipRow>
      <ErrorBanner message={actionError} />
      {view === 'friends' ? (
        <DuelsPanel reloadKey={focusFriends} />
      ) : error ? (
        <ErrorBanner message={error} onRetry={() => void load()} />
      ) : active === null ? (
        <SkeletonCards cards={3} lines={3} label="Loading challenges" />
      ) : view === 'foryou' ? (
        <View style={{ gap: 18 }}>
          {recs.length > 0 ? section('Picked for you', 'Based on your goal, how often you train and what you have done lately.', list(recs.map((r) => r.challenge), new Map(recs.map((r) => [r.challenge.id, r.reason])))) : null}
          {section('Today', 'Three small ones, new every day. Skip any you like; rest days are fine.', todays.length ? list(todays) : <Text v="small" tone="muted">No daily challenges are running right now.</Text>)}
          {section('In progress', null, mineActive.length ? list(mineActive) : <Text v="small" tone="muted">You are not working on a challenge yet. Join one from Picked for you or Browse.</Text>)}
        </View>
      ) : view === 'browse' ? (
        <View style={{ gap: 12 }}>{filters}{browse.length ? list(browse) : <EmptyState icon="flag-outline" title="Nothing matches those filters" body="Challenges you have joined are under For you." />}</View>
      ) : view === 'upcoming' ? (
        <View style={{ gap: 12 }}>{filters}{soon.length ? list(soon) : <EmptyState icon="flag-outline" title="No upcoming challenges match" />}</View>
      ) : completed.length ? <View style={{ gap: 12 }}>{list(completed)}</View> : <EmptyState icon="trophy-outline" title="Nothing finished yet" body="Challenges you finish will be collected here." />}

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
          <Button title="See what Pro adds" small variant="secondary" onPress={() => openPro('custom_challenges')} />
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

      <CountNote />
    </View>
  );
};
