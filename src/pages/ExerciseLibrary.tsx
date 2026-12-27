import { EQUIPMENT_FILTERS, equipmentTags, categoryOptions, primaryMuscleOptions, filterExercises, userEquipmentTags } from '../utils/exerciseFilters';
import { findAlternatives } from '../utils/alternatives';
import { MUSCLES } from '../utils/anatomy';
import React, { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Plus, Search, ShieldAlert, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StickFigurePlayer } from '../components/StickFigurePlayer';
import { ExerciseAnatomyPanel } from '../components/anatomy/ExerciseAnatomyPanel';
import { MuscleFilterSheet } from '../components/anatomy/MuscleFilterSheet';
import { filterByFineMuscle, muscleFilterLabel } from '../utils/muscleMapClient';
import { FINE_MUSCLE_BY_ID, type FineMuscleId } from '../data/anatomy/muscles';
import type { Exercise, MuscleGroup } from '../types/repwise';

const MUSCLE_GROUPS: Array<'All' | MuscleGroup> = [
  'All',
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

const PAGE_SIZE = 24;

export const ExerciseLibrary: React.FC = () => {
  const {
    exercises,
    selectedExerciseId,
    openExerciseDetail,
    user,
    setConsumerTab,
    startWorkoutPlan,
    notify,
  } = useApp();

  const [detailId, setDetailId] = useState<string | null>(selectedExerciseId);
  const [search, setSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<'All' | MuscleGroup>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [equipmentFilter, setEquipmentFilter] = useState<string>('All');

  // Sync external selection from Home/Explore/Progress
  React.useEffect(() => {
    if (selectedExerciseId) {
      setDetailId(selectedExerciseId);
    }
  }, [selectedExerciseId]);

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [primaryFilter, setPrimaryFilter] = useState<string>('All');
  // 'Find by muscle': fine-muscle filter chosen on the body map
  const [fineMuscle, setFineMuscle] = useState<FineMuscleId | null>(null);
  const [includeSecondary, setIncludeSecondary] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const equipmentOptions = useMemo(() => {
    const present = new Set<string>();
    for (const ex of exercises) for (const t of equipmentTags(ex.equipment)) present.add(t);
    return ['All', ...EQUIPMENT_FILTERS.filter((e) => present.has(e))];
  }, [exercises]);
  const categories = useMemo(() => categoryOptions(exercises), [exercises]);
  const primaryMuscles = useMemo(() => primaryMuscleOptions(exercises), [exercises]);

  const filtered = useMemo(
    () =>
      filterByFineMuscle(
        filterExercises(exercises, {
        query: search,
        muscleGroup: muscleFilter,
        difficulty: difficultyFilter,
        location: locationFilter,
        type: typeFilter,
        equipment: equipmentFilter,
        category: categoryFilter,
        primaryMuscle: primaryFilter,
      }),
        fineMuscle,
        includeSecondary
      ),
    [exercises, muscleFilter, difficultyFilter, locationFilter, typeFilter, equipmentFilter, categoryFilter, primaryFilter, search, fineMuscle, includeSecondary]
  );

  React.useEffect(() => { setVisible(PAGE_SIZE); }, [filtered]);
  const activeFilters = [difficultyFilter, locationFilter, typeFilter, equipmentFilter, categoryFilter, primaryFilter].filter((v) => v !== 'All').length;

  const activeExercise: Exercise | undefined = exercises.find((e) => e.id === detailId);

  const startSingleExerciseSession = (ex: Exercise) => {
    startWorkoutPlan({
      id: `quick-${ex.id}`,
      title: `Focused Drill: ${ex.name}`,
      split: 'Full Body',
      goal: user?.profile.goal || 'General fitness',
      experience: ex.difficulty,
      location: ex.location,
      durationMin: 15,
      scheduledDays: ['Today'],
      source: 'custom',
      createdAt: new Date().toISOString(),
      exercises: [
        {
          exerciseId: ex.id,
          exerciseName: ex.name,
          targetMuscles: [ex.muscleGroup],
          sets: ex.recommendedSets,
          reps: ex.recommendedReps,
          restSec: ex.recommendedRestSec,
        },
      ],
    });
    notify(`Started workout with ${ex.name}.`, 'success');
  };

  if (activeExercise) {
    const lockedPro = activeExercise.isPro && user?.planTier !== 'pro';
    const related = exercises.filter((e) => activeExercise.relatedIds.includes(e.id));
    const alternatives = findAlternatives(activeExercise, exercises, {
      owned: user?.profile.availableEquipment?.length ? userEquipmentTags(user.profile.availableEquipment) : undefined,
      limit: 6,
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDetailId(null)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>All Exercises</span>
          </button>

          <div className="flex items-center gap-2">
            {lockedPro ? (
              <button
                type="button"
                onClick={() => setConsumerTab('pricing')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Unlock Pro Breakdown</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startSingleExerciseSession(activeExercise)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
              >
                <Plus className="h-4 w-4" />
                <span>Train This Exercise</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Stick-figure demonstration */}
          <div className="lg:col-span-5 space-y-4">
            <StickFigurePlayer exercise={activeExercise} showMuscles={false} />

            <ExerciseAnatomyPanel
              key={activeExercise.id}
              exercise={activeExercise}
              exercises={exercises}
              onOpenExercise={(id) => {
                openExerciseDetail(id);
                setDetailId(id);
                window.scrollTo({ top: 0 });
              }}
            />

            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold">Prescription Baseline</h3>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-black/4 dark:bg-white/4 p-2.5">
                  <div className="font-mono-tabular text-lg font-bold">{activeExercise.recommendedSets}</div>
                  <div className="text-[11px] text-[#5A635C] dark:text-[#929B94]">Sets</div>
                </div>
                <div className="rounded-xl bg-black/4 dark:bg-white/4 p-2.5">
                  <div className="font-mono-tabular text-lg font-bold">{activeExercise.recommendedReps}</div>
                  <div className="text-[11px] text-[#5A635C] dark:text-[#929B94]">Reps</div>
                </div>
                <div className="rounded-xl bg-black/4 dark:bg-white/4 p-2.5">
                  <div className="font-mono-tabular text-lg font-bold">{activeExercise.recommendedRestSec}s</div>
                  <div className="text-[11px] text-[#5A635C] dark:text-[#929B94]">Rest</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: 13-Point Education Detail */}
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                {activeExercise.muscleGroup} · {activeExercise.exerciseType} · {activeExercise.difficulty} ·{' '}
                {activeExercise.location}
              </p>
              <h1 className="font-display text-3xl font-bold">{activeExercise.name}</h1>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                Equipment: {activeExercise.equipment}
                {activeExercise.secondaryMuscles.length > 0 &&
                  ` · Secondary: ${activeExercise.secondaryMuscles.join(', ')}`}
              </p>
            </div>

            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
              <div>
                <h2 className="font-display text-sm font-bold mb-1.5">1. Starting Position</h2>
                <p className="text-sm leading-relaxed text-[#5A635C] dark:text-[#C8CFC9]">
                  {activeExercise.startingPosition}
                </p>
              </div>

              <div>
                <h2 className="font-display text-sm font-bold mb-2">2. Movement Sequence</h2>
                <ol className="space-y-2 text-sm text-[#5A635C] dark:text-[#C8CFC9]">
                  {activeExercise.movementSequence.map((step, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="font-mono-tabular text-xs font-bold text-[#B7F36B] mt-0.5">0{i + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div>
                <h2 className="font-display text-sm font-bold mb-2">3. Correct Technique Cues</h2>
                <ul className="space-y-1.5 text-sm text-[#5A635C] dark:text-[#C8CFC9]">
                  {activeExercise.correctTechnique.map((tip, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#B7F36B] shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h2 className="font-display text-sm font-bold mb-1">4. Breathing Pattern</h2>
                <p className="text-sm text-[#5A635C] dark:text-[#C8CFC9]">{activeExercise.breathingInstructions}</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 border-t border-black/8 dark:border-white/8 pt-4">
                <div>
                  <h2 className="font-display text-sm font-bold mb-2">Common Mistakes</h2>
                  <ul className="space-y-1.5 text-xs text-[#5A635C] dark:text-[#929B94]">
                    {activeExercise.commonMistakes.map((m, i) => (
                      <li key={i}>• {m}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold mb-2 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-[#B7F36B]" />
                    <span>Safety Tips</span>
                  </h2>
                  <ul className="space-y-1.5 text-xs text-[#5A635C] dark:text-[#929B94]">
                    {activeExercise.safetyTips.map((s, i) => (
                      <li key={i}>• {s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {alternatives.length > 0 && (
              <div className="space-y-2.5">
                <h2 className="font-display text-base font-bold">Alternatives</h2>
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                  Swap-ins that train the same muscles
                  {user?.profile.availableEquipment?.length ? ', ranked for the equipment you own' : ''}.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {alternatives.map((alt) => (
                    <button
                      key={alt.exercise.id}
                      type="button"
                      onClick={() => openExerciseDetail(alt.exercise.id)}
                      className="min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 text-left hover:border-[#B7F36B] transition"
                    >
                      <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                        {alt.exercise.muscleGroup} · {alt.exercise.equipment}
                      </p>
                      <p className="font-display text-sm font-bold mt-0.5">{alt.exercise.name}</p>
                      <p className="mt-1 text-xs font-semibold text-[#3d6b0f] dark:text-[#B7F36B]">{alt.reason}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {related.length > 0 && (
              <div className="space-y-2.5">
                <h2 className="font-display text-base font-bold">Variations & Related Exercises</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {related.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => openExerciseDetail(rel.id)}
                      className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 text-left hover:border-[#B7F36B] transition"
                    >
                      <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                        {rel.muscleGroup} · {rel.equipment}
                      </p>
                      <p className="font-display text-sm font-bold mt-0.5">{rel.name}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            Visual Form Database · {exercises.length} Exercises
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Exercise Library</h1>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 space-y-4">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#929B94]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search exercises, equipment, muscles"
              aria-label="Search exercises"
              className="w-full min-h-[46px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent pl-10 pr-3.5 text-sm focus:border-[#B7F36B] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            aria-controls="library-filters"
            className={`inline-flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold ${activeFilters ? 'border-[#B7F36B]' : 'border-black/12 dark:border-white/12'}`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Filters{activeFilters ? ` (${activeFilters})` : ''}</span>
          </button>
        </div>
        {filtersOpen && (
          <div id="library-filters" className="grid gap-3 sm:grid-cols-3">
          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-xs font-medium"
          >
            <option value="All">All Difficulties</option>
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
          <select
            aria-label="Filter by location"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-xs font-medium"
          >
            <option value="All">Gym & Home</option>
            <option value="Gym">Gym Only</option>
            <option value="Home">Home Friendly</option>
          </select>
          <select
            aria-label="Filter by exercise type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[46px] w-full rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-xs font-medium"
          >
            <option value="All">Compound & Isolation</option>
            <option value="Compound">Compound</option>
            <option value="Isolation">Isolation</option>
          </select>
          </div>
        )}

        {/* Muscle Group Selector */}
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>button]:shrink-0" role="group" aria-label="Muscle group">
          {MUSCLE_GROUPS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMuscleFilter(m)}
              className={`min-h-[44px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                muscleFilter === m
                  ? 'bg-[#B7F36B] text-[#0B0D0C]'
                  : 'bg-black/5 dark:bg-white/5 text-[#5A635C] dark:text-[#929B94] hover:text-[#111412] dark:hover:text-[#F4F6F2]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Find by muscle (body map) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFinderOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-black/12 dark:border-white/12 px-3 text-xs font-semibold hover:border-[#B7F36B] focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
          >
            <UserRound className="h-4 w-4" aria-hidden="true" />
            <span>Find by muscle</span>
          </button>
          {fineMuscle && (
            <>
              <span className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-[#B7F36B] pl-3 pr-1 text-xs font-semibold text-[#0B0D0C]">
                {muscleFilterLabel(fineMuscle, includeSecondary)}
                <button
                  type="button"
                  onClick={() => setFineMuscle(null)}
                  aria-label={`Clear muscle filter: ${FINE_MUSCLE_BY_ID[fineMuscle].label}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-black/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
              <label className="inline-flex min-h-[40px] items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={includeSecondary} onChange={(e) => setIncludeSecondary(e.target.checked)} className="h-4 w-4 accent-[#B7F36B]" />
                <span>Include secondary</span>
              </label>
            </>
          )}
        </div>

        {filtersOpen && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-xs text-[#5A635C] dark:text-[#929B94]">
           <label className="flex items-center gap-2">
            <span>Equipment:</span>
            <select
              aria-label="Filter by equipment"
              value={equipmentFilter}
              onChange={(e) => setEquipmentFilter(e.target.value)}
              className="min-h-[44px] rounded-lg border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
            >
              {equipmentOptions.map((eq) => (
                <option key={eq} value={eq}>
                  {eq}
                </option>
              ))}
            </select>
           </label>
           <label className="flex items-center gap-2">
            <span>Category:</span>
            <select
              aria-label="Filter by movement category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[44px] rounded-lg border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
            >
              <option value="All">All</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
           </label>
           <label className="flex items-center gap-2">
            <span>Primary muscle:</span>
            <select
              aria-label="Filter by primary muscle"
              value={primaryFilter}
              onChange={(e) => setPrimaryFilter(e.target.value)}
              className="min-h-[44px] rounded-lg border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
            >
              <option value="All">All</option>
              {primaryMuscles.map((m) => (
                <option key={m} value={m}>
                  {MUSCLES[m].name}
                </option>
              ))}
            </select>
           </label>
          </div>
        )}
        <div className="flex items-center justify-end text-xs text-[#5A635C] dark:text-[#929B94]">
          <span className="font-mono-tabular">{filtered.length} results</span>
        </div>
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-10 text-center space-y-2">
          <p className="font-display text-lg font-bold">No matching exercises</p>
          <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
            Try clearing one of your muscle, equipment, or difficulty filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setMuscleFilter('All');
              setDifficultyFilter('All');
              setLocationFilter('All');
              setTypeFilter('All');
              setEquipmentFilter('All');
              setCategoryFilter('All');
              setPrimaryFilter('All');
              setFineMuscle(null);
            }}
            className="mt-2 rounded-xl bg-[#B7F36B] px-4 py-2 text-xs font-semibold text-[#0B0D0C]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.slice(0, visible).map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => {
                setDetailId(ex.id);
                openExerciseDetail(ex.id);
              }}
              className="group rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 text-left transition hover:border-[#B7F36B] flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#5A635C] dark:text-[#929B94]">
                  <span>
                    {ex.muscleGroup} · {ex.exerciseType}
                  </span>
                  {ex.isPro && (
                    <span className="font-semibold text-[#111412] dark:text-[#B7F36B]">Pro</span>
                  )}
                </div>
                <h2 className="font-display text-lg font-bold group-hover:text-[#111412] dark:group-hover:text-[#B7F36B] transition">
                  {ex.name}
                </h2>
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                  {ex.equipment} · {ex.difficulty} · {ex.location}
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-black/8 dark:border-white/8 pt-3 text-xs">
                <span className="font-mono-tabular text-[#5A635C] dark:text-[#929B94]">
                  {ex.recommendedSets} sets × {ex.recommendedReps}
                </span>
                <span className="font-semibold text-[#111412] dark:text-[#B7F36B]">Inspect Form →</span>
              </div>
            </button>
          ))}
        </div>
      )}
      {filtered.length > visible && (
        <div className="flex flex-col items-center gap-2 pt-2">
          <p className="text-xs text-[#5A635C] dark:text-[#929B94]" role="status">Showing {visible} of {filtered.length}</p>
          <button type="button" onClick={() => setVisible((v) => v + PAGE_SIZE)} className="min-h-[48px] rounded-xl border border-black/15 px-6 text-sm font-semibold dark:border-white/15">Show more</button>
        </div>
      )}

      {finderOpen && (
        <MuscleFilterSheet
          exercises={exercises}
          muscle={fineMuscle}
          includeSecondary={includeSecondary}
          onChange={(m, inc) => {
            setFineMuscle(m);
            setIncludeSecondary(inc);
          }}
          onClose={() => setFinderOpen(false)}
        />
      )}
    </div>
  );
};
