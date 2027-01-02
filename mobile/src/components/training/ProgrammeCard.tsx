import React, { useCallback, useEffect, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import { Button, Card, Chip, ChipRow, Divider, Row, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import type { ProgrammeStatus, ProgrammeWeek } from '@shared/utils/programme';
import { setsLine } from '@shared/utils/setPlan';
import { ProNote } from '@/components/plans/ProNote';

interface ProgrammeResponse {
  programme: { id: string; title: string; weeks: number; startDate: string } | null;
  status?: ProgrammeStatus;
  currentWeek?: ProgrammeWeek | null;
  schedule?: Array<{ week: number; phase: 'build' | 'deload'; totalSets: number }>;
  method?: string;
}

/** Multi-week programme (Pro to start). Shows this week's sets and the build/deload pattern. */
export function ProgrammeCard() {
  const { plans, user, notify } = useApp();
  const strength = plans.filter((p) => p.kind !== 'circuit');
  const [data, setData] = useState<ProgrammeResponse | null>(() => lastAnswer('/api/training/programme'));
  const [planId, setPlanId] = useState('');
  const [weeks, setWeeks] = useState(4);
  const [busy, setBusy] = useState(false);
  const isPro = user?.planTier === 'pro';
  const load = useCallback(async () => { try { setData(await api<ProgrammeResponse>('/api/training/programme')); } catch { setData(null); } }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); await load(); notify(done, 'success'); } catch (err) { notify(errorMessage(err), 'error'); } finally { setBusy(false); }
  };
  if (!data) return null;
  if (!data.programme && !isPro) return <ProNote feature="programmes" title="Turn a plan into a multi-week programme" text="Pro builds 3 to 12 weeks on one of your plans: build weeks that add sets, then an easier week." />;
  if (!data.programme) {
    return (
      <Card>
        <Text v="heading">Multi-week programme</Text>
        <Text v="small" tone="muted">Turn one of your plans into structured weeks: three build weeks that add sets, then an easier week.</Text>
        {strength.length === 0 ? <Text v="small" tone="muted">Create a strength plan first.</Text> : (
          <>
            <ChipRow wrap>{strength.map((p) => <Chip key={p.id} label={p.title} selected={(planId || strength[0].id) === p.id} onPress={() => setPlanId(p.id)} />)}</ChipRow>
            <ChipRow wrap>{[3, 4, 6, 8, 12].map((n) => <Chip key={n} label={`${n} weeks`} selected={weeks === n} onPress={() => setWeeks(n)} />)}</ChipRow>
            <Button title="Start programme" small loading={busy} onPress={() => void act(() => api('/api/training/programme', { method: 'POST', body: { planId: planId || strength[0].id, weeks } }), 'Programme started.')} />
          </>
        )}
      </Card>
    );
  }
  const w = data.currentWeek;
  return (
    <Card>
      <Row><View style={{ flex: 1 }}><Text v="small" tone="muted">Programme · {data.programme.weeks} weeks from {data.programme.startDate}</Text><Text v="heading">{data.programme.title}</Text></View>
        <Button title="End" variant="secondary" small onPress={() => void act(() => api('/api/training/programme', { method: 'DELETE' }), 'Programme ended.')} /></Row>
      {data.status?.state === 'upcoming' ? <Text v="small">Starts in {data.status.daysUntilStart} {data.status.daysUntilStart === 1 ? 'day' : 'days'}.</Text> : null}
      {data.status?.state === 'finished' ? <Text v="small">Finished on {data.status.endDate}. End it to start another.</Text> : null}
      {w ? (
        <View style={{ gap: 6 }}>
          <Text v="bodyStrong">Week {w.week} of {data.programme.weeks}: {w.label}</Text>
          <Text v="small" tone="muted">{w.guidance}</Text>
          {w.exercises.map((e, i) => <View key={e.exerciseId}>{i > 0 ? <Divider /> : null}<Row><Text style={{ flex: 1 }}>{e.exerciseName}</Text><Text v="small">{setsLine(e)}</Text></Row></View>)}
        </View>
      ) : null}
      {data.schedule ? <ChipRow wrap>{data.schedule.map((s) => <Chip key={s.week} label={`W${s.week} ${s.phase === 'deload' ? 'Deload' : 'Build'} ${s.totalSets}`} selected={w?.week === s.week} />)}</ChipRow> : null}
      {data.method ? <Text v="small" tone="muted">{data.method}</Text> : null}
    </Card>
  );
}
