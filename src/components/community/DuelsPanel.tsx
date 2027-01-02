import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Swords, Trophy, X } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonRows } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import { DUEL_DEFAULT_DAYS, DUEL_FORMATS, DUEL_FORMAT_BY_ID, DUEL_INVITE_DAYS, DUEL_MAX_DAYS, DUEL_MIN_DAYS, type DuelFormat } from '../../data/duelFormats';
import type { DuelOut, DuelScoreOut, DuelsResponse, FriendRow } from '../../types/engagement.ts';
import { Avatar, Chip, InlineError, fmtRange } from './common';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, Sheet, errMsg } from '../nutrition/ui';

const Bar: React.FC<{ name: string; s: DuelScoreOut; unit: string; max: number; lead: boolean; you?: boolean }> = ({ name, s, unit, max, lead, you }) => (
  <div className="space-y-1">
    <div className="flex items-baseline justify-between gap-2 text-xs">
      <span className="truncate font-semibold">{you ? 'You' : name}{lead && <span className="ml-1.5 text-[10px] font-bold uppercase text-[#2F5A00] dark:text-[#B7F36B]">ahead</span>}</span>
      <span className="font-mono-tabular">{s.score.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className={MUTED}>{unit}</span></span>
    </div>
    <div role="progressbar" aria-label={`${you ? 'Your' : name + "'s"} score`} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, s.score)} className="h-2.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
      <div className={`h-full rounded-full ${you ? 'bg-[#B7F36B]' : 'bg-sky-400'}`} style={{ width: `${Math.max(2, Math.min(100, (s.score / max) * 100))}%`, transition: 'width 700ms cubic-bezier(.22,1,.36,1)' }} />
    </div>
    {s.detail && <p className={`text-[11px] ${MUTED}`}>{s.detail}</p>}
  </div>
);

