import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Loader2, Minus, ShieldCheck, UserMinus, UserPlus } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonRows } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import type { FriendRow, LeaderboardBoard, LeaderboardCohort, LeaderboardPeriod, LeaderboardProfile, LeaderboardResponse, LeaderboardRow, LeaderboardScope } from '../../types/engagement.ts';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { Avatar, InlineError, SegmentedControl, fmtDay, num } from './common';

const SHARED_NOTE = 'If you join, other people on the leaderboard can see your display name, your handle if you set one, your avatar if you choose to show it, and your points. Your workouts, weights, cardio and body data are never shared. You are invisible until you join and can leave at any time.';

const Movement: React.FC<{ n: number }> = ({ n }) =>
  n > 0 ? (
    <span aria-label={`Up ${n} ${n === 1 ? 'place' : 'places'} since yesterday`} className="inline-flex items-center text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
      <ArrowUp className="h-3 w-3" aria-hidden="true" />{n}
    </span>
  ) : n < 0 ? (
    <span aria-label={`Down ${-n} ${n === -1 ? 'place' : 'places'} since yesterday`} className="inline-flex items-center text-[11px] font-semibold text-red-600 dark:text-red-300">
      <ArrowDown className="h-3 w-3" aria-hidden="true" />{-n}
    </span>
  ) : (
    <span aria-label="No change since yesterday" className={`inline-flex items-center ${MUTED}`}>
      <Minus className="h-3 w-3" aria-hidden="true" />
    </span>
  );

const Row: React.FC<{ r: LeaderboardRow; unit: string }> = ({ r, unit }) => (
  <li className={`flex items-center gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4 ${r.isMe ? 'bg-[#B7F36B]/12' : ''}`} aria-current={r.isMe ? 'true' : undefined}>
    <span className="w-6 shrink-0 text-center font-mono-tabular text-sm font-bold">{r.rank}</span>
    <span className="w-8 shrink-0 text-center"><Movement n={r.movement} /></span>
    <Avatar name={r.displayName} url={r.avatarUrl} avatarId={r.avatarId} />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold">{r.displayName}{r.isMe ? ' (you)' : ''}</span>
      <span className={`block truncate text-[11px] ${MUTED}`}>
        {r.handle ? `@${r.handle} · ` : ''}{r.activeDays} active {r.activeDays === 1 ? 'day' : 'days'}
      </span>
    </span>
    <span className="shrink-0 text-right">
      <span className="block font-mono-tabular text-sm font-bold">{num(r.points, 0)}</span>
      <span className={`block text-[10px] ${MUTED}`}>{unit}</span>
    </span>
  </li>
);

const ProfileForm: React.FC<{ profile: LeaderboardProfile; joining: boolean; onSaved: (p: LeaderboardProfile) => void; autoFocus?: boolean }> = ({ profile, joining, onSaved, autoFocus }) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle ?? '');
  const [showAvatar, setShowAvatar] = useState(profile.showAvatar);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOk(false);
    setBusy(true);
    try {
      const res = await apiRequest<{ profile: LeaderboardProfile }>('/api/leaderboard/profile', {
        method: 'PUT',
        body: JSON.stringify({ displayName: displayName.trim(), handle: handle.trim().toLowerCase().replace(/^@/, ''), showAvatar, ...(joining ? { optedIn: true } : {}) }),
      });
      onSaved(res.profile);
      setOk(true);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="lb-name" className={`text-xs font-medium ${MUTED}`}>Display name</label>
          <input ref={ref} id="lb-name" value={displayName} maxLength={24} onChange={(e) => setDisplayName(e.target.value)} className={INPUT} autoComplete="off" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="lb-handle" className={`text-xs font-medium ${MUTED}`}>Handle (optional)</label>
          <input id="lb-handle" value={handle} maxLength={21} onChange={(e) => setHandle(e.target.value)} className={INPUT} autoComplete="off" autoCapitalize="none" aria-describedby="lb-handle-hint" placeholder="e.g. lift_lagos" />
          <p id="lb-handle-hint" className={`text-[11px] ${MUTED}`}>3 to 20 letters, numbers or underscores. Friends use it to find you.</p>
        </div>
      </div>
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" checked={showAvatar} onChange={(e) => setShowAvatar(e.target.checked)} className="h-5 w-5 accent-[#B7F36B]" />
        Show my profile picture on the leaderboard
      </label>
      <InlineError message={error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={BTN_PRIMARY}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} {joining ? 'Join the leaderboard' : 'Save changes'}
        </button>
        <span role="status" className="text-xs text-emerald-600 dark:text-emerald-300">{ok && !joining ? 'Saved.' : ''}</span>
      </div>
    </form>
  );
};

