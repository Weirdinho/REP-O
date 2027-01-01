import React from 'react';
import { useApp, type ConsumerTab } from '../context/AppContext';
import { SegmentedControl } from './community/common';

/** Pages that belong together share one place in the menu and switch at the top of the page. */
const AREAS = {
  workouts: [{ id: 'workouts', label: 'Plans' }, { id: 'cardio', label: 'Cardio & mobility' }],
  exercises: [{ id: 'exercises', label: 'Library' }, { id: 'explore', label: 'Videos' }],
} as const satisfies Record<string, ReadonlyArray<{ id: ConsumerTab; label: string }>>;

/** Which menu item is lit for a page that has none of its own. */
const PARENT: Partial<Record<ConsumerTab, ConsumerTab>> = { cardio: 'workouts', explore: 'exercises', learn: 'nutrition', pricing: 'profile' };
export const menuItemOf = (tab: ConsumerTab): ConsumerTab => PARENT[tab] ?? tab;

export const AreaHeader: React.FC<{ area: keyof typeof AREAS; title: string; current: ConsumerTab; children?: React.ReactNode }> = ({ area, title, current, children }) => {
  const { setConsumerTab } = useApp();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h1 className="font-display text-2xl sm:text-3xl font-bold">{title}</h1>
      {children}
      <div className="max-sm:basis-full"><SegmentedControl<ConsumerTab> label={`${title} sections`} value={current} onChange={(t) => { if (t !== current) setConsumerTab(t); }} options={[...AREAS[area]]} /></div>
    </div>
  );
};