const DuelCard: React.FC<{ d: DuelOut; busy: boolean; onAct: (d: DuelOut, a: 'accept' | 'decline' | 'cancel') => void; open?: boolean }> = ({ d, busy, onAct, open }) => {
  const f = DUEL_FORMAT_BY_ID.get(d.format)!;
  const max = f.max ?? Math.max(d.days, d.live?.me.score ?? 0, d.live?.opponent.score ?? 0, d.result?.me.score ?? 0, d.result?.opponent.score ?? 0, 1);
  return (
    <li id={`duel-${d.id}`} className={`${CARD} space-y-3 p-4 ${open ? 'border-[#B7F36B]' : ''}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone="lime"><Swords className="h-3 w-3" aria-hidden="true" /> {f.name}</Chip>
        <Chip>{d.days} days</Chip>
        {d.status === 'active' && d.daysLeft !== undefined && <Chip tone={d.daysLeft <= 1 ? 'amber' : 'sky'}>{d.daysLeft <= 1 ? 'Last day' : `${d.daysLeft} days left`}</Chip>}
        {['declined', 'cancelled', 'expired'].includes(d.status) && <Chip>{d.status[0].toUpperCase() + d.status.slice(1)}</Chip>}
      </div>
      <div className="flex items-center gap-3">
        <Avatar name={d.opponent.displayName} url={d.opponent.avatarUrl} avatarId={d.opponent.avatarId} size={36} />
        <div className="min-w-0">
          <p className="truncate font-display text-base font-bold">{d.role === 'opponent' && d.status === 'pending' ? `${d.opponent.displayName} challenged you` : `You vs ${d.opponent.displayName}`}</p>
          <p className={`text-xs ${MUTED}`}>{f.tagline}{d.startDate ? ` · ${fmtRange(d.startDate, d.endDate!)}` : ''}</p>
        </div>
      </div>

      {d.status === 'pending' && (
        <div className={`rounded-xl border border-black/8 p-3 text-xs dark:border-white/10 ${MUTED}`}>
          <p><b className="text-[#111412] dark:text-[#F4F6F2]">How it is scored.</b> {f.scoring}</p>
          <p className="mt-1"><b className="text-[#111412] dark:text-[#F4F6F2]">Why it is fair.</b> {f.fairness}</p>
          <p className="mt-1">It starts the moment it is accepted, and only workouts saved after that count.{d.role === 'challenger' ? ` The invitation lasts ${DUEL_INVITE_DAYS} days.` : ''}</p>
        </div>
      )}

      {d.status === 'active' && d.live && (
        <div className="space-y-3">
          <Bar name="You" you s={d.live.me} unit={f.unit} max={max} lead={d.live.leader === 'me'} />
          <Bar name={d.opponent.displayName} s={d.live.opponent} unit={f.unit} max={max} lead={d.live.leader === 'opponent'} />
          {d.live.leader === 'tied' && <p className={`text-xs ${MUTED}`}>Level right now.</p>}
          <details className="text-xs"><summary className="min-h-[32px] cursor-pointer font-semibold">Scoring rules</summary><p className={`mt-1 ${MUTED}`}>{f.scoring} Only real workouts saved by REPWISE during the challenge count. A winner needs at least one. Scores within half a point are a draw.</p></details>
        </div>
      )}

      {d.status === 'completed' && d.result && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 font-display text-base font-bold" role="status">
            <Trophy className={`h-5 w-5 ${d.result.winner === 'me' ? 'text-[#B7F36B]' : 'text-[#929B94]'}`} aria-hidden="true" />
            {d.result.reason === 'win' ? (d.result.winner === 'me' ? 'You won' : `${d.opponent.displayName} won`) : d.result.reason === 'draw' ? 'A draw' : 'No one trained, so no result'}
          </p>
          <Bar name="You" you s={d.result.me} unit={f.unit} max={max} lead={d.result.winner === 'me'} />
          <Bar name={d.opponent.displayName} s={d.result.opponent} unit={f.unit} max={max} lead={d.result.winner === 'opponent'} />
          <p className={`text-xs ${MUTED}`}>{d.result.xp > 0 ? `+${d.result.xp} XP for finishing. Winning pays nothing extra.` : 'No XP this time: it needs at least 2 real workouts from you inside the challenge.'}</p>
        </div>
      )}

      {d.status === 'pending' && (
        <div className="flex flex-wrap gap-2">
          {d.role === 'opponent' ? (
            <>
              <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => onAct(d, 'accept')}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />} Accept</button>
              <button type="button" className={BTN_GHOST} disabled={busy} onClick={() => onAct(d, 'decline')}><X className="h-4 w-4" aria-hidden="true" /> Decline</button>
            </>
          ) : (
            <button type="button" className={BTN_GHOST} disabled={busy} onClick={() => onAct(d, 'cancel')}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Cancel invitation</button>
          )}
        </div>
      )}
    </li>
  );
};

const NewDuelSheet: React.FC<{ onClose: () => void; onCreated: () => void }> = ({ onClose, onCreated }) => {
  const [friends, setFriends] = useState<FriendRow[] | null>(null);
  const [handle, setHandle] = useState('');
  const [format, setFormat] = useState<DuelFormat>('workouts');
  const [days, setDays] = useState(DUEL_DEFAULT_DAYS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { apiRequest<{ friends: FriendRow[] }>('/api/leaderboard/friends').then((r) => { setFriends(r.friends); if (r.friends[0]) setHandle(r.friends[0].handle); }).catch((e) => setError(errMsg(e))); }, []);
  const f = DUEL_FORMAT_BY_ID.get(format)!;
  const send = async () => {
    setBusy(true); setError(null);
    try { await apiRequest('/api/duels', { method: 'POST', body: JSON.stringify({ handle, format, days }) }); onCreated(); onClose(); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Challenge a friend" onClose={onClose} footer={<button type="button" className={`${BTN_PRIMARY} w-full`} disabled={busy || !handle} onClick={() => void send()}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Send challenge</button>}>
      <div className="space-y-4">
        {friends === null && !error ? <SkeletonRows rows={2} label="Loading friends" /> : friends && friends.length === 0 ? (
          <p className={`text-sm ${MUTED}`}>You have no friends yet. Opt in to the leaderboard and add a friend by handle, then come back.</p>
        ) : (
          <>
            <label className="block text-xs font-semibold">Friend
              <select className={`${INPUT} mt-1 w-full`} value={handle} onChange={(e) => setHandle(e.target.value)}>{friends?.map((x) => <option key={x.handle} value={x.handle}>{x.displayName} (@{x.handle})</option>)}</select>
            </label>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-semibold">Format</legend>
              {DUEL_FORMATS.map((x) => (
                <label key={x.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${format === x.id ? 'border-[#B7F36B] bg-[#B7F36B]/8' : 'border-black/10 dark:border-white/10'}`}>
                  <input type="radio" name="duel-format" className="mt-1" checked={format === x.id} onChange={() => setFormat(x.id)} />
                  <span><span className="block text-sm font-bold">{x.name}</span><span className={`block text-xs ${MUTED}`}>{x.tagline}</span></span>
                </label>
              ))}
            </fieldset>
            <div className={`space-y-1 rounded-xl border border-black/8 p-3 text-xs dark:border-white/10 ${MUTED}`}>
              <p><b className="text-[#111412] dark:text-[#F4F6F2]">Scoring.</b> {f.scoring}</p>
              <p><b className="text-[#111412] dark:text-[#F4F6F2]">Fair because.</b> {f.fairness}</p>
              <p><b className="text-[#111412] dark:text-[#F4F6F2]">Needs.</b> {f.requires}</p>
            </div>
            <label className="block text-xs font-semibold">Length: {days} days
              <input type="range" min={DUEL_MIN_DAYS} max={DUEL_MAX_DAYS} value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-2 w-full accent-[#B7F36B]" aria-valuetext={`${days} days`} />
            </label>
            <p className={`text-[11px] ${MUTED}`}>Your friend sees the rules and chooses whether to accept. Only your workout counts and scores are shared with them. Finishing with at least 2 real workouts pays 20 XP; winning pays nothing extra.</p>
          </>
        )}
        <InlineError message={error} />
      </div>
    </Sheet>
  );
};

