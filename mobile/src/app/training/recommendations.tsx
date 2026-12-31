import React, { useCallback, useEffect, useState } from 'react';
import { RichResponse } from '@/components/RichResponse';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { Badge, Button, Card, Divider, EmptyState, ErrorBanner, Header, Loading, ProgressBar, Screen, Text } from '@/components/ui';
import { RecommendationRow } from '@/components/training/RecommendationRow';
import { ActionBadge, ProLockedPanel } from '@/components/training/ui';
import { RATING_LABEL, kg, targetLine } from '@/components/training/labels';
import { useLoad } from '@/components/training/hooks';
import type { HistoryResponse, RecItem, RecommendationsResponse } from '@/components/training/types';

const LOCKED_ITEMS = [
  'Stalled lifts with equipment-aware substitutions',
  'Deload advice from your own log',
  'Weekly hard sets per muscle, with how they are counted',
  'Plain-language explanation of your targets',
];

export default function RecommendationsScreen() {
  const { data, setData, error, loading, reload } = useLoad<RecommendationsResponse>('/api/training/recommendations');
  const [explaining, setExplaining] = useState(false);
  const [explainNote, setExplainNote] = useState<string | null>(null);
  const [history, setHistory] = useState<RecItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [histLoading, setHistLoading] = useState(true);
  const [histError, setHistError] = useState<string | null>(null);

  const loadHistory = useCallback(async (before?: string | null) => {
    setHistLoading(true); setHistError(null);
    try {
      const res = await api<HistoryResponse>(`/api/training/recommendations/history?limit=10${before ? `&before=${encodeURIComponent(before)}` : ''}`);
      setHistory((h) => (before ? [...h, ...res.items] : res.items));
      setNext(res.nextBefore);
    } catch (err) {
      setHistError(errorMessage(err, 'Could not load history.'));
    } finally {
      setHistLoading(false);
    }
  }, []);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const refresh = async () => { await Promise.all([reload(), loadHistory()]); };
  const isPro = data?.plan === 'pro';
  const update = (r: RecItem) => {
    setData((d) => d && ({ ...d, recommendations: d.recommendations.map((x) => (x.exerciseId === r.exerciseId ? r : x)) }));
    void loadHistory();
  };

  const explain = async () => {
    setExplaining(true); setExplainNote(null);
    try {
      const res = await api<RecommendationsResponse>('/api/training/recommendations?explain=true');
      setData(res);
      if (res.explanationSource !== 'ai') setExplainNote('An AI explanation is not available right now. The numbers above are unchanged.');
    } catch (err) {
      setExplainNote(errorMessage(err, 'Could not get an explanation.'));
    } finally {
      setExplaining(false);
    }
  };

  const weekly = data?.weeklyHardSets;
  const maxSets = Math.max(1, ...(weekly?.byMuscle.map((m) => m.hardSets) ?? [1]));

  return (
    <Screen onRefresh={refresh}>
      <Header title="Next session targets" subtitle={data?.activePlan ? `Plan: ${data.activePlan.title}` : 'From your own logged sessions'} onBack={() => router.back()} />
      {loading && !data ? <Loading label="Working out your targets…" /> : null}
      {error ? <ErrorBanner message={error} onRetry={() => reload()} /> : null}

      {data ? (
        <>
          {data.method ? <Text v="small" tone="muted">{data.method}</Text> : null}
          {data.recommendations.length === 0 ? (
            <EmptyState icon="barbell-outline" title="No targets yet" body="Log workouts with weights and reps and your next-session targets will appear here." action={{ label: 'View plans', onPress: () => router.navigate('/plans') }} />
          ) : (
            data.recommendations.map((r) => (
              <RecommendationRow key={r.exerciseId} item={r} onUpdated={update} onStale={() => void reload()} />
            ))
          )}

          {!isPro ? (
            <ProLockedPanel title="Deeper training analysis" items={LOCKED_ITEMS} feature="stalled_lifts" />
          ) : (
            <>
              {data.deloadAdvice && data.deloadAdvice.length > 0 ? (
                <Card>
                  <Text v="heading">Deload advice</Text>
                  {data.deloadAdvice.map((d) => (
                    <View key={d.exerciseId} style={{ gap: 2 }}>
                      <Text v="bodyStrong">{d.exerciseName ?? 'Exercise'}{d.nextWeightKg !== null ? ` · ${kg(d.nextWeightKg)}` : ''}{d.targetSets !== null ? ` · ${d.targetSets} sets` : ''}</Text>
                      {d.reasons.map((x, i) => <Text key={i} v="small" tone="soft">• {x}</Text>)}
                    </View>
                  ))}
                </Card>
              ) : null}

              <Card>
                <Text v="heading">Stalled lifts</Text>
                {data.stalledLifts && data.stalledLifts.length > 0 ? (
                  data.stalledLifts.map((s, i) => (
                    <View key={s.exerciseId} style={{ gap: 4 }}>
                      {i > 0 ? <Divider /> : null}
                      <Text v="bodyStrong">{s.exerciseName ?? 'Exercise'}</Text>
                      {s.reasons.map((x, j) => <Text key={j} v="small" tone="soft">• {x}</Text>)}
                      {s.substitutions?.length ? (
                        <View style={{ gap: 2 }}>
                          <Text v="label" tone="muted">Substitutions</Text>
                          {s.substitutions.map((sub) => (
                            <Text key={sub.exerciseId} v="small" tone="accent" accessibilityRole="link" onPress={() => router.push(`/exercise/${sub.exerciseId}`)}>
                              {sub.name}{sub.equipment ? ` (${sub.equipment})` : ''}{sub.reason ? ` – ${sub.reason}` : ''}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ))
                ) : (
                  <Text v="small" tone="muted">No stalled lifts found in your log.</Text>
                )}
              </Card>

              {weekly ? (
                <Card>
                  <Text v="heading">Weekly hard sets</Text>
                  <Text v="small" tone="muted">{weekly.from} to {weekly.to} · {weekly.totalHardSets} hard sets in total</Text>
                  {weekly.byMuscle.length === 0 ? <Text v="small" tone="muted">No hard sets logged in the last {weekly.windowDays} days.</Text> : null}
                  {weekly.byMuscle.map((m) => (
                    <View key={m.muscle} accessible accessibilityLabel={`${m.muscle}: ${m.hardSets} hard sets, ${m.primarySets} primary, ${m.secondarySets} secondary`} style={{ gap: 3 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text v="small">{m.muscle}</Text>
                        <Text v="small" tone="muted">{m.hardSets} ({m.primarySets} primary · {m.secondarySets} secondary)</Text>
                      </View>
                      <ProgressBar value={m.hardSets / maxSets} />
                    </View>
                  ))}
                  {weekly.flagged ? <Text v="small" tone="muted">Many sets had no effort (RPE/RIR) logged, so the count is less precise.</Text> : null}
                  <Text v="label" tone="muted" style={{ marginTop: 4 }}>How this is counted</Text>
                  <Text v="small" tone="muted">{weekly.method}</Text>
                </Card>
              ) : null}

              <Card>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text v="heading" style={{ flex: 1 }}>Explanation</Text>
                  {data.explanationSource === 'ai' && data.explanation ? <Badge label="AI-worded" /> : null}
                </View>
                {data.explanationSource === 'ai' && data.explanation ? (
                  <>
                    <RichResponse content={data.explanation} />
                    <Text v="small" tone="muted">Written by AI from the numbers above. It cannot change any weight or rep target.</Text>
                  </>
                ) : (
                  <Text v="small" tone="muted">Optional: have AI reword these targets in plain language. The numbers never change.</Text>
                )}
                {explainNote ? <Text v="small" tone="muted">{explainNote}</Text> : null}
                <Button title={data.explanation ? 'Refresh explanation' : 'Explain with AI'} icon="sparkles" variant="secondary" small loading={explaining} onPress={explain} />
              </Card>
            </>
          )}
        </>
      ) : null}

      <View style={{ gap: 10 }}>
        <Text v="heading">History</Text>
        {histError ? <ErrorBanner message={histError} onRetry={() => void loadHistory()} /> : null}
        {history.length === 0 && !histLoading && !histError ? <Text v="small" tone="muted">Past targets will be listed here once you have some.</Text> : null}
        {history.map((h) => (
          <Card key={h.recommendationId ?? `${h.exerciseId}-${h.createdAt}`} alt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{h.exerciseName ?? 'Exercise'}</Text>
              <ActionBadge action={h.action} />
            </View>
            {targetLine(h) ? <Text v="small" tone="muted">{targetLine(h)}</Text> : null}
            <Text v="small" tone="muted">
              {(h.createdAt ?? h.basisDate ?? '').slice(0, 10)} · {h.status === 'modified' && h.userNextWeightKg !== undefined ? `modified to ${kg(h.userNextWeightKg)}` : h.status}
              {h.feedback?.rating ? ` · ${RATING_LABEL[h.feedback.rating]}` : ''}
            </Text>
          </Card>
        ))}
        {histLoading && history.length === 0 ? <Text v="small" tone="muted">Loading history…</Text> : null}
        {next ? <Button title="Load more" variant="secondary" small loading={histLoading} onPress={() => void loadHistory(next)} /> : null}
      </View>
    </Screen>
  );
}
