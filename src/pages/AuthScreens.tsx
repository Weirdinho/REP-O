import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Info, Lock, Mail, User as UserIcon } from 'lucide-react';
import { readPendingReel, useApp } from '../context/AppContext';
import { apiRequest, setMemoryUserToken } from '../utils/api';
import { BrandLogo } from '../components/BrandLogo';
import type { User } from '../types/repwise';
import { PASSWORD_HINT, passwordProblem } from '../utils/password';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

export const AuthScreens: React.FC = () => {
  const { setView, setUser, refreshUserData, integrations, notify, authIntent, openPendingReel } = useApp();
  const [mode, setMode] = useState<AuthMode>(authIntent.mode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        const weak = passwordProblem(password);
        if (weak) throw new Error(weak);
        if (confirmPassword !== password) throw new Error('Passwords do not match.');
        const res = await apiRequest<{ user: User; token: string }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            password,
            confirmPassword,
            startTrial: authIntent.startTrial,
            referredByVideoId: readPendingReel(),
          }),
        });
        setMemoryUserToken(res.token);
        setUser(res.user);
        await refreshUserData();
        notify(
          res.user.subscriptionStatus === 'trial'
            ? 'Account created and your Pro trial has started. Let us personalize your plan.'
            : 'Account created. Let us personalize your training plan.',
          'success'
        );
        setView('onboarding');
      } else if (mode === 'login') {
        const res = await apiRequest<{ user: User; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setMemoryUserToken(res.token);
        setUser(res.user);
        await refreshUserData();
        notify(`Welcome back, ${res.user.name}.`, 'success');
        if (!res.user.profile.onboardingCompleted) setView('onboarding');
        else if (!openPendingReel()) setView('consumer');
      } else if (mode === 'forgot') {
        const res = await apiRequest<{ sent: boolean; message: string; previewResetCode?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setInfoMessage(res.message);
        if (res.previewResetCode) setPreviewResetCode(res.previewResetCode);
        setMode('reset');
      } else if (mode === 'reset') {
        const weakNew = passwordProblem(newPassword);
        if (weakNew) throw new Error(weakNew);
        if (confirmNewPassword !== newPassword) throw new Error('Passwords do not match.');
        const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, code: resetCode, newPassword, confirmNewPassword }),
        });
        setInfoMessage(res.message);
        setPreviewResetCode(null);
        setNewPassword('');
        setConfirmNewPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F4] text-[#111412] dark:bg-[#0B0D0C] dark:text-[#F4F6F2] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setView('welcome')}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-[#5A635C] dark:text-[#929B94] hover:text-[#111412] dark:hover:text-[#F4F6F2]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <BrandLogo />
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold">
              {mode === 'login' && 'Sign in to REPWISE'}
              {mode === 'signup' && 'Create your athlete profile'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Enter reset verification code'}
            </h1>
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
              {mode === 'login' && 'Sync your workouts, stick-figure guides, and PR history across devices.'}
              {mode === 'signup' && 'Takes under a minute—personalize your goals next.'}
              {mode === 'forgot' && 'Enter your email to generate a 6-digit reset verification code.'}
              {mode === 'reset' && 'Enter the verification code and choose a new password.'}
            </p>
          </div>

          {(mode === 'login' || mode === 'signup') && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/5 dark:bg-white/5 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-white text-[#111412] dark:bg-[#1D221F] dark:text-[#F4F6F2] shadow-sm'
                    : 'text-[#5A635C] dark:text-[#929B94]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                  mode === 'signup'
                    ? 'bg-white text-[#111412] dark:bg-[#1D221F] dark:text-[#F4F6F2] shadow-sm'
                    : 'text-[#5A635C] dark:text-[#929B94]'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="rounded-xl border border-[#B7F36B]/30 bg-[#B7F36B]/10 px-3.5 py-2.5 text-xs text-[#111412] dark:text-[#B7F36B] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{infoMessage}</span>
              </div>
              {previewResetCode && (
                <p className="font-mono-tabular text-[11px]">
                  Local preview verification code: <strong>{previewResetCode}</strong>
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#929B94]" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent py-2.5 pl-10 pr-3.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#929B94]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="athlete@example.com"
                  className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent py-2.5 pl-10 pr-3.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                />
              </div>
            </div>

            {(mode === 'login' || mode === 'signup') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                      }}
                      className="text-xs font-medium text-[#5A635C] dark:text-[#B7F36B] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#929B94]" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? PASSWORD_HINT : 'Your password'}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent py-2.5 pl-10 pr-3.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#929B94]" />
                  <input
                    id="auth-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent py-2.5 pl-10 pr-3.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="reset-code" className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    6-Digit Verification Code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="new-password" className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                    New Password
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={PASSWORD_HINT}
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="confirm-new-password"
                    className="block text-xs font-medium text-[#5A635C] dark:text-[#929B94]"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="confirm-new-password"
                    type="password"
                    required
                    minLength={8}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3.5 py-2.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                </div>
              </>
            )}

            {mode === 'signup' && (
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                By creating an account you agree to the{' '}
                <a className="underline" href="/terms" target="_blank" rel="noopener">Terms of Service</a> and{' '}
                <a className="underline" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl bg-[#B7F36B] py-2.5 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : mode === 'forgot'
                ? 'Send Reset Code'
                : 'Update Password'}
            </button>

            {mode === 'reset' && (
              <div className="flex justify-end text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('forgot');
                  }}
                  className="font-medium text-[#111412] hover:underline dark:text-[#B7F36B]"
                >
                  Resend code
                </button>
              </div>
            )}
          </form>

          {(mode === 'forgot' || mode === 'reset') && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-center text-xs font-medium text-[#5A635C] dark:text-[#929B94] hover:underline"
            >
              Return to Sign In
            </button>
          )}

          <div className="space-y-3 border-t border-black/8 dark:border-white/8 pt-4">
            <button
              type="button"
              onClick={() => {
                if (integrations.googleAuthConfigured) {
                  window.location.assign('/api/auth/google');
                } else {
                  setInfoMessage(
                    'Google Sign-In is not available yet. Use email and password.'
                  );
                }
              }}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-black/10 dark:border-white/10 py-2 text-xs font-medium text-[#5A635C] dark:text-[#929B94] hover:bg-black/5 dark:hover:bg-white/5 transition"
            >
              <Info className="h-3.5 w-3.5" />
              <span>
                {integrations.googleAuthConfigured ? 'Continue with Google' : 'Google Sign-In (Not Available Yet)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
