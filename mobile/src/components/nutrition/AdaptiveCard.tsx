import { wt, wtDelta } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { Button, Card, ErrorBanner, Text, SkeletonCard } from '@/components/ui';
import type { AdaptiveTargetResponse } from '@shared/types/adaptive';

const CONF: Record<string, string> = { none: 'Not enough data', low: 'Low confidence', medium: 'Medium confidence', high: 'High confidence' };

/** Same behaviour as the web card: an estimate, explained, and never changed unless the person accepts. */
export function AdaptiveCard({ refreshKey = 0, onChanged }: { refreshKey?: number; onChanged: () => void }) {
  const [data, setData] = useState<AdaptiveTargetResponse | null>(() => lastAnswer('/api/nutrition/adaptive'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api<AdaptiveTargetResponse>('/api/nutrition/adaptive')); } catch (e) { setError(errorMessage(e, 'Could not load your target insights.')); }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    try {
      setData(await api<AdaptiveTargetResponse>(`/api/nutrition/adaptive/${path}`, { method: 'POST', body }));
      onChanged();
    } catch (e) {
      setError(errorMessage(e, 'That did not work. Please refresh and try again.'));
      void load();
    } finally { setBusy(false); }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <SkeletonCard lines={3} label="Loading your target" />;
  if (!data.hasGoals || !data.target || !data.analysis || !data.today || !data.weight) return null;
  const { target, analysis: a, today, weight, history } = data;
  const sug = a.suggestion;
  const lastAccepted = history?.[0]?.kind === 'accepted';

  return (
    <Card>
      <Text v="heading">Your daily target (estimate)</Text>
      <Text v="small" tone="muted">{CONF[a.confidence]} · {target.manual ? 'set by you, never changed automatically' : 'formula refined by your own logs'}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {([['Target', target.calories], ['Eaten', today.consumedKcal], ['Left', today.remainingKcal]] as const).map(([l, v]) => (
          <View key={l} style={{ flex: 1 }}>
            <Text v="small" tone="muted">{l}</Text>
            <Text v="heading">{Math.round(v)} kcal</Text>
          </View>
        ))}
      </View>
      <Text v="small" tone="muted">Protein {target.proteinG} g · Carbs {target.carbsG} g · Fat {target.fatG} g</Text>
      <Text v="small">
        {weight.trendKg !== null ? `Trend weight about ${wt(Math.round(weight.trendKg * 10) / 10)}` : 'No weight trend yet'}
        {weight.slopeKgPerWeek !== null && weight.uncertaintyKgPerWeek !== null ? `, roughly ${wtDelta(weight.slopeKgPerWeek)}/week (± ${wtDelta(weight.uncertaintyKgPerWeek).replace(/^\+| .*$/g, '')})` : ''}.
      </Text>
      {weight.remainingKg !== null && weight.targetKg !== null ? (
        <Text v="small" tone="muted">About {wt(Math.round(Math.abs(weight.remainingKg) * 10) / 10)} {weight.remainingKg > 0 ? 'above' : 'below'} your goal of {wt(weight.targetKg)}.</Text>
      ) : null}
      <Text v="small" tone="muted">Based on {weight.weighIns} weigh-in{weight.weighIns === 1 ? '' : 's'} and {a.logging.loggedDays} of the last {a.logging.windowDays} days logged.</Text>
      {a.explanation.map((t) => <Text key={t} v="small">• {t}</Text>)}
      {a.missing.length > 0 ? <Text v="caption">To get a suggestion:</Text> : null}
      {a.missing.map((t) => <Text key={t} v="small" tone="muted">• {t}</Text>)}
      {a.cautions.map((t) => <Text key={t} v="small" tone="danger">{t}</Text>)}
      {sug ? (
        <View style={{ gap: 8 }}>
          <Text v="caption">Suggested: {sug.newTarget} kcal ({sug.change > 0 ? '+' : ''}{sug.change}) · P {sug.proteinG} · C {sug.carbsG} · F {sug.fatG}</Text>
          <Text v="small" tone="muted">Nothing changes unless you accept.</Text>
          <Button title="Accept" loading={busy} onPress={() => act('apply', { newTarget: sug.newTarget })} />
          <Button title="Not now" variant="secondary" disabled={busy} onPress={() => act('snooze')} />
        </View>
      ) : null}
      {lastAccepted && !sug ? <Button title={`Undo last change (${history![0].from} kcal)`} variant="secondary" disabled={busy} onPress={() => act('undo')} /> : null}
      {a.nextChangeOn ? <Text v="small" tone="muted">Next possible adjustment: {a.nextChangeOn}.</Text> : null}
      <Text v="small" tone="muted">{a.disclaimer}</Text>
    </Card>
  );
}
