import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { User } from '../../types/repwise';
import { apiRequest } from '../../utils/api';
import { DEFAULT_REST_CHOICES, normalizeWorkoutPrefs, type WorkoutPrefs } from '../../utils/preferences';
import { restSoundOn, setRestSound } from '../../utils/restAlert';
import { formatClock } from '../../utils/circuitLogic';
import { normalizeUnits, type UnitPrefs } from '../../utils/units';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';

export function Segment<T extends string>({ label, hint, value, options, busy, onPick }: { label: string; hint?: string; value: T; options: Array<{ id: T; label: string }>; busy?: boolean; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <div className="min-w-0"><p className="text-sm font-semibold">{label}</p>{hint && <p className={`text-xs ${MUTED}`}>{hint}</p>}</div>
      <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-black/12 p-1 dark:border-white/12">
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={busy} onClick={() => value !== o.id && onPick(o.id)} className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition ${value === o.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED}`}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}
function Switch({ label, hint, on, busy, onChange }: { label: string; hint?: string; on: boolean; busy?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="min-w-0"><p className="text-sm font-semibold">{label}</p>{hint && <p className={`text-xs ${MUTED}`}>{hint}</p>}</div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)} className="flex h-11 w-14 shrink-0 items-center justify-end">
        <span className={`flex h-7 w-12 items-center rounded-full p-1 transition ${on ? 'bg-[#B7F36B]' : 'bg-black/20 dark:bg-white/20'}`}><span className={`h-5 w-5 rounded-full transition ${on ? 'translate-x-5 bg-[#0B0D0C]' : 'bg-white'}`} /></span>
      </button>
    </div>
  );
}

/** Units, appearance and workout defaults. Every change is saved at once; a failed save goes back to what the account has. */
export function PreferencesPanel() {
  const { user, setUser, notify, themeChoice, setThemeChoice } = useApp();
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(restSoundOn);
  if (!user) return null;
  const units = normalizeUnits(user.profile.units), workout = normalizeWorkoutPrefs(user.profile.workoutPrefs);
  const save = async (body: { units?: Partial<UnitPrefs>; workoutPrefs?: Partial<WorkoutPrefs> }) => {
    setBusy(true);
    try { setUser((await apiRequest<{ user: User }>('/api/profile', { method: 'PUT', body: JSON.stringify(body) })).user); }
    catch (e) { notify(e instanceof Error ? e.message : 'Could not save this. Try again.', 'error'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-6" aria-busy={busy}>
      <section aria-labelledby="pr-u">
        <h3 id="pr-u" className="font-display text-base font-bold">Units</h3>
        <div className="divide-y divide-black/8 dark:divide-white/8">
          <Segment label="Weight" hint="Also sets your plates and the steps between suggestions" busy={busy} value={units.weight} options={[{ id: 'kg', label: 'Kilograms' }, { id: 'lb', label: 'Pounds' }]} onPick={(weight) => void save({ units: { weight } })} />
          <Segment label="Height and measurements" busy={busy} value={units.length} options={[{ id: 'cm', label: 'Centimetres' }, { id: 'in', label: 'Feet and inches' }]} onPick={(length) => void save({ units: { length } })} />
        </div>
      </section>
      <section aria-labelledby="pr-w">
        <h3 id="pr-w" className="font-display text-base font-bold">Workouts</h3>
        <div className="divide-y divide-black/8 dark:divide-white/8">
          <Switch label="Start rest automatically" hint="The timer starts when you tick a set" on={workout.autoRest} busy={busy} onChange={(autoRest) => void save({ workoutPrefs: { autoRest } })} />
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
            <label htmlFor="pr-rest" className="min-w-0"><span className="block text-sm font-semibold">Default rest</span><span className={`block text-xs ${MUTED}`}>Rest you set on a single exercise is always kept</span></label>
            <select id="pr-rest" disabled={busy} value={workout.defaultRestSec ?? ''} onChange={(e) => void save({ workoutPrefs: { defaultRestSec: e.target.value ? Number(e.target.value) : null } })} className="min-h-[44px] rounded-xl border border-black/12 bg-white px-3 text-sm dark:border-white/12 dark:bg-[#151917]">
              <option value="">What the plan says</option>
              {[...new Set([...DEFAULT_REST_CHOICES, ...(workout.defaultRestSec ? [workout.defaultRestSec] : [])])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{formatClock(s)}</option>)}
            </select>
          </div>
          <Switch label="Sound when rest ends" hint="On this device" on={sound} onChange={(on) => { setRestSound(on); setSound(on); }} />
        </div>
      </section>
      <section aria-labelledby="pr-a">
        <h3 id="pr-a" className="font-display text-base font-bold">Appearance</h3>
        <Segment label="Theme" hint="On this device" value={themeChoice} options={[{ id: 'system', label: 'Match device' }, { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }]} onPick={setThemeChoice} />
      </section>
    </div>
  );
}
