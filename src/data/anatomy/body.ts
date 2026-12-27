/**
 * Anatomical body map data shared by the web (`src/components/anatomy`) and native (`mobile/src/components/anatomy`) apps.
 *
 * Geometry lives in the generated `bodyPathsFront.ts` / `bodyPathsBack.ts` (derived from react-native-body-highlighter,
 * MIT, see THIRD_PARTY_NOTICES.md). This module turns it into drawable regions keyed by `FineMuscleId`, plus pure helpers.
 *
 * Conventions:
 *  - Both views share one viewBox size (660 x 1276), each with its own origin, so toggling front/back does not jump.
 *  - `side` is always 'both': every region holds the left and right muscle together (they are loaded together).
 *  - Region paths are exact outlines (no overlap); thin gaps between them are part of the geometry.
 */
import { FINE_MUSCLES, FINE_MUSCLE_BY_ID, type BodyView, type FineMuscleId } from './muscles.ts';
import { FRONT_GEOMETRY, type RawViewGeometry } from './bodyPathsFront.ts';
import { BACK_GEOMETRY } from './bodyPathsBack.ts';

export type { BodyView, FineMuscleId } from './muscles.ts';

export interface BodyRegion {
  id: FineMuscleId;
  view: BodyView;
  /** SVG path `d` strings (left and right sides, plus separate fibres where the muscle has several). */
  paths: string[];
  side: 'left' | 'right' | 'both';
  /** Point inside the region where a label or tooltip is anchored (viewBox units). */
  labelAnchor: { x: number; y: number };
  /** Approximate thickness of the largest piece (viewBox units). Native uses it to widen the tap target of thin regions. */
  thickness: number;
}

export interface ContextShape {
  id: string;
  paths: string[];
}

export interface BodyViewData {
  view: BodyView;
  /** `minX minY width height` for the `viewBox` attribute. */
  viewBox: string;
  width: number;
  height: number;
  minX: number;
  minY: number;
  /** Union outline of the whole figure; draw it stroked and filled with the dim body tone beneath the regions. */
  silhouette: string;
  regions: BodyRegion[];
  /** Head, hands, feet, knees: drawn dim, not selectable. */
  context: ContextShape[];
}

function build(view: BodyView, g: RawViewGeometry): BodyViewData {
  const [minX, minY, width, height] = g.viewBox;
  // Keep the order of FINE_MUSCLES so rendering and tab order are stable and grouped (chest, shoulders, arms...).
  const regions: BodyRegion[] = [];
  for (const m of FINE_MUSCLES) {
    const r = g.regions[m.id];
    if (!r) continue;
    regions.push({ id: m.id, view, paths: r.paths, side: 'both', labelAnchor: { x: r.anchor[0], y: r.anchor[1] }, thickness: r.thickness });
  }
  return {
    view,
    viewBox: `${minX} ${minY} ${width} ${height}`,
    width,
    height,
    minX,
    minY,
    silhouette: g.silhouette,
    regions,
    context: Object.entries(g.context).map(([id, paths]) => ({ id, paths })),
  };
}

export const BODY: Record<BodyView, BodyViewData> = {
  front: build('front', FRONT_GEOMETRY),
  back: build('back', BACK_GEOMETRY),
};

export const BODY_VIEWS: BodyView[] = ['front', 'back'];

export function regionsForView(view: BodyView): BodyRegion[] {
  return BODY[view].regions;
}

/** Views in which a muscle is actually drawn (from the geometry, not from the metadata). */
export function viewsForMuscle(id: FineMuscleId): BodyView[] {
  return BODY_VIEWS.filter((v) => BODY[v].regions.some((r) => r.id === id));
}

/**
 * Which view shows the most of the given muscles. Ties (and an empty list) go to the front view.
 * A muscle drawn in both views counts for both.
 */
export function nearestView(muscleIds: Iterable<FineMuscleId>): BodyView {
  let front = 0;
  let back = 0;
  const seen = new Set<FineMuscleId>();
  for (const id of muscleIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const v = viewsForMuscle(id);
    if (v.includes('front')) front++;
    if (v.includes('back')) back++;
  }
  return back > front ? 'back' : 'front';
}

