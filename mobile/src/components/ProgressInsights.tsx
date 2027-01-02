/** The cards of the Progress screens (GET /api/progress/insights). Each one is shown in exactly one place. */
import { lUnit, toLen, toW, totalIn, vol, wUnit, wt, wtDelta } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { api, errorMessage } from '@/lib/api';
import { fonts, useTheme } from '@/theme';
import { useApp } from '@/state/AppContext';
import { Button, Card, Chip, ChipRow, ErrorBanner, Icon, ProgressBar, Segmented, Text, Skeleton } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';
import { YearMap, useDayColors } from '@/components/ActivityCards';
import { changeLine, KIND_LABEL } from '@shared/utils/activityClient';
import type { CalendarDay, Consistency } from '@shared/utils/consistency';
import { mixLine, periodTotals, SUMMARY_PERIODS, type AdvancedInsights, type BasicInsights, type SummaryPeriod, type WorkoutMix } from '@shared/utils/insights';
import type { BodyMeasurement, WorkoutSession } from '@shared/types/repwise';

export type Insights = BasicInsights & { plan: 'free' | 'pro'; advanced: AdvancedInsights | null; workoutMix?: WorkoutMix };

/** Loaded on focus and again whenever a workout, measurement or target changes. */
export function useInsights() {
  const { user, sessions, measurements } = useApp();
  const [data, setData] = useState<Insights | null>(() => lastAnswer('/api/progress/insights'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try { setData(await api<Insights>('/api/progress/insights')); setError(null); } catch (e) { setError(errorMessage(e, 'Could not load your progress.')); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const has = data !== null;
  useEffect(() => { if (has) void load(); }, [sessions.length, measurements.length, user?.profile.targetWeightKg, user?.planTier]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, load };
}

function change(cur: number, prev: number): { label: string; dir: -1 | 0 | 1 } {
  if (cur === 0 && prev === 0) return { label: 'No activity', dir: 0 };
  if (prev === 0) return { label: 'New (none before)', dir: 1 };
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return { label: 'Same as before', dir: 0 };
  return { label: `${pct > 0 ? '▲ +' : '▼ '}${pct}%`, dir: pct > 0 ? 1 : -1 };
}

const Metric: React.FC<{ label: string; cur: number; prev?: number; unit?: string }> = ({ label, cur, prev, unit }) => {
  const t = useTheme();
  const c = prev === undefined ? null : change(cur, prev);
  return (
    <View style={{ width: '48%', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12, gap: 2 }}>
      <Text v="small" tone="muted">{label}</Text>
      <Text v="heading" style={{ fontFamily: fonts.mono }}>{cur.toLocaleString()}{unit ? ` ${unit}` : ''}</Text>
      {c ? <Text v="caption" style={{ color: c.dir > 0 ? t.accentText : t.muted }}>{c.label}</Text> : null}
    </View>
  );
};

/** One card for how much was trained, for the period the person picks, against the one before. */
export const SummaryCard: React.FC<{ summary: BasicInsights['summary']; sessions: WorkoutSession[]; mix?: WorkoutMix }> = ({ summary, sessions, mix }) => {
  const [period, setPeriod] = useState<SummaryPeriod>('week');
  const info = SUMMARY_PERIODS.find((p) => p.id === period)!;
  const { cur, prev } = useMemo(() => periodTotals(summary, sessions, period), [summary, sessions, period]);
  const mixed = mixLine(mix);
  return (
    <Card>
      <Text v="heading">{info.title}</Text>
      <Text v="small" tone="muted">Compared with {info.vs}</Text>
      <Segmented options={SUMMARY_PERIODS.map((p) => ({ value: p.id, label: p.label }))} value={period} onChange={(v) => setPeriod(v as SummaryPeriod)} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
        <Metric label="Workouts" cur={cur.workouts} prev={prev?.workouts} />
        <Metric label="Volume" cur={totalIn(cur.volumeKg, 'kg')} prev={prev ? totalIn(prev.volumeKg, 'kg') : undefined} unit={wUnit()} />
        <Metric label="Sets" cur={cur.sets} prev={prev?.sets} />
        <Metric label="Records" cur={cur.prs} prev={prev?.prs} />
      </View>
      {mixed ? <Text v="small" tone="muted">Last 30 days: {mixed}</Text> : null}
    </Card>
  );
};

const ConsistencyChart: React.FC<{ weeks: BasicInsights['consistency']['weeks']; target: number }> = ({ weeks, target }) => {
  const t = useTheme();
  const [w, setW] = useState(320);
  const h = 140, padB = 20, padT = 14, gap = 6;
  const max = Math.max(target, ...weeks.map((x) => x.workouts), 1);
  const bw = (w - gap * (weeks.length - 1)) / weeks.length;
  const y = (v: number) => padT + (1 - v / max) * (h - padT - padB);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width || 320)}>
      <Svg width={w} height={h} accessibilityLabel={`Workouts per week for the last 12 weeks, target ${target} per week`}>
        {weeks.map((wk, i) => {
          const x = i * (bw + gap);
          const met = wk.workouts >= target;
          const bh = Math.max(wk.workouts > 0 ? 3 : 1.5, h - padB - y(wk.workouts));
          return (
            <React.Fragment key={wk.weekStart}>
              <Rect x={x} y={h - padB - bh} width={bw} height={bh} rx={3} fill={wk.workouts === 0 ? t.border : '#B7F36B'} opacity={wk.workouts === 0 ? 1 : met ? 1 : 0.45} />
              {wk.workouts > 0 ? <SvgText x={x + bw / 2} y={h - padB - bh - 3} fontSize={10} fill={t.muted} textAnchor="middle">{wk.workouts}</SvgText> : null}
              {i % 3 === 0 || i === weeks.length - 1 ? <SvgText x={x + bw / 2} y={h - 5} fontSize={9} fill={t.muted} textAnchor="middle">{wk.weekStart.slice(5)}</SvgText> : null}
            </React.Fragment>
          );
        })}
        <Line x1={0} x2={w} y1={y(target)} y2={y(target)} stroke={t.text} strokeWidth={1} strokeDasharray="4 4" opacity={0.7} />
      </Svg>
      <Text v="caption" tone="muted">Dashed line = your target ({target}/week). Solid bars met it.</Text>
    </View>
  );
};

