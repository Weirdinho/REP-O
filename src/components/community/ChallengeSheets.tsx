import { totalIn, unitName } from '../../utils/units';
import { SkeletonRows } from '../Skeleton';
import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Info, Loader2 } from 'lucide-react';
import { ModalSheet } from '../ModalSheet';
import { apiRequest } from '../../utils/api';
import { useApp } from '../../context/AppContext';
import type { Challenge, ChallengeMetric, ChallengeParticipantRow, FriendRow } from '../../types/engagement.ts';
import { BTN_GHOST, BTN_PRIMARY, ErrorState, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { Avatar, Chip, DIFFICULTY, InlineError, METRICS, MUSCLES, ProgressBar, fmtRange, num, timeLeftLabel, todayLocal } from './common';

export const CountNote: React.FC = () => (
  <div className={`flex gap-2 rounded-xl border border-black/10 p-3 text-xs dark:border-white/10 ${MUTED}`}>
    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <p>
      Only qualifying workouts (at least 5 minutes and 3 working sets) and cardio recorded with the timer or GPS count. Manual cardio entries do not count, and activity from before you joined does not count.
    </p>
  </div>
);

export const CopyCode: React.FC<{ code: string }> = ({ code }) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="rounded-xl border border-black/12 px-3 py-2.5 font-mono-tabular text-base font-bold tracking-widest dark:border-white/12">{code}</code>
      <button type="button" onClick={copy} className={BTN_GHOST}>
        {state === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {state === 'copied' ? 'Copied' : 'Copy code'}
      </button>
      <span role="status" className={`text-xs ${MUTED}`}>{state === 'failed' ? 'Copy is not available here. Select the code and copy it.' : ''}</span>
    </div>
  );
};

