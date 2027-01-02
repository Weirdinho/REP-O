import { fromW, maxW, stepW, toW, vol, wUnit, wt } from '../utils/units';
import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Check, Pause, Play, Repeat, SkipForward, Timer, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ExerciseFigure } from '../components/figure/ExerciseFigure';
import { ModalSheet } from '../components/ModalSheet';
import { NumStepper } from '../components/workout/SetInputs';
import { useCircuitCues } from '../components/circuit/useCircuitCues';
import { calculateSessionMetrics } from '../utils/fitnessMath';
import { newClientId, syncRunner } from '../utils/syncQueue';
import { minimumWarning, missedMinimums, onFinishScreen, recordsTitle } from '../utils/rewards';
import { RewardPanel } from '../components/workout/RewardPanel';
import {
  buildWorkoutPayload,
  circuitReducer,
  completedRounds,
  createRunnerState,
  doneCount,
  formatClock,
  nextPosition,
  progressPct,
  runnerConfigFromPlan,
  slotKey,
  stationsFromPlan,
  targetLabel,
  upNext,
} from '../utils/circuitLogic';
import type { RewardSummary } from '../types/engagement';
import type { PersonalRecord, WorkoutPlan, WorkoutSession } from '../types/repwise';

const cardCls = 'rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]';
const smallBtn =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold disabled:opacity-50';

