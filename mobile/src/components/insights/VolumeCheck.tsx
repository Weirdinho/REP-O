import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Card, ErrorBanner, Icon, Row, Text, tap } from '@/components/ui';
import { useTheme } from '@/theme';
import { BAND_LABEL, DIRECTION_LABEL, FLAG_LABEL, LOAD_LABEL, VOLUME_SCALE, sortMuscles, volumeWidth, type InsightMuscle } from '@shared/utils/insightsClient';
import type { TrainingInsightsState } from './useTrainingInsights';
import { openPro } from '@/lib/pro';

const WARN = '#E0A526';
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

const WeekBars: React.FC<{ values: number[]; label: string }> = ({ values, label }) => {
  const t = useTheme();
  const max = Math.max(1, ...values);
  return (
    <View accessible accessibilityLabel={`${label}, weighted sets per week, oldest first: ${values.join(', ')}`} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 40 }}>
      {values.map((v, i) => <View key={i} style={{ flex: 1, maxWidth: 16, borderRadius: 3, height: Math.max(3, (v / max) * 40), backgroundColor: v > 0 ? t.accent : t.border }} />)}
    </View>
  );
};

const MuscleLine: React.FC<{ m: InsightMuscle; onOpenExercise: (id: string) => void }> = ({ m, onOpenExercise }) => {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const detail = m.note !== undefined;
  const state = m.flag ? FLAG_LABEL[m.flag] : BAND_LABEL[m.band];
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.border }}>
      <Pressable
        disabled={!detail}
        onPress={() => { tap(); setOpen((v) => !v); }}
        accessibilityRole={detail ? 'button' : 'text'}
        accessibilityState={detail ? { expanded: open } : undefined}
        accessibilityLabel={`${m.muscle}${m.focus ? ', focus muscle' : ''}, about ${m.weeklyAvg} sets a week, ${state}`}
        style={{ minHeight: 56, paddingVertical: 10, gap: 8, justifyContent: 'center' }}
      >
        <Row style={{ gap: 8 }}>
          <Text v="bodyStrong" style={{ flex: 1 }}>{m.muscle}{m.focus ? <Text v="caption" tone="muted">  Focus</Text> : null}</Text>
          <Text v="caption" tone="muted" style={m.flag ? { color: WARN } : undefined}>{state}</Text>
          <Text v="mono" style={{ minWidth: 34, textAlign: 'right' }}>{m.weeklyAvg}</Text>
          {detail ? <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={t.muted} /> : null}
        </Row>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surfaceAlt }}>
          <View style={{ height: 6, borderRadius: 3, width: `${volumeWidth(m.weeklyAvg) * 100}%`, backgroundColor: m.flag ? WARN : t.accent }} />
          {[10, 20].map((n) => <View key={n} style={{ position: 'absolute', top: -1, bottom: -1, width: 1, left: `${(n / VOLUME_SCALE) * 100}%`, backgroundColor: t.muted }} />)}
        </View>
      </Pressable>
      {open ? (
        <View style={{ gap: 10, paddingBottom: 14 }}>
          <Text v="small">{m.note}</Text>
          <Text v="caption" tone="muted">
            {days(m.daysPerWeek ?? 0)} a week · {typeof m.daysSince !== 'number' ? 'not trained recently' : m.daysSince === 0 ? 'trained today' : `${days(m.daysSince)} since last trained`}
            {m.load ? ` · ${LOAD_LABEL[m.load].toLowerCase()} load in the last 7 days` : ''}{m.direction ? ` · ${DIRECTION_LABEL[m.direction].toLowerCase()} against the month before` : ''}
          </Text>
          {m.trend && m.trend.length > 1 ? <WeekBars values={m.trend} label={m.muscle} /> : null}
          {m.ideas?.length ? (
            <View style={{ gap: 8 }}>
              <Text v="label">Exercises you can add</Text>
              {m.ideas.map((x) => <Button key={x.exerciseId} title={x.name} small variant="secondary" onPress={() => onOpenExercise(x.exerciseId)} />)}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

/** Weekly sets for every muscle group against the levels used in research. Pro adds what needs attention, trend and exercise ideas. */
export const VolumeCheck: React.FC<{ state: TrainingInsightsState; onOpenExercise: (id: string) => void }> = ({ state, onOpenExercise }) => {
  const { data, error, loading, load } = state;
  const [method, setMethod] = useState(false);
  if (!data) return loading ? <Card><Text v="small" tone="muted">Loading weekly sets by muscle…</Text></Card> : <ErrorBanner message={error} onRetry={() => void load()} />;
  const m = data.muscles, isPro = data.plan === 'pro';
  return (
    <Card style={{ gap: 10 }}>
      <Text v="heading">Weekly sets by muscle</Text>
      {m.status !== 'ok' ? <Text v="small" tone="muted">{m.reason}</Text> : (
        <>
          <Text v="small" tone="muted">Average over the last {m.weeks} weeks. The marks show 10 and 20 sets.</Text>
          {isPro ? <Text v="body">{m.attention.length ? `Worth a look: ${m.attention.slice(0, 3).join(', ')}.` : 'Nothing stands out. Your training is spread well.'}</Text> : null}
          <View>{sortMuscles(data).map((x) => <MuscleLine key={x.muscle} m={x} onOpenExercise={onOpenExercise} />)}</View>
          {!isPro ? (
            <View style={{ gap: 8 }}>
              <Text v="small" tone="muted">Pro shows which muscles need more or less, how each one has changed over 12 weeks, and exercises to add.</Text>
              <Button title="See what Pro adds" small variant="secondary" icon="lock-closed" onPress={() => openPro('volume_check')} />
            </View>
          ) : null}
          <Pressable onPress={() => { tap(); setMethod((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: method }} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text v="caption" tone="muted" style={{ textDecorationLine: 'underline' }}>Where these levels come from</Text>
          </Pressable>
          {method ? <Text v="small" tone="muted">{data.method}</Text> : null}
        </>
      )}
    </Card>
  );
};

export const GroupContext: React.FC<{ m: InsightMuscle; weeks: number }> = ({ m, weeks }) => (
  <Card alt style={{ gap: 4 }}>
    <Text v="bodyStrong">{m.muscle} overall</Text>
    <Text v="small" tone="muted">
      {m.note ?? `About ${m.weeklyAvg} sets a week over ${weeks} weeks, a ${BAND_LABEL[m.band].toLowerCase()} level.`}
      {m.load ? ` Recovery estimate: ${LOAD_LABEL[m.load].toLowerCase()} load from the last 7 days${typeof m.daysSince === 'number' ? `, ${m.daysSince === 0 ? 'trained today' : `${days(m.daysSince)} of rest so far`}` : ''}.` : ''}
    </Text>
  </Card>
);
