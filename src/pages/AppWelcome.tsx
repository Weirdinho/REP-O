import React from 'react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/BrandLogo';
import { PHOTOS } from '../data/photos';

/**
 * The logged-out entry at /app in a DESKTOP BROWSER, and where you land there after signing out. The mobile app (installed, or /app on a
 * phone) never shows it: it goes from the splash straight to AuthScreens. See utils/launch.ts.
 * Shares its photo and layout with AuthScreens so moving between them feels like one place.
 * The public marketing website stays at its own addresses and is only linked from here.
 */
export const AppWelcome: React.FC = () => {
  const { openAuth, exercises } = useApp();
  const quiet = 'inline-flex min-h-[44px] items-center px-2 underline-offset-4 hover:text-[#F4F6F2] hover:underline';

  return (
    <div className="dark relative isolate min-h-[100dvh] overflow-clip bg-[#0B0D0C] text-[#F4F6F2] lg:grid lg:grid-cols-[1.15fr_1fr]">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[74dvh] overflow-hidden lg:relative lg:z-0 lg:h-[100dvh]">
        <img {...PHOTOS.rack} fetchPriority="high" alt="" className="h-full w-full object-cover object-[58%_30%] lg:object-[55%_50%]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,13,12,0.5),transparent_28%,rgba(11,13,12,0.55)_68%,#0B0D0C)] lg:bg-[linear-gradient(to_right,rgba(11,13,12,0.15)_55%,#0B0D0C)]" />
      </div>

      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col pl-[max(1.5rem,var(--sal))] pr-[max(1.5rem,var(--sar))] pb-[max(0.75rem,var(--sab))] pt-[max(0.75rem,var(--sat))] lg:py-8">
        <header className="flex min-h-[44px] items-center">
          <BrandLogo />
        </header>

        <main className="repwise-page-in mt-auto space-y-6 pt-10 lg:my-auto lg:pt-0">
          <div className="space-y-3">
            <h1 className="font-display text-[clamp(3rem,14vw,4rem)] font-extrabold leading-[0.95] tracking-[-0.03em] text-balance">Train with intent.</h1>
            <p className="text-[17px] leading-relaxed text-[#C8CFC9]">
              {exercises.length > 0 ? `${exercises.length} animated exercise guides` : 'Animated exercise guides'}, fast set logging, and an AI coach that works from your own training.
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => openAuth('signup')}
              className="flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-[#B7F36B] text-[17px] font-bold text-[#0B0D0C] transition hover:bg-[#C6F98A] active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Create free account
            </button>
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-white/[0.1] text-[17px] font-semibold backdrop-blur-md transition hover:bg-white/[0.15] active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B7F36B]"
            >
              I already have an account
            </button>
          </div>

          <p className="flex justify-center gap-2 text-[13px] text-[#A3ACA5]">
            <a className={quiet} href="/">About REPWISE</a>
            <a className={quiet} href="/terms">Terms</a>
            <a className={quiet} href="/privacy">Privacy</a>
          </p>
        </main>
      </div>
    </div>
  );
};
