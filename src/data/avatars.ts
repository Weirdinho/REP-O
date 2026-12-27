/**
 * REPWISE avatar gallery. Every avatar is a small set of vector shapes (data), so the website and the native app render the
 * identical artwork from bundled code: nothing is downloaded, nothing can 404, and a user record only stores the avatar's id.
 *
 * To add a design: write a function below that returns a Def and add it to DEFS. Never reuse or rename an id that has shipped,
 * because ids are stored on user accounts. Everything is drawn on a 96 x 96 canvas and shown inside a circle.
 */
export type AvatarCategory = 'athletes' | 'equipment' | 'fitness' | 'abstract';

export interface AvatarShape {
  t: 'circle' | 'rect' | 'path' | 'ellipse' | 'g';
  a: Record<string, string | number>;
  c?: AvatarShape[];
}
export interface AvatarDef {
  id: string;
  name: string;
  category: AvatarCategory;
  bg: [string, string];
  shapes: AvatarShape[];
}

export const AVATAR_CATEGORIES: Array<{ id: AvatarCategory; label: string }> = [
  { id: 'athletes', label: 'Athletes' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'abstract', label: 'Abstract' },
];

// ---- palette -------------------------------------------------------------------------------------------------------
const INK = '#0B0D0C';
const DEEP = '#151917';
const LIME = '#B7F36B';
const LIME_D = '#7FC443';
const WHITE = '#F4F6F2';
const STEEL = '#9AA39C';
const STEEL_D = '#5A635C';
const MINT = '#5FD3B0';
const SKY = '#5BB4F0';
const AMBER = '#F5B94A';
const CORAL = '#F2705C';
const VIOLET = '#8B7CF0';
const ROSE = '#EC6FA6';

const BG = {
  forest: ['#21421C', '#0B0D0C'] as [string, string],
  teal: ['#14463E', '#0A1412'] as [string, string],
  navy: ['#1B3358', '#0B0D14'] as [string, string],
  plum: ['#40244F', '#120B16'] as [string, string],
  ember: ['#53281A', '#140B08'] as [string, string],
  slate: ['#2F3632', '#0B0D0C'] as [string, string],
  lime: ['#C9F78C', '#6FCF4E'] as [string, string],
  sand: ['#F1E6C8', '#D9C48E'] as [string, string],
  sky: ['#9AD4F7', '#4C8FD6'] as [string, string],
  coral: ['#F7A08F', '#D9503F'] as [string, string],
};

