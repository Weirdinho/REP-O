import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ShieldAlert, XCircle } from 'lucide-react';
import type { Exercise } from '../types/repwise';

type Tab = 'form' | 'steps';
const MUTED = 'text-[#5A635C] dark:text-[#C8CFC9]';

/**
 * The technique guide for one exercise. "Form" (what to do, what to avoid, safety) comes first because that is what people
 * come here for; "Steps" holds the setup and the movement sequence.
 */
export const FormGuide: React.FC<{ exercise: Exercise }> = ({ exercise: ex }) => {
  const [tab, setTab] = useState<Tab>('form');
  const tabs: Array<{ id: Tab; label: string }> = [{ id: 'form', label: 'Form' }, { id: 'steps', label: 'Steps' }];

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Technique guide" className="grid grid-cols-2 gap-1 rounded-xl border border-black/10 dark:border-white/10 bg-black/4 dark:bg-white/4 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`guide-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`guide-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] rounded-lg text-sm font-semibold transition ${tab === t.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'form' ? (
        <div role="tabpanel" id="guide-panel-form" aria-labelledby="guide-tab-form" className="space-y-4">
          <section aria-labelledby="g-do" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 space-y-3">
            <h2 id="g-do" className="flex items-center gap-2 font-display text-sm font-bold">
              <CheckCircle2 className="h-4 w-4 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" /> Do
            </h2>
            <ul className="space-y-2.5">
              {ex.correctTechnique.map((tip, i) => (
                <li key={i} className={`flex items-start gap-2.5 text-sm leading-snug ${MUTED}`}>
                  <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B7F36B]" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </section>

          {ex.commonMistakes.length > 0 && (
            <section aria-labelledby="g-avoid" className="rounded-2xl border border-red-500/30 bg-red-500/[0.06] p-4 space-y-3">
              <h2 id="g-avoid" className="flex items-center gap-2 font-display text-sm font-bold">
                <XCircle className="h-4 w-4 text-red-500" aria-hidden="true" /> Avoid
              </h2>
              <ul className="space-y-2.5">
                {ex.commonMistakes.map((m, i) => (
                  <li key={i} className={`flex items-start gap-2.5 text-sm leading-snug ${MUTED}`}>
                    <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {ex.safetyTips.length > 0 && (
            <section aria-labelledby="g-safe" className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.07] p-4 space-y-3">
              <h2 id="g-safe" className="flex items-center gap-2 font-display text-sm font-bold">
                <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" /> Stay safe
              </h2>
              <ul className="space-y-2">
                {ex.safetyTips.map((s, i) => <li key={i} className={`text-sm leading-snug ${MUTED}`}>{s}</li>)}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <div role="tabpanel" id="guide-panel-steps" aria-labelledby="guide-tab-steps" className="space-y-4">
          <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-sm font-bold">Set up</h2>
              <p className={`text-sm leading-snug ${MUTED}`}>{ex.startingPosition}</p>
            </div>
            <div className="space-y-2.5">
              <h2 className="font-display text-sm font-bold">Move</h2>
              <ol className="space-y-2.5">
                {ex.movementSequence.map((step, i) => (
                  <li key={i} className={`flex items-start gap-3 text-sm leading-snug ${MUTED}`}>
                    <span aria-hidden="true" className="font-mono-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#B7F36B] text-xs font-bold text-[#0B0D0C]">{i + 1}</span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="flex items-start gap-2 border-t border-black/8 dark:border-white/8 pt-3">
              <span className="font-display text-sm font-bold">Breathe</span>
              <p className={`text-sm leading-snug ${MUTED}`}>{ex.breathingInstructions}</p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

/** One collapsed section for the "more exercises" lists so they do not push the guide down. */
export const Disclosure: React.FC<{ title: string; count: number; children: React.ReactNode }> = ({ title, count, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left">
        <span className="font-display text-sm font-bold">{title} <span className="font-normal text-[#5A635C] dark:text-[#929B94]">({count})</span></span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && <div className="space-y-2.5 border-t border-black/8 dark:border-white/8 p-4">{children}</div>}
    </section>
  );
};
