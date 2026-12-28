import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, Footprints, Leaf, Play, ShieldCheck } from 'lucide-react';
import { MOBILITY_MOVE_BY_ID, MOBILITY_ROUTINES, SWITCH_SEC, routineSeconds, type MobilityMove, type MobilityRoutine } from '../../data/mobility.ts';
import { apiRequest } from '../../utils/api';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, MUTED, Sheet, Spinner, errMsg } from '../nutrition/ui';

interface SessionOut { id: string; routineId: string; source: 'timed' | 'manual'; date: string; durationSec: number; verified: boolean }
interface FinishOut { session: SessionOut; counted: boolean; reason: string | null; xp: number }
interface StepStatus { consent: boolean; daysStored: number; platformReaderAvailable: boolean; note: string }

interface Phase { label: string; sec: number; move?: MobilityMove; side?: string }
export function buildPhases(r: MobilityRoutine): Phase[] {
  const out: Phase[] = [];
  r.moves.forEach((id, i) => {
    const m = MOBILITY_MOVE_BY_ID.get(id)!;
    out.push({ label: 'Get ready', sec: SWITCH_SEC, move: m });
    if (m.perSide) {
      out.push({ label: m.name, sec: m.holdSec, move: m, side: 'Left side' });
      out.push({ label: 'Switch sides', sec: SWITCH_SEC, move: m });
      out.push({ label: m.name, sec: m.holdSec, move: m, side: 'Right side' });
    } else out.push({ label: m.name, sec: m.holdSec, move: m });
    void i;
  });
  return out;
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

const Runner: React.FC<{ routine: MobilityRoutine; runId: string; startedMs: number; onDone: (f: FinishOut) => void; onClose: () => void }> = ({ routine, runId, startedMs, onDone, onClose }) => {
  const phases = useMemo(() => buildPhases(routine), [routine]);
  const total = useMemo(() => phases.reduce((n, p) => n + p.sec, 0), [phases]);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sent = useRef(false);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const elapsed = Math.max(0, (now - startedMs) / 1000);
  let acc = 0;
  let idx = phases.length;
  let left = 0;
  for (let i = 0; i < phases.length; i++) {
    if (elapsed < acc + phases[i].sec) { idx = i; left = acc + phases[i].sec - elapsed; break; }
    acc += phases[i].sec;
  }
  const finished = idx >= phases.length;
  const finish = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const moves = phases.slice(0, Math.max(0, idx)).filter((p) => p.side !== 'Left side' && p.label !== 'Get ready' && p.label !== 'Switch sides').length;
      onDone(await apiRequest<FinishOut>(`/api/mobility/${runId}/finish`, { method: 'POST', body: JSON.stringify({ movesDone: moves }) }));
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
      sent.current = false;
    }
  }, [busy, idx, onDone, phases, runId]);
  useEffect(() => {
    if (finished && !sent.current) { sent.current = true; void finish(); }
  }, [finished, finish]);
  const p = phases[Math.min(idx, phases.length - 1)];
  return (
    <Sheet title={routine.name} onClose={onClose}>
      <div className="space-y-4" aria-live="off">
        <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10" role="progressbar" aria-label="Routine progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((elapsed / total) * 100))}>
          <div className="h-full rounded-full bg-[#B7F36B] transition-[width] duration-300" style={{ width: `${Math.min(100, (elapsed / total) * 100)}%` }} />
        </div>
        {finished ? (
          <p className="text-sm">{busy ? 'Saving your session…' : 'Done. Saving your session.'}</p>
        ) : (
          <>
            <div>
              <p className={`text-xs font-semibold uppercase tracking-wide ${MUTED}`}>{p.side ?? p.label}</p>
              <h3 className="font-display text-xl font-bold">{p.label === 'Get ready' || p.label === 'Switch sides' ? `${p.label}: ${p.move?.name}` : p.label}</h3>
              <p className="mt-1 font-display text-5xl font-bold tabular-nums">{mmss(Math.ceil(left))}</p>
            </div>
            {p.move && (
              <div>
                <ol className="list-decimal space-y-1 pl-5 text-sm">{p.move.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                <p className={`mt-2 text-sm ${MUTED}`}>{p.move.cue}</p>
              </div>
            )}
          </>
        )}
        {err && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>}
        <div className="flex flex-wrap gap-2">
          {!finished && (
            <button type="button" onClick={finish} className={BTN_GHOST} disabled={busy}>
              Stop and save
            </button>
          )}
          {finished && err && (
            <button type="button" onClick={finish} className={BTN_PRIMARY}>
              Try saving again
            </button>
          )}
        </div>
        <p className={`text-xs ${MUTED}`}>The server checks the time that really passed. Stopping early saves it to your history but it will not count for XP or challenges.</p>
      </div>
    </Sheet>
  );
};

