import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Download, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ModalSheet } from './ModalSheet';
import { apiRequest, downloadApiFile } from '../utils/api';
import { getConsent, isTelemetryConfigured, setConsent, subscribeTelemetry } from '../utils/telemetry/web';

interface DeletionReport {
  status: 'completed';
  deleted: Record<string, number>;
  retained: { payments: number; reason: string; retainUntil: string | null };
}

const CSV: Array<{ id: string; label: string }> = [
  { id: 'workouts', label: 'Workouts (CSV)' },
  { id: 'nutrition', label: 'Nutrition (CSV)' },
  { id: 'measurements', label: 'Measurements (CSV)' },
  { id: 'cardio', label: 'Cardio (CSV)' },
];

const btn = 'inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-black/12 px-3.5 text-xs font-semibold hover:bg-black/5 dark:border-white/12 dark:hover:bg-white/5 disabled:opacity-60';

/** Settings section: legal links, data export and permanent account deletion. */
export const DataPrivacyPanel: React.FC = () => {
  const { user, notify, logout } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const consent = useSyncExternalStore(subscribeTelemetry, getConsent, () => null);
  const telemetryOn = useSyncExternalStore(subscribeTelemetry, isTelemetryConfigured, () => false);

  const download = async (url: string, name: string, key: string) => {
    setBusy(key);
    try {
      await downloadApiFile(url, name);
      notify('Your download has started.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Download failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4 border-b border-black/8 pb-4 dark:border-white/8">
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B7F36B]" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold">Privacy and data</p>
          <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
            Download a copy of your data or delete your account. Read the{' '}
            <a className="underline" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> and{' '}
            <a className="underline" href="/terms" target="_blank" rel="noopener">Terms of Service</a>.
          </p>
        </div>
      </div>

      {telemetryOn && (
        <label className="flex cursor-pointer items-start gap-3 text-xs">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[#B7F36B]"
            checked={consent === 'granted'}
            onChange={(e) => {
              setConsent(e.target.checked);
              notify(e.target.checked ? 'Thanks. Usage analytics and error reports are on.' : 'Usage analytics and error reports are off.', 'info');
            }}
          />
          <span>
            <span className="font-semibold">Share usage analytics and error reports</span>
            <span className="block text-[#5A635C] dark:text-[#929B94]">
              Which features are used and when something breaks. Never workout notes, food entries, measurements, messages or payment details.
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Export your data">
        <button type="button" className={btn} disabled={busy !== null} onClick={() => download('/api/account/export?format=json', 'repwise-export.json', 'json')}>
          <Download className="h-4 w-4" aria-hidden="true" /> {busy === 'json' ? 'Preparing…' : 'All my data (JSON)'}
        </button>
        {CSV.map((c) => (
          <button key={c.id} type="button" className={btn} disabled={busy !== null} onClick={() => download(`/api/account/export?format=csv&dataset=${c.id}`, `repwise-${c.id}.csv`, c.id)}>
            <Download className="h-4 w-4" aria-hidden="true" /> {busy === c.id ? 'Preparing…' : c.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/25 p-3">
        <div>
          <p className="text-sm font-semibold text-red-400">Delete account</p>
          <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Permanently removes your account and training, nutrition and profile data.</p>
        </div>
        <button type="button" className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-red-500/40 px-3.5 text-xs font-semibold text-red-400 hover:bg-red-500/10" onClick={() => setShowDelete(true)}>
          <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete my account
        </button>
      </div>

      {showDelete && user && <DeleteAccountModal email={user.email} onClose={() => setShowDelete(false)} onDeleted={logout} />}
    </div>
  );
};

const DeleteAccountModal: React.FC<{ email: string; onClose: () => void; onDeleted: () => Promise<void> | void }> = ({ email, onClose, onDeleted }) => {
  const [method, setMethod] = useState<'password' | 'email_code' | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<DeletionReport | null>(null);

  useEffect(() => {
    apiRequest<{ method: 'password' | 'email_code' }>('/api/account/delete/info').then((r) => setMethod(r.method)).catch((e) => setError(e.message));
  }, []);

  const sendCode = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await apiRequest<{ previewCode?: string }>('/api/account/delete/code', { method: 'POST', body: '{}' });
      setCodeSent(true);
      setPreview(r.previewCode ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the code.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await apiRequest<DeletionReport>('/api/account/delete', { method: 'POST', body: JSON.stringify({ confirm, password, code }) });
      // The server already ended every session; clear anything kept on this device too.
      try {
        Object.keys(localStorage).filter((k) => k.startsWith('repwise') && k !== 'repwise_theme').forEach((k) => localStorage.removeItem(k));
      } catch {
        // storage unavailable
      }
      setReport(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deletion failed. Nothing was changed if you see this message; please try again.');
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full min-h-[44px] rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15';

  if (report) {
    return (
      <ModalSheet title="Account deleted" onClose={() => void onDeleted()}>
        <div className="space-y-3 text-sm">
          <p>Your REPWISE account and its data have been deleted, and you have been signed out everywhere.</p>
          {report.retained.payments > 0 && (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
              {report.retained.reason} {report.retained.retainUntil && `They are kept until about ${report.retained.retainUntil}.`}
            </p>
          )}
          <button type="button" data-autofocus className="min-h-[44px] w-full rounded-xl bg-[#B7F36B] text-sm font-semibold text-[#0B0D0C]" onClick={() => void onDeleted()}>Done</button>
        </div>
      </ModalSheet>
    );
  }

  return (
    <ModalSheet title="Delete your account?" description="This is permanent and cannot be undone." onClose={onClose}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <p>This permanently deletes {email} and:</p>
        <ul className="list-disc space-y-1 pl-5 text-xs text-[#5A635C] dark:text-[#929B94]">
          <li>workouts, plans, personal records and readiness check-ins</li>
          <li>nutrition logs, measurements and cardio sessions</li>
          <li>AI Coach conversations, favourites, badges and notifications</li>
          <li>your community profile, friends and challenge entries</li>
        </ul>
        <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
          Payment records stay without your name for accounting purposes. An active Pro period ends with the account and is not refunded automatically. Download your data first if you want a copy.
        </p>

        {method === 'password' && (
          <label className="block text-xs font-semibold">Your password
            <input data-autofocus type="password" autoComplete="current-password" className={`${field} mt-1`} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
        )}
        {method === 'email_code' && (
          <div className="space-y-2">
            {!codeSent ? (
              <button type="button" data-autofocus disabled={busy} onClick={sendCode} className="min-h-[44px] w-full rounded-xl border border-black/15 text-xs font-semibold dark:border-white/15">Email me a confirmation code</button>
            ) : (
              <label className="block text-xs font-semibold">Code sent to {email}
                <input data-autofocus inputMode="numeric" autoComplete="one-time-code" className={`${field} mt-1`} value={code} onChange={(e) => setCode(e.target.value)} required />
                {preview && <span className="mt-1 block font-normal text-[#5A635C] dark:text-[#929B94]">Development mode, no mail service: your code is {preview}</span>}
              </label>
            )}
          </div>
        )}

        <label className="block text-xs font-semibold">Type DELETE to confirm
          <input className={`${field} mt-1`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" autoComplete="off" required />
        </label>

        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}

        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={onClose} className="min-h-[44px] flex-1 rounded-xl border border-black/15 text-xs font-semibold dark:border-white/15">Keep my account</button>
          <button type="submit" disabled={busy || confirm !== 'DELETE' || method === null || (method === 'email_code' && !code) || (method === 'password' && !password)} className="min-h-[44px] flex-1 rounded-xl bg-red-500 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? 'Deleting…' : 'Delete permanently'}
          </button>
        </div>
      </form>
    </ModalSheet>
  );
};
