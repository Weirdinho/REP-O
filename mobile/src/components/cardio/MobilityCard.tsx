import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, ErrorBanner, Icon, Loading, ProgressBar, Sheet, Text, success } from '@/components/ui';
import { MOBILITY_MOVE_BY_ID, MOBILITY_ROUTINES, SWITCH_SEC, routineSeconds, type MobilityMove, type MobilityRoutine } from '@shared/data/mobility';

interface SessionOut { id: string; routineId: string; source: 'timed' | 'manual'; date: string; durationSec: number; verified: boolean }
interface FinishOut { session: SessionOut; counted: boolean; reason: string | null; xp: number }
interface StepStatus { consent: boolean; daysStored: number; platformReaderAvailable: boolean; note: string }
interface Phase { label: string; sec: number; move?: MobilityMove; side?: string }

function buildPhases(r: MobilityRoutine): Phase[] {
  const out: Phase[] = [];
  for (const id of r.moves) {
    const m = MOBILITY_MOVE_BY_ID.get(id)!;
    out.push({ label: 'Get ready', sec: SWITCH_SEC, move: m });
    if (m.perSide) {
      out.push({ label: m.name, sec: m.holdSec, move: m, side: 'Left side' });
      out.push({ label: 'Switch sides', sec: SWITCH_SEC, move: m });
      out.push({ label: m.name, sec: m.holdSec, move: m, side: 'Right side' });
    } else out.push({ label: m.name, sec: m.holdSec, move: m });
  }
  return out;
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

const Runner: React.FC<{ routine: MobilityRoutine; runId: string; startedMs: number; onDone: (f: FinishOut) => void; onClose: () => void }> = ({ routine, runId, startedMs, onDone, onClose }) => {
  const phases = useMemo(() => buildPhases(routine), [routine]);
  const total = useMemo(() => phases.reduce((n, p) => n + p.sec, 0), [phases]);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sent = useRef(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const elapsed = Math.max(0, (now - startedMs) / 1000);
  let acc = 0, idx = phases.length, left = 0;
  for (let i = 0; i < phases.length; i++) {
    if (elapsed < acc + phases[i].sec) { idx = i; left = acc + phases[i].sec - elapsed; break; }
    acc += phases[i].sec;
  }
  const finished = idx >= phases.length;
  const finish = useCallback(async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const moves = phases.slice(0, idx).filter((p) => p.side !== 'Left side' && p.label !== 'Get ready' && p.label !== 'Switch sides').length;
      onDone(await api<FinishOut>(`/api/mobility/${encodeURIComponent(runId)}/finish`, { method: 'POST', body: { movesDone: moves } }));
    } catch (e) { setErr(errorMessage(e)); setBusy(false); sent.current = false; }
  }, [busy, idx, onDone, phases, runId]);
  useEffect(() => { if (finished && !sent.current) { sent.current = true; void finish(); } }, [finished, finish]);
  const p = phases[Math.min(idx, phases.length - 1)];
  return (
    <Sheet visible onClose={onClose} title={routine.name}>
      <ProgressBar value={Math.min(1, elapsed / total)} />
      {finished ? <Text v="body">{busy ? 'Saving your session…' : 'Done. Saving your session.'}</Text> : (
        <View style={{ gap: 8 }}>
          <Text v="caption" tone="muted">{p.side ?? p.label}</Text>
          <Text v="heading">{p.label === 'Get ready' || p.label === 'Switch sides' ? `${p.label}: ${p.move?.name}` : p.label}</Text>
          <Text v="display" accessibilityLabel={`${Math.ceil(left)} seconds left`}>{mmss(Math.ceil(left))}</Text>
          {p.move ? (<>
            {p.move.steps.map((s, i) => <Text key={s} v="small">{i + 1}. {s}</Text>)}
            <Text v="small" tone="muted">{p.move.cue}</Text>
          </>) : null}
        </View>
      )}
      <ErrorBanner message={err} />
      {!finished ? <Button title="Stop and save" variant="ghost" onPress={() => void finish()} disabled={busy} /> : err ? <Button title="Try saving again" onPress={() => void finish()} /> : null}
      <Text v="caption" tone="muted">The server checks the time that really passed. Stopping early saves it to your history but it will not count for XP or challenges.</Text>
    </Sheet>
  );
};

