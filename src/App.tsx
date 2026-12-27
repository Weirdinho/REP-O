import { LegalPage, legalSlugFromPath } from './pages/LegalPage';
import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { OfflineIndicator } from './components/PWAInstallButton';
import { WelcomePage } from './pages/WelcomePage';
import { AuthScreens } from './pages/AuthScreens';
import { OnboardingFlow } from './pages/OnboardingFlow';
import { HomeDashboard } from './pages/HomeDashboard';
import { ExerciseLibrary } from './pages/ExerciseLibrary';
import { WorkoutPlanner } from './pages/WorkoutPlanner';
import { ActiveWorkout } from './pages/ActiveWorkout';
import { ActiveCircuit } from './pages/ActiveCircuit';
import { CardioPage } from './pages/CardioPage';
import { CommunityPage } from './pages/CommunityPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProgressDashboard } from './pages/ProgressDashboard';
import { AICoachPage } from './pages/AICoachPage';
import { ExplorePage } from './pages/ExplorePage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { NutritionPage } from './pages/NutritionPage';
import { SupplementEducationPage } from './pages/SupplementEducationPage';
import { AdminPortal } from './pages/admin/AdminPortal';

const ToastStack: React.FC = () => {
  const { toasts } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-20 right-4 z-50 flex flex-col gap-2 max-w-xs lg:bottom-5" role="status" aria-live="polite">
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

  if (legal) return <LegalPage slug={legal} />;

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[#0B0D0C] text-[#F4F6F2] flex items-center justify-center text-sm text-[#929B94]">
        Loading REPWISE...
      </div>
    );
  }

  if (view === 'admin') {
    return <AdminPortal />;
  }

  if (view === 'welcome') {
    return <WelcomePage />;
  }

  if (view === 'auth') {
    return <AuthScreens />;
  }

  if (view === 'onboarding') {
    return <OnboardingFlow />;
  }

  return (
    <AppShell>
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
    </AppShell>
  );
};

export default function App() {
  return (
    <AppProvider>
      <RootRouter />
      <ToastStack />
      <OfflineIndicator />
    </AppProvider>
  );
}
