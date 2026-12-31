import { ActivitySection } from '../components/insights/ActivitySection';
import { fromLen, fromW, lUnit, toLen, toW, totalIn, vol, wUnit, wt, wtDelta } from '../utils/units';
import { RecoverySection } from '../components/insights/RecoverySection';
import { StrengthSection } from '../components/insights/StrengthSection';
import { ScheduleFitCard } from '../components/insights/ScheduleFitCard';
import { useTrainingInsights } from '../components/insights/useTrainingInsights';
import { sessionsKey } from '../utils/muscleMapClient';
import { setCoachAsk } from '../utils/coachAsk';
import React, { useMemo, useState } from 'react';
import { Dumbbell, Plus, Ruler, Scale, Trophy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ActivityBarChart, CompletionRing, TrendLineChart } from '../components/Charts';
import { apiRequest } from '../utils/api';
import type { BodyMeasurement } from '../types/repwise';
import { useInsights } from '../components/insights/useInsights';
import {
  AdvancedAnalytics,
  BodyWeightGoalCard,
  ConsistencyCard,
  InsightsSkeleton,
  SummaryCards,
  WorkoutCalendar,
} from '../components/insights/InsightSections';
import { RecommendationsSection } from '../components/training/RecommendationsSection';
import { TrainingMixCard } from '../components/insights/TrainingMixCard';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../components/nutrition/ui';
import { WeeklyReviewSection } from '../components/training/WeeklyReviewSection';
import { MuscleMapSection } from '../components/musclemap/MuscleMapSection';

type TimeRange = '1W' | '1M' | '3M' | '1Y';

type Section = 'overview' | 'strength' | 'bodymap' | 'recovery' | 'review';
const SECTION_OF: Record<string, Section> = { bodymap: 'bodymap', 'weekly-review': 'review', strength: 'strength', recovery: 'recovery' };