/** Score, this week, streak and the last 12 weeks in one place. */
export const ConsistencyCard: React.FC<{ c: BasicInsights['consistency']; score?: Consistency; planned?: string }> = ({ c, score, planned }) => {
  const t = useTheme();
  const [how, setHow] = useState(false);
  const change = score ? changeLine(score) : null;
  return (
    <Card>
      <Text v="heading">Consistency</Text>
      {score && score.score !== null ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text v="display">{score.score}</Text><Text v="small" tone="muted" style={{ flex: 1 }}>of 100</Text><Text v="bodyStrong">{score.label}</Text>
        </View>
      ) : null}
      {score ? <Text v="small">{score.note}{change ? ` ${change}` : ''}</Text> : null}
      {planned ? <Text v="small" tone="muted">{planned}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([
          ['This week', `${c.thisWeekWorkouts} of ${c.targetPerWeek}`],
          ['Week streak', String(c.weekStreak)],
          ['Last workout', c.daysSinceLastWorkout === null ? '–' : c.daysSinceLastWorkout === 0 ? 'Today' : `${c.daysSinceLastWorkout}d ago`],
        ] as const).map(([l, v]) => (
          <View key={l} style={{ flex: 1, backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 10 }}>
            <Text v="caption" tone="muted">{l}</Text>
            <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{v}</Text>
          </View>
        ))}
      </View>
      <Text v="small" tone="muted">Workouts per week, last 12 weeks. {c.avgPerWeek} on average.</Text>
      <ConsistencyChart weeks={c.weeks} target={c.targetPerWeek} />
      <Button small variant="ghost" title={how ? 'Hide' : 'How this is counted'} onPress={() => setHow((v) => !v)} />
      {how ? <Text v="caption" tone="muted">The score is the share of your weekly target you trained, averaged over up to eight full weeks. Training more than your target does not raise it, so rest days never cost you.</Text> : null}
    </Card>
  );
};

