import React from 'react';
import { DEFAULT_PLAN_LIMITS } from '../../data/planFeatures';
import { fmtCount, type PublicStats } from './usePublicStats';

interface Row {
  title: string;
  body: string;
  tag: 'Free' | 'Pro' | 'Free + Pro';
  points: string[];
}

const tagCls = (t: Row['tag']) =>
  t === 'Pro'
    ? 'bg-[#B7F36B] text-[#0B0D0C]'
    : 'border border-black/20 text-[#3C443E] dark:border-white/20 dark:text-[#C9D0CA]';

export const FeaturesSection: React.FC<{ stats: PublicStats | null }> = ({ stats }) => {
  const rows: Row[] = [
    {
      title: 'Workout tracking built for the gym floor',
      body: 'Log sets, reps and weight with big tap targets. A rest timer runs between sets, and personal records are detected for you.',
      tag: 'Free',
      points: ['Unlimited logging and full history', 'Warm-up, drop and failure sets, with optional RPE', 'Supersets and circuits', 'Warm-ups never count toward volume or PRs'],
    },
    {
      title: 'An exercise library you can filter',
      body: `${stats ? `${fmtCount(stats.exercises)} exercises` : 'A deep catalogue'} with front and side animations and anatomy highlighting. Filter by muscle, equipment and movement type, and find alternatives when a machine is taken.`,
      tag: 'Free',
      points: ['Front and side camera angles', 'Primary and supporting muscles highlighted', 'Technique cues, common mistakes and safety tips', `Up to ${DEFAULT_PLAN_LIMITS.savedPlans} saved plans on Free, unlimited on Pro`],
    },
    {
      title: 'Analytics that answer “am I improving?”',
      body: 'Weekly and monthly summaries, a 12-week consistency view, body-weight tracking against a goal, measurements and a training calendar are free. Pro adds the deeper cuts.',
      tag: 'Free + Pro',
      points: ['Free: summaries, consistency, body weight, measurements, calendar', 'Pro: muscle distribution, per-exercise progression, monthly report'],
    },
    {
      title: 'Nutrition with food you actually eat',
      body: `Track calories, macros and water against goals. The database includes ${stats ? `${fmtCount(stats.foods)} foods` : 'a large food list'}, with Nigerian and West African dishes such as jollof rice, egusi soup, eba and akara. Nutrient values are estimates.`,
      tag: 'Free + Pro',
      points: ['Free: meal and food-label photos with a daily limit, calorie and macro goals, custom foods, daily water tracking, meal ideas for what you have left', 'Pro: higher daily photo limit, saved meals, copy day, pantry matching, longer meal ideas'],
    },
  ];

  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-16 border-t border-black/8 py-16 dark:border-white/8 lg:py-20">
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-24 space-y-3">
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">What’s inside</p>
            <h2 id="features-title" className="font-display text-3xl font-bold leading-tight text-balance">
              Everything between “what do I train?” and “did it work?”
            </h2>
          </div>
        </div>
        <ol className="divide-y divide-black/8 border-y border-black/8 dark:divide-white/8 dark:border-white/8 lg:col-span-8">
          {rows.map((r, i) => (
            <li key={r.title} className="grid grid-cols-1 gap-4 py-7 sm:grid-cols-[3rem_1fr]">
              <span className="font-mono-tabular text-sm text-[#5A635C] dark:text-[#929B94]" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-display text-xl font-bold">{r.title}</h3>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tagCls(r.tag)}`}>{r.tag}</span>
                </div>
                <p className="text-base leading-relaxed text-[#5A635C] dark:text-[#929B94]">{r.body}</p>
                <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                  {r.points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <span aria-hidden="true" className="mt-2 h-1 w-3 shrink-0 rounded-full bg-[#B7F36B]" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};
