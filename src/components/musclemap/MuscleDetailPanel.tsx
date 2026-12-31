import { amount, toW } from '../../utils/units';
import { useMemo } from 'react';
import { Lock, X } from 'lucide-react';
import { FINE_MUSCLE_BY_ID, type FineMuscleId, type MuscleRole } from '../../data/anatomy/muscles.ts';
import { exercisesTargeting, formatSets, lastTrainedText, shortDay, type MapQuery, type MuscleMapResponse, type MuscleStat } from '../../utils/muscleMapClient.ts';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../nutrition/ui';
import { useMuscleDetail } from './useMuscleMap';
import type { Exercise } from '../../types/repwise';
import type { InsightMuscle } from '../../utils/insightsClient';
import type { LiftTrend } from '../../utils/strengthTrends';
import { GroupContext } from '../insights/VolumeCheck';
import { MuscleTrendChart } from './MuscleTrendChart';

const ROLE_NAME: Record<MuscleRole, string> = { primary: 'Primary', secondary: 'Secondary', stabiliser: 'Stabiliser' };
const TILE = 'rounded-xl bg-black/4 dark:bg-white/5 p-3';

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className={TILE}>
    <dt className={`text-[11px] ${MUTED}`}>{label}</dt>
    <dd className="mt-0.5 font-mono-tabular text-lg font-bold">{value}</dd>
  </div>
);

interface Props {
  muscle: FineMuscleId;
  stat: MuscleStat;
  weights: MuscleMapResponse['weights'];
  isPro: boolean;
  query: MapQuery;
  refreshKey: string;
  onUpgrade: () => void;
  onClose: () => void;
  onOpenExercise?: (id: string) => void;
  exercises: Exercise[];
  /** Weekly level of the muscle group this muscle belongs to. */
  group?: InsightMuscle;
  groupWeeks: number;
  lifts?: LiftTrend[];
}

