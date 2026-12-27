import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Lock, Plus, Users } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { useApp } from '../../context/AppContext';
import type { Challenge } from '../../types/engagement.ts';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, Spinner, errMsg } from '../nutrition/ui';
import { Chip, InlineError, ProgressBar, SegmentedControl, fmtRange, num } from './common';
import { ChallengeDetailSheet, CreateChallengeSheet } from './ChallengeSheets';

type Status = 'active' | 'upcoming' | 'ended' | 'mine';
const OPTIONS: Array<{ id: Status; label: string }> = [
  { id: 'active', label: 'Active' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'ended', label: 'Completed' },
  { id: 'mine', label: 'Mine' },
];
const EMPTY: Record<Status, string> = {
  active: 'No challenges are running right now.',
  upcoming: 'No upcoming challenges yet.',
  ended: 'No finished challenges yet.',
  mine: 'You have not joined or created any challenges yet.',
};
const CATEGORY: Record<Challenge['category'], string> = { workouts: 'Workouts', consistency: 'Consistency', cardio: 'Cardio', strength: 'Strength', muscle: 'Muscle' };

export const ChallengesTab: React.FC<{ openId: string | null }> = ({ openId }) => {
  const { user, setConsumerTab } = useApp();
  const isPro = user?.planTier === 'pro';
  const [status, setStatus] = useState<Status>('active');
  const [list, setList] = useState<Challenge[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(openId);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (openId) setDetailId(openId);
  }, [openId]);

  const load = useCallback(() => {
    setError(null);
    apiRequest<{ challenges: Challenge[] }>(`/api/challenges?status=${status}`)
      .then((r) => setList(r.challenges))
      .catch((e) => setError(errMsg(e, 'Could not load challenges.')));
  }, [status]);

  useEffect(() => {
    setList(null);
    load();
  }, [load]);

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Challenge filter" value={status} onChange={setStatus} options={OPTIONS} />
        {isPro && (
          <button type="button" onClick={() => setCreating(true)} className={BTN_PRIMARY}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Create a challenge
          </button>
        )}
      </div>

      {!isPro && (
        <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-4`}>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/5 dark:bg-white/8">
              <Lock className="h-4 w-4 text-[#5A635C] dark:text-[#B7F36B]" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Create a challenge <span className="ml-1 rounded-md border border-black/12 px-1.5 py-0.5 text-[10px] dark:border-white/12">Pro</span></p>
              <p className={`text-xs ${MUTED}`}>Joining official and public challenges is free. Hosting your own with a custom goal and invite code needs REPWISE Pro.</p>
            </div>
          </div>
          <button type="button" onClick={() => setConsumerTab('pricing')} className={BTN_GHOST}>Upgrade to Pro</button>
        </div>
      )}

      <form onSubmit={joinByCode} className={`${CARD} space-y-2 p-4`}>
        <label htmlFor="join-code" className="text-xs font-semibold">Join with code</label>
        <div className="flex gap-2">
          <input id="join-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoCapitalize="characters" autoComplete="off" placeholder="Invite code" className={`${INPUT} min-w-0 font-mono-tabular uppercase`} />
          <button type="submit" disabled={codeBusy || !code.trim()} className={BTN_GHOST}>
            {codeBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Join
          </button>
        </div>
        <p role="status" className={`text-xs ${codeMsg?.ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'}`}>{codeMsg?.text}</p>
      </form>

      <InlineError message={actionError} />

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : list === null ? (
        <Spinner label="Loading challenges…" />
      ) : list.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm ${MUTED}`}>{EMPTY[status]}</div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((c) => (
            <li key={c.id} className={`${CARD} flex flex-col gap-3 p-4`}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Chip tone="sky">{CATEGORY[c.category]}</Chip>
                {c.kind === 'official' && <Chip>Official</Chip>}
                {c.visibility === 'private' && <Chip><Lock className="h-3 w-3" aria-hidden="true" /> Private</Chip>}
                {c.me?.completed ? <Chip tone="lime"><Check className="h-3 w-3" aria-hidden="true" /> Completed ✓</Chip> : c.me ? <Chip tone="emerald">Joined</Chip> : null}
              </div>
              <div className="min-w-0">
                <button type="button" onClick={() => setDetailId(c.id)} className="min-h-[44px] w-full text-left font-display text-base font-bold hover:underline focus-visible:outline-2 focus-visible:outline-[#B7F36B] sm:min-h-0">
                  {c.name}
                </button>
                {c.description && <p className={`mt-0.5 line-clamp-2 text-xs ${MUTED}`}>{c.description}</p>}
              </div>
              <dl className={`grid grid-cols-2 gap-x-3 gap-y-1 text-xs ${MUTED}`}>
                <div className="col-span-2"><dt className="sr-only">Dates</dt><dd>{fmtRange(c.startDate, c.endDate)}</dd></div>
                <div><dt className="sr-only">Goal</dt><dd className="font-semibold text-[#111412] dark:text-[#F4F6F2]">Goal: {num(c.target)} {c.unit}{c.muscleGroup ? ` (${c.muscleGroup})` : ''}</dd></div>
                <div className="flex items-center gap-1"><dt className="sr-only">Participants</dt><Users className="h-3 w-3" aria-hidden="true" /><dd>{num(c.participantCount, 0)} joined</dd></div>
              </dl>
              {c.me && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]"><span>Your progress</span><span className="font-mono-tabular">{num(c.me.progress)} / {num(c.target)} {c.unit}</span></div>
                  <ProgressBar fraction={c.me.fraction} label={`Your progress in ${c.name}`} />
                </div>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                <button type="button" onClick={() => setDetailId(c.id)} className={BTN_GHOST}>Details</button>
                {c.status !== 'ended' && !c.me && (
                  <button type="button" disabled={busyId === c.id} onClick={() => void act(c, 'join')} className={BTN_PRIMARY}>
                    {busyId === c.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Join
                  </button>
                )}
                {c.status !== 'ended' && c.me && !c.me.completed && (
                  <button type="button" disabled={busyId === c.id} onClick={() => void act(c, 'leave')} className={BTN_GHOST}>
                    {busyId === c.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Leave
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {detailId && <ChallengeDetailSheet id={detailId} onClose={() => setDetailId(null)} onChanged={load} />}
      {creating && <CreateChallengeSheet onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
};
