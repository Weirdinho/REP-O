/** Home cards built from GET /api/today. Same facts and wording as the website; layout made for a phone. */
import { vol, wt, wtDelta } from '@shared/utils/units';
import { TappedAmount } from '@shared/utils/amount';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { FigureThumb } from '@/components/FigureThumb';
import { Button, Card, Icon, Text, success, tap, type IconName } from '@/components/ui';
import type { TodayResponse } from '@shared/types/today';
import type { PersonalRecord, WorkoutSession } from '@shared/types/repwise';

const n = (v: number) => Math.round(v).toLocaleString();

export const Head: React.FC<{ icon: IconName; title: string; action?: { label: string; onPress: () => void } }> = ({ icon, title, action }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}>
      <Icon name={icon} size={20} color={t.accentText} />
      <Text v="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {action ? <Pressable onPress={() => { tap(); action.onPress(); }} hitSlop={12} accessibilityRole="button"><Text v="bodyStrong" tone="accent" style={{ fontSize: 14 }}>{action.label}</Text></Pressable> : null}
    </View>
  );
};
const Big: React.FC<{ value: string; rest: string }> = ({ value, rest }) => (
  <Text><Text v="title" style={{ fontSize: 24 }}>{value}</Text>  {rest}</Text>
);
const Bar: React.FC<{ label?: string; value: number; target: number; unit?: string }> = ({ label, value, target, unit }) => {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={label ? `${label}, ${n(value)} of ${n(target)} ${unit}` : undefined}>
      {label ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text v="small">{label}</Text><Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{n(value)} / {n(target)} {unit}</Text></View> : null}
      <View style={{ height: 8, borderRadius: 4, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}><View style={{ height: '100%', borderRadius: 4, width: `${Math.min(100, (value / Math.max(1, target)) * 100)}%`, backgroundColor: t.accent }} /></View>
    </View>
  );
};
const Row: React.FC<{ title: string; sub: string; right?: string; lead?: React.ReactNode; onPress?: () => void; last?: boolean }> = ({ title, sub, right, lead, onPress, last }) => {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.border }}>
      {lead}
      <View style={{ flex: 1 }}><Text v="bodyStrong" numberOfLines={1}>{title}</Text><Text v="small" tone="muted" numberOfLines={1}>{sub}</Text></View>
      {right ? <Text v="bodyStrong" tone="accent" style={{ fontFamily: fonts.mono, fontSize: 14 }}>{right}</Text> : null}
    </View>
  );
  return onPress ? <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>{body}</Pressable> : body;
};

const OTHER = '#5E8F2E';
export const WeekWidget: React.FC<{ today: TodayResponse; totals: { workouts: number; minutes: number } }> = ({ today, totals }) => {
  const t = useTheme();
  const { days, streakDays, weeksOnTarget } = today.week;
  const { done, target } = today.decision.weekly;
  const total = (d: (typeof days)[number]) => d.trainingMin + d.cardioMin + d.mobilityMin;
  const max = Math.max(30, ...days.map(total));
  const now = days.find((d) => d.isToday);
  const H = 72;
  return (
    <Card>
      <Head icon="flame-outline" title="This week" action={{ label: 'Progress', onPress: () => router.push('/progress') }} />
      <Big value={String(done)} rest={`of ${target} sessions${done >= target ? ', target reached' : ''}`} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
        {days.map((d) => {
          const v = total(d);
          const plannedAhead = v === 0 && !!d.planned && d.date >= today.date;
          return (
            <View key={d.date} accessible accessibilityLabel={`${d.weekday}: ${v > 0 ? `${v} minutes` : d.planned ? `${d.planned} planned` : 'nothing logged'}`} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
              <Text v="caption" style={{ fontFamily: fonts.mono, fontSize: 11, opacity: v > 0 ? 1 : 0 }}>{v}</Text>
              <View style={{ width: '100%', maxWidth: 36, height: H, borderRadius: 8, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: t.surfaceAlt, borderWidth: plannedAhead ? 1.5 : 0, borderColor: t.accent }}>
                <View style={{ height: ((d.cardioMin + d.mobilityMin) / max) * H, backgroundColor: OTHER }} />
                <View style={{ height: (d.trainingMin / max) * H, backgroundColor: '#B7F36B' }} />
              </View>
              <Text v="caption" tone={d.isToday ? undefined : 'muted'} style={{ fontFamily: d.isToday ? fonts.bodyBold : fonts.body }}>{d.weekday.slice(0, 1)}</Text>
            </View>
          );
        })}
      </View>
      {days.some((d) => d.cardioMin + d.mobilityMin > 0) ? (
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {([['#B7F36B', 'Workouts'], [OTHER, 'Cardio and mobility']] as const).map(([c, l]) => <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c }} /><Text v="caption" tone="muted">{l}</Text></View>)}
        </View>
      ) : null}
      <Text v="small" tone="muted">
        {weeksOnTarget > 1 ? `${weeksOnTarget} weeks in a row on target. ` : streakDays > 1 ? `${streakDays} training days without a long gap. ` : ''}
        {now && total(now) > 0 ? `${total(now)} min so far today. ` : ''}
        {totals.workouts > 0 ? `${n(totals.workouts)} workouts and ${totals.minutes >= 120 ? `${n(totals.minutes / 60)} hours` : `${n(totals.minutes)} min`} in total.` : 'Your first workout will show up here.'}
      </Text>
    </Card>
  );
};

