/**
 * Dev tool: a page with the 3D figures, to look at them after changing positions, muscles or the drawing.
 *   npx tsx scripts/render-figures.ts out.html                       every exercise, start and working position
 *   npx tsx scripts/render-figures.ts out.html push-up pull-up       these exercises: one repetition in ten pictures, from two sides, and the working position from the others
 */
import { writeFileSync } from 'node:fs';
import { SEED_EXERCISES } from '../src/data/exercises.ts';
import { FIGURE_VIEWS, figureOf, stageOf, toSvg, type Camera } from '../src/utils/figure/index.ts';

const [out, ...ids] = process.argv.slice(2);
if (!out) throw new Error('Usage: npx tsx scripts/render-figures.ts <out.html> [exercise ids…]');
const size = ids.length ? 200 : 180;
const cells = SEED_EXERCISES.filter((e) => !ids.length || ids.includes(e.id)).flatMap((e) => {
  const f = figureOf(e)!, cell = (at: number, camera: Camera, note: string) => { const s = stageOf(f, at, camera, 1); return `<figure><img width="${size}" height="${size}" src="data:image/svg+xml,${encodeURIComponent(toSvg(s.shapes, s.box, '#101311'))}"><figcaption>${e.id}<br>${note}</figcaption></figure>`; };
  return ids.length
    ? [...(['angle', 'side'] as const).flatMap((v) => Array.from({ length: 10 }, (_, i) => cell(i / 10, f.cameras[v], `${((i / 10) * f.motion.seconds).toFixed(1)} s of ${f.motion.seconds.toFixed(1)}`))), ...FIGURE_VIEWS.filter((v) => v.id === 'front' || v.id === 'back').map((v) => cell(f.peak, f.cameras[v.id], v.name))]
    : [cell(0, f.cameras.angle, e.poses[0].label), cell(f.peak, f.cameras.angle, 'working position')];
});
writeFileSync(out, `<!doctype html><title>Exercise figures</title><style>body{margin:8px;background:#0b0d0c;color:#c8cfc9;font:11px sans-serif;display:flex;flex-wrap:wrap;gap:6px}figure{margin:0}</style>${cells.join('')}`);
console.log(`${cells.length} pictures in ${out}`);
