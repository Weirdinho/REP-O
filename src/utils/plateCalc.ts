/** Pure barbell plate maths. The names say kg, but any one unit works as long as target, bar and plates share it. Plates are loaded in identical pairs, one per side. */

export const BAR_WEIGHTS_KG = [20, 15, 10] as const;
export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
export const BAR_WEIGHTS_LB = [45, 35, 15] as const;
export const DEFAULT_PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;
export const plateSet = (unit: 'kg' | 'lb'): { bars: readonly number[]; plates: readonly number[] } =>
  unit === 'lb' ? { bars: BAR_WEIGHTS_LB, plates: DEFAULT_PLATES_LB } : { bars: BAR_WEIGHTS_KG, plates: DEFAULT_PLATES_KG };

export interface PlateCount {
  plateKg: number;
  /** Plates of this size on EACH side. */
  count: number;
}

export interface PlateResult {
  barKg: number;
  targetKg: number;
  /** Plates for one side, heaviest (closest to the collar's inside) first. */
  perSide: PlateCount[];
  /** Total barbell weight with these plates. */
  achievedKg: number;
  /** True when achievedKg equals the target exactly. */
  exact: boolean;
  /** achievedKg - targetKg (negative = lighter than asked). */
  diffKg: number;
  /** The target is lighter than the empty bar (the bar alone is the nearest load). */
  belowBar: boolean;
  /** Nearest loadable weights either side of the target (equal to targetKg when exact). */
  lowerKg: number;
  upperKg: number;
}

// Work in hundredths of a kg so 1.25 / 2.5 never accumulate floating point error.
const toU = (kg: number) => Math.round(kg * 100);
const fromU = (u: number) => u / 100;

function cleanPlates(plates: readonly number[]): number[] {
  return [...new Set(plates.filter((p) => Number.isFinite(p) && p > 0))].sort((a, b) => b - a);
}

/** Greedy fill of `perSideU` with unlimited plates; returns the plates and what could not be filled. */
function fill(perSideU: number, platesU: number[]): { counts: Array<{ u: number; count: number }>; leftoverU: number } {
  let rest = perSideU;
  const counts: Array<{ u: number; count: number }> = [];
  for (const p of platesU) {
    const c = Math.floor(rest / p);
    if (c > 0) {
      counts.push({ u: p, count: c });
      rest -= c * p;
    }
  }
  return { counts, leftoverU: rest };
}

/**
 * Plates per side for `targetKg` on a bar of `barKg`. When the target cannot be built exactly with the available
 * plates (or is below the bar) the nearest loadable weight is returned (ties go to the lighter load).
 */
export function calculatePlates(
  targetKg: number,
  barKg: number,
  plates: readonly number[] = DEFAULT_PLATES_KG,
): PlateResult {
  const set = cleanPlates(plates);
  const platesU = set.map(toU);
  const bar = Number.isFinite(barKg) && barKg >= 0 ? barKg : 20;
  const target = Number.isFinite(targetKg) && targetKg > 0 ? targetKg : 0;
  const barU = toU(bar);
  const targetU = toU(target);

  if (targetU <= barU || platesU.length === 0) {
    return {
      barKg: bar,
      targetKg: target,
      perSide: [],
      achievedKg: bar,
      exact: targetU === barU,
      diffKg: fromU(barU - targetU),
      belowBar: targetU < barU,
      lowerKg: targetU < barU ? bar : bar,
      upperKg: bar,
    };
  }

  const smallest = platesU[platesU.length - 1];
  const perSideU = (targetU - barU) / 2;
  const { counts, leftoverU } = fill(Math.floor(perSideU), platesU);
  // Everything loadable is bar + 2 * (multiple of the smallest plate) when plates are multiples of the smallest one;
  // for arbitrary sets the greedy remainder is the true gap to the lower neighbour.
  const lowerPerSideU = Math.floor(perSideU) - leftoverU;
  const lowerKg = fromU(barU + 2 * lowerPerSideU);
  const upperKg = leftoverU === 0 && Math.floor(perSideU) === perSideU ? lowerKg : fromU(barU + 2 * (lowerPerSideU + smallest));
  const exact = leftoverU === 0 && Math.floor(perSideU) === perSideU;

  let chosenU = lowerPerSideU;
  if (!exact) {
    const downGap = targetU - (barU + 2 * lowerPerSideU);
    const upGap = barU + 2 * (lowerPerSideU + smallest) - targetU;
    if (upGap < downGap) chosenU = lowerPerSideU + smallest;
  }
  const finalFill = chosenU === lowerPerSideU ? counts : fill(chosenU, platesU).counts;
  const achievedU = barU + 2 * chosenU;
  return {
    barKg: bar,
    targetKg: target,
    perSide: finalFill.map((c) => ({ plateKg: fromU(c.u), count: c.count })),
    achievedKg: fromU(achievedU),
    exact,
    diffKg: fromU(achievedU - targetU),
    belowBar: false,
    lowerKg: exact ? target : lowerKg,
    upperKg: exact ? target : upperKg,
  };
}

/** "20 + 10 + 2.5" style label for one side ("20 ×2 + 5" when a plate repeats). */
export function describePerSide(perSide: PlateCount[]): string {
  if (!perSide.length) return 'No plates';
  return perSide.map((p) => (p.count > 1 ? `${p.plateKg} ×${p.count}` : String(p.plateKg))).join(' + ');
}
