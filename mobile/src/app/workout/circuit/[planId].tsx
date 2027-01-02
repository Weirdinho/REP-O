/** Active circuit: stations in order, round after round, with work/rest timers, haptic cues and a saved summary. */
import { fromW, maxW, stepW, toW, vol, wUnit, wt } from '@shared/utils/units';
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { BackHandler, View, useWindowDimensions } from 'react-native';
import { Redirect, Stack, router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { errorMessage } from '@/lib/api';
import { queueStorage } from '@/lib/syncQueue';
import { syncRunner } from '@shared/utils/syncQueue';
import { calculateSessionMetrics } from '@shared/utils/fitnessMath';
import { useApp, useSettled } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import {
  buildWorkoutPayload, circuitReducer, completedRounds, createRunnerState, doneCount, formatClock, nextPosition, progressPct,
  runnerConfigFromPlan, slotKey, stationsFromPlan, targetLabel, upNext,
} from '@shared/utils/circuitLogic';
import { minimumWarning, missedMinimums, onFinishScreen, recordsTitle } from '@shared/utils/rewards';
import { makeClientId } from '@shared/utils/workoutDraftCore';
import type { RewardSummary } from '@shared/types/engagement';
import { RewardPanel } from '@/components/workout/RewardPanel';
import type { PersonalRecord, WorkoutPlan, WorkoutSession } from '@shared/types/repwise';
import { ExerciseFigure } from '@/components/ExerciseFigure';
import { NumStepper } from '@/components/workout/SetInputs';
import { useCircuitCues } from '@/components/circuit/useCircuitCues';
import {
  Badge, Button, Card, ConfirmSheet, EmptyState, Header, Icon, IconButton, Loading, ProgressBar, Screen, Text, success,
} from '@/components/ui';

const NOWHERE = 'Could not reach the server and could not store the circuit on this phone. Leave this screen open and save again once you are online.';

export default function CircuitScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { plans, featuredPlan, activePlan } = useApp();
  const plan =
    plans.find((p) => p.id === planId) ??
    (featuredPlan?.id === planId ? featuredPlan : null) ??
    (activePlan?.id === planId ? activePlan : null);
  const settled = useSettled(2500);
  if (!settled) return <Screen><Loading label="Loading circuit" /></Screen>;
  if (!plan) {
    return (
      <Screen>
        <Header title="Circuit" onBack={() => router.back()} />
        <EmptyState icon="alert-circle-outline" title="Circuit not found" body="This circuit may have been deleted." action={{ label: 'Go back', onPress: () => router.back() }} />
      </Screen>
    );
  }
  if (plan.kind !== 'circuit' || !plan.circuit) return <Redirect href={`/workout/${plan.id}`} />;
  if (plan.exercises.length === 0) {
    return (
      <Screen>
        <Header title={plan.title} onBack={() => router.back()} />
        <EmptyState icon="alert-circle-outline" title="No exercises in this circuit" body="Edit the circuit and add at least two exercises." action={{ label: 'Go back', onPress: () => router.back() }} />
      </Screen>
    );
  }
  return <ActiveCircuit plan={plan} />;
}

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const t = useTheme();
  return (
    <View style={{ width: '48%', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12 }}>
      <Text v="small" tone="muted">{label}</Text>
      <Text v="heading" style={{ fontFamily: fonts.mono }}>{value}</Text>
    </View>
  );
};

