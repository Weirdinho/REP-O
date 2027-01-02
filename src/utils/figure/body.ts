/**
 * The shape of the mannequin: one body, used for every exercise, view and screen.
 *
 * Each segment is a row of oval cross-sections along its bone. `t` runs from the upper joint (0) to the lower one (1), `w` is half the width
 * from side to side, `d` half the depth from front to back, `o` how far the section sits in front of the bone. Centimetres of a 1.80 m person.
 *
 * Muscles are areas on that surface: rows of [t, from, to] in degrees around the segment, where 0 is the front and 90 the outer side. They
 * use the same fine muscle ids as the body map and the exercise data, and they bend, turn and disappear behind the body with it.
 */
import type { FineMuscleId } from '../../data/anatomy/muscles.ts';

export type Part = 'torso' | 'upperArm' | 'forearm' | 'thigh' | 'shin';
export type Ring = readonly [t: number, w: number, d: number, o: number];
/** With a fourth number the row slants: that is the `t` at its outer end. */
export type Row = readonly [t: number, from: number, to: number, tOut?: number];

/** The torso runs the other way: from the pelvis (0) up to the base of the neck (1) and on to the head. */
export const RINGS: Record<Part, readonly Ring[]> = {
  torso: [
    [-0.19, 2.4, 4, 0.4], [-0.13, 6.8, 7.6, 0], [-0.07, 11.6, 10, -0.9], [0, 15.2, 11.2, -1.6], [0.09, 15.2, 10.9, -1.5], [0.2, 13.4, 9.6, 0], [0.33, 12.4, 8.8, 0.9], [0.47, 13.5, 9.5, 1.1],
    [0.61, 15.4, 10.9, 1.1], [0.73, 17, 11.6, 0.7], [0.83, 17.8, 10.8, -0.2], [0.9, 17.4, 9, -1.3], [0.945, 14.4, 7.6, -1.7], [0.985, 9, 6.6, -1.5], [1.03, 6, 6, -0.8], [1.12, 5.5, 5.8, 0.6],
  ],
  upperArm: [[-0.15, 2, 2.2, 0], [-0.11, 4, 4.3, 0], [-0.03, 5.8, 6, 0], [0.1, 6.6, 6.7, 0], [0.26, 5.9, 6.2, 0], [0.42, 4.9, 5.6, 0.1], [0.58, 4.8, 5.6, 0.2], [0.76, 4.3, 4.9, 0.2], [0.92, 3.9, 4.1, 0], [1.02, 3.6, 3.8, 0]],
  forearm: [[-0.04, 3.6, 3.8, 0], [0.08, 4.2, 4.1, 0], [0.22, 4.7, 4.4, 0.1], [0.4, 4.3, 3.9, 0.1], [0.6, 3.5, 3.1, 0], [0.78, 2.8, 2.4, 0], [0.9, 2.7, 2.1, 0]],
  thigh: [[-0.12, 6.4, 7, 0], [-0.02, 8.6, 9.2, 0], [0.12, 9.3, 9.9, 0.2], [0.3, 9, 9.7, 0.5], [0.5, 8.1, 8.9, 0.6], [0.7, 6.9, 7.5, 0.4], [0.86, 6, 6.5, 0.2], [0.96, 5.7, 6.2, 0.2], [1.04, 5.2, 5.6, 0.2]],
  shin: [[-0.05, 5.2, 5.5, 0], [0.06, 5.3, 5.8, -0.2], [0.18, 5.7, 6.4, -1], [0.3, 5.7, 6.5, -1.4], [0.44, 5, 5.8, -1.2], [0.62, 3.9, 4.5, -0.6], [0.8, 3.1, 3.6, -0.1], [0.94, 3, 3.6, 0], [1.03, 3.2, 3.8, 0]],
};

export interface Muscle { id: FineMuscleId; part: Part; rows: readonly Row[] }
const m = (id: FineMuscleId, part: Part, ...rows: Row[]): Muscle => ({ id, part, rows });

