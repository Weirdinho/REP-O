import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Search, ShieldCheck, X } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { XP_SOURCE_LABEL } from '../../utils/xp';

interface Row { id: string; userId: string; userName: string | null; userEmail: string | null; amount: number; type: 'award' | 'adjustment' | 'reversal'; source: string; reason: string; key: string; reference: { kind: string; id: string } | null; status: 'posted' | 'reversed'; date: string; at: string; operator?: string; adminRole?: string; flags: string[] }
interface Page { rows: Row[]; page: number; pages: number; total: number }
interface Progression { user: { id: string; name: string; email: string }; totalXp: number; level: { level: number; title: string; nextLevelXp: number }; badges: Array<{ id: string; name: string; xp: number; unlockedAt: string }>; challengeRewards: Array<{ challengeId: string; completedAt: string }>; adjustments: Row[]; bySource: Array<{ source: string; xp: number; count: number }> }
interface Suspicious { thresholds: { highDayXp: number }; highDays: Array<{ userId: string; userName: string | null; userEmail: string | null; date: string; xp: number; entries: number }>; repeatAdjustments: Array<{ userId: string; userName: string | null; userEmail: string | null; count: number; net: number }>; duplicateLike: Array<{ userId: string; userName: string | null; source: string; date: string; amount: number; count: number }> }
interface AuditPage { rows: Array<{ id: string; action: string; userId: string; amount: number; reason: string; operator: string; adminRole: string; totalBefore: number; totalAfter: number; at: string }>; page: number; pages: number; total: number }

const FLAG_LABEL: Record<string, string> = { adjustment: 'Manual', reversal: 'Reversal', reversed: 'Reversed', 'large-adjustment': 'Large adjustment', 'repeat-adjustments': 'Repeated adjustments', 'high-day': 'High XP day', 'duplicate-like': 'Possible duplicate' };
const SOURCES = ['workout', 'cardio', 'pr', 'consistency', 'challenge', 'badge', 'nutrition', 'mobility', 'duel', 'adjustment'];
const label = (s: string) => (XP_SOURCE_LABEL as Record<string, string>)[s] ?? s;
const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const INPUT = 'min-h-[40px] rounded-xl border border-white/10 bg-[#0B0D0C] px-3 text-xs text-[#F4F6F2] placeholder:text-[#929B94] focus-visible:outline-2 focus-visible:outline-[#B7F36B]';
const BTN = 'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-white/10 px-3.5 text-xs font-semibold text-[#F4F6F2] hover:bg-white/5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#B7F36B]';
const BTN_P = 'inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C] hover:brightness-95 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-white';
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const get = <T,>(url: string) => apiRequest<T>(url, { adminAuth: true });
const post = <T,>(url: string, body: unknown) => apiRequest<T>(url, { method: 'POST', adminAuth: true, body: JSON.stringify(body) });

