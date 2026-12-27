import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ModalSheet } from '../ModalSheet';
import { useApp } from '../../context/AppContext';
import { DEFAULT_FILTERS, filterExercises } from '../../utils/exerciseFilters';
import type { Exercise } from '../../types/repwise';

/** Library search sheet (same search + Pro rules as the "Add exercise" sheet in the active workout). */
export const ExercisePickerModal: React.FC<{
  usedIds: string[];
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}> = ({ usedIds, onPick, onClose }) => {
  const { exercises, user } = useApp();
  const [query, setQuery] = useState('');
  const isPro = user?.planTier === 'pro';
  const available = useMemo(() => exercises.filter((e) => !(e.isPro && !isPro)), [exercises, isPro]);
  const hiddenPro = exercises.length - available.length;
  const results = useMemo(
    () => filterExercises(available, { ...DEFAULT_FILTERS, query }).slice(0, 40),
    [available, query]
  );

  return (
    <ModalSheet title="Add exercise" description="Search the library and add a station to your circuit." onClose={onClose}>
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
          {results.map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => onPick(ex)}
                className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 p-3 text-left hover:border-[#B7F36B] focus:border-[#B7F36B] focus:outline-none"
              >
                <span className="block font-display text-sm font-bold">{ex.name}</span>
                <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">
                  {ex.muscleGroup} · {ex.equipment}
                  {usedIds.includes(ex.id) ? ' · already in circuit' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hiddenPro > 0 && (
        <p className="mt-3 text-[11px] text-[#5A635C] dark:text-[#929B94]">
          {hiddenPro} Pro-only exercises are hidden on the free plan.
        </p>
      )}
    </ModalSheet>
  );
};