export const MUSCLES: readonly Muscle[] = [
  // ---- trunk, front
  m('pec_upper', 'torso', [0.772, 4, 71, 0.795], [0.83, 4, 72, 0.828], [0.882, 9, 58, 0.862]),
  m('pec_mid', 'torso', [0.7, 5, 67, 0.738], [0.733, 4, 71, 0.765], [0.766, 4, 72, 0.789]),
  m('pec_lower', 'torso', [0.632, 16, 42, 0.655], [0.66, 7, 58, 0.694], [0.694, 5, 66, 0.732]),
  m('abs_upper', 'torso', [0.43, 2.5, 28], [0.52, 2.5, 29], [0.6, 3, 24], [0.635, 5, 14]),
  m('abs_lower', 'torso', [-0.02, 3, 11], [0.1, 2.5, 22], [0.26, 2.5, 28], [0.415, 2.5, 28]),
  m('obliques', 'torso', [0.1, 28, 62], [0.2, 32, 88], [0.34, 33, 96], [0.48, 34, 84], [0.53, 42, 70]),
  m('serratus', 'torso', [0.53, 48, 86], [0.6, 52, 92], [0.66, 70, 92]),
  m('neck', 'torso', [0.985, 10, 44], [1.02, 8, 84], [1.07, 9, 104], [1.12, 14, 104]),
  // ---- trunk, back
  m('traps_upper', 'torso', [0.875, 148, 178], [0.91, 104, 178], [0.96, 92, 178], [1.03, 110, 178], [1.08, 130, 178]),
  m('traps_mid', 'torso', [0.74, 150, 178], [0.8, 138, 178], [0.865, 128, 178]),
  m('traps_lower', 'torso', [0.5, 173, 178], [0.62, 161, 178], [0.73, 152, 178]),
  m('rhomboids', 'torso', [0.62, 142, 158], [0.7, 128, 149], [0.79, 124, 136]),
  m('rotator_cuff', 'torso', [0.715, 106, 124], [0.77, 97, 122], [0.84, 100, 124]),
  m('lats', 'torso', [0.3, 152, 168], [0.42, 122, 166], [0.54, 99, 158], [0.64, 93, 138], [0.71, 92, 104]),
  m('erector_spinae', 'torso', [0.1, 160, 177.5], [0.24, 150, 177.5], [0.38, 160, 177.5], [0.49, 168, 177.5]),
  m('glute_med', 'torso', [0.02, 76, 112], [0.09, 78, 134], [0.17, 96, 140]),
  m('glute_max', 'torso', [-0.12, 120, 174], [-0.05, 104, 176], [0.02, 114, 177], [0.08, 134, 177], [0.12, 152, 175]),
  // ---- arm
  m('delt_front', 'upperArm', [-0.1, -50, 26], [0.04, -56, 30], [0.18, -42, 28], [0.34, -4, 24]),
  m('delt_side', 'upperArm', [-0.12, 30, 124], [0.04, 34, 128], [0.2, 32, 122], [0.4, 62, 92]),
  m('delt_rear', 'upperArm', [-0.1, 130, 226], [0.04, 133, 228], [0.18, 127, 208], [0.32, 110, 150]),
  m('biceps', 'upperArm', [0.3, -34, -8], [0.42, -52, 44], [0.58, -58, 54], [0.76, -52, 46], [0.92, -24, 22]),
  m('triceps_lateral', 'upperArm', [0.34, 128, 170], [0.46, 84, 174], [0.62, 78, 174], [0.78, 96, 170], [0.9, 128, 164]),
  m('triceps_long', 'upperArm', [0.26, 212, 246], [0.42, 184, 268], [0.6, 180, 274], [0.76, 184, 262], [0.88, 196, 236]),
  m('brachioradialis', 'forearm', [-0.02, 28, 78], [0.14, 30, 96], [0.34, 30, 84], [0.56, 34, 62], [0.72, 36, 50]),
  m('forearm_flexors', 'forearm', [0.04, -70, 14], [0.2, -92, 24], [0.42, -84, 24], [0.64, -66, 28], [0.82, -36, 24]),
  m('forearm_extensors', 'forearm', [0.08, 118, 226], [0.22, 102, 250], [0.44, 92, 252], [0.64, 78, 244], [0.82, 120, 224]),
  // ---- leg
  m('hip_flexors', 'thigh', [-0.08, -12, 48], [0.02, -22, 50], [0.1, -12, 34], [0.16, 0, 20]),
  m('rectus_femoris', 'thigh', [0.15, -6, 22], [0.28, -24, 29], [0.5, -28, 29], [0.72, -22, 22], [0.88, -10, 12]),
  m('vastus_lateralis', 'thigh', [0.12, 50, 84], [0.28, 34, 104], [0.52, 33, 108], [0.74, 27, 92], [0.9, 18, 58]),
  m('vastus_medialis', 'thigh', [0.46, -46, -33], [0.6, -72, -32], [0.76, -88, -27], [0.88, -84, -16], [0.95, -60, -24]),
  m('hip_adductors', 'thigh', [-0.02, -128, -28], [0.12, -130, -26], [0.28, -126, -30], [0.44, -112, -50], [0.56, -98, -76]),
  m('hamstrings_lateral', 'thigh', [0.2, 138, 177], [0.36, 116, 177], [0.58, 112, 177], [0.78, 108, 168], [0.93, 108, 138]),
  m('hamstrings_medial', 'thigh', [0.2, 183, 214], [0.36, 183, 226], [0.58, 183, 244], [0.78, 192, 250], [0.93, 222, 250]),
  m('glute_max', 'thigh', [-0.1, 122, 232], [0.02, 112, 236], [0.1, 122, 230], [0.17, 146, 212]),
  m('tibialis_anterior', 'shin', [0.07, 14, 50], [0.22, 7, 66], [0.44, 6, 60], [0.66, 4, 44], [0.84, -4, 20]),
  m('gastrocnemius', 'shin', [0.02, 140, 220], [0.12, 104, 256], [0.26, 92, 268], [0.38, 108, 252], [0.47, 142, 218]),
  m('soleus', 'shin', [0.44, 84, 122], [0.5, 84, 276], [0.62, 100, 260], [0.76, 132, 228], [0.86, 158, 202]),
];