const Flags: React.FC<{ flags: string[] }> = ({ flags }) => (
  <span className="flex flex-wrap gap-1">
    {flags.map((f) => (
      <span key={f} className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${['high-day', 'duplicate-like', 'large-adjustment', 'repeat-adjustments'].includes(f) ? 'border-amber-400/50 text-amber-300' : 'border-white/15 text-[#929B94]'}`}>{FLAG_LABEL[f] ?? f}</span>
    ))}
  </span>
);

const Pager: React.FC<{ page: number; pages: number; total: number; onPage: (n: number) => void }> = ({ page, pages, total, onPage }) => (
  <div className="flex items-center justify-between gap-2 text-xs text-[#929B94]">
    <span role="status">{total.toLocaleString()} {total === 1 ? 'entry' : 'entries'} · page {page} of {pages}</span>
    <span className="flex gap-2">
      <button type="button" className={BTN} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
      <button type="button" className={BTN} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
    </span>
  </div>
);

/** Adjust or reverse: reason, operator name and an explicit confirmation are mandatory; the request id makes a double click harmless. */
const ChangeForm: React.FC<{ userId: string; reverse?: Row; onDone: () => void; onCancel: () => void }> = ({ userId, reverse, onDone, onCancel }) => {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [operator, setOperator] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useMemo(() => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40).padEnd(8, 'x'), []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (reverse) await post(`/api/admin/xp/${encodeURIComponent(reverse.id)}/reverse`, { reason, operator, confirm });
      else await post('/api/admin/xp/adjust', { userId, amount: Number(amount), reason, operator, confirm, requestId });
      onDone();
    } catch (err) { setError(errText(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4">
      <p className="flex items-center gap-2 text-xs font-semibold text-amber-300"><AlertTriangle className="h-4 w-4" aria-hidden="true" />{reverse ? `Reverse ${reverse.amount} XP (${label(reverse.source)}, ${reverse.date})` : 'Manual XP adjustment'}</p>
      <p className="text-[11px] text-[#929B94]">This adds a new ledger row and an audit entry. Nothing existing is edited. The reason is recorded and shown to the person.</p>
      {!reverse && (
        <label className="block text-[11px] text-[#929B94]">XP to add (negative to remove, at most 500)
          <input className={`${INPUT} mt-1 block w-full`} type="number" step="1" min={-500} max={500} value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>
      )}
      <label className="block text-[11px] text-[#929B94]">Reason (10 to 300 characters)
        <textarea className={`${INPUT} mt-1 block w-full py-2`} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} required />
      </label>
      <label className="block text-[11px] text-[#929B94]">Your name (recorded as the person responsible)
        <input className={`${INPUT} mt-1 block w-full`} maxLength={60} value={operator} onChange={(e) => setOperator(e.target.value)} required />
      </label>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I have checked this is the right person and amount.</label>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className={BTN_P} disabled={busy || !confirm}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} {reverse ? 'Reverse XP' : 'Apply adjustment'}</button>
        <button type="button" className={BTN} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
};

const UserPanel: React.FC<{ userId: string; onClose: () => void; onChanged: () => void }> = ({ userId, onClose, onChanged }) => {
  const [data, setData] = useState<Progression | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const load = useCallback(() => { setError(null); get<Progression>(`/api/admin/xp/users/${encodeURIComponent(userId)}`).then(setData).catch((e) => setError(errText(e))); }, [userId]);
  useEffect(load, [load]);
  return (
    <aside className="space-y-4 rounded-2xl border border-white/10 bg-[#101311] p-4" aria-label="Person's progression">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="truncate font-display text-base font-bold">{data?.user.name ?? 'Loading…'}</h3><p className="truncate text-[11px] text-[#929B94]">{data?.user.email}</p></div>
        <button type="button" className={BTN} onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
      </div>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {!data && !error && <Loader2 className="h-5 w-5 animate-spin text-[#B7F36B]" />}
      {data && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['XP balance', data.totalXp.toLocaleString()], ['Level', `${data.level.level} · ${data.level.title}`], ['Badges', String(data.badges.length)]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-white/10 p-2"><p className="text-[10px] text-[#929B94]">{k}</p><p className="text-sm font-bold">{v}</p></div>
            ))}
          </div>
          <div><h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#929B94]">XP by source</h4>
            <ul className="space-y-0.5 text-xs">{data.bySource.map((s) => <li key={s.source} className="flex justify-between"><span>{label(s.source)} <span className="text-[#929B94]">×{s.count}</span></span><span className="font-mono-tabular">{s.xp.toLocaleString()}</span></li>)}</ul></div>
          <div><h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#929B94]">Badge unlocks</h4>
            {data.badges.length === 0 ? <p className="text-xs text-[#929B94]">None yet.</p> : <ul className="max-h-40 space-y-0.5 overflow-auto text-xs">{data.badges.map((b) => <li key={b.id} className="flex justify-between gap-2"><span className="truncate">{b.name}</span><span className="shrink-0 text-[#929B94]">+{b.xp} XP · {new Date(b.unlockedAt).toLocaleDateString()}</span></li>)}</ul>}</div>
          <div><h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#929B94]">Challenges completed</h4>
            {data.challengeRewards.length === 0 ? <p className="text-xs text-[#929B94]">None yet.</p> : <ul className="max-h-28 space-y-0.5 overflow-auto text-xs">{data.challengeRewards.map((c) => <li key={c.challengeId} className="flex justify-between gap-2"><span className="truncate font-mono-tabular">{c.challengeId}</span><span className="shrink-0 text-[#929B94]">{new Date(c.completedAt).toLocaleDateString()}</span></li>)}</ul>}</div>
          {data.adjustments.length > 0 && <div><h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#929B94]">Recent adjustments</h4>
            <ul className="space-y-1 text-xs">{data.adjustments.slice(0, 5).map((a) => <li key={a.id}><b className={a.amount < 0 ? 'text-red-300' : 'text-[#B7F36B]'}>{a.amount > 0 ? '+' : ''}{a.amount}</b> · {a.reason} <span className="text-[#929B94]">— {a.operator}, {fmt(a.at)}</span></li>)}</ul></div>}
          {adjusting ? <ChangeForm userId={userId} onDone={() => { setAdjusting(false); load(); onChanged(); }} onCancel={() => setAdjusting(false)} /> : <button type="button" className={BTN} onClick={() => setAdjusting(true)}><ShieldCheck className="h-4 w-4" /> Manual adjustment…</button>}
        </>
      )}
    </aside>
  );
};

export const AdminXpLedger: React.FC = () => {
  const [view, setView] = useState<'ledger' | 'suspicious' | 'audit'>('ledger');
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [source, setSource] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [sus, setSus] = useState<Suspicious | null>(null);
  const [audit, setAudit] = useState<AuditPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [reversing, setReversing] = useState<Row | null>(null);

  const params = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), limit: '25' });
    if (q.trim()) p.set('q', q.trim());
    if (type) p.set('type', type);
    if (source) p.set('source', source);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (flagged) p.set('flagged', '1');
    return p.toString();
  }, [q, type, source, from, to, flagged, page]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    const req = view === 'ledger' ? get<Page>(`/api/admin/xp/ledger?${params}`).then(setData) : view === 'suspicious' ? get<Suspicious>('/api/admin/xp/suspicious').then(setSus) : get<AuditPage>(`/api/admin/xp/audit?page=${page}`).then(setAudit);
    req.catch((e) => setError(errText(e))).finally(() => setLoading(false));
  }, [view, params, page]);
  useEffect(() => { const t = window.setTimeout(load, q ? 250 : 0); return () => window.clearTimeout(t); }, [load, q]);

  const setFilter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  return (
    <div className="space-y-4">
      <div><h1 className="font-display text-xl font-bold">XP ledger</h1><p className="text-xs text-[#929B94]">Every XP change as an append-only row. Balances are the sum of these rows. Corrections are new rows, never edits.</p></div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Ledger views">
        {(['ledger', 'suspicious', 'audit'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setView(v); setPage(1); }} className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold ${view === v ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-white/10 text-[#929B94] hover:bg-white/5'}`}>{v === 'ledger' ? 'Transactions' : v === 'suspicious' ? 'Needs review' : 'Audit trail'}</button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/5 p-3 text-xs text-red-300">{error} <button type="button" className="underline" onClick={load}>Retry</button></p>}

      {view === 'ledger' && (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <label className="relative lg:col-span-2"><span className="sr-only">Search by name, email or user id</span><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#929B94]" aria-hidden="true" /><input className={`${INPUT} w-full pl-9`} placeholder="Name, email or user id" value={q} onChange={(e) => setFilter(setQ)(e.target.value)} /></label>
            <select aria-label="Transaction type" className={INPUT} value={type} onChange={(e) => setFilter(setType)(e.target.value)}><option value="">All types</option><option value="award">Awards</option><option value="adjustment">Adjustments</option><option value="reversal">Reversals</option></select>
            <select aria-label="Activity" className={INPUT} value={source} onChange={(e) => setFilter(setSource)(e.target.value)}><option value="">All activity</option>{SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
            <input aria-label="From date" type="date" className={INPUT} value={from} onChange={(e) => setFilter(setFrom)(e.target.value)} />
            <input aria-label="To date" type="date" className={INPUT} value={to} onChange={(e) => setFilter(setTo)(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={flagged} onChange={(e) => setFilter(setFlagged)(e.target.checked)} /> Only rows with a review flag (on this page)</label>
          <div className={`grid grid-cols-1 gap-4 ${userId ? 'xl:grid-cols-[1fr_380px]' : ''}`}>
            <div className="min-w-0 space-y-3">
              {loading && !data ? <Loader2 className="h-5 w-5 animate-spin text-[#B7F36B]" /> : data && data.rows.length === 0 ? <p className="rounded-2xl border border-white/10 p-6 text-center text-xs text-[#929B94]">No transactions match these filters.</p> : (
                <ul className="space-y-2">
                  {data?.rows.map((r) => (
                    <li key={r.id} className={`rounded-2xl border bg-[#101311] p-3 ${r.status === 'reversed' ? 'border-white/5 opacity-70' : 'border-white/10'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <button type="button" className="min-w-0 text-left" onClick={() => setUserId(r.userId)}>
                          <span className="block truncate text-xs font-semibold hover:underline">{r.userName ?? 'Unknown user'} <span className="font-normal text-[#929B94]">{r.userEmail}</span></span>
                          <span className="block text-[11px] text-[#929B94]">{label(r.source)} · {r.type} · {r.status}{r.date ? ` · ${r.date}` : ''}</span>
                        </button>
                        <span className={`font-mono-tabular text-base font-bold ${r.amount < 0 ? 'text-red-300' : 'text-[#B7F36B]'}`}>{r.amount > 0 ? '+' : ''}{r.amount} XP</span>
                      </div>
                      <p className="mt-1 text-xs">{r.reason || '—'}</p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[#929B94]">{fmt(r.at)}{r.reference ? ` · ${r.reference.kind}: ${r.reference.id.slice(0, 40)}` : ''}{r.operator ? ` · by ${r.operator}` : ''}</span>
                        <span className="flex items-center gap-2"><Flags flags={r.flags} />
                          {r.type === 'award' && r.status === 'posted' && <button type="button" className="text-[11px] font-semibold text-amber-300 underline" onClick={() => { setReversing(r); setUserId(r.userId); }}>Reverse…</button>}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {data && <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
            </div>
            {userId && (
              <div className="space-y-3">
                {reversing && <ChangeForm userId={userId} reverse={reversing} onDone={() => { setReversing(null); load(); }} onCancel={() => setReversing(null)} />}
                <UserPanel userId={userId} onClose={() => { setUserId(null); setReversing(null); }} onChanged={load} />
              </div>
            )}
          </div>
        </>
      )}

      {view === 'suspicious' && (loading && !sus ? <Loader2 className="h-5 w-5 animate-spin text-[#B7F36B]" /> : sus && (
        <div className="space-y-5 text-xs">
          <p className="text-[#929B94]">These are prompts to look, not verdicts. Nothing here changes anyone's XP.</p>
          <section><h2 className="mb-2 font-semibold">Days with {sus.thresholds.highDayXp}+ XP from activity</h2>
            {sus.highDays.length === 0 ? <p className="text-[#929B94]">None.</p> : <ul className="space-y-1">{sus.highDays.map((h) => <li key={h.userId + h.date}><button type="button" className="underline" onClick={() => { setView('ledger'); setQ(h.userEmail ?? h.userId); setFrom(h.date); setTo(h.date); }}>{h.userName ?? h.userId}</button> · {h.date} · <b>{h.xp} XP</b> in {h.entries} entries</li>)}</ul>}</section>
          <section><h2 className="mb-2 font-semibold">Repeated manual adjustments (30 days)</h2>
            {sus.repeatAdjustments.length === 0 ? <p className="text-[#929B94]">None.</p> : <ul className="space-y-1">{sus.repeatAdjustments.map((h) => <li key={h.userId}>{h.userName ?? h.userId} · {h.count} adjustments · net {h.net > 0 ? '+' : ''}{h.net} XP</li>)}</ul>}</section>
          <section><h2 className="mb-2 font-semibold">Possible duplicate awards</h2>
            {sus.duplicateLike.length === 0 ? <p className="text-[#929B94]">None. The database refuses a second award for the same activity.</p> : <ul className="space-y-1">{sus.duplicateLike.map((h) => <li key={h.userId + h.date + h.source}>{h.userName ?? h.userId} · {label(h.source)} · {h.date} · {h.amount} XP ×{h.count}</li>)}</ul>}</section>
        </div>
      ))}

      {view === 'audit' && (loading && !audit ? <Loader2 className="h-5 w-5 animate-spin text-[#B7F36B]" /> : audit && (
        <div className="space-y-3">
          {audit.rows.length === 0 ? <p className="rounded-2xl border border-white/10 p-6 text-center text-xs text-[#929B94]">No administrator changes have been made.</p> : (
            <ul className="space-y-2">{audit.rows.map((a) => (
              <li key={a.id} className="rounded-2xl border border-white/10 bg-[#101311] p-3 text-xs">
                <div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{a.action === 'xp_reverse' ? 'Reversal' : 'Adjustment'} · <span className={a.amount < 0 ? 'text-red-300' : 'text-[#B7F36B]'}>{a.amount > 0 ? '+' : ''}{a.amount} XP</span></span><span className="text-[#929B94]">{fmt(a.at)}</span></div>
                <p className="mt-1">{a.reason}</p>
                <p className="mt-1 text-[11px] text-[#929B94]">By {a.operator} ({a.adminRole}) · user {a.userId} · balance {a.totalBefore} → {a.totalAfter}</p>
              </li>))}</ul>
          )}
          <Pager page={audit.page} pages={audit.pages} total={audit.total} onPage={setPage} />
        </div>
      ))}
    </div>
  );
};
