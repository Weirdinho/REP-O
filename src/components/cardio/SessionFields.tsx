import React from 'react';
import { activityInfo } from '../../utils/cardioMath';
import type { CardioActivity } from '../../types/cardio';
import { INPUT } from '../nutrition/ui';
import { Field } from './shared';

export interface DetailValues {
  h: string;
  m: string;
  s: string;
  distance: string;
  incline: string;
  elevation: string;
  calories: string;
  notes: string;
}

/** Duration, distance, incline/elevation, calories and notes shared by the manual form and the finish review. */
export const SessionFields: React.FC<{
  idPrefix: string;
  activity: CardioActivity;
  values: DetailValues;
  onChange: (patch: Partial<DetailValues>) => void;
  showCalories?: boolean;
  distanceHint?: string;
  elevationHint?: string;
}> = ({ idPrefix, activity, values, onChange, showCalories = true, distanceHint, elevationHint }) => {
  const info = activityInfo(activity);
  const p = (n: string) => `${idPrefix}-${n}`;
  return (
    <div className="space-y-4">
      <fieldset className="space-y-1">
        <legend className="text-xs font-medium">Duration</legend>
        <div className="grid grid-cols-3 gap-2">
          {(['h', 'm', 's'] as const).map((k) => (
            <div key={k} className="relative">
              <input
                id={p(k)}
                aria-label={k === 'h' ? 'Hours' : k === 'm' ? 'Minutes' : 'Seconds'}
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={values[k]}
                onChange={(e) => onChange({ [k]: e.target.value })}
                placeholder="0"
                className={`${INPUT} font-mono-tabular pr-8`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#5A635C] dark:text-[#929B94]">{k}</span>
            </div>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {info.usesDistance && (
          <Field id={p('distance')} label="Distance (km)" hint={distanceHint ?? 'Optional. Used for pace or speed.'}>
            <input id={p('distance')} type="number" inputMode="decimal" min={0} step="0.01" value={values.distance} onChange={(e) => onChange({ distance: e.target.value })} className={`${INPUT} font-mono-tabular`} />
          </Field>
        )}
        {info.usesIncline && (
          <Field id={p('incline')} label="Incline (%)" hint="Optional, 0 to 40.">
            <input id={p('incline')} type="number" inputMode="decimal" min={0} max={40} step="0.5" value={values.incline} onChange={(e) => onChange({ incline: e.target.value })} className={`${INPUT} font-mono-tabular`} />
          </Field>
        )}
        {info.usesElevation && (
          <Field id={p('elevation')} label="Elevation gain (m)" hint={elevationHint ?? 'Optional.'}>
            <input id={p('elevation')} type="number" inputMode="decimal" min={0} step="1" value={values.elevation} onChange={(e) => onChange({ elevation: e.target.value })} className={`${INPUT} font-mono-tabular`} />
          </Field>
        )}
        {showCalories && (
          <Field id={p('calories')} label="Calories (kcal)" hint="Optional. If blank, REPWISE estimates it from your weight and marks it as an estimate.">
            <input id={p('calories')} type="number" inputMode="numeric" min={0} step="1" value={values.calories} onChange={(e) => onChange({ calories: e.target.value })} className={`${INPUT} font-mono-tabular`} />
          </Field>
        )}
      </div>
      <Field id={p('notes')} label="Notes">
        <textarea id={p('notes')} rows={3} maxLength={1000} value={values.notes} onChange={(e) => onChange({ notes: e.target.value })} className={`${INPUT} resize-y`} placeholder="How did it feel? Route, weather, intervals…" />
      </Field>
    </div>
  );
};

export const emptyDetails = (): DetailValues => ({ h: '', m: '', s: '', distance: '', incline: '', elevation: '', calories: '', notes: '' });
