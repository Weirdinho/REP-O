import React from 'react';

const EXAMPLES = [
  'Why has my bench press stalled?',
  'Swap lunges for something easier on my knee',
  'How many sets per week for back?',
  'Build me a 3-day plan with dumbbells only',
];

export const CoachSection: React.FC<{ onStart: () => void }> = ({ onStart }) => (
  <section id="coach" aria-labelledby="coach-title" className="scroll-mt-16 border-t border-black/8 py-16 dark:border-white/8 lg:py-20">
    <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">AI coach</p>
        <h2 id="coach-title" className="font-display text-3xl font-bold leading-tight text-balance">
          A coach that has read your training log.
        </h2>
        <p className="text-base leading-relaxed text-[#5A635C] dark:text-[#929B94]">
          Ask in plain language. The coach knows your profile and recent history, and recommends exercises from the REPWISE library by name so you
          can find them straight away. It is an AI: useful for guidance, not a substitute for a doctor or in-person coach.
        </p>
        <button
          type="button"
          data-enter="start"
          onClick={onStart}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]"
        >
          Try the coach free
        </button>
      </div>

      <div className="space-y-8 lg:col-span-7">
        <div>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">Things people ask it</h3>
          <ul className="flex flex-wrap gap-2">
            {EXAMPLES.map((e) => (
              <li key={e} className="rounded-full border border-black/12 px-3.5 py-1.5 text-sm dark:border-white/12">
                {e}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[#5A635C] dark:text-[#929B94]">Example prompts, not real conversations.</p>
        </div>

        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-black/10 bg-black/10 dark:border-white/10 dark:bg-white/10 sm:grid-cols-2">
          <div className="bg-white p-5 dark:bg-[#151917]">
            <h3 className="font-display text-lg font-bold">Free</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#3C443E] dark:text-[#C9D0CA]">
              <li>Training advice grounded in your profile and history</li>
              <li>General, evidence-based nutrition education</li>
              <li>Never sees your food log</li>
            </ul>
          </div>
          <div className="bg-[#F0F4EA] p-5 dark:bg-[#1A201C]">
            <h3 className="font-display text-lg font-bold">Pro</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#3C443E] dark:text-[#C9D0CA]">
              <li>Everything in Free</li>
              <li>Nutrition-aware: reads your logged meals and quotes your real numbers</li>
              <li>Combines training and intake in one answer</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </section>
);
