import { useEffect, useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, setMemoryUserToken, type ApiError } from '../../utils/api';
import { passwordProblem } from '../../utils/password';
import { PasswordBarbell } from '../auth/PasswordBarbell';
import { ModalSheet } from '../ModalSheet';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const BTN = 'inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/12 px-4 text-xs font-semibold hover:bg-black/5 disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/5';
const FIELD = 'mt-1 w-full min-h-[44px] rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15';
type Key = 'currentPassword' | 'newPassword' | 'confirmNewPassword';
const FIELDS: Array<[Key, string, string]> = [['currentPassword', 'Current password', 'current-password'], ['newPassword', 'New password', 'new-password'], ['confirmNewPassword', 'Repeat the new password', 'new-password']];

function ChangePassword({ onClose }: { onClose: () => void }) {
  const { notify } = useApp();
  const [v, setV] = useState<Record<Key, string>>({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const weak = passwordProblem(v.newPassword);
    if (!v.currentPassword) return setErr({ field: 'currentPassword', message: 'Enter your current password.' });
    if (weak) return setErr({ field: 'newPassword', message: weak });
    if (v.newPassword !== v.confirmNewPassword) return setErr({ field: 'confirmNewPassword', message: 'Passwords do not match.' });
    setBusy(true); setErr(null);
    try {
      const r = await apiRequest<{ token: string }>('/api/account/password', { method: 'POST', body: JSON.stringify(v) });
      setMemoryUserToken(r.token);
      notify('Password changed. Other devices were signed out.', 'success');
      onClose();
    } catch (x) { const a = x as ApiError; setErr({ field: a.data?.field as string | undefined, message: a.message }); }
    finally { setBusy(false); }
  };
  return (
    <ModalSheet title="Change password" description="You stay signed in here. Every other device is signed out." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {FIELDS.map(([k, label, ac]) => (
          <div key={k}>
            <label htmlFor={`cp-${k}`} className="text-xs font-semibold">{label}</label>
            <input id={`cp-${k}`} type="password" autoComplete={ac} data-autofocus={k === 'currentPassword' || undefined} value={v[k]} aria-invalid={err?.field === k || undefined} aria-describedby={err?.field === k ? 'cp-err' : undefined} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setErr(null); }} className={`${FIELD} ${err?.field === k ? '!border-red-500' : ''}`} />
            {k === 'newPassword' && <div className="mt-2"><PasswordBarbell themed value={v.newPassword} /></div>}
          </div>
        ))}
        {err && <p id="cp-err" role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{err.message}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={BTN}>Cancel</button><button type="submit" disabled={busy} className="min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] disabled:opacity-60">{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </ModalSheet>
  );
}

export function SecurityPanel() {
  const { notify } = useApp();
  const [info, setInfo] = useState<{ hasPassword: boolean; google: boolean } | null>(null);
  const [open, setOpen] = useState<'password' | 'others' | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { apiRequest<{ hasPassword: boolean; google: boolean }>('/api/account/security').then(setInfo).catch(() => setInfo(null)); }, []);
  const signOutOthers = async () => {
    setBusy(true);
    try { setMemoryUserToken((await apiRequest<{ token: string }>('/api/account/sign-out-others', { method: 'POST' })).token); notify('Your other devices were signed out.', 'success'); setOpen(null); }
    catch (e) { notify(e instanceof Error ? e.message : 'Could not sign out your other devices.', 'error'); }
    finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="sec-h" className="border-b border-black/8 pb-4 dark:border-white/8">
      <h3 id="sec-h" className="font-display text-base font-bold">Sign-in and security</h3>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className={`text-sm ${MUTED}`}>{!info ? 'Password and signed-in devices' : info.hasPassword ? (info.google ? 'You sign in with your password or Google.' : 'You sign in with your email and password.') : 'You sign in with Google. To add a password, sign out and use “Forgot password?”.'}</p>
        <div className="flex flex-wrap gap-2">
          {info?.hasPassword && <button type="button" onClick={() => setOpen('password')} className={BTN}><KeyRound className="h-4 w-4" aria-hidden="true" />Change password</button>}
          <button type="button" onClick={() => setOpen('others')} className={BTN}><LogOut className="h-4 w-4" aria-hidden="true" />Sign out other devices</button>
        </div>
      </div>
      {open === 'password' && <ChangePassword onClose={() => setOpen(null)} />}
      {open === 'others' && (
        <ModalSheet title="Sign out other devices?" description="Everywhere except here. You will need to sign in again on each of them." onClose={() => setOpen(null)}>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setOpen(null)} className={BTN}>Cancel</button><button type="button" disabled={busy} onClick={() => void signOutOthers()} className="min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] disabled:opacity-60">{busy ? 'Signing out…' : 'Sign them out'}</button></div>
        </ModalSheet>
      )}
    </section>
  );
}
