/**
 * Native anatomical body map. Same data and props as the web `AnatomyMap` (see src/components/anatomy/AnatomyMap.tsx):
 * geometry, labels, colour scale and accessibility text all come from `@shared/data/anatomy/body.ts`, so nothing is
 * duplicated here. Rendering uses react-native-svg only (no clip paths: every region is already an exact outline).
 */
import React, { memo, useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Pattern, Rect, Stop, Text as SvgText } from 'react-native-svg';
import {
  BODY,
  HEAT_STOPS,
  SHORT_LABELS,
  clamp01,
  describeRegion,
  heatColour,
  type BodyRegion,
  type BodyView,
  type FineMuscleId,
  type MapMode,
  type MapRole,
} from '@shared/data/anatomy/body';
import { FINE_MUSCLE_BY_ID } from '@shared/data/anatomy/muscles';
import { radius, useTheme, type Palette } from '@/theme';
import { Text } from '@/components/ui';

export type { MapMode, MapRole };

export interface AnatomyMapProps {
  view: BodyView;
  /** When given, a Front/Back toggle is shown above the figure (hide it with `showToggle={false}`). */
  onViewChange?: (view: BodyView) => void;
  showToggle?: boolean;
  roles?: Partial<Record<FineMuscleId, MapRole>>;
  intensity?: Partial<Record<FineMuscleId, number>>;
  mode: MapMode;
  selected?: FineMuscleId | null;
  onSelect?: (id: FineMuscleId | null) => void;
  showLabels?: boolean;
  compact?: boolean;
  /** Text for the pill shown above the figure while a muscle is selected. */
  hoverLabel?: (id: FineMuscleId) => string | undefined;
  /** Heatmap value text per muscle (e.g. '7.5 effective sets'), used in the pill and the accessibility label. */
  valueLabel?: (id: FineMuscleId) => string | undefined;
}

// ---------------------------------------------------------------------------------------------------------------------
// Colour helpers (the web uses CSS color-mix; native mixes the palette tokens explicitly)
// ---------------------------------------------------------------------------------------------------------------------

function parseHex(c: string): [number, number, number] {
  const h = c.startsWith('#') ? c.slice(1) : c;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  const m = (i: number) => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0');
  return `#${m(0)}${m(1)}${m(2)}`;
}

interface Tokens {
  base: string;
  body: string;
  sep: string;
  line: string;
  secondary: string;
  accent: string;
  text: string;
}
function tokensFor(t: Palette): Tokens {
  const base = mix(t.surface, t.muted, 0.26);
  return {
    base,
    body: mix(t.surface, t.muted, 0.11),
    sep: t.isDark ? t.bg : t.surface,
    line: t.isDark ? t.accent : '#3B6F00',
    secondary: mix(base, t.accent, 0.55),
    accent: t.accent,
    text: t.text,
  };
}

interface RegionStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  opacity: number;
}

// Tap targets: thin regions get a transparent stroke so a finger can hit them (react-native-svg has no hitSlop).
const MIN_TAP = 22; // viewBox units; the 660-wide viewBox is scaled to roughly 0.5x on a phone
const HIT_FILL = 'rgba(0,0,0,0.004)';

interface ShapeProps {
  region: BodyRegion;
  style: RegionStyle;
  label: string;
  interactive: boolean;
  onActivate: (id: FineMuscleId) => void;
}

const RegionShape = memo(function RegionShape({ region, style, label, interactive, onActivate }: ShapeProps) {
  const press = interactive ? () => onActivate(region.id) : undefined;
  // `accessibilityRole` is not in react-native-svg's types, but the native views accept the prop.
  const a11y = { accessible: true, accessibilityLabel: label, ...(interactive ? { accessibilityRole: 'button' } : {}) } as object;
  return (
    <G opacity={style.opacity} {...a11y} onPress={press}>
      {region.paths.map((d, i) => (
        <Path
          key={i}
          d={d}
          fill={style.fill}
          stroke={style.stroke}
          strokeWidth={style.strokeWidth}
          strokeDasharray={style.dash}
          strokeLinejoin="round"
          onPress={press}
        />
      ))}
    </G>
  );
});

