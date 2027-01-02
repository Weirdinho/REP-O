import React, { memo, useEffect, useRef, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { figureOf, thumbOf, toSvg } from '../../utils/figure/index';
import type { Exercise } from '../../types/repwise';

const made = new WeakMap<object, string>();
const pictureOf = (ex: Exercise): string | null => {
  const hit = made.get(ex.poses);
  if (hit) return hit;
  const f = figureOf(ex);
  if (!f) return null;
  const t = thumbOf(f), src = `data:image/svg+xml,${encodeURIComponent(toSvg(t.shapes, t.box))}`;
  made.set(ex.poses, src);
  return src;
};

// One observer for all pictures: a picture is made when its row comes near the screen.
const waiting = new Map<Element, () => void>();
let watcher: IntersectionObserver | null = null;
const whenNear = (el: Element, go: () => void): (() => void) => {
  if (typeof IntersectionObserver === 'undefined') { go(); return () => {}; }
  watcher ??= new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) { waiting.get(e.target)?.(); waiting.delete(e.target); watcher?.unobserve(e.target); } }, { rootMargin: '300px' });
  waiting.set(el, go);
  watcher.observe(el);
  return () => { waiting.delete(el); watcher?.unobserve(el); };
};

/** Small still of an exercise for lists. Decorative: the name always stands next to it. */
const Picture = memo(function Picture({ exercise, size, className }: { exercise?: Exercise; size: number; className: string }) {
  const box = useRef<HTMLSpanElement>(null), [src, setSrc] = useState<string | null>(null), known = exercise?.poses ? made.get(exercise.poses) : undefined, drawable = !!exercise?.poses?.length;
  useEffect(() => {
    if (!exercise || !drawable || known) return;
    setSrc(null);
    return box.current ? whenNear(box.current, () => setSrc(pictureOf(exercise))) : undefined;
  }, [exercise, drawable, known]);
  const shown = known ?? src;
  return (
    <span ref={box} aria-hidden="true" data-testid="figure-thumb" style={{ width: size, height: size }} className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#101311] ring-1 ring-black/10 dark:ring-white/10 ${className}`}>
      {shown ? <img src={shown} alt="" width={size} height={size} decoding="async" draggable={false} className="h-full w-full" /> : !drawable && <Dumbbell className="h-5 w-5 text-[#929B94]" />}
    </span>
  );
});

/** Give the exercise, or its id when the list only knows that. */
export const FigureThumb: React.FC<{ exercise?: Exercise; id?: string; size?: number; className?: string }> = ({ exercise, id, size = 56, className = '' }) => {
  const { exercises } = useApp();
  return <Picture exercise={exercise ?? exercises.find((e) => e.id === id)} size={size} className={className} />;
};
