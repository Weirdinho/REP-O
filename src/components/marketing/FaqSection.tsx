import React, { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { FAQ_ITEMS } from './faqData';

/** Accessible accordion: each trigger is a real button with aria-expanded/aria-controls; Tab, Enter and Space work natively. */
export const FaqSection: React.FC = () => {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 border-t border-black/8 py-16 dark:border-white/8 lg:py-20">
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 lg:grid-cols-12">
        <h2 id="faq-title" className="font-display text-3xl font-bold leading-tight text-balance lg:col-span-4">
          Straight answers
        </h2>
        <div className="divide-y divide-black/8 border-y border-black/8 dark:divide-white/8 dark:border-white/8 lg:col-span-8">
          {FAQ_ITEMS.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q}>
                <h3>
                  <button
                    type="button"
                    id={`${base}-b${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`${base}-p${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]"
                  >
                    <span>{f.q}</span>
                    <Plus className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-45' : ''}`} aria-hidden="true" />
                  </button>
                </h3>
                <div id={`${base}-p${i}`} role="region" aria-labelledby={`${base}-b${i}`} hidden={!isOpen} className="pb-5 pr-8 text-base leading-relaxed text-[#5A635C] dark:text-[#929B94]">
                  {f.a}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
