import { setCoachFrom } from '../utils/coachAsk';
import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Trophy,
  Dumbbell,
  Home,
  Library,
  Menu,
  Utensils,
  Moon,
  Search,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useApp, type ConsumerTab } from '../context/AppContext';
import { menuItemOf } from './AreaTabs';
import { BrandLogo } from './BrandLogo';
import { ModalSheet } from './ModalSheet';
import { NotificationBell } from './NotificationBell';
import { MyAvatar } from './AvatarBadge';
import { CelebrationHost } from './community/CelebrationHost';
import { FloatingCoachButton } from './FloatingCoachButton';
import { Kbd } from './Kbd';
import { Shortcuts, expectMenu } from './Shortcuts';
import { PWAInstallButton } from './PWAInstallButton';
import { FreshnessChip, ResumeWorkoutBanner, SyncStatusChip } from './SyncStatus';
import { expect } from '../utils/pages';

interface NavItem {
  id: ConsumerTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

// The same eight places, in the same order, on a computer and on a phone. Pages without their own entry are one tap inside one of these:
// Cardio and mobility in Workouts, Videos in Exercises, the supplements guide in Nutrition (see AreaTabs).
const EVERYDAY: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'workouts', label: 'Workouts', icon: Dumbbell },
  { id: 'progress', label: 'Progress', icon: Activity },
  { id: 'nutrition', label: 'Nutrition', icon: Utensils },
];
const MORE_NAV: NavItem[] = [
  { id: 'exercises', label: 'Exercises', icon: Library },
  { id: 'coach', label: 'AI Coach', icon: Bot },
  { id: 'community', label: 'Community', icon: Trophy },
  { id: 'profile', label: 'Profile & settings', icon: UserIcon },
];
const DESKTOP_NAV: NavItem[] = [...EVERYDAY, ...MORE_NAV];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { consumerTab, headingTo, freshness, setConsumerTab, theme, toggleTheme, user, setView, activeWorkoutPlan } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const here = menuItemOf(headingTo); // answers the tap at once, also while the page is still loading
  const moreActive = MORE_NAV.some((i) => i.id === here);

  return (
    <div className="status-strip min-h-[100dvh] bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2] flex flex-col lg:flex-row">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-[calc(0.75rem+var(--sat))] focus:z-50 focus:rounded-lg focus:bg-[#B7F36B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#0B0D0C]">Skip to content</a>
      {/* Desktop Left Sidebar */}
      <aside data-fab-avoid="left" className="vt-side hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r border-black/8 dark:border-white/8 bg-white dark:bg-[#101311] sticky top-0 h-[100dvh] pt-[var(--sat)] pb-[var(--sab)] pl-[var(--sal)]">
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

        <div className="px-3 pt-4">
          <button type="button" onClick={() => setMenu(true)} onPointerEnter={expectMenu} onFocus={expectMenu} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" className="flex min-h-[40px] w-full items-center gap-3 rounded-xl border border-black/12 px-3.5 text-sm text-[#5A635C] transition hover:border-black/25 hover:text-[#111412] dark:border-white/12 dark:text-[#929B94] dark:hover:border-white/25 dark:hover:text-[#F4F6F2]">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1 text-left">Search</span>
            <Kbd id="menu" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = here === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onPointerEnter={() => expect(item.id)}
                onFocus={() => expect(item.id)}
                onClick={() => setConsumerTab(item.id)}
                className={`group w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-[#B7F36B] text-[#0B0D0C] font-semibold'
                    : 'text-[#5A635C] hover:bg-black/5 hover:text-[#111412] dark:text-[#929B94] dark:hover:bg-white/5 dark:hover:text-[#F4F6F2]'
                }`}
              >
                {item.id === 'profile' ? <MyAvatar size={20} /> : <Icon className="h-4 w-4 shrink-0" />}
                <span className="flex-1 text-left">{item.label}</span>
                <Kbd id={`go:${item.id}`} className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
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

      {/* Mobile header: 52px below the status bar. Solid, because in an installed app it is also the background of the status bar. */}
      <header data-fab-avoid="top" className="vt-header lg:hidden sticky top-0 z-30 flex h-[var(--app-header)] items-center justify-between border-b border-black/8 dark:border-white/8 bg-[#F6F7F4] dark:bg-[#0B0D0C] pt-[var(--sat)] pl-[max(1rem,var(--sal))] pr-[max(1rem,var(--sar))]">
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
            aria-current={here === 'exercises' ? 'page' : undefined}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              here === 'exercises'
                ? 'bg-[#B7F36B] text-[#0B0D0C]'
                : 'border border-black/12 dark:border-white/12 text-[#111412] dark:text-[#F4F6F2]'
            }`}
          >
            <Library className={`h-3.5 w-3.5 ${here === 'exercises' ? 'text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#B7F36B]'}`} aria-hidden="true" />
            Exercises
          </button>
          <NotificationBell />
        </div>
      </header>

      <FreshnessChip state={freshness} />

      {/* Main Content Area. The room at the end lets the last control of a page scroll clear of the AI Coach button. */}
      <main id="content" tabIndex={-1} className={`outline-none flex-1 min-w-0 pr-[var(--sar)] max-lg:pl-[var(--sal)] lg:pt-[var(--sat)] ${activeWorkoutPlan ? 'pb-[max(1.5rem,var(--sab))]' : consumerTab === 'coach' ? 'pb-[calc(var(--app-nav)+1rem)] lg:pb-10' : 'pb-[calc(var(--app-nav)+5rem)] lg:pb-24'}`}>
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          <div className="mb-2 flex justify-end empty:hidden">
            <SyncStatusChip />
          </div>
          <ResumeWorkoutBanner />
          {children}
        </div>
      </main>

      {/* Mobile Bottom Tab Navigation (hidden during immersive active workout) */}
      {!activeWorkoutPlan && (
        <nav
          data-fab-avoid="bottom"
          aria-label="Mobile bottom navigation"
          className="vt-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-black/10 dark:border-white/10 bg-white dark:bg-[#101311] pb-safe pl-[var(--sal)] pr-[var(--sar)]"
        >
          <div className="grid grid-cols-5 h-[56px] items-center">
            {EVERYDAY.map((item) => {
              const Icon = item.icon;
              const active = here === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onPointerDown={() => expect(item.id)}
                  onClick={() => setConsumerTab(item.id)}
                  className={`flex flex-col items-center justify-center min-h-[44px] min-w-0 gap-0.5 px-0.5 text-[10px] min-[380px]:text-[11px] tracking-tight font-medium transition ${
                    active
                      ? 'text-[#111412] dark:text-[#B7F36B] font-semibold'
                      : 'text-[#5A635C] dark:text-[#929B94]'
                  }`}
                >
                  <span className="relative">
                    <Icon className={`h-5 w-5 ${active ? 'stroke-[2.3]' : ''}`} />
                  </span>
                  <span className="max-w-full truncate">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              className={`flex flex-col items-center justify-center min-h-[44px] min-w-0 gap-0.5 px-0.5 text-[10px] tracking-tight font-medium transition ${
                moreActive ? 'text-[#111412] dark:text-[#B7F36B] font-semibold' : 'text-[#5A635C] dark:text-[#929B94]'
              }`}
            >
              <Menu className={`h-5 w-5 ${moreActive ? 'stroke-[2.3]' : ''}`} />
              <span>More</span>
            </button>
          </div>
        </nav>
      )}
      {moreOpen && (
        <ModalSheet title="More" onClose={() => setMoreOpen(false)}>
          <button type="button" onClick={() => { setMoreOpen(false); setMenu(true); }} className="mb-2 flex min-h-[48px] w-full items-center gap-3 rounded-xl border border-black/12 px-3 text-left text-sm font-semibold transition active:scale-[0.98] dark:border-white/12">
            <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Search REPWISE</span>
          </button>
          <ul className="grid grid-cols-2 gap-2">
            {MORE_NAV.map((item) => {
              const Icon = item.icon;
              const active = here === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => { setConsumerTab(item.id); setMoreOpen(false); }}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl border px-3 text-left text-sm font-semibold active:scale-[0.98] transition ${
                      active ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12'
                    }`}
                  >
                    {item.id === 'profile' ? <MyAvatar size={24} /> : <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />}
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </ModalSheet>
      )}
      <Shortcuts menu={menu} setMenu={setMenu} />
      <CelebrationHost />
      <FloatingCoachButton
        onOpen={() => { setCoachFrom(consumerTab); setConsumerTab('coach'); }}
        hidden={Boolean(activeWorkoutPlan) || consumerTab === 'coach'}
        layoutKey={`${consumerTab}-${Boolean(activeWorkoutPlan)}`}
      />
    </div>
  );
};
