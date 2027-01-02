import React, { useCallback, useEffect, useId, useState } from 'react';
import { HeartPulse, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import { ModalSheet } from '../ModalSheet';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { RECOVERY_MUSCLES } from '../../utils/recoveryEngine';
import {
  draftFromCheckIn, FATIGUE_LABEL, GUIDANCE_LABEL, LOAD_LABEL, SORENESS_LABEL, buildCheckIn, checkInStorageKey, parseStoredCheckIn,
  type CheckInDraft, type ReadinessPayload,
} from '../../utils/trainingClient';

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const readStored = (key: string): CheckInDraft | null => {
  try { return parseStoredCheckIn(localStorage.getItem(key)); } catch { return null; }
};
const writeStored = (key: string, d: CheckInDraft) => {
  try { localStorage.setItem(key, JSON.stringify(d)); } catch { /* optional convenience */ }
};

const chip = (on: boolean) =>
  `min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${on ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'}`;

const CheckInSheet: React.FC<{ initial: CheckInDraft; hadCheckIn: boolean; onClose: () => void; onSaved: (r: ReadinessPayload, d: CheckInDraft) => void }> = ({ initial, hadCheckIn, onClose, onSaved }) => {
  const uid = useId();
  const [draft, setDraft] = useState<CheckInDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const built = buildCheckIn(draft);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ readiness: ReadinessPayload }>('/api/recovery/checkin', { method: 'POST', body: JSON.stringify({ ...built.body, date: todayKey() }) });
      onSaved(res.readiness, draft);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet title={hadCheckIn ? 'Edit today’s check-in' : 'How are you feeling today?'} description="Your own ratings, used only for training guidance. One check-in per day; saving again replaces it." onClose={onClose}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Overall fatigue</legend>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Overall fatigue, 1 fresh to 5 exhausted">
            {FATIGUE_LABEL.map((l, i) => (
              <button key={l} type="button" role="radio" aria-checked={draft.fatigue === i + 1} data-autofocus={i === 0 ? true : undefined}
                onClick={() => setDraft((d) => ({ ...d, fatigue: i + 1 }))} className={`${chip(draft.fatigue === i + 1)} flex flex-col items-center justify-center py-1`}>
                <span className="font-mono-tabular text-sm">{i + 1}</span>
                <span className="text-[10px] font-medium leading-tight">{l}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Soreness by muscle group <span className={`font-normal ${MUTED}`}>(skip any that feel fine)</span></legend>
          <div className="space-y-3">
            {RECOVERY_MUSCLES.map((m) => {
              const v = draft.soreness[m];
              return (
                <div key={m} role="radiogroup" aria-label={`${m} soreness`}>
                  <p className="mb-1 text-xs font-medium">{m}</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SORENESS_LABEL.map((l, n) => (
                      <button key={l} type="button" role="radio" aria-checked={v === n}
                        onClick={() => setDraft((d) => {
                          const soreness = { ...d.soreness };
                          if (soreness[m] === n) delete soreness[m]; else soreness[m] = n;
                          return { ...d, soreness };
                        })} className={chip(v === n)}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1">
          <label htmlFor={`${uid}-sleep`} className="text-sm font-semibold">Sleep last night (hours, optional)</label>
          <input id={`${uid}-sleep`} inputMode="decimal" value={draft.sleepHours} onChange={(e) => setDraft((d) => ({ ...d, sleepHours: e.target.value }))} placeholder="e.g. 7.5" className={`${INPUT} font-mono-tabular w-32`} />
        </div>

        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving ? 'Saving…' : 'Save check-in'}</button>
          <button type="button" onClick={onClose} className={BTN_GHOST}>Cancel</button>
        </div>
      </form>
    </ModalSheet>
  );
};

/** Home card: readiness guidance from the training log + today's self-reported check-in. */
export const ReadinessCard: React.FC<{ onChanged?: () => void; checkInOnly?: boolean }> = ({ onChanged, checkInOnly }) => {
  const { user, openPro, sessions } = useApp();
  const [data, setData] = useState<ReadinessPayload | null>(() => lastAnswer(`/api/recovery/readiness?date=${todayKey()}`));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [nonce, setNonce] = useState(0);
  const key = checkInStorageKey(user?.id, todayKey());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<ReadinessPayload>(`/api/recovery/readiness?date=${todayKey()}`)
      .then((r) => !cancelled && setData(r))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load your readiness.')))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [nonce, sessions.length]);

  const onSaved = useCallback((r: ReadinessPayload, d: CheckInDraft) => {
    writeStored(key, d);
    setData({ ...r, checkIn: d.fatigue ? { fatigue: d.fatigue, soreness: d.soreness, sleepHours: Number(d.sleepHours.replace(',', '.')) || null } : null });
    setSheet(false);
    onChanged?.();
  }, [key, onChanged]);

  const hadCheckIn = !!data?.basis.hasCheckIn;
  const initial: CheckInDraft = (data?.checkIn ? draftFromCheckIn(data.checkIn) : hadCheckIn ? readStored(key) : null) ?? { fatigue: null, soreness: {}, sleepHours: '' };
  const insufficient = data?.status === 'insufficient_data';
  const tone = data?.status === 'rest_suggested' ? 'border-amber-500/50' : data?.status === 'caution' ? 'border-amber-500/30' : '';

  return (
    <section className={`${CARD} ${tone} p-5 space-y-3`} aria-labelledby="ready-h" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartPulse className="h-5 w-5 text-[#B7F36B]" aria-hidden="true" />
          <h3 id="ready-h" className="font-display text-lg font-bold">How are you feeling today?</h3>
        </div>
        <button type="button" onClick={() => setSheet(true)} className={hadCheckIn ? BTN_GHOST : BTN_PRIMARY} disabled={loading && !data}>
          {hadCheckIn ? 'Edit check-in' : 'Quick check-in'}
        </button>
      </div>

      {loading && !data ? (
        <div className="h-14 animate-pulse rounded-xl bg-black/6 dark:bg-white/8" role="status" aria-label="Loading readiness" />
      ) : error && !data ? (
        <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
          <p className={`text-sm ${MUTED}`}>{error}</p>
          <button type="button" onClick={() => setNonce((n) => n + 1)} className="min-h-[44px] px-2 text-xs font-semibold underline">Try again</button>
        </div>
      ) : data && checkInOnly ? (
        <p className={`text-sm ${MUTED}`}>{data.checkIn ? `You entered: tired ${data.checkIn.fatigue} of 5${data.checkIn.sleepHours ? `, ${data.checkIn.sleepHours} h sleep` : ''}${Object.values(data.checkIn.soreness).some((n) => n > 0) ? `, sore ${Object.entries(data.checkIn.soreness).filter(([, n]) => n > 0).map(([m]) => m.toLowerCase()).join(', ')}` : ''}.` : 'Tiredness, soreness and sleep make this page more accurate. It takes a few seconds.'}</p>
      ) : data ? (
        <div className="space-y-3">
          {insufficient ? (
            <p className="text-sm">Not enough information yet. Answer a quick check-in, or log a workout, and REPWISE will suggest how hard to train today.</p>
          ) : (
            <div>
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Suggestion for today</p>
              <p className="font-display text-xl font-bold">{GUIDANCE_LABEL[data.guidance]}</p>
              {data.reasons.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm">{data.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              )}
            </div>
          )}

          {data.plan === 'pro' && data.perMuscle && !insufficient && (
            <div className="space-y-2">
              {data.suggestedMuscles && data.suggestedMuscles.length > 0 && (
                <p className="text-sm"><span className="font-semibold">Muscles that look fresh to train: </span>{data.suggestedMuscles.join(', ')}</p>
              )}
              <details className="rounded-xl border border-black/10 dark:border-white/10 px-3 py-1">
                <summary className="flex min-h-[44px] cursor-pointer items-center text-xs font-semibold">Muscle load (last 7 days, from your logged sets)</summary>
                <ul className="divide-y divide-black/8 dark:divide-white/8 pb-1">
                  {data.perMuscle.map((m) => (
                    <li key={m.muscle} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5 text-xs">
                      <span className="font-semibold">{m.muscle}</span>
                      <span className={`font-mono-tabular ${MUTED}`}>
                        {m.recentHardSets} sets · {m.daysSince === null ? 'not trained' : `${m.daysSince}d ago`}
                        {m.sorenessReported !== null ? ` · soreness ${SORENESS_LABEL[m.sorenessReported]?.toLowerCase()}` : ''}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${m.load === 'high' ? 'bg-amber-400/30' : m.load === 'moderate' ? 'bg-[#B7F36B]/40' : 'bg-black/8 dark:bg-white/10'}`}>{LOAD_LABEL[m.load]}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
          {data.plan === 'free' && data.proLocked.length > 0 && !insufficient && (
            <button type="button" onClick={() => openPro('readiness_detail')} className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold hover:underline">
              <Lock className="h-3 w-3" aria-hidden="true" /> Pro adds a per-muscle load list and muscle suggestions
            </button>
          )}
          <p className={`text-xs leading-relaxed ${MUTED}`}>{data.disclaimer}</p>
        </div>
      ) : null}

      {sheet && <CheckInSheet initial={initial} hadCheckIn={hadCheckIn} onClose={() => setSheet(false)} onSaved={onSaved} />}
    </section>
  );
};
