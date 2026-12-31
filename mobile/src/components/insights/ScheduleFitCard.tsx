import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import type { WorkoutPlan } from '@shared/types/repwise';
import type { TrainingInsightsResponse } from '@shared/utils/insightsClient';

/** Planned days next to the days really trained. It only proposes; the plan changes when the person taps the button. */
export const ScheduleFitCard: React.FC<{ fit: NonNullable<TrainingInsightsResponse['schedule']>; onChanged: () => void }> = ({ fit, onChanged }) => {
  const t = useTheme();
  const { setPlans, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const s = fit.suggestion;
  const apply = async () => {
    if (!s || !fit.planId) return;
    setBusy(true);
    try {
      const { plan } = await api<{ plan: WorkoutPlan }>(`/api/plans/${fit.planId}`, { method: 'PUT', body: { scheduledDays: s.days } });
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? plan : p)));
      notify(`${plan.title} is now planned for ${s.days.join(', ')}.`, 'success');
      onChanged();
    } catch (e) { notify(errorMessage(e, 'Could not change the plan days.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: 12 }}>
      <View><Text v="heading">Planned days and real days</Text><Text v="small" tone="muted">Last {fit.weeks} weeks. Outlined days are in your plan.</Text></View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {fit.perDay.map((d) => (
          <View key={d.day} accessible accessibilityLabel={`${d.day}: trained in ${Math.round(d.rate * 100)}% of weeks${d.planned ? ', planned' : ''}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ width: '100%', height: 56, borderRadius: 8, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: t.surfaceAlt, borderWidth: 2, borderColor: d.planned ? t.accentText : 'transparent' }}>
              <View style={{ height: `${d.rate * 100}%`, backgroundColor: t.accent, opacity: 0.75 }} />
            </View>
            <Text v="caption" tone="muted">{d.day}</Text>
          </View>
        ))}
      </View>
      <Text v="small">{s ? s.reason : `You trained on ${fit.keptPlanned} of ${fit.plannedTotal} planned days.`}</Text>
      {s ? (fit.planId ? <Button title={`Plan ${s.days.join(', ')} instead`} loading={busy} onPress={() => void apply()} /> : <Button title="Change days in your plans" variant="secondary" onPress={() => router.push('/plans')} />) : null}
    </Card>
  );
};
