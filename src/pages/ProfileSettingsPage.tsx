import React, { useEffect, useState } from 'react';
import { AvatarPicker } from '../components/AvatarPicker';
import { DataPrivacyPanel } from '../components/DataPrivacyPanel';
import { Check, CreditCard, Info, LogOut, MailCheck, Moon, Shield, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ProfileEngagementRows } from '../components/community/ProfileEngagementRows';
import { calculateSubscriptionDisplay } from '../utils/fitnessMath';
import type { FitnessExperience, FitnessGoal, PaymentRecord, User, WorkoutLocation } from '../types/repwise';

export const ProfileSettingsPage: React.FC<{ initialFocusPricing?: boolean }> = ({
  initialFocusPricing = false,
}) => {
  const {
    user,
    setUser,
    theme,
    toggleTheme,
    pricing,
    integrations,
    logout,
    setView,
    notify,
  } = useApp();

  const [tab, setTab] = useState<'profile' | 'subscription' | 'settings'>(
    initialFocusPricing ? 'subscription' : 'profile'
  );
  const [name, setName] = useState(user?.profile.name ?? '');
  const [goal, setGoal] = useState<FitnessGoal>(user?.profile.goal ?? 'Muscle building');
  const [experience, setExperience] = useState<FitnessExperience>(user?.profile.experience ?? 'Intermediate');
  const [location, setLocation] = useState<WorkoutLocation>(user?.profile.location ?? 'Both');
  const [daysPerWeek, setDaysPerWeek] = useState(user?.profile.daysPerWeek ?? 4);
  const [sessionDurationMin, setSessionDurationMin] = useState(user?.profile.sessionDurationMin ?? 45);
  const [limitations, setLimitations] = useState(user?.profile.limitations ?? '');
  const [targetWeight, setTargetWeight] = useState(
    user?.profile.targetWeightKg ? String(user.profile.targetWeightKg) : ''
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [currency, setCurrency] = useState<'USD' | 'NGN'>('USD');
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('yearly');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [billingMessage, setBillingMessage] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  useEffect(() => {
    if (initialFocusPricing) setTab('subscription');
  }, [initialFocusPricing]);

  useEffect(() => {
    apiRequest<{ payments: PaymentRecord[] }>('/api/subscriptions/me')
      .then((res) => setPayments(res.payments))
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTarget = targetWeight.trim();
    const targetNum = trimmedTarget === '' ? null : Number(trimmedTarget);
    if (targetNum !== null && (!Number.isFinite(targetNum) || targetNum < 25 || targetNum > 350)) {
      notify('Target body weight must be between 25 and 350 kg, or left empty.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          goal,
          experience,
          location,
          daysPerWeek,
          sessionDurationMin,
          limitations,
          targetWeightKg: targetNum,
        }),
      });
      setUser(res.user);
      notify('Profile and training preferences updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleVerifyEmail = async () => {
    try {
      const res = await apiRequest<{ user: User; sent?: boolean }>('/api/auth/verify-email', { method: 'POST' });
      setUser(res.user);
      notify(res.sent ? `Verification link sent to ${res.user.email}.` : 'Email verified.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification failed.', 'error');
    }
  };

  // Naira is paid through Paystack and US dollars through Stripe, matching the currency toggle.
  const handleSubscribe = async () => {
    setBillingMessage(null);
    setCheckingOut(true);
    try {
      const res = await apiRequest<{ checkoutUrl: string }>('/api/subscriptions/checkout', {
        method: 'POST',
        body: JSON.stringify({ provider: currency === 'NGN' ? 'paystack' : 'stripe', interval }),
      });
      // Payment happens on the provider's page; access is granted once it is confirmed.
      window.location.assign(res.checkoutUrl);
    } catch (err) {
      setBillingMessage(err instanceof Error ? err.message : 'Checkout is not available right now.');
      setCheckingOut(false);
    }
  };

  const handleCancelSub = async () => {
    try {
      const res = await apiRequest<{ user: User }>('/api/subscriptions/cancel', { method: 'POST' });
      setUser(res.user);
      setShowCancelConfirm(false);
      notify('Subscription downgraded to Free.', 'info');
    } catch {
      notify('Could not cancel subscription.', 'error');
    }
  };

  const isPro = user?.planTier === 'pro';
  const displayPrice = calculateSubscriptionDisplay(pricing, currency, interval);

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
            <MailCheck className="h-4 w-4 text-amber-400" />
            <span>Your email address has not been verified yet.</span>
          </div>
          <button
            type="button"
            onClick={handleVerifyEmail}
            className="rounded-xl bg-[#B7F36B] px-3.5 py-1.5 text-xs font-semibold text-[#0B0D0C]"
          >
            Verify Email Now
          </button>
        </div>
      )}

      {tab === 'profile' && <AvatarPicker />}

      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5"
        >
          <h2 className="font-display text-lg font-bold">Athlete & Training Preferences</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="prof-name" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Display Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prof-goal" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Primary Goal
              </label>
              <select
                id="prof-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value as FitnessGoal)}
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
              >
                {(['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness'] as FitnessGoal[]).map(
                  (g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prof-exp" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Experience
              </label>
              <select
                id="prof-exp"
                value={experience}
                onChange={(e) => setExperience(e.target.value as FitnessExperience)}
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prof-loc" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Location
              </label>
              <select
                id="prof-loc"
                value={location}
                onChange={(e) => setLocation(e.target.value as WorkoutLocation)}
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
              >
                <option value="Both">Gym & Home</option>
                <option value="Gym">Gym</option>
                <option value="Home">Home</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prof-days" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Weekly Days
              </label>
              <input
                id="prof-days"
                type="number"
                min={1}
                max={7}
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 font-mono-tabular text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prof-dur" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Target Duration (min)
              </label>
              <input
                id="prof-dur"
                type="number"
                min={15}
                max={120}
                value={sessionDurationMin}
                onChange={(e) => setSessionDurationMin(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 font-mono-tabular text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prof-target-weight" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Target body weight (kg)
              </label>
              <div className="flex gap-2">
                <input
                  id="prof-target-weight"
                  type="number"
                  inputMode="decimal"
                  min={25}
                  max={350}
                  step="0.1"
                  placeholder="Optional"
                  aria-describedby="prof-target-weight-hint"
                  value={targetWeight}
                  onChange={(e) => setTargetWeight(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 font-mono-tabular text-sm"
                />
                {targetWeight !== '' && (
                  <button
                    type="button"
                    onClick={() => setTargetWeight('')}
                    className="min-h-[42px] shrink-0 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p id="prof-target-weight-hint" className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
                Used for goal progress on the Progress page. Leave empty for no target.
              </p>
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="prof-limits" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Training Limitations / Notes
              </label>
              <textarea
                id="prof-limits"
                rows={2}
                value={limitations}
                onChange={(e) => setLimitations(e.target.value)}
                className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent p-3 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] rounded-xl bg-[#B7F36B] px-6 text-sm font-semibold text-[#0B0D0C]"
          >
            {savingProfile ? 'Saving...' : 'Save Preferences'}
          </button>
        </form>
      )}

      {tab === 'subscription' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                  Current Membership
                  {user?.planTier === 'pro' && user.proUntil
                    ? ` · ${user.subscriptionStatus === 'trial' ? 'Trial' : 'Access'} until ${new Date(user.proUntil).toLocaleDateString()}`
                    : ''}
                </p>
                <h2 className="font-display text-xl font-bold">
                  {user?.planTier === 'pro' ? 'REPWISE Pro Active' : 'REPWISE Free Tier'}
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 p-1">
                  {(['USD', 'NGN'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCurrency(c)}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                        currency === c ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 p-1">
                  {(['monthly', 'yearly'] as const).map((intv) => (
                    <button
                      key={intv}
                      type="button"
                      onClick={() => setInterval(intv)}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                        interval === intv
                          ? 'bg-[#111412] text-white dark:bg-white/15 dark:text-[#F4F6F2]'
                          : 'text-[#5A635C] dark:text-[#929B94]'
                      }`}
                    >
                      {intv === 'monthly' ? 'Monthly' : `Yearly (-${displayPrice.savingsPct}%)`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {billingMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{billingMessage}</span>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col rounded-xl border border-black/10 dark:border-white/10 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold">Free Plan</h3>
                  {user?.planTier !== 'pro' && (
                    <span className="rounded-full border border-black/10 dark:border-white/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#5A635C] dark:text-[#929B94]">
                      Current plan
                    </span>
                  )}
                </div>
                <p className="font-mono-tabular text-2xl font-bold">
                  $0<span className="text-xs font-normal text-[#929B94]"> /forever</span>
                </p>
                <ul className="space-y-2.5 text-xs text-[#5A635C] dark:text-[#929B94]">
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Core stick-figure library</li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Up to 3 saved plans</li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Workout logging & weight log</li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Basic food, calorie, macro & water tracking</li>
                </ul>
              </div>

              <div className="flex flex-col rounded-xl border border-[#B7F36B]/50 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold">REPWISE Pro</h3>
                  {user?.planTier === 'pro' && (
                    <span className="rounded-full border border-[#B7F36B]/50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#111412] dark:text-[#B7F36B]">
                      Current plan
                    </span>
                  )}
                </div>
                <p className="font-mono-tabular text-2xl font-bold text-[#111412] dark:text-[#B7F36B]">
                  {displayPrice.formatted}
                  <span className="text-xs font-normal text-[#929B94]">
                    {' '}/{interval === 'yearly' ? 'yr' : 'mo'}
                  </span>
                </p>
                <ul className="space-y-2.5 text-xs text-[#5A635C] dark:text-[#C8CFC9]">
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Unlimited AI workout routines</li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Full exercise breakdowns & Pro drills</li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> REPWISE AI Coach & deeper analytics</li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-[#B7F36B]" /> Barcode scanning, saved meals, copy day, pantry-matched & longer meal ideas</li>
                </ul>

                <div className="mt-auto space-y-2 border-t border-black/8 dark:border-white/8 pt-4">
                  <button
                    type="button"
                    onClick={handleSubscribe}
                    disabled={isPro || checkingOut}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#B7F36B] px-3 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 disabled:opacity-40 disabled:hover:brightness-100 disabled:cursor-not-allowed"
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>{checkingOut ? 'Redirecting…' : 'Subscribe'}</span>
                  </button>
                  <p className="text-center text-[11px] text-[#5A635C] dark:text-[#929B94]">
                    {isPro
                      ? 'You already have REPWISE Pro.'
                      : (currency === 'NGN' ? integrations.paystackConfigured : integrations.stripeConfigured)
                        ? `Secure checkout with ${currency === 'NGN' ? 'Paystack' : 'Stripe'}.`
                        : `Checkout in ${currency} is not available yet.`}
                  </p>
                </div>

                {user?.planTier === 'pro' && (
                  <button
                    type="button"
                    onClick={() => setShowCancelConfirm(true)}
                    className="text-xs text-red-400 hover:underline"
                  >
                    Cancel Pro Subscription
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-3">
            <h3 className="font-display text-base font-bold">Payment History</h3>
            {payments.length === 0 ? (
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">No transactions recorded on this account.</p>
            ) : (
              <div className="divide-y divide-black/8 dark:divide-white/8 text-xs">
                {payments.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="font-semibold">{p.planLabel}</p>
                      <p className="text-[#5A635C] dark:text-[#929B94]">
                        {p.provider.toUpperCase()} · {p.createdAt.slice(0, 10)}
                      </p>
                    </div>
                    <span className="font-mono-tabular font-bold">
                      {p.currency === 'NGN' ? `₦${p.amount.toLocaleString()}` : `$${p.amount}`} · {p.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold">Settings, notifications & privacy</h2>

          <div className="flex items-center justify-between border-b border-black/8 dark:border-white/8 pb-4">
            <div>
              <p className="text-sm font-semibold">Appearance Theme</p>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                Dark-first (#0B0D0C) or Daylight Light mode
              </p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-4 text-xs font-semibold"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-[#B7F36B]" /> : <Moon className="h-4 w-4" />}
              <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between border-b border-black/8 dark:border-white/8 pb-4">
            <div>
              <p className="text-sm font-semibold">Install REPWISE PWA</p>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                Add to your mobile home screen or desktop dock
              </p>
            </div>
            <PWAInstallButton />
          </div>

          <ProfileEngagementRows />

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
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-red-500/30 px-4 text-xs font-semibold text-red-400 hover:bg-red-500/10"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {showCancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold">Cancel REPWISE Pro?</h3>
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
              {user?.proUntil && user.billingInterval && user.subscriptionStatus !== 'trial'
                ? `Your paid Pro access stays until ${new Date(user.proUntil).toLocaleDateString()}. After that, your logged workouts and measurements are kept and Free limits apply.`
                : 'You will retain your logged workouts and measurements, while saved plans above 3 and Pro drills will revert to Free limits.'}
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                className="flex-1 min-h-[40px] rounded-xl border border-black/15 dark:border-white/15 text-xs font-semibold"
              >
                Keep Pro
              </button>
              <button
                type="button"
                onClick={handleCancelSub}
                className="flex-1 min-h-[40px] rounded-xl bg-red-500 text-xs font-semibold text-white"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
