import React from 'react';
import { AppProvider, isReturning, useApp, useSettled, useToasts, type ToastItem } from './context/AppContext';
import { PageSkeleton } from './components/Skeleton';
import type { WorkoutPlan } from './types/repwise';
import { PAGES, fetchAhead } from './utils/pages';
import { needed } from './utils/update';
import { holdRemoval } from './utils/removals';
import { X } from 'lucide-react';
import { dismissSplash, isAppEntry, isMobileApp } from './utils/launch';
import { AppShell } from './components/AppShell';
import { ProSheet } from './components/plans/ProSheet';
import { OfflineIndicator } from './components/PWAInstallButton';
import { legalSlugFromPath } from './utils/legalPath';

/** Loads a page's code only when it is first shown, keeping the first download small. */
function lazyNamed<M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return React.lazy(() => needed(load).then((m) => ({ default: m[name] as React.ComponentType<any> })));
}

const WelcomePage = lazyNamed(() => import('./pages/WelcomePage'), 'WelcomePage');
const AppWelcome = lazyNamed(() => import('./pages/AppWelcome'), 'AppWelcome');
const AuthScreens = lazyNamed(() => import('./pages/AuthScreens'), 'AuthScreens');
const OnboardingFlow = lazyNamed(() => import('./pages/OnboardingFlow'), 'OnboardingFlow');
const HomeDashboard = lazyNamed(PAGES.home, 'HomeDashboard');
const ExerciseLibrary = lazyNamed(PAGES.exercises, 'ExerciseLibrary');
const WorkoutPlanner = lazyNamed(PAGES.workouts, 'WorkoutPlanner');
const ActiveWorkout = lazyNamed(PAGES.workout, 'ActiveWorkout');
const ActiveCircuit = lazyNamed(() => import('./pages/ActiveCircuit'), 'ActiveCircuit');
const CardioPage = lazyNamed(PAGES.cardio, 'CardioPage');
const CommunityPage = lazyNamed(PAGES.community, 'CommunityPage');
const NotificationsPage = lazyNamed(PAGES.notifications, 'NotificationsPage');
const ProgressDashboard = lazyNamed(PAGES.progress, 'ProgressDashboard');
const AICoachPage = lazyNamed(PAGES.coach, 'AICoachPage');
const ExplorePage = lazyNamed(PAGES.explore, 'ExplorePage');
const ProfileSettingsPage = lazyNamed(PAGES.profile, 'ProfileSettingsPage');
const NutritionPage = lazyNamed(PAGES.nutrition, 'NutritionPage');
const SupplementEducationPage = lazyNamed(PAGES.learn, 'SupplementEducationPage');
const AdminPortal = lazyNamed(() => import('./pages/admin/AdminPortal'), 'AdminPortal');
const LegalPage = lazyNamed(() => import('./pages/LegalPage'), 'LegalPage');

/**
 * Start downloading the page this visitor will almost certainly see first, in parallel with the sign-in check,
 * instead of after it. A device that has signed in before gets the dashboard; a new
 * person gets sign-in in the mobile app and the landing page on the website.
 */
if (typeof window !== 'undefined' && !legalSlugFromPath(window.location.pathname) && !window.location.pathname.startsWith('/admin')) {
  void (isReturning() ? PAGES.home() : isMobileApp() ? import('./pages/AuthScreens') : isAppEntry() ? import('./pages/AppWelcome') : import('./pages/WelcomePage')).catch(() => {});
}

const PageLoading: React.FC<{ full?: boolean }> = ({ full }) => (
  <div
    role="status"
    aria-live="polite"
    className={`flex items-center justify-center text-sm text-[#929B94] ${full ? 'min-h-[100dvh] bg-[#0B0D0C]' : 'min-h-[40vh]'}`}
  >
    Loading…
  </div>
);

/** Rendered beside a destination, inside its Suspense boundary, so it only runs once that screen's code is loaded and painted. */
const Arrived: React.FC<{ member?: boolean; visitor?: boolean }> = ({ member, visitor }) => {
  React.useEffect(() => {
    dismissSplash();
    if (member) fetchAhead();
    if (visitor) void import('./pages/AuthScreens').catch(() => undefined); // the next thing a visitor presses
  }, [member, visitor]);
  return null;
};

/** A signed-in person opened the mobile app and the server did not answer (and there is no saved copy to show). */
const AppOffline: React.FC = () => (
  <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#0B0D0C] px-7 text-center text-[#F4F6F2]">
    <h1 className="font-display text-2xl font-bold">Can’t reach REPWISE</h1>
    <p className="max-w-sm text-[#929B94]">Check your internet connection and try again. You are still signed in and your data is safe on the server.</p>
    <button type="button" onClick={() => window.location.reload()} className="min-h-[52px] rounded-2xl bg-[#B7F36B] px-7 font-bold text-[#0B0D0C] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
      Try again
    </button>
  </main>
);

