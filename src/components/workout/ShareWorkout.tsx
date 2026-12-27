import { useState } from 'react';
import { apiRequest } from '../../utils/api';

/** Opt-in public link to this one workout. Creating a new link replaces the old one; "Stop sharing" turns it off. */
export function ShareWorkout({ sessionId }: { sessionId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [showName, setShowName] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await apiRequest<{ url: string; path: string }>(`/api/workouts/${encodeURIComponent(sessionId)}/share`, { method: 'POST', body: JSON.stringify({ showName }) });
      const full = /^https?:/.test(r.url) ? r.url : `${window.location.origin}${r.path}`;
      setUrl(full);
      try {
        if (navigator.share) await navigator.share({ title: 'My REPWISE workout', url: full });
        else { await navigator.clipboard.writeText(full); setMsg('Link copied.'); }
      } catch { /* sharing was cancelled; the link stays visible below */ }
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not create the link.'); } finally { setBusy(false); }
  };
  const stop = async () => {
    setBusy(true);
    try { await apiRequest(`/api/workouts/${encodeURIComponent(sessionId)}/share`, { method: 'DELETE' }); setUrl(null); setMsg('Sharing stopped. The link no longer works.'); } catch (err) { setMsg(err instanceof Error ? err.message : 'Could not stop sharing.'); } finally { setBusy(false); }
  };
  return (
    <section aria-label="Share workout" className="space-y-2 rounded-xl border border-black/10 p-4 dark:border-white/10">
      <h3 className="text-sm font-semibold">Share this workout</h3>
      <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Anyone with the link can see the exercises, sets and weights. Notes, feedback and your email are never shown. The link expires after 30 days.</p>
      <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} /> Show my first name</label>
      {url && <input readOnly value={url} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} className="min-h-[44px] w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs dark:border-white/15" />}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void create()} className="min-h-[44px] flex-1 rounded-xl border border-black/15 px-4 text-sm font-semibold dark:border-white/15">{url ? 'Create a new link' : 'Create link'}</button>
        {url && <button type="button" disabled={busy} onClick={() => void stop()} className="min-h-[44px] rounded-xl border border-black/15 px-4 text-sm font-semibold dark:border-white/15">Stop sharing</button>}
      </div>
      {msg && <p className="text-xs" role="status">{msg}</p>}
    </section>
  );
}
