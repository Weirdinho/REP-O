/**
 * Training volume body map. Data: GET /api/progress/muscle-map (Free: week | month; custom ranges are Pro) and, for Pro,
 * GET /api/progress/muscle-map/:muscle. Everything is a count of the member's own logged sets, never measured activation.
 */
import { amount, toW } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useSyncStatus } from '@/lib/syncQueue';
import { useApp } from '@/state/AppContext';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, EmptyState, ErrorBanner, Field, Header, Icon, Row, Screen, Segmented, Sheet, Text, tap } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';
import { AnatomyInfoCard, AnatomyMap, IntensityLegend } from '@/components/anatomy/AnatomyMap';
import { nearestView, SHORT_LABELS, type BodyView, type FineMuscleId } from '@shared/data/anatomy/body';
import { FINE_MUSCLE_BY_ID, FINE_MUSCLE_IDS } from '@shared/data/anatomy/muscles';
import { VolumeCheck, GroupContext } from '@/components/insights/VolumeCheck';
import { useTrainingInsights } from '@/components/insights/useTrainingInsights';
import { groupOfMuscle } from '@shared/utils/muscleVolume';
import type { TrainingInsightsResponse } from '@shared/utils/insightsClient';
import {
  RANGE_PRESETS, exercisesTargeting, buildMapQuery, customRangeError, formatSets, hasTrainingData, intensityRecord, lastTrainedText, muscleTableRows, rankMuscles, sessionsKey,
  setsLabel as effectiveSetsLabel, shiftYmd as shiftYmdRaw, todayYmd, trainedMuscleIds, periodLabel,
  type MapPeriod, type MuscleDetailResponse, type MuscleMapResponse as MuscleMapOverview,
} from '@shared/utils/muscleMapClient';
import { Collapse } from '@/components/Collapse';
import { openPro } from '@/lib/pro';
import { MuscleDistribution, useInsights } from '@/components/ProgressInsights';

/** Step a YYYY-MM-DD field; unparseable text is left alone. */
function shiftYmd(v: string, days: number): string {
  try { return shiftYmdRaw(v, days); } catch { return v; }
}

const ROLE_NAME = { primary: 'Primary', secondary: 'Secondary', stabiliser: 'Stabilising' } as const;

const isLocked = (e: unknown) => e instanceof ApiError && e.status === 403 && (e.data?.code === 'PRO_REQUIRED' || e.data?.upgradeRequired === true);

// ---------------------------------------------------------------------------------------------------------------------
// Data hook: keeps previous data while refetching, ignores out-of-date responses
// ---------------------------------------------------------------------------------------------------------------------
function useMuscleMapData(query: string | null) {
  const [data, setData] = useState<MuscleMapOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedFor, setLockedFor] = useState<string | null>(null);
  const seq = useRef(0);
  const shownQuery = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!query) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const res = await api<MuscleMapOverview>(`/api/progress/muscle-map?${query}`);
      if (mine !== seq.current) return;
      shownQuery.current = query;
      setData(res);
      setLockedFor(null);
    } catch (e) {
      if (mine !== seq.current) return;
      if (isLocked(e)) setLockedFor(query);
      else setError(errorMessage(e, 'Could not load your body map.'));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [query]);

  // A different range must not show the previous range's numbers under the new header.
  const current = !!data && shownQuery.current === query;
  const before = useMemo(() => (query ? lastAnswer<MuscleMapOverview>(`/api/progress/muscle-map?${query}`) : null), [query]);
  return { data: current ? data : before, loading, error, locked: !!query && lockedFor === query, load };
}

// ---------------------------------------------------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------------------------------------------------
const Bar: React.FC<{ value: number }> = ({ value }) => {
  const t = useTheme();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surfaceAlt, overflow: 'hidden' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', backgroundColor: t.accent, borderRadius: 3 }} />
    </View>
  );
};