export const ChallengeDetailSheet: React.FC<{ id: string; onClose: () => void; onChanged: () => void }> = ({ id, onClose, onChanged }) => {
  const { setConsumerTab } = useApp();
  const [data, setData] = useState<{ challenge: Challenge; participants: ChallengeParticipantRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [friend, setFriend] = useState('');
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiRequest<{ challenge: Challenge; participants: ChallengeParticipantRow[] }>(`/api/challenges/${encodeURIComponent(id)}`)
      .then(setData)
      .catch((e) => setError(errMsg(e, 'Could not load this challenge.')));
  }, [id]);
  useEffect(load, [load]);
  useEffect(() => {
    apiRequest<{ friends: FriendRow[] }>('/api/leaderboard/friends')
      .then((r) => setFriends(r.friends))
      .catch(() => setFriends([]));
  }, []);

  const act = async (path: 'join' | 'leave') => {
    setBusy(true);
    setActionError(null);
    try {
      await apiRequest(`/api/challenges/${encodeURIComponent(id)}/${path}`, { method: 'POST', body: JSON.stringify({}) });
      load();
      onChanged();
    } catch (e) {
      setActionError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    if (!friend) return;
    setBusy(true);
    setInviteMsg(null);
    setActionError(null);
    try {
      await apiRequest(`/api/challenges/${encodeURIComponent(id)}/invite`, { method: 'POST', body: JSON.stringify({ handle: friend }) });
      setInviteMsg(`Invitation sent to @${friend}.`);
      setFriend('');
    } catch (e) {
      setActionError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const c = data?.challenge;
  return (
    <ModalSheet title={c?.name ?? 'Challenge'} description={c ? fmtRange(c.startDate, c.endDate) : undefined} onClose={onClose}>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data || !c ? (
        <SkeletonRows rows={4} label="Loading challenge" />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            <Chip tone={c.status === 'active' ? 'lime' : 'neutral'}>{c.status === 'ended' ? 'Ended' : c.status === 'active' ? 'Active' : 'Upcoming'}</Chip>
            <Chip tone={DIFFICULTY[c.difficulty].tone}>{DIFFICULTY[c.difficulty].label}</Chip>
            <Chip>{c.kind === 'official' ? 'Official' : 'Custom'}</Chip>
            <Chip>{c.visibility === 'private' ? 'Private' : 'Public'}</Chip>
            {c.tags.includes('limited') && <Chip tone="amber">Limited time</Chip>}
            {c.me?.completed && <Chip tone="lime">Completed ✓</Chip>}
          </div>
          {c.description && <p className="text-sm">{c.description}</p>}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className={`text-[11px] ${MUTED}`}>Goal</dt>
              <dd className="font-semibold">{num(totalIn(c.target, c.unit))} {unitName(c.unit)}{c.muscleGroup ? ` · ${c.muscleGroup}` : ''}</dd>
            </div>
            <div>
              <dt className={`text-[11px] ${MUTED}`}>People joined</dt>
              <dd className="font-semibold">{num(c.participantCount, 0)}</dd>
            </div>
            <div>
              <dt className={`text-[11px] ${MUTED}`}>Completion reward</dt>
              <dd className="font-semibold">{c.xp > 0 ? `+${c.xp} XP` : 'Bragging rights'}{c.rewardBadgeName ? ` and the “${c.rewardBadgeName}” badge` : ''}</dd>
            </div>
            <div>
              <dt className={`text-[11px] ${MUTED}`}>Dates</dt>
              <dd className="font-semibold">{fmtRange(c.startDate, c.endDate)}</dd>
            </div>
            <div>
              <dt className={`text-[11px] ${MUTED}`}>Time</dt>
              <dd className="font-semibold">{timeLeftLabel(c)}</dd>
            </div>
            {c.communityTotal !== undefined && (
              <div className="col-span-2 rounded-xl border border-[#B7F36B]/40 bg-[#B7F36B]/10 p-3">
                <dt className={`text-[11px] ${MUTED}`}>Community total</dt>
                <dd className="font-semibold">{num(totalIn(c.communityTotal, c.unit), 0)} {unitName(c.unit)} finished together by {num(c.participantCount, 0)} {c.participantCount === 1 ? 'person' : 'people'}</dd>
              </div>
            )}
          </dl>

          {c.me ? (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-semibold">Your progress</span>
                <span className="font-mono-tabular">{num(totalIn(c.me.progress, c.unit))} / {num(totalIn(c.target, c.unit))} {unitName(c.unit)}</span>
              </div>
              <ProgressBar fraction={c.me.fraction} label={`Your progress in ${c.name}`} />
            </div>
          ) : null}

          <InlineError message={actionError} />
          {c.status !== 'ended' && (
            <div className="flex flex-wrap gap-2">
              {c.me ? (
                !c.me.completed && (
                  <button type="button" disabled={busy} onClick={() => void act('leave')} className={BTN_GHOST}>
                    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Leave challenge
                  </button>
                )
              ) : (
                <button type="button" disabled={busy} onClick={() => void act('join')} className={BTN_PRIMARY}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Join challenge
                </button>
              )}
            </div>
          )}

          <CountNote />

          {c.createdByMe && c.visibility === 'private' && c.inviteCode && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold">Invite code</p>
              <CopyCode code={c.inviteCode} />
              <p className={`text-xs ${MUTED}`}>Share this code. Anyone with it can join from “Join with code”.</p>
            </div>
          )}

          {c.me && c.status !== 'ended' && (
            <div className="space-y-2">
              <p className="text-xs font-semibold">Invite a friend</p>
              {friends.length === 0 ? (
                <p className={`text-xs ${MUTED}`}>You are not following anyone yet. Add friends by handle in the Leaderboard tab, then invite them here.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <label htmlFor="inv-friend" className="sr-only">Friend to invite</label>
                  <select id="inv-friend" value={friend} onChange={(e) => setFriend(e.target.value)} className={`${INPUT} min-w-0 flex-1 bg-white dark:bg-[#151917]`}>
                    <option value="">Choose a friend…</option>
                    {friends.map((f) => (
                      <option key={f.handle} value={f.handle}>{f.displayName} (@{f.handle})</option>
                    ))}
                  </select>
                  <button type="button" disabled={!friend || busy} onClick={() => void invite()} className={BTN_GHOST}>Send invite</button>
                </div>
              )}
              <p role="status" className="text-xs text-emerald-600 dark:text-emerald-300">{inviteMsg}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold">Top participants</h3>
            {data.participants.length === 0 ? (
              <p className={`text-xs ${MUTED}`}>Nobody has joined yet.</p>
            ) : (
              <ol className="divide-y divide-black/8 overflow-hidden rounded-xl border border-black/10 dark:divide-white/8 dark:border-white/10">
                {data.participants.map((p, i) => (
                  <li key={`${p.rank}-${i}`} className={`flex items-center gap-3 px-3 py-2 ${p.isMe ? 'bg-[#B7F36B]/12' : ''}`}>
                    <span className="w-6 shrink-0 text-center font-mono-tabular text-xs font-bold">{p.rank}</span>
                    <Avatar name={p.displayName} url={p.avatarUrl} avatarId={p.avatarId} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.displayName}{p.isMe ? ' (you)' : ''}</span>
                      <ProgressBar fraction={p.fraction} label={`${p.displayName} progress`} />
                    </span>
                    <span className="shrink-0 text-right font-mono-tabular text-xs">
                      {num(totalIn(p.progress, c.unit))} {p.completed && <Check className="inline h-3.5 w-3.5 text-[#B7F36B]" aria-label="Completed" />}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </ModalSheet>
  );
};

export const CreateChallengeSheet: React.FC<{ onClose: () => void; onCreated: () => void }> = ({ onClose, onCreated }) => {
  const today = todayLocal();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [metric, setMetric] = useState<ChallengeMetric>('workouts');
  const [target, setTarget] = useState('10');
  const [muscle, setMuscle] = useState(MUSCLES[0]);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Challenge | null>(null);
  const info = METRICS.find((m) => m.id === metric)!;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const t = Number(target);
    if (name.trim().length < 3) return setError('Give the challenge a name of at least 3 characters.');
    if (!Number.isFinite(t) || t < 1 || t > info.max) return setError(`Target must be between 1 and ${num(info.max, 0)} ${info.unit}.`);
    if (start < today) return setError('A challenge cannot start in the past.');
    if (end < start) return setError('The end date must be on or after the start date.');
    setBusy(true);
    try {
      const res = await apiRequest<{ challenge: Challenge }>('/api/challenges', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), description: description.trim(), metric, target: t, ...(metric === 'muscle_sets' ? { muscleGroup: muscle } : {}), startDate: start, endDate: end, visibility }),
      });
      onCreated();
      if (res.challenge.visibility === 'private' && res.challenge.inviteCode) setCreated(res.challenge);
      else onClose();
    } catch (err) {
      setError(errMsg(err, 'Could not create the challenge.'));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <ModalSheet title="Challenge created" onClose={onClose}>
        <div className="space-y-3">
          <p className="text-sm">“{created.name}” is private. Share this invite code with the people you want to join:</p>
          <CopyCode code={created.inviteCode ?? ''} />
          <button type="button" onClick={onClose} className={BTN_PRIMARY} data-autofocus>Done</button>
        </div>
      </ModalSheet>
    );
  }

  return (
    <ModalSheet title="Create a challenge" description="Custom challenges are a Pro feature." onClose={onClose}>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <div className="space-y-1.5">
          <label htmlFor="cc-name" className={`text-xs font-medium ${MUTED}`}>Name</label>
          <input id="cc-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={INPUT} required />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cc-desc" className={`text-xs font-medium ${MUTED}`}>Description (optional)</label>
          <textarea id="cc-desc" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-black/12 bg-transparent p-3 text-sm dark:border-white/12" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="cc-metric" className={`text-xs font-medium ${MUTED}`}>What counts</label>
            <select id="cc-metric" value={metric} onChange={(e) => setMetric(e.target.value as ChallengeMetric)} className={`${INPUT} bg-white dark:bg-[#151917]`}>
              {METRICS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cc-target" className={`text-xs font-medium ${MUTED}`}>Target ({info.unit})</label>
            <input id="cc-target" type="number" inputMode="decimal" min={1} max={info.max} value={target} onChange={(e) => setTarget(e.target.value)} className={`${INPUT} font-mono-tabular`} />
          </div>
        </div>
        {metric === 'muscle_sets' && (
          <div className="space-y-1.5">
            <label htmlFor="cc-muscle" className={`text-xs font-medium ${MUTED}`}>Muscle group</label>
            <select id="cc-muscle" value={muscle} onChange={(e) => setMuscle(e.target.value)} className={`${INPUT} bg-white dark:bg-[#151917]`}>
              {MUSCLES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="cc-start" className={`text-xs font-medium ${MUTED}`}>Starts</label>
            <input id="cc-start" type="date" min={today} value={start} onChange={(e) => { setStart(e.target.value); if (end < e.target.value) setEnd(e.target.value); }} className={INPUT} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cc-end" className={`text-xs font-medium ${MUTED}`}>Ends</label>
            <input id="cc-end" type="date" min={start || today} value={end} onChange={(e) => setEnd(e.target.value)} className={INPUT} />
          </div>
        </div>
        <fieldset className="space-y-1.5">
          <legend className={`text-xs font-medium ${MUTED}`}>Who can find it</legend>
          <div className="flex flex-wrap gap-2">
            {(['public', 'private'] as const).map((v) => (
              <label key={v} className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold ${visibility === v ? 'border-[#B7F36B] bg-[#B7F36B]/10' : 'border-black/12 dark:border-white/12'}`}>
                <input type="radio" name="cc-vis" checked={visibility === v} onChange={() => setVisibility(v)} className="accent-[#B7F36B]" />
                {v === 'public' ? 'Public: anyone can join' : 'Private: invite code only'}
              </label>
            ))}
          </div>
        </fieldset>
        <CountNote />
        <InlineError message={error} />
        <button type="submit" disabled={busy} className={BTN_PRIMARY}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Create challenge
        </button>
      </form>
    </ModalSheet>
  );
};
