/**
 * How many saved plans a person has and what that means, in the same words on the website, in the app and in the server's answer.
 * Strength plans and circuits count the same. Editing a plan never counts; deleting one frees its place.
 */
export interface PlanUsage {
  /** Free only: no more plans can be added. */
  full: boolean;
  /** "2/5 plans saved". Pro has no limit, so there is only a count. */
  label: string;
  /** What to do when it is full. Null before that, so nobody is told about a limit they have not reached. */
  note: string | null;
}

const plans = (n: number): string => `${n} ${n === 1 ? 'plan' : 'plans'}`;

export function planUsage(used: number, isPro: boolean, limit: number): PlanUsage {
  if (isPro) return { full: false, label: `${plans(used)} saved`, note: null };
  // After Pro ends people keep everything they saved, so they can have more than Free includes. "12/5" would read like a mistake.
  if (used > limit) return { full: true, label: `${plans(used)} saved`, note: `Free includes ${plans(limit)}. You keep all ${used} and can use and edit them. To add another, go below ${limit}, or use Pro, which has no limit.` };
  return { full: used >= limit, label: `${used}/${limit} plans saved`, note: used >= limit ? `You have used all ${plans(limit)} included in Free. Delete one to free up a slot, or use Pro, which has no limit.` : null };
}

/** Why `adding` more plans do not fit. Only asked once the limit has been passed. */
export function planLimitMessage(used: number, adding: number, limit: number): string {
  const left = Math.max(0, limit - used);
  return adding > 1 && left > 0
    ? `These ${adding} workouts need ${adding} slots and you have ${left} of ${limit} left. Save one of them, delete an old plan, or save them all with REPWISE Pro.`
    : planUsage(Math.max(used, limit), false, limit).note!;
}
