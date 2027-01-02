/** Changes of page with a short movement, where the browser can do it (index.css, "Page transitions"). Everywhere else the page simply changes. */
import { addTransitionType, startTransition } from 'react';

/** tab: between places side by side. in, out: into something and back. */
export type Glide = 'tab' | 'in' | 'out';

export function glide(kind: Glide, update: () => void): void {
  // A new wish does not wait for the last movement: that one jumps to its end. (skipTransition() would do it too, but React reports it as an error.)
  for (const a of document.getAnimations?.() ?? []) if ((a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) a.finish();
  startTransition(() => { addTransitionType(kind); update(); });
}
