import { badgeUnit, totalIn } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Card, Chip, ChipRow, EmptyState, ErrorBanner, ProgressBar, Sheet, Text, tap, SkeletonCards } from '@/components/ui';
import { BADGE_CATEGORIES } from '@shared/data/badges';
import { RARITY_STYLE } from '@shared/data/badgeArt';
import { BadgeArt, RARITY_COLOR } from './BadgeArt';
import { num, type RefreshRef } from './common';
import type { BadgeCategory, BadgeFamilyProgress, BadgeStatus } from '@shared/types/engagement';

interface BadgeData { badges: BadgeStatus[]; families: BadgeFamilyProgress[]; unlockedCount: number; total: number }
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
type Show = 'all' | 'earned' | 'locked';

const Detail: React.FC<{ b: BadgeStatus | undefined; family: BadgeStatus[]; onClose: () => void }> = ({ b, family, onClose }) => {
  const t = useTheme();
  if (!b) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const d = b.definition;
  const rc = t.isDark ? RARITY_COLOR[d.rarity].dark : RARITY_COLOR[d.rarity].light;
  const ladder = [...family].sort((a, z) => (a.definition.tier ?? 0) - (z.definition.tier ?? 0));
  return (
    <Sheet visible onClose={onClose} title={d.name}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <BadgeArt glyph={d.icon} rarity={d.rarity} locked={!b.unlocked} tier={d.tier} tiers={ladder.length || undefined} size={132} />
        <Text v="label" style={{ color: rc }}>{RARITY_STYLE[d.rarity].label.toUpperCase()}{d.limited ? ` · LIMITED · ${d.limited.label.toUpperCase()}` : ''}</Text>
        <Text style={{ textAlign: 'center' }}>{d.description}</Text>
      </View>
      <Card alt>
        <Text v="caption" tone="muted">How to earn it</Text>
        <Text v="bodyStrong">{d.requirement}</Text>
        <Text v="caption" tone="muted">Reward: +{d.xp} XP</Text>
        <Text v="caption" tone={b.unlocked ? 'accent' : 'muted'}>{b.unlocked ? `Earned ${b.unlockedAt ? fmtDate(b.unlockedAt) : ''}` : b.missed ? 'Event ended' : 'Locked'}</Text>
        {d.limited ? <Text v="caption" tone="muted">Available {d.limited.start} to {d.limited.end}</Text> : null}
      </Card>
      {!b.unlocked && !b.missed ? (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text v="small">Progress</Text><Text v="small">{num(totalIn(b.progress, badgeUnit(d.stat)))} / {num(totalIn(d.target, badgeUnit(d.stat)), 0)}</Text></View>
          <ProgressBar value={d.target ? b.progress / d.target : 0} />
        </View>
      ) : null}
      {ladder.length > 1 ? (
        <View style={{ gap: 8 }}>
          <Text v="label" tone="muted">{(d.familyName ?? '').toUpperCase()}</Text>
          {ladder.map((x) => (
            <View key={x.definition.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }} accessible accessibilityLabel={`Tier ${x.definition.tier}, ${x.definition.name}, ${x.unlocked ? 'earned' : 'locked'}. ${x.definition.requirement}`}>
              <BadgeArt glyph={x.definition.icon} rarity={x.definition.rarity} locked={!x.unlocked} size={36} />
              <View style={{ flex: 1 }}><Text v="bodyStrong" style={{ fontSize: 13 }}>{x.definition.tier}. {x.definition.name}</Text><Text v="caption" tone="muted">{x.definition.requirement}</Text></View>
              {x.unlocked ? <Text v="caption" tone="accent">Earned</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
      {b.unlocked ? <Button title="Share" icon="share-outline" variant="secondary" onPress={() => void Share.share({ message: `I just earned the “${d.name}” badge on REPWISE (${RARITY_STYLE[d.rarity].label}). ${d.requirement}.` }).catch(() => {})} /> : null}
    </Sheet>
  );
};

export const BadgesTab: React.FC<{ refreshRef: RefreshRef }> = ({ refreshRef }) => {
  const t = useTheme();
  const [data, setData] = useState<BadgeData | null>(() => lastAnswer('/api/badges'));
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<'all' | BadgeCategory>('all');
  const [show, setShow] = useState<Show>('all');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api<BadgeData>('/api/badges')); }
    catch (e) { setError(errorMessage(e, 'Could not load badges.')); }
  }, []);
  useEffect(() => { void load(); refreshRef.current = load; return () => { refreshRef.current = null; }; }, [load, refreshRef]);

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
      items: data.badges.filter((b) => b.definition.category === c.id)
        .filter((b) => (show === 'earned' ? b.unlocked : show === 'locked' ? !b.unlocked : true))
        .filter((b) => {
          const f = b.definition.family ? famInfo.get(b.definition.family) : undefined;
          if (!f || show !== 'all') return true;
          const tiers = byFamily.get(b.definition.family!) ?? [];
          const current = f.next ? tiers.find((x) => x.definition.id === f.next!.id) : [...tiers].sort((a, z) => (z.definition.tier ?? 0) - (a.definition.tier ?? 0))[0];
          const lastEarned = [...tiers].filter((x) => x.unlocked).sort((a, z) => (z.definition.tier ?? 0) - (a.definition.tier ?? 0))[0];
          return b === current || b === lastEarned;
        }),
    })).filter((g) => g.items.length);
  }, [data, cat, show, famInfo, byFamily]);

  if (error && !data) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!data) return <SkeletonCards cards={4} lines={2} label="Loading badges" />;
  if (data.badges.length === 0) return <EmptyState icon="ribbon-outline" title="No badges yet" body="No badges are available right now." />;
  const openStatus = open ? data.badges.find((b) => b.definition.id === open) : undefined;

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Text v="bodyStrong" accessibilityLiveRegion="polite">{data.unlockedCount} of {data.total} badges earned</Text>
        <ProgressBar value={data.total ? data.unlockedCount / data.total : 0} />
      </View>
      <ChipRow>
        <Chip label="All" selected={cat === 'all'} onPress={() => setCat('all')} />
        {BADGE_CATEGORIES.map((c) => <Chip key={c.id} label={c.label} selected={cat === c.id} onPress={() => setCat(c.id)} />)}
      </ChipRow>
      <ChipRow>
        {(['all', 'earned', 'locked'] as Show[]).map((s) => <Chip key={s} label={s === 'all' ? 'Show all' : s === 'earned' ? 'Earned' : 'To earn'} selected={show === s} onPress={() => setShow(s)} />)}
      </ChipRow>
      {groups.length === 0 ? <Text v="small" tone="muted">Nothing here yet.</Text> : null}
      {groups.map((g) => (
        <View key={g.id} style={{ gap: 10 }}>
          <View><Text v="heading" accessibilityRole="header">{g.label}</Text><Text v="small" tone="muted">{g.blurb}</Text></View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {g.items.map((b) => {
              const d = b.definition;
              const f = d.family ? famInfo.get(d.family) : undefined;
              const rc = t.isDark ? RARITY_COLOR[d.rarity].dark : RARITY_COLOR[d.rarity].light;
              return (
                <Pressable key={d.id} onPress={() => { tap(); setOpen(d.id); }} accessibilityRole="button"
                  accessibilityLabel={`${d.name}, ${RARITY_STYLE[d.rarity].label}, ${b.unlocked ? 'earned' : b.missed ? 'event ended' : 'locked'}. ${d.requirement}.${b.unlocked ? '' : ` Progress ${num(totalIn(b.progress, badgeUnit(d.stat)))} of ${num(totalIn(d.target, badgeUnit(d.stat)), 0)}.`}`}
                  style={({ pressed }) => ({ width: '48.5%', flexGrow: 1, minWidth: 150, opacity: pressed ? 0.8 : 1 })}>
                  <Card style={{ alignItems: 'center', gap: 6, padding: 12, borderColor: b.unlocked && d.rarity !== 'common' ? rc : t.border }}>
                    <BadgeArt glyph={d.icon} rarity={d.rarity} locked={!b.unlocked} tier={d.tier} tiers={f?.tiers} size={84} />
                    <Text v="bodyStrong" style={{ fontSize: 14, textAlign: 'center' }} numberOfLines={2}>{d.name}</Text>
                    <Text v="label" style={{ color: rc, fontSize: 10 }}>{RARITY_STYLE[d.rarity].label.toUpperCase()}{d.limited ? ' · LIMITED' : ''}</Text>
                    {b.unlocked ? <Text v="caption" tone="accent">Earned{b.unlockedAt ? ` ${fmtDate(b.unlockedAt)}` : ''}</Text>
                      : b.missed ? <Text v="caption" tone="muted">Event ended</Text>
                      : (
                        <View style={{ width: '100%', gap: 4 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text v="caption" tone="muted">{f ? `Tier ${d.tier} of ${f.tiers}` : 'Locked'}</Text>
                            <Text v="caption" tone="muted">{num(totalIn(b.progress, badgeUnit(d.stat)))} / {num(totalIn(d.target, badgeUnit(d.stat)), 0)}</Text>
                          </View>
                          <ProgressBar value={d.target ? b.progress / d.target : 0} />
                        </View>
                      )}
                  </Card>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {openStatus ? <Detail b={openStatus} family={openStatus.definition.family ? byFamily.get(openStatus.definition.family) ?? [] : []} onClose={() => setOpen(null)} /> : null}
    </View>
  );
};
