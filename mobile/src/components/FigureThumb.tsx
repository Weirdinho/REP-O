import React, { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { figureOf, thumbOf } from '@shared/utils/figure/index';
import type { Exercise } from '@shared/types/repwise';
import { useApp } from '@/state/AppContext';
import { FigureSvg } from './ExerciseFigure';

type Drawing = ReturnType<typeof thumbOf>;
const made = new WeakMap<object, Drawing>();
// Pictures are worked out one at a time between frames, so that opening a long list stays smooth.
const queue: Array<() => void> = [];
let running = false;
const next = () => { const job = queue.shift(); if (!job) { running = false; return; } job(); setTimeout(next, 0); };
const later = (job: () => void): (() => void) => {
  queue.push(job);
  if (!running) { running = true; setTimeout(next, 0); }
  return () => { const i = queue.indexOf(job); if (i >= 0) queue.splice(i, 1); };
};

const Picture = memo(function Picture({ exercise, size }: { exercise?: Exercise; size: number }) {
  const key = exercise?.poses, [, redraw] = useState(0), drawing = key ? made.get(key) : undefined, drawable = !!key?.length;
  useEffect(() => {
    if (!exercise || !drawable || made.has(exercise.poses)) return;
    return later(() => { const f = figureOf(exercise); if (f) made.set(exercise.poses, thumbOf(f)); redraw((n) => n + 1); });
  }, [exercise, drawable]);
  return (
    <View testID="figure-thumb" pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderCurve: 'continuous', borderRadius: 12, overflow: 'hidden', backgroundColor: '#101311', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}>
      {drawing ? <FigureSvg shapes={drawing.shapes} box={drawing.box} size={size - 2} /> : !drawable ? <Ionicons name="barbell-outline" size={20} color="#929B94" /> : null}
    </View>
  );
});

/** Small still of an exercise for lists, next to its name. Give the exercise, or its id when the list only knows that. */
export const FigureThumb: React.FC<{ exercise?: Exercise; id?: string; size?: number }> = ({ exercise, id, size = 52 }) => {
  const { exercises } = useApp();
  return <Picture exercise={exercise ?? exercises.find((e) => e.id === id)} size={size} />;
};
