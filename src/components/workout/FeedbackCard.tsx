import { useState } from 'react';
import { apiRequest } from '../../utils/api';
import { EFFORT_OPTIONS, FEEDBACK_NOTE_MAX, PAIN_AREAS } from '../../utils/feedback';

/** "How did that feel?" after a saved workout. Optional, one tap to skip, stored privately and used only by the weekly review and AI Coach. */
export function FeedbackCard({ sessionId }: { sessionId: string }) {
  const [effort, setEffort] = useState<number | null>(null);
  const [pain, setPain] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'open' | 'saving' | 'saved' | 'skipped'>('open');
  const [error, setError] = useState<string | null>(null);

  if (state === 'skipped') return null;
  if (state === 'saved') {
    return <p className="text-xs text-[#5A635C] dark:text-[#929B94]" role="status">Thanks. This is used in your weekly review and AI Coach.</p>;
  }
  const save = async () => {
    if (effort === null) return;
    setState('saving');
    setError(null);
    try {
      await apiRequest(`/api/workouts/${encodeURIComponent(sessionId)}/feedback`, { method: 'PUT', body: JSON.stringify({ effort, painAreas: pain, note }) });
      setState('saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save feedback.');
      setState('open');
    }
  };
  const chip = (on: boolean) =>
    `min-h-[44px] rounded-xl border px-3 text-sm font-medium ${on ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/15 dark:border-white/15'}`;
  return (
    <section aria-label="Workout feedback" className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/10">
      <h3 className="text-sm font-semibold">How did that feel?</h3>
      <div role="radiogroup" aria-label="Effort" className="flex flex-wrap gap-2">
        {EFFORT_OPTIONS.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={effort === o.value} onClick={() => setEffort(o.value)} className={chip(effort === o.value)}>
            {o.value} · {o.label}
          </button>
        ))}
      </div>
      <div>
        <p className="mb-2 text-xs text-[#5A635C] dark:text-[#929B94]">Any pain or discomfort? (optional, up to 3)</p>
        <div className="flex flex-wrap gap-2">
          {PAIN_AREAS.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={pain.includes(a)}
              onClick={() => setPain((p) => (p.includes(a) ? p.filter((x) => x !== a) : p.length >= 3 ? p : [...p, a]))}
              className={chip(pain.includes(a))}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      <label className="block text-xs text-[#5A635C] dark:text-[#929B94]">
        Note to yourself (optional, private)
        <input value={note} maxLength={FEEDBACK_NOTE_MAX} onChange={(e) => setNote(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm text-inherit dark:border-white/15" />
      </label>
      {error && <p className="text-xs text-red-500" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setState('skipped')} className="min-h-[44px] rounded-xl border border-black/15 px-4 text-sm font-semibold dark:border-white/15">Skip</button>
        <button type="button" disabled={effort === null || state === 'saving'} onClick={() => void save()} className="min-h-[44px] flex-1 rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C] disabled:opacity-50">
          {state === 'saving' ? 'Saving…' : 'Save feedback'}
        </button>
      </div>
    </section>
  );
}
