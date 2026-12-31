import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, Image as ImageIcon, Keyboard, PackageSearch, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { MEAL_LABELS } from '../../types/nutrition';
import type { FoodProduct, MealType } from '../../types/nutrition';
import { batchItemFromMeal, totalsFor, type MealItem, type MealRecognitionResponse, type PackageRecognitionResponse } from '../../utils/recognition';
import type { LogResult } from './FoodSheets';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, MUTED, Spinner, errMsg, fmt } from './ui';

const MAX_EDGE = 1280;

/** Shrinks a photo in the browser before upload (about 150-400 KB instead of several MB) and strips its metadata. */
export async function photoToBase64(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && file.type !== '') throw new Error('That file is not a photo we can read. Use a JPEG, PNG or WebP image.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That photo could not be opened. Take it again or choose a JPEG or PNG image.');
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not prepare the photo.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.72).split(',')[1] ?? '';
}

const TIPS: Record<'package' | 'meal', string[]> = {
  package: ['Fill the frame with the nutrition label, or the front of the pack.', 'Good light, no glare, hold still until it is sharp.'],
  meal: ['Photograph from above or at a slight angle.', 'Keep the whole plate in the frame in good light.', 'Foods that are separate on the plate are recognised separately.'],
};

const Capture: React.FC<{ mode: 'package' | 'meal'; busy: boolean; error: string | null; more: boolean; onFile: (f: File) => void }> = ({ mode, busy, error, more, onFile }) => {
  const { openPro } = useApp();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f);
  };
  return (
    <div className="space-y-3">
      <ul className={`list-disc space-y-1 pl-5 text-xs ${MUTED}`}>{TIPS[mode].map((t) => <li key={t}>{t}</li>)}</ul>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" aria-hidden="true" onChange={pick} tabIndex={-1} />
      <input ref={gal} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-hidden="true" onChange={pick} tabIndex={-1} />
      {busy ? (
        <div aria-busy="true"><Spinner label={mode === 'package' ? 'Reading the package…' : 'Identifying the food…'} /></div>
      ) : (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => cam.current?.click()} className={`${BTN_PRIMARY} w-full`}><Camera className="h-4 w-4" /> Take a photo</button>
          <button type="button" onClick={() => gal.current?.click()} className={`${BTN_GHOST} w-full`}><ImageIcon className="h-4 w-4" /> Choose from your photos</button>
        </div>
      )}
      {error && <p className="text-sm text-red-500" role="alert">{error}</p>}
      {error && more && <button type="button" onClick={() => openPro('food_photos')} className={`${BTN_GHOST} w-full`}>See the photo limits on Free and Pro</button>}
      <p className={`text-[11px] ${MUTED}`}>The photo is sent securely for analysis and is not saved by REPWISE.</p>
    </div>
  );
};

async function recognise<T>(mode: 'package' | 'meal', file: File): Promise<T> {
  const image = await photoToBase64(file);
  if (!image) throw new Error('That photo could not be prepared. Please try another.');
  return apiRequest<T>('/api/food/recognize', { method: 'POST', body: JSON.stringify({ mode, image }) });
}

/** A Free member used today's photos: Pro has a higher daily limit, so it is worth saying so here. */
const overLimit = (e: unknown) => (e as { data?: { gate?: string } }).data?.gate === 'food_photos';

const failMessage = (e: unknown) => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'You appear to be offline. Reconnect and try again, or search for the food instead.';
  return errMsg(e, 'Could not analyse that photo. Try again, or search for the food instead.');
};

