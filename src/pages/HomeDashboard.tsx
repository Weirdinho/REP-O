import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { lastAnswer } from '../utils/answers';
import { useApp } from '../context/AppContext';
import { PHOTOS } from '../data/photos';
import { avatarFor } from '../utils/avatar';
import { DEFAULT_LAYOUT, visibleWidgets, type DashboardLayout, type DashboardWidgetId } from '../utils/dashboard';
import { NextSessionTargetsCard } from '../components/training/NextSessionTargetsCard';
import { HomeLevelCard } from '../components/community/HomeLevelCard';
import { ReadinessCard } from '../components/training/ReadinessCard';
import { TodayHero } from '../components/TodayHero';
import { SkeletonCard } from '../components/Skeleton';
import { FigureThumb } from '../components/figure/FigureThumb';
import { CustomizeSheet } from '../components/home/CustomizeSheet';
import { CARD, CoachWidget, NutritionWidget, RecentWidget, RecordsWidget, ScheduleWidget, WaterWidget, WeekWidget } from '../components/home/widgets';
import type { TodayResponse } from '../types/today';

/** True from the width where Home has room for two columns. */
const useWide = () => {
  const [wide, setWide] = React.useState(() => window.matchMedia('(min-width: 1024px)').matches);
  React.useEffect(() => {
    const m = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
};

const DrillsWidget: React.FC = () => {
  const { user, exercises, openExerciseDetail, setConsumerTab } = useApp();
  // Personalized exercise recommendations matching profile target muscles & location
  const targetSet = new Set(user?.profile.targetMuscles ?? []);
  const recommended = exercises
    .filter((ex) => {
      if (user?.profile.location === 'Home' && ex.location === 'Gym') return false;
      return targetSet.size === 0 || targetSet.has(ex.muscleGroup);
    })
    .slice(0, 4);


  return (
    <section className={CARD} aria-label="Form drills">
      <div className="flex min-h-[44px] items-center justify-between">
        <h3 className="font-display text-lg font-bold">Form drills</h3>
        <button type="button" onClick={() => setConsumerTab('exercises')} className="min-h-[44px] text-sm font-semibold text-[#111412] hover:underline dark:text-[#B7F36B]">Library</button>
      </div>
      <ul className="mt-1 divide-y divide-black/8 dark:divide-white/8">
        {recommended.map((ex) => (
          <li key={ex.id}>
            <button type="button" onClick={() => openExerciseDetail(ex.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:opacity-80">
              <FigureThumb exercise={ex} size={48} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{ex.name}</span><span className="block text-[13px] text-[#5A635C] dark:text-[#929B94]">{ex.muscleGroup}, {ex.difficulty.toLowerCase()}</span></span>
              <span className="shrink-0 font-mono-tabular text-[13px] text-[#5A635C] dark:text-[#929B94]">{ex.recommendedSets} × {ex.recommendedReps}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Cards that only need the /today response; the others load their own data. */
const FROM_TODAY: DashboardWidgetId[] = ['week', 'coach', 'nutrition', 'water', 'schedule', 'records'];

/** Rough card heights, only used to keep the two desktop columns even while following the person's order. */
const HEIGHT: Record<DashboardWidgetId, number> = { week: 6, coach: 4, recovery: 8, nutrition: 5, water: 4, schedule: 5, targets: 4, records: 5, recent: 6, level: 3, drills: 7 };
const twoColumns = (ids: DashboardWidgetId[]): [DashboardWidgetId[], DashboardWidgetId[]] => {
  const cols: [DashboardWidgetId[], DashboardWidgetId[]] = [[], []];
  const h = [0, 0];
  for (const id of ids) { const c = h[0] <= h[1] ? 0 : 1; cols[c].push(id); h[c] += HEIGHT[id]; }
  return cols;
};

export const HomeDashboard: React.FC = () => {
  const { user, plans, sessions, personalRecords, startWorkoutPlan, setConsumerTab, notify } = useApp();
  const wide = useWide();

  // The server decides what to do today (see utils/todayEngine) and sends the facts the cards below show.
  const [today, setToday] = React.useState<TodayResponse | null>(() => lastAnswer('/api/today'));
  const [error, setError] = React.useState(false);
  const [tick, setTick] = React.useState(0);
  const [layout, setLayout] = React.useState<DashboardLayout | null>(() => lastAnswer<TodayResponse>('/api/today')?.layout ?? null);
  const [customize, setCustomize] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    setError(false);
    apiRequest<TodayResponse>('/api/today')
      .then((r) => { if (!cancelled) { setToday(r); setLayout(r.layout); } })
      .catch(() => !cancelled && setError(true));
    return () => { cancelled = true; };
  }, [tick, sessions.length, plans.length]);

  const totals = { workouts: sessions.length, minutes: sessions.reduce((a, s) => a + s.durationSec, 0) / 60 };
  const widget = (id: DashboardWidgetId): React.ReactNode => {
    if (!today && FROM_TODAY.includes(id)) return error ? null : <SkeletonCard label="Loading" lines={id === 'week' ? 5 : 2} />;
    switch (id) {
      case 'week': return <WeekWidget today={today!} totals={totals} />;
      case 'coach': return <CoachWidget today={today!} />;
      case 'nutrition': return <NutritionWidget today={today!} />;
      case 'water': return <WaterWidget today={today!} />;
      case 'schedule': return <ScheduleWidget today={today!} />;
      case 'records': return <RecordsWidget today={today!} best={personalRecords} />;
      case 'recovery': return <ReadinessCard />;
      case 'targets': return <NextSessionTargetsCard />;
      case 'recent': return <RecentWidget sessions={sessions} />;
      case 'level': return <HomeLevelCard />;
      case 'drills': return <DrillsWidget />;
    }
  };
  const ids = visibleWidgets(layout ?? DEFAULT_LAYOUT);
  const render = (list: DashboardWidgetId[]) => list.map((id) => <React.Fragment key={id}>{widget(id)}</React.Fragment>);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3.5">
        <img src={avatarFor(user)} alt="" referrerPolicy="no-referrer" className="h-12 w-12 rounded-full object-cover" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-[#5A635C] dark:text-[#929B94]">{greeting}</p>
          <h1 className="truncate font-display text-2xl font-bold tracking-tight">{user?.name ?? 'Athlete'}</h1>
        </div>
        <button type="button" onClick={() => setCustomize(true)} disabled={!layout} aria-label="Customise Home" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10">
          <SlidersHorizontal className="h-5 w-5" aria-hidden="true" /><span className="hidden sm:inline">Customise</span>
        </button>
      </div>

      <div className="relative flex min-h-[230px] flex-col justify-between gap-6 overflow-hidden rounded-2xl bg-[#151917] p-6 text-[#F4F6F2] sm:p-7">
        <img
          {...(user?.profile.location === 'Home' ? PHOTOS.home : PHOTOS.gym)}
          sizes="(min-width: 1024px) 1100px, 100vw"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <TodayHero
          today={today}
          error={error}
          onRetry={() => setTick((v) => v + 1)}
          plans={plans}
          onStart={startWorkoutPlan}
          onOpenPlanner={() => setConsumerTab('workouts')}
          onOpenWorkouts={() => setConsumerTab('workouts')}
        />
      </div>

      {wide ? (
        <div className="grid grid-cols-2 items-start gap-5">
          {twoColumns(ids).map((col, i) => <div key={i} className="min-w-0 space-y-5">{render(col)}</div>)}
        </div>
      ) : render(ids)}

      {customize && layout && <CustomizeSheet layout={layout} onClose={() => setCustomize(false)} onSaved={(l) => { setLayout(l); notify('Home updated.', 'success'); }} />}
    </div>
  );
};
