import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, ChevronRight } from 'lucide-react';
import { HOLD_MS, beginGesture, holdGesture, isTap, moveGesture, ownsTouch, type Gesture } from '../utils/fabGesture';
import {
  anchorToEdge,
  clampPoint,
  computeBounds,
  DEFAULT_FAB_RATIO,
  fromRatio,
  parseStoredRatio,
  snapToSide,
  stepWithKey,
  tabPoint,
  lastStretch,
  toRatio,
  tuckSide,
  TAB_WIDTH,
  type Bounds,
  type FabRatio,
  type Point,
} from '../utils/fabPosition';

const SIZE = 52;
const MARGIN = 10;
const STORAGE_KEY = 'repwise_coach_fab_v1';

const TUCK_KEY = 'repwise_coach_fab_tucked';
const readTucked = () => { try { return localStorage.getItem(TUCK_KEY) === '1'; } catch { return false; } };

function readStored(): FabRatio | null {
  try {
    return parseStoredRatio(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}
function writeStored(r: FabRatio) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(r));
  } catch {
    // Private mode: the button simply returns to its default spot next visit.
  }
}

/** Notch, status bar and home indicator, read from the variables in index.css. */
function safeArea() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:var(--sat) var(--sar) var(--sab) var(--sal)';
  document.body.appendChild(el);
  const c = getComputedStyle(el), n = (v: string) => Number.parseFloat(v) || 0;
  const out = { top: n(c.paddingTop), right: n(c.paddingRight), bottom: n(c.paddingBottom), left: n(c.paddingLeft) };
  el.remove();
  return out;
}

/**
 * Space taken by fixed app chrome, found through [data-fab-avoid] markers so the button never covers navigation. The bars are measured by size, not
 * by where they are drawn at this moment: iOS moves them while the page bounces, and that must not move the button.
 */
function measureInsets() {
  const inset = safeArea();
  const vw = document.documentElement.clientWidth;
  document.querySelectorAll<HTMLElement>('[data-fab-avoid]').forEach((el) => {
    if (!el.offsetWidth || !el.offsetHeight) return;
    const side = el.dataset.fabAvoid;
    if (side === 'top') inset.top = Math.max(inset.top, el.offsetHeight);
    if (side === 'bottom') inset.bottom = Math.max(inset.bottom, el.offsetHeight);
    if (side === 'left') inset.left = Math.max(inset.left, Math.min(el.offsetWidth, vw / 2));
    // A bar of buttons that floats above the navigation, e.g. Save and Cancel while editing.
    if (side === 'bar') inset.bottom = Math.max(inset.bottom, (Number.parseFloat(getComputedStyle(el).bottom) || 0) + el.offsetHeight);
  });
  return inset;
}
const markers = () => Array.from(document.querySelectorAll('[data-fab-avoid="bar"], [data-fab-hide]'), (e) => (e as HTMLElement).dataset.fabAvoid ?? 'hide').join();

function measureBounds(): Bounds {
  return computeBounds(
    { width: document.documentElement.clientWidth, height: window.innerHeight },
    SIZE,
    MARGIN,
    measureInsets(),
  );
}

/**
 * Floating, draggable entry point to the existing AI Coach page. It only changes where the coach is opened from:
 * tapping calls `onOpen` (the same navigation the old header button used); no coach logic lives here.
 */
