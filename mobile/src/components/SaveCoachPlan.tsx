import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { planFromReply } from '@shared/utils/coachPlan';
import type { WorkoutPlan } from '@shared/types/repwise';
import { gateOf, openPro } from '@/lib/pro';

/** Under a coach reply that holds a workout: saves it as one of the person's own plans. */
export const SaveCoachPlan: React.FC<{ content: string }> = ({ content }) => {
  const { exercises, setPlans, notify } = useApp();
  const draft = useMemo(() => planFromReply(content, exercises), [content, exercises]);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  if (!draft) return null;
  const save = async () => {
    setState('busy');
    try {
      const { plan } = await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body: { title: draft.title, exercises: draft.exercises, scheduledDays: [], source: 'ai' } });
      setPlans((p) => [plan, ...p.filter((x) => x.id !== plan.id)]);
      setState('saved');
    } catch (e) { setState('idle'); const gate = gateOf(e); if (gate) openPro(gate); else notify(errorMessage(e, 'Could not save this workout.'), 'error'); }
  };
  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      {state === 'saved' ? <Text v="small" accessibilityLiveRegion="polite">Saved to your plans.</Text> : null}
      <Button title={state === 'saved' ? 'Open plans' : 'Save as a plan'} small variant="secondary" loading={state === 'busy'} onPress={() => (state === 'saved' ? router.push('/plans') : void save())} />
      {draft.skipped.length ? <Text v="caption" tone="muted">Not in the exercise library, so left out: {draft.skipped.join(', ')}.</Text> : null}
    </View>
  );
};
