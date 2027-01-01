import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { CARDIO_ACTIVITIES } from '../../types/cardio';
import type { CardioActivity } from '../../types/cardio';
import { toLocalInputValue } from '../../utils/cardioClient';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { Field, InlineError } from './shared';
import { SessionFields, emptyDetails } from './SessionFields';
import type { DetailValues } from './SessionFields';
import { buildPayload, postSession } from './saveSession';
import type { SaveResult } from './saveSession';

export const ManualForm: React.FC<{
  initialActivity: CardioActivity;
  onSaved: (r: SaveResult) => void;
  onCancel: () => void;
}> = ({ initialActivity, onSaved, onCancel }) => {
  const [activity, setActivity] = useState<CardioActivity>(initialActivity);
  const [when, setWhen] = useState(() => toLocalInputValue(new Date()));
  const [values, setValues] = useState<DetailValues>(emptyDetails);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const maxWhen = useMemo(() => toLocalInputValue(new Date()), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const built = buildPayload({ activity, method: 'manual', startedAt: new Date(when), values });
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

  return (
    <form onSubmit={submit} className={`${CARD} p-5 sm:p-6 space-y-5`} aria-labelledby="manual-heading" noValidate>
      <div>
        <h2 id="manual-heading" className="font-display text-xl font-bold">Manual entry</h2>
        <p className={`mt-1 flex items-start gap-1.5 text-xs ${MUTED}`}>
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Manual sessions count toward your weekly totals and goals, but not toward challenges or leaderboards, because REPWISE cannot verify them.</span>
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="man-activity" label="Activity">
          <select id="man-activity" value={activity} onChange={(e) => setActivity(e.target.value as CardioActivity)} className={INPUT}>
            {CARDIO_ACTIVITIES.map((a) => (
              <option key={a.id} value={a.id} className="text-black">{a.label}</option>
            ))}
          </select>
        </Field>
        <Field id="man-when" label="Started" hint="Today or earlier.">
          <input id="man-when" type="datetime-local" required max={maxWhen} value={when} onChange={(e) => setWhen(e.target.value)} className={`${INPUT} font-mono-tabular`} />
        </Field>
      </div>
      <SessionFields idPrefix="man" activity={activity} values={values} onChange={(p) => setValues((v) => ({ ...v, ...p }))} />
      <InlineError message={error} />
      <div className="flex flex-wrap gap-2.5">
        <button type="submit" disabled={saving} className={BTN_PRIMARY}>
          {saving ? 'Saving…' : 'Save session'}
        </button>
        <button type="button" onClick={onCancel} className={BTN_GHOST}>
          Cancel
        </button>
      </div>
    </form>
  );
};
