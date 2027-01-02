/**
 * Rules for dragging a bottom sheet, shared by the web app and the phone app. Pure, no DOM.
 *
 * A downward pull belongs to the sheet only when it starts on the handle or title, or inside content that was already at its top and at rest.
 * A gesture that starts as a scroll stays a scroll until the finger lifts, so scrolling back up quickly can never throw the sheet away.
 */
export const SHEET_SLOP = 6;
/** Content that moved this recently is still coasting: a touch then is there to stop or continue the scroll. */
export const COAST_MS = 140;

export type Intent = 'wait' | 'drag' | 'leave';
export interface PullStart {
  /** On the handle or title area. */
  grip: boolean;
  /** Every scrollable area under the finger is at its top. */
  atTop: boolean;
  /** Milliseconds since that content last scrolled. */
  sinceScroll: number;
  /** Started on something that uses the finger itself: a slider, a text field, a map. */
  control: boolean;
}
export function pullIntent(s: PullStart, dx: number, dy: number): Intent {
  if (s.control && !s.grip) return 'leave';
  if (Math.hypot(dx, dy) < SHEET_SLOP) return 'wait';
  if (Math.abs(dx) > Math.abs(dy)) return 'leave';
  if (s.grip) return 'drag';
  return dy > 0 && s.atTop && s.sinceScroll > COAST_MS ? 'drag' : 'leave';
}

/** Follows the finger exactly on the way down; gives a little and then resists on the way up. */
export const sheetOffset = (dy: number): number => (dy >= 0 ? dy : -18 * (1 - Math.exp(dy / 60)));

/** `velocity` in px/ms, positive downwards. A firm flick closes; so does pulling past about a third. Moving back up always cancels. */
export function shouldDismiss(offset: number, height: number, velocity: number): boolean {
  if (offset <= 0 || velocity < -0.15) return false;
  if (velocity > 0.4 && offset > 20) return true;
  return offset > Math.min(220, Math.max(72, height * 0.32));
}

/**
 * Speed over the last tenth of a second, so a pause before letting go counts as a stop. The time since the last movement only counts when it is
 * longer than the time between movements: on a device that draws slowly, a flick would otherwise look half as fast as it was.
 */
export function releaseVelocity(samples: ReadonlyArray<{ t: number; y: number }>, now: number): number {
  const recent = samples.filter((s) => now - s.t <= 100);
  if (recent.length < 2) return 0;
  const a = recent[0], b = recent[recent.length - 1];
  const took = b.t - a.t, pause = Math.max(0, now - b.t - took / (recent.length - 1));
  return took > 0 ? (b.y - a.y) / (took + pause) : 0;
}
/** The harder the flick, the faster it leaves. */
export const exitMs = (distance: number, velocity: number): number => Math.round(Math.min(280, Math.max(140, velocity > 0.2 ? distance / velocity : 280)));
