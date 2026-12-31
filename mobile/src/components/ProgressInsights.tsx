/** Progress insights (GET /api/progress/insights): summaries, consistency, body-weight goal, calendar and Pro analytics. */
import { toW, totalIn, wUnit, wt, wtDelta } from '@shared/utils/units';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { api, errorMessage } from '@/lib/api';
import { fonts, radius, useTheme } from '@/theme';
import { useApp } from '@/state/AppContext';
import { Badge, Button, Card, Chip, ChipRow, ErrorBanner, Icon, Loading, ProgressBar, Segmented, Text } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';
import { isProRequired } from '@/components/nutritionLocked';
import type { AdvancedInsights, BasicInsights, PeriodTotals } from '@shared/utils/insights';
import type { WorkoutSession } from '@shared/types/repwise';

/** Sessions in the last 30 days by type (a superset session is a strength session that used supersets). */
type WorkoutMix = { strength: number; circuit: number; superset: number; cardio: number };
type Insights = BasicInsights & { plan: 'free' | 'pro'; advanced: AdvancedInsights | null; workoutMix?: WorkoutMix };

const MIX_ROWS: Array<{ key: keyof WorkoutMix; label: string }> = [
  { key: 'strength', label: 'Strength' },
  { key: 'circuit', label: 'Circuits' },
  { key: 'superset', label: 'Supersets' },
  { key: 'cardio', label: 'Cardio' },
];

