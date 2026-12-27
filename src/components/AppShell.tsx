import React from 'react';
import {
  Activity,
  Bot,
  HeartPulse,
  Trophy,
  Compass,
  Dumbbell,
  Home,
  Library,
  Pill,
  Lock,
  Utensils,
  Moon,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useApp, type ConsumerTab } from '../context/AppContext';
import { BrandLogo } from './BrandLogo';
import { NotificationBell } from './NotificationBell';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: ConsumerTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DESKTOP_NAV: NavItem[] = [
  { id: 'home', label: 'Overview', icon: Home },
  { id: 'workouts', label: 'Workouts', icon: Dumbbell },
  { id: 'cardio', label: 'Cardio', icon: HeartPulse },
  { id: 'exercises', label: 'Exercise Library', icon: Library },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'progress', label: 'Progress', icon: Activity },
  { id: 'community', label: 'Community', icon: Trophy },
  { id: 'nutrition', label: 'Nutrition', icon: Utensils },
  { id: 'learn', label: 'Supplements', icon: Pill },
  { id: 'coach', label: 'AI Coach', icon: Bot },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

const MOBILE_BOTTOM_NAV: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'workouts', label: 'Workouts', icon: Dumbbell },
  { id: 'progress', label: 'Progress', icon: Activity },
  { id: 'nutrition', label: 'Nutrition', icon: Utensils },
  { id: 'learn', label: 'Supplements', icon: Pill },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

const ProBadge: React.FC<{ active: boolean }> = ({ active }) => (
  <span
    className={`ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
      active ? 'bg-black/10 text-[#0B0D0C]' : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]'
    }`}
  >
    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
    Pro
  </span>
);

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { consumerTab, setConsumerTab, theme, toggleTheme, user, setView, activeWorkoutPlan } = useApp();

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r border-black/8 dark:border-white/8 bg-white dark:bg-[#101311] sticky top-0 h-screen">
        <div className="flex items-center justify-between px-5 py-5 border-b border-black/8 dark:border-white/8">
          <button
            type="button"
            onClick={() => setConsumerTab('home')}
            className="text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
            aria-label="REPWISE Home"
          >
            <BrandLogo />
          </button>
          <NotificationBell className="mr-1" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 text-[#5A635C] hover:text-[#111412] dark:border-white/10 dark:text-[#929B94] dark:hover:text-[#F4F6F2] transition"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = consumerTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setConsumerTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-[#B7F36B] text-[#0B0D0C] font-semibold'
                    : 'text-[#5A635C] hover:bg-black/5 hover:text-[#111412] dark:text-[#929B94] dark:hover:bg-white/5 dark:hover:text-[#F4F6F2]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
                {item.id === 'nutrition' && user?.planTier !== 'pro' && <ProBadge active={active} />}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-black/8 dark:border-white/8 p-4 space-y-2.5">
          <PWAInstallButton className="w-full justify-center" />
          <div className="flex items-center justify-between text-xs text-[#5A635C] dark:text-[#929B94]">
            <span className="truncate">{user?.name ?? 'Athlete'}</span>
            <span>{user?.planTier === 'pro' ? 'Pro' : 'Free'}</span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            {user?.planTier !== 'pro' && (
              <button
                type="button"
                onClick={() => setConsumerTab('pricing')}
                className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline whitespace-nowrap"
              >
                Upgrade to Pro
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-black/8 dark:border-white/8 bg-[#F6F7F4]/90 dark:bg-[#0B0D0C]/90 px-4 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setConsumerTab('home')}
          className="min-h-[44px] inline-flex items-center"
          aria-label="REPWISE Home"
        >
          <BrandLogo />
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setConsumerTab('exercises')}
            aria-label="Exercise Library"
            className={`inline-flex min-h-[40px] min-w-[36px] items-center justify-center gap-1.5 rounded-xl px-0 min-[440px]:px-3 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              consumerTab === 'exercises'
                ? 'bg-[#B7F36B] text-[#0B0D0C]'
                : 'border border-black/12 dark:border-white/12 text-[#111412] dark:text-[#F4F6F2]'
            }`}
          >
            <Library className={`h-3.5 w-3.5 ${consumerTab === 'exercises' ? 'text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#B7F36B]'}`} />
            <span className="hidden min-[440px]:inline">Library</span>
          </button>
          <button
            type="button"
            onClick={() => setConsumerTab('coach')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              consumerTab === 'coach'
                ? 'bg-[#B7F36B] text-[#0B0D0C]'
                : 'border border-black/12 dark:border-white/12 text-[#111412] dark:text-[#F4F6F2]'
            }`}
          >
            <Bot className={`h-3.5 w-3.5 ${consumerTab === 'coach' ? 'text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#B7F36B]'}`} />
            <span>AI Coach</span>
          </button>
          <NotificationBell />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#929B94]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`flex-1 min-w-0 ${activeWorkoutPlan ? 'pb-6' : 'pb-20 lg:pb-10'}`}>
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</div>
      </main>

      {/* Mobile Bottom Tab Navigation (hidden during immersive active workout) */}
      {!activeWorkoutPlan && (
        <nav
          aria-label="Mobile bottom navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-black/10 dark:border-white/10 bg-white/95 dark:bg-[#101311]/95 backdrop-blur-md pb-safe"
        >
          <div className="grid grid-cols-7 h-[56px] items-center">
            {MOBILE_BOTTOM_NAV.map((item) => {
              const Icon = item.icon;
              const active = consumerTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setConsumerTab(item.id)}
                  className={`flex flex-col items-center justify-center min-h-[44px] min-w-0 gap-0.5 px-0.5 text-[9px] min-[400px]:text-[10px] tracking-tight font-medium transition ${
                    active
                      ? 'text-[#111412] dark:text-[#B7F36B] font-semibold'
                      : 'text-[#5A635C] dark:text-[#929B94]'
                  }`}
                >
                  <span className="relative">
                    <Icon className={`h-5 w-5 ${active ? 'stroke-[2.3]' : ''}`} />
                    {item.id === 'nutrition' && user?.planTier !== 'pro' && (
                      <Lock aria-label="Pro feature" className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-white p-px dark:bg-[#101311]" />
                    )}
                  </span>
                  <span className="max-w-full truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
};
