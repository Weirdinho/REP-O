import { badgeUnit, totalIn } from '../../utils/units';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonGrid } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import { BADGE_CATEGORIES } from '../../data/badges';
import { RARITY_STYLE } from '../../data/badgeArt';
import type { BadgeCategory, BadgeFamilyProgress, BadgeRarity, BadgeStatus } from '../../types/engagement.ts';
import { BTN_GHOST, CARD, ErrorState, MUTED, Sheet, errMsg } from '../nutrition/ui';
import { BadgeArt } from './BadgeArt';
import { ProgressBar, SegmentedControl, num } from './common';

interface BadgeData {
  badges: BadgeStatus[];
  families: BadgeFamilyProgress[];
  unlockedCount: number;
  total: number;
}

export const RARITY_TEXT: Record<BadgeRarity, string> = {
  common: 'text-[#5A635C] dark:text-[#B3BCB5]',
  uncommon: 'text-emerald-700 dark:text-emerald-300',
  rare: 'text-sky-700 dark:text-sky-300',
  epic: 'text-violet-700 dark:text-violet-300',
  legendary: 'text-amber-700 dark:text-amber-300',
};

const RARITIES: BadgeRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Shares what was earned through the device's share sheet, falling back to the clipboard. No image or private data is sent. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch (e) {
    return 'failed';
  }
}

const BadgeDetail: React.FC<{ status: BadgeStatus; family: BadgeStatus[]; onClose: () => void }> = ({ status, family, onClose }) => {
  const d = status.definition;
  const [shared, setShared] = useState<string | null>(null);
  const ladder = [...family].sort((a, b) => (a.definition.tier ?? 0) - (b.definition.tier ?? 0));
  const share = async () => {
    const r = await shareText('REPWISE badge', `I just earned the “${d.name}” badge on REPWISE (${RARITY_STYLE[d.rarity].label}). ${d.requirement}.`);
    setShared(r === 'copied' ? 'Copied to your clipboard.' : r === 'shared' ? 'Shared.' : null);
  };
  return (
    <Sheet title={d.name} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-2 py-2 text-center">
          <BadgeArt glyph={d.icon} rarity={d.rarity} locked={!status.unlocked} tier={d.tier} tiers={ladder.length || undefined} size={132} glow />
          <p className={`text-xs font-semibold uppercase tracking-wider ${RARITY_TEXT[d.rarity]}`}>{RARITY_STYLE[d.rarity].label}{d.limited ? ` · Limited edition · ${d.limited.label}` : ''}</p>
          <p className="max-w-sm text-sm">{d.description}</p>
        </div>
        <dl className={`grid grid-cols-2 gap-3 rounded-xl border border-black/8 p-3 text-xs dark:border-white/10`}>
          <div className="col-span-2"><dt className={MUTED}>How to earn it</dt><dd className="mt-0.5 font-semibold">{d.requirement}</dd></div>
          <div><dt className={MUTED}>Reward</dt><dd className="mt-0.5 font-semibold">+{d.xp} XP</dd></div>
          <div><dt className={MUTED}>Status</dt><dd className="mt-0.5 font-semibold">{status.unlocked ? `Earned ${status.unlockedAt ? fmtDate(status.unlockedAt) : ''}` : status.missed ? 'Event ended' : 'Locked'}</dd></div>
          {d.limited && <div className="col-span-2"><dt className={MUTED}>Available</dt><dd className="mt-0.5 font-semibold">{d.limited.start} to {d.limited.end}</dd></div>}
        </dl>
        {!status.unlocked && !status.missed && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs"><span>Progress</span><span className="font-mono-tabular">{num(totalIn(status.progress, badgeUnit(d.stat)))} / {num(totalIn(d.target, badgeUnit(d.stat)), 0)}</span></div>
            <ProgressBar fraction={d.target ? status.progress / d.target : 0} label={`${d.name} progress`} />
          </div>
        )}
        {ladder.length > 1 && (
          <div>
            <h3 className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>{d.familyName}</h3>
            <ol className="space-y-1.5">
              {ladder.map((t) => (
                <li key={t.definition.id} className={`flex items-center gap-3 rounded-xl border p-2 ${t.definition.id === d.id ? 'border-[#B7F36B]/70' : 'border-black/8 dark:border-white/10'}`}>
                  <BadgeArt glyph={t.definition.icon} rarity={t.definition.rarity} locked={!t.unlocked} size={36} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{t.definition.tier}. {t.definition.name}</span><span className={`block truncate text-[11px] ${MUTED}`}>{t.definition.requirement}</span></span>
                  {t.unlocked && <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" aria-label="Earned" />}
                </li>
              ))}
            </ol>
          </div>
        )}
        {status.unlocked && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void share()} className={BTN_GHOST}><Share2 className="h-4 w-4" aria-hidden="true" /> Share</button>
            <span role="status" className="text-xs text-emerald-600 dark:text-emerald-300">{shared}</span>
          </div>
        )}
      </div>
    </Sheet>
  );
};

