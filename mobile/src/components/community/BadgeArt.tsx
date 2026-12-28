import React from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GLYPHS } from '@shared/data/badgeGlyphs';
import { LOCKED_STYLE, RARITY_STYLE, shapeFor } from '@shared/data/badgeArt';
import type { BadgeRarity } from '@shared/types/engagement';

/** Same artwork as the website (shared geometry), drawn with react-native-svg. Decorative; the card carries the accessible name. */
export const BadgeArt: React.FC<{ glyph: string; rarity: BadgeRarity; locked?: boolean; tier?: number; tiers?: number; size?: number }> = ({ glyph, rarity, locked = false, tier, tiers, size = 72 }) => {
  const s = RARITY_STYLE[rarity];
  const frame = locked ? LOCKED_STYLE.frame : s.frame;
  const plate = locked ? LOCKED_STYLE.plate : s.plate;
  const accent = locked ? LOCKED_STYLE.accent : s.accent;
  const shape = shapeFor(rarity);
  const path = GLYPHS[glyph] ?? GLYPHS.star;
  const pips = tier && tiers && tiers > 1 ? Array.from({ length: Math.min(tiers, 7) }, (_, i) => i) : [];
  const k = `${rarity}${locked ? 'L' : 'U'}`;
  return (
    <Svg viewBox="0 0 100 100" width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={`f${k}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={frame[0]} /><Stop offset="1" stopColor={frame[1]} /></LinearGradient>
        <LinearGradient id={`p${k}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={plate[0]} /><Stop offset="1" stopColor={plate[1]} /></LinearGradient>
        <RadialGradient id={`h${k}`} cx="0.35" cy="0.25" r="0.8"><Stop offset="0" stopColor="#fff" stopOpacity={locked ? 0.05 : 0.22} /><Stop offset="1" stopColor="#fff" stopOpacity={0} /></RadialGradient>
      </Defs>
      {shape.outer ? <Polygon points={shape.outer} fill={`url(#f${k})`} stroke={frame[1]} strokeWidth={1} strokeLinejoin="round" /> : <Circle cx={50} cy={50} r={47} fill={`url(#f${k})`} stroke={frame[1]} strokeWidth={1} />}
      {shape.inner ? <Polygon points={shape.inner} fill={`url(#p${k})`} stroke={frame[0]} strokeOpacity={0.55} strokeWidth={1} strokeLinejoin="round" /> : <Circle cx={50} cy={50} r={38} fill={`url(#p${k})`} stroke={frame[0]} strokeOpacity={0.55} strokeWidth={1} />}
      {shape.outer ? <Polygon points={shape.outer} fill={`url(#h${k})`} /> : <Circle cx={50} cy={50} r={47} fill={`url(#h${k})`} />}
      {!locked && shape.gems.map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={2.6} fill={s.accent} stroke={frame[1]} strokeWidth={0.8} />)}
      <G transform="translate(29 27) scale(1.83)" fill="none" stroke={accent} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" opacity={locked ? 0.7 : 1}>
        {path.split(' M').map((d, i) => <Path key={i} d={i === 0 ? d : `M${d}`} />)}
      </G>
      {pips.map((i) => {
        const x = 50 + (i - (pips.length - 1) / 2) * 7;
        return <Circle key={i} cx={x} cy={86} r={2.3} fill={i < (tier ?? 0) && !locked ? s.accent : 'transparent'} stroke={locked ? LOCKED_STYLE.accent : s.accent} strokeWidth={0.9} opacity={i < (tier ?? 0) ? 1 : 0.55} />;
      })}
      {locked ? (
        <G transform="translate(38 56)" fill="none" stroke="#9AA39D" strokeWidth={2} strokeLinecap="round" opacity={0.9}>
          <Rect x={0} y={6} width={24} height={17} rx={3} fill="#2D3330" />
          <Path d="M5 6V3a7 7 0 0 1 14 0v3" />
        </G>
      ) : null}
    </Svg>
  );
};

export const RARITY_COLOR: Record<BadgeRarity, { dark: string; light: string }> = {
  common: { dark: '#929B94', light: '#5A635C' },
  uncommon: { dark: '#5FD6A0', light: '#1F7A52' },
  rare: { dark: '#5BB8F0', light: '#1B6FA8' },
  epic: { dark: '#B79AF5', light: '#6B45C2' },
  legendary: { dark: '#F2C14E', light: '#9A6A00' },
};
