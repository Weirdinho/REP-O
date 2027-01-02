import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Box, Shape } from '../../utils/figure/index';

/** Draws the shapes of `utils/figure` on a canvas: about 70 paths a frame, without touching the page. */
function paint(ctx: CanvasRenderingContext2D, shapes: readonly Shape[], box: Box, width: number, height: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const k = width / box.w;
  ctx.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of shapes) {
    const path = new Path2D(s.d);
    ctx.globalAlpha = s.opacity ?? 1;
    if (s.fill) {
      if (typeof s.fill === 'string') ctx.fillStyle = s.fill;
      else {
        const g = ctx.createLinearGradient(s.fill.x1, s.fill.y1, s.fill.x2, s.fill.y2), n = s.fill.stops.length - 1;
        s.fill.stops.forEach((c, i) => g.addColorStop(i / n, c));
        ctx.fillStyle = g;
      }
      ctx.fill(path);
    }
    if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.sw ?? 1; ctx.stroke(path); }
  }
  ctx.globalAlpha = 1;
}

export const FigureStage: React.FC<{
  label: string;
  /** What to draw, for a stage of this shape (width / height). */
  draw: (aspect: number) => { shapes: Shape[]; box: Box };
  /** Turn by this many degrees. Without it the figure cannot be dragged. */
  onTurn?: (degrees: number) => void;
  /** A tap, in the units of the picture, with how far a fingertip reaches. */
  onTap?: (x: number, y: number, reach: number) => void;
  className?: string;
  children?: React.ReactNode;
}> = ({ label, draw, onTurn, onTap, className = '', children }) => {
  const canvas = useRef<HTMLCanvasElement>(null), frame = useRef<HTMLDivElement>(null), last = useRef<ReturnType<typeof draw> | null>(null), drag = useRef<{ x: number; y: number; turned: boolean } | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setSize((s) => (s && Math.abs(s.w - r.width) < 0.5 && Math.abs(s.h - r.height) < 0.5 ? s : { w: r.width, h: r.height })); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx || !size) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.round(size.w * dpr), h = Math.round(size.h * dpr);
    if (el.width !== w) el.width = w;
    if (el.height !== h) el.height = h;
    last.current = draw(size.w / size.h);
    paint(ctx, last.current.shapes, last.current.box, w, h);
  });
  return (
    <div ref={frame} className={`relative overflow-hidden ${className}`} style={{ background: 'radial-gradient(ellipse 75% 70% at 50% 42%, #1b211d 0%, #101311 100%)' }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        data-testid="figure-canvas"
        className={`absolute inset-0 h-full w-full select-none ${onTurn ? 'cursor-grab active:cursor-grabbing' : ''}`}
        style={{ touchAction: onTurn ? 'pan-y' : undefined }}
        onPointerDown={onTurn || onTap ? (e) => { if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, turned: false }; } : undefined}
        onPointerMove={onTurn ? (e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          // A little slack, so that a tap is a tap and scrolling the page stays scrolling.
          if (!d.turned && Math.abs(dx) < 6) return;
          if (!d.turned) { d.turned = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
          d.x = e.clientX;
          onTurn(dx * 0.7);
        } : undefined}
        onPointerCancel={() => { drag.current = null; }}
        onPointerUp={(e) => {
          const d = drag.current, r = canvas.current?.getBoundingClientRect(), box = last.current?.box;
          drag.current = null;
          if (!d || d.turned || !onTap || !r || !box) return;
          const k = box.w / r.width;
          onTap(box.x + (e.clientX - r.left) * k, box.y + (e.clientY - r.top) * k, 9 * k);
        }}
      />
      {children}
    </div>
  );
};