function ActiveCircuit({ plan }: { plan: WorkoutPlan }) {
  useKeepAwake();
  const t = useTheme();
  const { height } = useWindowDimensions();
  const { exercises, setActivePlan, setSessions, setPersonalRecords, refreshUserData, notify } = useApp();
  const cues = useCircuitCues();

  const [state, dispatch] = useReducer(circuitReducer, plan, (p) => createRunnerState(stationsFromPlan(p), runnerConfigFromPlan(p)));
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState<WorkoutSession | null>(null);
  const [rewards, setRewards] = useState<RewardSummary | null>(null);
  // One id for this circuit: saving again after a lost reply is the same workout, and it is rewarded once.
  const clientId = useRef(makeClientId());
  const [confirmExit, setConfirmExit] = useState(false);
  // Kept on this phone and sent while this screen is still open: it then shows the server's numbers and the XP.
  const waitingId = saved?.id.startsWith('local-') ? saved.id.slice(6) : null;
  useEffect(() => (waitingId ? syncRunner.onSynced(({ clientId: id, result }) => {
    const res = result as { session?: WorkoutSession; rewards?: RewardSummary | null } | null;
    if (id === waitingId && res?.session) { setRewards(res.rewards ?? null); setSaved(res.session); }
  }) : undefined), [waitingId]);
  useEffect(() => { const id = clientId.current; return () => { onFinishScreen.delete(id); }; }, []);
  const [below, setBelow] = useState({ open: false, title: 'Finish circuit?', body: '' });
  const [reps, setReps] = useState<number | undefined>();
  const [weight, setWeight] = useState<number | undefined>();
  const [distance, setDistance] = useState<number | undefined>();
  const [missing, setMissing] = useState<string | null>(null);

  const { stations, config, phase, round, index } = state;
  const running = phase === 'work' || phase === 'rest';
  const done = doneCount(state);

  useEffect(() => {
    setActivePlan(plan);
    return () => setActivePlan(null);
  }, [plan, setActivePlan]);

  // Clock: whole seconds are added from Date.now() deltas, so time stays right after the app was in the background.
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

  // Haptic cues: a phase change, and 3-2-1 on timed work and rest.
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
    if (counting && !state.paused && state.remaining >= 1 && state.remaining <= 3 && state.remaining !== prev.remaining) cues.countdownCue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round, index, state.restKind, state.remaining]);

  const exit = useCallback(() => {
    setActivePlan(null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [setActivePlan]);

  const needsConfirm = !saved && phase !== 'ready';
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (needsConfirm) setConfirmExit(true);
      else exit();
      return true;
    });
    return () => sub.remove();
  }, [needsConfirm, exit]);

  const current = stations[Math.min(index, stations.length - 1)];
  const upcoming = nextPosition(state);
  const focusStation = phase === 'rest' && upcoming ? stations[upcoming.index] : current;
  const focusCatalog = useMemo(() => exercises.find((e) => e.id === focusStation?.exerciseId), [exercises, focusStation?.exerciseId]);

  // Prefill the inputs whenever a new station starts (weight carries over from the previous round).
  useEffect(() => {
    if (phase !== 'work') return;
    const st = stations[index];
    const earlier = [...Array(round - 1).keys()].map((r) => state.results[slotKey(r + 1, index)]).filter((r) => r?.status === 'done').pop();
    setReps(st.targetReps);
    setWeight(earlier?.weightKg ?? (st.weightKg || undefined));
    setDistance(st.distanceM || undefined);
    setMissing(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, round, index]);

  const roundsDone = completedRounds(state);
  const pct = progressPct(state);

  const requestFinish = () => {
    if (done === 0) {
      notify('Complete at least one exercise before finishing. A circuit with nothing done cannot be saved.', 'error');
      return;
    }
    const warning = minimumWarning({ durationSec: state.activeSec, totalSets: done });
    if (warning) { setBelow({ open: true, ...warning }); return; }
    dispatch({ type: 'finish' });
  };

  const save = async () => {
    if (done === 0 || submitting) return;
    setSubmitting(true);
    try {
      const payload = buildWorkoutPayload(state, { clientId: clientId.current, planId: plan.id, title: plan.title, muscleGroupOf: (id) => exercises.find((e) => e.id === id)?.muscleGroup });
      // Like any other workout: without an answer it is kept on this phone and sent later, under the same id.
      onFinishScreen.add(clientId.current);
      const completedAt = new Date().toISOString(), out = await syncRunner.submit({ ...payload, clientId: clientId.current, completedAt }, plan.title);
      if (out.status === 'rejected') throw new Error(out.message || 'Failed to save circuit.');
      if (out.status === 'storage_failed') throw new Error(NOWHERE);
      if (out.status === 'synced') {
        const res = out.result as { session: WorkoutSession; personalRecords: PersonalRecord[]; rewards?: RewardSummary | null };
        setRewards(res.rewards ?? null);
        setSessions((prev) => (prev.some((s) => s.id === res.session.id) ? prev : [res.session, ...prev]));
        setPersonalRecords(res.personalRecords);
        setSaved(res.session);
        void refreshUserData();
      } else {
        try { await queueStorage.settled(); } catch { throw new Error(NOWHERE); }
        const exercises = payload.exercises as WorkoutSession['exercises'];
        setSaved({ id: `local-${clientId.current}`, userId: '', title: plan.title, kind: 'circuit', circuit: payload.circuit, durationSec: payload.durationSec, ...calculateSessionMetrics(exercises), exercises, notes: '', newPRs: [], completedAt });
      }
      success();
    } catch (err) {
      notify(errorMessage(err, 'Failed to save circuit.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const exitSheet = (
    <ConfirmSheet
      visible={confirmExit}
      title="Discard this circuit?"
      body={done > 0 ? `You have ${done} completed ${done === 1 ? 'exercise' : 'exercises'} that haven't been saved. Leaving now throws them away.` : 'Nothing has been logged yet. Leaving now ends this session without saving.'}
      confirmLabel="Discard circuit"
      destructive
      onConfirm={() => { setConfirmExit(false); exit(); }}
      onClose={() => setConfirmExit(false)}
    />
  );
  const belowSheet = <ConfirmSheet visible={below.open} title={below.title} body={below.body} confirmLabel="Finish now" cancelLabel="Keep going" onConfirm={() => { setBelow((b) => ({ ...b, open: false })); dispatch({ type: 'finish' }); }} onClose={() => setBelow((b) => ({ ...b, open: false }))} />;
  const screenOptions = <Stack.Screen options={{ gestureEnabled: false, animation: 'slide_from_bottom' }} />;

  // ------------------------------------------------------------ saved summary
  if (saved) {
    const s = saved, waiting = s.id.startsWith('local-');
    return (
      <Screen edges={['top', 'bottom']}>
        {screenOptions}
        <Card style={{ borderColor: t.accent, padding: 20, gap: 16 }}>
          <View>
            <Text v="caption" tone="accent">Circuit Complete</Text>
            <Text v="display">{s.title}</Text>
            <Text v="small" tone="muted">{waiting ? 'Saved on this phone. It is sent as soon as you are online, and your XP follows then.' : 'Logged and synced to your progress timeline.'}</Text>
          </View>
          {waiting ? null : <RewardPanel rewards={rewards} sessionId={s.id} missed={missedMinimums(s)} />}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Stat label="Rounds" value={`${s.circuit?.completedRounds ?? roundsDone} / ${s.circuit?.plannedRounds ?? config.rounds}`} />
            <Stat label="Total time" value={formatClock(s.durationSec)} />
            <Stat label="Stations done" value={String(s.totalSets)} />
            <Stat label="Volume" value={vol(s.totalVolumeKg)} />
          </View>
          {s.newPRs.length > 0 ? (
            <View style={{ borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: t.accent, padding: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="trophy" color={t.accentText} size={18} />
                <Text v="caption" tone="accent">{recordsTitle(s.newPRs)}</Text>
              </View>
              {s.newPRs.map((pr) => (
                <View key={pr.exerciseId} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1 }}>{pr.exerciseName}</Text>
                  <Text v="small" style={{ fontFamily: fonts.mono }}>{wt(pr.weightKg)} × {pr.reps}</Text>
                </View>
              ))}
            </View>
          ) : waiting ? null : (
            <Text v="small" tone="muted">No new personal records this session.</Text>
          )}
          <Button title="See progress" onPress={() => { setActivePlan(null); router.replace('/progress'); }} />
          <Button title="Done" variant="secondary" onPress={exit} />
        </Card>
      </Screen>
    );
  }

  // ------------------------------------------------------------ review before saving
  if (phase === 'finished') {
    return (
      <Screen edges={['top', 'bottom']}>
        {screenOptions}
        <Card style={{ padding: 20, gap: 16 }}>
          <View>
            <Text v="caption" tone="accent">Circuit finished</Text>
            <Text v="display">{plan.title}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Stat label="Rounds completed" value={`${roundsDone} / ${config.rounds}`} />
            <Stat label="Active time" value={formatClock(state.activeSec)} />
            <Stat label="Exercises done" value={String(done)} />
          </View>
          {done === 0 ? <Text v="small" tone="danger" accessibilityRole="alert">You did not complete any exercise, so this circuit cannot be saved.</Text> : null}
          <Button title={submitting ? 'Saving...' : 'Save circuit'} icon="checkmark" loading={submitting} disabled={done === 0} onPress={() => void save()} />
          <Button title="Discard" variant="ghost" onPress={() => setConfirmExit(true)} />
        </Card>
        {exitSheet}
      </Screen>
    );
  }

  // ------------------------------------------------------------ running
  const { round: upRound, indices } = upNext(state);
  const isRest = phase === 'rest';
  const isReady = phase === 'ready';
  const timed = !isRest && !isReady && current.mode === 'time';
  const restTotal = state.restKind === 'round' ? config.restBetweenRoundsSec : config.restBetweenExercisesSec;
  const lastRound = round >= config.rounds;
  const displayRound = isRest && state.restKind === 'round' ? round + 1 : round;
  const phaseLabel = isReady
    ? 'Ready to start'
    : isRest
    ? `Rest${state.restKind === 'round' ? ' between rounds' : ''}. Next: ${focusStation.name}`
    : `Round ${round} of ${config.rounds}. ${current.name}, ${targetLabel(current)}`;

  const primary = isReady ? (
    <Button title="Start circuit" icon="play" onPress={() => dispatch({ type: 'start' })} />
  ) : isRest ? (
    <Button title="Skip rest" icon="play-skip-forward" onPress={() => dispatch({ type: 'skipRest' })} />
  ) : (
    <Button
      title={timed ? 'Done early' : 'Done'}
      icon="checkmark"
      onPress={() => {
        // An empty box is asked about, not filled in with the target.
        if (current.mode === 'reps' && reps === undefined) return setMissing('Enter how many reps you did, or 0.');
        if (current.mode === 'distance' && !distance) return setMissing('Enter the distance you did.');
        dispatch({ type: 'done', reps: reps ?? 0, weightKg: weight ?? 0, distanceM: distance ?? 0 });
      }}
    />
  );

  return (
    <Screen
      keyboard
      edges={['top', 'bottom']}
      contentStyle={{ gap: 14, paddingBottom: 24 }}
      footer={<View style={{ padding: 12 }}>{primary}</View>}
    >
      {screenOptions}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <IconButton name="close" label="Exit active circuit" onPress={() => (needsConfirm ? setConfirmExit(true) : exit())} />
        <View style={{ flex: 1 }}>
          <Text v="heading" numberOfLines={1}>{plan.title}</Text>
          <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>
            {formatClock(state.activeSec)} · Round {Math.min(displayRound, config.rounds)}/{config.rounds} · {pct}%
          </Text>
        </View>
        <IconButton
          name={cues.muted ? 'notifications-off-outline' : 'notifications-outline'}
          label={cues.muted ? 'Turn haptic and vibration cues on' : 'Mute haptic and vibration cues'}
          onPress={() => cues.setMuted(!cues.muted)}
        />
        {running ? <Button title={state.paused ? 'Resume' : 'Pause'} icon={state.paused ? 'play' : 'pause'} variant="secondary" small onPress={() => dispatch({ type: state.paused ? 'resume' : 'pause' })} /> : null}
      </View>
      <ProgressBar value={pct / 100} />
      <Text accessibilityLiveRegion="polite" accessibilityLabel={phaseLabel} style={{ height: 0, width: 0, opacity: 0 }}>{phaseLabel}</Text>

      {focusCatalog ? <ExerciseFigure exercise={focusCatalog} maxHeight={height < 700 ? 150 : 220} autoPlay={!state.paused} /> : null}

      {isReady ? (
        <Card>
          <Text v="small" tone="muted">{config.rounds} rounds · {stations.length} exercises · {config.intensity}</Text>
          <Text v="title">Ready when you are</Text>
          <Text tone="soft">First up: <Text style={{ fontFamily: fonts.bodyBold }}>{current.name}</Text> · {targetLabel(current)}. Timed exercises start counting as soon as you press start.</Text>
          <Text v="small" tone="muted">Cues are haptic and vibration only (no sound).</Text>
        </Card>
      ) : isRest ? (
        <View style={{ backgroundColor: '#151917', borderWidth: 1, borderColor: t.accent, borderCurve: 'continuous', borderRadius: 16, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="timer-outline" color="#B7F36B" size={22} />
            <Text v="small" style={{ color: '#929B94', flex: 1 }}>
              {state.restKind === 'round' ? `Round ${round} done · rest before round ${round + 1}` : 'Rest between exercises'}
            </Text>
          </View>
          <Text accessibilityRole="timer" accessibilityLabel={`Rest remaining ${state.remaining} seconds`} style={{ fontFamily: fonts.mono, fontSize: 60, lineHeight: 66, color: '#B7F36B' }}>
            {formatClock(state.remaining)}
          </Text>
          <ProgressBar value={restTotal ? state.remaining / restTotal : 0} />
          <Text style={{ color: '#F4F6F2' }}>
            Next: <Text style={{ color: '#F4F6F2', fontFamily: fonts.bodyBold }}>{focusStation.name}</Text> · {targetLabel(focusStation)}
            {state.restKind === 'round' && upcoming ? ` · Round ${upcoming.round}` : ''}
          </Text>
          {state.paused ? <Text v="small" style={{ color: '#929B94' }}>Paused. Press Resume to continue.</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button title="+15s" variant="secondary" small onPress={() => dispatch({ type: 'addRest', seconds: 15 })} />
            <Button title="Repeat last" icon="repeat" variant="secondary" small onPress={() => dispatch({ type: 'repeat' })} />
            {state.restKind === 'exercise' ? <Button title={lastRound ? 'Finish round early' : 'Next round'} variant="secondary" small onPress={() => dispatch({ type: 'nextRound' })} /> : null}
          </View>
        </View>
      ) : (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text v="small" tone="muted">Round {round} of {config.rounds} · Exercise {index + 1} of {stations.length}</Text>
              <Text v="title">{current.name}</Text>
            </View>
            <Badge label="Work" />
          </View>
          <View style={{ alignItems: 'center', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 14, gap: 4 }}>
            <Text v="small" tone="muted">Target</Text>
            <Text style={{ fontFamily: fonts.mono, fontSize: 28, lineHeight: 34 }}>{targetLabel(current)}</Text>
            {timed ? (
              <Text accessibilityRole="timer" accessibilityLabel={`Time remaining ${state.remaining} seconds`} style={{ fontFamily: fonts.mono, fontSize: 64, lineHeight: 72, color: t.accentText }}>
                {formatClock(state.remaining)}
              </Text>
            ) : (
              <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{formatClock(state.stationElapsed)} on this exercise</Text>
            )}
          </View>
          {current.mode === 'reps' ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Text v="caption" tone="soft">Reps done</Text>
                <View style={{ flexDirection: 'row' }}><NumStepper label="Reps done" unit="1 rep" value={reps} onChange={(v) => { setReps(v); setMissing(null); }} step={1} max={1000} from={current.targetReps} placeholder={String(current.targetReps)} integer invalid={!!missing} /></View>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Text v="caption" tone="soft">Weight ({wUnit()})</Text>
                <View style={{ flexDirection: 'row' }}><NumStepper label={`Weight in ${wUnit()}, optional`} unit={`${stepW()} ${wUnit()}`} value={weight} onChange={setWeight} step={stepW()} max={maxW(1000)} floor={0} placeholder="none" show={toW} store={fromW} /></View>
              </View>
            </View>
          ) : null}
          {current.mode === 'distance' ? (
            <View style={{ gap: 6 }}>
              <Text v="caption" tone="soft">Distance done (m)</Text>
              <View style={{ flexDirection: 'row' }}><NumStepper label="Distance done in metres" unit="50 metres" value={distance} onChange={(v) => { setDistance(v); setMissing(null); }} step={50} max={50000} from={current.distanceM} placeholder={String(current.distanceM)} integer invalid={!!missing} /></View>
            </View>
          ) : null}
          {missing ? <Text v="small" tone="danger" accessibilityRole="alert">{missing}</Text> : null}
          {state.paused ? <Text v="small" tone="muted" accessibilityRole="alert">Paused. The timer is stopped. Press Resume to continue.</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button title="Skip exercise" icon="play-skip-forward" variant="secondary" small onPress={() => dispatch({ type: 'skip' })} />
            <Button title="Repeat" icon="repeat" variant="secondary" small onPress={() => dispatch({ type: 'repeat' })} />
            <Button title={lastRound ? 'Finish round early' : 'Next round'} variant="secondary" small onPress={() => dispatch({ type: 'nextRound' })} />
          </View>
        </Card>
      )}

      <Card>
        <Text v="heading">{isRest && state.restKind === 'round' ? `Round ${upRound}` : 'Up next this round'}</Text>
        {indices.length === 0 ? (
          <Text v="small" tone="muted">{lastRound ? 'That is the last exercise of the last round.' : 'Last exercise of this round.'}</Text>
        ) : (
          indices.map((i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Text v="small" numberOfLines={1} style={{ flex: 1 }}><Text v="small" tone="muted">{i + 1}. </Text>{stations[i].name}</Text>
              <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{targetLabel(stations[i])}</Text>
            </View>
          ))
        )}
      </Card>
      {running ? <Button title="Finish early" icon="flag-outline" variant="ghost" onPress={requestFinish} /> : null}
      {exitSheet}
      {belowSheet}
    </Screen>
  );
}