const HitExtender = memo(function HitExtender({ region, onActivate }: { region: BodyRegion; onActivate: (id: FineMuscleId) => void }) {
  const width = Math.max(0, MIN_TAP - region.thickness);
  if (width <= 0) return null;
  return (
    <G>
      {region.paths.map((d, i) => (
        <Path key={i} d={d} fill={HIT_FILL} stroke={HIT_FILL} strokeWidth={width} onPress={() => onActivate(region.id)} />
      ))}
    </G>
  );
});

export function AnatomyMap({
  view,
  onViewChange,
  showToggle,
  roles,
  intensity,
  mode,
  selected = null,
  onSelect,
  showLabels = false,
  compact = false,
  hoverLabel,
  valueLabel,
}: AnatomyMapProps) {
  const theme = useTheme();
  const tk = useMemo(() => tokensFor(theme), [theme]);
  const data = BODY[view];
  const interactive = !!onSelect;
  const hasState = mode === 'targeting' ? !!roles && Object.keys(roles).length > 0 : !!intensity && Object.values(intensity).some((v) => clamp01(v) > 0);

  const styles = useMemo(() => {
    const m = new Map<FineMuscleId, RegionStyle>();
    for (const r of data.regions) {
      let s: RegionStyle;
      if (mode === 'targeting') {
        const role = roles?.[r.id];
        if (role === 'primary') s = { fill: tk.accent, stroke: tk.line, strokeWidth: 1.8, opacity: 1 };
        else if (role === 'secondary') s = { fill: tk.secondary, stroke: tk.line, strokeWidth: 1.2, opacity: 1 };
        else if (role === 'stabiliser') s = { fill: 'url(#am-hatch)', stroke: tk.line, strokeWidth: 1.4, dash: '5 4', opacity: 1 };
        else s = { fill: tk.base, stroke: tk.sep, strokeWidth: 1.4, opacity: hasState ? 0.8 : 1 };
      } else {
        const t = clamp01(intensity?.[r.id]);
        s = { fill: t > 0 ? heatColour(t) : tk.base, stroke: tk.sep, strokeWidth: 1.4, opacity: 1 };
      }
      m.set(r.id, s);
    }
    return m;
  }, [data, mode, roles, intensity, tk, hasState]);

  const labels = useMemo(() => {
    const m = new Map<FineMuscleId, string>();
    for (const r of data.regions) m.set(r.id, describeRegion(r.id, mode, roles?.[r.id], intensity?.[r.id], valueLabel?.(r.id)));
    return m;
  }, [data, mode, roles, intensity, valueLabel]);

  const onActivate = useCallback((id: FineMuscleId) => onSelect?.(selected === id ? null : id), [onSelect, selected]);
  const selectedRegion = selected ? data.regions.find((r) => r.id === selected) : undefined;
  const thin = useMemo(() => (interactive ? data.regions.filter((r) => r.thickness < MIN_TAP) : []), [data, interactive]);
  const labelled = showLabels && !compact ? data.regions.filter((r) => !hasState || (mode === 'targeting' ? !!roles?.[r.id] : clamp01(intensity?.[r.id]) > 0)) : [];
  const toggle = showToggle ?? !!onViewChange;

  const pill = selected ? hoverLabel?.(selected) ?? `${SHORT_LABELS[selected]}${pillSuffix(selected, mode, roles, intensity, valueLabel)}` : null;

  return (
    <View style={{ width: '100%', alignItems: 'center' }}>
      {toggle && onViewChange && (
        <View style={{ marginBottom: 12 }}>
          <ViewToggle value={view} onChange={onViewChange} compact={compact} />
        </View>
      )}
      <View style={{ width: '100%', maxWidth: compact ? 220 : 380, aspectRatio: data.width / data.height }}>
        <Svg width="100%" height="100%" viewBox={data.viewBox} accessibilityLabel={`Anatomical body map, ${view} view`}>
          <Defs>
            <Pattern id="am-hatch" patternUnits="userSpaceOnUse" width={13} height={13}>
              <Rect width={13} height={13} fill={tk.base} />
              <Path d="M-3 3 L3 -3 M0 13 L13 0 M10 16 L16 10" stroke={tk.line} strokeWidth={3.4} />
            </Pattern>
          </Defs>
          <G pointerEvents="none">
            <Path d={data.silhouette} fill={tk.body} stroke={tk.body} strokeWidth={9} strokeLinejoin="round" />
            {data.context.map((c) => c.paths.map((d, i) => <Path key={`${c.id}${i}`} d={d} fill={tk.body} stroke={tk.sep} strokeWidth={1.2} />))}
          </G>
          {thin.map((r) => (
            <HitExtender key={`hit-${r.id}`} region={r} onActivate={onActivate} />
          ))}
          {data.regions.map((r) => (
            <RegionShape key={r.id} region={r} style={styles.get(r.id)!} label={labels.get(r.id) ?? r.id} interactive={interactive} onActivate={onActivate} />
          ))}
          {selectedRegion && (
            <G pointerEvents="none">
              {selectedRegion.paths.map((d, i) => (
                <G key={i}>
                  <Path d={d} fill="none" stroke={tk.sep} strokeWidth={6} strokeLinejoin="round" />
                  <Path d={d} fill="none" stroke={tk.text} strokeWidth={3} strokeLinejoin="round" />
                </G>
              ))}
            </G>
          )}
          {labelled.length > 0 && (
            <G pointerEvents="none">
              {labelled.map((r) => (
                <G key={r.id}>
                  <SvgText x={r.labelAnchor.x} y={r.labelAnchor.y} fontSize={15} fontWeight="700" textAnchor="middle" fill="none" stroke={theme.surface} strokeWidth={4}>
                    {SHORT_LABELS[r.id]}
                  </SvgText>
                  <SvgText x={r.labelAnchor.x} y={r.labelAnchor.y} fontSize={15} fontWeight="700" textAnchor="middle" fill={tk.text}>
                    {SHORT_LABELS[r.id]}
                  </SvgText>
                </G>
              ))}
            </G>
          )}
        </Svg>
        {pill && (
          <View pointerEvents="none" style={[s.pill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text v="caption">{pill}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function pillSuffix(id: FineMuscleId, mode: MapMode, roles: AnatomyMapProps['roles'], intensity: AnatomyMapProps['intensity'], valueLabel: AnatomyMapProps['valueLabel']): string {
  if (mode === 'targeting') return roles?.[id] ? ` · ${roles[id]}` : '';
  const v = valueLabel?.(id);
  if (v) return ` · ${v}`;
  return clamp01(intensity?.[id]) > 0 ? ` · ${Math.round(clamp01(intensity?.[id]) * 100)}% of peak` : ' · no training';
}

// ---------------------------------------------------------------------------------------------------------------------

export function ViewToggle({ value, onChange, compact = false }: { value: BodyView; onChange: (v: BodyView) => void; compact?: boolean }) {
  const t = useTheme();
  const opts: { v: BodyView; label: string }[] = [
    { v: 'front', label: 'Front' },
    { v: 'back', label: 'Back' },
  ];
  return (
    <View accessibilityRole="tablist" style={[s.toggle, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
      {opts.map((o) => {
        const on = value === o.v;
        return (
          <Pressable
            key={o.v}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${o.label} view`}
            onPress={() => onChange(o.v)}
            style={[s.toggleBtn, { minHeight: compact ? 40 : 44, minWidth: compact ? 80 : 96 }, on && { backgroundColor: t.accent }]}
          >
            <Text v="bodyStrong" style={{ color: on ? t.onAccent : t.muted, fontSize: compact ? 13 : 15 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MuscleLegend({ present }: { present?: MapRole[] }) {
  const t = useTheme();
  const tk = useMemo(() => tokensFor(t), [t]);
  const items: { role: MapRole; label: string }[] = [
    { role: 'primary', label: 'Primary' },
    { role: 'secondary', label: 'Secondary' },
    { role: 'stabiliser', label: 'Stabiliser' },
  ];
  return (
    <View style={s.legendRow}>
      {items
        .filter((i) => !present || present.includes(i.role))
        .map((i) => (
          <View key={i.role} style={s.legendItem}>
            <Svg width={22} height={15} viewBox="0 0 22 15" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Defs>
                <Pattern id="lg-hatch" patternUnits="userSpaceOnUse" width={6} height={6}>
                  <Rect width={6} height={6} fill={tk.base} />
                  <Path d="M-1.5 1.5 L1.5 -1.5 M0 6 L6 0 M4.5 7.5 L7.5 4.5" stroke={tk.line} strokeWidth={1.8} />
                </Pattern>
              </Defs>
              <Rect
                x={1}
                y={1}
                width={20}
                height={13}
                rx={3}
                fill={i.role === 'primary' ? tk.accent : i.role === 'secondary' ? tk.secondary : 'url(#lg-hatch)'}
                stroke={tk.line}
                strokeWidth={1.4}
                strokeDasharray={i.role === 'stabiliser' ? '3 2' : undefined}
              />
            </Svg>
            <Text v="caption">{i.label}</Text>
          </View>
        ))}
    </View>
  );
}

export function IntensityLegend({ lowLabel = 'Low', highLabel = 'High', noTrainingLabel = 'No training' }: { lowLabel?: string; highLabel?: string; noTrainingLabel?: string }) {
  const t = useTheme();
  const tk = useMemo(() => tokensFor(t), [t]);
  const n = HEAT_STOPS.length * 2 - 1;
  return (
    <View style={s.legendRow}>
      <View style={s.legendItem}>
        <View style={{ width: 22, height: 15, borderRadius: 4, backgroundColor: tk.base, borderWidth: 1, borderColor: t.muted, borderStyle: 'dashed' }} />
        <Text v="caption">{noTrainingLabel}</Text>
      </View>
      <View style={s.legendItem} accessible accessibilityLabel={`${lowLabel} to ${highLabel}`}>
        <Text v="caption">{lowLabel}</Text>
        <Svg width={120} height={14}>
          <Defs>
            <LinearGradient id="heat-grad" x1="0" y1="0" x2="1" y2="0">
              {Array.from({ length: n }, (_, i) => (
                <Stop key={i} offset={i / (n - 1)} stopColor={heatColour(i / (n - 1))} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect width={120} height={14} rx={7} fill="url(#heat-grad)" />
        </Svg>
        <Text v="caption">{highLabel}</Text>
      </View>
    </View>
  );
}

export function AnatomyInfoCard({ muscle, role, valueText }: { muscle: FineMuscleId | null | undefined; role?: MapRole; valueText?: string }) {
  const t = useTheme();
  const box = [s.card, { backgroundColor: t.surface, borderColor: t.border }];
  if (!muscle) {
    return (
      <View style={box} accessibilityLiveRegion="polite">
        <Text v="small" tone="muted">
          Select a muscle on the body map to see what it does.
        </Text>
      </View>
    );
  }
  const m = FINE_MUSCLE_BY_ID[muscle];
  const meta = [role && role.charAt(0).toUpperCase() + role.slice(1), valueText].filter(Boolean).join(' · ');
  return (
    <View style={box} accessibilityLiveRegion="polite">
      <Text v="label" tone="muted">
        {m.group}
      </Text>
      <Text v="heading" style={{ marginTop: 2 }}>
        {m.label}
      </Text>
      {meta ? (
        <Text v="caption" tone="muted" style={{ marginTop: 4 }}>
          {meta}
        </Text>
      ) : null}
      <Text v="body" style={{ marginTop: 8 }}>
        {m.blurb}
      </Text>
      {m.note ? (
        <Text v="small" tone="muted" style={{ marginTop: 8 }}>
          {m.note}
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  pill: { position: 'absolute', top: 0, alignSelf: 'center', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  toggle: { flexDirection: 'row', borderRadius: radius.pill, borderWidth: 1, padding: 4 },
  toggleBtn: { borderRadius: radius.pill, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 16, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { borderCurve: 'continuous', borderRadius: radius.lg, borderWidth: 1, padding: 16 },
});

export default AnatomyMap;
