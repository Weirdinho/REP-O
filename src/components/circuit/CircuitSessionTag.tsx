import React from 'react';
import { Repeat } from 'lucide-react';
import { circuitSessionLabel } from '../../utils/circuitLogic';
import type { WorkoutSession } from '../../types/repwise';

/** Small "Circuit · 3 rounds" chip for lists of past sessions. Renders nothing for strength sessions. */
export const CircuitSessionTag: React.FC<{ session: Pick<WorkoutSession, 'kind' | 'circuit'> }> = ({ session }) => {
  const label = circuitSessionLabel(session);
  if (!label) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#B7F36B]/20 px-2 py-0.5 text-[11px] font-bold text-[#3d6b0f] dark:text-[#B7F36B]">
      <Repeat className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
};
