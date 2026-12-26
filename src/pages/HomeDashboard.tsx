import React from 'react';
import { ArrowRight, Bot, Calendar, Clock, Flame, Lock, Play, Trophy, Utensils } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { todayLocal } from '../utils/nutritionMath';
import type { NutritionDayLog } from '../types/nutrition';
import { useApp } from '../context/AppContext';
import { ActivityBarChart, CompletionRing } from '../components/Charts';
import { MEDIA_ASSETS } from '../data/mediaAssets';
import { calculateWorkoutStreak } from '../utils/fitnessMath';
import { avatarFor } from '../utils/avatar';

const LockedNutritionCard: React.FC = () => {
  const { setConsumerTab } = useApp();
  return (
    <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex flex-wrap items-center gap-x-6 gap-y-3">
      <Utensils className="h-5 w-5 text-[#929B94] shrink-0" />
      <div className="min-w-[160px] flex-1">
        <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Today's nutrition</p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold">
          <Lock className="h-3.5 w-3.5 text-[#929B94]" aria-hidden="true" /> Nutrition tracking is part of Pro
        </p>
      </div>
      <button
        type="button"
        onClick={() => setConsumerTab('pricing')}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-4 py-2 text-xs font-semibold hover:border-[#B7F36B] transition"
      >
        Upgrade to Pro <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

const TodaysNutritionCard: React.FC = () => {
  const { setConsumerTab } = useApp();
  const [log, setLog] = React.useState<NutritionDayLog | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    apiRequest<NutritionDayLog>(`/api/nutrition/log?date=${todayLocal()}`)
      .then((r) => !cancelled && setLog(r))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const goals = log?.goals;
  if (!log || !goals) return null;
  const left = Math.round(goals.calorieTarget - log.totals.kcal);
  const pPct = Math.min(100, (log.totals.proteinG / Math.max(1, goals.proteinG)) * 100);
  return (
    <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex flex-wrap items-center gap-x-8 gap-y-4">
      <Utensils className="h-5 w-5 text-[#B7F36B] shrink-0" />
      <div>
        <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Today's nutrition</p>
        <p className="font-mono-tabular text-2xl font-bold mt-1">
          {Math.abs(left).toLocaleString()} kcal {left >= 0 ? 'left' : 'over'}
        </p>
      </div>
      <div className="min-w-[160px] flex-1">
        <div className="flex justify-between text-xs">
          <span className="font-semibold">Protein</span>
          <span className="font-mono-tabular text-[#5A635C] dark:text-[#929B94]">
            {Math.round(log.totals.proteinG)} / {Math.round(goals.proteinG)} g
          </span>
        </div>
        <div className="mt-1.5 h-2 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden" role="progressbar" aria-label="Protein progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pPct)}>
          <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${pPct}%` }} />
        </div>
      </div>
      <button
        type="button"
        onClick={() => setConsumerTab('nutrition')}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 py-2 text-xs font-semibold text-[#0B0D0C] hover:brightness-95"
      >
        Log food <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export const HomeDashboard: React.FC = () => {
  const {
    user,
    plans,
    sessions,
    personalRecords,
    exercises,
    startWorkoutPlan,
    openExerciseDetail,
    setConsumerTab,
  } = useApp();

  const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const todayIndex = (new Date().getDay() + 6) % 7;
  const scheduledToday = plans.find((p) => p.scheduledDays.includes(dayLabels[todayIndex]));
  const todaysPlan = scheduledToday ?? plans[0];
  const streak = calculateWorkoutStreak(sessions);
  const totalMinutes = Math.round(sessions.reduce((acc, s) => acc + s.durationSec, 0) / 60);
  const weeklyGoalDays = user?.profile.daysPerWeek ?? 4;

  // Weekly activity distribution (Mon-Sun)
  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - todayIndex);
  const weeklyData = dayLabels.map((lbl, idx) => {
    const matching = sessions.filter((s) => {
      if (new Date(s.completedAt) < weekStart) return false;
      const d = new Date(s.completedAt).getDay();
      const normalized = d === 0 ? 6 : d - 1;
      return normalized === idx;
    });
    const mins = Math.round(matching.reduce((acc, s) => acc + s.durationSec, 0) / 60);
    return { label: lbl, value: mins, highlight: mins > 0 };
  });

  const activeDaysCount = weeklyData.filter((d) => d.value > 0).length;
  const dailyCompletionPct = Math.min(100, Math.round((activeDaysCount / Math.max(1, weeklyGoalDays)) * 100));

  // Personalized exercise recommendations matching profile target muscles & location
  const targetSet = new Set(user?.profile.targetMuscles ?? []);
  const recommended = exercises
    .filter((ex) => {
      if (user?.profile.location === 'Home' && ex.location === 'Gym') return false;
      return targetSet.size === 0 || targetSet.has(ex.muscleGroup);
    })
    .slice(0, 4);

  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? 'Good morning' : greetingHour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={avatarFor(user)}
            alt={user?.name ?? 'Athlete'}
            referrerPolicy="no-referrer"
            className="h-12 w-12 rounded-full object-cover border border-black/10 dark:border-white/15"
          />
          <div>
            <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
              {greeting} · {user?.profile.goal ?? 'Training'}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {user?.name ?? 'Athlete'}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConsumerTab('coach')}
          className="hidden md:inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-4 py-2 text-xs font-semibold hover:border-[#B7F36B] transition"
        >
          <Bot className="h-4 w-4 text-[#B7F36B]" />
          <span>Ask REPWISE AI</span>
        </button>
      </div>

      {/* Hero Row: Today's Workout Card + Daily Completion Ring */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-2xl border border-black/10 dark:border-white/10 bg-[#151917] text-[#F4F6F2] p-6 flex flex-col justify-between gap-6 relative overflow-hidden">
          <img
            src={
              user?.profile.location === 'Home'
                ? MEDIA_ASSETS.homeMobilityCover
                : MEDIA_ASSETS.hypertrophyCover
            }
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-20"
          />
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 max-w-lg">
              <p className="text-xs font-medium text-[#B7F36B]">
                {todaysPlan && !scheduledToday ? 'Next Up in Your Plan' : "Today's Scheduled Workout"}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-balance">
                {todaysPlan ? todaysPlan.title : 'Create Your First Training Plan'}
              </h2>
              {todaysPlan ? (
                <p className="text-xs sm:text-sm text-[#C8CFC9]">
                  {todaysPlan.split} · {todaysPlan.durationMin} min · {todaysPlan.exercises.length} exercises ·{' '}
                  {Array.from(new Set(todaysPlan.exercises.flatMap((e) => e.targetMuscles))).slice(0, 3).join(', ')}
                </p>
              ) : (
                <p className="text-sm text-[#929B94]">
                  Build a tailored gym or home split in the Workout Planner to get started.
                </p>
              )}
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-3">
            {todaysPlan ? (
              <>
                <button
                  type="button"
                  onClick={() => startWorkoutPlan(todaysPlan)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 py-2.5 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start Workout</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConsumerTab('workouts')}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold text-[#F4F6F2] hover:bg-white/10 transition"
                >
                  <span>View Routine</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConsumerTab('workouts')}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 py-2.5 text-sm font-semibold text-[#0B0D0C]"
              >
                <span>Open Workout Planner</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Daily & Weekly Completion Card */}
        <div className="lg:col-span-4 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Weekly Target</p>
              <h3 className="font-display text-lg font-bold">
                {activeDaysCount} of {weeklyGoalDays} sessions
              </h3>
            </div>
            <CompletionRing percent={dailyCompletionPct} />
          </div>

          {/* Weekly Calendar Strip */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-[#5A635C] dark:text-[#929B94]">
              <Calendar className="h-3.5 w-3.5" />
              <span>This Week's Schedule</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {dayLabels.map((day, idx) => {
                const done = weeklyData[idx]?.value > 0;
                const scheduled = todaysPlan?.scheduledDays.includes(day);
                return (
                  <div
                    key={day}
                    className={`flex flex-col items-center rounded-xl py-2 text-[11px] font-medium ${
                      done
                        ? 'bg-[#B7F36B] text-[#0B0D0C] font-semibold'
                        : scheduled
                        ? 'border border-[#B7F36B]/50 text-[#111412] dark:text-[#F4F6F2]'
                        : 'bg-black/4 dark:bg-white/4 text-[#5A635C] dark:text-[#929B94]'
                    }`}
                  >
                    <span>{day.slice(0, 1)}</span>
                    <span className="font-mono-tabular text-[10px] mt-0.5">{done ? '✓' : scheduled ? '•' : '–'}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {user?.planTier === 'pro' ? <TodaysNutritionCard /> : <LockedNutritionCard />}

      {/* 3 Primary Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Current Streak</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">{streak} days</p>
          </div>
          <Flame className="h-5 w-5 text-[#B7F36B]" />
        </div>
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Workouts Completed</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">{sessions.length}</p>
          </div>
          <Trophy className="h-5 w-5 text-[#B7F36B]" />
        </div>
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Training Time</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">{totalMinutes} min</p>
          </div>
          <Clock className="h-5 w-5 text-[#B7F36B]" />
        </div>
      </div>

      {/* Activity Chart & Recent Personal Records */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold">Weekly Training Minutes</h3>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Session duration logged per day</p>
            </div>
            <button
              type="button"
              onClick={() => setConsumerTab('progress')}
              className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
            >
              Full Progress
            </button>
          </div>
          <ActivityBarChart data={weeklyData} unit="m" />
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold">Recent Personal Records</h3>
            <span className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">Est. 1RM</span>
          </div>
          {personalRecords.length === 0 ? (
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
              Complete a logged session with weights to record your first personal record.
            </p>
          ) : (
            <div className="divide-y divide-black/8 dark:divide-white/8">
              {personalRecords.slice(0, 4).map((pr) => (
                <button
                  key={pr.exerciseId}
                  type="button"
                  onClick={() => openExerciseDetail(pr.exerciseId)}
                  className="w-full flex items-center justify-between py-3 text-left hover:opacity-80 transition"
                >
                  <div className="min-w-0 pr-3">
                    <p className="text-sm font-semibold truncate">{pr.exerciseName}</p>
                    <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                      {pr.weightKg} kg × {pr.reps} reps
                    </p>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold text-[#111412] dark:text-[#B7F36B] shrink-0">
                    {pr.estimated1RM} kg
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recommended Exercises */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold">Recommended Form Drills</h3>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
              Matched to your{' '}
              {user?.profile.location === 'Both'
                ? 'gym & home'
                : (user?.profile.location ?? 'Gym').toLowerCase()}{' '}
              setup & focus muscles
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConsumerTab('exercises')}
            className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
          >
            Browse Library
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {recommended.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => openExerciseDetail(ex.id)}
              className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 text-left transition hover:border-[#B7F36B] flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                  {ex.muscleGroup} · {ex.difficulty}
                </p>
                <p className="font-display text-base font-bold leading-snug">{ex.name}</p>
              </div>
              <div className="flex items-center justify-between text-xs font-mono-tabular text-[#5A635C] dark:text-[#929B94]">
                <span>{ex.recommendedSets} × {ex.recommendedReps}</span>
                <span className="text-[#111412] dark:text-[#B7F36B] font-semibold">View Demo →</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