/** Faint contour lines that give the unlit body its form: fewer and larger than the muscles, so that it stays calm. */
export const RELIEF: readonly Omit<Muscle, 'id'>[] = [
  { part: 'torso', rows: [[0.632, 16, 42, 0.655], [0.66, 7, 58, 0.694], [0.72, 4, 70, 0.75], [0.79, 4, 72, 0.8], [0.84, 4, 72, 0.836], [0.882, 9, 58, 0.862]] },
  { part: 'torso', rows: [[0.5, 173, 179], [0.62, 161, 179], [0.74, 148, 179], [0.83, 128, 179], [0.885, 108, 179]] },
  { part: 'torso', rows: [[-0.12, 122, 178], [-0.05, 106, 179], [0.02, 114, 179], [0.09, 134, 179], [0.13, 156, 179]] },
  { part: 'torso', rows: [[-0.02, 1, 11], [0.1, 1, 22], [0.28, 1, 29], [0.5, 1, 30], [0.6, 1, 25], [0.625, 2, 14]] },
  { part: 'torso', rows: [[0.3, 154, 168], [0.42, 122, 166], [0.54, 99, 158], [0.64, 93, 138], [0.71, 92, 104]] },
  { part: 'upperArm', rows: [[-0.1, -56, 226], [0.04, -60, 230], [0.2, -40, 205], [0.34, 20, 145], [0.42, 66, 92]] },
  { part: 'upperArm', rows: [[0.34, -34, 0], [0.44, -52, 40], [0.58, -58, 52], [0.76, -52, 44], [0.92, -24, 22]] },
  { part: 'upperArm', rows: [[0.3, 150, 246], [0.44, 100, 268], [0.62, 84, 274], [0.78, 100, 262], [0.9, 130, 236]] },
  { part: 'thigh', rows: [[0.18, 0, 40], [0.34, -22, 64], [0.54, -46, 72], [0.74, -66, 62], [0.9, -56, 40], [0.95, -24, 20]] },
  { part: 'thigh', rows: [[0.2, 142, 216], [0.38, 118, 236], [0.6, 112, 246], [0.8, 108, 250], [0.93, 124, 238]] },
  { part: 'shin', rows: [[0.03, 140, 220], [0.12, 104, 256], [0.26, 92, 268], [0.38, 108, 252], [0.47, 142, 218]] },
];

/** The same profile with a section in between every two: for segments that point at the viewer, where single sections would show. */
export const denser = (r: readonly Ring[]): readonly Ring[] => r.flatMap((p, i) => {
  const a = r[Math.max(0, i - 1)], c = r[i + 1], d = r[Math.min(r.length - 1, i + 2)];
  return c ? [p, [0, 1, 2, 3].map((k) => (k === 0 ? (p[0] + c[0]) / 2 : (9 * (p[k] + c[k]) - a[k] - d[k]) / 16)) as unknown as Ring] : [p];
});
