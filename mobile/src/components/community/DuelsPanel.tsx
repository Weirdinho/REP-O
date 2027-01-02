import React, { useCallback, useEffect, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { Pressable, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, Chip, ChipRow, EmptyState, ErrorBanner, Loading, ProgressBar, Sheet, Text, success, tap, SkeletonCard } from '@/components/ui';
import { UserAvatar, fmtRange } from './common';
import { DUEL_DEFAULT_DAYS, DUEL_FORMATS, DUEL_FORMAT_BY_ID, DUEL_INVITE_DAYS, DUEL_MAX_DAYS, DUEL_MIN_DAYS, type DuelFormat } from '@shared/data/duelFormats';
import type { DuelOut, DuelScoreOut, DuelsResponse, FriendRow } from '@shared/types/engagement';

const ScoreRow: React.FC<{ name: string; s: DuelScoreOut; unit: string; max: number; lead: boolean }> = ({ name, s, unit, max, lead }) => (
  <View style={{ gap: 4 }} accessible accessibilityLabel={`${name}: ${s.score} ${unit}${lead ? ', ahead' : ''}. ${s.detail}`}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text v="bodyStrong" style={{ fontSize: 13 }}>{name}{lead ? '  · ahead' : ''}</Text>
      <Text v="bodyStrong" style={{ fontSize: 13 }}>{s.score} <Text v="caption" tone="muted">{unit}</Text></Text>
    </View>
    <ProgressBar value={Math.min(1, s.score / max)} />
    {s.detail ? <Text v="caption" tone="muted">{s.detail}</Text> : null}
  </View>
);

const DuelCard: React.FC<{ d: DuelOut; busy: boolean; onAct: (d: DuelOut, a: 'accept' | 'decline' | 'cancel') => void }> = ({ d, busy, onAct }) => {
  const f = DUEL_FORMAT_BY_ID.get(d.format)!;
  const max = f.max ?? Math.max(d.days, d.live?.me.score ?? 0, d.live?.opponent.score ?? 0, d.result?.me.score ?? 0, d.result?.opponent.score ?? 0, 1);
  const r = d.result;
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Badge label={f.name} />
        <Badge label={`${d.days} days`} tone="muted" />
        {d.status === 'active' && d.daysLeft !== undefined ? <Badge label={d.daysLeft <= 1 ? 'Last day' : `${d.daysLeft} days left`} tone="muted" /> : null}
        {['declined', 'cancelled', 'expired'].includes(d.status) ? <Badge label={d.status[0].toUpperCase() + d.status.slice(1)} tone="muted" /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <UserAvatar name={d.opponent.displayName} url={d.opponent.avatarUrl} avatarId={d.opponent.avatarId} size={36} />
        <View style={{ flex: 1 }}>
          <Text v="heading" numberOfLines={1}>{d.role === 'opponent' && d.status === 'pending' ? `${d.opponent.displayName} challenged you` : `You vs ${d.opponent.displayName}`}</Text>
          <Text v="small" tone="muted">{f.tagline}{d.startDate ? ` · ${fmtRange(d.startDate, d.endDate!)}` : ''}</Text>
        </View>
      </View>
      {d.status === 'pending' ? (
        <View style={{ gap: 4 }}>
          <Text v="small"><Text v="bodyStrong" style={{ fontSize: 13 }}>How it is scored. </Text>{f.scoring}</Text>
          <Text v="small"><Text v="bodyStrong" style={{ fontSize: 13 }}>Why it is fair. </Text>{f.fairness}</Text>
          <Text v="caption" tone="muted">It starts when accepted, and only workouts saved after that count.{d.role === 'challenger' ? ` The invitation lasts ${DUEL_INVITE_DAYS} days.` : ''}</Text>
        </View>
      ) : null}
      {d.status === 'active' && d.live ? (
        <View style={{ gap: 10 }}>
          <ScoreRow name="You" s={d.live.me} unit={f.unit} max={max} lead={d.live.leader === 'me'} />
          <ScoreRow name={d.opponent.displayName} s={d.live.opponent} unit={f.unit} max={max} lead={d.live.leader === 'opponent'} />
          {d.live.leader === 'tied' ? <Text v="caption" tone="muted">Level right now.</Text> : null}
          <Text v="caption" tone="muted">{f.scoring} Only real workouts saved by REPWISE during the challenge count. Scores within half a point are a draw.</Text>
        </View>
      ) : null}
      {d.status === 'completed' && r ? (
        <View style={{ gap: 10 }}>
          <Text v="heading" accessibilityLiveRegion="polite">{r.reason === 'win' ? (r.winner === 'me' ? 'You won' : `${d.opponent.displayName} won`) : r.reason === 'draw' ? 'A draw' : 'No one trained, so no result'}</Text>
          <ScoreRow name="You" s={r.me} unit={f.unit} max={max} lead={r.winner === 'me'} />
          <ScoreRow name={d.opponent.displayName} s={r.opponent} unit={f.unit} max={max} lead={r.winner === 'opponent'} />
          <Text v="caption" tone="muted">{r.xp > 0 ? `+${r.xp} XP for finishing. Winning pays nothing extra.` : 'No XP this time: it needs at least 2 real workouts from you inside the challenge.'}</Text>
        </View>
      ) : null}
      {d.status === 'pending' ? (
        d.role === 'opponent' ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Accept" icon="checkmark" loading={busy} onPress={() => onAct(d, 'accept')} style={{ flex: 1 }} />
            <Button title="Decline" variant="secondary" disabled={busy} onPress={() => onAct(d, 'decline')} style={{ flex: 1 }} />
          </View>
        ) : <Button title="Cancel invitation" variant="secondary" loading={busy} onPress={() => onAct(d, 'cancel')} />
      ) : null}
    </Card>
  );
};