export const FloatingCoachButton: React.FC<{ onOpen: () => void; hidden?: boolean; layoutKey?: string }> = ({
  onOpen,
  hidden,
  layoutKey,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const ratio = useRef<FabRatio>(readStored() ?? DEFAULT_FAB_RATIO);
  const pos = useRef<Point>({ x: 0, y: 0 });
  const bounds = useRef<Bounds | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const origin = useRef<Point>({ x: 0, y: 0 });
  const holdTimer = useRef(0);
  /** What the last touch turned out to be; touchend comes after pointerup and needs to know. */
  const outcome = useRef<'tap' | 'drag' | null>(null);
  const endedAt = useRef(-1e9);
  const trail = useRef<Point[]>([]);
  const [marks, setMarks] = useState('');
  const [side, setSide] = useState<'left' | 'right'>('right');
  const [grab, setGrab] = useState<'pressed' | 'held' | null>(null);
  const [tucked, setTucked] = useState(readTucked);
  const tuckedRef = useRef(tucked);
  const raw = useRef<Point>({ x: 0, y: 0 });
  const setTuck = (v: boolean) => {
    tuckedRef.current = v;
    setTucked(v);
    try { localStorage.setItem(TUCK_KEY, v ? '1' : '0'); } catch { /* stays for this visit only */ }
  };

  const apply = useCallback((p: Point, animate: boolean) => {
    const el = ref.current;
    if (!el) return;
    pos.current = p;
    el.style.transition = animate ? 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
    el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
    const b = bounds.current;
    if (tuckedRef.current && b) return setSide(p.x <= b.minX ? 'left' : 'right');
    if (b) setSide(p.x + SIZE / 2 < (b.minX + b.maxX + SIZE) / 2 ? 'left' : 'right');
  }, []);

  /** Re-place the button from its saved ratio (rotation, layout change). Does not overwrite the saved choice. */
  const relayout = useCallback(() => {
    if (ownsTouch(gesture.current)) return; // never under someone's finger
    bounds.current = measureBounds();
    const p = fromRatio(ratio.current, bounds.current);
    apply(tuckedRef.current ? tabPoint(p, bounds.current, SIZE, MARGIN) : p, false);
  }, [apply]);

  const away = hidden || marks.includes('hide');
  useLayoutEffect(() => {
    if (away) return;
    relayout();
  }, [away, layoutKey, marks, relayout, tucked]);

  useEffect(() => {
    if (away) return;
    const size = { w: document.documentElement.clientWidth, h: window.innerHeight };
    let settled = { h: size.h, p: pos.current, b: bounds.current };
    const on = () => {
      const w = document.documentElement.clientWidth, h = window.innerHeight;
      if (w === size.w && h === size.h) return;
      const toolbar = w === size.w && Math.abs(h - settled.h) < 160;
      Object.assign(size, { w, h });
      if (ownsTouch(gesture.current)) return;
      if (toolbar && settled.b && !tuckedRef.current) {
        const next = measureBounds();
        // Always from the last settled place, so showing and hiding the toolbar many times cannot add up to a shift.
        if (h === settled.h) apply(settled.p, false);
        else apply(anchorToEdge(settled.p, settled.b, next), false);
        bounds.current = next;
        return;
      }
      relayout();
      settled = { h, p: pos.current, b: bounds.current };
    };
    const resettle = () => { settled = { h: window.innerHeight, p: pos.current, b: bounds.current }; };
    window.addEventListener('resize', on);
    window.addEventListener('repwise:fab-moved', resettle);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('repwise:fab-moved', resettle);
    };
  }, [away, layoutKey, marks, tucked, apply, relayout]);

  // Bars of buttons that appear later (editing a profile) and screens that ask for a clear view (a live run) mark themselves.
  useEffect(() => {
    let raf = 0;
    const read = () => { raf = 0; setMarks(markers()); };
    const seen = new MutationObserver(() => { raf ||= requestAnimationFrame(read); });
    seen.observe(document.body, { childList: true, subtree: true });
    read();
    return () => { seen.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  /**
   * Pointer events do the tracking. The two touch listeners only decide what the browser may do with the same finger: scroll the page (allowed
   * until the button is picked up) and send its own click afterwards (never, because the tap has been handled). React attaches touch listeners as
   * passive, which cannot do that, hence the direct ones.
   */
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    const el = ref.current;
    if (away || tucked || !el) return;
    const move = (e: TouchEvent) => { if (ownsTouch(gesture.current) && e.cancelable) e.preventDefault(); };
    const end = (e: TouchEvent) => {
      const was = outcome.current;
      outcome.current = null;
      if (!was) return;
      if (e.cancelable) e.preventDefault();
      if (was === 'tap') open.current();
    };
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: false });
    return () => { el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); };
  }, [away, tucked]);
  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  if (away) return null;

  const commit = (p: Point, snap: boolean) => {
    const b = bounds.current ?? measureBounds();
    bounds.current = b;
    const final = snap ? snapToSide(p, b) : clampPoint(p, b);
    ratio.current = toRatio(final, b);
    apply(final, true);
    writeStored(ratio.current);
    window.dispatchEvent(new Event('repwise:fab-moved'));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // Stops the browser starting text selection or a native drag-and-drop (which would cancel the pointer).
    if (e.pointerType === 'mouse') e.preventDefault();
    const touch = e.pointerType !== 'mouse';
    gesture.current = beginGesture(e.pointerId, touch, e.clientX, e.clientY);
    origin.current = { ...pos.current };
    outcome.current = null;
    setGrab('pressed');
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone: a tap still works, only a drag that leaves the button would stop
    }
    if (!touch) return;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      if (gesture.current?.phase !== 'pressed') return;
      gesture.current = holdGesture(gesture.current);
      setGrab('held');
    }, HOLD_MS);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const before = gesture.current;
    if (!before || before.id !== e.pointerId) return;
    const g = (gesture.current = moveGesture(before, e.clientX, e.clientY));
    if (g.phase === 'scrolling') {
      window.clearTimeout(holdTimer.current);
      if (before.phase !== 'scrolling') setGrab(null);
      return;
    }
    if (g.phase !== 'dragging') return;
    if (before.phase !== 'dragging') {
      window.clearTimeout(holdTimer.current);
      bounds.current = measureBounds();
      window.getSelection()?.removeAllRanges();
      document.body.style.userSelect = 'none';
      setGrab('held');
    }
    raw.current = { x: origin.current.x + e.clientX - g.fromX, y: origin.current.y + e.clientY - g.fromY };
    trail.current = lastStretch(before.phase === 'dragging' ? [...trail.current, raw.current] : [raw.current]);
    apply(clampPoint(raw.current, bounds.current ?? measureBounds()), false);
  };

  const finish = (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    window.clearTimeout(holdTimer.current);
    document.body.style.userSelect = '';
    setGrab(null);
    if (g.phase === 'dragging') {
      endedAt.current = performance.now(); // the click some browsers send after a drag must not open the coach
      if (g.touch) outcome.current = 'drag';
      if (cancelled) return apply(origin.current, true);
      const b = bounds.current ?? measureBounds();
      const [from] = trail.current;
      const past = Math.abs(raw.current.x - from.x) > Math.abs(raw.current.y - from.y) ? tuckSide(raw.current, b) : null; // moving it up along the edge is not pushing it away
      commit(pos.current, true);
      if (past) setTuck(true);
    } else if (g.touch && !cancelled && isTap(g)) outcome.current = 'tap';
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      return setTuck(true);
    }
    const step = e.shiftKey ? 64 : 16;
    const next = stepWithKey(pos.current, e.key, step);
    if (!next) return;
    e.preventDefault();
    bounds.current = measureBounds();
    commit(next, false);
  };

  if (tucked) {
    const Icon = side === 'left' ? ChevronRight : ChevronLeft;
    return (
      <button
        ref={ref}
        type="button"
        data-testid="floating-coach-tab"
        aria-label="Show the AI Coach button"
        onClick={() => setTuck(false)}
        style={{ width: TAB_WIDTH, height: SIZE, left: 0, top: 0, transform: 'translate3d(-200px,-200px,0)' }}
        className={`vt-coach fixed z-[45] flex items-center justify-center bg-[#B7F36B] text-[#0B0D0C] outline-none ring-offset-2 ring-offset-[#F6F7F4] focus-visible:ring-2 focus-visible:ring-[#111412] dark:ring-offset-[#0B0D0C] dark:focus-visible:ring-[#B7F36B] before:absolute before:-inset-x-2.5 before:-inset-y-1 before:content-[''] ${side === 'left' ? 'rounded-r-xl' : 'rounded-l-xl'}`}
      >
        <Icon className="relative h-4 w-4" aria-hidden />
      </button>
    );
  }

  return (
    <button
      key="open"
      ref={ref}
      type="button"
      data-testid="floating-coach"
      aria-label="Open AI Coach"
      aria-describedby="floating-coach-hint"
      onClick={() => {
        if (performance.now() - endedAt.current < 400) return;
        onOpen();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
      onKeyDown={onKeyDown}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onLostPointerCapture={(e) => finish(e, true)}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: SIZE, height: SIZE, left: 0, top: 0, touchAction: 'pan-y', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent', transform: 'translate3d(-200px,-200px,0)' }}
      className={`vt-coach group fixed z-[45] flex select-none items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-[#F6F7F4] focus-visible:ring-2 focus-visible:ring-[#111412] dark:ring-offset-[#0B0D0C] dark:focus-visible:ring-[#F4F6F2] ${grab === 'held' ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      <span id="floating-coach-hint" className="sr-only">
        Draggable. Use the arrow keys to move this button; press Enter to open the AI Coach and Escape to tuck the button away at the edge.
      </span>
      {/* The press effect lives on this inner part. On the button itself, CSS `scale` would also multiply the distance it is moved from the corner. */}
      <span aria-hidden className={`repwise-fab pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-[#B7F36B] text-[#0B0D0C] ${grab === 'held' ? 'scale-110' : grab ? 'scale-95' : ''}`}>
        <span className="repwise-fab-glow absolute inset-0 rounded-full" />
        <Bot className="relative h-6 w-6" strokeWidth={2.25} />
      </span>
    </button>
  );
};
