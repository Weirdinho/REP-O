import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { openLayer } from '../utils/navHistory';
import { SHEET_SLOP, exitMs, pullIntent, releaseVelocity, sheetOffset, shouldDismiss, type PullStart } from '../utils/sheetGesture';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
/** Things that need the finger for themselves. Add data-sheet-nodrag to anything else that does. */
const OWNS_TOUCH = 'input,select,textarea,video,canvas,[contenteditable="true"],[role="slider"],[data-sheet-nodrag]';
/** Same condition as the `dialog:` variant in index.css: big enough for a centred dialog instead of a bottom sheet. */
const DIALOG = '(min-width: 640px) and (min-height: 500px)';
const isDialog = () => window.matchMedia(DIALOG).matches;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** A very small overshoot on the way back; the sheet's colour continues below its edge, so nothing shows through. */
const SPRING = 'cubic-bezier(0.3, 1.25, 0.5, 1)';

// ---------- one lock and one stack for every open sheet ----------
const stack: HTMLElement[] = [];
export const anySheetOpen = (): boolean => stack.length > 0;
let unlock: (() => void) | null = null;
const syncLock = () => {
  if (stack.length && !unlock) {
    const { body, documentElement: html } = document, old = [body.style.overflow, body.style.paddingRight];
    const bar = window.innerWidth - html.clientWidth;
    body.style.overflow = 'hidden';
    if (bar > 0) body.style.paddingRight = `${bar}px`;
    unlock = () => { [body.style.overflow, body.style.paddingRight] = old; };
  } else if (!stack.length && unlock) { unlock(); unlock = null; }
};

const scrollers = (from: Element | null, root: HTMLElement): HTMLElement[] => {
  const out: HTMLElement[] = [];
  for (let el = from; el && root.contains(el); el = el.parentElement) if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) out.push(el);
  return out;
};

