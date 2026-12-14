import React, { useState } from 'react';
import { ArrowRight, Check, Dumbbell, Play, Shield, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/BrandLogo';
import { StickFigurePlayer } from '../components/StickFigurePlayer';
import { MEDIA_ASSETS } from '../data/mediaAssets';
import { calculateSubscriptionDisplay } from '../utils/fitnessMath';

export const WelcomePage: React.FC = () => {
  const { setView, openAuth, user, setConsumerTab, exercises, featuredPlan, pricing, loginDemo, notify, theme, toggleTheme } =
    useApp();
  const muscleGroupCount = new Set(exercises.map((e) => e.muscleGroup)).size;
  /** Signed-in visitors go back into the app instead of the sign-in screen. */
  const enter = (startTrial = false, mode: 'login' | 'signup' = 'signup') => {
    if (!user) return openAuth(mode, startTrial);
    setConsumerTab(startTrial ? 'pricing' : 'home');
    setView(user.profile.onboardingCompleted ? 'consumer' : 'onboarding');
  };
  const [selectedDemoId, setSelectedDemoId] = useState('barbell-back-squat');
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('yearly');
  const [currency, setCurrency] = useState<'USD' | 'NGN'>('USD');
  const [loadingDemo, setLoadingDemo] = useState(false);

  const showcaseExercise =
    exercises.find((e) => e.id === selectedDemoId) || exercises[0];
  const priceDisplay = calculateSubscriptionDisplay(pricing, currency, billingInterval);

  const handleDemoStart = async () => {
    setLoadingDemo(true);
    try {
      await loginDemo();
      notify('Sample athlete opened. It holds example data and is deleted after 24 hours.', 'success');
    } catch {
      notify('Could not open the sample athlete.', 'error');
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-black/8 dark:border-white/8 bg-[#F6F7F4]/90 dark:bg-[#0B0D0C]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-5 py-4">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <BrandLogo />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A635C] dark:text-[#929B94]">
            <a href="#features" className="hover:text-[#111412] dark:hover:text-[#F4F6F2] transition whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#movement-lab" className="hover:text-[#111412] dark:hover:text-[#F4F6F2] transition whitespace-nowrap shrink-0">
              Movement Lab
            </a>
            <a href="#pricing" className="hover:text-[#111412] dark:hover:text-[#F4F6F2] transition whitespace-nowrap shrink-0">
              Pricing
            </a>
            <button
              type="button"
              onClick={() => setView('admin')}
              className="hover:text-[#111412] dark:hover:text-[#F4F6F2] transition whitespace-nowrap shrink-0"
            >
              Studio Admin
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => enter(false, 'login')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 py-2 text-xs font-semibold text-[#0B0D0C] transition hover:brightness-95 whitespace-nowrap shrink-0"
            >
              <span>Start Training</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="mx-auto max-w-6xl px-5 pt-10 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-between lg:col-span-6 space-y-6">
            <div className="space-y-5">
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Visual Exercise Education · Adaptive Programming · Personal Tracking
              </p>
              <h1 className="font-display text-[clamp(2.35rem,4.4vw,3.9rem)] font-bold leading-[1.06] text-balance">
                Understand every rep before you lift.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-[#5A635C] dark:text-[#929B94]">
                REPWISE pairs minimalist stick-figure biomechanics with personalized workout planning, live session logging, and AI coaching—built for gym floors and living rooms alike.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDemoStart}
                disabled={loadingDemo}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#B7F36B] px-6 py-3 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{loadingDemo ? 'Opening Athlete View...' : 'Explore Sample Athlete'}</span>
              </button>
              <button
                type="button"
                onClick={() => enter()}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-black/15 px-5 py-3 text-sm font-semibold text-[#111412] transition hover:bg-black/5 dark:border-white/15 dark:text-[#F4F6F2] dark:hover:bg-white/5"
              >
                <span>Create Free Account</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-black/8 dark:border-white/8 pt-6">
              <div>
                <div className="font-mono-tabular text-2xl font-bold">{muscleGroupCount || 12}</div>
                <div className="text-xs text-[#5A635C] dark:text-[#929B94]">Muscle Groups</div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-bold">{exercises.length || 22}</div>
                <div className="text-xs text-[#5A635C] dark:text-[#929B94]">Animated Drills</div>
              </div>
              <div>
                <div className="font-mono-tabular text-2xl font-bold">9:16</div>
                <div className="text-xs text-[#5A635C] dark:text-[#929B94]">AI Video Studio</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[#151917] min-h-[340px]">
            <img
              src={MEDIA_ASSETS.heroStudio}
              alt="Minimalist strength training studio with barbell rack"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D0C] via-[#0B0D0C]/30 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-[#F4F6F2]">
              <div>
                <p className="text-xs text-[#B7F36B] font-medium">
                  Featured Blueprint{featuredPlan ? ` · ${featuredPlan.title}` : ''}
                </p>
                <p className="font-display text-lg font-bold">
                  {featuredPlan
                    ? `${featuredPlan.durationMin} min · ${featuredPlan.exercises.length} Compound & Accessory Lifts`
                    : 'Structured strength & hypertrophy sessions'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDemoStart}
                className="rounded-xl bg-[#B7F36B] px-4 py-2 text-xs font-semibold text-[#0B0D0C] shrink-0"
              >
                Open App
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Stick-Figure Movement Showcase */}
      <section id="movement-lab" className="border-t border-black/8 dark:border-white/8 py-16">
        <div className="mx-auto max-w-6xl px-5">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                01. Visual Form Education
              </p>
              <h2 className="font-display text-3xl font-bold leading-tight text-balance">
                Minimalist stick figures built for instant spatial clarity.
              </h2>
              <p className="text-sm leading-relaxed text-[#5A635C] dark:text-[#929B94]">
                Instead of noisy gym clips where camera angles hide spinal alignment, REPWISE isolates joint positions, bar paths, and active muscle zones in real time. Scrub any phase or slow down to 0.5x speed.
              </p>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'barbell-back-squat', label: 'Back Squat' },
                  { id: 'barbell-bench-press', label: 'Bench Press' },
                  { id: 'pull-up', label: 'Strict Pull-Up' },
                  { id: 'romanian-deadlift', label: 'Romanian Deadlift' },
                  { id: 'kettlebell-swing', label: 'Kettlebell Swing' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedDemoId(opt.id)}
                    className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      selectedDemoId === opt.id
                        ? 'bg-[#B7F36B] text-[#0B0D0C]'
                        : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94] hover:text-[#111412] dark:hover:text-[#F4F6F2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              {showcaseExercise && <StickFigurePlayer exercise={showcaseExercise} />}
            </div>
          </div>
        </div>
      </section>

      {/* Connected Ecosystem Capabilities */}
      <section id="features" className="border-t border-black/8 dark:border-white/8 py-16">
        <div className="mx-auto max-w-6xl px-5 space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">02. One Connected Ecosystem</p>
            <h2 className="font-display text-3xl font-bold">
              From short-form discovery to logged personal records.
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <div className="md:col-span-2 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 flex flex-col justify-between gap-6">
              <div className="grid gap-6 sm:grid-cols-2 items-center">
                <div className="space-y-3">
                  <Dumbbell className="h-5 w-5 text-[#B7F36B]" />
                  <h3 className="font-display text-xl font-bold">Adaptive AI Planner & Active Workout</h3>
                  <p className="text-sm text-[#5A635C] dark:text-[#929B94] leading-relaxed">
                    Generate Push/Pull/Legs, Upper/Lower, or Home Bodyweight splits tuned to your equipment and schedule—then execute sets with rest timers and automatic 1RM PR detection.
                  </p>
                </div>
                <img
                  src={MEDIA_ASSETS.hypertrophyCover}
                  alt="Matte black dumbbells on slate bench"
                  referrerPolicy="no-referrer"
                  className="h-44 w-full rounded-xl object-cover"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <Sparkles className="h-5 w-5 text-[#B7F36B]" />
                <h3 className="font-display text-xl font-bold">AI Content Studio</h3>
                <p className="text-sm text-[#5A635C] dark:text-[#929B94] leading-relaxed">
                  Internal 9:16 short-form video creator turning exercise topics into scripts, stick-figure scenes, timed captions, and Explore feed tutorials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView('admin')}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
              >
                <span>Open Studio Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="border-t border-black/8 dark:border-white/8 py-16">
        <div className="mx-auto max-w-6xl px-5 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">03. Transparent Plans</p>
              <h2 className="font-display text-3xl font-bold">Start free, upgrade when you want deeper guidance.</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
                {(['USD', 'NGN'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCurrency(c)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      currency === c
                        ? 'bg-[#B7F36B] text-[#0B0D0C]'
                        : 'text-[#5A635C] dark:text-[#929B94]'
                    }`}
                  >
                    {c === 'USD' ? 'USD (Stripe)' : 'NGN (Paystack)'}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
                {(['monthly', 'yearly'] as const).map((intv) => (
                  <button
                    key={intv}
                    type="button"
                    onClick={() => setBillingInterval(intv)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      billingInterval === intv
                        ? 'bg-[#111412] text-white dark:bg-white/15 dark:text-[#F4F6F2]'
                        : 'text-[#5A635C] dark:text-[#929B94]'
                    }`}
                  >
                    {intv === 'monthly' ? 'Monthly' : `Yearly (-${priceDisplay.savingsPct}%)`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h3 className="font-display text-xl font-bold">REPWISE Free</h3>
                  <p className="text-sm text-[#5A635C] dark:text-[#929B94]">For athletes building a consistent baseline</p>
                </div>
                <div className="font-mono-tabular text-3xl font-bold">$0</div>
                <ul className="space-y-2.5 text-sm text-[#5A635C] dark:text-[#929B94]">
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Core stick-figure exercise library</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Up to 3 saved workout plans</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Live workout logging & rest timer</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Body weight & basic progress history</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => enter()}
                className="w-full min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 py-2.5 text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition"
              >
                Get Started Free
              </button>
            </div>

            <div className="rounded-2xl border border-[#B7F36B]/50 bg-[#151917] text-[#F4F6F2] p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-xl font-bold">REPWISE Pro</h3>
                    <p className="text-sm text-[#929B94]">For dedicated lifters & guided progression</p>
                  </div>
                  {pricing.trialDays > 0 && (
                    <span className="text-xs font-semibold text-[#B7F36B]">{pricing.trialDays}-day trial</span>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono-tabular text-3xl font-bold">{priceDisplay.formatted}</span>
                  <span className="text-xs text-[#929B94]">/ {billingInterval === 'yearly' ? 'year' : 'month'}</span>
                </div>
                <ul className="space-y-2.5 text-sm text-[#D6DCD7]">
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Unlimited AI & custom workout plans</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Full exercise database & Pro movement breakdowns</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> REPWISE AI personal fitness coach</li>
                  <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#B7F36B]" /> Advanced volume, 1RM & measurement analytics</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => enter(true)}
                className="w-full min-h-[44px] rounded-xl bg-[#B7F36B] py-2.5 text-sm font-semibold text-[#0B0D0C] hover:brightness-95 transition"
              >
                Start REPWISE Pro
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-black/8 dark:border-white/8 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 text-xs text-[#5A635C] dark:text-[#929B94]">
          <div className="flex items-center gap-4">
            <BrandLogo />
            <span>© 2026 REPWISE Fitness Technologies</span>
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={toggleTheme} className="hover:text-[#111412] dark:hover:text-[#F4F6F2]">
              {theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            </button>
            <button
              type="button"
              onClick={() => setView('admin')}
              className="inline-flex items-center gap-1.5 hover:text-[#111412] dark:hover:text-[#F4F6F2]"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Admin & Content Studio</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