export const DuelsPanel: React.FC<{ openId?: string | null }> = ({ openId }) => {
  const [data, setData] = useState<DuelsResponse | null>(() => lastAnswer('/api/duels'));
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => { setError(null); apiRequest<DuelsResponse>('/api/duels').then(setData).catch((e) => setError(errMsg(e, 'Could not load friend challenges.'))); }, []);
  useEffect(load, [load]);
  useEffect(() => { if (data && openId) document.getElementById(openId)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [data, openId]);

  const act = async (d: DuelOut, a: 'accept' | 'decline' | 'cancel') => {
    setBusyId(d.id); setActionError(null);
    try { await apiRequest(`/api/duels/${encodeURIComponent(d.id)}/${a}`, { method: 'POST', body: JSON.stringify({}) }); load(); }
    catch (e) { setActionError(errMsg(e)); } finally { setBusyId(null); }
  };
  const list = (title: string, items: DuelOut[], hint?: string) => items.length === 0 ? null : (
    <section className="space-y-2.5" aria-label={title}>
      <div><h2 className="font-display text-base font-bold">{title}</h2>{hint && <p className={`text-xs ${MUTED}`}>{hint}</p>}</div>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">{items.map((d) => <DuelCard key={d.id} d={d} busy={busyId === d.id} onAct={act} open={openId === `duel-${d.id}`} />)}</ul>
    </section>
  );
  const nothing = data && !data.incoming.length && !data.outgoing.length && !data.active.length && !data.history.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`max-w-md text-xs ${MUTED}`}>Compete with a friend on fair terms: your own plan or your own usual, never raw strength.</p>
        <button type="button" className={BTN_PRIMARY} onClick={() => setCreating(true)}><Swords className="h-4 w-4" aria-hidden="true" /> Challenge a friend</button>
      </div>
      <InlineError message={actionError} />
      {error && !data ? <ErrorState message={error} onRetry={load} /> : !data ? <SkeletonRows rows={2} label="Loading friend challenges" className={CARD} /> : nothing ? (
        <div className={`${CARD} p-8 text-center`}><Swords className="mx-auto h-6 w-6 text-[#B7F36B]" aria-hidden="true" /><p className="mt-2 font-semibold">No friend challenges yet</p><p className={`mt-1 text-sm ${MUTED}`}>Pick a friend and a format. They get the rules before they accept.</p></div>
      ) : (
        <>
          {list('Invitations for you', data.incoming, 'Read the rules, then accept or decline.')}
          {list('Running now', data.active)}
          {list('Waiting for an answer', data.outgoing)}
          {list('Past challenges', data.history)}
        </>
      )}
      {creating && <NewDuelSheet onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
};
