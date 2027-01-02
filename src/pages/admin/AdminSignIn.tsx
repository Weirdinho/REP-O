import React, { useState } from 'react';
import { Copy, KeyRound, Loader2, Shield } from 'lucide-react';
import { apiRequest, setMemoryAdminToken, type ApiError } from '../../utils/api';
import { BrandLogo } from '../../components/BrandLogo';

export interface AdminStatus { signedIn: boolean; allowed: boolean; authenticated: boolean; envConfigured: boolean; claimed: boolean; canClaim?: boolean }
type Role = 'admin' | 'content_manager';
type Answer =
  | { step: 'done'; token: string; recoveryCodes?: string[]; recoveryLeft?: number }
  | { step: 'code' }
  | { step: 'setup'; secret: string; link: string; setupToken: string };
type Step = { at: 'passcode' } | { at: 'code' } | { at: 'setup'; secret: string; link: string; setupToken: string } | { at: 'recovery'; codes: string[] };

const INPUT = 'w-full min-h-[44px] rounded-xl border border-white/12 bg-transparent px-3.5 text-sm focus:border-[#B7F36B] focus:outline-none';
const MAIN = 'inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C] disabled:opacity-60';
const QUIET = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 px-4 text-xs font-semibold text-[#F4F6F2] hover:bg-white/5';
const inFours = (s: string) => s.replace(/(.{4})(?=.)/g, '$1 ');
const post = (url: string, body: unknown) => apiRequest<Answer>(url, { method: 'POST', body: JSON.stringify(body) });

/** The way into the admin area: a REPWISE account with the role, the passcode, then a code from an authenticator app. The server decides every step. */
export const AdminSignIn: React.FC<{ status: AdminStatus; onDone: (note?: string) => Promise<void> }> = ({ status, onDone }) => {
  const [step, setStep] = useState<Step>({ at: 'passcode' });
  const [passcode, setPasscode] = useState('');
  const [role, setRole] = useState<Role>('admin');
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claim = Boolean(status.canClaim);

  const arrive = async (a: Answer) => {
    setCode('');
    if (a.step === 'code') return setStep({ at: 'code' });
    if (a.step === 'setup') return setStep({ at: 'setup', secret: a.secret, link: a.link, setupToken: a.setupToken });
    setMemoryAdminToken(a.token);
    setPasscode('');
    if (a.recoveryCodes) return setStep({ at: 'recovery', codes: a.recoveryCodes });
    await onDone(a.recoveryLeft !== undefined ? `Signed in with a recovery code. ${a.recoveryLeft} left.` : undefined);
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await arrive(
        step.at === 'setup' ? await post('/api/admin/second-step', { setupToken: step.setupToken, code })
          : claim && step.at === 'passcode' ? await post('/api/admin/claim', { passcode })
            : await post('/api/admin/login', { passcode, role, ...(step.at === 'code' ? { code } : {}) }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Please try again.');
      if ((err as ApiError).data?.restart) setStep({ at: 'passcode' });
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const title = !status.signedIn ? 'Sign in first' : !status.allowed ? 'No access' : step.at === 'passcode' ? (claim ? 'Choose the admin passcode' : 'Admin & Content Studio') : step.at === 'code' ? 'Your second step' : step.at === 'setup' ? 'Set up your second step' : 'Keep these codes';
  const line = !status.signedIn ? 'The admin area belongs to a REPWISE account. Sign in to yours, then open this page again.'
    : !status.allowed ? 'This account is not an administrator. Somebody who is can give it access under Users.'
      : step.at === 'passcode' ? (claim ? 'First-run setup: at least 12 characters.' : 'Enter the administrator passcode.')
        : step.at === 'code' ? 'Enter the 6-digit code from your authenticator app, or one of your recovery codes.'
          : step.at === 'setup' ? 'From now on a passcode alone is not enough. Add REPWISE to an authenticator app, then enter the code it shows.'
            : 'If you lose your phone, each of these opens the admin area once. They are not shown again.';

  return (
    <div className="flex min-h-[100dvh] flex-col justify-center bg-[#0B0D0C] px-4 py-10 text-[#F4F6F2]">
      <div className="mx-auto w-full max-w-md space-y-6">
        <BrandLogo />
        <div className="space-y-5 rounded-2xl border border-white/10 bg-[#151917] p-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B7F36B] text-[#0B0D0C]">{step.at === 'passcode' ? <Shield className="h-5 w-5" /> : <KeyRound className="h-5 w-5" />}</div>
            <div>
              <h1 className="font-display text-xl font-bold">{title}</h1>
              <p className="text-xs text-[#929B94]">{line}</p>
            </div>
          </div>
          {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">{error}</div>}

          {!status.signedIn || !status.allowed ? (
            <a href="/" className={MAIN}>{status.signedIn ? 'Back to REPWISE' : 'Go to sign in'}</a>
          ) : step.at === 'recovery' ? (
            <div className="space-y-4">
              <ul className="grid grid-cols-2 gap-2 font-mono-tabular text-sm" aria-label="Recovery codes">{step.codes.map((c) => <li key={c} className="rounded-lg border border-white/10 px-3 py-2 text-center">{c}</li>)}</ul>
              <button type="button" className={`${QUIET} w-full`} onClick={() => void navigator.clipboard?.writeText(step.codes.join('\n')).then(() => setSaved(true), () => undefined)}><Copy className="h-4 w-4" />Copy all</button>
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I keep them somewhere safe, not on this phone only.</label>
              <button type="button" className={MAIN} disabled={!saved} onClick={() => void onDone()}>Open the admin area</button>
            </div>
          ) : (
            <form onSubmit={send} className="space-y-4">
              {step.at === 'passcode' && !claim && (
                <div className="space-y-1.5" role="group" aria-label="Work as">
                  <span className="text-xs text-[#929B94]">Work as</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([['admin', 'Administrator'], ['content_manager', 'Content Manager']] as const).map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={role === id} onClick={() => setRole(id)} className={`min-h-[44px] rounded-xl text-xs font-semibold ${role === id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'border border-white/12 text-[#929B94]'}`}>{label}</button>
                    ))}
                  </div>
                </div>
              )}
              {step.at === 'passcode' && (
                <div className="space-y-1.5">
                  <label htmlFor="admin-passcode" className="text-xs text-[#929B94]">{claim ? 'New admin passcode' : 'Admin passcode'}</label>
                  <input id="admin-passcode" type="password" required minLength={claim ? 12 : undefined} autoComplete="off" value={passcode} onChange={(e) => setPasscode(e.target.value)} className={INPUT} />
                </div>
              )}
              {step.at === 'setup' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#929B94]">In the app choose “enter a setup key”, type this key and pick “time based”:</p>
                  <p className="select-all break-words rounded-xl border border-white/10 bg-[#0B0D0C] p-3 text-center font-mono-tabular text-sm tracking-wide" data-testid="setup-key">{inFours(step.secret)}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className={QUIET} onClick={() => void navigator.clipboard?.writeText(step.secret).catch(() => undefined)}><Copy className="h-4 w-4" />Copy key</button>
                    <a href={step.link} className={QUIET}>Open in the app</a>
                  </div>
                </div>
              )}
              {step.at !== 'passcode' && (
                <div className="space-y-1.5">
                  <label htmlFor="admin-code" className="text-xs text-[#929B94]">{step.at === 'setup' ? '6-digit code' : 'Code'}</label>
                  <input id="admin-code" type="text" required autoFocus inputMode={step.at === 'setup' ? 'numeric' : 'text'} autoComplete="one-time-code" maxLength={step.at === 'setup' ? 7 : 20} value={code} onChange={(e) => setCode(e.target.value)} className={`${INPUT} text-center font-mono-tabular text-lg tracking-[0.3em]`} />
                </div>
              )}
              <button type="submit" disabled={busy} className={MAIN}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{step.at === 'passcode' ? 'Continue' : 'Confirm'}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
