import { Segment } from '../components/settings/PreferencesPanel';
import { units, type UnitPrefs } from '../utils/units';
import { UnitInput, fieldUnit } from '../components/UnitFields';
import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { BrandLogo } from '../components/BrandLogo';
import type {
  FitnessExperience,
  FitnessGoal,
  MuscleGroup,
  User,
  UserProfile,
  WorkoutLocation,
} from '../types/repwise';

const ALL_MUSCLES: MuscleGroup[] = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms',
  'Abs & Core',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Full Body',
];

const EQUIPMENT_OPTIONS = [
  'Bodyweight',
  'Dumbbells',
  'Barbell',
  'Kettlebell',
  'Pull-Up Bar',
  'Bench',
  'Resistance Bands',
  'Cables & Machines',
];

export const OnboardingFlow: React.FC = () => {
  const { user, setUser, refreshUserData, setView, setConsumerTab, openPendingReel, notify } = useApp();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<UserProfile>(() => ({
    name: user?.profile.name || user?.name || '',
    age: user?.profile.age || 26,
    heightCm: user?.profile.heightCm || 175,
    weightKg: user?.profile.weightKg || 72,
    experience: user?.profile.experience || 'Beginner',
    goal: user?.profile.goal || 'Muscle building',
    location: user?.profile.location || 'Both',
    availableEquipment: user?.profile.availableEquipment || ['Bodyweight', 'Dumbbells'],
    daysPerWeek: user?.profile.daysPerWeek || 4,
    sessionDurationMin: user?.profile.sessionDurationMin || 45,
    targetMuscles: user?.profile.targetMuscles || ['Chest', 'Back', 'Quadriceps'],
    limitations: user?.profile.limitations || '',
    onboardingCompleted: true,
  }));

  const toggleItem = <T extends string>(list: T[], val: T): T[] =>
    list.includes(val) ? list.filter((i) => i !== val) : [...list, val];

  const [savingUnits, setSavingUnits] = useState(false);
  const pickUnits = async (u: Partial<UnitPrefs>) => {
    setSavingUnits(true);
    try {
      setUser((await apiRequest<{ user: User }>('/api/profile', { method: 'PUT', body: JSON.stringify({ units: u }) })).user);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not change the units.', 'error');
    } finally {
      setSavingUnits(false);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({ ...form, onboardingCompleted: true }),
      });
      setUser(res.user);
      await refreshUserData();
      notify('Personal training profile saved and starter workout generated.', 'success');
      // Someone who joined from a shared video lands on it.
      if (!openPendingReel()) {
        setConsumerTab('home');
        setView('consumer');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save onboarding profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="status-strip min-h-[100dvh] bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2] flex flex-col justify-center pb-[max(2.5rem,calc(var(--sab)+1rem))] pl-[max(1rem,var(--sal))] pr-[max(1rem,var(--sar))] pt-[max(2.5rem,calc(var(--sat)+1rem))]">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <span className="font-mono-tabular text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            Step {step} of 3
          </span>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#B7F36B] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold">Athlete Basics</h1>
                <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
                  Used to tailor volume, suggested loads, and coaching cues.
                </p>
              </div>
              <div className="divide-y divide-black/8 dark:divide-white/8">
                <Segment label="Weights in" value={units().weight} options={[{ id: 'kg', label: 'Kilograms' }, { id: 'lb', label: 'Pounds' }]} busy={savingUnits} onPick={(weight) => void pickUnits({ weight })} />
                <Segment label="Height in" value={units().length} options={[{ id: 'cm', label: 'Centimetres' }, { id: 'in', label: 'Feet and inches' }]} busy={savingUnits} onPick={(length) => void pickUnits({ length })} />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="ob-name" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Name
                  </label>
                  <input
                    id="ob-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ob-age" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Age
                  </label>
                  <input
                    id="ob-age"
                    type="number"
                    min={13}
                    max={99}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: Number(e.target.value) })}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ob-height" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Height ({fieldUnit('height')})
                  </label>
                  <UnitInput
                    id="ob-height"
                    kind="height"
                    value={form.heightCm}
                    onChange={(heightCm) => setForm((f) => ({ ...f, heightCm }))}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ob-weight" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Weight ({fieldUnit('weight')})
                  </label>
                  <UnitInput
                    id="ob-weight"
                    kind="weight"
                    value={form.weightKg}
                    onChange={(weightKg) => setForm((f) => ({ ...f, weightKg }))}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Experience Level
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Beginner', 'Intermediate', 'Advanced'] as FitnessExperience[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setForm({ ...form, experience: lvl })}
                        className={`min-h-[40px] rounded-xl px-2 text-xs font-semibold transition ${
                          form.experience === lvl
                            ? 'bg-[#B7F36B] text-[#0B0D0C]'
                            : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold">Goals & Training Environment</h1>
                <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
                  Select where you train and what equipment you have access to.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Primary Goal</span>
                <div className="flex flex-wrap gap-2">
                  {(['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness', 'Athletic performance'] as FitnessGoal[]).map(
                    (g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setForm({ ...form, goal: g })}
                        className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                          form.goal === g
                            ? 'bg-[#B7F36B] text-[#0B0D0C]'
                            : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]'
                        }`}
                      >
                        {g}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Location</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Gym', 'Home', 'Both'] as WorkoutLocation[]).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setForm({ ...form, location: loc })}
                        className={`min-h-[40px] rounded-xl text-xs font-semibold transition ${
                          form.location === loc
                            ? 'bg-[#B7F36B] text-[#0B0D0C]'
                            : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ob-days" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Training Days / Week
                  </label>
                  <select
                    id="ob-days"
                    value={form.daysPerWeek}
                    onChange={(e) => setForm({ ...form, daysPerWeek: Number(e.target.value) })}
                    className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
                  >
                    {[2, 3, 4, 5, 6].map((d) => (
                      <option key={d} value={d}>
                        {d} days / week
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ob-dur" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Session Duration
                  </label>
                  <select
                    id="ob-dur"
                    value={form.sessionDurationMin}
                    onChange={(e) => setForm({ ...form, sessionDurationMin: Number(e.target.value) })}
                    className="w-full min-h-[40px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
                  >
                    {[20, 30, 45, 60, 75].map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Available Equipment</span>
                <div className="flex flex-wrap gap-2">
                  {EQUIPMENT_OPTIONS.map((eq) => {
                    const active = form.availableEquipment.includes(eq);
                    return (
                      <button
                        key={eq}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, availableEquipment: toggleItem(form.availableEquipment, eq) })
                        }
                        className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'bg-[#B7F36B] text-[#0B0D0C] font-semibold'
                            : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]'
                        }`}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        <span>{eq}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold">Focus Areas & Preferences</h1>
                <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
                  Choose muscle groups to prioritize and note any joint or mobility limitations.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Target Muscle Groups</span>
                <div className="flex flex-wrap gap-2">
                  {ALL_MUSCLES.map((m) => {
                    const active = form.targetMuscles.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setForm({ ...form, targetMuscles: toggleItem(form.targetMuscles, m) })}
                        className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-[#B7F36B] text-[#0B0D0C]'
                            : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-limits" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                  Training Limitations or Exercise Preferences (Optional)
                </label>
                <textarea
                  id="ob-limits"
                  rows={3}
                  value={form.limitations}
                  onChange={(e) => setForm({ ...form, limitations: e.target.value })}
                  placeholder="e.g., Avoid deep barbell squats due to knee sensitivity; prefer dumbbells."
                  className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent p-3 text-sm focus:border-[#B7F36B] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-black/8 dark:border-white/8 pt-5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-4 text-xs font-semibold"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>
            ) : (
              <div />
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && !(form.heightCm >= 90 && form.heightCm <= 250)) return notify('Check your height.', 'error');
                  if (step === 1 && !(form.weightKg >= 25 && form.weightKg <= 350)) return notify('Check your weight.', 'error');
                  setStep((s) => s + 1);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-5 text-xs font-semibold text-[#0B0D0C]"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B7F36B] px-6 text-sm font-semibold text-[#0B0D0C] disabled:opacity-60"
              >
                <span>{saving ? 'Building Dashboard...' : 'Complete Setup'}</span>
                <Check className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
