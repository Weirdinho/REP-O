import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { CloudOff, RefreshCw, CheckCircle2, AlertTriangle, Dumbbell } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { onFinishScreen } from '../utils/rewards';
import { ModalSheet } from './ModalSheet';
import { attachBrowserTriggers, syncRunner } from '../utils/syncQueue';
import { browserStorage, draftProgress, loadDraft, clearDraft } from '../utils/workoutDraft';
import { markResumeRequest } from '../utils/workoutResume';
import type { RewardSummary } from '../types/engagement.ts';
import type { PersonalRecord, WorkoutSession } from '../types/repwise';

type SaveResult = { session: WorkoutSession; personalRecords?: PersonalRecord[]; rewards?: RewardSummary | null; duplicate?: boolean };

const SHOW_SYNCED_MS = 4000;

/**
 * Says it when the numbers on the screen are from the last visit: at once when the server does not answer, after a moment when it is only slow.
 * It floats, so nothing on the page moves when it comes and goes. Without any connection OfflineIndicator says it instead.
 */
export const FreshnessChip: React.FC<{ state: 'live' | 'updating' | 'offline' }> = ({ state }) => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (state !== 'updating') return;
    const id = setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(id);
  }, [state]);
  if (state === 'live' || (state === 'updating' && !slow) || navigator.onLine === false) return null;
  return (
    <span role="status" data-testid="freshness-chip" className="pointer-events-none fixed left-1/2 top-[calc(var(--app-header)+0.5rem)] z-30 inline-flex min-h-[32px] -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-black/12 bg-white px-3 text-xs font-semibold text-[#5A635C] shadow-sm dark:border-white/12 dark:bg-[#151917] dark:text-[#C8CFC9] lg:left-[calc(50%+8rem)] lg:top-[calc(0.75rem+var(--sat))]">
      {state === 'offline' ? <CloudOff className="h-3.5 w-3.5" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
      {state === 'offline' ? 'From your last visit' : 'Updating'}
    </span>
  );
};