/** Mobility routines, history, and the (honest) status of step data. */
export const MobilityCard: React.FC = () => {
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
    Promise.all([apiRequest<{ sessions: SessionOut[] }>('/api/mobility/sessions'), apiRequest<StepStatus>('/api/steps')])
      .then(([s, st]) => { setSessions(s.sessions); setSteps(st); })
      .catch((e) => setError(errMsg(e)));
  }, []);
  useEffect(load, [load]);

  const start = async (routine: MobilityRoutine) => {
    setBusy(true);
    setMsg(null);
    try {
      const out = await apiRequest<{ id: string }>('/api/mobility/start', { method: 'POST', body: JSON.stringify({ routineId: routine.id }) });
      setRun({ routine, id: out.id, startedMs: Date.now() });
    } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  };
  const saveManual = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const out = await apiRequest<{ reason: string }>('/api/mobility/manual', { method: 'POST', body: JSON.stringify({ routineId: 'custom', minutes: Number(minutes) }) });
      setMsg(out.reason);
      setManual(false);
      load();
    } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  };
  const toggleConsent = async (allow: boolean) => {
    setBusy(true);
    try { setSteps(await apiRequest<StepStatus>('/api/steps/consent', { method: 'POST', body: JSON.stringify({ allow }) })); } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  };

  const verified = (sessions ?? []).filter((s) => s.source === 'timed' && s.verified);
  return (
    <section className={`${CARD} p-4 sm:p-5 space-y-4`} aria-labelledby="mobility-h">
      <div className="flex items-center gap-2">
        <Leaf className="h-5 w-5 text-[#B7F36B]" aria-hidden="true" />
        <h2 id="mobility-h" className="font-display text-lg font-bold">Mobility and stretching</h2>
      </div>
      <p className={`text-sm ${MUTED}`}>Guided routines on a timer. Completed timed sessions earn XP and count toward mobility challenges.</p>
      {error && <ErrorState message={error} onRetry={load} />}
      {!sessions && !error && <Spinner />}
      {sessions && (
        <>
          <ul className="grid gap-2 sm:grid-cols-2">
            {MOBILITY_ROUTINES.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 rounded-xl border border-black/10 dark:border-white/10 p-3">
                <div>
                  <p className="text-sm font-semibold">{r.name}</p>
                  <p className={`text-xs ${MUTED}`}>{r.blurb}</p>
                  <p className={`mt-1 inline-flex items-center gap-1 text-xs ${MUTED}`}><Clock className="h-3 w-3" aria-hidden="true" />{Math.round(routineSeconds(r) / 60)} min · {r.moves.length} moves</p>
                </div>
                <button type="button" onClick={() => start(r)} disabled={busy} className={BTN_PRIMARY} aria-label={`Start ${r.name}`}>
                  <Play className="h-4 w-4" aria-hidden="true" /> Start
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className={MUTED}>{verified.length === 0 ? 'No timed sessions yet. Your first one earns XP.' : `${verified.length} timed session${verified.length === 1 ? '' : 's'} counted so far.`}</span>
            <button type="button" onClick={() => setManual((v) => !v)} className={BTN_GHOST}>Log a past session</button>
          </div>
          {manual && (
            <div className="space-y-2 rounded-xl border border-black/10 dark:border-white/10 p-3">
              <label className="block text-sm font-medium" htmlFor="mob-min">Minutes</label>
              <input id="mob-min" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, '').slice(0, 3))} className="min-h-[44px] w-28 rounded-lg border border-black/15 dark:border-white/15 bg-transparent px-3" />
              <p className={`text-xs ${MUTED}`}>Typed-in sessions are saved to your own history only. They are not verified, so they do not earn XP or count toward challenges.</p>
              <button type="button" onClick={saveManual} disabled={busy} className={BTN_PRIMARY}>Save to history</button>
            </div>
          )}
          {sessions.length > 0 && (
            <ul className="divide-y divide-black/10 dark:divide-white/10 text-sm" aria-label="Recent mobility sessions">
              {sessions.slice(0, 5).map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2">
                  <span>{s.date} · {Math.max(1, Math.round(s.durationSec / 60))} min</span>
                  <span className={`inline-flex items-center gap-1 text-xs ${s.verified ? 'text-emerald-700 dark:text-[#B7F36B]' : MUTED}`}>
                    {s.verified ? <><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified timed</> : s.source === 'manual' ? 'Typed in, not counted' : 'Stopped early, not counted'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {steps && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 p-3 space-y-2">
          <p className="flex items-center gap-2 text-sm font-semibold"><Footprints className="h-4 w-4" aria-hidden="true" /> Steps and health data</p>
          <p className={`text-xs ${MUTED}`}>{steps.note}</p>
          {steps.platformReaderAvailable ? null : <p className={`text-xs ${MUTED}`}>Step challenges will appear here after you allow syncing and your phone reports real step counts.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs">{steps.consent ? 'Syncing allowed' : 'Syncing off'}</span>
            <button type="button" disabled={busy} onClick={() => toggleConsent(!steps.consent)} className={BTN_GHOST}>
              {steps.consent ? 'Turn off and delete step data' : 'Allow step syncing'}
            </button>
          </div>
        </div>
      )}
      {run && (
        <Runner
          routine={run.routine}
          runId={run.id}
          startedMs={run.startedMs}
          onClose={() => { setRun(null); load(); }}
          onDone={(f) => { setRun(null); setResult(f); load(); window.dispatchEvent(new Event('repwise:xp-changed')); }}
        />
      )}
      {result && (
        <Sheet title={result.counted ? 'Session complete' : 'Session saved'} onClose={() => setResult(null)}>
          <div className="space-y-3 text-sm">
            <p className="flex items-center gap-2 font-semibold">{result.counted && <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />}{Math.max(1, Math.round(result.session.durationSec / 60))} minutes{result.xp > 0 ? ` · +${result.xp} XP` : ''}</p>
            {result.reason && <p className={MUTED}>{result.reason}</p>}
            <button type="button" onClick={() => setResult(null)} className={BTN_PRIMARY} data-autofocus>Close</button>
          </div>
        </Sheet>
      )}
    </section>
  );
};