const MonthView: React.FC<{ sessions: WorkoutSession[]; days?: CalendarDay[] }> = ({ sessions, days: active }) => {
  const t = useTheme();
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      const d = new Date(s.completedAt);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return map;
  }, [sessions]);
  const kinds = useMemo(() => new Map((active ?? []).map((d) => [d.date, d.kind])), [active]);
  const dot = useDayColors();
  const [picked, setPicked] = useState(now.getDate());
  const first = new Date(cursor.y, cursor.m, 1);
  const days = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: Array<number | null> = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  let inMonth = 0;
  for (let d = 1; d <= days; d++) if (counts.has(`${cursor.y}-${cursor.m}-${d}`)) inMonth++;
  const isCurrent = cursor.y === now.getFullYear() && cursor.m === now.getMonth();
  const ymd = (d: number) => `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const kindOf = (d: number) => (counts.has(`${cursor.y}-${cursor.m}-${d}`) ? 'workout' as const : kinds.get(ymd(d)) ?? null);
  const pickedDay = Math.min(picked, days), pickedKind = kindOf(pickedDay);
  const pickedSessions = sessions.filter((s) => { const d = new Date(s.completedAt); return d.getFullYear() === cursor.y && d.getMonth() === cursor.m && d.getDate() === pickedDay; });
  const shift = (n: number) => setCursor((c) => { const d = new Date(c.y, c.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel="Previous month" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevron-back" />
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text v="heading">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
          <Text v="small" tone="muted">{inMonth} {inMonth === 1 ? 'day' : 'days'} trained</Text>
        </View>
        <Pressable onPress={() => shift(1)} disabled={isCurrent} accessibilityRole="button" accessibilityLabel="Next month" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: isCurrent ? 0.3 : 1 }}>
          <Icon name="chevron-forward" />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Text key={i} v="caption" tone="muted" style={{ flex: 1, textAlign: 'center' }}>{d}</Text>)}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
            const kind = d ? kindOf(d) : null;
            const today = isCurrent && d === now.getDate(), on = d === pickedDay;
            return (
              <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                {d ? (
                  <Pressable
                    onPress={() => setPicked(d)} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={`${first.toLocaleDateString(undefined, { month: 'long' })} ${d}, ${kind ? KIND_LABEL[kind].toLowerCase() : 'nothing logged'}`}
                    style={{ width: 40, height: 44, borderCurve: 'continuous', borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: on ? t.accent : 'transparent', borderWidth: today && !on ? 1 : 0, borderColor: t.accentText }}
                  >
                    <Text v="small" style={{ color: on ? t.onAccent : t.text, fontFamily: on ? fonts.bodyBold : fonts.body }}>{d}</Text>
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: kind ? (on ? t.onAccent : dot[kind]) : 'transparent' }} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
      <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: t.border, paddingTop: 10 }} accessibilityLiveRegion="polite">
        <Text v="small">{new Date(cursor.y, cursor.m, pickedDay).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
        {pickedSessions.length ? pickedSessions.map((s) => <Text key={s.id} v="small" tone="muted">{s.title}: {s.totalSets} sets, {vol(s.totalVolumeKg)}, {Math.round(s.durationSec / 60)} min</Text>) : <Text v="small" tone="muted">{pickedKind ? KIND_LABEL[pickedKind] : 'Nothing logged this day.'}</Text>}
      </View>
    </>
  );
};

/** A month in detail, or the whole year. */
export const CalendarCard: React.FC<{ sessions: WorkoutSession[]; days?: CalendarDay[] }> = ({ sessions, days }) => {
  const [view, setView] = useState('month');
  const dot = useDayColors();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text v="heading">Calendar</Text>
        {days ? <View style={{ width: 170 }}><Segmented options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} value={view} onChange={setView} /></View> : null}
      </View>
      {view === 'year' && days ? <YearMap days={days} /> : <MonthView sessions={sessions} days={days} />}
      <View style={{ flexDirection: 'row', gap: 14 }}>
        {([['workout', 'Workout'], ['cardio', 'Cardio'], ['mobility', 'Mobility only']] as const).map(([k, l]) => <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: dot[k] }} /><Text v="caption" tone="muted">{l}</Text></View>)}
      </View>
    </Card>
  );
};

const TAPE = [['waistCm', 'Waist'], ['chestCm', 'Chest'], ['armCm', 'Arm'], ['thighCm', 'Thigh']] as const;
const RANGES = [{ value: '30', label: '1M' }, { value: '90', label: '3M' }, { value: '365', label: '1Y' }, { value: 'all', label: 'All' }];

/** Body weight against the goal, its history, and the latest tape measurements. */
export const BodyWeightCard: React.FC<{ bw: BasicInsights['bodyweight']; measurements: BodyMeasurement[]; onLog: () => void }> = ({ bw, measurements, onLog }) => {
  const t = useTheme();
  const [range, setRange] = useState('90');
  if (!bw) {
    return (
      <Card>
        <Text v="heading">Body weight</Text>
        <Text v="small" tone="muted">No weigh-ins yet. Log your weight to follow it here.</Text>
        <Button title="Log a measurement" icon="add" small onPress={onLog} />
      </Card>
    );
  }
  const cutoff = range === 'all' ? 0 : Date.now() - Number(range) * 86_400_000;
  const shown = measurements.filter((m) => Date.parse(m.date) >= cutoff);
  const tape = TAPE.map(([k, label]) => { const last = [...measurements].reverse().find((m) => m[k]); return last ? [label, `${toLen(last[k]!)} ${lUnit()}`] : null; }).filter((x): x is string[] => x !== null);
  return (
    <Card>
      <Text v="heading">Body weight</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {([['Start', bw.startKg], ['Current', bw.currentKg], ...(bw.targetKg ? [['Target', bw.targetKg]] : [])] as Array<[string, number]>).map(([l, v]) => (
          <View key={l}>
            <Text v="small" tone="muted">{l}</Text>
            <Text v="heading" style={{ fontFamily: fonts.mono }}>{wt(v)}</Text>
          </View>
        ))}
      </View>
      <Text v="small" tone="muted">{bw.changeKg === 0 ? 'No change since your first entry.' : `${wtDelta(bw.changeKg)} since your first entry.`}</Text>
      {bw.targetKg && bw.progressPct !== undefined ? (
        <>
          <ProgressBar value={bw.progressPct / 100} />
          <Text v="small">{bw.progressPct}% of the way to {wt(bw.targetKg)}</Text>
        </>
      ) : bw.targetKg ? <Text v="small" tone="muted">Your target is close to your starting weight, so the goal is to hold it.</Text> : <Button title="Set a target weight" variant="secondary" small onPress={() => router.push('/account')} />}
      {measurements.length > 1 ? (
        <>
          <Segmented options={RANGES} value={range} onChange={setRange} />
          <TrendLineChart data={shown.map((m) => ({ label: m.date.slice(5), value: toW(m.weightKg) }))} />
        </>
      ) : null}
      {tape.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, borderTopWidth: 1, borderTopColor: t.border, paddingTop: 12 }}>
          {tape.map(([l, v]) => <View key={l}><Text v="caption" tone="muted">{l}</Text><Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{v}</Text></View>)}
        </View>
      ) : null}
    </Card>
  );
};

type Point = { date: string; topWeightKg: number; bestE1RM: number };

/** Top weight and estimated 1RM of one exercise over time (Pro). */
export const ExerciseProgression: React.FC<{ trained: AdvancedInsights['trainedExercises'] }> = ({ trained }) => {
  const [sel, setSel] = useState(trained[0]?.exerciseId ?? '');
  const [metric, setMetric] = useState<'topWeightKg' | 'bestE1RM'>('bestE1RM');
  const [points, setPoints] = useState<Point[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!sel) return;
    let live = true;
    setPoints(null);
    setErr(null);
    api<{ points: Point[] }>(`/api/progress/exercise/${encodeURIComponent(sel)}`)
      .then((r) => live && setPoints(r.points))
      .catch((e) => {
        if (!live) return;
        setErr(errorMessage(e, 'Could not load progression.'));
      });
    return () => { live = false; };
  }, [sel, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card>
      <Text v="heading">Exercise progression</Text>
      {trained.length === 0 ? (
        <Text v="small" tone="muted">Log a few weighted workouts and your lifts will show up here.</Text>
      ) : (
        <>
          <ChipRow wrap>
            {trained.slice(0, 12).map((e) => <Chip key={e.exerciseId} label={e.name} selected={sel === e.exerciseId} onPress={() => setSel(e.exerciseId)} />)}
          </ChipRow>
          <Segmented options={[{ value: 'bestE1RM', label: 'Est. 1RM' }, { value: 'topWeightKg', label: 'Top weight' }]} value={metric} onChange={(v) => setMetric(v as typeof metric)} />
          {err ? <ErrorBanner message={err} onRetry={() => setTries((n) => n + 1)} /> : points === null ? (
            <Skeleton height={120} />
          ) : points.length === 0 ? (
            <Text v="small" tone="muted">No weighted sets logged for this exercise yet.</Text>
          ) : (
            <>
              <TrendLineChart data={points.map((p) => ({ label: p.date.slice(5, 10), value: toW(p[metric]) }))} />
              <Text v="caption" tone="muted">{points.length} session{points.length === 1 ? '' : 's'} · {wUnit()} · warm-ups excluded</Text>
            </>
          )}
        </>
      )}
    </Card>
  );
};

/** Which muscle groups get the work (Pro). */
export const MuscleDistribution: React.FC<{ rows: AdvancedInsights['muscleDistribution'] }> = ({ rows }) => {
  const t = useTheme();
  return (
    <Card>
      <Text v="heading">Share of your sets</Text>
      <Text v="small" tone="muted">By muscle group, last 30 days</Text>
      {rows.length === 0 ? (
        <Text v="small" tone="muted">No working sets in this period.</Text>
      ) : rows.map((m) => (
        <View key={m.group} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text v="small">{m.group}</Text>
            <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{m.sets} sets · {m.pct}%</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: t.surfaceAlt }}>
            <View style={{ width: `${Math.max(2, Math.min(100, m.pct))}%`, height: 8, borderRadius: 4, backgroundColor: t.accent }} />
          </View>
        </View>
      ))}
    </Card>
  );
};

/** The last 30 days in short (Pro). */
export const MonthlyReport: React.FC<{ report: AdvancedInsights['report'] }> = ({ report: r }) => (
  <Card>
    <Text v="heading">Monthly report</Text>
    <Text v="small" tone="muted">Last {r.periodDays} days</Text>
    {r.topLifts.length > 0 ? (
      <View style={{ gap: 4 }}>
        <Text v="caption" tone="soft">Top lifts</Text>
        {r.topLifts.map((l) => (
          <View key={l.name} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text v="small" style={{ flex: 1 }}>{l.name}</Text>
            <Text v="small" style={{ fontFamily: fonts.mono }}>{wt(l.weightKg)} × {l.reps}</Text>
          </View>
        ))}
      </View>
    ) : null}
    {r.mostTrained ? <Text v="small"><Text v="small" tone="muted">Most trained: </Text>{r.mostTrained}</Text> : null}
    {r.undertrained.length > 0 ? <Text v="small"><Text v="small" tone="muted">Undertrained: </Text>{r.undertrained.join(', ')}</Text> : null}
    {r.notes.map((n, i) => <Text key={i} v="small" tone="soft">• {n}</Text>)}
    {r.topLifts.length === 0 && r.notes.length === 0 && !r.mostTrained ? <Text v="small" tone="muted">Not enough training in this period for a report yet.</Text> : null}
  </Card>
);
