/**
 * Mobility and stretching moves and routines. Text-guided (no animated figure yet), with a hold time per move so a routine
 * can be run on a timer. Every hold is gentle and static or slow; nothing here asks anyone to push into pain.
 */
export interface MobilityMove {
  id: string;
  name: string;
  area: 'hips' | 'hamstrings' | 'quads' | 'calves' | 'back' | 'shoulders' | 'chest' | 'neck' | 'full body';
  /** Seconds to hold or work for, per side when `perSide`. */
  holdSec: number;
  perSide: boolean;
  steps: string[];
  cue: string;
}

export const MOBILITY_MOVES: MobilityMove[] = [
  { id: 'cat-cow', name: 'Cat-cow', area: 'back', holdSec: 40, perSide: false, steps: ['Start on hands and knees, hands under shoulders, knees under hips.', 'Breathe in and let your belly drop, lifting your chest and tailbone slightly.', 'Breathe out and round your back toward the ceiling, tucking your chin.'], cue: 'Move slowly with your breath. Keep it comfortable, not at the end of your range.' },
  { id: 'childs-pose', name: "Child's pose", area: 'back', holdSec: 40, perSide: false, steps: ['Sit back toward your heels with knees apart.', 'Walk your hands forward and rest your forehead down.', 'Let your breathing slow and your back widen.'], cue: 'If your knees complain, put a folded towel behind them or sit higher.' },
  { id: 'hip-flexor', name: 'Half-kneeling hip flexor stretch', area: 'hips', holdSec: 30, perSide: true, steps: ['Kneel on one knee with the other foot forward, knee over ankle.', 'Tuck your pelvis under and gently shift forward.', 'Feel a stretch at the front of the back-leg hip.'], cue: 'Keep your ribs down and do not arch your lower back.' },
  { id: 'pigeon', name: 'Figure-four glute stretch', area: 'hips', holdSec: 30, perSide: true, steps: ['Lie on your back with knees bent.', 'Cross one ankle over the opposite knee.', 'Pull the lower thigh toward your chest until you feel the outer hip stretch.'], cue: 'Stay relaxed in your neck and shoulders.' },
  { id: 'hamstring', name: 'Lying hamstring stretch', area: 'hamstrings', holdSec: 30, perSide: true, steps: ['Lie on your back, one leg extended on the floor.', 'Raise the other leg, holding behind the thigh or calf (a towel helps).', 'Straighten the knee gently until you feel the back of the thigh.'], cue: 'A mild pull is right. Do not lock the knee hard.' },
  { id: 'quad', name: 'Standing quad stretch', area: 'quads', holdSec: 30, perSide: true, steps: ['Stand tall, holding a wall or chair for balance.', 'Bend one knee and hold your ankle behind you.', 'Keep knees close together and hips tucked slightly.'], cue: 'Do not pull so hard that your knee hurts.' },
  { id: 'calf', name: 'Wall calf stretch', area: 'calves', holdSec: 30, perSide: true, steps: ['Stand facing a wall, hands on it.', 'Step one foot back, heel down, leg straight.', 'Lean in until you feel the calf stretch.'], cue: 'Keep the back heel on the floor.' },
  { id: 'thoracic-rotation', name: 'Thread the needle', area: 'back', holdSec: 30, perSide: true, steps: ['Start on hands and knees.', 'Slide one arm under your body, palm up, and rest your shoulder and ear down.', 'Hold, breathing into the upper back.'], cue: 'Go only as far as feels comfortable in the shoulder.' },
  { id: 'doorway-chest', name: 'Doorway chest stretch', area: 'chest', holdSec: 30, perSide: true, steps: ['Stand in a doorway, forearm on the frame at shoulder height or a bit lower.', 'Step through slightly until you feel the front of the shoulder and chest.', 'Keep your ribs down.'], cue: 'Stop if you feel tingling or pinching in the shoulder.' },
  { id: 'cross-body-shoulder', name: 'Cross-body shoulder stretch', area: 'shoulders', holdSec: 25, perSide: true, steps: ['Bring one arm across your chest.', 'Hold it with the other arm just above or below the elbow.', 'Keep your shoulders away from your ears.'], cue: 'Pull the arm, not the shoulder, across.' },
  { id: 'neck-side', name: 'Gentle neck side stretch', area: 'neck', holdSec: 25, perSide: true, steps: ['Sit or stand tall.', 'Lower one ear toward the same shoulder.', 'Let the weight of your head stretch, without pulling.'], cue: 'No hands pulling and no forcing. Stop if you feel dizzy.' },
  { id: 'worlds-greatest', name: 'Lunge with rotation', area: 'full body', holdSec: 30, perSide: true, steps: ['Step into a long lunge with both hands on the floor inside the front foot.', 'Rotate your chest toward the front knee and reach that arm up.', 'Return and repeat slowly through the time.'], cue: 'Keep the movement smooth. Use less range if your back or hip feels pinched.' },
  { id: 'deep-squat', name: 'Supported deep squat hold', area: 'hips', holdSec: 40, perSide: false, steps: ['Hold a stable post or doorframe and sink into a squat, feet turned out slightly.', 'Keep heels down if you can, or raise them on a rolled towel.', 'Press knees gently outward over your toes.'], cue: 'Use the support so your back stays long and relaxed.' },
  { id: 'breathing', name: 'Box breathing to finish', area: 'full body', holdSec: 60, perSide: false, steps: ['Sit or lie comfortably.', 'Breathe in for four, hold for four, out for four, hold for four.', 'Repeat gently for the full minute.'], cue: 'Breathe through your nose and keep it easy, not strained.' },
];
export const MOBILITY_MOVE_BY_ID = new Map(MOBILITY_MOVES.map((m) => [m.id, m]));

