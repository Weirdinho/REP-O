import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, Text as RNText, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Pressable } from 'react-native';
import { useTheme, fonts } from '@/theme';
import { Icon, Text, success, tap } from '@/components/ui';
import {
  inlineText,
  outlineWorthy,
  parseRichText,
  richTextToClipboard,
  type Block,
  type CalloutKind,
  type ExerciseCard,
  type Inline,
  type ListItem,
  type MetricKind,
} from '@shared/utils/richText';

/**
 * Native renderer for AI replies. Uses the same parser as the website (src/utils/richText.ts), so the
 * two always show the same structure. Everything is a React Native <Text>/<View>, never HTML.
 */

type Palette = ReturnType<typeof useTheme>;
export type ViewHandle = React.ElementRef<typeof View>;

const metricColors = (t: Palette, kind: MetricKind): { bg: string; fg: string } => {
  const dark = t.isDark;
  switch (kind) {
    case 'sets': return { bg: dark ? 'rgba(183,243,107,0.16)' : 'rgba(183,243,107,0.45)', fg: dark ? '#B7F36B' : '#1d3a05' };
    case 'rest': return { bg: 'rgba(14,165,233,0.14)', fg: dark ? '#7DD3FC' : '#075985' };
    case 'load': return { bg: 'rgba(245,158,11,0.16)', fg: dark ? '#FCD34D' : '#78350F' };
    case 'rpe': return { bg: 'rgba(217,70,239,0.14)', fg: dark ? '#F0ABFC' : '#701A75' };
    default: return { bg: dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)', fg: t.text };
  }
};

const Inlines: React.FC<{ nodes: Inline[]; size?: number; color?: string }> = ({ nodes, size, color }) => {
  const t = useTheme();
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return n.v;
          case 'br':
            return '\n';
          case 'strong':
            return (
              <RNText key={i} style={{ fontFamily: fonts.bodyBold, color: color ?? t.text }}>
                <Inlines nodes={n.c} size={size} color={color} />
              </RNText>
            );
          case 'em':
            return (
              <RNText key={i} style={{ fontStyle: 'italic' }}>
                <Inlines nodes={n.c} size={size} color={color} />
              </RNText>
            );
          case 'code':
            return (
              <RNText key={i} style={{ fontFamily: fonts.mono, fontSize: (size ?? 15) - 1, backgroundColor: t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)' }}>
                {` ${n.v} `}
              </RNText>
            );
          case 'link':
            return (
              <RNText
                key={i}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(n.href).catch(() => {})}
                style={{ color: t.isDark ? t.accent : '#2c5208', textDecorationLine: 'underline', fontFamily: fonts.bodySemi }}
              >
                <Inlines nodes={n.c} size={size} color={color} />
              </RNText>
            );
          case 'metric': {
            const c = metricColors(t, n.kind);
            return (
              <RNText key={i} style={{ fontFamily: fonts.bodyBold, color: c.fg, backgroundColor: c.bg }}>
                {`\u00A0${n.v.replace(/ /g, '\u00A0')}\u00A0`}
              </RNText>
            );
          }
          default:
            return null;
        }
      })}
    </>
  );
};

