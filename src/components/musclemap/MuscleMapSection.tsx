import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Dumbbell, Lock, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AnatomyMap, IntensityLegend } from '../anatomy/AnatomyMap';
import { FINE_MUSCLE_BY_ID, type FineMuscleId } from '../../data/anatomy/muscles.ts';
import { SHORT_LABELS, heatColour, nearestView, viewsForMuscle, type BodyView } from '../../data/anatomy/body.ts';
import {
  RANGE_PRESETS,
  customRangeError,
  formatSets,
  hasTrainingData,
  intensityRecord,
  lastTrainedText,
  muscleTableRows,
  periodLabel,
  rankMuscles,
  sessionsKey,
  setsLabel,
  shiftYmd,
  todayYmd,
  trainedMuscleIds,
  type MapPeriod,
  type MapQuery,
  type RankedMuscle,
} from '../../utils/muscleMapClient.ts';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED } from '../nutrition/ui';
import { MuscleDetailPanel } from './MuscleDetailPanel';
import { useMuscleMap } from './useMuscleMap';
import { VolumeCheck } from '../insights/VolumeCheck';
import { MuscleDistribution } from '../insights/InsightSections';
import type { AdvancedInsights } from '../../utils/insights';
import type { useTrainingInsights } from '../insights/useTrainingInsights';
import { groupOfMuscle } from '../../utils/muscleVolume.ts';

const PERIODS: { id: MapPeriod; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'custom', label: 'Custom' },
];

const NOT_MEASURED = 'This counts sets you logged. It is not measured muscle activation and not a recommendation of how much to train.';