export const MobilityCard: React.FC = () => {
  const t = useTheme();
  const [sessions, setSessions] = useState<SessionOut[] | null>(null);
  const [steps, setSteps] = useState<StepStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<{ routine: MobilityRoutine; id: string; startedMs: number } | null>(null);
  const [result, setResult] = useState<FinishOut | null>(null);
  const [manual, setManual] = useState(false);
  const [minutes, setMinutes] = useState('10');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([api<{ sessions: SessionOut[] }>('/api/mobility/sessions'), api<StepStatus>('/api/steps')])
      .then(([s, st]) => { setSessions(s.sessions); setSteps(st); })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  const start = async (routine: MobilityRoutine) => {
    setBusy(true); setMsg(null);
    try { const o = await api<{ id: string }>('/api/mobility/start', { method: 'POST', body: { routineId: routine.id } }); setRun({ routine, id: o.id, startedMs: Date.now() }); }
    catch (e) { setMsg(errorMessage(e)); }
    setBusy(false);
  };
  const saveManual = async () => {
    setBusy(true); setMsg(null);
    try { const o = await api<{ reason: string }>('/api/mobility/manual', { method: 'POST', body: { routineId: 'custom', minutes: Number(minutes) } }); setMsg(o.reason); setManual(false); load(); }
    catch (e) { setMsg(errorMessage(e)); }
    setBusy(false);
  };
  const consent = async (allow: boolean) => {
    setBusy(true);
    try { setSteps(await api<StepStatus>('/api/steps/consent', { method: 'POST', body: { allow } })); } catch (e) { setMsg(errorMessage(e)); }
    setBusy(false);
  };
  const verified = (sessions ?? []).filter((s) => s.source === 'timed' && s.verified);

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="leaf-outline" size={20} color={t.accentText} />
        <Text v="heading">Mobility and stretching</Text>
      </View>
      <Text v="small" tone="muted">Guided routines on a timer. Completed timed sessions earn XP and count toward mobility challenges.</Text>
      <ErrorBanner message={error} onRetry={load} />
      {!sessions && !error ? <View style={{ height: 80 }}><Loading /></View> : null}
      {sessions ? (<>
        {MOBILITY_ROUTINES.map((r) => (
          <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: t.border, borderRadius: radius.md, padding: 12 }}>
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong">{r.name}</Text>
              <Text v="caption" tone="muted">{r.blurb}</Text>
              <Text v="caption" tone="muted">{Math.round(routineSeconds(r) / 60)} min · {r.moves.length} moves</Text>
            </View>
            <Button title="Start" icon="play" small onPress={() => void start(r)} disabled={busy} />
          </View>
        ))}
        <Text v="small" tone="muted">{verified.length === 0 ? 'No timed sessions yet. Your first one earns XP.' : `${verified.length} timed session${verified.length === 1 ? '' : 's'} counted so far.`}</Text>
        <Button title="Log a past session" variant="ghost" small onPress={() => setManual((v) => !v)} />
        {manual ? (
          <View style={{ gap: 8 }}>
            <Text v="small">Minutes</Text>
            <TextInput value={minutes} onChangeText={(v) => setMinutes(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" accessibilityLabel="Minutes" style={{ minHeight: 44, borderWidth: 1, borderColor: t.border, borderRadius: radius.md, paddingHorizontal: 12, color: t.text, width: 110 }} />
            <Text v="caption" tone="muted">Typed-in sessions are saved to your own history only. They are not verified, so they do not earn XP or count toward challenges.</Text>
            <Button title="Save to history" onPress={() => void saveManual()} disabled={busy} />
          </View>
        ) : null}
        {sessions.slice(0, 5).map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text v="small">{s.date} · {Math.max(1, Math.round(s.durationSec / 60))} min</Text>
            <Badge label={s.verified ? 'Verified timed' : s.source === 'manual' ? 'Typed in, not counted' : 'Stopped early, not counted'} tone={s.verified ? undefined : 'muted'} />
          </View>
        ))}
      </>) : null}
      {msg ? <Text v="small" accessibilityRole="alert">{msg}</Text> : null}
      {steps ? (
        <View style={{ gap: 6, borderWidth: 1, borderColor: t.border, borderRadius: radius.md, padding: 12 }}>
          <Text v="bodyStrong">Steps and health data</Text>
          <Text v="caption" tone="muted">{steps.note}</Text>
          <Text v="caption" tone="muted">Step challenges will appear after you allow syncing and your phone reports real step counts.</Text>
          <Text v="caption">{steps.consent ? 'Syncing allowed' : 'Syncing off'}</Text>
          <Button title={steps.consent ? 'Turn off and delete step data' : 'Allow step syncing'} variant="ghost" small onPress={() => void consent(!steps.consent)} disabled={busy} />
        </View>
      ) : null}
      {run ? <Runner routine={run.routine} runId={run.id} startedMs={run.startedMs} onClose={() => { setRun(null); load(); }} onDone={(f) => { setRun(null); setResult(f); if (f.counted) success(); load(); }} /> : null}
      <Sheet visible={!!result} onClose={() => setResult(null)} title={result?.counted ? 'Session complete' : 'Session saved'}>
        {result ? (<>
          <Text v="bodyStrong">{Math.max(1, Math.round(result.session.durationSec / 60))} minutes{result.xp > 0 ? ` · +${result.xp} XP` : ''}</Text>
          {result.reason ? <Text v="small" tone="muted">{result.reason}</Text> : null}
          <Button title="Close" onPress={() => setResult(null)} />
        </>) : null}
      </Sheet>
    </Card>
  );
};
