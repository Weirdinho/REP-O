/** The whole Free vs Pro list from src/data/planFeatures.ts, with the limits the server sent. The website shows the same list. */
import React, { useMemo, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Card, Icon, Text, tap } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { fonts, radius, useTheme } from '@/theme';
import { isDifferent, planCategories, type Access, type PlanFeature } from '@shared/data/planFeatures';

/** Full: a filled tick. Limited: a half-filled circle. Not included: a lock. */
export const AccessMark: React.FC<{ access: Access }> = ({ access }) => {
  const t = useTheme();
  if (access === 'full') return <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent }}><Icon name="checkmark" size={14} color={t.onAccent} /></View>;
  if (access === 'limited') return <Svg width={20} height={20} viewBox="0 0 20 20"><Circle cx={10} cy={10} r={8.75} fill="none" stroke={t.accentText} strokeWidth={2.5} /><Path d="M10 1.5a8.5 8.5 0 0 0 0 17z" fill={t.accentText} /></Svg>;
  return <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.muted }}><Icon name="lock-closed" size={10} color={t.muted} /></View>;
};
const SAYS: Record<Access, string> = { full: 'included', limited: 'limited', none: 'not included' };

const Cell: React.FC<{ plan: 'Free' | 'Pro'; access: Access; text: string }> = ({ plan, access, text }) => {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${plan}, ${SAYS[access]}: ${text}`} style={{ flex: 1, gap: 6, padding: 12, borderRadius: radius.md, backgroundColor: plan === 'Pro' ? (t.isDark ? 'rgba(183,243,107,0.09)' : '#EEF6E2') : t.surfaceAlt }}>
      <Text v="caption" tone={plan === 'Pro' ? 'accent' : 'muted'} style={{ fontFamily: fonts.bodyBold }}>{plan}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}><AccessMark access={access} /><Text v="small" tone={access === 'none' ? 'muted' : undefined} style={{ flex: 1 }}>{text}</Text></View>
    </View>
  );
};

export const PlanPair: React.FC<{ feature: PlanFeature }> = ({ feature }) => (
  <View style={{ flexDirection: 'row', gap: 8 }}><Cell plan="Free" {...feature.free} /><Cell plan="Pro" {...feature.pro} /></View>
);

export const useProExercises = (): string[] => {
  const { exercises } = useApp();
  return useMemo(() => exercises.filter((e) => e.isPro).map((e) => e.name), [exercises]);
};

export const PlanComparison: React.FC<{ openCategory?: string }> = ({ openCategory }) => {
  const t = useTheme();
  const { planLimits } = useApp();
  const names = useProExercises();
  const categories = useMemo(() => planCategories(planLimits, names), [planLimits, names]);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([openCategory ?? categories[0].id]));
  const all = categories.every((c) => open.has(c.id));
  const toggle = (id: string) => { tap(); setOpen((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; }); };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        {([['full', 'Included'], ['limited', 'Limited'], ['none', 'Not included']] as const).map(([a, label]) => <View key={a} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><AccessMark access={a} /><Text v="caption" tone="muted">{label}</Text></View>)}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Switch value={onlyDiff} onValueChange={(v) => { tap(); setOnlyDiff(v); }} trackColor={{ true: t.accent, false: t.border }} thumbColor="#fff" accessibilityLabel="Only show differences" />
          <Text v="small">Only show differences</Text>
        </View>
        <Pressable onPress={() => { tap(); setOpen(new Set(all ? [] : categories.map((c) => c.id))); }} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text v="small" style={{ fontFamily: fonts.bodyBold, textDecorationLine: 'underline' }}>{all ? 'Close all' : 'Open all'}</Text></Pressable>
      </View>
      {categories.map((c) => {
        const shown = open.has(c.id), rows = onlyDiff ? c.features.filter(isDifferent) : c.features;
        return (
          <Card key={c.id} style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            <Pressable onPress={() => toggle(c.id)} accessibilityRole="button" accessibilityState={{ expanded: shown }} style={({ pressed }) => ({ minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ flex: 1 }}><Text v="heading">{c.name}</Text><Text v="caption" tone="muted">{c.features.filter(isDifferent).length} of {c.features.length} differ</Text></View>
              <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={20} color={t.muted} />
            </Pressable>
            {shown ? rows.map((f) => (
              <View key={f.id} style={{ gap: 10, paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: t.border }}>
                <Text v="bodyStrong">{f.name}</Text>
                {isDifferent(f) ? <PlanPair feature={f} /> : <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}><AccessMark access="full" /><Text v="small" tone="muted" style={{ flex: 1 }}><Text v="small" style={{ fontFamily: fonts.bodyBold }}>Both plans. </Text>{f.free.text}</Text></View>}
              </View>
            )) : null}
          </Card>
        );
      })}
    </View>
  );
};
