import React, { useCallback, useEffect, useState } from 'react';
import { PackageSearch, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { isSafeImageUrl } from '../../utils/barcodeClient';
import type { ScannedProductRecord } from '../../types/nutrition';
import { BTN_GHOST, MUTED, Spinner, errMsg, fmt } from './ui';

type Sort = 'recent' | 'frequent';

const Thumb: React.FC<{ url?: string }> = ({ url }) => {
  const [ok, setOk] = useState(true);
  if (!isSafeImageUrl(url) || !ok) {
    return (
      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/5" aria-hidden="true">
        <PackageSearch className="h-5 w-5 text-[#929B94]" />
      </span>
    );
  }
  return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} className="h-11 w-11 shrink-0 rounded-lg bg-white object-contain" />;
};

/** The person's saved scanned products, newest or most frequent first. Tapping one opens it for logging without a network lookup. */
export const ScanHistory: React.FC<{ onOpen: (r: ScannedProductRecord) => void; onScan: () => void }> = ({ onOpen, onScan }) => {
  const { notify } = useApp();
  const [sort, setSort] = useState<Sort>('recent');
  const [scans, setScans] = useState<ScannedProductRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const load = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    setScans(null);
    apiRequest<{ scans: ScannedProductRecord[] }>(`/api/nutrition/scans?sort=${sort}`)
      .then((r) => !cancelled && setScans(r.scans))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load your scanned products.')));
    return () => {
      cancelled = true;
    };
  }, [sort, nonce]);

  const remove = async (r: ScannedProductRecord) => {
    if (!window.confirm(`Remove "${r.product.name}" from your scanned products? Past diary entries keep their numbers.`)) return;
    try {
      await apiRequest(`/api/nutrition/scans/${encodeURIComponent(r.barcode)}`, { method: 'DELETE' });
      setScans((p) => (p ? p.filter((x) => x.barcode !== r.barcode) : p));
      notify('Product removed', 'success');
    } catch (e) {
      notify(errMsg(e, 'Could not remove this product.'), 'error');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/5 dark:bg-white/5 p-1" role="radiogroup" aria-label="Sort scanned products">
        {(
          [
            ['recent', 'Recent'],
            ['frequent', 'Most scanned'],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={sort === v}
            onClick={() => setSort(v)}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${sort === v ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED}`}
          >
            {l}
          </button>
        ))}
      </div>

      {error ? (
        <div className="space-y-2 py-4 text-center" role="alert">
          <p className="text-sm">{error}</p>
          <button type="button" onClick={load} className={BTN_GHOST}>
            Try again
          </button>
        </div>
      ) : scans === null ? (
        <Spinner />
      ) : scans.length === 0 ? (
        <div className="space-y-3 py-6 text-center">
          <p className={`text-sm ${MUTED}`}>No scanned products yet. Scan a barcode and the product is saved here for next time.</p>
          <button type="button" onClick={onScan} className={BTN_GHOST}>
            Scan a barcode
          </button>
        </div>
      ) : (
        <ul>
          {scans.map((r) => (
            <li key={r.barcode} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(r)}
                className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
              >
                <Thumb url={r.product.imageUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{r.product.name}</span>
                  <span className={`block truncate text-[11px] ${MUTED}`}>
                    {r.product.brand ? `${r.product.brand} · ` : ''}
                    {fmt(r.product.per100g.kcal)} kcal / 100 g
                  </span>
                </span>
                <span className="shrink-0 rounded-md border border-black/12 dark:border-white/12 px-1.5 py-0.5 font-mono-tabular text-[11px] font-semibold" title="Times scanned">
                  <span className="sr-only">Scanned </span>×{r.scanCount}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${r.product.name} from scanned products`}
                onClick={() => remove(r)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5A635C] dark:text-[#929B94] hover:text-red-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