/* ───────────── Package photo → product ───────────── */
export const PackagePhotoFlow: React.FC<{
  onProduct: (p: FoodProduct) => void;
  onSearch: () => void;
  onManual: () => void;
}> = ({ onProduct, onSearch, onManual }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [res, setRes] = useState<PackageRecognitionResponse | null>(null);

  const run = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const r = await recognise<PackageRecognitionResponse>('package', file);
      setRes(r);
    } catch (e) {
      setError(failMessage(e));
      setMore(overLimit(e));
    } finally {
      setBusy(false);
    }
  };

  if (!res) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-xl font-bold">Photograph the food label</h3>
          <p className={`text-sm ${MUTED}`}>We read the name and nutrition label from the photo and look for the same product in Open Food Facts.</p>
        </div>
        <Capture mode="package" busy={busy} error={error} more={more} onFile={run} />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onSearch} className={BTN_GHOST}><Search className="h-4 w-4" /> Search foods</button>
          <button type="button" onClick={onManual} className={BTN_GHOST}><Keyboard className="h-4 w-4" /> Enter by hand</button>
        </div>
      </div>
    );
  }

  const draft = res.draft && (res.draft.quality !== 'insufficient' || res.draft.name !== 'Unnamed product') ? res.draft : undefined;
  return (
    <div className="space-y-4">
      <h3 className="font-display text-xl font-bold">{res.legible ? 'Check what we found' : 'That photo was hard to read'}</h3>
      {res.label.warnings.map((w) => (
        <p key={w} className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs" role="note"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" /> {w}</p>
      ))}
      {res.candidates.length > 0 && (
        <div className="space-y-2">
          <p className={`text-xs font-semibold uppercase tracking-wide ${MUTED}`}>Matching products in the database</p>
          <ul className="space-y-2">
            {res.candidates.map((c) => (
              <li key={c.id ?? c.name}>
                <button type="button" onClick={() => onProduct(c)} className={`${CARD} w-full p-3 text-left min-h-[48px]`}>
                  <span className="block text-sm font-semibold">{c.name}</span>
                  <span className={`block text-xs ${MUTED}`}>{[c.brand, `${fmt(c.per100g.kcal, 0)} kcal per 100 g`].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className={`text-[11px] ${MUTED}`}>Pick one only if it is the same product and size as yours.</p>
        </div>
      )}
      {draft && (
        <button type="button" onClick={() => onProduct(draft)} className={`${BTN_PRIMARY} w-full`}>
          <Check className="h-4 w-4" /> Use what the label says{draft.missing.length ? ' (fill in the rest)' : ''}
        </button>
      )}
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => setRes(null)} className={BTN_GHOST}><RefreshCw className="h-4 w-4" /> Take another photo</button>
        <button type="button" onClick={onSearch} className={BTN_GHOST}><Search className="h-4 w-4" /> Search foods</button>
        <button type="button" onClick={onManual} className={BTN_GHOST}><Keyboard className="h-4 w-4" /> Enter by hand</button>
      </div>
    </div>
  );
};

/* ───────────── Meal photo → editable components ───────────── */
interface Row extends MealItem { key: number; gramsText: string }

export const MealPhotoFlow: React.FC<{
  date: string;
  meal: MealType;
  onBack: () => void;
  onSearch: () => void;
  onLogged: (r: LogResult, count: number) => void;
}> = ({ date, meal, onBack, onSearch, onLogged }) => {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [res, setRes] = useState<MealRecognitionResponse | null>(null);
  const [rows, setRows] = useState<Row[]>([]);

  const run = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const r = await recognise<MealRecognitionResponse>('meal', file);
      if (!r.isFood || r.items.length === 0) {
        setError('We could not see any food in that photo. Try again closer, in better light, or search for the food.');
        return;
      }
      setRes(r);
      setRows(r.items.map((i, n) => ({ ...i, key: n, gramsText: String(Math.round(i.grams)) })));
    } catch (e) {
      setError(failMessage(e));
      setMore(overLimit(e));
    } finally {
      setBusy(false);
    }
  };

  const gramsOf = (r: Row) => { const n = Number(r.gramsText.replace(',', '.')); return Number.isFinite(n) && n >= 1 && n <= 5000 ? n : NaN; };
  const usable = rows.filter((r) => r.per100g && !Number.isNaN(gramsOf(r)));
  const totalKcal = usable.reduce((s, r) => s + totalsFor(r.per100g!, gramsOf(r)).kcal, 0);
  const skipped = rows.length - usable.length;

  const add = async () => {
    setSaving(true);
    try {
      const r = await apiRequest<LogResult & { added: unknown[] }>('/api/nutrition/log/batch', {
        method: 'POST',
        body: JSON.stringify({ date, meal, items: usable.map((x) => batchItemFromMeal(x, gramsOf(x))) }),
      });
      onLogged(r, usable.length);
    } catch (e) {
      notify(errMsg(e, 'Could not add these items.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!res) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-xl font-bold">Photo of your meal</h3>
          <p className={`text-sm ${MUTED}`}>We suggest what is on the plate and roughly how much. You check and adjust everything before it is logged.</p>
        </div>
        <Capture mode="meal" busy={busy} error={error} more={more} onFile={run} />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onSearch} className={BTN_GHOST}><Search className="h-4 w-4" /> Search foods</button>
          <button type="button" onClick={onBack} className={BTN_GHOST}>Back</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <h3 className="font-display text-xl font-bold">Check your meal</h3>
      <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs" role="note"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" /> {res.disclaimer}</p>
      <ul className="space-y-2">
        {rows.map((r) => {
          const g = gramsOf(r);
          const t = r.per100g && !Number.isNaN(g) ? totalsFor(r.per100g, g) : null;
          return (
            <li key={r.key} className={`${CARD} space-y-2 p-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words">{r.name}</p>
                  <p className={`text-[11px] ${MUTED}`}>
                    {r.basis === 'database' ? 'REPWISE food database' : r.basis === 'estimated' ? 'AI estimate, not verified' : 'No nutrition values'}
                    {r.confidence === 'low' ? ' · not sure what this is' : ''}
                  </p>
                </div>
                <button type="button" aria-label={`Remove ${r.name}`} onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5A635C] dark:text-[#929B94] hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="flex items-end gap-3">
                <label className="block flex-1 text-xs">
                  <span className={MUTED}>Amount (g)</span>
                  <input type="number" inputMode="decimal" min="1" max="5000" value={r.gramsText} onChange={(e) => setRows((p) => p.map((x) => (x.key === r.key ? { ...x, gramsText: e.target.value } : x)))} className={`${INPUT} font-mono-tabular`} />
                </label>
                <p className="font-mono-tabular pb-3 text-sm font-semibold">{t ? `${fmt(t.kcal, 0)} kcal` : '—'}</p>
              </div>
              {t && <p className={`text-[11px] ${MUTED}`}>P {fmt(t.proteinG, 1)} g · C {fmt(t.carbsG, 1)} g · F {fmt(t.fatG, 1)} g</p>}
            </li>
          );
        })}
      </ul>
      {res.warnings.map((w) => <p key={w} className={`text-xs ${MUTED}`}>{w}</p>)}
      {skipped > 0 && <p className="text-xs text-amber-600 dark:text-amber-400" role="status">{skipped} item{skipped > 1 ? 's have' : ' has'} no nutrition values or amount and will not be added. Remove {skipped > 1 ? 'them' : 'it'} or search for the food.</p>}
      <p className="font-mono-tabular text-lg font-bold">≈ {fmt(totalKcal, 0)} <span className={`text-sm font-medium ${MUTED}`}>kcal in total</span></p>
      <div className="space-y-2">
        <button type="button" onClick={() => void add()} disabled={saving || usable.length === 0} className={`${BTN_PRIMARY} w-full`}>
          <Plus className="h-4 w-4" /> {saving ? 'Adding…' : `Add ${usable.length} item${usable.length === 1 ? '' : 's'} to ${MEAL_LABELS[meal]}`}
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setRes(null)} className={BTN_GHOST}><RefreshCw className="h-4 w-4" /> Retake</button>
          <button type="button" onClick={onSearch} className={BTN_GHOST}><PackageSearch className="h-4 w-4" /> Search instead</button>
        </div>
      </div>
    </div>
  );
};
