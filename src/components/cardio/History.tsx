import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import type { CardioSession } from '../../types/cardio';
import { activityInfo } from '../../utils/cardioMath';
import { apiRequest } from '../../utils/api';
import { formatDurationShort } from '../../utils/cardioClient';
import { BTN_GHOST, CARD, ErrorState, MUTED, Spinner, errMsg } from '../nutrition/ui';
import { METHOD_LABEL, SourceTag, fmtDateTime, fmtKm, paceOrSpeed } from './shared';

interface ListResponse {
  sessions: CardioSession[];
  nextBefore: string | null;
}

export const History: React.FC<{ refreshKey: number; onDeleted: () => void; onLogFirst: () => void }> = ({ refreshKey, onDeleted, onLogFirst }) => {
  const [items, setItems] = useState<CardioSession[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let off = false;
    setError(null);
    apiRequest<ListResponse>('/api/cardio?limit=20')
      .then((r) => {
        if (off) return;
        setItems(r.sessions);
        setNext(r.nextBefore ?? null);
      })
      .catch((e) => !off && setError(errMsg(e, 'Could not load your cardio history.')));
    return () => {
      off = true;
    };
  }, [refreshKey, nonce]);

  const more = async () => {
    if (!next) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const r = await apiRequest<ListResponse>(`/api/cardio?limit=20&before=${encodeURIComponent(next)}`);
      setItems((cur) => [...(cur ?? []), ...r.sessions.filter((s) => !(cur ?? []).some((c) => c.id === s.id))]);
      setNext(r.nextBefore ?? null);
    } catch (e) {
      setMoreError(errMsg(e, 'Could not load more sessions.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const removed = useCallback(
    (id: string) => {
      setItems((cur) => (cur ?? []).filter((s) => s.id !== id));
      onDeleted();
    },
    [onDeleted],
  );

  return (
    <section className="space-y-3" aria-labelledby="hist-heading">
      <h2 id="hist-heading" className="font-display text-xl font-bold">History</h2>
      {error && !items ? (
        <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} />
      ) : !items ? (
        <div className={CARD}><Spinner label="Loading your sessions…" /></div>
      ) : items.length === 0 ? (
        <div className={`${CARD} p-8 text-center space-y-3`}>
          <p className="text-sm font-semibold">No cardio sessions yet</p>
          <p className={`mx-auto max-w-md text-sm ${MUTED}`}>Start a timer or GPS session, or add one you already did.</p>
          <button type="button" onClick={onLogFirst} className={BTN_GHOST}>Log your first session</button>
        </div>
      ) : (
        <>
          <ul className={`${CARD} divide-y divide-black/8 dark:divide-white/8`}>
            {items.map((s) => (
              <Row key={s.id} s={s} onRemoved={removed} />
            ))}
          </ul>
          {moreError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{moreError}</p>}
          {next && (
            <div className="text-center">
              <button type="button" onClick={more} disabled={loadingMore} className={BTN_GHOST}>{loadingMore ? 'Loading…' : 'Load more'}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

const Row: React.FC<{ s: CardioSession; onRemoved: (id: string) => void }> = ({ s, onRemoved }) => {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const info = activityInfo(s.activity);
  const ps = paceOrSpeed(s);
  const panelId = `row-${s.id}`;

  const del = async () => {
    setBusy(true);
    setErr(null);
    try {
      await apiRequest(`/api/cardio/${encodeURIComponent(s.id)}`, { method: 'DELETE' });
      onRemoved(s.id);
    } catch (e) {
      setErr(errMsg(e, 'Could not delete this session.'));
      setBusy(false);
    }
  };

  return (
    <li className="p-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId} className="flex w-full items-start justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B] rounded-lg">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {info.label}
            <span className="rounded-md border border-black/10 dark:border-white/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#5A635C] dark:text-[#929B94]">{METHOD_LABEL[s.method]}</span>
          </p>
          <p className={`text-xs ${MUTED}`}>{fmtDateTime(s.startedAt)}</p>
          <p className="mt-1.5 font-mono-tabular text-xs flex flex-wrap gap-x-3 gap-y-0.5">
            <span>{formatDurationShort(s.durationSec)}</span>
            {s.distanceKm ? <span>{fmtKm(s.distanceKm)}</span> : null}
            {ps ? <span>{ps.value}</span> : null}
            {s.calories !== undefined ? <span>{s.caloriesSource === 'estimated' ? '≈ ' : ''}{s.calories} kcal{s.caloriesSource === 'estimated' ? ' est.' : ''}</span> : null}
          </p>
        </div>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} className="mt-3 space-y-3 rounded-xl border border-black/8 dark:border-white/10 p-3 text-xs">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            <div><dt className={MUTED}>Duration</dt><dd className="mt-0.5 flex items-center gap-1.5 font-mono-tabular">{formatDurationShort(s.durationSec)} <SourceTag source={s.durationSource} /></dd></div>
            {s.distanceKm ? <div><dt className={MUTED}>Distance</dt><dd className="mt-0.5 flex items-center gap-1.5 font-mono-tabular">{fmtKm(s.distanceKm)} <SourceTag source={s.distanceSource} /></dd></div> : null}
            {s.calories !== undefined ? <div><dt className={MUTED}>Calories</dt><dd className="mt-0.5 flex items-center gap-1.5 font-mono-tabular">{s.calories} kcal <SourceTag source={s.caloriesSource} /></dd></div> : null}
            {s.inclinePercent !== undefined ? <div><dt className={MUTED}>Incline</dt><dd className="mt-0.5 font-mono-tabular">{s.inclinePercent}%</dd></div> : null}
            {s.elevationGainM !== undefined ? <div><dt className={MUTED}>Elevation gain</dt><dd className="mt-0.5 font-mono-tabular">{Math.round(s.elevationGainM)} m</dd></div> : null}
            {(s.pausedSec ?? 0) > 0 ? <div><dt className={MUTED}>Paused</dt><dd className="mt-0.5 font-mono-tabular">{formatDurationShort(s.pausedSec!)}</dd></div> : null}
          </dl>
          {s.notes ? <p className="whitespace-pre-wrap"><span className={MUTED}>Notes: </span>{s.notes}</p> : null}
          <p className={MUTED}>{s.verified ? 'Counts toward challenges and leaderboards.' : 'Manual entry: does not count toward challenges or leaderboards.'}</p>
          {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>Delete this session? This cannot be undone.</span>
              <button type="button" onClick={del} disabled={busy} className="min-h-[44px] rounded-xl bg-red-600 px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Deleting…' : 'Delete'}</button>
              <button type="button" onClick={() => setConfirm(false)} disabled={busy} className={BTN_GHOST}>Cancel</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className={BTN_GHOST}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</button>
          )}
        </div>
      )}
    </li>
  );
};
