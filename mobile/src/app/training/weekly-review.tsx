import { vol } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useState } from 'react';
import { RichResponse } from '@/components/RichResponse';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Badge, Button, Card, Divider, ErrorBanner, Header, Row, Screen, Text, SkeletonCards } from '@/components/ui';
import { Collapse } from '@/components/Collapse';
import { ProNote } from '@/components/plans/ProNote';
import { MonthlyReport, useInsights } from '@/components/ProgressInsights';
import { api, errorMessage } from '@/lib/api';
import type { WeeklyReview } from '@shared/utils/weeklyReview';

interface ReviewResponse {
  plan: 'free' | 'pro';
  review: WeeklyReview;
  previousWeekStart: string;
  nextWeekStart: string | null;
  explanation?: string | null;
  explanationSource?: 'ai' | 'deterministic';
}

const STATUS = { low: 'Low', on_track: 'On track', high: 'High' } as const;

export default function WeeklyReviewScreen() {
  const insights = useInsights();
  const [week, setWeek] = useState('last');
  const [data, setData] = useState<ReviewResponse | null>(() => lastAnswer('/api/training/weekly-review?week=last'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [explaining, setExplaining] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async (w: string) => {
    setLoading(true);
    setError(null);
    setNote(null);
    setData(lastAnswer(`/api/training/weekly-review?week=${encodeURIComponent(w)}`)); // never another week's numbers
    try {
      setData(await api<ReviewResponse>(`/api/training/weekly-review?week=${encodeURIComponent(w)}`));
    } catch (err) {
      setError(errorMessage(err, 'Could not load your weekly review.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(week); }, [load, week]);

  const explain = async () => {
    setExplaining(true);
    setNote(null);
    try {
      const res = await api<ReviewResponse>(`/api/training/weekly-review?week=${encodeURIComponent(week)}&explain=true`);
      setData(res);
      if (res.explanationSource !== 'ai') setNote('AI wording is not available right now. The review is unchanged.');
    } catch (err) {
      setNote(errorMessage(err, 'Could not get an explanation.'));
    } finally {
      setExplaining(false);
    }
  };

  const r = data?.review;
  return (
    <Screen onRefresh={() => load(week)}>
      <Header title="Weekly review" subtitle={r ? `${r.weekStart} to ${r.weekEnd}${r.complete ? '' : ' (in progress)'}` : 'Built from your own logs'} onBack={() => router.back()} />
      {loading && !data ? <SkeletonCards cards={2} lines={5} label="Loading weekly review" /> : null}
      {error ? <ErrorBanner message={error} onRetry={() => load(week)} /> : null}
      {data && r ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="Previous week" variant="secondary" small onPress={() => setWeek(data.previousWeekStart)} /></View>
            <View style={{ flex: 1 }}><Button title="Next week" variant="secondary" small disabled={!data.nextWeekStart} onPress={() => data.nextWeekStart && setWeek(data.nextWeekStart)} /></View>
          </View>
          {!r.hasData ? (
            <Card><Text v="bodyStrong">No workouts or cardio logged this week.</Text></Card>
          ) : (
            <>
              <Card>
                <Row><Text v="small" tone="muted" style={{ flex: 1 }}>Workouts</Text><Text v="bodyStrong">{r.consistency.workouts} / {r.consistency.target}</Text></Row>
                <Row><Text v="small" tone="muted" style={{ flex: 1 }}>Sets</Text><Text v="bodyStrong">{r.volume.sets}{r.volume.setsChangePct !== null ? ` (${r.volume.setsChangePct > 0 ? '+' : ''}${r.volume.setsChangePct}%)` : ''}</Text></Row>
                <Row><Text v="small" tone="muted" style={{ flex: 1 }}>Volume</Text><Text v="bodyStrong">{vol(r.volume.volumeKg)}</Text></Row>
                <Row><Text v="small" tone="muted" style={{ flex: 1 }}>Cardio</Text><Text v="bodyStrong">{r.cardio.minutes} min</Text></Row>
              </Card>
              {r.highlights.length > 0 ? (
                <Card>
                  <Text v="heading">What went well</Text>
                  {r.highlights.map((h) => <Text key={h} v="small">• {h}</Text>)}
                </Card>
              ) : null}
              {r.focus.length > 0 ? (
                <Card>
                  <Text v="heading">Focus for next week</Text>
                  {r.focus.map((f) => <Text key={f.id} v="small">• {f.text}</Text>)}
                </Card>
              ) : null}
              {r.muscles.length > 0 ? (
                <Collapse title="Hard sets per muscle">
                  {r.muscles.map((m, i) => (
                    <View key={m.muscle} style={{ gap: 4 }}>
                      {i > 0 ? <Divider /> : null}
                      <Row><Text v="bodyStrong" style={{ flex: 1 }}>{m.muscle}</Text><Text v="small">{m.hardSets}</Text><Badge label={STATUS[m.status]} tone={m.status === 'high' ? 'danger' : m.status === 'low' ? 'muted' : 'accent'} /></Row>
                    </View>
                  ))}
                </Collapse>
              ) : null}
              {r.feedback.responses > 0 ? <Text v="small" tone="muted">Your feedback: {r.feedback.responses} {r.feedback.responses === 1 ? 'response' : 'responses'}, average effort {r.feedback.avgEffort} out of 5.</Text> : null}
            </>
          )}
          {r.dataNotes.map((n) => <Text key={n} v="small" tone="muted">{n}</Text>)}

          {data.plan === 'pro' && r.hasData ? (
            <Card>
              <Row><Text v="heading" style={{ flex: 1 }}>Plain-language summary</Text>{data.explanationSource === 'ai' && data.explanation ? <Badge label="AI-worded" /> : null}</Row>
              {data.explanationSource === 'ai' && data.explanation ? <RichResponse content={data.explanation} /> : <Text v="small" tone="muted">The review above comes from fixed rules. You can ask for an AI-reworded summary of the same numbers.</Text>}
              {note ? <Text v="small" tone="muted">{note}</Text> : null}
              <Button title={data.explanation ? 'Refresh explanation' : 'Explain with AI'} icon="sparkles" variant="secondary" small loading={explaining} onPress={explain} />
            </Card>
          ) : null}
          <Text v="small" tone="muted">{r.method}</Text>
        </>
      ) : null}
      {insights.data?.advanced ? <MonthlyReport report={insights.data.advanced.report} /> : null}
      {data?.plan === 'free' ? <ProNote feature="advanced_analytics" title="Look back at the whole month" text="Pro adds a monthly report with your top lifts and the target muscles that got too little work, and can put each weekly review into plain words." /> : null}
    </Screen>
  );
}
