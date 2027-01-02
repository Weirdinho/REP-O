import { totalIn, unitName } from '../../utils/units';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Clock, Loader2, Lock, Plus, Sparkles, Users, Zap } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonGrid } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import { useApp } from '../../context/AppContext';
import type { Challenge, ChallengeDifficulty, RecommendedChallenge } from '../../types/engagement.ts';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { Chip, DIFFICULTY, InlineError, ProgressBar, SegmentedControl, fmtRange, num, timeLeftLabel } from './common';
import { DuelsPanel } from './DuelsPanel';
import { ChallengeDetailSheet, CreateChallengeSheet } from './ChallengeSheets';

type View = 'foryou' | 'friends' | 'browse' | 'upcoming' | 'completed';
type Kind = 'all' | 'day' | 'week' | 'month' | 'strength' | 'consistency' | 'event';

const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'foryou', label: 'For you' },
  { id: 'friends', label: 'Friends' },
  { id: 'browse', label: 'Browse' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];
const KINDS: Array<{ id: Kind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'day', label: 'Daily' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
  { id: 'strength', label: 'Strength' },
  { id: 'consistency', label: 'Consistency' },
  { id: 'event', label: 'Special' },
];
const DIFFS: Array<{ id: 'all' | ChallengeDifficulty; label: string }> = [
  { id: 'all', label: 'Any level' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
];
const PERIOD_LABEL: Record<Challenge['period'], string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', event: 'Special event', custom: 'Custom' };

const matchesKind = (c: Challenge, k: Kind) =>
  k === 'all' ? true : k === 'strength' ? c.category === 'strength' || c.category === 'volume' : k === 'consistency' ? c.category === 'consistency' : c.period === k;

export const ChallengeCard: React.FC<{ c: Challenge; busy: boolean; reason?: string; onOpen: () => void; onJoin: () => void; onLeave: () => void }> = ({ c, busy, reason, onOpen, onJoin, onLeave }) => {
  const d = DIFFICULTY[c.difficulty];
  const done = Boolean(c.me?.completed);
  return (
    <li className={`${CARD} flex flex-col gap-3 p-4 ${done ? 'border-[#B7F36B]/50' : ''}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={d.tone}>{d.label}</Chip>
        <Chip>{PERIOD_LABEL[c.period]}</Chip>
        {c.tags.includes('limited') && <Chip tone="amber">Limited time</Chip>}
        {c.tags.includes('community') && <Chip tone="sky"><Users className="h-3 w-3" aria-hidden="true" /> Community</Chip>}
        {c.tags.includes('comeback') && <Chip tone="emerald">Gentle restart</Chip>}
        {c.visibility === 'private' && <Chip><Lock className="h-3 w-3" aria-hidden="true" /> Private</Chip>}
        {done ? <Chip tone="lime"><Check className="h-3 w-3" aria-hidden="true" /> Completed</Chip> : c.me ? <Chip tone="lime">Joined</Chip> : null}
      </div>
      {reason && <p className="flex items-start gap-1.5 text-xs text-[#2F5A00] dark:text-[#B7F36B]"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {reason}</p>}
      <div className="min-w-0">
        <button type="button" onClick={onOpen} className="min-h-[44px] w-full text-left font-display text-base font-bold hover:underline focus-visible:outline-2 focus-visible:outline-[#B7F36B] sm:min-h-0">{c.name}</button>
        {c.description && <p className={`mt-0.5 line-clamp-2 text-xs ${MUTED}`}>{c.description}</p>}
      </div>
      <dl className={`grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs ${MUTED}`}>
        <div className="font-semibold text-[#111412] dark:text-[#F4F6F2]"><dt className="sr-only">Goal</dt><dd>{num(totalIn(c.target, c.unit))} {unitName(c.unit)}{c.muscleGroup ? ` · ${c.muscleGroup}` : ''}</dd></div>
        <div className="flex items-center justify-end gap-1 font-semibold text-[#2F5A00] dark:text-[#B7F36B]"><dt className="sr-only">Reward</dt><Zap className="h-3 w-3" aria-hidden="true" /><dd>{c.xp > 0 ? `+${c.xp} XP` : 'No XP'}</dd></div>
        <div className="flex items-center gap-1"><dt className="sr-only">Time</dt><Clock className="h-3 w-3" aria-hidden="true" /><dd className={c.status === 'active' && (c.daysLeft ?? 9) <= 1 ? 'font-semibold text-amber-700 dark:text-amber-300' : ''}>{timeLeftLabel(c)}</dd></div>
        <div className="flex items-center justify-end gap-1"><dt className="sr-only">Participants</dt><Users className="h-3 w-3" aria-hidden="true" /><dd>{num(c.participantCount, 0)} joined</dd></div>
        {c.period !== 'day' && <div className="col-span-2"><dt className="sr-only">Dates</dt><dd>{fmtRange(c.startDate, c.endDate)}</dd></div>}
        {c.rewardBadgeName && <div className="col-span-2 text-amber-700 dark:text-amber-300"><dt className="sr-only">Badge</dt><dd>Earn the “{c.rewardBadgeName}” badge</dd></div>}
      </dl>
      {c.me && (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]"><span>Your progress</span><span className="font-mono-tabular">{num(totalIn(c.me.progress, c.unit))} / {num(totalIn(c.target, c.unit))} {unitName(c.unit)}</span></div>
          <div role="progressbar" aria-label={`Your progress in ${c.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(c.me.fraction * 100)} className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.round(c.me.fraction * 100)}%`, transition: 'width 700ms cubic-bezier(.22,1,.36,1)' }} />
          </div>
        </div>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <button type="button" onClick={onOpen} className={BTN_GHOST}>Details</button>
        {c.status !== 'ended' && !c.me && (
          <button type="button" disabled={busy} onClick={onJoin} className={BTN_PRIMARY}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} {c.status === 'upcoming' ? 'Join early' : 'Join'}</button>
        )}
        {c.status !== 'ended' && c.me && !c.me.completed && (
          <button type="button" disabled={busy} onClick={onLeave} className={BTN_GHOST}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Leave</button>
        )}
      </div>
    </li>
  );
};

export const ChallengesTab: React.FC<{ openId: string | null }> = ({ openId }) => {
  const { user, openPro } = useApp();
  const isPro = user?.planTier === 'pro';
  const isDuelLink = Boolean(openId?.startsWith('duel-'));
  const [view, setView] = useState<View>(isDuelLink ? 'friends' : 'foryou');
  const [kind, setKind] = useState<Kind>('all');
  const [diff, setDiff] = useState<'all' | ChallengeDifficulty>('all');
  const [active, setActive] = useState<Challenge[] | null>(() => lastAnswer<{ challenges: Challenge[] }>('/api/challenges?status=active')?.challenges ?? null);
  const [upcoming, setUpcoming] = useState<Challenge[]>(() => lastAnswer<{ challenges: Challenge[] }>('/api/challenges?status=upcoming')?.challenges ?? []);
  const [mine, setMine] = useState<Challenge[]>(() => lastAnswer<{ challenges: Challenge[] }>('/api/challenges?status=mine')?.challenges ?? []);
  const [recs, setRecs] = useState<RecommendedChallenge[]>(() => lastAnswer<{ recommended: RecommendedChallenge[] }>('/api/challenges/recommended')?.recommended ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(openId);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!openId) return;
    if (openId.startsWith('duel-')) setView('friends');
    else setDetailId(openId);
  }, [openId]);

  const load = useCallback(() => {
    setError(null);
    Promise.all([
      apiRequest<{ challenges: Challenge[] }>('/api/challenges?status=active'),
      apiRequest<{ challenges: Challenge[] }>('/api/challenges?status=upcoming'),
      apiRequest<{ challenges: Challenge[] }>('/api/challenges?status=mine'),
      apiRequest<{ recommended: RecommendedChallenge[] }>('/api/challenges/recommended').catch(() => ({ recommended: [] as RecommendedChallenge[] })),
    ])
      .then(([a, u, m, r]) => {
        setActive(a.challenges);
        setUpcoming(u.challenges);
        setMine(m.challenges);
        setRecs(r.recommended);
      })
      .catch((e) => setError(errMsg(e, 'Could not load challenges.')));
  }, []);
  useEffect(load, [load]);

  const act = async (c: Challenge, path: 'join' | 'leave') => {
    setBusyId(c.id);
    setActionError(null);
    try {
      await apiRequest(`/api/challenges/${encodeURIComponent(c.id)}/${path}`, { method: 'POST', body: JSON.stringify({}) });
      load();
    } catch (e) {
      setActionError(errMsg(e));
    } finally {
      setBusyId(null);
    }
  };

  const joinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = code.trim().toUpperCase();
    if (!v) return;
    setCodeBusy(true);
    setCodeMsg(null);
    try {
      const res = await apiRequest<{ challenge: Challenge }>('/api/challenges/join-by-code', { method: 'POST', body: JSON.stringify({ code: v }) });
      setCodeMsg({ ok: true, text: `You joined “${res.challenge.name}”.` });
      setCode('');
      load();
    } catch (err) {
      setCodeMsg({ ok: false, text: errMsg(err) });
    } finally {
      setCodeBusy(false);
    }
  };

  const mineActive = useMemo(() => mine.filter((c) => c.me && !c.me.completed && c.status === 'active'), [mine]);
  const todays = useMemo(() => (active ?? []).filter((c) => c.period === 'day'), [active]);
  const completed = useMemo(() => mine.filter((c) => c.me?.completed || (c.me && c.status === 'ended')).sort((a, b) => (b.me?.completedAt ?? b.endDate).localeCompare(a.me?.completedAt ?? a.endDate)), [mine]);
  const browse = useMemo(() => (active ?? []).filter((c) => !c.me && matchesKind(c, kind) && (diff === 'all' || c.difficulty === diff)), [active, kind, diff]);
  const soon = useMemo(() => upcoming.filter((c) => matchesKind(c, kind) && (diff === 'all' || c.difficulty === diff)), [upcoming, kind, diff]);

  const grid = (list: Challenge[], reasons?: Map<string, string>) => (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {list.map((c) => <ChallengeCard key={c.id} c={c} busy={busyId === c.id} reason={reasons?.get(c.id)} onOpen={() => setDetailId(c.id)} onJoin={() => void act(c, 'join')} onLeave={() => void act(c, 'leave')} />)}
    </ul>
  );
  const section = (title: string, hint: string | null, body: React.ReactNode) => (
    <section className="space-y-2.5" aria-label={title}>
      <div><h2 className="font-display text-base font-bold">{title}</h2>{hint && <p className={`text-xs ${MUTED}`}>{hint}</p>}</div>
      {body}
    </section>
  );
  const empty = (text: string) => <div className={`${CARD} p-6 text-center text-sm ${MUTED}`}>{text}</div>;
  const filters = (
    <div className="flex flex-wrap items-center gap-3">
      <SegmentedControl label="Challenge type" value={kind} onChange={setKind} options={KINDS} />
      <SegmentedControl label="Difficulty" value={diff} onChange={setDiff} options={DIFFS} />
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Challenge view" value={view} onChange={setView} options={VIEWS} />
        {isPro && <button type="button" onClick={() => setCreating(true)} className={BTN_PRIMARY}><Plus className="h-4 w-4" aria-hidden="true" /> Create a challenge</button>}
      </div>

      <InlineError message={actionError} />

      {view === 'friends' ? (
        <DuelsPanel openId={openId} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : active === null ? (
        <SkeletonGrid cards={4} label="Loading challenges" />
      ) : (
        <>
          {view === 'foryou' && (
            <div className="space-y-6">
              {recs.length > 0 && section('Picked for you', 'Based on your goal, how often you train and what you have done lately.', grid(recs.map((r) => r.challenge), new Map(recs.map((r) => [r.challenge.id, r.reason]))))}
              {section('Today', 'Three small ones, new every day. Skip any you like; rest days are fine.', todays.length ? grid(todays) : empty('No daily challenges are running right now.'))}
              {section('In progress', mineActive.length ? `${mineActive.length} ${mineActive.length === 1 ? 'challenge' : 'challenges'} you are working on.` : null, mineActive.length ? grid(mineActive.filter((c) => c.period !== 'day')) : empty('You are not working on a challenge yet. Join one from Picked for you or Browse.'))}
            </div>
          )}

          {view === 'browse' && (
            <div className="space-y-4">
              {filters}
              {browse.length ? grid(browse) : empty('Nothing matches those filters. Challenges you have already joined are under For you.')}
            </div>
          )}

          {view === 'upcoming' && (
            <div className="space-y-4">
              {filters}
              {soon.length ? grid(soon) : empty('No upcoming challenges match those filters.')}
            </div>
          )}

          {view === 'completed' && (completed.length ? grid(completed) : empty('Challenges you finish will be collected here.'))}

          {!isPro && (
            <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-4`}>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/5 dark:bg-white/8"><Lock className="h-4 w-4 text-[#5A635C] dark:text-[#B7F36B]" aria-hidden="true" /></span>
                <div>
                  <p className="text-sm font-semibold">Create a challenge <span className="ml-1 rounded-md border border-black/12 px-1.5 py-0.5 text-[10px] dark:border-white/12">Pro</span></p>
                  <p className={`text-xs ${MUTED}`}>Joining official and public challenges is free. Hosting your own with a custom goal and invite code needs REPWISE Pro.</p>
                </div>
              </div>
              <button type="button" onClick={() => openPro('custom_challenges')} className={BTN_GHOST}>See what Pro adds</button>
            </div>
          )}

          <form onSubmit={joinByCode} className={`${CARD} space-y-2 p-4`}>
            <label htmlFor="join-code" className="text-xs font-semibold">Join with code</label>
            <div className="flex gap-2">
              <input id="join-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoCapitalize="characters" autoComplete="off" placeholder="Invite code" className={`${INPUT} min-w-0 font-mono-tabular uppercase`} />
              <button type="submit" disabled={codeBusy || !code.trim()} className={BTN_GHOST}>{codeBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Join</button>
            </div>
            <p role="status" className={`text-xs ${codeMsg?.ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>{codeMsg?.text}</p>
          </form>
        </>
      )}

      {detailId && <ChallengeDetailSheet id={detailId} onClose={() => setDetailId(null)} onChanged={load} />}
      {creating && <CreateChallengeSheet onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
};