/** Plays the closing motion on a copy, so every way of closing looks the same and callers can simply stop rendering the sheet. */
function leave(root: HTMLElement, panel: HTMLElement, velocity: number) {
  if (calm()) return;
  const ghost = root.cloneNode(true) as HTMLElement, copy = ghost.querySelector<HTMLElement>('[data-sheet-panel]')!, back = ghost.querySelector<HTMLElement>('[data-sheet-backdrop]')!;
  ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true; ghost.dataset.sheetGhost = ''; ghost.style.pointerEvents = 'none';
  for (const n of ghost.querySelectorAll('[role],[id],[aria-live],[data-sheet]')) for (const a of ['role', 'aria-live', 'data-sheet']) n.removeAttribute(a);
  ghost.removeAttribute('data-sheet');
  const from = [...panel.querySelectorAll<HTMLElement>('*')], to = [...copy.querySelectorAll<HTMLElement>('*')], tops = from.map((n) => n.scrollTop);
  const at = new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42, height = panel.offsetHeight, dialog = isDialog();
  document.body.append(ghost);
  tops.forEach((y, i) => { if (y) to[i].scrollTop = y; });
  const ms = dialog ? 150 : exitMs(height - at, velocity);
  copy.animate(dialog ? [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.97)' }] : [{ transform: `translateY(${at}px)` }, { transform: 'translateY(100%)' }], { duration: ms, easing: velocity > 0.2 ? 'linear' : 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
  back.animate([{ opacity: getComputedStyle(root.querySelector('[data-sheet-backdrop]')!).opacity }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
  window.setTimeout(() => ghost.remove(), ms);
}

export interface ModalSheetProps {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Stays visible under the scrolling content. */
  footer?: React.ReactNode;
  /** `alertdialog` for a question that needs an answer. */
  role?: 'dialog' | 'alertdialog';
  closeLabel?: string;
}

/**
 * The one popup of the web app. On phones a bottom sheet: pull it down by the handle, the title or the content once that is at its top. On larger
 * screens a centred dialog. Esc, a tap outside and the close button work on both. Render it only while open; closing is animated by itself.
 *
 * It is drawn in <body>, so no parent can trap it behind the navigation bar. The bottom safe area is paid once, inside the sheet, by the last
 * part of it (footer or content), and the sheet's colour runs on below the screen edge.
 */
export const ModalSheet: React.FC<ModalSheetProps> = ({ title, description, onClose, children, footer, role = 'dialog', closeLabel = 'Close dialog' }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const speed = useRef(0);

  // Opening and closing motion.
  useLayoutEffect(() => {
    const root = rootRef.current!, panel = panelRef.current!, back = root.querySelector<HTMLElement>('[data-sheet-backdrop]')!, born = performance.now();
    if (!calm()) {
      const dialog = isDialog();
      panel.animate(dialog ? [{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }] : [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: dialog ? 180 : 340, easing: EASE_OUT });
      back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dialog ? 180 : 260, easing: 'ease-out' });
    }
    // Under 60 ms it was never seen (React's development double-run).
    return () => { if (performance.now() - born > 60) leave(root, panel, speed.current); };
  }, []);

  // Focus, keyboard and page lock. Only the sheet on top answers.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null, panel = panelRef.current!, root = rootRef.current!;
    stack.push(root); syncLock();
    const first = panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== root) return;
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onCloseRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const firstEl = items[0], lastEl = items[items.length - 1], inside = panel.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === firstEl || !inside)) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && (document.activeElement === lastEl || !inside)) { e.preventDefault(); firstEl.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(root), 1); syncLock();
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  // Back closes the sheet and stays on the page underneath.
  useEffect(() => openLayer(() => onCloseRef.current()), []);

  // Dragging. Touch listeners must be able to stop the page from scrolling, which React's own handlers cannot.
  useEffect(() => {
    const root = rootRef.current!, panel = panelRef.current!, back = root.querySelector<HTMLElement>('[data-sheet-backdrop]')!;
    let start: (PullStart & { x: number; y: number }) | null = null, mode: 'idle' | 'wait' | 'drag' | 'leave' = 'idle', lastScroll = -1e9, offset = 0, samples: Array<{ t: number; y: number }> = [], timer = 0;

    const place = (y: number) => { offset = y; panel.style.transform = y ? `translateY(${y}px)` : ''; back.style.opacity = y > 0 ? String(Math.max(0, 1 - y / panel.offsetHeight)) : ''; };
    const settle = () => {
      if (!offset) return;
      const from = offset, shade = back.style.opacity || '1';
      place(0);
      if (calm()) return;
      panel.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: 380, easing: SPRING });
      back.animate([{ opacity: shade }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    };
    const begin = (target: Element, x: number, y: number) => {
      if (isDialog() || !panel.contains(target)) { mode = 'leave'; return; }
      window.clearTimeout(timer);
      const inside = scrollers(target, panel);
      start = { x, y, grip: !!target.closest('[data-sheet-grip]'), atTop: inside.every((s) => s.scrollTop <= 0), sinceScroll: performance.now() - lastScroll, control: !!target.closest(OWNS_TOUCH) };
      samples = [{ t: performance.now(), y }]; mode = 'wait';
    };
    /** True while the sheet owns the movement. */
    const move = (x: number, y: number): boolean => {
      if (!start || mode === 'leave' || mode === 'idle') return false;
      if (mode === 'wait') {
        const intent = pullIntent(start, x - start.x, y - start.y);
        if (intent === 'wait') return false;
        mode = intent;
        if (mode === 'leave') return false;
        // Only the few pixels it took to decide are left out, so the sheet stays under the finger.
        start = { ...start, y: start.y + (y > start.y ? SHEET_SLOP : -SHEET_SLOP) };
        panel.getAnimations().forEach((a) => a.finish()); back.getAnimations().forEach((a) => a.finish());
      }
      samples.push({ t: performance.now(), y }); if (samples.length > 40) samples.shift();
      place(sheetOffset(y - start.y));
      return true;
    };
    const end = (cancelled: boolean): boolean => {
      const was = mode; mode = 'idle'; start = null;
      if (was !== 'drag') return false;
      const v = releaseVelocity(samples, performance.now());
      if (cancelled || !shouldDismiss(offset, panel.offsetHeight, v)) { settle(); return true; }
      speed.current = v;
      onCloseRef.current();
      // Still here: the screen refused to close (it is saving, say), so the sheet comes back.
      timer = window.setTimeout(() => { if (panel.isConnected) { speed.current = 0; settle(); } }, 80);
      return true;
    };

    const touchStart = (e: TouchEvent) => { if (e.touches.length > 1) { end(true); mode = 'leave'; return; } begin(e.target as Element, e.touches[0].clientX, e.touches[0].clientY); };
    const touchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length === 1 && move(t.clientX, t.clientY)) { if (e.cancelable) e.preventDefault(); return; }
      // Nothing under the finger can scroll: the movement would otherwise reach the page behind.
      if (e.cancelable && e.touches.length === 1 && !(e.target as Element).closest('input[type="range"]') && !scrollers(e.target as Element, root).length && mode !== 'wait' && !sideways(e.target as Element)) e.preventDefault();
    };
    const sideways = (from: Element) => { for (let el: Element | null = from; el && root.contains(el); el = el.parentElement) if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; return false; };
    const touchEnd = (e: TouchEvent) => { if (e.touches.length) return; if (end(e.type === 'touchcancel') && e.cancelable) e.preventDefault(); };

    // Mouse and pen: only the handle and title, so text in the content can still be selected.
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0 || !(e.target as Element).closest('[data-sheet-grip]') || (e.target as Element).closest('button,a')) return;
      begin(e.target as Element, e.clientX, e.clientY);
      const mv = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId && move(ev.clientX, ev.clientY)) ev.preventDefault(); };
      const up = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); end(ev.type === 'pointercancel'); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    };
    const scrolled = () => { lastScroll = performance.now(); };
    root.addEventListener('touchstart', touchStart, { passive: true }); root.addEventListener('touchmove', touchMove, { passive: false }); root.addEventListener('touchend', touchEnd); root.addEventListener('touchcancel', touchEnd);
    panel.addEventListener('pointerdown', down); panel.addEventListener('scroll', scrolled, true);
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener('touchstart', touchStart); root.removeEventListener('touchmove', touchMove); root.removeEventListener('touchend', touchEnd); root.removeEventListener('touchcancel', touchEnd);
      panel.removeEventListener('pointerdown', down); panel.removeEventListener('scroll', scrolled, true);
    };
  }, []);

  return createPortal(
    <div ref={rootRef} data-sheet="" className="fixed inset-0 z-[60] flex items-end justify-center pb-[var(--kb)] dialog:items-center dialog:p-4 dialog:pb-[calc(1rem+var(--kb))]">
      <div data-sheet-backdrop="" aria-hidden="true" onClick={onClose} className="absolute inset-x-0 top-0 -bottom-[50vh] bg-black/60" />
      <div
        ref={panelRef}
        data-sheet-panel=""
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className="sheet-panel relative flex max-h-[min(92dvh,calc(100dvh-var(--sat)-var(--kb)-0.75rem))] w-full flex-col rounded-t-2xl border border-b-0 border-black/10 bg-white text-[#111412] shadow-2xl focus:outline-none sm:max-w-lg dialog:max-h-[min(88dvh,calc(100dvh-var(--kb)-2rem))] dialog:rounded-2xl dialog:border-b dark:border-white/10 dark:bg-[#151917] dark:text-[#F4F6F2]"
      >
        <div data-sheet-grip="" className="shrink-0 touch-none select-none border-b border-black/8 dialog:touch-auto dialog:select-auto dark:border-white/8">
          <div aria-hidden="true" className="flex h-5 items-center justify-center dialog:hidden"><span className="h-[5px] w-10 rounded-full bg-black/20 dark:bg-white/25" /></div>
          <div className="flex items-start justify-between gap-3 px-5 pb-3 dialog:py-4">
            <div className="min-w-0 self-center">
              <h2 id={titleId} className="font-display text-lg font-bold">{title}</h2>
              {description && <p id={descId} className="mt-0.5 text-xs text-[#5A635C] dark:text-[#929B94]">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label={closeLabel} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/12 dark:border-white/12"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 dialog:pb-4 ${footer ? 'pb-4' : 'pb-[max(1rem,calc(var(--sab)-var(--kb)))]'}`}>{children}</div>
        {footer && <div className="shrink-0 border-t border-black/8 px-5 pb-[max(0.75rem,calc(var(--sab)-var(--kb)))] pt-3 dialog:pb-3 dark:border-white/8">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};
