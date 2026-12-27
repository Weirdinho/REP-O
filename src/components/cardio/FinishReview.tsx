import React, { useMemo, useState } from 'react';
import { activityInfo } from '../../utils/cardioMath';
import { splitDuration } from '../../utils/cardioClient';
import type { CardioTrackingMethod } from '../../types/cardio';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED, errMsg } from '../nutrition/ui';
import { InlineError, SourceTag } from './shared';
import { SessionFields } from './SessionFields';
import type { DetailValues } from './SessionFields';
import type { FinishedSession } from './ActiveSession';
import { buildPayload, postSession } from './saveSession';
import type { SaveResult } from './saveSession';

export const FinishReview: React.FC<{
  finished: FinishedSession;
  onSaved: (r: SaveResult) => void;
  onResume: () => void;
  onDiscard: () => void;
}> = ({ finished, onSaved, onResume, onDiscard }) => {
  const { active } = finished;
  const info = activityInfo(active.activity);
  const gpsDistance = active.method === 'gps' && active.distanceKm >= 0.02 ? Math.round(active.distanceKm * 100) / 100 : undefined;
  const gpsElev = active.method === 'gps' && active.elevationGainM >= 1 ? Math.round(active.elevationGainM) : undefined;
  const [values, setValues] = useState<DetailValues>(() => ({
    ...splitDuration(finished.movingSec),
    distance: gpsDistance !== undefined ? String(gpsDistance) : '',
    incline: '',
    elevation: gpsElev !== undefined ? String(gpsElev) : '',
    calories: '',
    notes: '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const distanceEdited = useMemo(() => {
    if (gpsDistance === undefined) return false;
    return Math.abs(Number(values.distance.replace(',', '.')) - gpsDistance) > 0.004 || values.distance.trim() === '';
  }, [gpsDistance, values.distance]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // A GPS distance the person changed is their own number now, so it is saved as a timer session with an entered distance.
    const method: CardioTrackingMethod = active.method === 'gps' && distanceEdited ? 'timer' : active.method;
    const built = buildPayload({ activity: active.activity, method, startedAt: new Date(active.startedAtMs), values, pausedSec: finished.pausedSec });
    if ('error' in built) return setError(built.error);
    setSaving(true);
    try {
      onSaved(await postSession(built.payload));
    } catch (err) {
      setError(errMsg(err, 'Could not save this session.'));
    } finally {
      setSaving(false);
    }
  };

  const distanceHint =
    active.method === 'gps'
      ? gpsDistance !== undefined
        ? distanceEdited ? 'You changed the GPS distance, so it will be saved as entered.' : 'Recorded by GPS. Edit it if it looks wrong.'
        : 'GPS did not record a usable distance. Enter one if you know it.'
      : info.usesDistance ? 'Optional. For treadmills and bikes, enter the distance shown on the console.' : undefined;

  return (
    <form onSubmit={submit} className={`${CARD} p-5 sm:p-6 space-y-5`} aria-labelledby="review-heading" noValidate>
      <div>
        <h2 id="review-heading" className="font-display text-xl font-bold">Review your {info.label.toLowerCase()} session</h2>
        <p className={`mt-1 text-xs ${MUTED}`}>
          Check the numbers before saving. Duration is the moving time{finished.pausedSec >= 60 ? ` (you paused for ${Math.round(finished.pausedSec / 60)} min)` : ''}.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1">Duration <SourceTag source="recorded" /></span>
          {gpsDistance !== undefined && !distanceEdited && <span className="inline-flex items-center gap-1">Distance <SourceTag source="recorded" /></span>}
          {(distanceEdited || (active.method === 'timer' && values.distance.trim() !== '')) && <span className="inline-flex items-center gap-1">Distance <SourceTag source="entered" /></span>}
        </div>
      </div>
      <SessionFields
        idPrefix="rev"
        activity={active.activity}
        values={values}
        onChange={(p) => setValues((v) => ({ ...v, ...p }))}
        distanceHint={distanceHint}
        elevationHint={active.method === 'gps' ? 'From GPS altitude when available. Edit if needed.' : 'Optional.'}
      />
      <InlineError message={error} />
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving ? 'Saving…' : 'Save session'}</button>
        <button type="button" onClick={onResume} disabled={saving} className={BTN_GHOST}>Back to session</button>
        {confirmDiscard ? (
          <span className="inline-flex flex-wrap items-center gap-2 text-xs">
            Discard without saving?
            <button type="button" onClick={onDiscard} className="min-h-[44px] rounded-xl border border-red-500/50 px-3 font-semibold text-red-700 dark:text-red-300">Discard</button>
            <button type="button" onClick={() => setConfirmDiscard(false)} className={BTN_GHOST}>Cancel</button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmDiscard(true)} className={`min-h-[44px] px-3 text-xs underline ${MUTED}`}>Discard</button>
        )}
      </div>
    </form>
  );
};
