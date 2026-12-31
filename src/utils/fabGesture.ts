/**
 * Tells a tap, a drag and a page scroll apart for the floating AI Coach button. Pure rules, no DOM.
 *
 * Mouse: a drag starts after a few pixels, as on any desktop.
 * Touch and pen: a thumb always wobbles, and a finger that lands on the button may only want to scroll. So the button is picked up either by
 * resting on it for a moment, or by pulling it clearly sideways (the page never scrolls sideways). A quick up or down swipe belongs to the page.
 */
export const TOUCH_SLOP = 10;
export const MOUSE_SLOP = 4;
export const HOLD_MS = 160;

export type Phase = 'pressed' | 'held' | 'dragging' | 'scrolling';
export interface Gesture {
  id: number;
  touch: boolean;
  phase: Phase;
  startX: number;
  startY: number;
  /** Where the pointer was when the drag began: measuring from here keeps the button from jumping by the distance already travelled. */
  fromX: number;
  fromY: number;
}

export const beginGesture = (id: number, touch: boolean, x: number, y: number): Gesture => ({ id, touch, phase: 'pressed', startX: x, startY: y, fromX: x, fromY: y });
/** The finger rested on the button: from now on every move is a drag. */
export const holdGesture = (g: Gesture): Gesture => (g.phase === 'pressed' ? { ...g, phase: 'held' } : g);

export function moveGesture(g: Gesture, x: number, y: number): Gesture {
  if (g.phase === 'dragging' || g.phase === 'scrolling') return g;
  const dx = x - g.startX, dy = y - g.startY;
  if (Math.hypot(dx, dy) <= (g.touch ? TOUCH_SLOP : MOUSE_SLOP)) return g;
  if (g.touch && g.phase === 'pressed' && Math.abs(dy) >= Math.abs(dx)) return { ...g, phase: 'scrolling' };
  return { ...g, phase: 'dragging', fromX: x, fromY: y };
}
export const isTap = (g: Gesture): boolean => g.phase === 'pressed' || g.phase === 'held';
/** The button has been picked up, so the page must stay still. */
export const ownsTouch = (g: Gesture | null): boolean => g?.phase === 'held' || g?.phase === 'dragging';
