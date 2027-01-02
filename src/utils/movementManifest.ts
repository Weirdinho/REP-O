import type { Exercise } from '../types/repwise.ts';

/** Key positions of an exercise as time-stamped joints, for the export package of the content studio. */
export function buildLottieCompatibleManifest(exercise: Exercise) {
  return {
    v: '5.9.0', fr: 60, ip: 0, op: 180, w: 1080, h: 1920, nm: `REPWISE_${exercise.id}`,
    meta: { generator: 'REPWISE Visual Movement Engine', muscleGroup: exercise.muscleGroup, equipment: exercise.equipment },
    keyframes: exercise.poses.map((p, i) => ({
      timeSec: i * 1.2, phase: p.phase, label: p.label,
      joints: { head: p.head, neck: p.neck, shoulderL: p.shoulderL, shoulderR: p.shoulderR, elbowL: p.elbowL, elbowR: p.elbowR, wristL: p.wristL, wristR: p.wristR, hip: p.hip, kneeL: p.kneeL, kneeR: p.kneeR, ankleL: p.ankleL, ankleR: p.ankleR },
    })),
  };
}
