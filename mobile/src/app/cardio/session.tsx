/** Active cardio session (timer or foreground GPS), then the finish review and the saved summary. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, View } from 'react-native';
import { router } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { activityInfo, deriveMetrics, formatPace } from '@shared/utils/cardioMath';
import {
  formatClock, formatDurationShort, movingSec, pauseActive, pausedSec, resumeActive, splitDuration, type ActiveCardio,
} from '@shared/utils/cardioClient';
import { buildCardioPayload, gpsProblemMessage, type DetailValues } from '@shared/utils/cardioForm';
import { announceBadges } from '@shared/utils/badgeToast';
import type { CardioSession, CardioSummary, CardioTrackingMethod } from '@shared/types/cardio';
import type { BadgeUnlock } from '@shared/types/engagement';
import { Badge, Button, Card, ConfirmSheet, EmptyState, ErrorBanner, Header, Loading, Screen, Text, success } from '@/components/ui';
import { SessionForm } from '@/components/cardio/SessionForm';
import { SavedCard } from '@/components/cardio/SavedCard';
import { SourceTag } from '@/components/cardio/shared';
import { useGpsTracker } from '@/components/cardio/useGpsTracker';
import { bumpCardioVersion, clearActiveSession, loadActiveSession, saveActiveSession } from '@/components/cardio/store';

interface Finished { active: ActiveCardio; movingSec: number; pausedSec: number }
interface SaveResult { session: CardioSession; newBadges: BadgeUnlock[]; summary: CardioSummary }

export default function CardioSessionScreen() {
  const [active, setActive] = useState<ActiveCardio | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [phase, setPhase] = useState<'running' | 'review' | 'saved'>('running');
  const [finished, setFinished] = useState<Finished | null>(null);
  const [saved, setSaved] = useState<CardioSession | null>(null);
  const activeRef = useRef<ActiveCardio | null>(null);

  useEffect(() => {
    let off = false;
    void loadActiveSession().then((s) => {
      if (off) return;
      activeRef.current = s;
      setActive(s);
      setLoaded(true);
    });
    return () => { off = true; };
  }, []);

  /** Single place that changes and persists the session, so a killed app can resume it. */
  const update = useCallback((fn: (s: ActiveCardio) => ActiveCardio) => {
    const cur = activeRef.current;
    if (!cur) return;
    const next = fn(cur);
    activeRef.current = next;
    setActive(next);
    void saveActiveSession(next);
  }, []);

  const leave = useCallback(() => {
    router.dismissTo('/cardio');
  }, []);

  const discard = useCallback(async () => {
    await clearActiveSession();
    activeRef.current = null;
    bumpCardioVersion();
    leave();
  }, [leave]);

  if (!loaded) return <Loading label="Opening your session…" />;
  if (!active && phase !== 'saved') {
    return (
      <Screen>
        <Header title="Cardio session" onBack={leave} />
        <EmptyState icon="timer-outline" title="No session in progress" body="Start a timer or GPS session from the Cardio screen." action={{ label: 'Go to Cardio', onPress: leave }} />
      </Screen>
    );
  }

  if (phase === 'saved' && saved) return <SavedScreen session={saved} onDone={leave} onAnother={() => router.dismissTo({ pathname: '/cardio', params: { start: String(Date.now()) } })} />;
  if (phase === 'review' && finished) {
    return (
      <ReviewScreen
        finished={finished}
        onSaved={(r) => { setSaved(r.session); setPhase('saved'); }}
        onBack={() => {
          update((s) => resumeActive(s, Date.now()));
          setPhase('running');
        }}
        onDiscard={discard}
      />
    );
  }
  return (
    <RunningScreen
      active={active!}
      update={update}
      onFinish={(f) => { setFinished(f); setPhase('review'); }}
      onDiscard={discard}
    />
  );
}

// ------------------------------------------------------------------ running

