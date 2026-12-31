import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { isDifferent, planCategories, type Access, type PlanCategory, type PlanFeature } from '../../data/planFeatures';

const MUTED = 'text-[#5A635C] dark:text-[#A3ACA5]';
const RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]';
const COLS = 'lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_minmax(0,1fr)]';
const PRO_TINT = 'bg-[#EEF6E2] dark:bg-[#B7F36B]/[0.07]';

/** Full: a filled tick. Limited: a half-filled circle. Not included: a lock. Shape, not only colour, tells them apart. */
export const AccessMark: React.FC<{ access: Access }> = ({ access }) =>
  access === 'full' ? (
    <span className="mt-px inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#B7F36B] text-[#0B0D0C]"><Check className="h-3 w-3" strokeWidth={3.5} aria-hidden="true" /><span className="sr-only">Included: </span></span>
  ) : access === 'limited' ? (
    <span className="mt-px inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#4C8A12] dark:text-[#B7F36B]"><svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true"><circle cx="10" cy="10" r="8.75" fill="none" stroke="currentColor" strokeWidth="2.5" /><path d="M10 1.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" /></svg><span className="sr-only">Limited: </span></span>
  ) : (
    <span className={`mt-px inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current ${MUTED}`}><Lock className="h-2.5 w-2.5" strokeWidth={2.5} aria-hidden="true" /><span className="sr-only">Locked: </span></span>
  );

const Cell: React.FC<{ plan: 'Free' | 'Pro'; access: Access; text: string; compact?: boolean }> = ({ plan, access, text, compact }) => (
  <div className={`rounded-xl p-3 ${plan === 'Pro' ? PRO_TINT : 'bg-black/[0.035] dark:bg-white/[0.04]'} ${compact ? '' : 'lg:rounded-none lg:px-4 lg:py-3.5'} ${plan === 'Free' && !compact ? 'lg:bg-transparent lg:dark:bg-transparent' : ''}`}>
    <p className={`mb-1.5 text-xs font-bold ${compact ? '' : 'lg:sr-only'} ${plan === 'Free' ? MUTED : ''}`}>{plan}</p>
    <p className="flex items-start gap-2 text-[13px] leading-snug"><AccessMark access={access} /><span className={access === 'none' ? MUTED : ''}>{text}</span></p>
  </div>
);

/** One feature on both plans. `compact` is for a sheet, where it is always two cells side by side. */
export const PlanPair: React.FC<{ feature: PlanFeature }> = ({ feature }) => (
  <div className="grid grid-cols-2 gap-2"><Cell plan="Free" {...feature.free} compact /><Cell plan="Pro" {...feature.pro} compact /></div>
);

const Row: React.FC<{ f: PlanFeature; narrow: boolean }> = ({ f, narrow }) => (
  <li className={`grid grid-cols-2 gap-x-2 gap-y-2.5 border-t border-black/8 px-4 py-3.5 dark:border-white/8 ${narrow ? '' : `lg:gap-0 lg:px-0 lg:py-0 ${COLS}`}`}>
    <p className={`col-span-2 text-sm font-semibold ${narrow ? '' : 'lg:col-span-1 lg:px-5 lg:py-3.5'}`}>{f.name}</p>
    {isDifferent(f) ? (
      <><Cell plan="Free" {...f.free} compact={narrow} /><Cell plan="Pro" {...f.pro} compact={narrow} /></>
    ) : (
      <p className={`col-span-2 flex items-start gap-2 text-[13px] leading-snug ${narrow ? '' : 'lg:px-4 lg:py-3.5'}`}><AccessMark access="full" /><span><span className="font-semibold">Both plans.</span> <span className={MUTED}>{f.free.text}</span></span></p>
    )}
  </li>
);

/**
 * The whole Free vs Pro list, straight from src/data/planFeatures.ts with the limits the server sent. Nothing about the plans is written here.
 * Phones get two cells side by side under each feature name, never a table to scroll sideways.
 */
export const PlanComparison: React.FC<{ openCategory?: string; narrow?: boolean; allOpen?: boolean }> = ({ openCategory, narrow = false, allOpen = false }) => {
  const { planLimits, exercises } = useApp();
  const categories = useMemo(() => planCategories(planLimits, exercises.filter((e) => e.isPro).map((e) => e.name)), [planLimits, exercises]);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(allOpen ? categories.map((c) => c.id) : [openCategory ?? categories[0].id]));
  const all = categories.every((c) => open.has(c.id));
  const toggle = (id: string) => setOpen((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; });
  const summary = (c: PlanCategory) => { const d = c.features.filter(isDifferent).length; return `${d} of ${c.features.length} differ`; };

  return (
    <div className="space-y-3" data-testid="plan-comparison">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <ul className={`flex flex-wrap gap-x-4 gap-y-1.5 text-xs ${MUTED}`} aria-label="What the symbols mean">
          <li className="flex items-center gap-1.5"><AccessMark access="full" />Included</li><li className="flex items-center gap-1.5"><AccessMark access="limited" />Limited</li><li className="flex items-center gap-1.5"><AccessMark access="none" />Not included</li>
        </ul>
        <div className="flex flex-wrap items-center gap-x-5">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} className={`h-5 w-5 accent-[#4C8A12] dark:accent-[#B7F36B] ${RING}`} />Only show differences</label>
          <button type="button" onClick={() => setOpen(new Set(all ? [] : categories.map((c) => c.id)))} className={`min-h-[44px] rounded-lg text-sm font-semibold underline underline-offset-4 ${RING}`}>{all ? 'Close all' : 'Open all'}</button>
        </div>
      </div>
      {categories.map((c) => {
        const shown = open.has(c.id), rows = onlyDiff ? c.features.filter(isDifferent) : c.features;
        return (
          <section key={c.id} className="overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#151917]">
            <h3 className={`grid items-stretch ${narrow ? '' : COLS}`}>
              <button type="button" aria-expanded={shown} aria-controls={`plan-${c.id}`} onClick={() => toggle(c.id)} className={`flex min-h-[60px] items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-black/[0.03] dark:hover:bg-white/[0.03] ${narrow ? '' : `lg:px-5 ${shown ? '' : 'lg:col-span-3'}`} ${RING} focus-visible:-outline-offset-2`}>
                <span><span className="block font-display text-base font-bold">{c.name}</span><span className={`block text-xs font-normal ${MUTED}`}>{summary(c)}</span></span>
                <ChevronDown className={`h-5 w-5 shrink-0 transition-transform motion-reduce:transition-none ${shown ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {shown && !narrow && <><span aria-hidden="true" className={`hidden items-end px-4 pb-3 text-sm font-bold lg:flex ${MUTED}`}>Free</span><span aria-hidden="true" className={`hidden items-end px-4 pb-3 text-sm font-bold lg:flex ${PRO_TINT}`}>Pro</span></>}
            </h3>
            {shown && <ul id={`plan-${c.id}`}>{rows.map((f) => <Row key={f.id} f={f} narrow={narrow} />)}</ul>}
          </section>
        );
      })}
    </div>
  );
};
