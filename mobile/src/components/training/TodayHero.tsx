import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Chip, ChipRow, Text } from '@/components/ui';
import type { TodayResponse } from '@shared/types/today';

/** Top card of Home: one clear answer to "what should I do today?", with reasons. The decision comes from the server. */
export const TodayHero: React.FC = () => {
  const t = useTheme();
  const { sessions, plans } = useApp();
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);

  useFocusEffect(useCallback(() => {
    let live = true;
    setError(false);
    api<TodayResponse>('/api/today').then((r) => { if (live) setToday(r); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [tick, sessions.length, plans.length]));

  const card = { backgroundColor: '#151917', borderRadius: 16, padding: 20, gap: 14, borderWidth: 1, borderColor: t.border } as const;

  if (!today) {
    return (
      <View style={card} accessibilityLiveRegion="polite">
        {error ? (
          <>
            <Text v="heading" style={{ color: '#F4F6F2' }}>Could not load today's suggestion</Text>
            <Text v="small" style={{ color: '#C8CFC9' }}>Check your connection. Your plans and history are safe.</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Try again" icon="refresh" onPress={() => setTick((n) => n + 1)} style={{ flex: 1 }} />
              <Button title="My workouts" variant="secondary" onPress={() => router.navigate('/plans')} />
            </View>
          </>
        ) : (
          <>
            <View style={{ height: 12, width: 120, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.12)' }} />
            <View style={{ height: 28, width: 220, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.12)' }} />
            <Text v="small" style={{ color: '#929B94' }}>Loading today's suggestion…</Text>
          </>
        )}
      </View>
    );
  }

  const d = today.decision;
  const plan = d.workout ? plans.find((p) => p.id === d.workout!.planId) : undefined;
  const label = d.action === 'rest' ? 'Recovery' : d.action === 'optional' ? 'Optional today' : d.action === 'done' ? 'Today' : d.action === 'set_up' ? 'Get started' : d.action === 'train_lighter' ? "Today's workout · go lighter" : "Today's workout";
  const start = (id: string) => router.push(`/workout/${id}`);

  return (
    <View style={card}>
      <Text v="caption" style={{ color: '#B7F36B' }}>{label}{today.programme ? ` · ${today.programme.label}` : ''}</Text>
      <Text v="display" style={{ color: '#F4F6F2', fontSize: 26, lineHeight: 30 }}>{d.headline}</Text>
      {d.workout && d.action !== 'rest' ? (
        <Text v="small" style={{ color: '#C8CFC9' }}>{d.workout.durationMin} min · {d.workout.exerciseCount} exercises · {d.workout.muscles.slice(0, 3).join(', ')}</Text>
      ) : null}
      <View style={{ gap: 4 }} accessibilityLabel="Why this suggestion">
        {d.reasons.map((r) => <Text key={r} v="small" style={{ color: '#C8CFC9' }}>{r}</Text>)}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {d.action === 'set_up' ? (
          <Button title={/plan/i.test(d.headline) ? 'Open Workout Planner' : 'Finish setup'} icon="arrow-forward" onPress={() => router.navigate(/plan/i.test(d.headline) ? '/plans' : '/onboarding')} style={{ flex: 1 }} />
        ) : null}
        {plan && (d.action === 'train' || d.action === 'train_lighter' || d.action === 'optional') ? (
          <Button title={d.action === 'optional' ? 'Do it anyway' : d.action === 'train_lighter' ? 'Start lighter workout' : 'Start Workout'} icon="play" onPress={() => start(plan.id)} style={{ flex: 1 }} />
        ) : null}
        {plan && d.action === 'rest' ? <Button title="Train lighter instead" variant="secondary" onPress={() => start(plan.id)} style={{ flex: 1 }} /> : null}
        {d.action !== 'set_up' ? <Button title="View Routine" variant="secondary" onPress={() => router.navigate('/plans')} /> : null}
      </View>
      {d.alternatives.length > 0 && d.action !== 'set_up' && d.action !== 'done' ? (
        <View style={{ gap: 6 }}>
          <Text v="caption" style={{ color: '#929B94' }}>Prefer something else?</Text>
          <ChipRow>
            {d.alternatives.slice(0, 3).map((a) => <Chip key={a.planId} label={a.title} onPress={() => start(a.planId)} />)}
          </ChipRow>
        </View>
      ) : null}
    </View>
  );
};