export const BadgesTab: React.FC = () => {
  const [data, setData] = useState<BadgeData | null>(() => lastAnswer('/api/badges'));
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<'all' | BadgeCategory>('all');
  const [show, setShow] = useState<'all' | 'earned' | 'locked'>('all');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiRequest<BadgeData>('/api/badges').then(setData).catch((e) => setError(errMsg(e, 'Could not load badges.')));
  }, []);
  useEffect(load, [load]);

  const byFamily = useMemo(() => {
    const m = new Map<string, BadgeStatus[]>();
    for (const b of data?.badges ?? []) if (b.definition.family) m.set(b.definition.family, [...(m.get(b.definition.family) ?? []), b]);
    return m;
  }, [data]);
  const famInfo = useMemo(() => new Map((data?.families ?? []).map((f) => [f.family, f])), [data]);

  const groups = useMemo(() => {
    if (!data) return [];
    return BADGE_CATEGORIES.filter((c) => cat === 'all' || c.id === cat).map((c) => ({
      ...c,
      items: data.badges
        .filter((b) => b.definition.category === c.id)
        .filter((b) => (show === 'earned' ? b.unlocked : show === 'locked' ? !b.unlocked : true))
        // Within a ladder show only the current step (the next to earn, or the top step once complete) so the collection stays tidy.
        .filter((b) => {
          const f = b.definition.family ? famInfo.get(b.definition.family) : undefined;
          if (!f || show !== 'all') return true;
          const tiers = byFamily.get(b.definition.family!) ?? [];
          const current = f.next ? tiers.find((t) => t.definition.id === f.next!.id) : [...tiers].sort((a, z) => (z.definition.tier ?? 0) - (a.definition.tier ?? 0))[0];
          const lastEarned = [...tiers].filter((t) => t.unlocked).sort((a, z) => (z.definition.tier ?? 0) - (a.definition.tier ?? 0))[0];
          return b === current || b === lastEarned;
        }),
    })).filter((g) => g.items.length);
  }, [data, cat, show, famInfo, byFamily]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <SkeletonGrid cards={6} label="Loading badges" className="grid-cols-2 lg:grid-cols-3" />;
  if (data.badges.length === 0) return <div className={`${CARD} p-8 text-center text-sm ${MUTED}`}>No badges are available yet.</div>;

  const counts = RARITIES.map((r) => ({ r, got: data.badges.filter((b) => b.unlocked && b.definition.rarity === r).length, of: data.badges.filter((b) => b.definition.rarity === r && !b.missed).length }));
  const openStatus = open ? data.badges.find((b) => b.definition.id === open) : undefined;

  return (
    <div className="space-y-5">
      <section className={`${CARD} space-y-3 p-4`} aria-label="Collection summary">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-display text-lg font-bold" role="status"><span className="font-mono-tabular">{data.unlockedCount}</span> <span className={`text-sm font-medium ${MUTED}`}>of {data.total} badges earned</span></p>
        </div>
        <ProgressBar fraction={data.total ? data.unlockedCount / data.total : 0} label="Badge collection" />
        <ul className="grid grid-cols-5 gap-2">
          {counts.map((c) => (
            <li key={c.r} className="flex flex-col items-center gap-1 text-center">
              <BadgeArt glyph="star" rarity={c.r} size={34} locked={c.got === 0} />
              <span className={`text-[10px] font-semibold uppercase tracking-wide ${RARITY_TEXT[c.r]}`}>{RARITY_STYLE[c.r].label}</span>
              <span className="font-mono-tabular text-xs">{c.got}<span className={MUTED}>/{c.of}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Badge collection" value={cat} onChange={setCat} options={[{ id: 'all' as const, label: 'All' }, ...BADGE_CATEGORIES.map((c) => ({ id: c.id, label: c.label.replace('Training volume', 'Volume').replace('Muscle development', 'Muscle').replace('Special events', 'Events') }))]} />
        <SegmentedControl label="Show" value={show} onChange={setShow} options={[{ id: 'all', label: 'All' }, { id: 'earned', label: 'Earned' }, { id: 'locked', label: 'To earn' }]} />
      </div>

      {groups.length === 0 && <p className={`text-sm ${MUTED}`}>Nothing here yet.</p>}
      {groups.map((g) => (
        <section key={g.id} aria-labelledby={`bg-${g.id}`} className="space-y-2.5">
          <div>
            <h2 id={`bg-${g.id}`} className="font-display text-base font-bold">{g.label}</h2>
            <p className={`text-xs ${MUTED}`}>{g.blurb}</p>
          </div>
          <ul className="grid grid-cols-2 gap-3 min-[560px]:grid-cols-3 lg:grid-cols-4">
            {g.items.map((b) => {
              const d = b.definition;
              const f = d.family ? famInfo.get(d.family) : undefined;
              return (
                <li key={d.id}>
                  <button type="button" onClick={() => setOpen(d.id)} className={`${CARD} flex h-full w-full flex-col items-center gap-2 p-3 text-center transition hover:border-[#B7F36B]/70 focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${b.unlocked ? '' : 'opacity-90'}`}>
                    <BadgeArt glyph={d.icon} rarity={d.rarity} locked={!b.unlocked} tier={d.tier} tiers={f?.tiers} size={84} glow={b.unlocked && (d.rarity === 'epic' || d.rarity === 'legendary')} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{d.name}<span className="sr-only">{b.unlocked ? ', earned' : b.missed ? ', event ended' : ', locked'}</span></span>
                      <span className={`block text-[10px] font-semibold uppercase tracking-wide ${RARITY_TEXT[d.rarity]}`}>{RARITY_STYLE[d.rarity].label}{d.limited ? ' · Limited' : ''}</span>
                    </span>
                    {b.unlocked ? (
                      <span className="mt-auto text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Earned{b.unlockedAt ? ` ${fmtDate(b.unlockedAt)}` : ''}</span>
                    ) : b.missed ? (
                      <span className={`mt-auto text-[11px] ${MUTED}`}>Event ended</span>
                    ) : (
                      <span className="mt-auto w-full space-y-1">
                        <span className={`flex justify-between text-[11px] ${MUTED}`}><span>{f ? `Tier ${d.tier} of ${f.tiers}` : 'Locked'}</span><span className="font-mono-tabular">{num(totalIn(b.progress, badgeUnit(d.stat)))} / {num(totalIn(d.target, badgeUnit(d.stat)), 0)}</span></span>
                        <ProgressBar fraction={d.target ? b.progress / d.target : 0} label={`${d.name} progress`} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {openStatus && <BadgeDetail status={openStatus} family={openStatus.definition.family ? byFamily.get(openStatus.definition.family) ?? [] : []} onClose={() => setOpen(null)} />}
    </div>
  );
};
