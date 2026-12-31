/** Pure geometry for the draggable AI Coach button, shared by the web and native implementations. */

export interface Point { x: number; y: number }
/** Allowed range for the button's top-left corner. */
export interface Bounds { minX: number; maxX: number; minY: number; maxY: number }
/** Position as a fraction of the free range (0 = min edge, 1 = max edge): survives resizes and rotation. */
export interface FabRatio { fx: number; fy: number }

/** Default: bottom-right corner of the free area. */
export const DEFAULT_FAB_RATIO: FabRatio = { fx: 1, fy: 1 };
/** Pointer travel (px) before a press counts as a drag instead of a tap. */
export const DRAG_THRESHOLD = 6;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Bounds from the viewport size, button size, margin and the space reserved by app chrome (header, nav, sidebar, safe areas). */
export function computeBounds(
  viewport: { width: number; height: number },
  size: number,
  margin: number,
  inset: { top: number; right: number; bottom: number; left: number },
): Bounds {
  const minX = inset.left + margin;
  const minY = inset.top + margin;
  const maxX = Math.max(minX, viewport.width - inset.right - margin - size);
  const maxY = Math.max(minY, viewport.height - inset.bottom - margin - size);
  return { minX, maxX, minY, maxY };
}

export function clampPoint(p: Point, b: Bounds): Point {
  return { x: clamp(p.x, b.minX, b.maxX), y: clamp(p.y, b.minY, b.maxY) };
}

export function toRatio(p: Point, b: Bounds): FabRatio {
  const rx = b.maxX - b.minX;
  const ry = b.maxY - b.minY;
  const c = clampPoint(p, b);
  return { fx: rx > 0 ? (c.x - b.minX) / rx : 1, fy: ry > 0 ? (c.y - b.minY) / ry : 1 };
}

export function fromRatio(r: FabRatio, b: Bounds): Point {
  const fx = clamp(r.fx, 0, 1);
  const fy = clamp(r.fy, 0, 1);
  return { x: b.minX + fx * (b.maxX - b.minX), y: b.minY + fy * (b.maxY - b.minY) };
}

/** Snap to whichever side edge is nearer, keeping the vertical position. The button stays fully visible. */
export function snapToSide(p: Point, b: Bounds): Point {
  const c = clampPoint(p, b);
  const mid = (b.minX + b.maxX) / 2;
  return { x: c.x < mid ? b.minX : b.maxX, y: c.y };
}

export function isDrag(dx: number, dy: number, threshold = DRAG_THRESHOLD): boolean {
  return Math.hypot(dx, dy) > threshold;
}

/** Validates a stored position (JSON) and returns null for anything unusable. */
export function parseStoredRatio(raw: string | null | undefined): FabRatio | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<FabRatio>;
    if (typeof v.fx === 'number' && typeof v.fy === 'number' && Number.isFinite(v.fx) && Number.isFinite(v.fy)) {
      return { fx: clamp(v.fx, 0, 1), fy: clamp(v.fy, 0, 1) };
    }
  } catch {
    // fall through
  }
  return null;
}

export function stepWithKey(p: Point, key: string, step: number): Point | null {
  switch (key) {
    case 'ArrowLeft': return { x: p.x - step, y: p.y };
    case 'ArrowRight': return { x: p.x + step, y: p.y };
    case 'ArrowUp': return { x: p.x, y: p.y - step };
    case 'ArrowDown': return { x: p.x, y: p.y + step };
    default: return null;
  }
}

/** How far past the edge limit a drag must go before letting go tucks the button away. */
export const TUCK_OVERSHOOT = 22;
export const TAB_WIDTH = 24;
/** The side a drag was pushed past, or null when it ended normally. `raw` is the position before clamping. */
export function tuckSide(raw: Point, b: Bounds): 'left' | 'right' | null {
  return raw.x <= b.minX - TUCK_OVERSHOOT ? 'left' : raw.x >= b.maxX + TUCK_OVERSHOOT ? 'right' : null;
}
/** Tucked, only a slim tab stays at the edge of the screen, at the same height. */
export function tabPoint(p: Point, b: Bounds, size: number, margin: number): Point {
  const c = clampPoint(p, b);
  return { x: c.x < (b.minX + b.maxX) / 2 ? b.minX - margin : b.maxX + margin + size - TAB_WIDTH, y: c.y };
}
/** After a small height change (a browser toolbar showing or hiding) the button keeps its distance to the nearer edge instead of drifting. */
export function anchorToEdge(p: Point, before: Bounds, after: Bounds): Point {
  const nearBottom = p.y - before.minY > before.maxY - p.y;
  return clampPoint({ x: p.x, y: nearBottom ? after.maxY - (before.maxY - p.y) : after.minY + (p.y - before.minY) }, after);
}
/** The last part of a path, about `length` px: shows which way a drag was going when it ended, however it began. */
export function lastStretch(path: Point[], length = 40): Point[] {
  let sum = 0, i = path.length - 1;
  while (i > 0 && sum < length) { sum += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y); i -= 1; }
  return path.slice(i);
}