export const ProgressDashboard: React.FC = () => {
  const {
    user,
    sessions,
    personalRecords,
    measurements,
    setMeasurements,
    openExerciseDetail,
    notify,
    setConsumerTab,
    tabIntent,
    clearTabIntent,
  } = useApp();

  // Sections of the Progress area. 'bodymap' = training volume body map (no extra top-level nav item).
  const [section, setSection] = useState<Section>(SECTION_OF[tabIntent?.section ?? ''] ?? 'overview');
  React.useEffect(() => {
    const wanted = SECTION_OF[tabIntent?.section ?? ''];
    if (wanted) {
      setSection(wanted);
      clearTabIntent();
    }
  }, [tabIntent, clearTabIntent]);


  const training = useTrainingInsights(`${sessionsKey(sessions)}:${user?.planTier ?? ''}`);
  const insights = useInsights(`${sessions.length}:${measurements.length}:${user?.profile.targetWeightKg ?? ''}:${user?.profile.daysPerWeek ?? ''}:${user?.planTier ?? ''}`);
  const [range, setRange] = useState<TimeRange>('1M');
  const [showLogModal, setShowLogModal] = useState(false);
  const [weightKg, setWeightKg] = useState(String(toW(user?.profile.weightKg ?? 75)));
  const [waistCm, setWaistCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [thighCm, setThighCm] = useState('');
  const [saving, setSaving] = useState(false);

  const rangeDays = range === '1W' ? 7 : range === '1M' ? 30 : range === '3M' ? 90 : 365;
  const cutoff = Date.now() - rangeDays * 86_400_000;

  const filteredSessions = useMemo(
    () => sessions.filter((s) => new Date(s.completedAt).getTime() >= cutoff),
    [sessions, cutoff]
  );

  const filteredMeasurements = useMemo(
    () => measurements.filter((m) => new Date(m.date).getTime() >= cutoff),
    [measurements, cutoff]
  );

  const weightTrend = (filteredMeasurements.length ? filteredMeasurements : measurements).map((m) => ({
    label: m.date.slice(5),
    value: toW(m.weightKg),
  }));

  const volumeBars = [...filteredSessions]
    .reverse()
    .slice(-7)
    .map((s) => ({
      label: s.completedAt.slice(5, 10),
      value: totalIn(s.totalVolumeKg, 'kg'),
      highlight: true,
    }));

  const latestMeas = measurements[measurements.length - 1];
  const prevMeas = measurements[measurements.length - 2];
  const weightDelta =
    latestMeas && prevMeas ? Number((latestMeas.weightKg - prevMeas.weightKg).toFixed(1)) : 0;

  const targetWorkoutsInWindow = Math.max(1, Math.round((rangeDays / 7) * (user?.profile.daysPerWeek ?? 4)));
  const consistencyPct = Math.min(100, Math.round((filteredSessions.length / targetWorkoutsInWindow) * 100));

  const handleLogMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ measurement: BodyMeasurement; measurements: BodyMeasurement[] }>(
        '/api/progress/measurement',
        {
          method: 'POST',
          body: JSON.stringify({
            weightKg: fromW(Number(weightKg)),
            waistCm: waistCm ? fromLen(Number(waistCm)) : undefined,
            chestCm: chestCm ? fromLen(Number(chestCm)) : undefined,
            armCm: armCm ? fromLen(Number(armCm)) : undefined,
            thighCm: thighCm ? fromLen(Number(thighCm)) : undefined,
          }),
        }
      );
      setMeasurements(res.measurements);
      setShowLogModal(false);
      setWaistCm('');
      setChestCm('');
      setArmCm('');
      setThighCm('');
      notify('Body measurement logged.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to log measurement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            Performance & Biometrics · Observed Logs
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Progress Tracking</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowLogModal(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
          >
            <Plus className="h-4 w-4" />
            <span>Log Measurement</span>
          </button>
        </div>
      </div>


      <div role="group" aria-label="Progress sections" className="flex w-full overflow-x-auto [scrollbar-width:none] rounded-xl sm:inline-flex sm:w-auto border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
        {([['overview', 'Overview'], ['strength', 'Strength'], ['bodymap', 'Body map'], ['recovery', 'Recovery'], ['review', 'Review']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            onClick={() => setSection(id)}
            className={`min-h-[44px] flex-1 shrink-0 whitespace-nowrap rounded-lg px-1.5 text-xs sm:flex-none sm:px-4 font-semibold transition focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${
              section === id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'strength' ? (
        <StrengthSection {...training} onUpgrade={() => setConsumerTab('pricing')} onAsk={(q) => { setCoachAsk(q); setConsumerTab('coach'); }} onOpenExercise={openExerciseDetail} onStart={() => setConsumerTab('workouts')} />
      ) : section === 'recovery' ? (
        <RecoverySection refreshKey={sessionsKey(sessions)} onUpgrade={() => setConsumerTab('pricing')} />
      ) : section === 'bodymap' ? (
        <MuscleMapSection training={training} />
      ) : section === 'review' ? (
        <WeeklyReviewSection refreshKey={sessions.length} />
      ) : (
        <>
      {/* Real insights from /api/progress/insights */}
      {insights.loading && !insights.data ? (
        <InsightsSkeleton />
      ) : insights.error && !insights.data ? (
        <div className={`${CARD} p-6 text-center space-y-3`} role="alert">
          <p className="text-sm font-semibold">{insights.error}</p>
          <button type="button" onClick={insights.retry} className={BTN_GHOST}>
            Try again
          </button>
        </div>
      ) : insights.data ? (
        <div className="space-y-5" aria-busy={insights.loading}>
          {sessions.length === 0 ? (
            <div className={`${CARD} p-8 text-center space-y-3`}>
              <Dumbbell className="mx-auto h-7 w-7 text-[#B7F36B]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold">Your progress starts with workout one</h2>
              <p className={`mx-auto max-w-md text-sm ${MUTED}`}>
                Log a workout to unlock weekly and monthly comparisons, your consistency chart, calendar and personal records.
              </p>
              <button type="button" onClick={() => setConsumerTab('workouts')} className={BTN_PRIMARY}>
                Start a workout
              </button>
            </div>
          ) : (
            <>
              <SummaryCards summary={insights.data.summary} />
              <ActivitySection refreshKey={sessionsKey(sessions)} />
              <div className="grid gap-5 lg:grid-cols-2">
                <ConsistencyCard c={insights.data.consistency} />
                <WorkoutCalendar sessions={sessions} />
              </div>
            </>
          )}
          {training.data?.schedule && <ScheduleFitCard fit={training.data.schedule} onChanged={training.retry} />}
          {insights.data.workoutMix && <TrainingMixCard mix={insights.data.workoutMix} />}
          <BodyWeightGoalCard
            bw={insights.data.bodyweight}
            targetKg={user?.profile.targetWeightKg}
            onLog={() => setShowLogModal(true)}
          />
        </div>
      ) : null}

      {/* Range-based trends */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <h2 className="font-display text-xl font-bold">Trends</h2>
          <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
            {(['1W', '1M', '3M', '1Y'] as TimeRange[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  range === r
                    ? 'bg-[#B7F36B] text-[#0B0D0C]'
                    : 'text-[#5A635C] dark:text-[#929B94]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

      </div>

      {/* Summary Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Current Weight</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">
              {wt(latestMeas?.weightKg ?? user?.profile.weightKg ?? 0)}
            </p>
            {prevMeas && (
              <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94] mt-0.5">
                {wtDelta(weightDelta)} vs prior entry
              </p>
            )}
          </div>
          <Scale className="h-5 w-5 text-[#B7F36B]" />
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Sessions ({range})</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">{filteredSessions.length}</p>
            <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94] mt-0.5">
              Target: {targetWorkoutsInWindow}
            </p>
          </div>
          <CompletionRing percent={consistencyPct} size={60} />
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Training Volume ({range})</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">
              {vol(filteredSessions.reduce((a, s) => a + s.totalVolumeKg, 0))}
            </p>
          </div>
          <Trophy className="h-5 w-5 text-[#B7F36B]" />
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Waist / Chest</p>
            <p className="font-mono-tabular text-xl sm:text-2xl font-bold mt-1 whitespace-nowrap">
              {latestMeas?.waistCm ? toLen(latestMeas.waistCm) : '–'} / {latestMeas?.chestCm ? toLen(latestMeas.chestCm) : '–'}{' '}
              <span className="text-sm font-semibold text-[#5A635C] dark:text-[#929B94]">{lUnit()}</span>
            </p>
          </div>
          <Ruler className="h-5 w-5 shrink-0 text-[#B7F36B]" />
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold">Body Weight History</h2>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Logged scale entries ({wUnit()})</p>
          </div>
          <TrendLineChart data={weightTrend} unit={` ${wUnit()}`} />
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold">Session Training Volume</h2>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Load × reps across recent sessions</p>
          </div>
          {volumeBars.length > 0 ? (
            <ActivityBarChart data={volumeBars} unit={` ${wUnit()}`} />
          ) : (
            <div className="flex h-36 items-center justify-center text-sm text-[#5A635C] dark:text-[#929B94]">
              Complete a workout in this window to visualize session volume.
            </div>
          )}
        </div>
      </div>

      <RecommendationsSection />

      {insights.data && <AdvancedAnalytics plan={insights.data.plan} advanced={insights.data.advanced} />}

      {/* Personal Records & Workout History */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Strength Personal Records</h2>
          {personalRecords.length === 0 ? (
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">No weighted PRs logged yet.</p>
          ) : (
            <div className="divide-y divide-black/8 dark:divide-white/8">
              {personalRecords.map((pr) => (
                <button
                  key={pr.exerciseId}
                  type="button"
                  onClick={() => openExerciseDetail(pr.exerciseId)}
                  className="w-full flex items-center justify-between py-3 text-left"
                >
                  <div>
                    <p className="text-sm font-semibold">{pr.exerciseName}</p>
                    <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                      {wt(pr.weightKg)} × {pr.reps} reps · {pr.achievedAt.slice(0, 10)}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold text-[#111412] dark:text-[#B7F36B]">
                    {wt(pr.estimated1RM)} 1RM
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Workout History</h2>
          {sessions.length === 0 ? (
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">No completed workouts logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/10 text-[#5A635C] dark:text-[#929B94]">
                    <th className="py-2.5 font-medium">Session</th>
                    <th className="py-2.5 font-medium">Date</th>
                    <th className="py-2.5 font-medium text-right">Sets</th>
                    <th className="py-2.5 font-medium text-right">Volume</th>
                    <th className="py-2.5 font-medium text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 dark:divide-white/6">
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 font-semibold pr-3">{s.title}</td>
                      <td className="py-3 font-mono-tabular text-[#5A635C] dark:text-[#929B94]">
                        {s.completedAt.slice(0, 10)}
                      </td>
                      <td className="py-3 font-mono-tabular text-right">{s.totalSets}</td>
                      <td className="py-3 font-mono-tabular text-right">{vol(s.totalVolumeKg)}</td>
                      <td className="py-3 font-mono-tabular text-right">{Math.round(s.durationSec / 60)}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* Body Measurement Logging Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Log Body Measurements</h2>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="text-xs text-[#5A635C] dark:text-[#929B94]"
              >
                Cancel
              </button>
            </div>
            <form onSubmit={handleLogMeasurement} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <label htmlFor="m-weight" className="text-xs font-medium">
                    Body Weight ({wUnit()}) *
                  </label>
                  <input
                    id="m-weight"
                    type="number"
                    step="0.1"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="m-waist" className="text-xs font-medium">
                    Waist ({lUnit()})
                  </label>
                  <input
                    id="m-waist"
                    type="number"
                    step="0.1"
                    value={waistCm}
                    onChange={(e) => setWaistCm(e.target.value)}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="m-chest" className="text-xs font-medium">
                    Chest ({lUnit()})
                  </label>
                  <input
                    id="m-chest"
                    type="number"
                    step="0.1"
                    value={chestCm}
                    onChange={(e) => setChestCm(e.target.value)}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="m-arm" className="text-xs font-medium">
                    Arm ({lUnit()})
                  </label>
                  <input
                    id="m-arm"
                    type="number"
                    step="0.1"
                    value={armCm}
                    onChange={(e) => setArmCm(e.target.value)}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="m-thigh" className="text-xs font-medium">
                    Thigh ({lUnit()})
                  </label>
                  <input
                    id="m-thigh"
                    type="number"
                    step="0.1"
                    value={thighCm}
                    onChange={(e) => setThighCm(e.target.value)}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-xl bg-[#B7F36B] text-sm font-semibold text-[#0B0D0C]"
              >
                {saving ? 'Saving...' : 'Save Entry'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