const CopyButton: React.FC<{ getText: () => string; label: string; light?: boolean }> = ({ getText, label, light }) => {
  const t = useTheme();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const press = async () => {
    try {
      await Clipboard.setStringAsync(getText());
      success();
      setState('copied');
    } catch {
      setState('failed');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };
  const color = state === 'copied' ? (light ? '#B7F36B' : t.accentText) : light ? '#C8CFC9' : t.muted;
  return (
    <Pressable
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={state === 'copied' ? 'Copied' : label}
      accessibilityLiveRegion="polite"
      hitSlop={8}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={state === 'copied' ? 'checkmark' : 'copy-outline'} size={15} color={color} />
      <RNText style={{ fontFamily: fonts.bodySemi, fontSize: 12, color }}>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy'}</RNText>
    </Pressable>
  );
};

const Para: React.FC<{ nodes: Inline[]; v?: 'body' | 'small'; muted?: boolean }> = ({ nodes, v = 'body', muted }) => (
  <Text selectable v={v} tone={muted ? 'muted' : 'text'} style={{ lineHeight: v === 'body' ? 23 : 19 }}>
    <Inlines nodes={nodes} size={v === 'body' ? 15 : 13} />
  </Text>
);

const CALLOUT: Record<CalloutKind, { icon: 'bulb-outline' | 'flag-outline' | 'information-circle-outline' | 'warning-outline'; bar: string; bg: (dark: boolean) => string }> = {
  tip: { icon: 'bulb-outline', bar: '#B7F36B', bg: (d) => (d ? 'rgba(183,243,107,0.10)' : 'rgba(183,243,107,0.22)') },
  takeaway: { icon: 'flag-outline', bar: '#B7F36B', bg: (d) => (d ? 'rgba(183,243,107,0.14)' : 'rgba(183,243,107,0.30)') },
  note: { icon: 'information-circle-outline', bar: '#929B94', bg: (d) => (d ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)') },
  warning: { icon: 'warning-outline', bar: '#F59E0B', bg: () => 'rgba(245,158,11,0.14)' },
};

const ExerciseCardView: React.FC<{ card: ExerciseCard; n: number; ordered: boolean; children?: React.ReactNode }> = ({ card, n, ordered, children }) => {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${card.name}. ${card.metrics.map((m) => m.v).join(', ')}`} style={{ borderCurve: 'continuous', borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: 12, flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
        {ordered ? <RNText style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: t.onAccent }}>{n}</RNText> : <Icon name="barbell-outline" size={15} color={t.onAccent} />}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text selectable v="bodyStrong" style={{ lineHeight: 20 }}>{card.name}</Text>
        {card.metrics.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {card.metrics.map((m, i) => {
              const c = metricColors(t, m.kind);
              return (
                <View key={i} style={{ backgroundColor: c.bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                  <RNText style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: c.fg }}>{m.v}</RNText>
                </View>
              );
            })}
          </View>
        )}
        {card.muscles && card.muscles.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
            {card.muscles.map((m) => (
              <View key={m} style={{ borderRadius: 999, borderWidth: 1, borderColor: t.border, paddingHorizontal: 8, paddingVertical: 2 }}>
                <RNText style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: t.soft }}>{m}</RNText>
              </View>
            ))}
          </View>
        ) : null}
        {card.note.length > 0 && inlineText(card.note).trim() ? <Para nodes={card.note} v="small" muted /> : null}
        {children}
      </View>
    </View>
  );
};

const MacroGrid: React.FC<{ items: ListItem[] }> = ({ items }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((it, i) => {
        const m = it.macro!;
        const pct = m.target ? Math.min(100, Math.round((m.value / m.target) * 100)) : null;
        return (
          <View key={i} accessible accessibilityLabel={`${m.label} ${m.value} ${m.unit}${m.target ? ` of ${m.target}, ${pct} percent` : ''}`} style={{ flexGrow: 1, flexBasis: '45%', borderCurve: 'continuous', borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: 10 }}>
            <Text v="label" tone="muted">{m.label}</Text>
            <Text v="heading" style={{ marginTop: 2 }}>
              {m.value.toLocaleString('en-US', { maximumFractionDigits: 1 })}
              <RNText style={{ fontSize: 12, color: t.muted }}>{` ${m.unit}`}</RNText>
            </Text>
            {pct !== null && m.target ? (
              <>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: t.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)', marginTop: 6, overflow: 'hidden' }}>
                  <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: t.accent }} />
                </View>
                <Text v="caption" tone="muted" style={{ marginTop: 4 }}>{`of ${m.target.toLocaleString('en-US')} ${m.unit} · ${pct}%`}</Text>
              </>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

const percentOf = (cell: Inline[]): number | null => {
  const m = /^(\d{1,3}(?:\.\d+)?)\s?%$/.exec(inlineText(cell).trim());
  return m ? Math.min(100, parseFloat(m[1])) : null;
};

const TableView: React.FC<{ b: Extract<Block, { t: 'table' }> }> = ({ b }) => {
  const t = useTheme();
  const cols = b.head.length;
  const colW = cols <= 2 ? 150 : cols === 3 ? 120 : 104;
  const percentCols = b.head.map((_, c) => b.rows.some((r) => percentOf(r[c] ?? []) !== null) && b.rows.every((r) => !inlineText(r[c] ?? []).trim() || percentOf(r[c] ?? []) !== null));
  const headless = b.head.every((h) => !inlineText(h).trim());
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ borderCurve: 'continuous', borderRadius: 14, borderWidth: 1, borderColor: t.border }} contentContainerStyle={{ minWidth: '100%' }}>
      <View style={{ minWidth: '100%' }}>
        {!headless && (
          <View style={{ flexDirection: 'row', backgroundColor: t.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }}>
            {b.head.map((h, i) => (
              <View key={i} style={{ width: colW, paddingHorizontal: 10, paddingVertical: 8 }}>
                <Text v="label" tone="muted" style={{ textAlign: b.align[i] }}>{inlineText(h)}</Text>
              </View>
            ))}
          </View>
        )}
        {b.rows.map((r, ri) => (
          <View key={ri} style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: t.border }}>
            {r.map((c, ci) => {
              const pct = percentCols[ci] ? percentOf(c) : null;
              return (
                <View key={ci} style={{ width: colW, paddingHorizontal: 10, paddingVertical: 9 }}>
                  {pct !== null ? (
                    <View style={{ gap: 4 }}>
                      <Text v="small" style={{ fontFamily: fonts.bodyBold }}>{inlineText(c).trim()}</Text>
                      <View style={{ height: 5, borderRadius: 3, backgroundColor: t.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)', overflow: 'hidden' }}>
                        <View style={{ width: `${pct}%`, height: 5, backgroundColor: t.accent }} />
                      </View>
                    </View>
                  ) : (
                    <Text selectable v="small" style={{ textAlign: b.align[ci], fontFamily: ci === 0 ? fonts.bodyBold : fonts.body }}>
                      <Inlines nodes={c} size={13} />
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

const Blocks: React.FC<{ blocks: Block[] }> = ({ blocks }) => (
  <>
    {blocks.map((b, i) => (
      <BlockView key={i} b={b} />
    ))}
  </>
);

const BlockView: React.FC<{ b: Block }> = ({ b }) => {
  const t = useTheme();
  switch (b.t) {
    case 'heading':
      if (b.level <= 2)
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }} accessibilityRole="header">
            <View style={{ width: 4, height: 16, borderRadius: 2, backgroundColor: t.accent }} />
            <Text v="heading" style={{ flex: 1 }}><Inlines nodes={b.c} size={17} /></Text>
          </View>
        );
      if (b.level === 3) return <Text v="bodyStrong" accessibilityRole="header"><Inlines nodes={b.c} /></Text>;
      return <Text v="label" tone="muted" accessibilityRole="header">{inlineText(b.c)}</Text>;
    case 'p':
      return <Para nodes={b.c} />;
    case 'hr':
      return <View style={{ height: 1, backgroundColor: t.border }} />;
    case 'code':
      return (
        <View style={{ borderCurve: 'continuous', borderRadius: 12, backgroundColor: '#0B0D0C', overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.10)' }}>
            <RNText style={{ fontFamily: fonts.mono, fontSize: 10, color: '#929B94', textTransform: 'uppercase' }}>{b.lang || 'code'}</RNText>
            {!b.open ? <CopyButton getText={() => b.v} label="Copy code" light /> : <View style={{ height: 36 }} />}
          </View>
          <ScrollView horizontal contentContainerStyle={{ padding: 12 }}>
            <RNText selectable style={{ fontFamily: fonts.mono, fontSize: 12, lineHeight: 18, color: '#E6EAE5' }}>{b.v}</RNText>
          </ScrollView>
        </View>
      );
    case 'chips':
      return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <Text v="label" tone="muted">{b.label}</Text>
          {b.items.map((c) => (
            <View key={c} style={{ borderRadius: 999, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text v="caption">{c}</Text>
            </View>
          ))}
        </View>
      );
    case 'table':
      return <TableView b={b} />;
    case 'callout': {
      const s = CALLOUT[b.kind];
      return (
        <View accessibilityRole="summary" style={{ borderLeftWidth: 4, borderLeftColor: s.bar, backgroundColor: s.bg(t.isDark), borderCurve: 'continuous', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 6 }}>
          {b.title ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name={s.icon} size={15} color={b.kind === 'warning' ? '#F59E0B' : t.accentText} />
              <Text v="label" tone="soft">{b.title}</Text>
            </View>
          ) : null}
          <Blocks blocks={b.c} />
        </View>
      );
    }
    case 'list': {
      if (b.variant === 'exercises')
        return (
          <View style={{ gap: 8 }}>
            {b.items.map((it, i) =>
              it.card ? (
                <ExerciseCardView key={i} card={it.card} n={b.start + i} ordered={b.ordered}>
                  {it.children.length > 0 ? <View style={{ gap: 6 }}><Blocks blocks={it.children} /></View> : null}
                </ExerciseCardView>
              ) : (
                <View key={i} style={{ borderCurve: 'continuous', borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: t.border, padding: 12 }}>
                  <Para nodes={it.inline} />
                </View>
              ),
            )}
          </View>
        );
      if (b.variant === 'macros') return <MacroGrid items={b.items} />;
      return (
        <View style={{ gap: b.variant === 'steps' ? 10 : 6 }}>
          {b.items.map((it, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              {b.variant === 'steps' ? (
                <View style={{ width: 24, height: 24, borderCurve: 'continuous', borderRadius: 12, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                  <RNText style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: t.onAccent }}>{b.start + i}</RNText>
                </View>
              ) : (
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.isDark ? t.accent : '#7BB32E', marginTop: 10 }} />
              )}
              <View style={{ flex: 1, gap: 6 }}>
                <Para nodes={it.inline} />
                {it.children.length > 0 ? <Blocks blocks={it.children} /> : null}
              </View>
            </View>
          ))}
        </View>
      );
    }
    default:
      return null;
  }
};

export const RichResponse: React.FC<{
  content: string;
  streaming?: boolean;
  /** Show a Copy button under the reply. */
  copyable?: boolean;
  /** The reply was cut short (stopped, timed out or the connection dropped). */
  partial?: boolean;
  /** Enables the section outline: called with the heading's view so the parent list can scroll to it. */
  onJump?: (view: ViewHandle) => void;
}> = ({ content, streaming, copyable, partial, onJump }) => {
  const t = useTheme();
  const doc = useMemo(() => parseRichText(content), [content]);
  const [open, setOpen] = useState(false);
  const headingRefs = useRef<Record<string, ViewHandle | null>>({});
  const showOutline = !!onJump && !streaming && outlineWorthy(doc);
  return (
    <View style={{ gap: 12 }}>
      {showOutline && (
        <View style={{ gap: 6 }}>
          <Pressable
            onPress={() => { tap(); setOpen((v) => !v); }}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`${doc.headings.length} sections. ${open ? 'Collapse' : 'Expand'} outline`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, alignSelf: 'flex-start' }}
          >
            <Icon name="list-outline" size={15} color={t.muted} />
            <RNText style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: t.muted }}>{`${doc.headings.length} sections`}</RNText>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={t.muted} />
          </Pressable>
          {open && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {doc.headings.map((h) => (
                <Pressable
                  key={h.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to ${h.text}`}
                  onPress={() => {
                    tap();
                    const v = headingRefs.current[h.id];
                    if (v) onJump(v);
                  }}
                  style={{ borderRadius: 999, borderWidth: 1, borderColor: t.border, paddingHorizontal: 10, paddingVertical: 6 }}
                >
                  <RNText style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: t.text }}>{h.text}</RNText>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
      {doc.blocks.map((b, i) =>
        b.t === 'heading' ? (
          <View key={i} ref={(r) => { headingRefs.current[b.id] = r; }} collapsable={false}>
            <BlockView b={b} />
          </View>
        ) : (
          <BlockView key={i} b={b} />
        ),
      )}
      {streaming ? <View style={{ width: 6, height: 16, borderRadius: 3, backgroundColor: t.accent }} /> : null}
      {partial && !streaming ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="alert-circle-outline" size={15} color="#F59E0B" />
          <Text v="caption" tone="muted" style={{ flex: 1 }}>This answer was cut short and is shown as received.</Text>
        </View>
      ) : null}
      {copyable && !streaming && content.trim() ? (
        <View style={{ alignItems: 'flex-end', marginBottom: -6 }}>
          <CopyButton getText={() => richTextToClipboard(doc)} label="Copy response" />
        </View>
      ) : null}
    </View>
  );
};

export default RichResponse;