function Skeleton() {
  return (
    <div className={`${CARD} animate-pulse p-5`} role="status" aria-label="Loading your muscle map">
      <div className="mx-auto h-72 w-40 rounded-3xl bg-black/8 dark:bg-white/10" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}

function RankList({ title, items, empty, onPick, selected }: { title: string; items: RankedMuscle[]; empty: string; onPick: (id: FineMuscleId) => void; selected: FineMuscleId | null }) {
  return (
    <div className={`${CARD} p-4`}>
      <h3 className="font-display text-sm font-bold">{title}</h3>
      {items.length === 0 ? (
        <p className={`mt-2 text-xs ${MUTED}`}>{empty}</p>
      ) : (
        <ol className="mt-2 space-y-1">
          {items.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => onPick(m.id)}
                aria-pressed={selected === m.id}
                className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm transition hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${selected === m.id ? 'bg-black/5 dark:bg-white/8' : ''}`}
              >
                <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 rounded-[4px] border border-black/25 dark:border-white/25" style={{ background: heatColour(m.relativeIntensity) }} />
                <span className="min-w-0 flex-1 truncate font-medium">{FINE_MUSCLE_BY_ID[m.id].label}</span>
                <span className="shrink-0 font-mono-tabular text-xs">{formatSets(m.effectiveSets)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Training volume body map: heatmap of your completed sets per muscle, with detail on tap. */
export function MuscleMapSection({ training, distribution }: { training?: ReturnType<typeof useTrainingInsights>; distribution?: AdvancedInsights['muscleDistribution'] }) {
  const { user, sessions, exercises, setConsumerTab, openPro, openExerciseDetail } = useApp();
  const [period, setPeriod] = useState<MapPeriod>('week');
  const today = todayYmd();
  const [draftFrom, setDraftFrom] = useState(() => shiftYmd(today, -89));
  const [draftTo, setDraftTo] = useState(today);
  const [appliedRange, setAppliedRange] = useState<{ from: string; to: string }>({ from: shiftYmd(today, -89), to: today });
  const [view, setView] = useState<BodyView>('front');
  const [viewTouched, setViewTouched] = useState(false);
  const [selected, setSelected] = useState<FineMuscleId | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [showMethod, setShowMethod] = useState(false);

  const planPro = user?.planTier === 'pro';
  const refreshKey = useMemo(() => sessionsKey(sessions), [sessions]);
  const rangeError = customRangeError(draftFrom, draftTo);
  const query: MapQuery | null = period === 'custom' ? (planPro && !customRangeError(appliedRange.from, appliedRange.to) ? { period, ...appliedRange } : null) : { period };
  const { data, error, loading, retry } = useMuscleMap(query, refreshKey);
  const isPro = (data?.plan ?? (planPro ? 'pro' : 'free')) === 'pro';
  const customLocked = period === 'custom' && !planPro;

  // Apply a valid draft custom range automatically.
  useEffect(() => {
    if (!rangeError && (draftFrom !== appliedRange.from || draftTo !== appliedRange.to)) setAppliedRange({ from: draftFrom, to: draftTo });
  }, [draftFrom, draftTo, rangeError, appliedRange.from, appliedRange.to]);

  const intensity = useMemo(() => intensityRecord(data), [data]);
  const ranking = useMemo(() => rankMuscles(data), [data]);
  const rows = useMemo(() => muscleTableRows(data), [data]);
  const trained = hasTrainingData(data);

  // Pick the side with the most trained muscles unless the person chose a side themselves.
  const autoView = useMemo(() => nearestView(trainedMuscleIds(data)), [data]);
  useEffect(() => {
    if (!viewTouched) setView(autoView);
  }, [autoView, viewTouched]);

  const valueLabel = useMemo(
    () => (id: FineMuscleId) => (data ? (data.muscles[id]?.effectiveSets > 0 ? setsLabel(data.muscles[id].effectiveSets) : 'no counted sets') : undefined),
    [data],
  );

  const pick = (id: FineMuscleId | null) => {
    setSelected(id);
    if (id && !viewsForMuscle(id).includes(view)) {
      setView(viewsForMuscle(id)[0] ?? view);
      setViewTouched(true);
    }
  };

  // Moving focus to the detail panel is not needed (it is announced via aria-live in the heading); keep scroll position.
  const detailRef = useRef<HTMLDivElement>(null);
  const selectedStat = selected && data ? data.muscles[selected] : null;
  const detailQuery: MapQuery = query ?? { period: 'week' };

  const showFirstLoad = loading && !data && !customLocked;
  const refetching = loading && !!data;

  return (
    <div className="space-y-5" data-testid="muscle-map-section">
      {/* Header + period control */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Training volume body map</h2>
          <p className={`text-xs ${MUTED}`} data-testid="mm-range">
            {customLocked ? 'Custom range' : periodLabel(data?.range, period)}
          </p>
        </div>
        <div role="group" aria-label="Period" className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
          {PERIODS.map((p) => {
            const locked = p.id === 'custom' && !planPro;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={period === p.id}
                onClick={() => setPeriod(p.id)}
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-lg px-3.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${
                  period === p.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
                }`}
              >
                {p.label}
                {locked && (
                  <>
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span className="sr-only">(Pro)</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {period === 'custom' && planPro && (
        <div className={`${CARD} p-4`}>
          <div role="group" aria-label="Quick ranges" className="mb-3 flex flex-wrap gap-2">
            {RANGE_PRESETS.map((p) => (
              <button key={p.days} type="button" aria-pressed={draftTo === today && draftFrom === shiftYmd(today, 1 - p.days)} onClick={() => { setDraftTo(today); setDraftFrom(shiftYmd(today, 1 - p.days)); }} className={`${BTN_GHOST} aria-pressed:border-[#6f9f34] aria-pressed:bg-[#B7F36B]/20`}>{p.label}</button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium">
              <span>From</span>
              <input type="date" className={INPUT} value={draftFrom} max={draftTo || today} onChange={(e) => setDraftFrom(e.target.value)} />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>To</span>
              <input type="date" className={INPUT} value={draftTo} min={draftFrom} max={today} onChange={(e) => setDraftTo(e.target.value)} />
            </label>
          </div>
          {rangeError && (
            <p className="mt-2 text-xs font-semibold text-[#B42318] dark:text-[#FDA29B]" role="alert">
              {rangeError}
            </p>
          )}
        </div>
      )}

      {customLocked ? (
        <div className={`${CARD} space-y-3 p-6 text-center`} data-testid="custom-locked">
          <Lock className="mx-auto h-6 w-6 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
          <h3 className="font-display text-lg font-bold">Custom date ranges are part of Pro</h3>
          <p className={`mx-auto max-w-md text-sm ${MUTED}`}>Pick any start and end date (up to a year) to see how your training volume spread across muscles. Week and Month stay free.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => openPro('muscle_map_range')} className={BTN_PRIMARY}>
              See what Pro adds
            </button>
            <button type="button" onClick={() => setPeriod('week')} className={BTN_GHOST}>
              Back to Week
            </button>
          </div>
        </div>
      ) : showFirstLoad ? (
        <Skeleton />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={retry} />
      ) : data ? (
        <div className="space-y-5" aria-busy={refetching}>
          {error && (
            <div className={`${CARD} flex flex-wrap items-center justify-between gap-2 p-3 text-xs`} role="alert">
              <span>Couldn't refresh your muscle map ({error}). Showing the last loaded numbers.</span>
              <button type="button" onClick={retry} className={BTN_GHOST}>
                Try again
              </button>
            </div>
          )}

          {/* Totals */}
          <dl className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              ['Sessions', String(data.totals.sessions)],
              ['Completed sets', String(data.totals.completedSets)],
              ['Muscles trained', String(trainedMuscleIds(data).length)],
            ].map(([k, v]) => (
              <div key={k} className={`${CARD} p-3 sm:p-4`}>
                <dt className={`text-[11px] ${MUTED}`}>{k}</dt>
                <dd className="mt-0.5 font-mono-tabular text-xl font-bold sm:text-2xl">{v}</dd>
              </div>
            ))}
          </dl>

          {!trained && (
            <div className={`${CARD} space-y-2 p-6 text-center`} data-testid="mm-empty">
              <Dumbbell className="mx-auto h-6 w-6 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold">Complete a workout and your body map will fill in</h3>
              <p className={`mx-auto max-w-md text-sm ${MUTED}`}>
                No completed working sets were logged in this period. Warm-up sets and sets that were not marked complete are not counted.
              </p>
              <button type="button" onClick={() => setConsumerTab('workouts')} className={BTN_PRIMARY}>
                Start a workout
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
            {/* Map first on phones */}
            <div className={`${CARD} space-y-3 p-4 sm:p-5 ${refetching ? 'opacity-80' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold">Effective sets by muscle</h3>
                {refetching && (
                  <span className={`inline-flex items-center gap-1 text-[11px] ${MUTED}`} role="status">
                    <RefreshCw className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Updating…
                  </span>
                )}
              </div>
              <AnatomyMap
                view={view}
                onViewChange={(v) => {
                  setView(v);
                  setViewTouched(true);
                }}
                mode="heatmap"
                intensity={intensity}
                valueLabel={valueLabel}
                selected={selected}
                onSelect={pick}
              />
              <IntensityLegend lowLabel="Fewer sets" highLabel="Your most" noTrainingLabel="No counted sets" />
              <p className={`text-center text-[11px] ${MUTED}`}>Colour is relative to your own busiest muscle in this period.</p>
              <p className="sr-only" role="status">
                {trained ? `Showing ${trainedMuscleIds(data).length} trained muscles. ${showTable ? 'Table is shown below.' : 'Use "Show as table" for the full list of values.'}` : 'No training in this period.'}
              </p>
            </div>

            <div className="space-y-5" ref={detailRef}>
              {selected && selectedStat ? (
                <MuscleDetailPanel
                  muscle={selected}
                  stat={selectedStat}
                  weights={data.weights}
                  isPro={isPro}
                  query={detailQuery}
                  refreshKey={refreshKey}
                  onUpgrade={() => openPro('muscle_detail')}
                  onClose={() => setSelected(null)}
                  onOpenExercise={openExerciseDetail}
                  exercises={exercises}
                  group={training?.data?.muscles.items.find((x) => x.muscle === groupOfMuscle(selected))}
                  groupWeeks={training?.data?.muscles.weeks ?? 0}
                  lifts={training?.data?.strength.lifts}
                />
              ) : (
                <div className={`${CARD} p-4 text-sm ${MUTED}`}>
                  Tap a muscle on the map, or pick one from the lists, to see its sets{isPro ? ', trend and contributing exercises' : ''}.
                </div>
              )}
              {trained && (
                <>
                  <RankList title="Most trained" items={ranking.most} empty="Nothing yet." onPick={pick} selected={selected} />
                  <RankList title="Least trained" items={ranking.least} empty="Every trained muscle is already in the most-trained list." onPick={pick} selected={selected} />
                </>
              )}
            </div>
          </div>

          {training && <VolumeCheck {...training} onUpgrade={() => openPro('volume_check')} onOpenExercise={openExerciseDetail} />}
          {distribution && <MuscleDistribution rows={distribution} />}

          {trained && ranking.untrained.length > 0 && (
            <div className={`${CARD} p-4`}>
              <h3 className="font-display text-sm font-bold">
                Not trained in this period <span className={`font-mono-tabular text-xs font-medium ${MUTED}`}>({ranking.untrained.length})</span>
              </h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {ranking.untrained.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => pick(id)}
                      className="min-h-[36px] rounded-lg border border-dashed border-black/20 dark:border-white/20 px-2.5 text-xs font-medium hover:border-[#B7F36B] focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
                    >
                      {SHORT_LABELS[id]}
                    </button>
                  </li>
                ))}
              </ul>
              <p className={`mt-2 text-[11px] ${MUTED}`}>Some small or deep muscles only count when an exercise lists them, so not every muscle here is something you need to chase.</p>
            </div>
          )}

          {data.derivedExercises.length > 0 && (
            <p className={`${CARD} p-3 text-xs leading-relaxed ${MUTED}`} data-testid="mm-derived">
              {data.derivedExercises.length} exercise{data.derivedExercises.length === 1 ? ' uses' : 's use'} a less specific mapping, so their sets are spread over a whole muscle group:{' '}
              <span className="font-medium text-[#111412] dark:text-[#F4F6F2]">{data.derivedExercises.map((e) => e.name).join(', ')}</span>.
            </p>
          )}

          {/* Text alternative */}
          <div className={`${CARD} p-4`}>
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              aria-expanded={showTable}
              aria-controls="mm-table"
              className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
            >
              <span>{showTable ? 'Hide table' : 'Show as table'}</span>
              <ChevronDown className={`h-4 w-4 transition ${showTable ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <div id="mm-table" hidden={!showTable} className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <caption className="sr-only">Effective sets per muscle, {periodLabel(data.range, period)}</caption>
                <thead>
                  <tr className={`border-b border-black/10 dark:border-white/10 ${MUTED}`}>
                    <th scope="col" className="py-2 pr-2 font-medium">Muscle</th>
                    <th scope="col" className="py-2 text-right font-medium">Effective</th>
                    <th scope="col" className="py-2 text-right font-medium">Direct</th>
                    <th scope="col" className="py-2 text-right font-medium">Secondary</th>
                    <th scope="col" className="py-2 text-right font-medium">Stabiliser</th>
                    <th scope="col" className="py-2 pl-2 font-medium">Last trained</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 dark:divide-white/6">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <th scope="row" className="py-1.5 pr-2 font-medium">
                        <button type="button" onClick={() => pick(r.id)} className="text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
                          {r.label}
                        </button>
                      </th>
                      <td className="py-1.5 text-right font-mono-tabular font-bold">{formatSets(r.stat.effectiveSets)}</td>
                      <td className="py-1.5 text-right font-mono-tabular">{r.stat.directSets}</td>
                      <td className="py-1.5 text-right font-mono-tabular">{r.stat.secondarySets}</td>
                      <td className="py-1.5 text-right font-mono-tabular">{r.stat.stabiliserSets}</td>
                      <td className={`py-1.5 pl-2 ${MUTED}`}>{r.stat.lastTrainedAt ? lastTrainedText(r.stat.lastTrainedAt) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* How this is calculated */}
          <div className={`${CARD} p-4`}>
            <button
              type="button"
              onClick={() => setShowMethod((v) => !v)}
              aria-expanded={showMethod}
              aria-controls="mm-method"
              className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
            >
              <span>How this is calculated</span>
              <ChevronDown className={`h-4 w-4 transition ${showMethod ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <div id="mm-method" hidden={!showMethod} className="mt-2 space-y-3 text-sm leading-relaxed">
              <p>{data.method}</p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>Only completed, non-warm-up sets count.</li>
                <li>
                  A set adds <b>{data.weights.primary}</b> to each primary muscle, <b>{data.weights.secondary}</b> to each secondary muscle and <b>{data.weights.stabiliser}</b> to each stabiliser.
                </li>
                <li>Colours are relative to your own busiest muscle in the period, not to an ideal amount.</li>
                <li>{NOT_MEASURED}</li>
              </ul>
            </div>
          </div>
          <p className={`text-[11px] ${MUTED}`}>{NOT_MEASURED}</p>
        </div>
      ) : null}
    </div>
  );
}

export default MuscleMapSection;