/** Short names for labels and compact UIs (the full labels in muscles.ts are descriptive and long). */
export const SHORT_LABELS: Record<FineMuscleId, string> = {
  pec_upper: 'Upper chest', pec_mid: 'Mid chest', pec_lower: 'Lower chest',
  delt_front: 'Front delt', delt_side: 'Side delt', delt_rear: 'Rear delt',
  biceps: 'Biceps', triceps_long: 'Triceps (long)', triceps_lateral: 'Triceps (side)',
  forearm_flexors: 'Forearm flexors', forearm_extensors: 'Forearm extensors', brachioradialis: 'Brachioradialis',
  traps_upper: 'Upper traps', traps_mid: 'Mid traps', traps_lower: 'Lower traps', lats: 'Lats',
  rhomboids: 'Rhomboids', rotator_cuff: 'Rotator cuff', erector_spinae: 'Lower back',
  abs_upper: 'Upper abs', abs_lower: 'Lower abs', obliques: 'Obliques', serratus: 'Serratus',
  glute_max: 'Glute max', glute_med: 'Glute med', hip_adductors: 'Adductors', hip_flexors: 'Hip flexors',
  rectus_femoris: 'Rectus femoris', vastus_lateralis: 'Outer quad', vastus_medialis: 'Inner quad',
  hamstrings_lateral: 'Outer hamstring', hamstrings_medial: 'Inner hamstring',
  gastrocnemius: 'Calf', soleus: 'Soleus', tibialis_anterior: 'Shin', neck: 'Neck',
};

/** Label for a muscle in spoken and tooltip text. Uses the full taxonomy label. */
export function muscleLabel(id: FineMuscleId): string {
  return FINE_MUSCLE_BY_ID[id].label;
}

// ---------------------------------------------------------------------------------------------------------------------
// Heatmap colour scale
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Sequential scale, indigo -> teal -> green -> the brand lime. Lightness rises steadily with the value, so order is
 * readable without relying on hue alone, and every step stays distinguishable from the neutral 'no training' tone in both
 * the dark and light themes (regions also carry a dark outline, which keeps the light end visible on a light page).
 */
export const HEAT_STOPS: readonly (readonly [number, number, number])[] = [
  [0x4a, 0x4e, 0xb0], // t=0 indigo
  [0x2a, 0x7f, 0xb4], // t=.25 blue
  [0x2f, 0xb0, 0x8a], // t=.5 teal-green
  [0x7d, 0xd0, 0x4f], // t=.75 green
  [0xc9, 0xf5, 0x5c], // t=1 lime
];

const toHex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** Heat colour for `t` in 0..1 (clamped; NaN is treated as 0). Returns `#rrggbb`. Pure. */
export function heatColour(t: number): string {
  const x = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  const f = x * (HEAT_STOPS.length - 1);
  const i = Math.min(HEAT_STOPS.length - 2, Math.floor(f));
  const k = f - i;
  const a = HEAT_STOPS[i];
  const b = HEAT_STOPS[i + 1];
  return `#${toHex(a[0] + (b[0] - a[0]) * k)}${toHex(a[1] + (b[1] - a[1]) * k)}${toHex(a[2] + (b[2] - a[2]) * k)}`;
}

/** Relative luminance (WCAG) of a `#rrggbb` colour; exposed for tests and contrast checks. */
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// ---------------------------------------------------------------------------------------------------------------------
// Shared presentation helpers (used identically by the web and native components)
// ---------------------------------------------------------------------------------------------------------------------

export type MapMode = 'targeting' | 'heatmap';
export type MapRole = 'primary' | 'secondary' | 'stabiliser';

export const ROLE_LABEL: Record<MapRole, string> = { primary: 'primary muscle', secondary: 'secondary muscle', stabiliser: 'stabiliser' };

/** Clamp an intensity to 0..1 (undefined, NaN and negatives are 'no training'). */
export function clamp01(v: number | undefined): number {
  return v !== undefined && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/**
 * Spoken / tooltip description of one region, e.g. 'Upper chest (clavicular pec), primary muscle' or
 * 'Upper chest (clavicular pec), 7.5 effective sets'. `valueText` wins over the generic fallback for heatmaps.
 */
export function describeRegion(
  id: FineMuscleId,
  mode: MapMode,
  role: MapRole | undefined,
  intensity: number | undefined,
  valueText?: string,
): string {
  const label = FINE_MUSCLE_BY_ID[id].label;
  if (mode === 'targeting') return role ? `${label}, ${ROLE_LABEL[role]}` : label;
  if (valueText) return `${label}, ${valueText}`;
  const t = clamp01(intensity);
  return t > 0 ? `${label}, ${Math.round(t * 100)}% of your highest muscle` : `${label}, no training`;
}