export const CoachWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const c = today.coach;
  return (
    <Card>
      <Head icon="sparkles-outline" title="Coach insight" />
      {c ? (
        <>
          <Text v="bodyStrong">{c.title}</Text>
          <Text v="small" tone="muted">{c.body}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Ask the coach" variant="secondary" small onPress={() => router.push({ pathname: '/coach', params: { ask: c.ask } })} />
            <Button title="View exercise" variant="ghost" small onPress={() => router.push(`/exercise/${c.exerciseId}`)} />
          </View>
        </>
      ) : (
        <>
          <Text v="small" tone="muted">Log an exercise in at least two workouts and the coach will tell you when to add weight or reps.</Text>
          <Button title="Open AI Coach" variant="secondary" small onPress={() => router.push('/coach')} />
        </>
      )}
    </Card>
  );
};

export const NutritionWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const f = today.nutrition;
  return (
    <Card>
      <Head icon="restaurant-outline" title="Nutrition" action={{ label: f ? 'Log food' : 'Set a target', onPress: () => (f ? router.navigate('/nutrition') : router.push('/nutrition/goals')) }} />
      {f ? (
        <>
          <Big value={n(Math.abs(f.remainingKcal))} rest={`kcal ${f.remainingKcal >= 0 ? 'left today' : 'over your target'}`} />
          <Bar label="Calories" value={f.consumedKcal} target={f.calorieTarget} unit="kcal" />
          <Bar label="Protein" value={f.consumedProteinG} target={f.proteinG} unit="g" />
          {f.entriesToday === 0 ? <Text v="small" tone="muted">Nothing logged yet today.</Text> : null}
        </>
      ) : <Text v="small" tone="muted">Set a calorie target and this shows what you have left each day.</Text>}
    </Card>
  );
};

export const WaterWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const { notify } = useApp();
  const [w, setW] = useState(today.water);
  const amount = useRef<TappedAmount | null>(null);
  useEffect(() => { if (today.water) { if (amount.current) amount.current.learn(today.water); else setW(today.water); } }, [today.water]);
  if (!w) return null;
  const add = (deltaMl: number) => {
    if (deltaMl > 0) success();
    amount.current ??= new TappedAmount(w, {
      send: (d) => api<{ ml: number; goalMl: number }>('/api/nutrition/water', { method: 'PUT', body: { date: today.date, deltaMl: d } }),
      show: setW,
      failed: (e, lost) => notify(errorMessage(e, 'Could not update water.'), 'error', { label: 'Try again', run: () => amount.current?.add(lost) }),
    });
    amount.current.add(deltaMl);
  };
  return (
    <Card>
      <Head icon="water-outline" title="Water" />
      <Big value={(w.ml / 1000).toFixed(w.ml % 1000 ? 2 : 0)} rest={`of ${(w.goalMl / 1000).toFixed(1)} L`} />
      <Bar value={w.ml} target={w.goalMl} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="250 ml" icon="add" variant="secondary" small onPress={() => add(250)} style={{ flex: 1 }} />
        <Button title="500 ml" icon="add" variant="secondary" small onPress={() => add(500)} style={{ flex: 1 }} />
        <Button title="Undo 250" variant="ghost" small disabled={w.ml === 0} onPress={() => add(-250)} />
      </View>
    </Card>
  );
};