// ---- shape helpers -------------------------------------------------------------------------------------------------
type O = Record<string, string | number>;
const C = (cx: number, cy: number, r: number, fill: string, o: O = {}): AvatarShape => ({ t: 'circle', a: { cx, cy, r, fill, ...o } });
const E = (cx: number, cy: number, rx: number, ry: number, fill: string, o: O = {}): AvatarShape => ({ t: 'ellipse', a: { cx, cy, rx, ry, fill, ...o } });
const R = (x: number, y: number, width: number, height: number, rx: number, fill: string, o: O = {}): AvatarShape => ({ t: 'rect', a: { x, y, width, height, rx, fill, ...o } });
const P = (d: string, fill: string, o: O = {}): AvatarShape => ({ t: 'path', a: { d, fill, ...o } });
/** A stroked line or curve. */
const S = (d: string, stroke: string, strokeWidth: number, o: O = {}): AvatarShape => ({ t: 'path', a: { d, fill: 'none', stroke, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', ...o } });
const PL = (pts: number[][], stroke: string, w: number, o: O = {}) => S(`M${pts.map((p) => p.join(' ')).join('L')}`, stroke, w, o);
const G = (transform: string, ...c: AvatarShape[]): AvatarShape => ({ t: 'g', a: { transform }, c });

const def = (id: string, name: string, category: AvatarCategory, bg: [string, string], shapes: AvatarShape[]): AvatarDef => ({ id, name, category, bg, shapes });

// ---- athletes: head-and-shoulders portraits -------------------------------------------------------------------------
interface Bust {
  skin: string;
  skinShade: string;
  hair: string;
  top: string;
  accent: string;
  style: 'short' | 'buzz' | 'bun' | 'pony' | 'afro' | 'cap' | 'headband' | 'beanie' | 'hood';
  garment: 'tee' | 'tank' | 'hoodie';
}
function bust(b: Bust): AvatarShape[] {
  const s: AvatarShape[] = [];
  const hairCap = 'M33 40 C32 26 40 20 49 20 C58 20 65 27 63 40 C60 33 55 30 48 30 C41 30 36 33 33 40 Z';
  if (b.style === 'afro') s.push(C(48, 35, 22, b.hair));
  if (b.style === 'hood') s.push(P('M24 74 C20 40 31 17 48 17 C65 17 76 40 72 74 Z', b.top));
  if (b.style === 'pony') s.push(P('M60 30 C78 28 80 50 70 60 C71 48 67 41 61 38 Z', b.hair));
  // shoulders / clothing
  const shoulders = 'M10 96 C10 76 26 68 48 68 C70 68 86 76 86 96 Z';
  if (b.garment === 'tank') {
    s.push(P(shoulders, b.skin));
    s.push(P('M22 96 L26 79 C30 72 38 70 42 70 C44 77 52 77 54 70 C58 70 66 72 70 79 L74 96 Z', b.top));
  } else {
    s.push(P(shoulders, b.top));
    if (b.garment === 'hoodie') s.push(P('M34 70 C38 84 58 84 62 70 C58 74 38 74 34 70 Z', INK, { opacity: 0.25 }));
    if (b.garment === 'hoodie') s.push(R(47, 80, 2, 16, 1, b.accent));
    s.push(P('M12 90 L84 90 L86 96 L10 96 Z', b.accent, { opacity: 0.9 }));
  }
  s.push(R(41, 54, 14, 20, 6, b.skinShade));
  if (b.garment !== 'tank') s.push(P('M38 70 C42 79 54 79 58 70 C54 72 42 72 38 70 Z', b.skinShade));
  // head
  s.push(C(33.5, 45, 3.2, b.skinShade), C(62.5, 45, 3.2, b.skinShade));
  s.push(E(48, 43, 14.5, 17, b.skin));
  // hair & headwear
  switch (b.style) {
    case 'short':
    case 'pony':
    case 'hood':
      s.push(P(hairCap, b.hair));
      break;
    case 'buzz':
      s.push(P('M34 38 C34 27 41 23 48 23 C55 23 62 27 62 38 C58 31 53 29 48 29 C43 29 38 31 34 38 Z', b.hair));
      break;
    case 'bun':
      s.push(C(48, 16, 7, b.hair), P(hairCap, b.hair));
      break;
    case 'afro':
      s.push(P('M34 38 C34 28 41 25 48 25 C55 25 62 28 62 38 C58 32 53 30 48 30 C43 30 38 32 34 38 Z', b.hair));
      break;
    case 'headband':
      s.push(P(hairCap, b.hair), R(33, 32, 30, 5.5, 2.5, b.accent));
      break;
    case 'cap':
      s.push(P('M33 39 C32 20 64 20 63 39 Z', b.accent), P('M58 37 L78 40 C78 44 62 44 58 42 Z', b.accent), P('M58 37 L78 40 C78 41.5 70 42 58 40.5 Z', INK, { opacity: 0.2 }));
      break;
    case 'beanie':
      s.push(P('M32 38 C31 18 65 18 64 38 Z', b.accent), R(30.5, 33, 35, 7.5, 3.5, b.accent), R(30.5, 36.5, 35, 4, 2, INK, { opacity: 0.18 }), C(48, 15, 3.5, WHITE));
      break;
  }
  return s;
}

const SK = {
  light: ['#F3CDA6', '#DDAE84'],
  tan: ['#DDA775', '#C48B5B'],
  brown: ['#A9703F', '#8E5A30'],
  deep: ['#6B4226', '#55321C'],
  dark: ['#46281A', '#351D12'],
  warm: ['#E8B48A', '#CF9870'],
};
const sk = (k: keyof typeof SK) => ({ skin: SK[k][0], skinShade: SK[k][1] });

// ---- athletes: action pictograms ----------------------------------------------------------------------------------
const FIG = 6.5;
const head = (x: number, y: number, c = WHITE) => C(x, y, 6.5, c);

// ---- equipment ---------------------------------------------------------------------------------------------------
const hex = (cx: number, cy: number, r: number) =>
  `M${[0, 1, 2, 3, 4, 5].map((i) => `${(cx + r * Math.cos((Math.PI / 3) * i + Math.PI / 6)).toFixed(1)} ${(cy + r * Math.sin((Math.PI / 3) * i + Math.PI / 6)).toFixed(1)}`).join('L')}Z`;

const wave = (y: number, amp: number, phase: number) => {
  const pts: string[] = [];
  for (let x = -4; x <= 100; x += 4) pts.push(`${x} ${(y + amp * Math.sin((x / 96) * Math.PI * 2 + phase)).toFixed(1)}`);
  return `M${pts.join('L')}L100 100L-4 100Z`;
};

const DEFS: AvatarDef[] = [
  // Athletes: portraits
  def('athlete-lifter', 'Lifter', 'athletes', BG.forest, bust({ ...sk('tan'), hair: '#1B1B1B', top: LIME, accent: INK, style: 'headband', garment: 'tank' })),
  def('athlete-runner', 'Runner', 'athletes', BG.navy, bust({ ...sk('deep'), hair: '#141414', top: SKY, accent: WHITE, style: 'cap', garment: 'tee' })),
  def('athlete-yogi', 'Flow', 'athletes', BG.plum, bust({ ...sk('light'), hair: '#5B3A28', top: ROSE, accent: WHITE, style: 'bun', garment: 'tank' })),
  def('athlete-boxer', 'Boxer', 'athletes', BG.ember, bust({ ...sk('brown'), hair: '#101010', top: CORAL, accent: INK, style: 'buzz', garment: 'tank' })),
  def('athlete-cyclist', 'Rider', 'athletes', BG.teal, bust({ ...sk('warm'), hair: '#7A4B24', top: MINT, accent: INK, style: 'pony', garment: 'tee' })),
  def('athlete-hoodie', 'Warm-up', 'athletes', BG.slate, bust({ ...sk('dark'), hair: '#0E0E0E', top: '#3A423D', accent: LIME, style: 'hood', garment: 'hoodie' })),
  def('athlete-crossfit', 'Crossfit', 'athletes', BG.lime, bust({ ...sk('tan'), hair: '#E3A33A', top: INK, accent: LIME, style: 'afro', garment: 'tank' })),
  def('athlete-winter', 'Early bird', 'athletes', BG.sand, bust({ ...sk('brown'), hair: '#1B1B1B', top: '#2B3A55', accent: AMBER, style: 'beanie', garment: 'hoodie' })),
  // Athletes: pictograms
  def('move-press', 'Overhead press', 'athletes', BG.forest, [
    R(16, 17, 64, 4.5, 2, WHITE), R(12, 9, 6, 20, 3, LIME), R(78, 9, 6, 20, 3, LIME), R(19, 12, 5, 14, 2.5, LIME_D), R(72, 12, 5, 14, 2.5, LIME_D),
    head(48, 33), PL([[48, 42], [48, 62]], LIME, FIG + 2), PL([[48, 62], [40, 84]], LIME, FIG), PL([[48, 62], [56, 84]], LIME, FIG),
    PL([[48, 46], [37, 38], [32, 22]], LIME, FIG - 1), PL([[48, 46], [59, 38], [64, 22]], LIME, FIG - 1),
  ]),
  def('move-sprint', 'Sprinter', 'athletes', BG.navy, [
    S('M10 84 L86 84', STEEL_D, 2, { opacity: 0.8 }), S('M12 40 L26 40 M8 50 L22 50 M14 60 L28 60', SKY, 3, { opacity: 0.55 }),
    head(60, 27), PL([[55, 36], [44, 56]], WHITE, FIG + 2), PL([[44, 56], [58, 62], [56, 80]], WHITE, FIG), PL([[44, 56], [34, 70], [20, 66]], WHITE, FIG),
    PL([[54, 40], [64, 50], [72, 42]], SKY, FIG - 1), PL([[54, 40], [44, 50], [36, 40]], SKY, FIG - 1),
  ]),
  def('move-pullup', 'Pull-up', 'athletes', BG.plum, [
    R(18, 16, 60, 4.5, 2, STEEL), R(18, 12, 4, 12, 2, STEEL), R(74, 12, 4, 12, 2, STEEL),
    head(48, 33, WHITE), PL([[38, 19], [34, 32], [44, 41]], VIOLET, FIG - 1), PL([[58, 19], [62, 32], [52, 41]], VIOLET, FIG - 1),
    PL([[48, 41], [48, 62]], WHITE, FIG + 2), PL([[48, 62], [43, 74], [51, 84]], WHITE, FIG), PL([[48, 62], [53, 74], [45, 84]], WHITE, FIG - 1.5),
  ]),
  def('move-plank', 'Plank', 'athletes', BG.teal, [
    S('M10 74 L86 74', STEEL_D, 2, { opacity: 0.8 }),
    head(71, 46, WHITE), PL([[64, 54], [22, 66]], MINT, FIG + 2), PL([[22, 66], [16, 74]], MINT, FIG), PL([[62, 56], [62, 74]], WHITE, FIG - 1), PL([[56, 57], [56, 74]], WHITE, FIG - 1),
  ]),

  // Equipment
  def('gear-dumbbell', 'Dumbbell', 'equipment', BG.forest, [
    G('rotate(-35 48 48)', R(33, 44.5, 30, 7, 3, WHITE), R(25, 33, 8, 30, 3, LIME), R(63, 33, 8, 30, 3, LIME), R(17, 39, 8, 18, 3, LIME_D), R(71, 39, 8, 18, 3, LIME_D), R(25, 33, 3, 30, 1.5, WHITE, { opacity: 0.25 }), R(63, 33, 3, 30, 1.5, WHITE, { opacity: 0.25 })),
  ]),
  def('gear-barbell', 'Barbell', 'equipment', BG.slate, [
    G('rotate(-18 48 48)', R(8, 45.5, 80, 5, 2.5, STEEL), R(24, 24, 8, 48, 4, LIME), R(33, 30, 6, 36, 3, LIME_D), R(57, 30, 6, 36, 3, LIME_D), R(64, 24, 8, 48, 4, LIME), R(40, 41.5, 3, 13, 1, STEEL_D), R(53, 41.5, 3, 13, 1, STEEL_D)),
  ]),
  def('gear-kettlebell', 'Kettlebell', 'equipment', BG.navy, [
    S('M33 42 C32 14 64 14 63 42', STEEL, 7), C(48, 59, 24, SKY), C(48, 59, 24, 'none', { stroke: WHITE, strokeWidth: 1.5, opacity: 0.25 }),
    E(40, 50, 7, 10, WHITE, { opacity: 0.22 }), R(34, 78, 28, 5, 2.5, '#2F78B4'), C(48, 62, 7, INK, { opacity: 0.25 }),
  ]),
  def('gear-plate', 'Weight plate', 'equipment', BG.ember, [
    C(48, 48, 31, CORAL), C(48, 48, 25, 'none', { stroke: INK, strokeWidth: 2, opacity: 0.35 }), C(48, 48, 7, '#53281A'), C(48, 48, 7, 'none', { stroke: WHITE, strokeWidth: 2, opacity: 0.5 }),
    C(48, 26, 3, INK, { opacity: 0.4 }), C(48, 70, 3, INK, { opacity: 0.4 }), C(26, 48, 3, INK, { opacity: 0.4 }), C(70, 48, 3, INK, { opacity: 0.4 }),
    P('M26 34 A26 26 0 0 1 44 22', 'none', { stroke: WHITE, strokeWidth: 3, strokeLinecap: 'round', opacity: 0.4 }),
  ]),
  def('gear-band', 'Resistance band', 'equipment', BG.plum, [
    R(12, 36, 11, 28, 5, WHITE), R(73, 36, 11, 28, 5, WHITE),
    S('M23 44 C32 84 64 84 73 44', VIOLET, 6), S('M23 56 C34 92 62 92 73 56', ROSE, 6, { opacity: 0.85 }), R(15, 42, 5, 16, 2, STEEL, { opacity: 0.5 }), R(76, 42, 5, 16, 2, STEEL, { opacity: 0.5 }),
  ]),
  def('gear-belt', 'Lifting belt', 'equipment', BG.lime, [
    P('M8 38 C30 31 66 31 88 38 L88 62 C66 55 30 55 8 62 Z', INK), P('M8 38 C30 31 66 31 88 38 L88 43 C66 36 30 36 8 43 Z', WHITE, { opacity: 0.12 }),
    R(38, 35, 20, 26, 4, '#CFD6D0'), R(42, 39, 12, 18, 2.5, INK), R(46.5, 43, 3, 10, 1.5, '#CFD6D0'),
    C(18, 49, 1.8, '#5A635C'), C(26, 47.5, 1.8, '#5A635C'), C(70, 47.5, 1.8, '#5A635C'), C(78, 49, 1.8, '#5A635C'),
    S('M10 41 C30 34 66 34 86 41', WHITE, 1.2, { strokeDasharray: '3 3', opacity: 0.35 }),
  ]),
  def('gear-rope', 'Jump rope', 'equipment', BG.teal, [
    S('M25 68 C2 12 94 8 71 68', MINT, 3.5), R(20, 62, 10, 22, 5, WHITE), R(66, 62, 10, 22, 5, WHITE), R(20, 66, 10, 5, 2, INK, { opacity: 0.25 }), R(66, 66, 10, 5, 2, INK, { opacity: 0.25 }),
  ]),
  def('gear-shaker', 'Shaker', 'equipment', BG.coral, [
    P('M31 38 L65 38 L60 80 Q59.5 84 55 84 L41 84 Q36.5 84 36 80 Z', WHITE, { opacity: 0.92 }), P('M34 58 L62 58 L60 80 Q59.5 84 55 84 L41 84 Q36.5 84 36 80 Z', '#7A2418', { opacity: 0.85 }),
    R(29, 28, 38, 11, 4, INK), R(40, 18, 16, 10, 4, INK), S('M40 48 L48 48 M40 55 L46 55', '#7A2418', 2, { opacity: 0.5 }),
  ]),
  def('gear-stopwatch', 'Stopwatch', 'equipment', BG.sky, [
    R(43, 15, 10, 8, 2, INK), G('rotate(40 48 54)', R(44, 17, 8, 7, 2, INK)), C(48, 55, 28, INK), C(48, 55, 23, WHITE),
    PL([[48, 55], [48, 38]], INK, 3.5), PL([[48, 55], [60, 62]], '#E0483A', 3), C(48, 55, 3.2, INK),
    S('M48 34 L48 37 M48 73 L48 76 M27 55 L30 55 M66 55 L69 55', STEEL_D, 2),
  ]),
  def('gear-glove', 'Boxing glove', 'equipment', BG.ember, [
    P('M30 40 C28 24 42 17 54 19 C68 21 73 33 71 46 C70 56 67 61 63 65 L63 78 L37 78 L37 64 C31 57 31 49 30 40 Z', CORAL),
    P('M26 52 C20 46 26 38 34 42 C36 46 36 54 34 58 C30 58 27 56 26 52 Z', '#D9503F'), R(34, 70, 32, 14, 4, WHITE), R(34, 70, 32, 4, 2, INK, { opacity: 0.15 }),
    P('M44 24 C52 22 60 26 62 34', 'none', { stroke: WHITE, strokeWidth: 3, strokeLinecap: 'round', opacity: 0.4 }),
  ]),
  def('gear-medball', 'Medicine ball', 'equipment', BG.forest, [
    C(48, 48, 31, LIME_D), C(48, 48, 31, 'none', { stroke: INK, strokeWidth: 2.2 }),
    S('M17 48 C34 40 62 40 79 48', INK, 2.2), S('M48 17 C38 34 38 62 48 79', INK, 2.2), S('M48 17 C58 34 58 62 48 79', INK, 2.2), E(37, 36, 8, 5, WHITE, { opacity: 0.22 }),
  ]),

  // Fitness graphics
  def('fit-torso', 'V-taper', 'fitness', BG.slate, [
    P('M18 24 C28 18 68 18 78 24 L70 46 C67 62 60 70 58 82 L38 82 C36 70 29 62 26 46 Z', LIME),
    S('M48 26 L48 80', INK, 2.2, { opacity: 0.45 }), S('M30 38 C40 44 56 44 66 38', INK, 2.2, { opacity: 0.45 }), S('M40 54 L56 54 M41 63 L55 63 M42 72 L54 72', INK, 2.2, { opacity: 0.45 }),
    C(20, 28, 8, LIME_D), C(76, 28, 8, LIME_D),
  ]),
  def('fit-pulse', 'Heartbeat', 'fitness', BG.teal, [
    C(48, 48, 33, 'none', { stroke: MINT, strokeWidth: 2, opacity: 0.35 }), PL([[8, 52], [30, 52], [38, 30], [48, 72], [58, 38], [64, 52], [88, 52]], MINT, 5),
    C(88, 52, 0.1, MINT), C(48, 72, 3.5, WHITE),
  ]),
  def('fit-flame', 'Streak', 'fitness', BG.ember, [
    P('M48 12 C53 28 72 34 72 56 C72 72 62 84 48 84 C34 84 24 72 24 57 C24 46 31 40 35 35 C35 44 39 48 44 48 C42 36 44 24 48 12 Z', AMBER),
    P('M49 42 C52 52 62 56 62 68 C62 77 56 82 48 82 C40 82 34 77 34 69 C34 62 38 58 41 55 C42 60 45 62 47 62 C46 54 47 48 49 42 Z', '#FFE08A'),
  ]),
  def('fit-bolt', 'Power', 'fitness', BG.plum, [
    C(48, 48, 33, VIOLET, { opacity: 0.22 }), P('M55 10 L27 54 L45 54 L39 86 L69 40 L51 40 Z', AMBER), P('M55 10 L27 54 L36 54 L58 20 Z', WHITE, { opacity: 0.3 }),
  ]),
  def('fit-trophy', 'Champion', 'fitness', BG.navy, [
    S('M31 26 C16 26 16 46 33 48', AMBER, 5), S('M65 26 C80 26 80 46 63 48', AMBER, 5),
    P('M30 18 H66 V38 C66 53 58 61 48 61 C38 61 30 53 30 38 Z', AMBER), P('M34 20 H42 V40 C42 50 38 54 34 52 Z', WHITE, { opacity: 0.3 }),
    R(43.5, 60, 9, 12, 2, '#D69A22'), R(32, 71, 32, 9, 3.5, '#D69A22'), R(32, 71, 32, 3, 1.5, WHITE, { opacity: 0.25 }),
  ]),
  def('fit-peak', 'Summit', 'fitness', BG.sky, [
    C(70, 28, 9, WHITE, { opacity: 0.9 }), P('M6 80 L36 32 L51 55 L63 40 L90 80 Z', INK), P('M36 32 L28 45 L36 41 L42 46 Z', WHITE), P('M63 40 L57 49 L63 46 L68 50 Z', WHITE), P('M6 80 L90 80 L90 86 L6 86 Z', '#2B3A55'),
  ]),
  def('fit-target', 'Goal', 'fitness', BG.coral, [
    C(46, 52, 30, WHITE), C(46, 52, 23, '#E0483A'), C(46, 52, 16, WHITE), C(46, 52, 9, '#E0483A'), C(46, 52, 3, INK),
    PL([[50, 48], [76, 20]], INK, 3.5), P('M76 20 L68 22 L74 28 Z', INK), P('M76 20 L84 12 L86 18 L80 24 Z', INK), P('M76 20 L84 12 L78 10 L72 16 Z', INK, { opacity: 0.7 }),
  ]),
  def('fit-medal', 'Medal', 'fitness', BG.plum, [
    P('M28 8 L44 40 L52 40 L36 8 Z', ROSE), P('M68 8 L52 40 L44 40 L60 8 Z', VIOLET), C(48, 58, 24, AMBER), C(48, 58, 19, 'none', { stroke: '#D69A22', strokeWidth: 2.5 }),
    P('M48 44 L52 53 L62 54 L55 61 L57 71 L48 66 L39 71 L41 61 L34 54 L44 53 Z', WHITE),
  ]),

  // Abstract
  def('abs-rings', 'Rings', 'abstract', BG.forest, [
    C(32, 64, 54, 'none', { stroke: LIME, strokeWidth: 3, opacity: 0.25 }), C(32, 64, 42, 'none', { stroke: LIME, strokeWidth: 3, opacity: 0.45 }), C(32, 64, 30, 'none', { stroke: LIME, strokeWidth: 3, opacity: 0.7 }), C(32, 64, 18, LIME), C(32, 64, 7, INK),
  ]),
  def('abs-bands', 'Bands', 'abstract', BG.slate, [
    G('rotate(-35 48 48)', R(-20, 14, 140, 14, 7, LIME), R(-20, 34, 140, 10, 5, WHITE, { opacity: 0.9 }), R(-20, 50, 140, 14, 7, LIME_D), R(-20, 70, 140, 8, 4, STEEL, { opacity: 0.7 })),
  ]),
  def('abs-hex', 'Hive', 'abstract', BG.teal, [
    P(hex(48, 48, 15), MINT), P(hex(48, 22.5, 15), MINT, { opacity: 0.45 }), P(hex(26, 35.5, 15), WHITE, { opacity: 0.85 }), P(hex(70, 35.5, 15), MINT, { opacity: 0.25 }), P(hex(26, 60.5, 15), MINT, { opacity: 0.25 }), P(hex(70, 60.5, 15), WHITE, { opacity: 0.55 }), P(hex(48, 73.5, 15), MINT, { opacity: 0.6 }),
  ]),
  def('abs-waves', 'Tide', 'abstract', BG.navy, [
    C(66, 28, 12, WHITE, { opacity: 0.9 }), P(wave(52, 7, 0), SKY, { opacity: 0.45 }), P(wave(62, 7, 1.6), SKY, { opacity: 0.7 }), P(wave(72, 6, 3.1), '#2F78B4'),
  ]),
  def('abs-orbit', 'Orbit', 'abstract', BG.plum, [
    G('rotate(-25 48 48)', E(48, 48, 40, 15, 'none', { stroke: VIOLET, strokeWidth: 3, opacity: 0.7 }), E(48, 48, 32, 9, 'none', { stroke: ROSE, strokeWidth: 2, opacity: 0.5 })), C(48, 48, 14, WHITE), C(48, 48, 14, 'none', { stroke: ROSE, strokeWidth: 2, opacity: 0.0 }),
    C(78, 36, 5, ROSE), C(20, 58, 4, VIOLET),
  ]),
  def('abs-split', 'Duo', 'abstract', BG.slate, [
    P('M48 14 A34 34 0 0 0 48 82 Z', LIME), P('M48 14 A34 34 0 0 1 48 82 Z', WHITE, { opacity: 0.92 }), C(48, 48, 12, INK), C(48, 48, 5, LIME),
  ]),
  def('abs-chevrons', 'Ascend', 'abstract', BG.ember, [
    PL([[22, 70], [48, 50], [74, 70]], AMBER, 8, { opacity: 0.45 }), PL([[22, 54], [48, 34], [74, 54]], AMBER, 8, { opacity: 0.75 }), PL([[22, 38], [48, 18], [74, 38]], WHITE, 8),
  ]),
  def('abs-dots', 'Grid', 'abstract', BG.lime, (() => {
    const out: AvatarShape[] = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) out.push(C(20 + x * 14, 20 + y * 14, 2 + ((x + y) % 5) * 1.2, INK, { opacity: 0.35 + ((x * y) % 3) * 0.2 }));
    return out;
  })()),
  def('abs-mosaic', 'Facets', 'abstract', BG.navy, [
    P('M10 10 L52 10 L10 52 Z', SKY), P('M52 10 L86 10 L86 44 Z', WHITE, { opacity: 0.85 }), P('M86 44 L86 86 L44 86 Z', '#2F78B4'), P('M10 52 L44 86 L10 86 Z', SKY, { opacity: 0.55 }), P('M52 10 L86 44 L44 86 L10 52 Z', INK, { opacity: 0.55 }), P('M48 28 L68 48 L48 68 L28 48 Z', LIME),
  ]),
  def('abs-sunrise', 'Sunrise', 'abstract', BG.coral, [
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => S(`M48 66 L${(48 + 46 * Math.cos(Math.PI + (Math.PI / 6) * i)).toFixed(1)} ${(66 + 46 * Math.sin(Math.PI + (Math.PI / 6) * i)).toFixed(1)}`, WHITE, 3, { opacity: 0.45 })),
    P('M22 66 A26 26 0 0 1 74 66 Z', AMBER), R(0, 66, 96, 30, 0, '#7A2418'), R(0, 66, 96, 3, 0, WHITE, { opacity: 0.35 }),
  ]),
  def('abs-aurora', 'Aurora', 'abstract', BG.teal, [
    C(34, 38, 26, LIME, { opacity: 0.55 }), C(62, 46, 26, MINT, { opacity: 0.55 }), C(48, 66, 24, SKY, { opacity: 0.5 }), C(48, 48, 5, WHITE, { opacity: 0.9 }),
  ]),
];

export const AVATARS: readonly AvatarDef[] = DEFS;
const BY_ID = new Map(DEFS.map((d) => [d.id, d]));

export const isAvatarId = (v: unknown): v is string => typeof v === 'string' && BY_ID.has(v);
export const avatarById = (id: unknown): AvatarDef | undefined => (typeof id === 'string' ? BY_ID.get(id) : undefined);

/** Starter pool a new or legacy account is given from. A fixed list, so an account's default never changes when the gallery grows. */
const DEFAULT_POOL = [
  'athlete-lifter', 'athlete-runner', 'athlete-yogi', 'athlete-boxer', 'athlete-cyclist', 'athlete-crossfit',
  'gear-dumbbell', 'gear-kettlebell', 'gear-plate', 'fit-flame', 'fit-bolt', 'fit-trophy', 'fit-peak', 'abs-rings', 'abs-aurora', 'abs-split',
];
export const FALLBACK_AVATAR_ID = 'athlete-lifter';

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** A stable, attractive default for an account with no chosen avatar (derived from its id, so it is the same on every device). */
export const defaultAvatarId = (seed: string): string => DEFAULT_POOL[hash(seed || 'repwise') % DEFAULT_POOL.length];
/** The avatar to show: the chosen one if it still exists, else the account's default. */
export const resolveAvatarId = (chosen: unknown, seed: string): string => (isAvatarId(chosen) ? chosen : defaultAvatarId(seed));

// ---- rendering (web builds an SVG string; native maps the same shapes onto react-native-svg) ----------------------------
const KEBAB: Record<string, string> = {
  strokeWidth: 'stroke-width', strokeLinecap: 'stroke-linecap', strokeLinejoin: 'stroke-linejoin', strokeDasharray: 'stroke-dasharray',
};
const attrs = (a: Record<string, string | number>) => Object.entries(a).map(([k, v]) => `${KEBAB[k] ?? k}="${String(v)}"`).join(' ');
const shapeToSvg = (s: AvatarShape): string =>
  s.t === 'g' ? `<g ${attrs(s.a)}>${(s.c ?? []).map(shapeToSvg).join('')}</g>` : `<${s.t} ${attrs(s.a)}/>`;

export function avatarSvg(id: string): string {
  const d = BY_ID.get(id) ?? (BY_ID.get(FALLBACK_AVATAR_ID) as AvatarDef);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${d.bg[0]}"/><stop offset="1" stop-color="${d.bg[1]}"/></linearGradient></defs>` +
    `<rect width="96" height="96" fill="url(#g)"/>${d.shapes.map(shapeToSvg).join('')}` +
    `<ellipse cx="30" cy="14" rx="40" ry="18" fill="#fff" opacity="0.06"/></svg>`
  );
}
export const avatarDataUri = (id: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatarSvg(id))}`;