const RunningScreen: React.FC<{
  active: ActiveCardio;
  update: (fn: (s: ActiveCardio) => ActiveCardio) => void;
  onFinish: (f: Finished) => void;
  onDiscard: () => void;
}> = ({ active, update, onFinish, onDiscard }) => {
  useKeepAwake();
  const t = useTheme();
  const info = activityInfo(active.activity);
  const [now, setNow] = useState(() => Date.now());
  const [confirmExit, setConfirmExit] = useState(false);
  const [tooShort, setTooShort] = useState(false);
  const [recovered] = useState(() => Date.now() - active.startedAtMs > 15_000);
  const activeRef = useRef(active);
  activeRef.current = active;

  // Time is always derived from timestamps, so it is right after the app was in the background.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 500);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') tick(); });
    return () => { clearInterval(id); sub.remove(); };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setConfirmExit(true); return true; });
    return () => sub.remove();
  }, []);

  const paused = active.pausedAtMs !== null;
  const gps = useGpsTracker({
    enabled: active.method === 'gps' && !paused,
    activity: active.activity,
    getBase: () => ({ distanceKm: activeRef.current.distanceKm, elevationGainM: activeRef.current.elevationGainM }),
    onUpdate: (distanceKm, elevationGainM) => update((s) => (s.pausedAtMs !== null ? s : { ...s, distanceKm, elevationGainM })),
  });

  const moving = movingSec(active, now);
  const m = deriveMetrics(moving, active.distanceKm >= 0.02 ? active.distanceKm : undefined);
  const noFix = active.method === 'gps' && gps.watching && !gps.problem && now - (gps.lastFixAt ?? gps.startedWatchAt) > 20_000;
  const problem = gps.problem ? gpsProblemMessage(gps.problem, gps.accuracy) : null;
  const gpsFatal = !!problem?.fatal;

  const togglePause = () => {
    const ts = Date.now();
    update((s) => (s.pausedAtMs !== null ? resumeActive(s, ts) : pauseActive(s, ts)));
    setTooShort(false);
  };
  const finish = () => {
    const ts = Date.now();
    const closed = active.pausedAtMs !== null ? active : pauseActive(active, ts);
    const sec = movingSec(closed, ts);
    if (sec < 60) { setTooShort(true); return; }
    update(() => closed);
    onFinish({ active: closed, movingSec: sec, pausedSec: pausedSec(closed, ts) });
  };
  const toTimer = () => update((s) => ({ ...s, method: 'timer' }));

  return (
    <Screen edges={['top', 'bottom']} contentStyle={{ gap: 14 }}>
      <Header title={info.label} subtitle={active.method === 'gps' ? 'GPS session' : 'Timer session'} onBack={() => setConfirmExit(true)} right={<Badge label={paused ? 'Paused' : 'Running'} tone={paused ? 'muted' : 'accent'} />} />

      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <Text
          accessibilityRole="timer"
          accessibilityLabel={`Moving time ${formatDurationShort(moving)}`}
          style={{ fontFamily: fonts.mono, fontSize: 60, lineHeight: 68, color: paused ? t.muted : t.text }}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {formatClock(moving)}
        </Text>
        <Text v="small" tone="muted">Moving time{pausedSec(active, now) > 0 ? ` · paused ${formatClock(pausedSec(active, now))}` : ''}</Text>
      </Card>

      {active.method === 'gps' ? (
        <Card>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text v="small" tone="muted">Distance</Text>
              <Text v="title" style={{ fontFamily: fonts.mono }} accessibilityLabel={`Distance ${active.distanceKm.toFixed(2)} kilometres`}>{active.distanceKm.toFixed(2)} km</Text>
              <SourceTag source="recorded" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text v="small" tone="muted">{info.paceStyle === 'speed' ? 'Speed' : 'Pace'}</Text>
              <Text v="title" style={{ fontFamily: fonts.mono }}>
                {m.paceSecPerKm ? (info.paceStyle === 'speed' ? `${m.speedKmh?.toFixed(1)} km/h` : `${formatPace(m.paceSecPerKm)} /km`) : '–'}
              </Text>
            </View>
          </View>
          {info.usesElevation ? <Text v="small" tone="muted">Elevation gain: {Math.round(active.elevationGainM)} m (from GPS altitude)</Text> : null}
          {problem ? (
            <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ gap: 8 }}>
              <Text v="small" tone={gpsFatal ? 'danger' : 'muted'}>{problem.text}</Text>
              {gpsFatal ? (
                <>
                  {gps.canOpenSettings ? <Button small title="Open Settings" icon="settings-outline" variant="secondary" onPress={() => { void Linking.openSettings().catch(() => {}); }} /> : null}
                  <Button small title="Continue with timer only" variant="secondary" onPress={toTimer} />
                </>
              ) : null}
            </View>
          ) : noFix ? (
            <Text v="small" tone="muted" accessibilityLiveRegion="polite">{gpsProblemMessage('no_fix').text}</Text>
          ) : gps.watching ? (
            <Text v="small" tone="muted">GPS is on while this screen is open. Keep the app open for the best accuracy.</Text>
          ) : paused ? (
            <Text v="small" tone="muted">GPS tracking is paused with the session.</Text>
          ) : null}
        </Card>
      ) : (
        <Text v="small" tone="muted">You can add the distance, incline and calories when you finish.</Text>
      )}

      {recovered ? (
        <Text v="small" tone="muted">
          {active.method === 'gps'
            ? 'Session resumed. The clock counts from when you started; GPS distance is only recorded while the app is open.'
            : 'Session resumed. The clock counts from when you started.'}
        </Text>
      ) : null}
      {tooShort ? <ErrorBanner message="Sessions must be at least 1 minute of moving time to be saved. Keep going, or discard it." /> : null}

      <View style={{ flex: 1 }} />
      <Button title={paused ? 'Resume' : 'Pause'} icon={paused ? 'play' : 'pause'} variant={paused ? 'primary' : 'secondary'} onPress={togglePause} />
      <Button title="Finish" icon="checkmark" variant={paused ? 'secondary' : 'primary'} onPress={finish} />
      <Button title="Discard session" variant="ghost" onPress={() => setConfirmExit(true)} />

      <ConfirmSheet
        visible={confirmExit}
        title="Discard this session?"
        body="Leaving now throws away this session without saving it. To keep it, close this sheet and press Finish."
        confirmLabel="Discard session"
        destructive
        onConfirm={() => { setConfirmExit(false); onDiscard(); }}
        onClose={() => setConfirmExit(false)}
      />
    </Screen>
  );
};

