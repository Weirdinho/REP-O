import { useMemo, useState } from 'react';
import type { Exercise } from '../../types/repwise';
import type { FineMuscleId } from '../../data/anatomy/muscles.ts';
import { FINE_MUSCLE_BY_ID } from '../../data/anatomy/muscles.ts';
import { nearestView, viewsForMuscle, type BodyView } from '../../data/anatomy/body.ts';
import { filterByFineMuscle } from '../../utils/muscleMapClient.ts';
import { ModalSheet } from '../ModalSheet';
import { AnatomyInfoCard, AnatomyMap } from './AnatomyMap';
import { BTN_GHOST, BTN_PRIMARY, MUTED } from '../nutrition/ui';

interface Props {
  exercises: Exercise[];
  muscle: FineMuscleId | null;
  includeSecondary: boolean;
  onChange: (muscle: FineMuscleId | null, includeSecondary: boolean) => void;
  onClose: () => void;
}

/** 'Find by muscle': tap a region and the library list behind the sheet filters live. */
export function MuscleFilterSheet({ exercises, muscle, includeSecondary, onChange, onClose }: Props) {
  const [view, setView] = useState<BodyView>(() => (muscle ? nearestView([muscle]) : 'front'));
  const count = useMemo(() => (muscle ? filterByFineMuscle(exercises, muscle, includeSecondary).length : exercises.length), [exercises, muscle, includeSecondary]);

  const select = (id: FineMuscleId | null) => {
    if (id && !viewsForMuscle(id).includes(view)) setView(viewsForMuscle(id)[0] ?? view);
    onChange(id, includeSecondary);
  };

  return (
    <ModalSheet title="Find by muscle" description="Tap a muscle to list the exercises that train it." onClose={onClose}>
      <div className="rw-anat space-y-4">
        <AnatomyMap view={view} onViewChange={setView} mode="targeting" roles={muscle ? { [muscle]: 'primary' } : undefined} selected={muscle} onSelect={select} compact />
        {muscle ? (
          <AnatomyInfoCard muscle={muscle} className="!bg-[var(--rw-elevated)]" />
        ) : (
          <p className={`text-center text-sm ${MUTED}`}>Tap any muscle on the body to filter the library.</p>
        )}
        <label className="flex min-h-[44px] items-center gap-2.5 text-sm font-medium">
          <input
            type="checkbox"
            checked={includeSecondary}
            onChange={(e) => onChange(muscle, e.target.checked)}
            className="h-5 w-5 accent-[#B7F36B]"
          />
          <span>Include exercises where it is a secondary muscle</span>
        </label>
        <p className={`text-xs ${MUTED}`} role="status">
          {muscle ? `${count} exercise${count === 1 ? '' : 's'} for ${FINE_MUSCLE_BY_ID[muscle].label.toLowerCase()}${includeSecondary ? ' (primary or secondary)' : ' (primary)'}` : `${count} exercises in the library`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onClose} className={`${BTN_PRIMARY} flex-1`}>
            {muscle ? `Show ${count} exercise${count === 1 ? '' : 's'}` : 'Done'}
          </button>
          {muscle && (
            <button type="button" onClick={() => onChange(null, includeSecondary)} className={BTN_GHOST}>
              Clear
            </button>
          )}
        </div>
      </div>
    </ModalSheet>
  );
}
