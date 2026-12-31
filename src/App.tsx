import React from 'react';
import { AppProvider, isReturning, useApp } from './context/AppContext';
import { dismissSplash, isAppEntry, isMobileApp } from './utils/launch';
import { AppShell } from './components/AppShell';
import { ProSheet } from './components/plans/ProSheet';
import { OfflineIndicator } from './components/PWAInstallButton';
import { legalSlugFromPath } from './utils/legalPath';

/** Loads a page's code only when it is first shown, keeping the first download small. */
function lazyNamed<M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return React.lazy(() => load().then((m) => ({ default: m[name] as React.ComponentType<any> })));
}

const WelcomePage = lazyNamed(() => import('./pages/WelcomePage'), 'WelcomePage');
const AppWelcome = lazyNamed(() => import('./pages/AppWelcome'), 'AppWelcome');
const AuthScreens = lazyNamed(() => import('./pages/AuthScreens'), 'AuthScreens');
const OnboardingFlow = lazyNamed(() => import('./pages/OnboardingFlow'), 'OnboardingFlow');
const HomeDashboard = lazyNamed(() => import('./pages/HomeDashboard'), 'HomeDashboard');
const ExerciseLibrary = lazyNamed(() => import('./pages/ExerciseLibrary'), 'ExerciseLibrary');
const WorkoutPlanner = lazyNamed(() => import('./pages/WorkoutPlanner'), 'WorkoutPlanner');
const ActiveWorkout = lazyNamed(() => import('./pages/ActiveWorkout'), 'ActiveWorkout');
const ActiveCircuit = lazyNamed(() => import('./pages/ActiveCircuit'), 'ActiveCircuit');
const CardioPage = lazyNamed(() => import('./pages/CardioPage'), 'CardioPage');
const CommunityPage = lazyNamed(() => import('./pages/CommunityPage'), 'CommunityPage');
const NotificationsPage = lazyNamed(() => import('./pages/NotificationsPage'), 'NotificationsPage');
const ProgressDashboard = lazyNamed(() => import('./pages/ProgressDashboard'), 'ProgressDashboard');
const AICoachPage = lazyNamed(() => import('./pages/AICoachPage'), 'AICoachPage');
const ExplorePage = lazyNamed(() => import('./pages/ExplorePage'), 'ExplorePage');
const ProfileSettingsPage = lazyNamed(() => import('./pages/ProfileSettingsPage'), 'ProfileSettingsPage');
const NutritionPage = lazyNamed(() => import('./pages/NutritionPage'), 'NutritionPage');
const SupplementEducationPage = lazyNamed(() => import('./pages/SupplementEducationPage'), 'SupplementEducationPage');
const AdminPortal = lazyNamed(() => import('./pages/admin/AdminPortal'), 'AdminPortal');
const LegalPage = lazyNamed(() => import('./pages/LegalPage'), 'LegalPage');

/**
 * Start downloading the page this visitor will almost certainly see first, in parallel with the sign-in check,
 * instead of after it. A device that has signed in before gets the dashboard; a new
 * person gets sign-in in the mobile app and the landing page on the website.
 */
if (typeof window !== 'undefined' && !legalSlugFromPath(window.location.pathname) && !window.location.pathname.startsWith('/admin')) {
  void (isReturning() ? import('./pages/HomeDashboard') : isMobileApp() ? import('./pages/AuthScreens') : isAppEntry() ? import('./pages/AppWelcome') : import('./pages/WelcomePage')).catch(() => {});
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
const Arrived: React.FC = () => {
  React.useEffect(dismissSplash, []);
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

const ToastStack: React.FC = () => {
  const { toasts } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-[calc(var(--app-nav)+1rem)] right-[max(1rem,var(--sar))] z-[70] flex flex-col gap-2 max-w-xs lg:bottom-5" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md ${
            t.tone === 'error'
              ? 'border-red-500/40 bg-red-950/90 text-red-100'
              : t.tone === 'success'
              ? 'border-[#B7F36B]/40 bg-[#151917]/95 text-[#B7F36B]'
              : 'border-white/15 bg-[#151917]/95 text-[#F4F6F2]'
          }`}
        >
          {t.title}
        </div>
      ))}
    </div>
  );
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
    return <><WelcomePage /><Arrived /></>;
  }

  if (view === 'appwelcome') {
    return <><AppWelcome /><Arrived /></>;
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
      <React.Suspense fallback={<PageLoading />}>
      {activeWorkoutPlan ? (
        activeWorkoutPlan.kind === 'circuit' ? <ActiveCircuit plan={activeWorkoutPlan} /> : <ActiveWorkout plan={activeWorkoutPlan} />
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
        <div className="repwise-page-in"><AICoachPage /></div>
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
      <Arrived />
      </React.Suspense>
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
