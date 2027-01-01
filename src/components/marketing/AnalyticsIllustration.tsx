import React from 'react';

// Hand-made sample values purely to illustrate the layout of the Progress screen.
const VOLUME = [4.2, 5.1, 4.8, 6.0, 5.6, 6.9, 6.4, 7.5];
const WEEKS = [3, 4, 2, 4, 3, 4, 4, 3, 5, 4, 3, 4];

export const AnalyticsIllustration: React.FC = () => {
  const max = Math.max(...VOLUME);
  return (
    <section aria-labelledby="progress-title" className="border-t border-black/8 py-16 dark:border-white/8 lg:py-20">
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 lg:grid-cols-12 lg:items-center">
        <div className="space-y-4 lg:col-span-5">
          <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">Progress &amp; analytics</p>
          <h2 id="progress-title" className="font-display text-3xl font-bold leading-tight text-balance">
            Your history turns into a clear picture.
          </h2>
          <p className="text-base leading-relaxed text-[#5A635C] dark:text-[#929B94]">
            Every logged session feeds your weekly volume, your consistency streak and your personal records. On Pro, the same data is broken down by
            muscle group and by exercise, so you can see what is progressing and what you are neglecting.
          </p>
        </div>

        <figure className="lg:col-span-7" aria-labelledby="illus-cap">
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151917] sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <span className="rounded-full border border-dashed border-black/30 px-2.5 py-0.5 text-xs font-semibold dark:border-white/30">Illustration</span>
              <span className="text-xs text-[#5A635C] dark:text-[#929B94]">Sample data, not a real user</span>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-semibold">Weekly volume (t)</p>
                <svg viewBox="0 0 240 120" className="h-auto w-full" role="img" aria-label="Sample bar chart of weekly training volume rising over eight weeks">
                  {VOLUME.map((v, i) => {
                    const h = (v / max) * 100;
                    return <rect key={i} x={i * 30 + 4} y={110 - h} width="22" height={h} rx="3" fill={i === VOLUME.length - 1 ? '#B7F36B' : '#6C7A70'} />;
                  })}
                  <line x1="0" y1="110.5" x2="240" y2="110.5" stroke="#6C7A70" strokeOpacity="0.5" />
                </svg>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold">Workouts per week, last 12 weeks</p>
                <svg viewBox="0 0 240 120" className="h-auto w-full" role="img" aria-label="Sample consistency chart of workouts per week over twelve weeks">
                  {WEEKS.map((n, w) =>
                    Array.from({ length: 5 }).map((_, d) => (
                      <circle
                        key={`${w}-${d}`}
                        cx={w * 20 + 10}
                        cy={106 - d * 22}
                        r="7"
                        fill={d < n ? '#B7F36B' : 'none'}
                        stroke="#6C7A70"
                        strokeOpacity={d < n ? 0 : 0.5}
                      />
                    ))
                  )}
                </svg>
              </div>
            </div>
          </div>
          <figcaption id="illus-cap" className="mt-3 text-xs text-[#5A635C] dark:text-[#929B94]">
            Illustration of the Progress screen layout using made-up numbers. Your own charts are built only from what you log.
          </figcaption>
        </figure>
      </div>
    </section>
  );
};
