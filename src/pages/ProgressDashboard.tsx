import React, { useState } from 'react';
import { Dumbbell, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { setCoachAsk } from '../utils/coachAsk';
import { sessionsKey } from '../utils/muscleMapClient';
import { Milestones, useActivity } from '../components/insights/ActivitySection';
import { RecordsCard, WorkoutHistoryCard } from '../components/insights/HistoryCards';
import { ActivityCalendar, BodyWeightGoalCard, ConsistencyCard, ExerciseProgression, InsightsSkeleton, SummaryCard } from '../components/insights/InsightSections';
import { MeasurementSheet } from '../components/insights/MeasurementSheet';
import { RecoverySection } from '../components/insights/RecoverySection';
import { ScheduleFitCard } from '../components/insights/ScheduleFitCard';
import { StrengthSection } from '../components/insights/StrengthSection';
import { useInsights } from '../components/insights/useInsights';
import { useTrainingInsights } from '../components/insights/useTrainingInsights';
import { MuscleMapSection } from '../components/musclemap/MuscleMapSection';
import { BTN_PRIMARY, CARD, ErrorState, MUTED } from '../components/nutrition/ui';
import { ProNote } from '../components/plans/ProNote';
import { RecommendationsSection } from '../components/training/RecommendationsSection';
import { WeeklyReviewSection } from '../components/training/WeeklyReviewSection';

const SECTIONS = [['overview', 'Overview'], ['strength', 'Strength'], ['bodymap', 'Body map'], ['recovery', 'Recovery'], ['review', 'Review']] as const;
type Section = (typeof SECTIONS)[number][0];
const SECTION_OF: Record<string, Section> = { bodymap: 'bodymap', 'weekly-review': 'review', strength: 'strength', recovery: 'recovery' };

/**
 * Everything about progress, each thing in one place: Overview (how much and how often), Strength (lifts, targets, records),
 * Body map (muscles), Recovery, and Review (the week and the month).
 */
export const ProgressDashboard: React.FC = () => {
  const { user, sessions, personalRecords, measurements, openExerciseDetail, setConsumerTab, tabIntent, clearTabIntent } = useApp();
  const [section, setSection] = useState<Section>(SECTION_OF[tabIntent?.section ?? ''] ?? 'overview');
  React.useEffect(() => {
    const wanted = SECTION_OF[tabIntent?.section ?? ''];
    if (wanted) {
      setSection(wanted);
      clearTabIntent();
    }
  }, [tabIntent, clearTabIntent]);

  const key = sessionsKey(sessions);
  const training = useTrainingInsights(`${key}:${user?.planTier ?? ''}`);
  const insights = useInsights(`${sessions.length}:${measurements.length}:${user?.profile.targetWeightKg ?? ''}:${user?.profile.daysPerWeek ?? ''}:${user?.planTier ?? ''}`);
  const activity = useActivity(key);
  const [logging, setLogging] = useState(false);
  const isPro = user?.planTier === 'pro';
  const fit = training.data?.schedule, strength = training.data?.strength, advanced = insights.data?.advanced;

  return (
    <div className="space-y-6">
      <div className="flex min-h-[44px] items-center justify-between gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Progress</h1>
        {section === 'overview' && <button type="button" onClick={() => setLogging(true)} className={BTN_PRIMARY}><Plus className="h-4 w-4" aria-hidden="true" />Log measurement</button>}
      </div>

      <div role="group" aria-label="Progress sections" className="flex w-full overflow-x-auto [scrollbar-width:none] rounded-xl sm:inline-flex sm:w-auto border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
        {SECTIONS.map(([id, label]) => (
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
        <div className="space-y-6">
          <RecommendationsSection explained={new Set(strength?.lifts.filter((l) => l.options.length).map((l) => l.exerciseId))} />
          <StrengthSection {...training} onAsk={(q) => { setCoachAsk(q); setConsumerTab('coach'); }} onOpenExercise={openExerciseDetail} onStart={() => setConsumerTab('workouts')} />
          <div className={advanced ? 'grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start' : ''}>
            <RecordsCard records={personalRecords} onOpenExercise={openExerciseDetail} />
            {advanced && <ExerciseProgression exercises={advanced.trainedExercises} />}
          </div>
          {!isPro && !!strength?.lifts.length && (
            <ProNote feature="strength_history" title="See every lift, and catch a plateau early"
              text={`${strength.total > strength.lifts.length ? `You have ${strength.total} lifts with history. ` : ''}Pro adds the full history and a chart for each lift, your next milestone, and what to change when progress stops.`} />
          )}
        </div>
      ) : section === 'recovery' ? (
        <RecoverySection refreshKey={key} />
      ) : section === 'bodymap' ? (
        <MuscleMapSection training={training} distribution={advanced?.muscleDistribution} />
      ) : section === 'review' ? (
        <WeeklyReviewSection refreshKey={sessions.length} monthly={advanced?.report} />
      ) : insights.loading && !insights.data ? (
        <InsightsSkeleton />
      ) : insights.error && !insights.data ? (
        <ErrorState message={insights.error} onRetry={insights.retry} />
      ) : insights.data ? (
        <div className="space-y-5" aria-busy={insights.loading}>
          {sessions.length === 0 ? (
            <div className={`${CARD} p-8 text-center space-y-3`}>
              <Dumbbell className="mx-auto h-7 w-7 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold">Your progress starts with workout one</h2>
              <p className={`mx-auto max-w-md text-sm ${MUTED}`}>Log a workout to see weekly and monthly comparisons, your consistency, a calendar and personal records.</p>
              <button type="button" onClick={() => setConsumerTab('workouts')} className={BTN_PRIMARY}>Start a workout</button>
            </div>
          ) : (
            <>
              <SummaryCard summary={insights.data.summary} sessions={sessions} mix={insights.data.workoutMix} />
              {fit?.suggestion && <ScheduleFitCard fit={fit} onChanged={training.retry} />}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
                <ConsistencyCard c={insights.data.consistency} score={activity.data?.consistency} planned={fit && !fit.suggestion ? `You trained on ${fit.keptPlanned} of ${fit.plannedTotal} planned days in the last ${fit.weeks} weeks.` : undefined} />
                <ActivityCalendar sessions={sessions} days={activity.data?.calendar} />
              </div>
            </>
          )}
          <BodyWeightGoalCard bw={insights.data.bodyweight} measurements={measurements} targetKg={user?.profile.targetWeightKg} onLog={() => setLogging(true)} />
          {sessions.length > 0 && <WorkoutHistoryCard sessions={sessions} />}
          {activity.data && sessions.length > 0 && <Milestones items={activity.data.milestones} />}
          {activity.error && !activity.data && <ErrorState message={activity.error} onRetry={activity.load} />}
        </div>
      ) : null}

      {logging && <MeasurementSheet onClose={() => setLogging(false)} />}
    </div>
  );
};
