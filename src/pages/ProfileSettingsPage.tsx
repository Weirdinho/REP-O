import React, { useEffect, useState } from 'react';
import { ProfileOverview } from '../components/profile/ProfileOverview';
import { PreferencesPanel } from '../components/settings/PreferencesPanel';
import { SecurityPanel } from '../components/settings/SecurityPanel';
import { DataPrivacyPanel } from '../components/DataPrivacyPanel';
import { LogOut, MailCheck, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ProfileEngagementRows } from '../components/community/ProfileEngagementRows';
import { SubscriptionPanel } from '../components/plans/SubscriptionPanel';
import type { User } from '../types/repwise';

export const ProfileSettingsPage: React.FC<{ initialFocusPricing?: boolean }> = ({
  initialFocusPricing = false,
}) => {
  const {
    user,
    setUser,
    logout,
    setView,
    notify,
  } = useApp();

  const [tab, setTab] = useState<'profile' | 'subscription' | 'settings'>(
    initialFocusPricing ? 'subscription' : 'profile'
  );

  useEffect(() => {
    if (initialFocusPricing) setTab('subscription');
  }, [initialFocusPricing]);

  const handleVerifyEmail = async () => {
    try {
      const res = await apiRequest<{ user: User; sent?: boolean }>('/api/auth/verify-email', { method: 'POST' });
      setUser(res.user);
      notify(res.sent ? `Verification link sent to ${res.user.email}.` : 'Email verified.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            {user?.email} · {user?.planTier === 'pro' ? 'REPWISE Pro' : 'Free Plan'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Profile & Settings</h1>
        </div>

        <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
          {([
            { id: 'profile', label: 'Profile' },
            { id: 'subscription', label: 'Subscription' },
            { id: 'settings', label: 'Settings & privacy' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-[#B7F36B] text-[#0B0D0C]'
                  : 'text-[#5A635C] dark:text-[#929B94]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!user?.emailVerified && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <MailCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            <span>Your email address has not been verified yet.</span>
          </div>
          <button
            type="button"
            onClick={handleVerifyEmail}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C]"
          >
            Verify Email Now
          </button>
        </div>
      )}

      {/* Kept mounted while other tabs are open so unsaved edits are not lost by switching tabs. */}
      <div hidden={tab !== 'profile'}>
        <ProfileOverview />
      </div>

      {tab === 'subscription' && <SubscriptionPanel />}

      {tab === 'settings' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold">Settings & privacy</h2>

          <div className="border-b border-black/8 pb-4 dark:border-white/8"><PreferencesPanel /></div>

          <div className="flex items-center justify-between border-b border-black/8 dark:border-white/8 pb-4">
            <div>
              <p className="text-sm font-semibold">Install REPWISE</p>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                Add to your mobile home screen or desktop dock
              </p>
            </div>
            <PWAInstallButton />
          </div>

          <ProfileEngagementRows />

          <SecurityPanel />

          <DataPrivacyPanel />

          {user?.canAccessAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/8 dark:border-white/8 pb-4">
              <div>
                <p className="text-sm font-semibold">Admin Studio</p>
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                  Manage content, programs and platform settings
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView('admin')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-4 text-xs font-semibold"
              >
                <Shield className="h-4 w-4 text-[#B7F36B]" />
                <span>Open Admin & Content Studio</span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={logout}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-red-500/30 px-4 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
