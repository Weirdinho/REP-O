import React from 'react';
import { ArrowRight, Dumbbell, LineChart, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/BrandLogo';
import { StickFigurePlayer } from '../components/StickFigurePlayer';
import { prefersReducedMotion } from '../components/marketing/DemoSection';

/**
 * The logged-out entry to the app itself (the /app address, the installed app, and where you land after signing out).
 * The public marketing website stays at its own addresses and is only linked from here.
 */
export const AppWelcome: React.FC = () => {
  const { openAuth, exercises } = useApp();
  const hero = exercises.find((e) => e.id === 'barbell-back-squat') ?? exercises[0];

  return (
    <div className="dark relative isolate min-h-[100dvh] overflow-clip bg-[#0B0D0C] text-[#F4F6F2]">
      {/* Lighting: a lime glow behind the athlete, a faint floor grid, and a dark fade towards the actions. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-[-12%] h-[70dvh] w-[120vw] max-w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(183,243,107,0.34),rgba(183,243,107,0.08)_60%,transparent)]" />
        <div className="absolute inset-x-0 top-[38%] h-[40%] bg-[linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:linear-gradient(to_bottom,transparent,black_45%,transparent)]" />
        <div className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-[#0B0D0C] via-[#0B0D0C]/90 to-transparent" />
      </div>

      <div className="mx-auto flex min-h-[100dvh] w-full max-w-5xl flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] lg:grid lg:grid-cols-2 lg:items-center lg:gap-12 lg:py-10">
        <header className="flex items-center justify-between lg:absolute lg:left-1/2 lg:top-8 lg:w-full lg:max-w-5xl lg:-translate-x-1/2 lg:px-5">
          <BrandLogo />
          <button
            type="button"
            onClick={() => openAuth('login')}
            className="min-h-[44px] rounded-full px-4 text-sm font-semibold text-[#F4F6F2]/80 transition hover:text-[#B7F36B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B7F36B]"
          >
            Sign in
          </button>
        </header>

        <div className="repwise-page-in relative my-2 flex min-h-0 flex-1 items-center justify-center lg:order-2 lg:my-0" aria-hidden={hero ? undefined : true}>
          <div className="-mt-[8%] w-full max-w-[min(400px,56dvh)] lg:max-w-[460px] [clip-path:inset(13%_0_0_0)] [mask-image:radial-gradient(closest-side,black_52%,transparent)]">
            {hero ? (
              <StickFigurePlayer exercise={hero} showControls={false} showMuscles={false} autoPlay={!prefersReducedMotion()} />
            ) : (
              <div className="aspect-square w-full" />
            )}
          </div>
        </div>

        <main className="relative space-y-5 lg:order-1 lg:pr-6">
          <div className="space-y-3">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#B7F36B]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#B7F36B]" /> Strength training, done properly
            </p>
            <h1 className="font-display text-[clamp(2.4rem,9vw,4rem)] font-bold leading-[1.02] text-balance">Train with intent.</h1>
            <p className="max-w-md text-base leading-relaxed text-[#B9C1BA]">
              Animated form guides, fast set logging and an AI coach that works from your own training.
            </p>
          </div>

          <ul className="flex flex-wrap gap-2 text-xs font-medium text-[#D7DDD8]" aria-label="What you get">
            {[
              [Dumbbell, exercises.length > 0 ? `${exercises.length} exercises, front and side` : 'Front and side demos'],
              [LineChart, 'Progress and PRs'],
              [Sparkles, 'AI coach'],
            ].map(([Icon, label]) => {
              const I = Icon as typeof Dumbbell;
              return (
                <li key={String(label)} className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 backdrop-blur">
                  <I className="h-3.5 w-3.5 text-[#B7F36B]" aria-hidden="true" />
                  {String(label)}
                </li>
              );
            })}
          </ul>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => openAuth('signup')}
              className="group flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-[#B7F36B] text-base font-bold text-[#0B0D0C] shadow-[0_10px_40px_-10px_rgba(183,243,107,0.55)] transition active:scale-[0.98] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Create free account
              <ArrowRight className="h-5 w-5 transition group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="flex min-h-[52px] w-full items-center justify-center rounded-2xl border border-white/15 bg-white/[0.04] text-base font-semibold text-[#F4F6F2] backdrop-blur transition active:scale-[0.98] hover:border-[#B7F36B]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B7F36B]"
            >
              I already have an account
            </button>
          </div>

          <p className="text-center text-[11px] leading-relaxed text-[#929B94] lg:text-left">
            <a className="underline underline-offset-2 hover:text-[#F4F6F2]" href="/">About REPWISE</a>
            {' · '}
            <a className="underline underline-offset-2 hover:text-[#F4F6F2]" href="/terms">Terms</a>
            {' · '}
            <a className="underline underline-offset-2 hover:text-[#F4F6F2]" href="/privacy">Privacy</a>
          </p>
        </main>
      </div>
    </div>
  );
};
