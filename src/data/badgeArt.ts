/**
 * Geometry and colour for badge artwork, shared by web (SVG) and native (react-native-svg) so the two look the same.
 * Each rarity has its own silhouette and metal; locked badges are drawn in muted steel with the glyph dimmed.
 */
import type { BadgeRarity } from '../types/engagement.ts';

export interface RarityStyle {
  label: string;
  /** Frame gradient, light to dark. */
  frame: [string, string];
  /** Inner plate gradient. */
  plate: [string, string];
  /** Glyph and highlight colour. */
  accent: string;
  glow: string;
}

export const RARITY_STYLE: Record<BadgeRarity, RarityStyle> = {
  common: { label: 'Common', frame: ['#D5DBD6', '#7E8A82'], plate: ['#2A302C', '#171B19'], accent: '#E8EDE9', glow: '#9AA59D' },
  uncommon: { label: 'Uncommon', frame: ['#8BE3B0', '#1E8F5A'], plate: ['#14352A', '#0C1D17'], accent: '#B9F5D2', glow: '#34D399' },
  rare: { label: 'Rare', frame: ['#8EC9FF', '#2563EB'], plate: ['#142A52', '#0B1630'], accent: '#C7E3FF', glow: '#60A5FA' },
  epic: { label: 'Epic', frame: ['#D2A8FF', '#7C3AED'], plate: ['#2B1650', '#160B2C'], accent: '#EBD9FF', glow: '#A78BFA' },
  legendary: { label: 'Legendary', frame: ['#FFE08A', '#D97706'], plate: ['#4A2E08', '#241504'], accent: '#FFF1C2', glow: '#FBBF24' },
};

export const LOCKED_STYLE = { frame: ['#4B534E', '#2D3330'] as [string, string], plate: ['#1E2321', '#141816'] as [string, string], accent: '#6B746E' };

const pt = (cx: number, cy: number, r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
};
const poly = (n: number, r: number, offset = 0) => Array.from({ length: n }, (_, i) => pt(50, 50, r, offset + (360 / n) * i)).join(' ');
const star = (n: number, outer: number, inner: number) =>
  Array.from({ length: n * 2 }, (_, i) => pt(50, 50, i % 2 === 0 ? outer : inner, (180 / n) * i)).join(' ');

export interface BadgeShape {
  /** Outer silhouette as an SVG polygon `points` string, or a circle when null. */
  outer: string | null;
  /** Inner plate. */
  inner: string | null;
  /** Decorative extras: small gems at points. */
  gems: Array<[number, number]>;
}

/** Common: round medal. Uncommon: hexagon. Rare: shield-cut pentagon. Epic: octagon with gems. Legendary: sunburst rosette. */
export function shapeFor(rarity: BadgeRarity): BadgeShape {
  switch (rarity) {
    case 'common':
      return { outer: null, inner: null, gems: [] };
    case 'uncommon':
      return { outer: poly(6, 47, 0), inner: poly(6, 38, 0), gems: [] };
    case 'rare':
      return { outer: '50,3 93,20 88,66 50,97 12,66 7,20', inner: '50,12 84,26 80,62 50,87 20,62 16,26', gems: [] };
    case 'epic':
      return { outer: poly(8, 47, 22.5), inner: poly(8, 38, 22.5), gems: [[50, 8], [92, 50], [50, 92], [8, 50]] };
    case 'legendary':
      return { outer: star(12, 48, 40), inner: poly(12, 34, 0), gems: [[50, 6], [94, 50], [50, 94], [6, 50]] };
  }
}
