/** Small 3D vector helpers for the figure engine. Axes: x = lateral, y = up, z = forward. One unit is one centimetre of a 1.80 m person. */
export type V3 = readonly [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
/** a + b * k */
export const mad = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (v: number, lo: number, hi: number): number => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

export const norm = (a: V3, fallback: V3 = [0, 1, 0]): V3 => { const l = len(a); return l < 1e-6 ? fallback : [a[0] / l, a[1] / l, a[2] / l]; };
/** The part of `a` at right angles to unit vector `u`. */
export const reject = (a: V3, u: V3): V3 => mad(a, u, -dot(a, u));
/** Unit vector at right angles to `u`, as close to `want` as possible; falls back when they are parallel. */
export const perp = (want: V3, u: V3, fallback: V3 = [0, 0, 1], last: V3 = [1, 0, 0]): V3 => {
  let r = reject(want, u);
  if (len(r) < 1e-3) r = reject(fallback, u);
  if (len(r) < 1e-3) r = reject(last, u);
  return norm(r);
};
/** Rotation of `v` about unit axis `k` by `t` radians. */
export const spin = (v: V3, k: V3, t: number): V3 => {
  const c = Math.cos(t), s = Math.sin(t), x = cross(k, v), d = dot(k, v) * (1 - c);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
/** Between two unit vectors, along the arc. */
export const slerp = (a: V3, b: V3, t: number): V3 => {
  const c = clamp(dot(a, b), -1, 1);
  if (c > 0.9995) return norm(mix(a, b, t));
  if (c < -0.9995) return spin(a, perp([0, 0, 1], a, [1, 0, 0]), Math.PI * t);
  const w = Math.acos(c), s = Math.sin(w);
  return mad(mul(a, Math.sin((1 - t) * w) / s), b, Math.sin(t * w) / s);
};
export const angle = (a: V3, b: V3): number => Math.acos(clamp(dot(a, b), -1, 1));
/** What the smallest rotation that takes unit vector `a` to unit vector `b` does to `v`. */
export const carry = (v: V3, a: V3, b: V3): V3 => {
  const k = cross(a, b), s = len(k), c = dot(a, b);
  if (s < 1e-6) return c > 0 ? v : spin(v, perp([0, 0, 1], a, [1, 0, 0]), Math.PI);
  return spin(v, mul(k, 1 / s), Math.atan2(s, c));
};
/** Signed angle from `a` to `b` about unit axis `k`. */
export const turnAbout = (a: V3, b: V3, k: V3): number => { const p = reject(a, k), q = reject(b, k); return Math.atan2(dot(cross(p, q), k), dot(p, q)); };
