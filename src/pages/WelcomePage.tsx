import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ExerciseFigure } from '../components/figure/ExerciseFigure';
import { MarketingHeader } from '../components/marketing/MarketingHeader';
import { DemoSection, prefersReducedMotion } from '../components/marketing/DemoSection';
import { FeaturesSection } from '../components/marketing/FeaturesSection';
import { AnalyticsIllustration } from '../components/marketing/AnalyticsIllustration';
import { CoachSection } from '../components/marketing/CoachSection';
import { PricingSection } from '../components/marketing/PricingSection';
import { FaqSection } from '../components/marketing/FaqSection';
import { MarketingFooter } from '../components/marketing/MarketingFooter';
import { fmtCount, usePublicStats } from '../components/marketing/usePublicStats';

const focus =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B]';

export const WelcomePage: React.FC = () => {
  const { setView, openAuth, user, setConsumerTab, exercises, featuredPlan, pricing, theme, toggleTheme } = useApp();
  const { stats } = usePublicStats();

  /** Signed-in visitors go back into the app instead of the sign-in screen. */
  const enter = (startTrial = false, mode: 'login' | 'signup' = 'signup') => {
    if (!user) return openAuth(mode, startTrial);
    setConsumerTab(startTrial ? 'pricing' : 'home');
    setView(user.profile.onboardingCompleted ? 'consumer' : 'onboarding');
  };

  const heroExercise = exercises.find((e) => e.id === 'barbell-back-squat') ?? exercises[0];

  return (
    <div id="top" className="min-h-[100dvh] bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-[calc(0.75rem+var(--sat))] focus:z-50 focus:rounded-lg focus:bg-[#B7F36B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#0B0D0C]"
      >
        Skip to content
      </a>
      <MarketingHeader
        onStart={() => enter()}
        onLogin={() => enter(false, 'login')}
        signedIn={!!user}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main id="main">
        {/* Hero */}
        <section aria-labelledby="hero-title" className="mx-auto max-w-6xl px-5 pb-16 pt-10 lg:pb-20 lg:pt-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-7 lg:col-span-7">
              <h1 id="hero-title" className="font-display text-[clamp(2.5rem,5.2vw,4.4rem)] font-bold leading-[1.04] text-balance">
                See every rep. Log every set. Know it’s working.
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-[#5A635C] dark:text-[#929B94]">
                REPWISE is a strength-training app with 3D exercise demos, fast workout logging, progress analytics and an AI
                coach. Free to start, with Nigerian and West African foods in free calorie, macro and water tracking.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-enter="start"
                  onClick={() => enter()}
                  className={`inline-flex min-h-[52px] items-center gap-2 rounded-xl bg-[#B7F36B] px-7 text-base font-semibold text-[#0B0D0C] transition hover:brightness-95 ${focus}`}
                >
                  {user ? 'Open app' : 'Start free'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="#demo"
                  className={`inline-flex min-h-[52px] items-center rounded-xl border border-black/20 px-6 text-base font-semibold transition hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/5 ${focus}`}
                >
                  See the product
                </a>
              </div>
              <dl className="grid max-w-md grid-cols-3 gap-4 border-t border-black/8 pt-6 dark:border-white/8">
                <div>
                  <dt className="text-xs text-[#5A635C] dark:text-[#929B94]">Exercises</dt>
                  <dd className="font-mono-tabular text-2xl font-bold">{stats ? `${fmtCount(stats.exercises)}` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5A635C] dark:text-[#929B94]">Foods</dt>
                  <dd className="font-mono-tabular text-2xl font-bold">{stats ? `${fmtCount(stats.foods)}` : '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5A635C] dark:text-[#929B94]">Muscle groups</dt>
                  <dd className="font-mono-tabular text-2xl font-bold">{exercises.length ? new Set(exercises.map((e) => e.muscleGroup)).size : '—'}</dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-5">
              <div className="mx-auto w-full max-w-[400px]">
                {heroExercise ? (
                  <ExerciseFigure exercise={heroExercise} showControls={false} autoPlay={!prefersReducedMotion()} />
                ) : (
                  <div className="aspect-square w-full rounded-2xl border border-black/10 bg-[#101311] dark:border-white/10" aria-hidden="true" />
                )}
                <div className="flow-root min-h-[52px]">{/* there before the plan is known, so nothing moves when it arrives */}
                  {featuredPlan && (
                    <p className="mt-3 text-sm text-[#5A635C] dark:text-[#929B94]">
                      Starter plan in the app: <span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">{featuredPlan.title}</span> ·{' '}
                      {featuredPlan.exercises.length} exercises · {featuredPlan.durationMin} min
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <DemoSection exercises={exercises} stats={stats} onStart={() => enter()} />
        <FeaturesSection stats={stats} />
        <AnalyticsIllustration />
        <CoachSection onStart={() => enter()} />
        <PricingSection pricing={pricing} onStartFree={() => enter()} onStartPro={() => enter(true)} />
        <FaqSection />

        <section aria-labelledby="cta-title" className="border-t border-black/8 py-16 dark:border-white/8 lg:py-24">
          <div className="mx-auto max-w-3xl space-y-6 px-5 text-center">
            <h2 id="cta-title" className="font-display text-4xl font-bold leading-tight text-balance">
              Your next session starts with a plan you can see.
            </h2>
            <p className="text-base text-[#5A635C] dark:text-[#929B94]">Create a free account and start logging today. Upgrade only if you want the deeper tools.</p>
            <button
              type="button"
              data-enter="start"
                  onClick={() => enter()}
              className={`inline-flex min-h-[52px] items-center gap-2 rounded-xl bg-[#B7F36B] px-8 text-base font-semibold text-[#0B0D0C] transition hover:brightness-95 ${focus}`}
            >
              {user ? 'Open app' : 'Start free'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      </main>

      <MarketingFooter
        onStart={() => enter()}
        onLogin={() => enter(false, 'login')}
        onAdmin={() => setView('admin')}
        signedIn={!!user}
      />
    </div>
  );
};
