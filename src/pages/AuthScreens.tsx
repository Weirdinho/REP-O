import React, { useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User as UserIcon } from 'lucide-react';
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
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    const problems: Record<string, string> = {};
    const mail = email.trim();
    if (!mail) problems.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) problems.email = 'That does not look like a valid email address.';
    if (mode === 'signup' && name.trim().length < 2) problems.name = 'Enter your name.';
    if (mode === 'login' && !password) problems.password = 'Enter your password.';
    if (mode === 'signup') {
      const weak = passwordProblem(password);
      if (weak) problems.password = weak;
    }
    if (mode === 'reset') {
      if (!/^\d{6}$/.test(resetCode.trim())) problems.resetCode = 'Enter the 6-digit code from your email.';
      const weakNew = passwordProblem(newPassword);
      if (weakNew) problems.newPassword = weakNew;
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        const res = await apiRequest<{ user: User; token: string }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: mail,
            password,
            confirmPassword: password,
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
          body: JSON.stringify({ email: mail, password }),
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
            body: JSON.stringify({ email: mail }),
          }
        );
        setInfoMessage(res.message);
        if (res.previewResetCode) setPreviewResetCode(res.previewResetCode);
        setMode('reset');
      } else if (mode === 'reset') {
        const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email: mail, code: resetCode.trim(), newPassword, confirmNewPassword: newPassword }),
        });
        setInfoMessage(res.message);
        setPreviewResetCode(null);
        setNewPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (m: AuthMode) => {
    setMode(m);
    setError(null);
    setFieldErrors({});
    setShowPassword(false);
  };

  const input =
    'w-full min-h-[52px] rounded-2xl border bg-white/[0.05] py-3 pl-11 pr-4 text-base text-[#F4F6F2] placeholder:text-[#6F7871] transition focus:bg-white/[0.08] focus:outline-none';
  const border = (key: string) => (fieldErrors[key] ? 'border-red-400/70 focus:border-red-400' : 'border-white/12 focus:border-[#B7F36B]');
  const errorText = (key: string) =>
    fieldErrors[key] ? (
      <p id={`err-${key}`} role="alert" className="text-xs text-red-300">
        {fieldErrors[key]}
      </p>
    ) : null;

  const titles: Record<AuthMode, [string, string]> = {
    login: ['Welcome back', 'Sign in to pick up where you left off.'],
    signup: ['Create your account', 'Just the basics now. You will personalise your plan next.'],
    forgot: ['Reset your password', 'Enter your email and we will send a 6-digit code.'],
    reset: ['Check your email', 'Enter the code and choose a new password.'],
  };

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((v) => !v)}
      aria-label={showPassword ? 'Hide password' : 'Show password'}
      aria-pressed={showPassword}
      className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#929B94] hover:text-[#F4F6F2] focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
    >
      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
    </button>
  );

  return (
    <div className="dark relative isolate min-h-[100dvh] overflow-clip bg-[#0B0D0C] text-[#F4F6F2]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-[-18%] h-[55dvh] w-[120vw] max-w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(183,243,107,0.16),transparent)]" />
      </div>
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => (mode === 'forgot' || mode === 'reset' ? switchMode('login') : setView(authIntent.from ?? 'appwelcome'))}
            className="-ml-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-[#B9C1BA] hover:text-[#F4F6F2] focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            <span>Back</span>
          </button>
          <BrandLogo />
        </div>

        {mode === 'signup' && (
          <div className="mt-3" role="group" aria-label="Sign-up progress: step 1 of 2">
            <div className="flex gap-1.5" aria-hidden="true">
              <span className="h-1 flex-1 rounded-full bg-[#B7F36B]" />
              <span className="h-1 flex-1 rounded-full bg-white/15" />
            </div>
            <p className="mt-1.5 text-[11px] font-medium text-[#929B94]">Step 1 of 2 · Account <span className="text-[#6F7871]">→ Personalise your plan</span></p>
          </div>
        )}

        <div key={mode} className="repwise-page-in flex flex-1 flex-col justify-center py-6 sm:py-10">
          <div className="space-y-1.5">
            <h1 className="font-display text-[1.9rem] font-bold leading-tight">{titles[mode][0]}</h1>
            <p className="text-sm text-[#B9C1BA]">{titles[mode][1]}</p>
          </div>

          {error && (
            <div role="alert" className="mt-5 rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          {infoMessage && (
            <div role="status" className="mt-5 space-y-1 rounded-2xl border border-[#B7F36B]/30 bg-[#B7F36B]/10 px-4 py-3 text-sm text-[#DDF8B6]">
              <div className="flex items-start gap-2 font-semibold">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{infoMessage}</span>
              </div>
              {previewResetCode && (
                <p className="font-mono-tabular text-xs">
                  Local preview verification code: <strong>{previewResetCode}</strong>
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#B9C1BA]">Name</label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" aria-hidden="true" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    aria-invalid={!!fieldErrors.name}
                    aria-describedby={fieldErrors.name ? 'err-name' : undefined}
                    className={`${input} ${border('name')}`}
                  />
                </div>
                {errorText('name')}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#B9C1BA]">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" aria-hidden="true" />
                <input
                  id="auth-email"
                  ref={emailRef}
                  type="email"
                  inputMode="email"
                  autoComplete={mode === 'signup' ? 'email' : 'username'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint={mode === 'forgot' ? 'send' : 'next'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-invalid={!!fieldErrors.email}
                  aria-describedby={fieldErrors.email ? 'err-email' : undefined}
                  className={`${input} ${border('email')}`}
                />
              </div>
              {errorText('email')}
            </div>

            {(mode === 'login' || mode === 'signup') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#B9C1BA]">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="min-h-[32px] text-xs font-semibold text-[#B7F36B] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" aria-hidden="true" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? PASSWORD_HINT : 'Your password'}
                    aria-invalid={!!fieldErrors.password}
                    aria-describedby={fieldErrors.password ? 'err-password' : undefined}
                    className={`${input} pr-14 ${border('password')}`}
                  />
                  {passwordToggle}
                </div>
                {errorText('password')}
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="reset-code" className="block text-xs font-medium text-[#B9C1BA]">6-digit code</label>
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    aria-invalid={!!fieldErrors.resetCode}
                    aria-describedby={fieldErrors.resetCode ? 'err-resetCode' : undefined}
                    className={`${input} pl-4 font-mono-tabular tracking-[0.3em] ${border('resetCode')}`}
                  />
                  {errorText('resetCode')}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="new-password" className="block text-xs font-medium text-[#B9C1BA]">New password</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" aria-hidden="true" />
                    <input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      autoCapitalize="none"
                      enterKeyHint="go"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={PASSWORD_HINT}
                      aria-invalid={!!fieldErrors.newPassword}
                      aria-describedby={fieldErrors.newPassword ? 'err-newPassword' : undefined}
                      className={`${input} pr-14 ${border('newPassword')}`}
                    />
                    {passwordToggle}
                  </div>
                  {errorText('newPassword')}
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-[#B7F36B] text-base font-bold text-[#0B0D0C] shadow-[0_10px_40px_-12px_rgba(183,243,107,0.55)] transition active:scale-[0.98] hover:brightness-95 disabled:opacity-70"
            >
              {submitting && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
              {submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : mode === 'signup'
                  ? 'Creating account…'
                  : 'Please wait…'
                : mode === 'login'
                ? 'Sign in'
                : mode === 'signup'
                ? 'Create account'
                : mode === 'forgot'
                ? 'Send reset code'
                : 'Update password'}
            </button>

            {mode === 'reset' && (
              <div className="flex justify-center">
                <button type="button" onClick={() => switchMode('forgot')} className="min-h-[40px] text-sm font-semibold text-[#B7F36B] hover:underline">
                  Resend code
                </button>
              </div>
            )}
          </form>

          {mode === 'signup' && (
            <p className="mt-4 text-center text-xs leading-relaxed text-[#929B94]">
              By creating an account you agree to the{' '}
              <a className="underline" href="/terms" target="_blank" rel="noopener">Terms</a> and{' '}
              <a className="underline" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
            </p>
          )}

          {(mode === 'login' || mode === 'signup') && integrations.googleAuthConfigured && (
            <div className="mt-5 space-y-4">
              <div className="flex items-center gap-3 text-xs text-[#6F7871]" aria-hidden="true">
                <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
              </div>
              <button
                type="button"
                onClick={() => window.location.assign('/api/auth/google')}
                className="flex min-h-[52px] w-full items-center justify-center rounded-2xl border border-white/15 bg-white/[0.04] text-sm font-semibold hover:border-[#B7F36B]/60"
              >
                Continue with Google
              </button>
            </div>
          )}

          <p className="mt-6 text-center text-sm text-[#B9C1BA]">
            {mode === 'login' && (
              <>New to REPWISE?{' '}<button type="button" onClick={() => switchMode('signup')} className="min-h-[40px] font-semibold text-[#B7F36B] hover:underline">Create an account</button></>
            )}
            {mode === 'signup' && (
              <>Already have an account?{' '}<button type="button" onClick={() => switchMode('login')} className="min-h-[40px] font-semibold text-[#B7F36B] hover:underline">Sign in</button></>
            )}
            {(mode === 'forgot' || mode === 'reset') && (
              <button type="button" onClick={() => switchMode('login')} className="min-h-[40px] font-semibold text-[#B7F36B] hover:underline">Back to sign in</button>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
