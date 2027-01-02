import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, TriangleAlert } from 'lucide-react';
import { apiRequest } from '../../utils/api';

const get = <T,>(url: string) => apiRequest<T>(url, { adminAuth: true });
const CARD = 'rounded-2xl border border-white/10 bg-[#151917] p-6';
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Could not be loaded.');

interface Check1 { id: string; label: string; ok: boolean; note: string }
/** What the server can see about its own protection. Only whether something is set, never what it is. */
export const SecurityStatus: React.FC = () => {
  const [data, setData] = useState<{ items: Check1[]; address: { ip: string; source: 'cloudflare' | 'proxy' } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { get<NonNullable<typeof data>>('/api/admin/security').then(setData, (e) => setError(messageOf(e))); }, []);
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="sec-h">
      <h2 id="sec-h" className="font-display text-lg font-bold">Security check</h2>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {!data && !error && <Loader2 className="h-5 w-5 animate-spin text-[#B7F36B]" />}
      {data && (
        <>
          <ul className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            {[...data.items].sort((a, b) => Number(a.ok) - Number(b.ok)).map((i) => (
              <li key={i.id} className={`flex gap-2.5 rounded-xl border p-3 ${i.ok ? 'border-white/10' : 'border-amber-400/40 bg-amber-400/5'}`}>
                {i.ok ? <Check className="h-4 w-4 shrink-0 text-[#B7F36B]" aria-label="Fine" /> : <TriangleAlert className="h-4 w-4 shrink-0 text-amber-300" aria-label="Needs attention" />}
                <span><b className="block">{i.label}</b><span className="text-[#929B94]">{i.note}</span></span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#929B94]">This server sees you at <b className="break-all text-[#F4F6F2]">{data.address.ip}</b>. That should be your own public address (search the web for “my IP” to compare). If it is not, limits on sign-ins treat different people as one.</p>
        </>
      )}
    </section>
  );
};

interface Action { id: string; action: string; by: string; role: string; target: { kind: string; id: string } | null; detail: Record<string, unknown> | null; reason: string | null; amount: number | null; at: string }
const WORDS: Record<string, string> = {
  admin_sign_in: 'Signed in', first_administrator: 'Became the first administrator', user_change: 'Changed an account', second_step_reset: 'Reset a second step', exercise_add: 'Added an exercise', exercise_delete: 'Deleted an exercise',
  project_save: 'Saved a project', project_publish: 'Published a project', project_delete: 'Deleted a project', settings_change: 'Changed settings', xp_adjust: 'Adjusted XP', xp_reverse: 'Reversed XP',
};
const show = (v: unknown): string => (v && typeof v === 'object' ? Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${show(x)}`).join(', ') : String(v));
/** What administrators did, newest first. Written by the server with every action; nothing here can be edited or removed. */
export const AdminActivity: React.FC = () => {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: Action[]; pages: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { let on = true; get<NonNullable<typeof data>>(`/api/admin/actions?page=${page}`).then((d) => on && setData(d), (e) => on && setError(messageOf(e))); return () => { on = false; }; }, [page]);
  return (
    <div className={`${CARD} space-y-4`}>
      <h1 className="font-display text-2xl font-bold">Administrator log</h1>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {!data && !error && <Loader2 className="h-5 w-5 animate-spin text-[#B7F36B]" />}
      {data && (
        <>
          {data.rows.length === 0 && <p className="text-xs text-[#929B94]">Nothing yet.</p>}
          <ul className="divide-y divide-white/8 text-xs">
            {data.rows.map((a) => (
              <li key={a.id} className="space-y-1 py-3">
                <div className="flex flex-wrap justify-between gap-2"><b>{WORDS[a.action] ?? a.action}{a.amount !== null ? ` (${a.amount > 0 ? '+' : ''}${a.amount})` : ''}</b><time dateTime={a.at} className="text-[#929B94]">{new Date(a.at).toLocaleString()}</time></div>
                <p className="break-words text-[#929B94]">By {a.by}{a.target ? ` · ${a.target.kind} ${a.target.id}` : ''}{a.reason ? ` · ${a.reason}` : ''}</p>
                {a.detail && <p className="break-words text-[#929B94]">{show(a.detail)}</p>}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between text-xs text-[#929B94]">
            <span role="status">{data.total} {data.total === 1 ? 'entry' : 'entries'} · page {page} of {data.pages}</span>
            <span className="flex gap-2">
              <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)} className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/12 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" aria-label="Next page" disabled={page >= data.pages} onClick={() => setPage(page + 1)} className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/12 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
            </span>
          </div>
        </>
      )}
    </div>
  );
};
