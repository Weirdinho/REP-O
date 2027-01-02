import React from 'react';
import { View } from 'react-native';
import type { CardioPeriodSummary, CardioSummary } from '@shared/types/cardio';
import { fonts, useTheme } from '@/theme';
import { Button, Card, Icon, ProgressBar, SectionHeader, Text } from '@/components/ui';
import { ActivityBarChart } from '@/components/Charts';
import { fmtMinutes } from './shared';

const Delta: React.FC<{ cur: number; prev: number; unit?: string }> = ({ cur, prev, unit = '' }) => {
  const t = useTheme();
  const d = Math.round((cur - prev) * 10) / 10;
  const name = d > 0 ? 'arrow-up' : d < 0 ? 'arrow-down' : 'remove';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Icon name={name} size={12} color={t.muted} />
      <Text v="caption" tone="muted" style={{ flexShrink: 1 }}>{d === 0 ? 'same as last week' : `${d > 0 ? '+' : ''}${d}${unit} vs last week`}</Text>
    </View>
  );
};

const Tile: React.FC<{ label: string; value: string; delta: React.ReactNode }> = ({ label, value, delta }) => {
  const t = useTheme();
  return (
    <View style={{ width: '48%', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12, gap: 2 }}>
      <Text v="small" tone="muted">{label}</Text>
      <Text v="heading" style={{ fontFamily: fonts.mono }}>{value}</Text>
      {delta}
    </View>
  );
};

const Totals: React.FC<{ label: string; p: CardioPeriodSummary }> = ({ label, p }) => (
  <Text v="small" tone="soft">
    <Text v="small" tone="muted">{label}: </Text>
    {p.sessions} {p.sessions === 1 ? 'session' : 'sessions'} · {fmtMinutes(p.minutes)} · {p.distanceKm.toFixed(1)} km · ≈{p.calories} kcal est.
  </Text>
);

const GoalBar: React.FC<{ label: string; progress?: number; value: string; target: string }> = ({ label, progress, value, target }) => {
  const pct = Math.round((progress ?? 0) * 100);
  return (
    <View style={{ gap: 4 }} accessible accessibilityLabel={`${label} goal: ${value} of ${target}, ${pct} percent`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text v="bodyStrong">{label}</Text>
        <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{value} / {target} · {pct}%</Text>
      </View>
      <ProgressBar value={pct / 100} />
    </View>
  );
};

const shortDate = (ymd: string) => {
  const [, m, d] = ymd.split('-');
  return `${Number(d)}/${Number(m)}`;
};

export const SummarySection: React.FC<{ summary: CardioSummary; onEditGoals: () => void }> = ({ summary, onEditGoals }) => {
  const { week, previousWeek, month, previousMonth, goals, goalProgress } = summary;
  const hasGoals = !!(goals.weeklyDistanceKm || goals.weeklyMinutes || goals.weeklySessions);
  const bars = summary.weekly.map((w, i) => ({ label: i % 2 === 1 ? shortDate(w.weekStart) : '', value: w.minutes, highlight: w.minutes > 0 }));
  const anyWeekly = summary.weekly.some((w) => w.minutes > 0);
  return (
    <View style={{ gap: 16 }}>
      <Card>
        <View>
          <Text v="heading">This week</Text>
          <Text v="small" tone="muted">Weeks start on Monday</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Tile label="Sessions" value={String(week.sessions)} delta={<Delta cur={week.sessions} prev={previousWeek.sessions} />} />
          <Tile label="Minutes" value={String(Math.round(week.minutes))} delta={<Delta cur={week.minutes} prev={previousWeek.minutes} unit=" min" />} />
          <Tile label="Distance" value={`${week.distanceKm.toFixed(1)} km`} delta={<Delta cur={week.distanceKm} prev={previousWeek.distanceKm} unit=" km" />} />
          <Tile label="Calories (est.)" value={`≈ ${week.calories}`} delta={<Delta cur={week.calories} prev={previousWeek.calories} unit=" kcal" />} />
        </View>
        <Totals label="This month" p={month} />
        <Totals label="Last month" p={previousMonth} />
        <Text v="caption" tone="muted">Calories are estimates unless you entered them.</Text>
      </Card>

      <Card>
        <SectionHeader title="Weekly goals" />
        {hasGoals ? (
          <View style={{ gap: 12 }}>
            {goals.weeklyDistanceKm ? <GoalBar label="Distance" progress={goalProgress.distance} value={`${week.distanceKm.toFixed(1)} km`} target={`${goals.weeklyDistanceKm} km`} /> : null}
            {goals.weeklyMinutes ? <GoalBar label="Active minutes" progress={goalProgress.minutes} value={`${Math.round(week.minutes)} min`} target={`${goals.weeklyMinutes} min`} /> : null}
            {goals.weeklySessions ? <GoalBar label="Sessions" progress={goalProgress.sessions} value={String(week.sessions)} target={String(goals.weeklySessions)} /> : null}
          </View>
        ) : (
          <Text v="small" tone="muted">No goals yet. Set a weekly distance, minutes or session target to see your progress here.</Text>
        )}
        <Button title={hasGoals ? 'Edit goals' : 'Set goals'} icon="flag-outline" variant="secondary" small onPress={onEditGoals} />
      </Card>

      <Card>
        <View>
          <Text v="heading">Last 12 weeks</Text>
          <Text v="small" tone="muted">Active minutes per week, by week start (day/month)</Text>
        </View>
        {anyWeekly ? (
          <View accessible accessibilityLabel={`Weekly minutes, last 12 weeks: ${summary.weekly.map((w) => `week of ${w.weekStart} ${Math.round(w.minutes)} minutes`).join(', ')}`}>
            <ActivityBarChart data={bars} height={130} />
          </View>
        ) : (
          <Text v="small" tone="muted">Log a session to see your weekly minutes build up here.</Text>
        )}
      </Card>
    </View>
  );
};