export interface MobilityRoutine { id: string; name: string; blurb: string; moves: string[] }
export const MOBILITY_ROUTINES: MobilityRoutine[] = [
  { id: 'quick-reset', name: 'Quick reset', blurb: 'A short whole-body loosen-up for a desk day or a rest day.', moves: ['cat-cow', 'childs-pose', 'hip-flexor', 'hamstring', 'cross-body-shoulder', 'breathing'] },
  { id: 'hips-and-legs', name: 'Hips and legs', blurb: 'Hips, hamstrings, quads and calves. Good after leg day.', moves: ['hip-flexor', 'pigeon', 'hamstring', 'quad', 'calf', 'deep-squat'] },
  { id: 'upper-body', name: 'Upper back and shoulders', blurb: 'Back, chest, shoulders and neck. Good after pressing and rowing.', moves: ['cat-cow', 'thoracic-rotation', 'doorway-chest', 'cross-body-shoulder', 'neck-side', 'childs-pose'] },
  { id: 'full-flow', name: 'Full-body flow', blurb: 'The longest one, head to toe.', moves: ['cat-cow', 'worlds-greatest', 'hip-flexor', 'pigeon', 'hamstring', 'calf', 'thoracic-rotation', 'doorway-chest', 'neck-side', 'breathing'] },
];
export const MOBILITY_ROUTINE_BY_ID = new Map(MOBILITY_ROUTINES.map((r) => [r.id, r]));

/** Seconds spent on one move, both sides included, plus a short change-over. */
export const SWITCH_SEC = 6;
export const moveSeconds = (m: MobilityMove): number => m.holdSec * (m.perSide ? 2 : 1) + (m.perSide ? SWITCH_SEC : 0);
export const routineSeconds = (r: MobilityRoutine): number => r.moves.reduce((n, id) => n + moveSeconds(MOBILITY_MOVE_BY_ID.get(id)!) + SWITCH_SEC, 0);

/** Rules shared by server and clients. */
export const MOBILITY_MIN_CREDIT_SEC = 300; // 5 minutes of real, timed work before it counts for XP or a challenge
export const MOBILITY_MIN_ELAPSED_RATIO = 0.85; // the server clock must show at least this much of the planned time passed
export const MOBILITY_MAX_DAILY_SESSIONS = 2; // sessions per day that count toward challenges
export const MOBILITY_MAX_DAILY_MIN = 60; // minutes per day that count toward challenges
