import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2, Lock, Mail, User as UserIcon } from 'lucide-react';
import { readPendingReel, useApp } from '../context/AppContext';
import { apiRequest, setMemoryUserToken } from '../utils/api';
import { BrandLogo } from '../components/BrandLogo';
import { AuthField } from '../components/auth/AuthField';
import { PasswordBarbell } from '../components/auth/PasswordBarbell';
import type { User } from '../types/repwise';
import { passwordProblem } from '../utils/password';
import { PHOTOS } from '../data/photos';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

export const AuthScreens: React.FC = () => {
  const { setView, setUser, refreshUserData, integrations, notify, authIntent, openPendingReel } = useApp();
  const [mode, setMode] = useState<AuthMode>(authIntent.mode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [submitCount, setSubmitCount] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  // After a failed submit, take people straight to the first field that needs attention.
  useEffect(() => {
    if (Object.keys(fieldErrors).length > 0) formRef.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
    // Only when a submit produced new errors, not when typing clears one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitCount]);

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
      const weak = passwordProblem(password, { email, name });
      if (weak) problems.password = weak;
      else if (confirmPassword !== password) problems.confirmPassword = 'Passwords do not match.';
    }
    if (mode === 'reset') {
      if (!/^\d{6}$/.test(resetCode.trim())) problems.resetCode = 'Enter the 6-digit code from your email.';
      const weakNew = passwordProblem(newPassword, { email });
      if (weakNew) problems.newPassword = weakNew;
      else if (confirmNewPassword !== newPassword) problems.confirmNewPassword = 'Passwords do not match.';
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return setSubmitCount((n) => n + 1);
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        const res = await apiRequest<{ user: User; token: string; trialUsed?: boolean }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: mail,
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
            : res.trialUsed ? 'Account created. This email address already had the free trial, so you start on Free.'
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
          body: JSON.stringify({ email: mail, code: resetCode.trim(), newPassword, confirmNewPassword }),
        });
        setInfoMessage(res.message);
        setPreviewResetCode(null);
        setNewPassword('');
        setConfirmNewPassword('');
        setMode('login');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication failed.';
      const status = (err as { status?: number }).status;
      const field = (err as { data?: { field?: string } }).data?.field;
      // Show the server's message next to the field it is about; anything else goes in the banner.
      if (field === 'email' || field === 'password') setFieldErrors({ [field]: message });
      else if (status === 409 && mode === 'signup') setFieldErrors({ email: message });
      else setError(message);
      setSubmitCount((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (m: AuthMode) => {
    setMode(m);
    window.scrollTo(0, 0); // each form opens at its top, also when the link was at the bottom of a scrolled page
    setError(null);
    setInfoMessage(null);
    setFieldErrors({});
    setShowPassword(false);
  };

  /** Wires a field to its state and clears its error as soon as the person starts fixing it. */
  const bind = (key: string, value: string, set: (v: string) => void) => ({
    value,
    onChange: (v: string) => {
      set(v);
      if (fieldErrors[key]) setFieldErrors(({ [key]: _fixed, ...rest }) => rest);
    },
    error: fieldErrors[key],
  });
  const reveal = { shown: showPassword, toggle: () => setShowPassword((v) => !v) };

  const copy: Record<AuthMode, { title: string; subtitle: string; action: string; busy: string }> = {
    login: { title: 'Welcome back.', subtitle: 'Sign in and pick up at your next set.', action: 'Sign in', busy: 'Signing in…' },
    signup: {
      title: 'Start your log.',
      subtitle: authIntent.startTrial
        ? 'Your free Pro trial starts as soon as you join.'
        : 'Free to join. Your training plan comes next.',
      action: 'Create account',
      busy: 'Creating account…',
    },
    forgot: { title: 'Reset your password.', subtitle: 'Enter your email and we will send a 6-digit code.', action: 'Send reset code', busy: 'Sending code…' },
    reset: { title: 'Check your email.', subtitle: 'Enter the code and choose a new password.', action: 'Update password', busy: 'Updating password…' },
  };
  const t = copy[mode];
  const isSignup = mode === 'signup';
  // Sign-up has more fields, so the photo gives up height to the form.
  const lead = isSignup || mode === 'reset' ? 'pt-[clamp(1.5rem,7dvh,4.5rem)]' : 'pt-[clamp(3rem,24dvh,15rem)]';
  const link = 'inline-flex min-h-[44px] items-center rounded-lg font-bold text-[#B7F36B] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#B7F36B]';

  /** Both photos stay mounted so changing screens cross-fades instead of popping. */
  const photos = (position: [string, string]) => (
    <>
      <img {...PHOTOS.rack} alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 motion-reduce:transition-none ${position[0]} ${isSignup ? 'opacity-0' : 'opacity-100'}`} />
      <img {...PHOTOS.dumbbells} alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 motion-reduce:transition-none ${position[1]} ${isSignup ? 'opacity-100' : 'opacity-0'}`} />
    </>
  );

  return (
    <div className="repwise-auth dark relative isolate min-h-[100dvh] overflow-clip bg-[#0B0D0C] text-[#F4F6F2] lg:grid lg:grid-cols-[1.15fr_1fr]">
      {/* Phone and tablet: the photo sits behind the top of the screen and fades into the form. */}
      <div aria-hidden="true" className={`absolute inset-x-0 top-0 -z-10 overflow-hidden transition-[height] duration-500 motion-reduce:transition-none lg:hidden ${isSignup || mode === 'reset' ? 'h-[34dvh]' : 'h-[52dvh]'}`}>
        {photos(['object-[58%_30%]', 'object-[50%_45%]'])}
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(11,13,12,0.55),rgba(11,13,12,0.1)_30%,rgba(11,13,12,0.75)_72%,#0B0D0C)]" />
        <div className={`absolute inset-0 bg-[#0B0D0C] transition-opacity duration-500 ${isSignup ? 'opacity-40' : 'opacity-0'}`} />
      </div>

      {/* Desktop: the photo is half the room. */}
      <aside aria-hidden="true" className="relative hidden overflow-hidden lg:sticky lg:top-0 lg:block lg:h-[100dvh]">
        {photos(['object-[55%_50%]', 'object-[45%_50%]'])}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(11,13,12,0.15)_55%,#0B0D0C),linear-gradient(to_top,rgba(11,13,12,0.85),transparent_45%)]" />
        <p className="absolute bottom-12 left-12 font-display text-[clamp(2.5rem,4vw,3.75rem)] font-extrabold leading-[0.98]">
          Every rep,
          <br />
          on record.
        </p>
      </aside>

      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col pl-[max(1.5rem,var(--sal))] pr-[max(1.5rem,var(--sar))] pb-[max(1rem,var(--sab))] pt-[max(0.75rem,var(--sat))] lg:py-8">
        <header className="flex min-h-11 items-center justify-between">
          {(mode !== 'login' || authIntent.from) && <button
            type="button"
            aria-label="Back"
            onClick={() => (mode === 'forgot' || mode === 'reset' || !authIntent.from ? switchMode('login') : setView(authIntent.from))}
            className="-ml-1 flex h-11 w-11 items-center justify-center rounded-full bg-[#0B0D0C]/55 backdrop-blur-md transition hover:bg-white/10 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>}
          <BrandLogo />
        </header>

        <main key={mode} className={`repwise-auth-in flex flex-1 flex-col ${lead} md:justify-center md:pt-6 ${isSignup ? '[--from:20px]' : '[--from:-20px]'}`}>
          <h1 className="font-display text-[clamp(2.25rem,10.5vw,2.9rem)] font-extrabold leading-none tracking-[-0.025em]">{t.title}</h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-[#C8CFC9]">{t.subtitle}</p>

          {error && (
            <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-2xl bg-[#3A1716] px-4 py-3 text-sm text-[#FFD0CC]">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && (
            <div role="status" className="mt-5 rounded-2xl bg-[#1D2915] px-4 py-3 text-sm text-[#DDF8B6]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{infoMessage}</span>
              </div>
              {previewResetCode && (
                <p className="mt-1 pl-[26px] font-mono-tabular text-xs">
                  Local preview verification code: <strong>{previewResetCode}</strong>
                </p>
              )}
            </div>
          )}

          <form ref={formRef} onSubmit={handleSubmit} noValidate className="mt-6 space-y-3.5">
            {isSignup && (
              <AuthField id="auth-name" label="Full name" icon={UserIcon} {...bind('name', name, setName)} autoComplete="name" autoCapitalize="words" enterKeyHint="next" />
            )}

            <AuthField
              id="auth-email"
              label="Email"
              icon={Mail}
              {...bind('email', email, setEmail)}
              type="email"
              inputMode="email"
              autoComplete={isSignup ? 'email' : 'username'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint={mode === 'forgot' ? 'send' : 'next'}
            />

            {(mode === 'login' || isSignup) && (
              <AuthField
                id="auth-password"
                label="Password"
                icon={Lock}
                {...bind('password', password, setPassword)}
                reveal={reveal}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                enterKeyHint={isSignup ? 'next' : 'go'}
              />
            )}
            {isSignup && <PasswordBarbell value={password} />}
            {isSignup && (
              <AuthField
                id="auth-confirm-password"
                label="Confirm password"
                icon={Lock}
                {...bind('confirmPassword', confirmPassword, setConfirmPassword)}
                reveal={reveal}
                hideToggle
                ok={confirmPassword.length > 0 && confirmPassword === password ? 'Passwords match' : undefined}
                autoComplete="new-password"
                enterKeyHint="go"
              />
            )}

            {mode === 'reset' && (
              <>
                <AuthField
                  id="reset-code"
                  label="6-digit code"
                  {...bind('resetCode', resetCode, (v) => setResetCode(v.replace(/\D/g, '')))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  enterKeyHint="next"
                  className="font-mono-tabular tracking-[0.35em]"
                />
                <AuthField id="new-password" label="New password" icon={Lock} {...bind('newPassword', newPassword, setNewPassword)} reveal={reveal} autoComplete="new-password" enterKeyHint="next" />
                <PasswordBarbell value={newPassword} />
                <AuthField
                  id="confirm-new-password"
                  label="Confirm new password"
                  icon={Lock}
                  {...bind('confirmNewPassword', confirmNewPassword, setConfirmNewPassword)}
                  reveal={reveal}
                  hideToggle
                  ok={confirmNewPassword.length > 0 && confirmNewPassword === newPassword ? 'Passwords match' : undefined}
                  autoComplete="new-password"
                  enterKeyHint="go"
                />
              </>
            )}

            {mode === 'login' && (
              <div className="!mt-1 flex justify-end">
                <button type="button" onClick={() => switchMode('forgot')} className={`${link} text-sm`}>
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
              className={`flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#B7F36B] text-[17px] font-bold text-[#0B0D0C] transition hover:bg-[#C6F98A] active:scale-[0.98] disabled:opacity-75 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${mode === 'login' ? '!mt-2' : '!mt-5'}`}
            >
              {submitting && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
              {submitting ? t.busy : t.action}
            </button>
          </form>

          {isSignup && (
            <p className="mt-3 text-center text-xs leading-relaxed text-[#A3ACA5]">
              By creating an account you agree to the{' '}
              <a className="underline underline-offset-2 hover:text-[#F4F6F2]" href="/terms" target="_blank" rel="noopener">Terms of Service</a> and{' '}
              <a className="underline underline-offset-2 hover:text-[#F4F6F2]" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
            </p>
          )}

          {(mode === 'login' || isSignup) && integrations.googleAuthConfigured && (
            <button
              type="button"
              onClick={() => window.location.assign('/api/auth/google')}
              className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-white/[0.08] text-[15px] font-semibold transition hover:bg-white/[0.13] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
            >
              Continue with Google
            </button>
          )}

          <p className="mt-auto flex flex-wrap items-center justify-center gap-x-1.5 pt-5 text-[15px] text-[#C8CFC9] md:mt-6 md:pt-0">
            {mode === 'login' && (
              <>New to REPWISE? <button type="button" onClick={() => switchMode('signup')} className={link}>Create an account</button></>
            )}
            {isSignup && (
              <>Already have an account? <button type="button" onClick={() => switchMode('login')} className={link}>Sign in</button></>
            )}
            {mode === 'reset' && <button type="button" onClick={() => switchMode('forgot')} className={`${link} mr-4`}>Resend code</button>}
            {(mode === 'forgot' || mode === 'reset') && <button type="button" onClick={() => switchMode('login')} className={link}>Back to sign in</button>}
          </p>
        </main>
      </div>
    </div>
  );
};
