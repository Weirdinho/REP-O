import React, { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { ModalSheet } from '../ModalSheet';
import { apiRequest } from '../../utils/api';
import { DASHBOARD_WIDGETS, DEFAULT_LAYOUT, moveWidget, toggleWidget, type DashboardLayout } from '../../utils/dashboard';

const INFO = Object.fromEntries(DASHBOARD_WIDGETS.map((w) => [w.id, w]));

/** Choose which Home cards to show and in what order. Saved to the account, so web and phone match. */
export const CustomizeSheet: React.FC<{ layout: DashboardLayout; onClose: () => void; onSaved: (l: DashboardLayout) => void }> = ({ layout, onClose, onSaved }) => {
  const [draft, setDraft] = useState(layout);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved((await apiRequest<{ layout: DashboardLayout }>('/api/today/layout', { method: 'PUT', body: JSON.stringify(draft) })).layout);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
      setBusy(false);
    }
  };
  const arrow = 'inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-black/5 disabled:opacity-25 dark:hover:bg-white/10';
  return (
    <ModalSheet title="Customise Home" description="Today’s suggestion always stays on top." onClose={onClose}>
      <ul className="divide-y divide-black/8 dark:divide-white/8">
        {draft.order.map((id, i) => {
          const on = !draft.hidden.includes(id);
          return (
            <li key={id} className="flex items-center gap-1 py-1.5">
              <label className="flex min-h-[48px] min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input type="checkbox" checked={on} onChange={() => setDraft((d) => toggleWidget(d, id))} className="h-5 w-5 shrink-0 accent-[#B7F36B]" />
                <span className={on ? '' : 'opacity-55'}><span className="block text-sm font-semibold">{INFO[id].label}</span><span className="block text-xs text-[#5A635C] dark:text-[#929B94]">{INFO[id].hint}</span></span>
              </label>
              <button type="button" className={arrow} disabled={i === 0} onClick={() => setDraft((d) => moveWidget(d, id, -1))} aria-label={`Move ${INFO[id].label} up`}><ArrowUp className="h-4 w-4" /></button>
              <button type="button" className={arrow} disabled={i === draft.order.length - 1} onClick={() => setDraft((d) => moveWidget(d, id, 1))} aria-label={`Move ${INFO[id].label} down`}><ArrowDown className="h-4 w-4" /></button>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
      <div className="sticky bottom-0 mt-3 flex gap-2 bg-inherit pt-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="min-h-[48px] flex-1 rounded-xl bg-[#B7F36B] text-sm font-bold text-[#0B0D0C] disabled:opacity-60">{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" disabled={busy} onClick={() => setDraft(DEFAULT_LAYOUT)} className="min-h-[48px] rounded-xl bg-black/5 px-4 text-sm font-semibold dark:bg-white/[0.07]">Reset</button>
      </div>
    </ModalSheet>
  );
};