/** Details for one tapped muscle. Free: the overview numbers. Pro: weekly trend, frequency, role split, top exercises, sessions. */
export function MuscleDetailPanel({ muscle, stat, weights, isPro, query, refreshKey, onUpgrade, onClose, onOpenExercise, exercises, group, groupWeeks, lifts }: Props) {
  const m = FINE_MUSCLE_BY_ID[muscle];
  const detail = useMuscleDetail(muscle, query, isPro, refreshKey);
  const a = detail.data?.analytics;
  const trained = stat.effectiveSets > 0;
  const targeting = useMemo(() => exercisesTargeting(exercises, muscle, { limit: 8 }), [exercises, muscle]);
  const history = (a?.topExercises ?? []).flatMap((e) => lifts?.find((l) => l.exerciseId === e.id && l.points.length > 1) ?? []).slice(0, 3);

  return (
    <section className={`${CARD} p-4 sm:p-5 space-y-4`} aria-label={`${m.label} details`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#5A635C] dark:text-[#929B94]">{m.group}</p>
          <h3 className="font-display text-lg font-bold leading-tight">{m.label}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close muscle details"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <p className="text-sm leading-relaxed">{m.blurb}</p>
      {m.note && <p className={`text-xs leading-relaxed ${MUTED}`}>{m.note}</p>}

      {!trained ? (
        <p className={`rounded-xl border border-dashed border-black/15 dark:border-white/15 p-3 text-sm ${MUTED}`}>No counted sets for this muscle in this period.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Effective sets" value={formatSets(stat.effectiveSets)} />
          <Stat label={`Direct sets (×${weights.primary})`} value={String(stat.directSets)} />
          <Stat label={`Secondary sets (×${weights.secondary})`} value={String(stat.secondarySets)} />
          <Stat label={`Stabiliser sets (×${weights.stabiliser})`} value={String(stat.stabiliserSets)} />
          <Stat label="Exercises" value={String(stat.exerciseCount)} />
          <Stat label="Sessions" value={String(stat.sessionCount)} />
          <div className={`${TILE} col-span-2`}>
            <dt className={`text-[11px] ${MUTED}`}>Top exercise</dt>
            <dd className="mt-0.5 truncate text-sm font-bold">{stat.topExercise ?? '–'}</dd>
          </div>
          <div className={`${TILE} col-span-2 sm:col-span-4`}>
            <dt className={`text-[11px] ${MUTED}`}>Last trained</dt>
            <dd className="mt-0.5 text-sm font-bold">{lastTrainedText(stat.lastTrainedAt)}</dd>
          </div>
        </dl>
      )}

      {group && <GroupContext m={group} weeks={groupWeeks} />}

      {!isPro ? (
        <div className="rounded-xl border border-dashed border-[#B7F36B]/70 p-4 space-y-3" data-testid="pro-locked-detail">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Muscle detail is part of Pro</p>
              <p className={`mt-0.5 text-xs leading-relaxed ${MUTED}`}>
                Pro adds the weekly trend, how often you train it, the direct vs secondary split, your top contributing exercises and the sessions that included it.
              </p>
            </div>
          </div>
          <button type="button" onClick={onUpgrade} className={BTN_PRIMARY}>
            See what Pro adds
          </button>
        </div>
      ) : detail.error && !a ? (
        <div className="space-y-2" role="alert">
          <p className="text-sm font-semibold">{detail.error}</p>
          <button type="button" onClick={detail.retry} className={BTN_GHOST}>
            Try again
          </button>
        </div>
      ) : !a ? (
        <p className={`text-sm ${MUTED}`} role="status">
          Loading detail…
        </p>
      ) : (
        <div className={`space-y-5 transition-opacity ${detail.loading ? 'opacity-70' : ''}`} aria-busy={detail.loading}>
          <div>
            <h4 className="text-sm font-bold">Weekly trend</h4>
            <p className={`mb-2 text-xs ${MUTED}`}>
              Trains on {a.trainingDays} day{a.trainingDays === 1 ? '' : 's'} · about {formatSets(a.frequencyPerWeek)}× per week
            </p>
            <MuscleTrendChart weeks={a.weeklyTrend} label={m.label} />
          </div>

          <div>
            <h4 className="text-sm font-bold">Direct vs secondary work</h4>
            <ul className="mt-2 space-y-2">
              {(['primary', 'secondary', 'stabiliser'] as const).map((role) => {
                const c = a.contributions[role];
                const total = a.effectiveSets || 1;
                const pct = Math.round((c.effectiveSets / total) * 100);
                return (
                  <li key={role}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold">{role === 'primary' ? 'Direct (primary)' : ROLE_NAME[role]}</span>
                      <span className={`font-mono-tabular ${MUTED}`}>
                        {c.sets} set{c.sets === 1 ? '' : 's'} → {formatSets(c.effectiveSets)} effective · {pct}%
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true">
                      <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold">Top contributing exercises</h4>
            {a.topExercises.length === 0 ? (
              <p className={`mt-1 text-xs ${MUTED}`}>None in this period.</p>
            ) : (
              <ul className="mt-2 divide-y divide-black/8 dark:divide-white/8">
                {a.topExercises.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      {onOpenExercise ? (
                        <button type="button" onClick={() => onOpenExercise(e.id)} className="max-w-full truncate text-left font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
                          {e.name}
                        </button>
                      ) : (
                        <p className="truncate font-semibold">{e.name}</p>
                      )}
                      <p className={`text-xs ${MUTED}`}>{ROLE_NAME[e.role]} role</p>
                    </div>
                    <p className="shrink-0 text-right font-mono-tabular text-xs">
                      <span className="font-bold">{e.sets}</span> sets
                      <br />
                      <span className={MUTED}>{formatSets(e.effectiveSets)} effective</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {history.length > 0 && (
            <div>
              <h4 className="text-sm font-bold">Performance on these exercises</h4>
              <ul className="mt-2 space-y-2 text-sm">
                {history.map((l) => (
                  <li key={l.exerciseId} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0"><span className="block truncate font-semibold">{l.name}</span><span className={`text-xs ${MUTED}`}>{l.note}</span></span>
                    <span className="shrink-0 font-mono-tabular text-xs font-bold">{l.unit === 'kg' ? toW(l.points[0].value) : l.points[0].value} → {amount(l.current, l.unit)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h4 className="text-sm font-bold">Previous sessions with this muscle</h4>
            {a.recentSessions.length === 0 ? (
              <p className={`mt-1 text-xs ${MUTED}`}>None in this period.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {a.recentSessions.map((s) => (
                  <li key={s.sessionId} className="rounded-xl border border-black/10 dark:border-white/10 p-3">
                    <p className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                      <span className="min-w-0 truncate">{s.title}</span>
                      <span className={`shrink-0 font-mono-tabular text-xs font-medium ${MUTED}`}>{shortDay(s.date)}</span>
                    </p>
                    <ul className="mt-1.5 space-y-0.5 text-xs">
                      {s.exercises.map((e) => (
                        <li key={e.id} className="flex justify-between gap-2">
                          <span className="min-w-0 truncate">
                            {e.name} <span className={MUTED}>· {ROLE_NAME[e.role].toLowerCase()}</span>
                          </span>
                          <span className="shrink-0 font-mono-tabular">{e.sets} sets</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {detail.error && (
            <p className={`text-xs ${MUTED}`} role="status">
              Couldn't refresh this detail ({detail.error}). Showing the last loaded numbers.{' '}
              <button type="button" onClick={detail.retry} className="font-semibold underline">
                Retry
              </button>
            </p>
          )}
        </div>
      )}

      {targeting.length > 0 && (
        <div>
          <h4 className="text-sm font-bold">Exercises that train it</h4>
          <ul className="mt-1 divide-y divide-black/8 dark:divide-white/8">
            {targeting.map(({ exercise, role }) => (
              <li key={exercise.id}>
                <button type="button" onClick={() => onOpenExercise?.(exercise.id)} className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
                  <span className="min-w-0 truncate font-semibold">{exercise.name}</span>
                  <span className={`shrink-0 text-xs ${MUTED}`}>{ROLE_NAME[role]}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
