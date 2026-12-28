import React, { useId } from 'react';
import { GLYPHS } from '../../data/badgeGlyphs';
import { LOCKED_STYLE, RARITY_STYLE, shapeFor } from '../../data/badgeArt';
import type { BadgeRarity } from '../../types/engagement.ts';

/**
 * Collectible badge artwork. Silhouette and metal change with rarity (round, hexagon, shield, octagon, sunburst), the
 * glyph comes from the badge's own icon, and small pips along the bottom show the tier within its ladder.
 * Decorative: the surrounding card carries the accessible name.
 */
export const BadgeArt: React.FC<{
  glyph: string;
  rarity: BadgeRarity;
  locked?: boolean;
  tier?: number;
  tiers?: number;
  size?: number;
  glow?: boolean;
  className?: string;
}> = ({ glyph, rarity, locked = false, tier, tiers, size = 72, glow = false, className }) => {
  const id = useId().replace(/:/g, '');
  const s = RARITY_STYLE[rarity];
  const frame = locked ? LOCKED_STYLE.frame : s.frame;
  const plate = locked ? LOCKED_STYLE.plate : s.plate;
  const accent = locked ? LOCKED_STYLE.accent : s.accent;
  const shape = shapeFor(rarity);
  const path = GLYPHS[glyph] ?? GLYPHS.star;
  const pips = tier && tiers && tiers > 1 ? Array.from({ length: Math.min(tiers, 7) }, (_, i) => i) : [];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false" className={className} style={glow && !locked ? { filter: `drop-shadow(0 0 ${Math.round(size / 8)}px ${s.glow}88)` } : undefined}>
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={frame[0]} />
          <stop offset="1" stopColor={frame[1]} />
        </linearGradient>
        <linearGradient id={`p${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={plate[0]} />
          <stop offset="1" stopColor={plate[1]} />
        </linearGradient>
        <radialGradient id={`h${id}`} cx="0.35" cy="0.25" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity={locked ? 0.05 : 0.22} />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {shape.outer ? <polygon points={shape.outer} fill={`url(#f${id})`} stroke={frame[1]} strokeWidth="1" strokeLinejoin="round" /> : <circle cx="50" cy="50" r="47" fill={`url(#f${id})`} stroke={frame[1]} strokeWidth="1" />}
      {shape.inner ? <polygon points={shape.inner} fill={`url(#p${id})`} stroke={frame[0]} strokeOpacity="0.55" strokeWidth="1" strokeLinejoin="round" /> : <circle cx="50" cy="50" r="38" fill={`url(#p${id})`} stroke={frame[0]} strokeOpacity="0.55" strokeWidth="1" />}
      {shape.outer ? <polygon points={shape.outer} fill={`url(#h${id})`} /> : <circle cx="50" cy="50" r="47" fill={`url(#h${id})`} />}
      {!locked && shape.gems.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" fill={s.accent} stroke={frame[1]} strokeWidth="0.8" />)}
      <g transform="translate(29 27) scale(1.83)" fill="none" stroke={accent} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" opacity={locked ? 0.7 : 1}>
        {path.split(' M').map((d, i) => <path key={i} d={i === 0 ? d : `M${d}`} />)}
      </g>
      {pips.length > 0 && (
        <g>
          {pips.map((i) => {
            const n = pips.length;
            const x = 50 + (i - (n - 1) / 2) * 7;
            return <circle key={i} cx={x} cy="86" r="2.3" fill={i < (tier ?? 0) && !locked ? s.accent : 'transparent'} stroke={locked ? LOCKED_STYLE.accent : s.accent} strokeWidth="0.9" opacity={i < (tier ?? 0) ? 1 : 0.55} />;
          })}
        </g>
      )}
      {locked && (
        <g transform="translate(38 56)" fill="none" stroke="#9AA39D" strokeWidth="2" strokeLinecap="round" opacity="0.9">
          <rect x="0" y="6" width="24" height="17" rx="3" fill="#2D3330" />
          <path d="M5 6V3a7 7 0 0 1 14 0v3" />
        </g>
      )}
    </svg>
  );
};