// ------------------------------------------------------------------ review

const ReviewScreen: React.FC<{
  finished: Finished;
  onSaved: (r: SaveResult) => void;
  onBack: () => void;
  onDiscard: () => void;
}> = ({ finished, onSaved, onBack, onDiscard }) => {
  const { active } = finished;
  const { notify } = useApp();
  const info = activityInfo(active.activity);
  const gpsDistance = active.method === 'gps' && active.distanceKm >= 0.02 ? Math.round(active.distanceKm * 100) / 100 : undefined;
  const gpsElev = active.method === 'gps' && active.elevationGainM >= 1 ? Math.round(active.elevationGainM) : undefined;
  const [values, setValues] = useState<DetailValues>(() => ({
    ...splitDuration(finished.movingSec),
    distance: gpsDistance !== undefined ? String(gpsDistance) : '',
    incline: '',
    elevation: gpsElev !== undefined ? String(gpsElev) : '',
    calories: '',
    notes: '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const distanceEdited = useMemo(() => {
    if (gpsDistance === undefined) return false;
    return Math.abs(Number(values.distance.replace(',', '.')) - gpsDistance) > 0.004 || values.distance.trim() === '';
  }, [gpsDistance, values.distance]);

  const submit = async () => {
    if (saving) return;
    setError(null);
    // A GPS distance the person changed is their own number now, so it is saved as a timer session with an entered distance.
    const method: CardioTrackingMethod = active.method === 'gps' && distanceEdited ? 'timer' : active.method;
    let timezone: string | undefined;
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { timezone = undefined; }
    const built = buildCardioPayload({ activity: active.activity, method, startedAt: new Date(active.startedAtMs), values, pausedSec: finished.pausedSec, timezone });
    if ('error' in built) { setError(built.error); return; }
    setSaving(true);
    try {
      const res = await api<SaveResult>('/api/cardio', { method: 'POST', body: built.payload });
      await clearActiveSession();
      bumpCardioVersion();
      success();
      announceBadges(notify, res.newBadges);
      onSaved(res);
    } catch (err) {
      setError(errorMessage(err, 'Could not save this session. Your session is still here, try again.'));
    } finally {
      setSaving(false);
    }
  };

  const distanceHint =
    active.method === 'gps'
      ? gpsDistance !== undefined
        ? distanceEdited ? 'You changed the GPS distance, so it will be saved as entered.' : 'Recorded by GPS. Edit it if it looks wrong.'
        : 'GPS did not record a usable distance. Enter one if you know it.'
      : info.usesDistance ? 'Optional. For treadmills and bikes, enter the distance shown on the console.' : undefined;

  return (
    <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
      <Header title="Review session" subtitle={info.label} onBack={onBack} />
      <Text v="small" tone="muted">
        Check the numbers before saving. Duration is the moving time{finished.pausedSec >= 60 ? ` (you paused for ${Math.round(finished.pausedSec / 60)} min)` : ''}.
      </Text>
      <SessionForm
        activity={active.activity}
        values={values}
        onChange={(p) => setValues((v) => ({ ...v, ...p }))}
        distanceHint={distanceHint}
        elevationHint={active.method === 'gps' ? 'From GPS altitude when available. Edit if needed.' : 'Optional.'}
      />
      <ErrorBanner message={error} />
      <Button title="Save session" loading={saving} onPress={() => void submit()} />
      <Button title="Back to session" variant="secondary" disabled={saving} onPress={onBack} />
      <Button title="Discard" variant="ghost" disabled={saving} onPress={() => setConfirmDiscard(true)} />
      <ConfirmSheet
        visible={confirmDiscard}
        title="Discard without saving?"
        body="This session will be deleted from this device."
        confirmLabel="Discard session"
        destructive
        onConfirm={() => { setConfirmDiscard(false); onDiscard(); }}
        onClose={() => setConfirmDiscard(false)}
      />
    </Screen>
  );
};

const SavedScreen: React.FC<{ session: CardioSession; onDone: () => void; onAnother: () => void }> = ({ session, onDone, onAnother }) => (
  <Screen edges={['top', 'bottom']}>
    <SavedCard session={session} onDone={onDone} onAnother={onAnother} />
  </Screen>
);