export const ScheduleWidget: React.FC<{ today: TodayResponse }> = ({ today }) => (
  <Card>
    <Head icon="calendar-outline" title="Coming up" action={{ label: 'Workouts', onPress: () => router.navigate('/plans') }} />
    {today.schedule.length === 0 ? <Text v="small" tone="muted">Nothing is scheduled for the next seven days. Pick training days on any workout to see them here.</Text> : (
      <View>
        {today.schedule.map((s, i) => (
          <Row
            key={`${s.date}-${s.planId}`} title={s.title} sub={`${s.durationMin} min, ${s.exerciseCount} exercises`} last={i === today.schedule.length - 1}
            lead={<View style={{ width: 36, alignItems: 'center' }}><Text v="caption" tone="muted">{s.weekday}</Text><Text v="heading">{Number(s.date.slice(8))}</Text></View>}
          />
        ))}
      </View>
    )}
  </Card>
);

export const RecordsWidget: React.FC<{ today: TodayResponse; best: PersonalRecord[] }> = ({ today, best }) => {
  const fresh = today.records.length > 0;
  const rows = fresh
    ? today.records.map((r) => ({ id: r.exerciseId, name: r.exerciseName, set: `${wt(r.weightKg)} × ${r.reps}`, right: wtDelta(Math.round((r.estimated1RM - r.previousE1RM) * 10) / 10) }))
    : best.slice(0, 3).map((r) => ({ id: r.exerciseId, name: r.exerciseName, set: `${wt(r.weightKg)} × ${r.reps}`, right: wt(r.estimated1RM) }));
  return (
    <Card>
      <Head icon="trophy-outline" title={fresh ? 'Recent records' : 'Your best lifts'} />
      {rows.length === 0 ? <Text v="small" tone="muted">Finish a workout with weights to set your first best. Beat it later and it shows up here.</Text> : (
        <>
          <View>{rows.map((r, i) => <Row key={r.id} title={r.name} sub={r.set} right={r.right} last={i === rows.length - 1} onPress={() => router.push(`/exercise/${r.id}`)} />)}</View>
          <Text v="caption" tone="muted">{fresh ? 'Gain in estimated one-rep max over your previous best, last 30 days.' : 'Estimated one-rep max. No new records in the last 30 days.'}</Text>
        </>
      )}
    </Card>
  );
};

export const RecentWidget: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => (
  <Card>
    <Head icon="checkmark-done-outline" title="Recent workouts" />
    {sessions.length === 0 ? <Text v="small" tone="muted">Finish your first workout and it will show up here.</Text> : (
      <View>
        {sessions.slice(0, 3).map((s, i, a) => (
          <Row key={s.id} title={s.title} last={i === a.length - 1} sub={`${new Date(s.completedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, ${Math.round(s.durationSec / 60)} min, ${s.totalSets} sets, ${vol(s.totalVolumeKg)}`} />
        ))}
      </View>
    )}
  </Card>
);

export const DrillsWidget: React.FC = () => {
  const { user, exercises } = useApp();
  const targets = new Set(user?.profile.targetMuscles ?? []);
  const list = exercises.filter((ex) => !(user?.profile.location === 'Home' && ex.location === 'Gym') && (targets.size === 0 || targets.has(ex.muscleGroup))).slice(0, 4);
  return (
    <Card>
      <Head icon="body-outline" title="Form drills" action={{ label: 'Library', onPress: () => router.navigate('/library') }} />
      <View>{list.map((ex, i) => <Row key={ex.id} lead={<FigureThumb exercise={ex} size={48} />} title={ex.name} sub={`${ex.muscleGroup}, ${ex.difficulty.toLowerCase()}`} right={`${ex.recommendedSets} × ${ex.recommendedReps}`} last={i === list.length - 1} onPress={() => router.push(`/exercise/${ex.id}`)} />)}</View>
    </Card>
  );
};