/** Owns the sync runner's lifecycle for the signed-in user and renders the small status chip. */
export const SyncStatusChip: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { user, notify, setSessions, setPersonalRecords } = useApp();
  const userId = user?.id;
  const state = useSyncExternalStore(syncRunner.subscribe, syncRunner.getState, syncRunner.getState);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId) return;
    syncRunner.configure({
      storage: browserStorage(),
      userId,
      send: (payload) => apiRequest<SaveResult>('/api/workouts', { method: 'POST', body: JSON.stringify(payload), retry: false }),
    });
    const detach = attachBrowserTriggers(syncRunner);
    void syncRunner.flush(false); // anything left from a previous visit
    return () => {
      detach();
      syncRunner.configure(null);
    };
  }, [userId]);

  // Global effect of a successful save (direct or retried): history, PRs, XP. Deduped by session id.
  useEffect(
    () =>
      syncRunner.onSynced(({ clientId, result }) => {
        const res = result as Partial<SaveResult> | null;
        if (!res?.session) return;
        const session = res.session;
        setSessions((prev) => (prev.some((s) => s.id === session.id) ? prev : [session, ...prev]));
        if (res.personalRecords) setPersonalRecords(res.personalRecords);
        // Synced in the background: say what it earned. New badges and levels get their own celebration.
        if (!onFinishScreen.has(clientId) && res.rewards && res.rewards.xpGained > 0) notify(`${session.title} synced: +${res.rewards.xpGained} XP.`, 'success');
      }),
    [notify, setSessions, setPersonalRecords],
  );

  // Hide the "Synced" chip after a few seconds.
  useEffect(() => {
    if (!state.lastSyncedAt) return;
    setNow(Date.now());
    const id = setTimeout(() => setNow(Date.now()), SHOW_SYNCED_MS + 50);
    return () => clearTimeout(id);
  }, [state.lastSyncedAt]);

  const showSynced = !!state.lastSyncedAt && now - state.lastSyncedAt < SHOW_SYNCED_MS && state.pending === 0 && !state.syncing;
  let label: string | null = null;
  let tone = 'border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]';
  let Icon: React.ComponentType<{ className?: string }> = CloudOff;
  if (state.syncing) {
    label = 'Syncing';
    Icon = RefreshCw;
  } else if (state.pending > 0) {
    label = 'Saved offline - will sync';
  } else if (showSynced) {
    label = 'Synced';
    Icon = CheckCircle2;
    tone = 'border-[#B7F36B]/60 text-[#3d6b0f] dark:text-[#B7F36B]';
  } else if (state.rejected.length > 0) {
    label = `${state.rejected.length} workout${state.rejected.length === 1 ? '' : 's'} not saved`;
    Icon = AlertTriangle;
    tone = 'border-red-500/50 text-red-700 dark:text-red-300';
  }
  if (!label) return null;
  const chip = `inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold whitespace-nowrap ${tone} ${className}`;
  const content = (
    <>
      <Icon className={`h-3.5 w-3.5 ${state.syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{label}</span>
      {state.pending > 1 && <span className="font-mono-tabular">({state.pending})</span>}
    </>
  );

  return (
    <>
      <span role="status">
        {state.rejected.length > 0 ? (
          <button type="button" data-testid="sync-chip" onClick={() => setOpen(true)} className={chip}>{content}</button>
        ) : (
          <span data-testid="sync-chip" className={chip}>{content}</span>
        )}
      </span>
      {open && (
        <ModalSheet
          title="Workouts that could not be saved"
          description="The server rejected these workouts, so retrying would not help. They are listed here so you can see what happened."
          onClose={() => setOpen(false)}
        >
          <ul className="space-y-3">
            {state.rejected.map((r) => (
              <li key={r.clientId} className="rounded-xl border border-red-500/30 p-3 space-y-2">
                <p className="font-display text-sm font-bold">{r.title}</p>
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">{r.error ?? 'Rejected by the server.'}</p>
                <button
                  type="button"
                  onClick={() => {
                    syncRunner.dismiss(r.clientId);
                    if (syncRunner.getState().rejected.length === 0) setOpen(false);
                  }}
                  className="min-h-[44px] rounded-lg border border-black/15 dark:border-white/15 px-3.5 text-xs font-semibold"
                >
                  Dismiss
                </button>
              </li>
            ))}
          </ul>
        </ModalSheet>
      )}
    </>
  );
};

/** Offered on the consumer screens when an unfinished workout was found on this device (reload, crash, closed tab). */
export const ResumeWorkoutBanner: React.FC = () => {
  const { user, startWorkoutPlan, activeWorkoutPlan } = useApp();
  const userId = user?.id;
  const [tick, setTick] = useState(0);
  void tick;
  const draft = !activeWorkoutPlan && userId ? loadDraft(browserStorage(), userId) : null;
  if (!draft || !userId) return null;
  const { completedSets, totalSets } = draftProgress(draft);
  return (
    <div
      role="region"
      aria-label="Unfinished workout"
      data-testid="resume-banner"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B7F36B]/50 bg-white dark:bg-[#151917] px-4 py-3"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Dumbbell className="h-5 w-5 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold">Resume workout: {draft.plan.title}</p>
          <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
            {completedSets}/{totalSets} sets logged on this device. Saved {new Date(draft.savedAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            markResumeRequest(draft.plan.id);
            startWorkoutPlan(draft.plan);
          }}
          className="min-h-[44px] rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
        >
          Resume workout
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Discard this unfinished workout? Its logged sets will be deleted from this device.')) {
              clearDraft(browserStorage(), userId);
              setTick((t) => t + 1);
            }
          }}
          className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-4 text-xs font-semibold"
        >
          Discard
        </button>
      </div>
    </div>
  );
};