export const ActiveCircuit: React.FC<{ plan: WorkoutPlan }> = ({ plan }) => {
  const { exercises, closeActiveWorkout, registerBackAsk, markWorkoutSaved, setSessions, setPersonalRecords, setConsumerTab, notify } =
    useApp();

  const [state, dispatch] = useReducer(circuitReducer, plan, (p) =>
    createRunnerState(stationsFromPlan(p), runnerConfigFromPlan(p))
  );
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState<WorkoutSession | null>(null);
  const [rewards, setRewards] = useState<RewardSummary | null>(null);
  // One id for this circuit: saving again after a lost reply is the same workout, and it is rewarded once.
  const clientId = useRef(newClientId());
  const [confirmExit, setConfirmExit] = useState(false);
  useEffect(() => {
    registerBackAsk(() => setConfirmExit(true));
    return () => registerBackAsk(null);
  }, [registerBackAsk]);
  // Kept on this device and sent while this screen is still open: it then shows the server's numbers and the XP.
  const waitingId = saved?.id.startsWith('local-') ? saved.id.slice(6) : null;
  useEffect(() => (waitingId ? syncRunner.onSynced(({ clientId: id, result }) => {
    const res = result as { session?: WorkoutSession; rewards?: RewardSummary | null } | null;
    if (id === waitingId && res?.session) { setRewards(res.rewards ?? null); setSaved(res.session); }
  }) : undefined), [waitingId]);
  useEffect(() => { const id = clientId.current; return () => { onFinishScreen.delete(id); }; }, []);
  const [below, setBelow] = useState<ReturnType<typeof minimumWarning>>(null);
  const [reps, setReps] = useState<number | undefined>();
  const [weight, setWeight] = useState<number | undefined>();
  const [distance, setDistance] = useState<number | undefined>();
  const [missing, setMissing] = useState<string | null>(null);

  const { stations, config, phase, round, index } = state;
  const running = phase === 'work' || phase === 'rest';
  const cues = useCircuitCues(phase !== 'finished' && !saved);

  // ---- clock: accumulate whole seconds from timestamps so background-throttled timers stay accurate
  useEffect(() => {
    if (!running || state.paused) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const secs = Math.floor((now - last) / 1000);
      if (secs > 0) {
        last += secs * 1000;
        dispatch({ type: 'tick', seconds: secs });
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, state.paused]);

  // ---- warn before the tab is closed mid-circuit
  useEffect(() => {
    if (saved) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [saved]);

  // ---- sound / vibration cues
  const prevCue = useRef<{ key: string; remaining: number }>({ key: '', remaining: -1 });
  useEffect(() => {
    const key = `${phase}-${round}-${index}-${state.restKind ?? ''}`;
    const prev = prevCue.current;
    prevCue.current = { key, remaining: state.remaining };
    if (key !== prev.key) {
      if (prev.key !== '' && phase !== 'ready') cues.phaseCue();
      return;
    }
    const counting = phase === 'rest' || (phase === 'work' && stations[index]?.mode === 'time');
    if (counting && !state.paused && state.remaining >= 1 && state.remaining <= 3 && state.remaining !== prev.remaining) {
      cues.countdownCue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round, index, state.restKind, state.remaining]);

  const current = stations[Math.min(index, stations.length - 1)];
  const upcoming = nextPosition(state);
  const focusStation = phase === 'rest' && upcoming ? stations[upcoming.index] : current;
  const focusCatalog = useMemo(
    () => exercises.find((e) => e.id === focusStation?.exerciseId),
    [exercises, focusStation?.exerciseId]
  );

  // ---- prefill the inputs whenever a new station starts
  useEffect(() => {
    if (phase !== 'work') return;
    const st = stations[index];
    const earlier = [...Array(round - 1).keys()]
      .map((r) => state.results[slotKey(r + 1, index)])
      .filter((r) => r?.status === 'done')
      .pop();
    setReps(st.targetReps);
    setWeight(earlier?.weightKg ?? (st.weightKg || undefined));
    setDistance(st.distanceM || undefined);
    setMissing(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round, index]);

  const done = doneCount(state);
  const roundsDone = completedRounds(state);
  const pct = progressPct(state);

  const requestFinish = () => {
    if (done === 0) {
      notify('Complete at least one exercise before finishing. A circuit with nothing done cannot be saved.', 'error');
      return;
    }
    const warning = minimumWarning({ durationSec: state.activeSec, totalSets: done });
    if (warning) return setBelow(warning);
    dispatch({ type: 'finish' });
  };

  const handleSave = async () => {
    if (done === 0) {
      notify('Nothing was completed, so there is nothing to save. Discard this circuit or go back and do an exercise.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = buildWorkoutPayload(state, {
        clientId: clientId.current,
        planId: plan.id,
        title: plan.title,
        muscleGroupOf: (id) => exercises.find((e) => e.id === id)?.muscleGroup,
      });
      // Like any other workout: without an answer it is kept on this device and sent later, under the same id.
      onFinishScreen.add(clientId.current);
      const completedAt = new Date().toISOString(), outcome = await syncRunner.submit({ ...payload, clientId: clientId.current, completedAt }, plan.title);
      if (outcome.status === 'rejected') throw new Error(outcome.message || 'The server rejected this circuit.');
      if (outcome.status === 'storage_failed') throw new Error('Could not reach the server, and this browser cannot keep the circuit. Leave this screen open and save again once you are online.');
      if (outcome.status === 'synced') {
        const res = outcome.result as { session: WorkoutSession; personalRecords: PersonalRecord[]; rewards?: RewardSummary | null };
        setRewards(res.rewards ?? null);
        setSessions((prev) => (prev.some((s) => s.id === res.session.id) ? prev : [res.session, ...prev]));
        setPersonalRecords(res.personalRecords);
        setSaved(res.session);
      } else {
        const exercises = payload.exercises as WorkoutSession['exercises'];
        setSaved({ id: `local-${clientId.current}`, userId: '', title: plan.title, kind: 'circuit', circuit: payload.circuit, durationSec: payload.durationSec, ...calculateSessionMetrics(exercises), exercises, notes: '', newPRs: [], completedAt });
      }
      markWorkoutSaved();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save circuit.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const belowDialog = below && (
    <ModalSheet title={below.title} description={below.body} onClose={() => setBelow(null)}>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" data-autofocus onClick={() => setBelow(null)} className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold">Keep going</button>
        <button type="button" onClick={() => { setBelow(null); dispatch({ type: 'finish' }); }} className="min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C]">Finish now</button>
      </div>
    </ModalSheet>
  );

  const exitDialog = confirmExit && (
    <ModalSheet
      title="Discard this circuit?"
      description={
        done > 0
          ? `You have ${done} completed ${done === 1 ? 'exercise' : 'exercises'} that haven't been saved. Leaving now throws them away.`
          : 'Nothing has been logged yet. Leaving now ends this session without saving.'
      }
      onClose={() => setConfirmExit(false)}
    >
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          data-autofocus
          onClick={() => setConfirmExit(false)}
          className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold"
        >
          Keep going
        </button>
        <button
          type="button"
          onClick={() => {
            setConfirmExit(false);
            closeActiveWorkout();
          }}
          className="min-h-[44px] rounded-xl bg-red-600 px-5 text-sm font-semibold text-white"
        >
          Discard circuit
        </button>
      </div>
    </ModalSheet>
  );

  // ================================================================ saved summary
  if (saved) {
    const s = saved, waiting = s.id.startsWith('local-');
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="rounded-2xl border border-[#B7F36B]/50 bg-white dark:bg-[#151917] p-5 sm:p-7 space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">Circuit Complete</p>
            <h1 className="font-display text-3xl font-bold break-words">{s.title}</h1>
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">{waiting ? 'Saved on this device. It is sent as soon as you are online, and your XP follows then.' : 'Logged and synced to your progress timeline.'}</p>
          </div>
          {!waiting && <RewardPanel rewards={rewards} sessionId={s.id} missed={missedMinimums(s)} />}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Rounds" value={`${s.circuit?.completedRounds ?? roundsDone} / ${s.circuit?.plannedRounds ?? config.rounds}`} />
            <Stat label="Total time" value={formatClock(s.durationSec)} />
            <Stat label="Stations done" value={String(s.totalSets)} />
            <Stat label="Volume" value={vol(s.totalVolumeKg)} />
          </div>
          {s.newPRs.length > 0 ? (
            <div role="status" className="rounded-xl border border-[#B7F36B]/40 bg-[#B7F36B]/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#111412] dark:text-[#B7F36B]">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                <span>{recordsTitle(s.newPRs)}</span>
              </div>
              {s.newPRs.map((pr) => (
                <div key={pr.exerciseId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{pr.exerciseName}</span>
                  <span className="font-mono-tabular font-bold shrink-0">
                    {wt(pr.weightKg)} × {pr.reps}
                  </span>
                </div>
              ))}
            </div>
          ) : waiting ? null : (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">No new personal records this session.</p>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                closeActiveWorkout();
                setConsumerTab('progress');
              }}
              className="flex-1 min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C]"
            >
              See progress
            </button>
            <button
              type="button"
              onClick={() => {
                closeActiveWorkout();
                setConsumerTab('home');
              }}
              className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ================================================================ review before saving
  if (phase === 'finished') {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className={`${cardCls} p-5 sm:p-7 space-y-6`}>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">Circuit finished</p>
            <h1 className="font-display text-3xl font-bold break-words">{plan.title}</h1>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Stat label="Rounds completed" value={`${roundsDone} / ${config.rounds}`} />
            <Stat label="Active time" value={formatClock(state.activeSec)} />
            <Stat label="Exercises done" value={String(done)} />
          </div>
          {done === 0 && (
            <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-700 dark:text-amber-300">
              You did not complete any exercise, so this circuit cannot be saved.
            </p>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={submitting || done === 0}
              className="min-h-[44px] rounded-xl bg-[#B7F36B] px-6 text-sm font-semibold text-[#0B0D0C] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save circuit'}
            </button>
          </div>
        </div>
        {exitDialog}
      </div>
    );
  }

  // ================================================================ running
  const { round: upRound, indices } = upNext(state);
  const isRest = phase === 'rest';
  const isReady = phase === 'ready';
  const timed = !isRest && !isReady && current.mode === 'time';
  const restTotal = state.restKind === 'round' ? config.restBetweenRoundsSec : config.restBetweenExercisesSec;
  const lastRound = round >= config.rounds;
  const displayRound = isRest && state.restKind === 'round' ? round + 1 : round;
  const announce = isReady
    ? 'Ready to start'
    : isRest
    ? `Rest ${state.restKind === 'round' ? 'between rounds' : ''}. Next: ${focusStation.name}`
    : `Round ${round} of ${config.rounds}. ${current.name}, ${targetLabel(current)}`;

  return (
    <div className="space-y-4 sm:space-y-5">
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      {/* Top control strip */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${cardCls} px-3 sm:px-4 py-3`}>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setConfirmExit(true)}
            aria-label="Exit active circuit"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold truncate">{plan.title}</p>
            <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
              {formatClock(state.activeSec)} · Round {Math.min(displayRound, config.rounds)} of {config.rounds} · {pct}%
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => cues.setMuted(!cues.muted)}
            aria-pressed={cues.muted}
            aria-label={cues.muted ? 'Unmute sound and vibration cues' : 'Mute sound and vibration cues'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-black/12 dark:border-white/12"
          >
            {cues.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          {running && (
            <button type="button" onClick={() => dispatch({ type: state.paused ? 'resume' : 'pause' })} className={smallBtn}>
              {state.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span>{state.paused ? 'Resume' : 'Pause'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={requestFinish}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Finish early</span>
          </button>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Circuit progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden"
      >
        <div className="h-full bg-[#B7F36B] transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="order-2 lg:order-1 lg:col-span-5">{focusCatalog && <ExerciseFigure exercise={focusCatalog} />}</div>

        <div className="order-1 lg:order-2 lg:col-span-7 space-y-4 sm:space-y-5">
          {isReady ? (
            <div className={`${cardCls} p-5 space-y-4`}>
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                {config.rounds} rounds · {stations.length} exercises · {config.intensity}
              </p>
              <h2 className="font-display text-2xl font-bold">Ready when you are</h2>
              <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
                First up: <strong className="text-[#111412] dark:text-[#F4F6F2]">{current.name}</strong> · {targetLabel(current)}.
                Timed exercises start counting as soon as you press start.
              </p>
              <button
                type="button"
                data-autofocus
                onClick={() => {
                  cues.unlock();
                  dispatch({ type: 'start' });
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-6 text-sm font-semibold text-[#0B0D0C] sm:w-auto"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start circuit</span>
              </button>
            </div>
          ) : isRest ? (
            <div className="space-y-3 rounded-2xl border border-[#B7F36B]/50 bg-[#151917] px-4 sm:px-5 py-4 text-[#F4F6F2]">
              <div className="flex items-center gap-2.5">
                <Timer className="h-5 w-5 text-[#B7F36B]" aria-hidden="true" />
                <p className="text-xs text-[#929B94]">
                  {state.restKind === 'round' ? `Round ${round} done · rest before round ${round + 1}` : 'Rest between exercises'}
                </p>
              </div>
              <p
                className="font-mono-tabular text-6xl sm:text-7xl font-bold text-[#B7F36B]"
                role="timer"
                aria-label="Rest remaining"
              >
                {formatClock(state.remaining)}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div
                  className="h-full bg-[#B7F36B] transition-all duration-1000 ease-linear"
                  style={{ width: `${restTotal ? Math.min(100, (state.remaining / restTotal) * 100) : 0}%` }}
                />
              </div>
              <p className="text-sm text-[#F4F6F2]">
                Next: <strong>{focusStation.name}</strong> · {targetLabel(focusStation)}
                {state.restKind === 'round' && upcoming ? ` · Round ${upcoming.round}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'addRest', seconds: 15 })}
                  className="min-h-[44px] rounded-lg border border-white/15 px-3.5 font-mono-tabular text-xs font-semibold"
                >
                  +15s
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'skipRest' })}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>Skip rest</span>
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'repeat' })}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 px-3.5 text-xs font-semibold"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Repeat last</span>
                </button>
                {state.restKind === 'exercise' && (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'nextRound' })}
                    className="min-h-[44px] rounded-lg border border-white/15 px-3.5 text-xs font-semibold"
                  >
                    {lastRound ? 'Finish round early' : 'Next round'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className={`${cardCls} p-4 sm:p-5 space-y-4`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Round {round} of {config.rounds} · Exercise {index + 1} of {stations.length}
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-bold break-words">{current.name}</h2>
                </div>
                <span className="shrink-0 rounded-lg bg-[#B7F36B] px-2.5 py-1 text-xs font-bold text-[#0B0D0C]">WORK</span>
              </div>

              <div className="rounded-xl bg-black/4 dark:bg-white/4 p-4 text-center">
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Target</p>
                <p className="font-mono-tabular text-3xl font-bold mt-0.5">{targetLabel(current)}</p>
                {timed ? (
                  <p
                    className="font-mono-tabular text-6xl sm:text-7xl font-bold mt-2 text-[#3d6b0f] dark:text-[#B7F36B]"
                    role="timer"
                    aria-label="Time remaining"
                  >
                    {formatClock(state.remaining)}
                  </p>
                ) : (
                  <p className="font-mono-tabular text-sm mt-2 text-[#5A635C] dark:text-[#929B94]" aria-label="Time on this exercise">
                    {formatClock(state.stationElapsed)} on this exercise
                  </p>
                )}
              </div>

              {current.mode === 'reps' && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <p aria-hidden="true" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Reps done</p>
                    <NumStepper label="Reps done" unit="1 rep" value={reps} onChange={(v) => { setReps(v); setMissing(null); }} step={1} max={1000} from={current.targetReps} placeholder={String(current.targetReps)} integer invalid={!!missing} />
                  </div>
                  <div className="space-y-1">
                    <p aria-hidden="true" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Weight ({wUnit()})</p>
                    <NumStepper label={`Weight in ${wUnit()}, optional`} unit={`${stepW()} ${wUnit()}`} value={weight} onChange={setWeight} step={stepW()} max={maxW(1000)} floor={0} placeholder="none" show={toW} store={fromW} />
                  </div>
                </div>
              )}
              {current.mode === 'distance' && (
                <div className="space-y-1">
                  <p aria-hidden="true" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Distance done (m)</p>
                  <div className="sm:max-w-[14rem]"><NumStepper label="Distance done in metres" unit="50 metres" value={distance} onChange={(v) => { setDistance(v); setMissing(null); }} step={50} max={50000} from={current.distanceM} placeholder={String(current.distanceM)} integer invalid={!!missing} /></div>
                </div>
              )}

              {missing && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{missing}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    // An empty box is asked about, not counted as 0 repetitions.
                    if (current.mode === 'reps' && reps === undefined) return setMissing('Enter how many reps you did, or 0.');
                    if (current.mode === 'distance' && !distance) return setMissing('Enter the distance you did.');
                    dispatch({ type: 'done', reps: reps ?? 0, weightKg: weight ?? 0, distanceM: distance ?? 0 });
                  }}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-6 text-sm font-semibold text-[#0B0D0C] sm:flex-none"
                >
                  <Check className="h-4 w-4" />
                  <span>{timed ? 'Done early' : 'Done'}</span>
                </button>
                <button type="button" onClick={() => dispatch({ type: 'skip' })} className={smallBtn}>
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>Skip exercise</span>
                </button>
                <button type="button" onClick={() => dispatch({ type: 'repeat' })} className={smallBtn}>
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Repeat</span>
                </button>
                <button type="button" onClick={() => dispatch({ type: 'nextRound' })} className={smallBtn}>
                  <span>{lastRound ? 'Finish round early' : 'Next round'}</span>
                </button>
              </div>
              {state.paused && (
                <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
                  Paused. The timer is stopped. Press Resume to continue.
                </p>
              )}
            </div>
          )}

          {/* Up next */}
          <div className={`${cardCls} p-4 sm:p-5`}>
            <h3 className="font-display text-sm font-bold">
              {isRest && state.restKind === 'round' ? `Round ${upRound}` : 'Up next this round'}
            </h3>
            {indices.length === 0 ? (
              <p className="mt-2 text-sm text-[#5A635C] dark:text-[#929B94]">
                {lastRound ? 'That is the last exercise of the last round.' : 'Last exercise of this round.'}
              </p>
            ) : (
              <ol className="mt-2 divide-y divide-black/8 dark:divide-white/8">
                {indices.map((i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="font-mono-tabular text-[#5A635C] dark:text-[#929B94] mr-2">{i + 1}.</span>
                      {stations[i].name}
                    </span>
                    <span className="shrink-0 font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                      {targetLabel(stations[i])}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
      {exitDialog}
      {belowDialog}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3.5">
    <div className="text-xs text-[#5A635C] dark:text-[#929B94]">{label}</div>
    <div className="font-mono-tabular text-xl font-bold mt-1">{value}</div>
  </div>
);
