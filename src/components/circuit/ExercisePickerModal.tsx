import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { ModalSheet } from '../ModalSheet';
import { FigureThumb } from '../figure/FigureThumb';
import { useApp } from '../../context/AppContext';
import { DEFAULT_FILTERS, filterExercises } from '../../utils/exerciseFilters';
import type { Exercise } from '../../types/repwise';

/** Library search sheet (same search as the "Add exercise" sheet in the active workout). With `onPickMany` several can be chosen before closing. */
export const ExercisePickerModal: React.FC<{
  usedIds: string[];
  /** What is being built: "circuit" or "workout". */
  into?: string;
  onPick?: (exercise: Exercise) => void;
  onPickMany?: (exercises: Exercise[]) => void;
  onClose: () => void;
}> = ({ usedIds, into = 'circuit', onPick, onPickMany, onClose }) => {
  const { exercises } = useApp();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Exercise[]>([]);
  const toggle = (ex: Exercise) => setChosen((c) => (c.some((x) => x.id === ex.id) ? c.filter((x) => x.id !== ex.id) : [...c, ex]));
  const results = useMemo(() => filterExercises(exercises, { ...DEFAULT_FILTERS, query }).slice(0, 40), [exercises, query]);

  return (
    <ModalSheet
      title={onPickMany ? 'Add exercises' : 'Add exercise'}
      description={onPickMany ? 'Tap everything you want in this workout.' : 'Search the library and add a station to your circuit.'}
      onClose={onClose}
      footer={onPickMany && (
        <button type="button" disabled={chosen.length === 0} onClick={() => onPickMany(chosen)} className="min-h-[48px] w-full rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] disabled:opacity-50">
          {chosen.length === 0 ? 'Choose exercises' : `Add ${chosen.length} ${chosen.length === 1 ? 'exercise' : 'exercises'}`}
        </button>
      )}
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#929B94]" aria-hidden="true" />
        <input
          data-autofocus
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search exercises"
          placeholder="Search by name, muscle or equipment"
          className="w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent pl-10 pr-3 text-sm focus:border-[#B7F36B] focus:outline-none"
        />
      </div>
      {exercises.length === 0 ? (
        <p className="mt-4 text-sm text-[#5A635C] dark:text-[#929B94]">The exercise library is not loaded yet. Try again in a moment.</p>
      ) : results.length === 0 ? (
        <p className="mt-4 text-sm text-[#5A635C] dark:text-[#929B94]">No exercises match “{query}”.</p>
      ) : (
        <ul className="mt-3 space-y-2" aria-label="Exercise results">
          {results.map((ex) => {
            const on = chosen.some((x) => x.id === ex.id);
            return (
            <li key={ex.id}>
              <button
                type="button"
                {...(onPickMany ? { 'aria-pressed': on } : {})}
                onClick={() => (onPickMany ? toggle(ex) : onPick?.(ex))}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl border p-2.5 text-left hover:border-[#B7F36B] focus:border-[#B7F36B] focus:outline-none ${on ? 'border-[#5c8f1d] bg-[#B7F36B]/15 dark:border-[#B7F36B]' : 'border-black/10 dark:border-white/10'}`}
              >
                <FigureThumb exercise={ex} />
                <span className="min-w-0 flex-1">
                <span className="block font-display text-sm font-bold">{ex.name}</span>
                <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">
                  {ex.muscleGroup} · {ex.equipment}
                  {usedIds.includes(ex.id) ? ` · already in ${into}` : ''}
                </span>
                </span>
                {on && <Check className="h-5 w-5 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />}
              </button>
            </li>
            );
          })}
        </ul>
      )}
    </ModalSheet>
  );
};