const MuscleRow = memo(function MuscleRow({ id, eff, direct, rel, onPress }: { id: FineMuscleId; eff: number; direct: number; rel: number; onPress: (id: FineMuscleId) => void }) {
  const t = useTheme();
  const label = FINE_MUSCLE_BY_ID[id].label;
  return (
    <Pressable
      onPress={() => { tap(); onPress(id); }}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${eff > 0 ? effectiveSetsLabel(eff) : 'no training'}`}
      accessibilityHint="Opens details"
      style={({ pressed }) => ({ minHeight: 48, paddingVertical: 8, gap: 6, opacity: pressed ? 0.8 : 1 })}
    >
      <Row style={{ justifyContent: 'space-between', gap: 8 }}>
        <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>{label}</Text>
        <Text v="mono" tone={eff > 0 ? 'accent' : 'muted'} style={{ fontSize: 13 }}>{eff > 0 ? `${formatSets(eff)} eff.` : 'none'}</Text>
        <Icon name="chevron-forward" size={16} color={t.muted} />
      </Row>
      <Bar value={rel} />
      {eff > 0 ? <Text v="caption" tone="muted">{formatSets(direct)} direct {direct === 1 ? 'set' : 'sets'}</Text> : null}
    </Pressable>
  );
});

const DateField: React.FC<{ label: string; value: string; onChange: (v: string) => void; error?: string | null }> = ({ label, value, onChange, error }) => (
  <View style={{ gap: 6 }}>
    <Field label={label} value={value} onChangeText={onChange} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} maxLength={10} error={error} accessibilityLabel={`${label}, format year-month-day`} />
    <Row style={{ gap: 8 }}>
      <Button title="− 1 day" variant="secondary" small onPress={() => onChange(shiftYmd(value, -1))} style={{ flex: 1 }} />
      <Button title="+ 1 day" variant="secondary" small onPress={() => onChange(shiftYmd(value, 1))} style={{ flex: 1 }} />
      <Button title="− 7" variant="secondary" small onPress={() => onChange(shiftYmd(value, -7))} style={{ flex: 1 }} />
      <Button title="+ 7" variant="secondary" small onPress={() => onChange(shiftYmd(value, 7))} style={{ flex: 1 }} />
    </Row>
  </View>
);

const ProLock: React.FC<{ title: string; body: string; onUpgrade: () => void }> = ({ title, body, onUpgrade }) => {
  const t = useTheme();
  return (
    <View style={{ gap: 8, padding: 14, borderCurve: 'continuous', borderRadius: radius.md, backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border }}>
      <Row style={{ gap: 8 }}>
        <Icon name="lock-closed" size={16} color={t.accentText} />
        <Text v="bodyStrong" style={{ flex: 1 }}>{title}</Text>
        <Badge label="Pro" />
      </Row>
      <Text v="small" tone="muted">{body}</Text>
      <Button title="See what Pro adds" icon="arrow-forward" small onPress={onUpgrade} />
    </View>
  );
};

const Fact: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const t = useTheme();
  return (
    <View style={{ width: '48%', padding: 12, borderCurve: 'continuous', borderRadius: radius.md, backgroundColor: t.surfaceAlt }} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text v="caption" tone="muted">{label}</Text>
      <Text v="heading">{value}</Text>
    </View>
  );
};

// ---------------------------------------------------------------------------------------------------------------------
// Muscle sheet
// ---------------------------------------------------------------------------------------------------------------------
const MuscleSheet: React.FC<{
  id: FineMuscleId | null;
  overview: MuscleMapOverview | null;
  query: string | null;
  isPro: boolean;
  onClose: () => void;
  onUpgrade: () => void;
  onOpenExercise: (id: string) => void;
  training: TrainingInsightsResponse | null;
}> = ({ id, overview, query, isPro, onClose, onUpgrade, onOpenExercise, training }) => {
  const { exercises } = useApp();
  const targeting = useMemo(() => (id ? exercisesTargeting(exercises, id, { limit: 8 }) : []), [exercises, id]);
  const group = id ? training?.muscles.items.find((x) => x.muscle === groupOfMuscle(id)) : undefined;
  const t = useTheme();
  const [detail, setDetail] = useState<MuscleDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setDetail(null); setErr(null); setLocked(false);
    if (!id || !isPro || !query) return;
    let alive = true;
    setLoading(true);
    api<MuscleDetailResponse>(`/api/progress/muscle-map/${id}?${query}`)
      .then((r) => { if (alive) setDetail(r); })
      .catch((e) => { if (!alive) return; if (isLocked(e)) setLocked(true); else setErr(errorMessage(e, 'Could not load muscle details.')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id, isPro, query, tick]);

  const stat = id ? overview?.muscles[id] : undefined;
  const a = detail?.analytics;
  const trend = useMemo(() => (a?.weeklyTrend ?? []).map((w) => ({ label: w.weekStart.slice(5), value: w.effectiveSets })), [a]);
  const history = (a?.topExercises ?? []).flatMap((e) => training?.strength.lifts.find((l) => l.exerciseId === e.id && l.points.length > 1) ?? []).slice(0, 3);
  const showLock = !isPro || locked;
  return (
    <Sheet visible={!!id} onClose={onClose} title={id ? SHORT_LABELS[id] : undefined}>
      {id ? (
        <>
          <Text v="heading" accessibilityLiveRegion="polite">{stat ? effectiveSetsLabel(stat.effectiveSets) : 'No data'}</Text>
          {stat && stat.effectiveSets > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <Fact label="Direct sets" value={formatSets(stat.directSets)} />
              <Fact label="Secondary sets" value={formatSets(stat.secondarySets)} />
              <Fact label="Stabiliser sets" value={formatSets(stat.stabiliserSets)} />
              <Fact label="Exercises" value={String(stat.exerciseCount)} />
              <Fact label="Sessions" value={String(stat.sessionCount)} />
              <Fact label="Last trained" value={lastTrainedText(stat.lastTrainedAt)} />
              {stat.topExercise ? <Fact label="Top exercise" value={stat.topExercise} /> : null}
            </View>
          ) : (
            <Text v="small" tone="muted">No counted sets for this muscle in the selected period.</Text>
          )}

          {group && training ? <GroupContext m={group} weeks={training.muscles.weeks} /> : null}

          {showLock ? (
            <ProLock
              title="Trend, frequency and history"
              body="Weekly trend, training frequency, primary vs secondary split, top contributing exercises and previous sessions are part of REPWISE Pro."
              onUpgrade={onUpgrade}
            />
          ) : loading && !detail ? (
            <Text v="small" tone="muted">Loading details…</Text>
          ) : err ? (
            <ErrorBanner message={err} onRetry={() => setTick((n) => n + 1)} />
          ) : a ? (
            <>
              <Card alt style={{ gap: 6 }}>
                <Text v="heading">Weekly trend</Text>
                <Text v="small" tone="muted">Effective sets per week (weeks start Monday; first and last can be partial).</Text>
                {trend.length > 0 ? <TrendLineChart data={trend} height={130} /> : null}
                <Text v="caption" tone="muted" accessibilityLabel={`Weekly values: ${trend.map((p) => `week of ${p.label}, ${formatSets(p.value)}`).join('; ')}`}>
                  {trend.map((p) => `${p.label}: ${formatSets(p.value)}`).join('  ·  ')}
                </Text>
              </Card>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Fact label="Frequency" value={`${formatSets(a.frequencyPerWeek)} days / week`} />
                <Fact label="Training days" value={String(a.trainingDays)} />
              </View>
              <Card alt style={{ gap: 8 }}>
                <Text v="heading">Primary vs secondary</Text>
                {(['primary', 'secondary', 'stabiliser'] as const).map((r) => (
                  <View key={r} style={{ gap: 4 }} accessible accessibilityLabel={`${ROLE_NAME[r]}: ${formatSets(a.contributions[r].sets)} sets, ${formatSets(a.contributions[r].effectiveSets)} effective`}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text v="small">{ROLE_NAME[r]}</Text>
                      <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{formatSets(a.contributions[r].sets)} sets → {formatSets(a.contributions[r].effectiveSets)} eff.</Text>
                    </Row>
                    <Bar value={a.effectiveSets > 0 ? a.contributions[r].effectiveSets / a.effectiveSets : 0} />
                  </View>
                ))}
              </Card>
              {a.topExercises.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text v="heading">Top contributing exercises</Text>
                  {a.topExercises.map((e) => (
                    <Card key={e.id} alt onPress={() => { onClose(); onOpenExercise(e.id); }} style={{ gap: 2 }}>
                      <Text v="bodyStrong">{e.name}</Text>
                      <Text v="small" tone="muted">{ROLE_NAME[e.role]} · {formatSets(e.sets)} sets · {formatSets(e.effectiveSets)} effective</Text>
                    </Card>
                  ))}
                </View>
              )}
              {history.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text v="heading">Performance on these exercises</Text>
                  {history.map((l) => (
                    <View key={l.exerciseId} style={{ gap: 2 }}>
                      <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                        <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>{l.name}</Text>
                        <Text v="mono" style={{ fontSize: 13 }}>{l.unit === 'kg' ? toW(l.points[0].value) : l.points[0].value} → {amount(l.current, l.unit)}</Text>
                      </Row>
                      <Text v="small" tone="muted">{l.note}</Text>
                    </View>
                  ))}
                </View>
              )}
              {a.recentSessions.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text v="heading">Previous sessions</Text>
                  {a.recentSessions.map((s) => (
                    <View key={s.sessionId} style={{ gap: 2, paddingVertical: 6, borderTopWidth: 1, borderTopColor: t.border }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{s.title}</Text>
                        <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{s.date}</Text>
                      </Row>
                      {s.exercises.map((e) => (
                        <Text key={e.id} v="small" tone="muted">{e.name} · {ROLE_NAME[e.role].toLowerCase()} · {formatSets(e.sets)} sets</Text>
                      ))}
                    </View>
                  ))}
                </View>
              )}
            </>
          ) : null}

          {targeting.length > 0 ? (
            <View>
              <Text v="heading">Exercises that train it</Text>
              {targeting.map(({ exercise, role }) => (
                <Pressable key={exercise.id} onPress={() => { onClose(); onOpenExercise(exercise.id); }} accessibilityRole="button" style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: t.border }}>
                  <Text v="body" style={{ flex: 1 }} numberOfLines={2}>{exercise.name}</Text>
                  <Text v="caption" tone="muted">{ROLE_NAME[role]}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <AnatomyInfoCard muscle={id} />
        </>
      ) : null}
    </Sheet>
  );
};

// ---------------------------------------------------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------------------------------------------------
export default function MuscleMapScreen() {
  const t = useTheme();
  const { user, sessions } = useApp();
  const isPro = user?.planTier === 'pro';
  const sync = useSyncStatus();
  const today = useMemo(() => todayYmd(), []);

  const [period, setPeriod] = useState<MapPeriod>('week');
  const [fromText, setFromText] = useState(() => shiftYmd(today, -29));
  const [toText, setToText] = useState(today);
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [view, setView] = useState<BodyView>('front');
  const [listView, setListView] = useState(false);
  const [selected, setSelected] = useState<FineMuscleId | null>(null);
  const [showMethod, setShowMethod] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (alive && on) setListView(true); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const customLocked = period === 'custom' && !isPro;
  const query = useMemo(() => {
    if (period === 'custom') return isPro && applied ? buildMapQuery({ period: 'custom', from: applied.from, to: applied.to }) : null;
    return buildMapQuery({ period });
  }, [period, isPro, applied]);

  const { data, loading, error, locked, load } = useMuscleMapData(query);

  // Refetch whenever the screen gains focus, and again when a workout is saved (sessions list) or a queued one syncs.
  const pending = sync.pendingItems.length;
  const refreshKey = useMemo(() => sessionsKey(sessions), [sessions]);
  useFocusEffect(useCallback(() => { void load(); }, [load, refreshKey, pending]));

  const training = useTrainingInsights(`${refreshKey}:${user?.planTier}`);

  const applyCustom = () => {
    const f = fromText.trim();
    const to = toText.trim();
    const err = customRangeError(f, to) ?? (to > today ? 'The end date cannot be in the future.' : null);
    setRangeError(err);
    if (!err) setApplied({ from: f, to });
  };

  const insights = useInsights();
  const openDetailPro = useCallback(() => { setSelected(null); openPro('muscle_detail'); }, []);
  const openRangePro = useCallback(() => openPro('muscle_map_range'), []);
  const openExercise = useCallback((id: string) => router.push(`/exercise/${id}`), []);

  const intensity = useMemo(() => intensityRecord(data), [data]);
  const valueLabel = useCallback((id: FineMuscleId) => (data?.muscles[id] && data.muscles[id]!.effectiveSets > 0 ? effectiveSetsLabel(data.muscles[id]!.effectiveSets) : 'no training'), [data]);
  const hover = useCallback((id: FineMuscleId) => `${SHORT_LABELS[id]} · ${valueLabel(id)}`, [valueLabel]);
  const ranking = useMemo(() => rankMuscles(data, 5), [data]);
  const top = ranking.most;
  const lows = ranking;
  const rows = useMemo(() => muscleTableRows(data), [data]);
  const hasData = hasTrainingData(data);
  const onPickMuscle = useCallback((id: FineMuscleId | null) => setSelected(id), []);

  // Show the side with the most training first (only the first time data arrives for a range).
  const autoViewed = useRef<string | null>(null);
  useEffect(() => {
    if (data && query && autoViewed.current !== query) {
      autoViewed.current = query;
      const ids = trainedMuscleIds(data);
      if (ids.length) setView(nearestView(ids));
    }
  }, [data, query]);

  const rangeText = data ? periodLabel(data.range, period) : null;

  return (
    <Screen onRefresh={load}>
      <Header title="Body map" subtitle="Sets for each muscle, from your logs" onBack={() => router.back()} />
      <Segmented
        options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'custom', label: isPro ? 'Custom' : 'Custom 🔒' }]}
        value={period}
        onChange={(v) => setPeriod(v as MapPeriod)}
      />

      {period === 'custom' && isPro ? (
        <Card style={{ gap: 12 }}>
          <Text v="heading">Custom range</Text>
          <Row style={{ gap: 8 }}>
            {RANGE_PRESETS.map((p) => (
              <Button key={p.days} title={p.label} small variant="secondary" style={{ flex: 1 }} onPress={() => { const from = shiftYmd(today, 1 - p.days); setFromText(from); setToText(today); setRangeError(null); setApplied({ from, to: today }); }} />
            ))}
          </Row>
          <DateField label="From" value={fromText} onChange={setFromText} />
          <DateField label="To" value={toText} onChange={setToText} error={rangeError} />
          <Button title="Show this range" onPress={applyCustom} loading={loading} />
        </Card>
      ) : null}

      {customLocked ? (
        <Card>
          <ProLock title="Custom date ranges" body="Pick any start and end date up to a year. Week and Month stay free." onUpgrade={openRangePro} />
        </Card>
      ) : locked ? (
        <Card>
          <ProLock title="Custom date ranges" body="Your plan does not include custom ranges. Week and Month stay free." onUpgrade={openRangePro} />
        </Card>
      ) : (
        <>
          <ErrorBanner message={error} onRetry={() => void load()} />
          {!data && loading ? (
            <Card><Text v="small" tone="muted" accessibilityLiveRegion="polite">Loading your body map…</Text></Card>
          ) : null}
          {period === 'custom' && !applied ? (
            <Card alt><Text v="small" tone="muted">Choose a start and end date, then tap “Show this range”.</Text></Card>
          ) : null}

          {data && !hasData ? (
            <Card>
              <EmptyState
                icon="body-outline"
                title="No completed sets in this period"
                body="Finish a workout and your body map will fill in from the sets you log. Warm-up sets and sets not marked done are not counted."
                action={{ label: 'Find a workout', onPress: () => router.push('/plans') }}
              />
              {rangeText ? <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>{rangeText}</Text> : null}
            </Card>
          ) : null}

          {data && hasData ? (
            <>
              <Card style={{ gap: 12 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Text v="heading">{period === 'week' ? 'Last 7 days' : period === 'month' ? 'Last 30 days' : 'Custom range'}</Text>
                    <Text v="small" tone="muted">{rangeText}{loading ? ' · updating…' : ''}</Text>
                  </View>
                  <Pressable
                    onPress={() => { tap(); setListView((v) => !v); }}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: listView }}
                    accessibilityLabel="List view"
                    style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: listView ? t.accent : t.border, backgroundColor: listView ? t.accent : t.surface }}
                  >
                    <Icon name={listView ? 'body-outline' : 'list'} size={16} color={listView ? t.onAccent : t.muted} />
                    <Text v="caption" style={{ color: listView ? t.onAccent : t.soft }}>{listView ? 'Body map' : 'List view'}</Text>
                  </Pressable>
                </Row>

                <Row style={{ gap: 10 }}>
                  <View style={{ flex: 1, padding: 12, borderCurve: 'continuous', borderRadius: radius.md, backgroundColor: t.surfaceAlt }} accessible accessibilityLabel={`${data.totals.sessions} sessions`}>
                    <Text v="caption" tone="muted">Sessions</Text>
                    <Text v="title">{data.totals.sessions}</Text>
                  </View>
                  <View style={{ flex: 1, padding: 12, borderCurve: 'continuous', borderRadius: radius.md, backgroundColor: t.surfaceAlt }} accessible accessibilityLabel={`${data.totals.completedSets} completed sets counted`}>
                    <Text v="caption" tone="muted">Completed sets</Text>
                    <Text v="title">{data.totals.completedSets}</Text>
                  </View>
                </Row>

                {listView ? (
                  <View accessibilityLabel="Muscles with effective sets">
                    {rows.map((r) => (
                      <MuscleRow key={r.id} id={r.id} eff={r.stat.effectiveSets} direct={r.stat.directSets} rel={r.stat.relativeIntensity} onPress={onPickMuscle} />
                    ))}
                  </View>
                ) : (
                  <>
                    <AnatomyMap view={view} onViewChange={setView} mode="heatmap" intensity={intensity} valueLabel={valueLabel} hoverLabel={hover} selected={selected} onSelect={onPickMuscle} />
                    <IntensityLegend lowLabel="Fewer sets" highLabel="Most sets" />
                    <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>Colour is relative to your own busiest muscle in this period. Tap a muscle for details.</Text>
                  </>
                )}
              </Card>

              <Card>
                <Text v="heading">Most trained</Text>
                {top.map((m, i) => {
                  const id = m.id;
                  return (
                    <Pressable key={id} onPress={() => setSelected(id)} accessibilityRole="button" accessibilityLabel={`${i + 1}. ${FINE_MUSCLE_BY_ID[id].label}, ${effectiveSetsLabel(m.effectiveSets)}`} style={{ minHeight: 44, justifyContent: 'center', gap: 4 }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <Text v="bodyStrong" style={{ flex: 1 }}>{i + 1}. {FINE_MUSCLE_BY_ID[id].label}</Text>
                        <Text v="mono" tone="accent" style={{ fontSize: 13 }}>{formatSets(m.effectiveSets)} eff.</Text>
                      </Row>
                      <Bar value={m.relativeIntensity} />
                    </Pressable>
                  );
                })}
              </Card>

              <Collapse title="Least and not trained">
                <Text v="small" tone="muted">{lows.untrained.length} of {FINE_MUSCLE_IDS.length} muscles had no counted sets in this period.</Text>
                {lows.least.length > 0 ? (
                  <View style={{ gap: 2 }}>
                    <Text v="label" tone="muted">Lowest, of the muscles you did train</Text>
                    {lows.least.map((m) => { const id = m.id; return (
                      <Pressable key={id} onPress={() => setSelected(id)} accessibilityRole="button" accessibilityLabel={`${FINE_MUSCLE_BY_ID[id].label}, ${effectiveSetsLabel(m.effectiveSets)}`} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text v="bodyStrong" style={{ flex: 1 }}>{FINE_MUSCLE_BY_ID[id].label}</Text>
                        <Text v="mono" tone="muted" style={{ fontSize: 13 }}>{formatSets(m.effectiveSets)} eff.</Text>
                      </Pressable>
                    ); })}
                  </View>
                ) : null}
                {lows.untrained.length > 0 ? (
                  <View style={{ gap: 6 }}>
                    <Text v="label" tone="muted">No counted sets</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {lows.untrained.map((id) => (
                        <Pressable key={id} onPress={() => setSelected(id)} accessibilityRole="button" accessibilityLabel={`${FINE_MUSCLE_BY_ID[id].label}, no training`} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderStyle: 'dashed', borderColor: t.muted, justifyContent: 'center' }}>
                          <Text v="caption" tone="soft">{SHORT_LABELS[id]}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
                <Text v="caption" tone="muted">This is not a target. How much each muscle needs depends on your own goals.</Text>
              </Collapse>

              {data.derivedExercises.length > 0 ? (
                <Card alt>
                  <Badge label="Less specific mapping" tone="muted" />
                  <Text v="small" tone="soft">
                    {data.derivedExercises.length} {data.derivedExercises.length === 1 ? 'exercise uses' : 'exercises use'} a broader muscle region because no detailed mapping exists yet: {data.derivedExercises.map((e) => e.name).join(', ')}. Their sets are spread across the whole region.
                  </Text>
                </Card>
              ) : null}
            </>
          ) : null}

          <VolumeCheck state={training} onOpenExercise={openExercise} />
          {insights.data?.advanced ? <MuscleDistribution rows={insights.data.advanced.muscleDistribution} /> : null}

          {data ? (
            <Card>
              <Pressable onPress={() => { tap(); setShowMethod((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: showMethod }} accessibilityLabel="How this is calculated" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text v="heading">How this is calculated</Text>
                <Icon name={showMethod ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
              </Pressable>
              {showMethod ? (
                <View style={{ gap: 8 }}>
                  <Text v="small" tone="soft">{data.method}</Text>
                  <Text v="small" tone="soft">• Counted: completed, non-warm-up sets in finished workouts.</Text>
                  <Text v="small" tone="soft">• Weights per set: primary muscle {formatSets(data.weights.primary)}, secondary {formatSets(data.weights.secondary)}, stabiliser {formatSets(data.weights.stabiliser)}.</Text>
                  <Text v="small" tone="soft">• Colour is relative to your own busiest muscle in this period.</Text>
                  <Text v="small" tone="soft">• It is not measured muscle activation, and not a recommendation for how much to train.</Text>
                </View>
              ) : null}
            </Card>
          ) : null}
        </>
      )}

      <MuscleSheet id={selected} overview={data} query={query} isPro={!!isPro} onClose={() => setSelected(null)} onUpgrade={openDetailPro} onOpenExercise={openExercise} training={training.data} />
    </Screen>
  );
}