const TrainingMix: React.FC<{ mix: WorkoutMix }> = ({ mix }) => {
  const t = useTheme();
  const total = mix.strength + mix.circuit + mix.cardio;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text v="heading">Training mix (30 days)</Text>
          <Text v="small" tone="muted">Sessions by type. Supersets are strength sessions that used supersets.</Text>
        </View>
        <Button title="Open Cardio" variant="secondary" small onPress={() => router.push('/cardio')} />
      </View>
      {total === 0 ? (
        <Text v="small" tone="muted">No sessions in the last 30 days yet.</Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {MIX_ROWS.map((r) => (
            <View key={r.key} style={{ width: '48%', backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12 }} accessible accessibilityLabel={`${r.label}: ${mix[r.key]} sessions`}>
              <Text v="small" tone="muted">{r.label}</Text>
              <Text v="heading" style={{ fontFamily: fonts.mono }}>{mix[r.key]}</Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
};

function change(cur: number, prev: number): { label: string; dir: -1 | 0 | 1 } {
  if (cur === 0 && prev === 0) return { label: 'No activity', dir: 0 };
  if (prev === 0) return { label: 'New (none before)', dir: 1 };
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return { label: 'Same as before', dir: 0 };
  return { label: `${pct > 0 ? '▲ +' : '▼ '}${pct}%`, dir: pct > 0 ? 1 : -1 };
}

const Metric: React.FC<{ label: string; cur: number; prev: number; unit?: string }> = ({ label, cur, prev, unit }) => {
  const t = useTheme();
  const c = change(cur, prev);
  return (
    <View style={{ width: '48%', backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12, gap: 2 }}>
      <Text v="small" tone="muted">{label}</Text>
      <Text v="heading" style={{ fontFamily: fonts.mono }}>{cur.toLocaleString()}{unit ? ` ${unit}` : ''}</Text>
      <Text v="caption" style={{ color: c.dir > 0 ? t.accentText : t.muted }}>{c.label}</Text>
      <Text v="caption" tone="muted">before: {prev.toLocaleString()}{unit ? ` ${unit}` : ''}</Text>
    </View>
  );
};

const PeriodCard: React.FC<{ title: string; cur: PeriodTotals; prev: PeriodTotals; prevLabel: string }> = ({ title, cur, prev, prevLabel }) => (
  <Card>
    <Text v="heading">{title}</Text>
    <Text v="small" tone="muted">Compared with {prevLabel}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
      <Metric label="Workouts" cur={cur.workouts} prev={prev.workouts} />
      <Metric label="Volume" cur={totalIn(cur.volumeKg, 'kg')} prev={totalIn(prev.volumeKg, 'kg')} unit={wUnit()} />
      <Metric label="Sets" cur={cur.sets} prev={prev.sets} />
      <Metric label="New PRs" cur={cur.prs} prev={prev.prs} />
    </View>
  </Card>
);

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

const Calendar: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => {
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
  const first = new Date(cursor.y, cursor.m, 1);
  const days = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: Array<number | null> = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  let inMonth = 0;
  for (let d = 1; d <= days; d++) if (counts.has(`${cursor.y}-${cursor.m}-${d}`)) inMonth++;
  const isCurrent = cursor.y === now.getFullYear() && cursor.m === now.getMonth();
  const shift = (n: number) => setCursor((c) => { const d = new Date(c.y, c.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  return (
    <Card>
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
            const n = d ? counts.get(`${cursor.y}-${cursor.m}-${d}`) ?? 0 : 0;
            const today = isCurrent && d === now.getDate();
            return (
              <View key={i} style={{ flex: 1, alignItems: 'center', paddingVertical: 2 }}>
                {d ? (
                  <View
                    accessible
                    accessibilityLabel={`${first.toLocaleDateString(undefined, { month: 'long' })} ${d}${n ? `, ${n} workout${n > 1 ? 's' : ''}` : ''}`}
                    style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: n ? t.accent : 'transparent', borderWidth: today && !n ? 1 : 0, borderColor: t.accentText }}
                  >
                    <Text v="small" style={{ color: n ? t.onAccent : t.text, fontFamily: n ? fonts.bodyBold : fonts.body }}>{d}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </Card>
  );
};

const Block: React.FC<{ w?: number | `${number}%`; h: number }> = ({ w = '100%', h }) => {
  const t = useTheme();
  return <View style={{ width: w, height: h, borderRadius: 6, backgroundColor: t.surfaceAlt }} />;
};

const AdvancedLocked: React.FC = () => {
  const t = useTheme();
  return (
    <Card alt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
          <Icon name="lock-closed-outline" size={18} color={t.accentText} />
        </View>
        <Text v="heading" style={{ flex: 1 }}>Advanced analytics are part of Pro</Text>
      </View>
      {['Muscle distribution across your training', 'Exercise progression over time', 'Monthly report with what to focus on'].map((b) => (
        <View key={b} style={{ flexDirection: 'row', gap: 8 }}>
          <Icon name="checkmark" size={16} color={t.accentText} />
          <Text v="small" tone="soft" style={{ flex: 1 }}>{b}</Text>
        </View>
      ))}
      <View style={{ opacity: 0.55, gap: 8, marginVertical: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[0.7, 0.45, 0.3].map((f, i) => (
          <View key={i} style={{ height: 8, borderRadius: 4, backgroundColor: t.surface }}>
            <View style={{ width: `${f * 100}%`, height: 8, borderRadius: 4, backgroundColor: t.border }} />
          </View>
        ))}
        <Block h={60} />
      </View>
      <Button title="Upgrade to Pro" icon="arrow-forward" onPress={() => router.push('/subscription')} />
    </Card>
  );
};

type Point = { date: string; topWeightKg: number; bestE1RM: number };

const Progression: React.FC<{ trained: AdvancedInsights['trainedExercises']; onLocked: () => void }> = ({ trained, onLocked }) => {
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
        if (isProRequired(e)) onLocked();
        else setErr(errorMessage(e, 'Could not load progression.'));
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
            <View style={{ height: 120 }}><Loading /></View>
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

const Advanced: React.FC<{ data: AdvancedInsights; onLocked: () => void }> = ({ data, onLocked }) => {
  const t = useTheme();
  const r = data.report;
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text v="heading">Muscle distribution</Text>
        <Text v="small" tone="muted">Share of working sets, last {r.periodDays} days</Text>
        {data.muscleDistribution.length === 0 ? (
          <Text v="small" tone="muted">No working sets in this period.</Text>
        ) : data.muscleDistribution.map((m) => (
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
      <Progression trained={data.trainedExercises} onLocked={onLocked} />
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
    </View>
  );
};

export const ProgressInsights: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => {
  const t = useTheme();
  const { user, measurements } = useApp();
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<Insights>('/api/progress/insights');
      setData(r);
      setError(null);
      setLocked(false);
    } catch (e) {
      setError(errorMessage(e, 'Could not load insights.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  // A new workout or measurement changes the numbers.
  useEffect(() => { if (data) void load(); }, [sessions.length, measurements.length, user?.profile.targetWeightKg]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <View style={{ height: 160 }}><Loading label="Loading insights…" /></View>;
  if (!data) return <ErrorBanner message={error} onRetry={() => { setLoading(true); void load(); }} />;

  const { summary, consistency: c, bodyweight: bw } = data;
  const noHistory = c.daysSinceLastWorkout === null;
  return (
    <View style={{ gap: 12 }}>
      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
      <Text v="title">Insights</Text>
      <PeriodCard title="This week" cur={summary.week} prev={summary.previousWeek} prevLabel="last week" />
      <PeriodCard title="This month" cur={summary.month} prev={summary.previousMonth} prevLabel="last month" />
      {data.workoutMix ? <TrainingMix mix={data.workoutMix} /> : null}

      <Card>
        <Text v="heading">Consistency</Text>
        <Text v="small" tone="muted">Workouts per week, last 12 weeks</Text>
        {noHistory ? <Text v="small" tone="muted">No workouts yet — your weekly rhythm will appear here after your first session.</Text> : null}
        <ConsistencyChart weeks={c.weeks} target={c.targetPerWeek} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
          {([
            ['This week', `${c.thisWeekWorkouts} / ${c.targetPerWeek}`],
            ['Week streak', String(c.weekStreak)],
            ['Avg / week', String(c.avgPerWeek)],
            ['Last workout', c.daysSinceLastWorkout === null ? '—' : c.daysSinceLastWorkout === 0 ? 'Today' : `${c.daysSinceLastWorkout}d ago`],
          ] as const).map(([l, v]) => (
            <View key={l} style={{ width: '48%', backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12 }}>
              <Text v="small" tone="muted">{l}</Text>
              <Text v="heading" style={{ fontFamily: fonts.mono }}>{v}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <Text v="heading">Body-weight goal</Text>
        {!bw ? (
          <Text v="small" tone="muted">Log a body measurement to start tracking your weight.</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {([['Start', bw.startKg], ['Current', bw.currentKg], ...(bw.targetKg ? [['Target', bw.targetKg]] : [])] as Array<[string, number]>).map(([l, v]) => (
                <View key={l}>
                  <Text v="small" tone="muted">{l}</Text>
                  <Text v="heading" style={{ fontFamily: fonts.mono }}>{wt(v)}</Text>
                </View>
              ))}
            </View>
            <Text v="small" tone="muted">
              {bw.changeKg === 0 ? 'No change since your first entry.' : `${wtDelta(bw.changeKg)} since your first entry.`}
            </Text>
            {bw.targetKg && bw.progressPct !== undefined ? (
              <>
                <ProgressBar value={bw.progressPct / 100} />
                <Text v="small">{bw.progressPct}% of the way to {bw.direction === 'gain' ? 'gaining' : 'losing'} toward {wt(bw.targetKg)}</Text>
              </>
            ) : bw.targetKg ? (
              <Text v="small" tone="muted">Your target is close to your starting weight — goal: maintain.</Text>
            ) : (
              <Button title="Set a target weight" variant="secondary" small onPress={() => router.push('/account')} />
            )}
          </>
        )}
      </Card>

      <Calendar sessions={sessions} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text v="title">Advanced analytics</Text>
        <Badge label="Pro" />
      </View>
      {data.advanced && !locked ? <Advanced data={data.advanced} onLocked={() => setLocked(true)} /> : data.plan === 'pro' && !locked ? (
        <Card alt><Text v="small" tone="muted">Advanced analytics are unavailable right now. Pull to refresh to try again.</Text></Card>
      ) : <AdvancedLocked />}
    </View>
  );
};