const FriendsPanel: React.FC<{ friends: FriendRow[]; onChange: () => void }> = ({ friends, onChange }) => {
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = handle.trim().toLowerCase().replace(/^@/, '');
    if (!h) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/api/leaderboard/friends', { method: 'POST', body: JSON.stringify({ handle: h }) });
      setHandle('');
      onChange();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (h: string) => {
    setRemoving(h);
    setError(null);
    try {
      await apiRequest(`/api/leaderboard/friends/${encodeURIComponent(h)}`, { method: 'DELETE' });
      onChange();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <section className={`${CARD} space-y-3 p-4`} aria-labelledby="lb-friends">
      <h3 id="lb-friends" className="font-display text-base font-bold">Friends</h3>
      <form onSubmit={add} className="flex gap-2">
        <label htmlFor="lb-friend-handle" className="sr-only">Friend's handle</label>
        <input id="lb-friend-handle" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Friend's handle" autoCapitalize="none" autoComplete="off" className={`${INPUT} min-w-0`} />
        <button type="submit" disabled={busy || !handle.trim()} className={BTN_GHOST}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />} Add
        </button>
      </form>
      <InlineError message={error} />
      {friends.length === 0 ? (
        <p className={`text-xs ${MUTED}`}>You are not following anyone yet. You can only add people who have joined the leaderboard and set a handle.</p>
      ) : (
        <ul className="divide-y divide-black/8 dark:divide-white/8">
          {friends.map((f) => (
            <li key={f.handle} className="flex items-center gap-3 py-2">
              <Avatar name={f.displayName} url={f.avatarUrl} avatarId={f.avatarId} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{f.displayName}</span>
                <span className={`block truncate text-[11px] ${MUTED}`}>@{f.handle}</span>
              </span>
              <button type="button" disabled={removing === f.handle} onClick={() => void remove(f.handle)} aria-label={`Remove ${f.displayName} from friends`} className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#5A635C] hover:text-red-400 dark:text-[#929B94] focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
                <UserMinus className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const LeaderboardTab: React.FC<{ openSettings: boolean }> = ({ openSettings }) => {
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('community');
  const [kind, setKind] = useState<LeaderboardBoard>('xp');
  const [cohort, setCohort] = useState<LeaderboardCohort>('level');
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<LeaderboardProfile | null>(() => lastAnswer<{ profile: LeaderboardProfile }>('/api/leaderboard/profile')?.profile ?? null);
  const [friends, setFriends] = useState<FriendRow[]>(() => lastAnswer<{ friends: FriendRow[] }>('/api/leaderboard/friends')?.friends ?? []);
  const [settingsOpen, setSettingsOpen] = useState(openSettings);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

  const boardUrl = `/api/leaderboard?period=${period}&scope=${scope}&board=${kind}&cohort=${cohort}`;
  const loadBoard = useCallback(() => {
    setError(null);
    apiRequest<LeaderboardResponse>(boardUrl)
      .then(setBoard)
      .catch((e) => setError(errMsg(e, 'Could not load the leaderboard.')));
  }, [boardUrl]);
  const loadProfile = useCallback(() => {
    apiRequest<{ profile: LeaderboardProfile }>('/api/leaderboard/profile').then((r) => setProfile(r.profile)).catch(() => {});
  }, []);
  const loadFriends = useCallback(() => {
    apiRequest<{ friends: FriendRow[] }>('/api/leaderboard/friends').then((r) => setFriends(r.friends)).catch(() => {});
  }, []);

  useEffect(() => {
    setBoard(lastAnswer(boardUrl));
    loadBoard();
  }, [loadBoard, boardUrl]);
  useEffect(() => {
    loadProfile();
    loadFriends();
  }, [loadProfile, loadFriends]);
  useEffect(() => {
    if (openSettings) {
      setSettingsOpen(true);
      requestAnimationFrame(() => settingsRef.current?.scrollIntoView({ block: 'start' }));
    }
  }, [openSettings]);

  const unit = kind === 'xp' ? 'XP' : 'pts';
  const optedIn = profile?.optedIn ?? board?.optedIn ?? false;
  const inRows = board?.rows.some((r) => r.isMe) ?? false;

  const leave = async () => {
    setLeaving(true);
    setLeaveError(null);
    try {
      const res = await apiRequest<{ profile: LeaderboardProfile }>('/api/leaderboard/profile', { method: 'PUT', body: JSON.stringify({ optedIn: false }) });
      setProfile(res.profile);
      setSettingsOpen(false);
      loadBoard();
    } catch (e) {
      setLeaveError(errMsg(e));
    } finally {
      setLeaving(false);
    }
  };

  const onSaved = (p: LeaderboardProfile) => {
    setProfile(p);
    loadBoard();
    loadFriends();
  };

  return (
    <div className="space-y-4">
      {profile && !profile.optedIn && (
        <section className={`${CARD} space-y-3 p-5`} aria-labelledby="lb-optin">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#5A635C] dark:text-[#B7F36B]" aria-hidden="true" />
            <div className="space-y-1">
              <h3 id="lb-optin" className="font-display text-base font-bold">Join the leaderboard</h3>
              <p className={`text-xs ${MUTED}`}>You are not on the leaderboard and nobody can see you. {SHARED_NOTE}</p>
            </div>
          </div>
          <ProfileForm profile={profile} joining onSaved={onSaved} />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Period" value={period} onChange={setPeriod} options={[{ id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }]} />
        <SegmentedControl label="Ranking" value={kind} onChange={setKind} options={[{ id: 'xp', label: 'XP' }, { id: 'consistency', label: 'Consistency' }]} />
        {kind === 'xp' && scope === 'community' && <SegmentedControl label="Compare with" value={cohort} onChange={setCohort} options={[{ id: 'level', label: 'My level' }, { id: 'all', label: 'Everyone' }]} />}
        <SegmentedControl label="Scope" value={scope} onChange={setScope} options={[{ id: 'community', label: 'Community' }, { id: 'friends', label: 'Friends' }]} />
      </div>

      {error && !board ? (
        <ErrorState message={error} onRetry={loadBoard} />
      ) : !board ? (
        <SkeletonRows rows={6} label="Loading leaderboard" className={CARD} />
      ) : (
        <div className="space-y-2">
          <div className={`flex flex-wrap items-center justify-between gap-2 text-xs ${MUTED}`}>
            <span>{fmtDay(board.startDate)} – {fmtDay(board.endDate)}</span>
            {board.cohortLabel && <span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">{board.cohortLabel}</span>}
            <span role="status">{num(board.totalRanked, 0)} {board.totalRanked === 1 ? 'person' : 'people'} ranked</span>
          </div>
          {board.rows.length === 0 ? (
            <div className={`${CARD} p-8 text-center text-sm ${MUTED}`}>
              {scope === 'friends'
                ? friends.length === 0
                  ? 'You are not following anyone yet. Add friends by handle below to compare with them.'
                  : 'None of your friends have earned points in this period yet.'
                : 'Nobody has joined the leaderboard yet.'}
            </div>
          ) : (
            <ol className={`${CARD} divide-y divide-black/8 overflow-hidden dark:divide-white/8`} aria-label="Leaderboard">
              {board.rows.map((r) => <Row key={`${r.rank}-${r.handle ?? r.displayName}`} r={r} unit={unit} />)}
            </ol>
          )}
          {board.me && !inRows && (
            <div>
              <p className={`mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>Your position</p>
              <ol className={`${CARD} overflow-hidden`}><Row r={board.me} unit={unit} /></ol>
            </div>
          )}
          <details className={`${CARD} group p-4`}>
            <summary className="flex min-h-[28px] cursor-pointer list-none items-center justify-between text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
              How scoring works <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className={`mt-3 list-disc space-y-1.5 pl-5 text-xs ${MUTED}`}>
              {board.scoring.map((s) => <li key={s}>{s}</li>)}
            </ul>
          </details>
        </div>
      )}

      <FriendsPanel friends={friends} onChange={() => { loadFriends(); loadBoard(); }} />

      {profile?.optedIn && (
        <section ref={settingsRef as React.RefObject<HTMLElement>} id="leaderboard-settings" className={`${CARD} p-4`} aria-labelledby="lb-settings">
          <button type="button" onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen} className="flex min-h-[44px] w-full items-center justify-between text-left">
            <h3 id="lb-settings" className="font-display text-base font-bold">Your leaderboard profile</h3>
            <ChevronDown className={`h-4 w-4 transition ${settingsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {settingsOpen && (
            <div className="mt-3 space-y-4">
              <p className={`text-xs ${MUTED}`}>Shared with other leaderboard members: display name, optional handle, optional avatar and points. Never workout details.</p>
              <ProfileForm profile={profile} joining={false} onSaved={onSaved} autoFocus={openSettings} />
              <div className="border-t border-black/8 pt-4 dark:border-white/8">
                <InlineError message={leaveError} />
                <button type="button" disabled={leaving} onClick={() => void leave()} className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-500/30 px-4 text-xs font-semibold text-red-500 hover:bg-red-500/10">
                  {leaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Leave the leaderboard
                </button>
                <p className={`mt-1.5 text-[11px] ${MUTED}`}>You disappear from every board straight away. You can rejoin later.</p>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
