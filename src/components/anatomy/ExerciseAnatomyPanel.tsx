import { useEffect, useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import type { Exercise } from '../../types/repwise';
import type { FineMuscleId, MuscleRole } from '../../data/anatomy/muscles.ts';
import { SHORT_LABELS, nearestView, viewsForMuscle, type BodyView } from '../../data/anatomy/body.ts';
import { exerciseAnatomy, exercisesTargeting, roleRecord } from '../../utils/muscleMapClient.ts';
import { AnatomyInfoCard, AnatomyMap, MuscleLegend } from './AnatomyMap';
import { CARD, MUTED } from '../nutrition/ui';

export const ANATOMY_DISCLAIMER = 'Shows which muscles the exercise is commonly described as working. It is not measured muscle activation.';

const ROLE_HEADING: Record<MuscleRole, string> = { primary: 'Primary', secondary: 'Secondary', stabiliser: 'Stabilising' };
const ROLE_NAME: Record<MuscleRole, string> = { primary: 'Primary', secondary: 'Secondary', stabiliser: 'Stabiliser' };

/** Small swatch that mirrors the map: solid = primary, lighter = secondary, hatched + dashed = stabiliser. */
function RoleSwatch({ role }: { role: MuscleRole }) {
  const style: React.CSSProperties =
    role === 'primary'
      ? { background: 'var(--rw-accent)', border: '1.5px solid var(--am-line)' }
      : role === 'secondary'
        ? { background: 'var(--am-secondary)', border: '1.5px solid var(--am-line)' }
        : { background: 'repeating-linear-gradient(45deg, var(--am-line) 0 2px, var(--am-base) 2px 5px)', border: '1.5px dashed var(--am-line)' };
  return <span aria-hidden="true" className="inline-block h-3 w-4 shrink-0 rounded-[4px]" style={style} />;
}

export interface ExerciseAnatomyPanelProps {
  exercise: Exercise;
  /** Whole library, used for 'other exercises that target this muscle'. */
  exercises?: Exercise[];
  /** Opens an exercise in the library detail. When omitted the 'other exercises' list is hidden (e.g. mid-workout). */
  onOpenExercise?: (id: string) => void;
  className?: string;
  /** Smaller map for tight spaces. */
  compact?: boolean;
}

export function ExerciseAnatomyPanel({ exercise, exercises = [], onOpenExercise, className = '', compact = false }: ExerciseAnatomyPanelProps) {
  const anatomy = useMemo(() => exerciseAnatomy(exercise), [exercise]);
  const roles = useMemo(() => roleRecord(anatomy), [anatomy]);
  const all = useMemo(() => [...anatomy.primary, ...anatomy.secondary, ...anatomy.stabilisers], [anatomy]);
  const autoView = useMemo(() => nearestView(all), [all]);

  const [view, setView] = useState<BodyView>(autoView);
  const [selected, setSelected] = useState<FineMuscleId | null>(null);
  useEffect(() => {
    setView(autoView);
    setSelected(null);
  }, [exercise.id, autoView]);

  const select = (id: FineMuscleId | null) => {
    setSelected(id);
    if (id && !viewsForMuscle(id).includes(view)) setView(viewsForMuscle(id)[0] ?? view);
  };

  const groups = (['primary', 'secondary', 'stabiliser'] as const)
    .map((role) => ({ role, ids: role === 'primary' ? anatomy.primary : role === 'secondary' ? anatomy.secondary : anatomy.stabilisers }))
    .filter((g) => g.ids.length > 0);
  const present = groups.map((g) => g.role);

  const others = useMemo(
    () => (selected && onOpenExercise ? exercisesTargeting(exercises, selected, { excludeId: exercise.id, limit: 6 }) : []),
    [selected, exercises, exercise.id, onOpenExercise],
  );

  return (
    <section className={`${CARD} rw-anat space-y-4 p-4 sm:p-5 ${className}`} aria-labelledby={`anat-h-${exercise.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`anat-h-${exercise.id}`} className="font-display text-sm font-bold">
          Muscles worked
        </h2>
        {anatomy.basis === 'derived' && (
          <span
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--rw-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--rw-muted)]"
            title="No hand-written muscle data for this exercise yet, so the mapping is built from its broader muscle groups."
          >
            <Info className="h-3 w-3" aria-hidden="true" />
            Less specific mapping
          </span>
        )}
      </div>

      <AnatomyMap
        view={view}
        onViewChange={setView}
        mode="targeting"
        roles={roles}
        selected={selected}
        onSelect={select}
        compact={compact}
      />
      <MuscleLegend present={present} />

      <div className="space-y-2.5">
        {groups.map(({ role, ids }) => (
          <div key={role} role="group" aria-label={`${ROLE_HEADING[role]} muscles`}>
            <p className={`mb-1.5 text-[11px] font-bold uppercase tracking-wide ${MUTED}`}>{ROLE_HEADING[role]}</p>
            <ul className="flex flex-wrap gap-1.5">
              {ids.map((id) => {
                const on = selected === id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => select(on ? null : id)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rw-text)] ${
                        role === 'stabiliser' ? 'border-dashed' : 'border-solid'
                      } ${role === 'primary' ? 'font-bold' : 'font-medium'} ${
                        on ? 'border-[var(--rw-text)] bg-[var(--rw-elevated)] text-[var(--rw-text)]' : 'border-[var(--rw-muted)]/60 text-[var(--rw-text)] hover:border-[var(--rw-text)]'
                      }`}
                    >
                      <RoleSwatch role={role} />
                      <span>
                        {SHORT_LABELS[id]}
                        <span className="sr-only">, {ROLE_NAME[role]}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div aria-live="polite" className="space-y-3">
        {selected ? (
          <>
            <AnatomyInfoCard muscle={selected} role={roles[selected]} className="!bg-[var(--rw-elevated)]" />
            {onOpenExercise && (
              <div>
                <h3 className="text-xs font-bold">Other exercises that target {SHORT_LABELS[selected].toLowerCase()}</h3>
                {others.length === 0 ? (
                  <p className={`mt-1 text-xs ${MUTED}`}>No other exercises in the library list this muscle.</p>
                ) : (
                  <ul className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {others.map(({ exercise: ex, role }) => (
                      <li key={ex.id}>
                        <button
                          type="button"
                          onClick={() => onOpenExercise(ex.id)}
                          className="flex min-h-[44px] w-full items-center gap-2 rounded-xl border border-[var(--rw-border)] px-3 py-2 text-left text-xs hover:border-[var(--rw-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rw-text)]"
                        >
                          <RoleSwatch role={role} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{ex.name}</span>
                            <span className={`block ${MUTED}`}>{ROLE_NAME[role]} · {ex.equipment}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        ) : (
          <AnatomyInfoCard muscle={null} className="!bg-[var(--rw-elevated)]" />
        )}
      </div>

      {anatomy.note && (
        <div>
          <h3 className="text-xs font-bold">Why these muscles</h3>
          <p className="mt-1 text-sm leading-relaxed">{anatomy.note}</p>
        </div>
      )}

      <p className={`border-t border-[var(--rw-border)] pt-3 text-[11px] leading-relaxed ${MUTED}`}>{ANATOMY_DISCLAIMER}</p>
    </section>
  );
}

export default ExerciseAnatomyPanel;
