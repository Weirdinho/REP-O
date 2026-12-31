import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  clampPoint,
  computeBounds,
  DEFAULT_FAB_RATIO,
  fromRatio,
  isDrag,
  parseStoredRatio,
  snapToSide,
  stepWithKey,
  tabPoint,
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

/** Space taken by fixed app chrome, found through [data-fab-avoid] markers so the button never covers navigation. */
function measureInsets() {
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  document.querySelectorAll<HTMLElement>('[data-fab-avoid]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const side = el.dataset.fabAvoid;
    if (side === 'top') inset.top = Math.max(inset.top, r.bottom);
    if (side === 'bottom') inset.bottom = Math.max(inset.bottom, vh - r.top);
    if (side === 'left') inset.left = Math.max(inset.left, Math.min(r.right, vw / 2));
  });
  return inset;
}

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
  const drag = useRef<{ id: number; startX: number; startY: number; origin: Point; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [side, setSide] = useState<'left' | 'right'>('right');
  const [dragging, setDragging] = useState(false);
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
    el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0)`;
    const b = bounds.current;
    if (tuckedRef.current && b) return setSide(p.x <= b.minX ? 'left' : 'right');
    if (b) setSide(p.x + SIZE / 2 < (b.minX + b.maxX + SIZE) / 2 ? 'left' : 'right');
  }, []);

  /** Re-place the button from its saved ratio (resize, rotation, layout change). Does not overwrite the saved choice. */
  const relayout = useCallback(() => {
    bounds.current = measureBounds();
    const p = fromRatio(ratio.current, bounds.current);
    apply(tuckedRef.current ? tabPoint(p, bounds.current, SIZE, MARGIN) : p, false);
  }, [apply]);

  useLayoutEffect(() => {
    if (hidden) return;
    relayout();
  }, [hidden, layoutKey, relayout, tucked]);

  useEffect(() => {
    if (hidden) return;
    const on = () => relayout();
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, [hidden, relayout]);

  if (hidden) return null;

  const commit = (p: Point, snap: boolean) => {
    const b = bounds.current ?? measureBounds();
    bounds.current = b;
    const final = snap ? snapToSide(p, b) : clampPoint(p, b);
    ratio.current = toRatio(final, b);
    apply(final, true);
    writeStored(ratio.current);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    bounds.current = measureBounds();
    // Stops the browser starting text selection or a native drag-and-drop (which would cancel the pointer).
    if (e.pointerType === 'mouse') e.preventDefault();
    drag.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, origin: { ...pos.current }, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved) {
      if (!isDrag(dx, dy)) return;
      d.moved = true;
      window.getSelection()?.removeAllRanges();
      document.body.style.userSelect = 'none';
      setDragging(true);
    }
    const b = bounds.current ?? measureBounds();
    raw.current = { x: d.origin.x + dx, y: d.origin.y + dy };
    apply(clampPoint(raw.current, b), false);
  };

  const finish = (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    document.body.style.userSelect = '';
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    if (d.moved) {
      // A drag must never open the coach: swallow the click the browser fires after pointerup.
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      setDragging(false);
      if (cancelled) apply(d.origin, true);
      else {
        const away = tuckSide(raw.current, bounds.current ?? measureBounds());
        commit(pos.current, true);
        if (away) setTuck(true);
      }
    }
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
        className={`fixed z-[45] flex items-center justify-center bg-[#B7F36B] text-[#0B0D0C] outline-none ring-offset-2 ring-offset-[#F6F7F4] focus-visible:ring-2 focus-visible:ring-[#111412] dark:ring-offset-[#0B0D0C] dark:focus-visible:ring-[#B7F36B] before:absolute before:-inset-x-2.5 before:-inset-y-1 before:content-[''] ${side === 'left' ? 'rounded-r-xl' : 'rounded-l-xl'}`}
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
        if (suppressClick.current) return;
        onOpen();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
      onKeyDown={onKeyDown}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onLostPointerCapture={(e) => finish(e, false)}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: SIZE, height: SIZE, left: 0, top: 0, touchAction: 'none', transform: 'translate3d(-200px,-200px,0)' }}
      className={`group fixed z-[45] flex select-none items-center justify-center rounded-full bg-[#B7F36B] text-[#0B0D0C] outline-none ring-offset-2 ring-offset-[#F6F7F4] focus-visible:ring-2 focus-visible:ring-[#111412] dark:ring-offset-[#0B0D0C] dark:focus-visible:ring-[#F4F6F2] ${
        dragging ? 'cursor-grabbing scale-105' : 'cursor-grab active:scale-95'
      } repwise-fab`}
    >
      <span id="floating-coach-hint" className="sr-only">
        Draggable. Use the arrow keys to move this button; press Enter to open the AI Coach and Escape to tuck the button away at the edge.
      </span>
      <span aria-hidden className="repwise-fab-glow pointer-events-none absolute inset-0 rounded-full" />
      <Bot className="relative h-6 w-6" strokeWidth={2.25} aria-hidden />
    </button>
  );
};