const Toast: React.FC<{ toast: ToastItem; onClose: () => void }> = ({ toast: t, onClose }) => {
  const hold = (on: boolean) => { if (t.removal) holdRemoval(t.removal, on); };
  return (
    <div
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) hold(false); }}
      className={`repwise-toast flex items-center gap-1 rounded-xl border text-sm font-semibold shadow-lg ${
        t.tone === 'error'
          ? 'border-red-500/40 bg-red-950 text-red-100'
          : t.tone === 'success'
          ? 'border-[#B7F36B]/40 bg-[#151917] text-[#B7F36B]'
          : 'border-white/15 bg-[#151917] text-[#F4F6F2]'
      }`}
    >
      <span className="min-w-0 flex-1 px-4 py-2.5">{t.title}</span>
      {t.action && (
        <>
          <button type="button" onClick={() => { t.action!.run(); onClose(); }} className="min-h-[44px] shrink-0 rounded-lg px-3 font-bold text-[#B7F36B] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#B7F36B]">{t.action.label}</button>
          {!t.removal && <button type="button" onClick={onClose} aria-label="Dismiss" className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"><X className="h-4 w-4" aria-hidden="true" /></button>}
        </>
      )}
    </div>
  );
};

/** Above sheets, and beside the corner where the AI Coach button rests, so neither covers the other. Always in the page, so the first message is announced too. */
const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useToasts(), { view } = useApp();
  // On the sign-in screens the main button is at the bottom, so messages come from the top there.
  const place = view === 'consumer' ? 'bottom-[calc(max(var(--app-nav),var(--kb))+0.875rem)] left-[max(1rem,var(--sal))] right-[calc(4.75rem+var(--sar))] items-start lg:bottom-6 lg:left-64 lg:right-0 lg:items-center' : 'top-[calc(1rem+var(--sat))] inset-x-4 items-center';
  return (
    <div data-toasts="" className={`vt-toasts pointer-events-none fixed z-[70] flex flex-col gap-2 ${place}`} role="status" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className="pointer-events-auto max-w-sm"><Toast toast={t} onClose={() => dismissToast(t.id)} /></div>)}
    </div>
  );
};

/** A workout started right after opening, from the copy of the last visit, uses the newest version of its plan. A resumed one keeps the plan it was started with. */
const Started: React.FC<{ plan: WorkoutPlan }> = ({ plan }) => {
  const { plans } = useApp(), settled = useSettled(2500), listed = React.useRef(plans.includes(plan)), chosen = React.useRef<WorkoutPlan | null>(null);
  if (!chosen.current && (settled || !listed.current)) chosen.current = (listed.current && plans.find((p) => p.id === plan.id)) || plan;
  if (!chosen.current) return <PageSkeleton />;
  return chosen.current.kind === 'circuit' ? <ActiveCircuit plan={chosen.current} /> : <ActiveWorkout plan={chosen.current} />;
};

const RootRouter: React.FC = () => {
  const legal = legalSlugFromPath(window.location.pathname);
  const { view, consumerTab, activeWorkoutPlan, loadingAuth } = useApp();

  if (legal) return <><LegalPage slug={legal} /><Arrived /></>;

  if (loadingAuth) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0D0C] text-[#F4F6F2] flex items-center justify-center text-sm text-[#929B94]">
        Loading REPWISE...
      </div>
    );
  }

  if (view === 'admin') {
    return <><AdminPortal /><Arrived /></>;
  }

  if (view === 'welcome') {
    return <><WelcomePage /><Arrived visitor /></>;
  }

  if (view === 'appwelcome') {
    return <><AppWelcome /><Arrived visitor /></>;
  }

  if (view === 'offline') {
    return <><AppOffline /><Arrived /></>;
  }

  if (view === 'auth') {
    return <><AuthScreens /><Arrived /></>;
  }

  if (view === 'onboarding') {
    return <><OnboardingFlow /><Arrived /></>;
  }

  return (
    <AppShell>
      {/* The movement between pages (utils/glide). Only these three kinds of change move; everything else on a page just updates. */}
      <React.ViewTransition default="none" update={{ tab: 'page-tab', in: 'page-in', out: 'page-out', default: 'none' }}>
      <React.Suspense fallback={<PageSkeleton />}>
      {activeWorkoutPlan ? (
        <Started key={activeWorkoutPlan.id} plan={activeWorkoutPlan} />
      ) : consumerTab === 'home' ? (
        <HomeDashboard />
      ) : consumerTab === 'workouts' ? (
        <WorkoutPlanner />
      ) : consumerTab === 'exercises' ? (
        <ExerciseLibrary />
      ) : consumerTab === 'explore' ? (
        <ExplorePage />
      ) : consumerTab === 'progress' ? (
        <ProgressDashboard />
      ) : consumerTab === 'coach' ? (
        <AICoachPage />
      ) : consumerTab === 'nutrition' ? (
        <NutritionPage />
      ) : consumerTab === 'learn' ? (
        <SupplementEducationPage />
      ) : consumerTab === 'cardio' ? (
        <CardioPage />
      ) : consumerTab === 'community' ? (
        <CommunityPage />
      ) : consumerTab === 'notifications' ? (
        <NotificationsPage />
      ) : consumerTab === 'pricing' ? (
        <ProfileSettingsPage initialFocusPricing />
      ) : (
        <ProfileSettingsPage />
      )}
      <Arrived member />
      </React.Suspense>
      </React.ViewTransition>
      <ProSheet />
    </AppShell>
  );
};

export default function App() {
  return (
    <AppProvider>
      <React.Suspense fallback={<PageLoading full />}>
        <RootRouter />
      </React.Suspense>
      <ToastStack />
      <OfflineIndicator />
    </AppProvider>
  );
}