const NewDuelSheet: React.FC<{ visible: boolean; onClose: () => void; onCreated: () => void }> = ({ visible, onClose, onCreated }) => {
  const t = useTheme();
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [handle, setHandle] = useState('');
  const [format, setFormat] = useState<DuelFormat>('workouts');
  const [days, setDays] = useState(DUEL_DEFAULT_DAYS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    setError(null);
    api<{ friends: FriendRow[] }>('/api/leaderboard/friends').then((r) => { setFriends(r.friends); if (r.friends[0]) setHandle((h) => h || r.friends[0].handle); }).catch((e) => setError(errorMessage(e)));
  }, [visible]);
  const f = DUEL_FORMAT_BY_ID.get(format)!;
  const send = async () => {
    setBusy(true); setError(null);
    try { await api('/api/duels', { method: 'POST', body: { handle, format, days } }); success(); onCreated(); onClose(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Challenge a friend">
      {friends === null && !error ? <Loading label="Loading friends…" /> : friends && friends.length === 0 ? (
        <Text tone="muted">You have no friends yet. Opt in to the leaderboard and add a friend by handle, then come back.</Text>
      ) : (
        <>
          <Text v="label" tone="muted">FRIEND</Text>
          <ChipRow>{friends?.map((x) => <Chip key={x.handle} label={x.displayName} selected={handle === x.handle} onPress={() => setHandle(x.handle)} />)}</ChipRow>
          <Text v="label" tone="muted">FORMAT</Text>
          {DUEL_FORMATS.map((x) => (
            <Pressable key={x.id} onPress={() => { tap(); setFormat(x.id); }} accessibilityRole="radio" accessibilityState={{ selected: format === x.id }} accessibilityLabel={`${x.name}. ${x.tagline}`}
              style={{ padding: 12, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: format === x.id ? t.accent : t.border, backgroundColor: format === x.id ? t.surfaceAlt : 'transparent' }}>
              <Text v="bodyStrong">{x.name}</Text><Text v="small" tone="muted">{x.tagline}</Text>
            </Pressable>
          ))}
          <Card alt><Text v="small"><Text v="bodyStrong" style={{ fontSize: 13 }}>Scoring. </Text>{f.scoring}</Text><Text v="small"><Text v="bodyStrong" style={{ fontSize: 13 }}>Fair because. </Text>{f.fairness}</Text><Text v="small"><Text v="bodyStrong" style={{ fontSize: 13 }}>Needs. </Text>{f.requires}</Text></Card>
          <Text v="label" tone="muted">LENGTH: {days} DAYS</Text>
          <ChipRow>{[3, 5, 7, 14, 21, DUEL_MAX_DAYS].filter((n) => n >= DUEL_MIN_DAYS).map((n) => <Chip key={n} label={`${n} days`} selected={days === n} onPress={() => setDays(n)} />)}</ChipRow>
          <Text v="caption" tone="muted">Your friend sees the rules and chooses whether to accept. Only workout scores are shared with them. Finishing with at least 2 real workouts pays 20 XP; winning pays nothing extra.</Text>
        </>
      )}
      <ErrorBanner message={error} />
      <Button title="Send challenge" icon="paper-plane-outline" loading={busy} disabled={!handle} onPress={() => void send()} />
    </Sheet>
  );
};

export const DuelsPanel: React.FC<{ reloadKey?: number }> = ({ reloadKey }) => {
  const [data, setData] = useState<DuelsResponse | null>(() => lastAnswer('/api/duels'));
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => { setError(null); try { setData(await api<DuelsResponse>('/api/duels')); } catch (e) { setError(errorMessage(e, 'Could not load friend challenges.')); } }, []);
  useEffect(() => { void load(); }, [load, reloadKey]);
  const act = async (d: DuelOut, a: 'accept' | 'decline' | 'cancel') => {
    setBusyId(d.id); setActionError(null);
    try { await api(`/api/duels/${encodeURIComponent(d.id)}/${a}`, { method: 'POST', body: {} }); if (a === 'accept') success(); await load(); }
    catch (e) { setActionError(errorMessage(e)); } finally { setBusyId(null); }
  };
  const section = (title: string, items: DuelOut[]) => items.length === 0 ? null : (
    <View style={{ gap: 10 }}><Text v="heading" accessibilityRole="header">{title}</Text>{items.map((d) => <DuelCard key={d.id} d={d} busy={busyId === d.id} onAct={(x, a) => void act(x, a)} />)}</View>
  );
  const nothing = data && !data.incoming.length && !data.outgoing.length && !data.active.length && !data.history.length;
  return (
    <View style={{ gap: 16 }}>
      <Button title="Challenge a friend" icon="flash-outline" onPress={() => setCreating(true)} />
      <ErrorBanner message={actionError} />
      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : !data ? <SkeletonCard lines={3} label="Loading friend challenges" /> : nothing ? (
        <EmptyState icon="flash-outline" title="No friend challenges yet" body="Pick a friend and a format. They get the rules before they accept." />
      ) : (
        <>
          {section('Invitations for you', data.incoming)}
          {section('Running now', data.active)}
          {section('Waiting for an answer', data.outgoing)}
          {section('Past challenges', data.history)}
        </>
      )}
      <NewDuelSheet visible={creating} onClose={() => setCreating(false)} onCreated={() => void load()} />
    </View>
  );
};
