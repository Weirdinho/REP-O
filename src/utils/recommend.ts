import type { ChallengeCategory, ChallengeDifficulty, ChallengeMetric, ChallengePeriod } from '../types/engagement.ts';

/**
 * Picks a few challenges that fit what the person actually does. It only ever looks at their own history, and it never
 * suggests more training than they have recently done plus a small step: rest and recovery are part of the plan.
 */
export interface RecContext {
  experience: string;
  goal: string;
  /** Qualifying workouts, all time. */
  totalWorkouts: number;
  /** Average qualifying workouts per week over the last four weeks. */
  avgWeekly: number;
  /** Days since the last workout or verified cardio session, or null if there has never been one. */
  daysSinceActive: number | null;
  hasNutritionGoal: boolean;
  /** True once real platform step data exists. Step challenges are never recommended before that. */
  hasSteps?: boolean;
  /** Distinct days with food logged in the last 14 days. */
  recentLoggedDays: number;
}

export interface RecCandidate {
  id: string;
  name: string;
  period: ChallengePeriod;
  difficulty: ChallengeDifficulty;
  category: ChallengeCategory;
  metric: ChallengeMetric;
  target: number;
  tags: string[];
  startDate: string;
  endDate: string;
}

export interface Recommendation {
  id: string;
  reason: string;
}

export const MAX_WEEKLY_SESSIONS = 5;

/** Workouts per week a challenge implies, or 0 when the metric is not session-based. */
export function impliedWeeklyWorkouts(c: Pick<RecCandidate, 'metric' | 'target' | 'startDate' | 'endDate'>): number {
  if (c.metric !== 'workouts' && c.metric !== 'full_body_workouts') return 0;
  const days = Math.max(1, Math.round((Date.parse(`${c.endDate}T00:00:00Z`) - Date.parse(`${c.startDate}T00:00:00Z`)) / 86_400_000) + 1);
  return (c.target / days) * 7;
}

export function personLevel(ctx: RecContext): ChallengeDifficulty {
  if (ctx.experience === 'Beginner' || ctx.totalWorkouts < 10 || ctx.avgWeekly < 2) return 'beginner';
  if (ctx.experience === 'Advanced' && ctx.avgWeekly >= 3.5) return 'advanced';
  return ctx.avgWeekly >= 4 && ctx.totalWorkouts >= 40 ? 'advanced' : 'intermediate';
}

const RANK: Record<ChallengeDifficulty, number> = { beginner: 0, intermediate: 1, advanced: 2 };

export function recommend(candidates: RecCandidate[], ctx: RecContext, limit = 3): Recommendation[] {
  const level = personLevel(ctx);
  const returning = ctx.daysSinceActive === null ? ctx.totalWorkouts === 0 : ctx.daysSinceActive >= 14;
  // The most a person should be asked to do: what they do now plus one session, never above five a week. Newcomers start at two.
  const weeklyCap = Math.min(MAX_WEEKLY_SESSIONS, Math.max(2, Math.ceil(ctx.avgWeekly) + 1));
  const goal = ctx.goal;
  const scored: Array<{ c: RecCandidate; score: number; reason: string }> = [];
  for (const c of candidates) {
    if (c.period === 'day' || c.period === 'custom') continue;
    if (c.tags.includes('needs-nutrition-goal') && !ctx.hasNutritionGoal) continue;
    if (c.tags.includes('needs-steps') && !ctx.hasSteps) continue;
    if (impliedWeeklyWorkouts(c) > weeklyCap + 0.01) continue;
    // Coming back from a break: only gentle restarts (and seasonal events), nothing that asks for a full schedule.
    if (returning && !c.tags.includes('comeback') && !c.tags.includes('limited')) continue;
    if (RANK[c.difficulty] > RANK[level]) continue;
    let score = 0;
    let reason = 'A good fit for your current routine.';
    const gap = RANK[level] - RANK[c.difficulty];
    score += gap === 0 ? 3 : 1;
    if (returning && c.tags.includes('comeback')) {
      score += 10;
      reason = ctx.daysSinceActive === null ? 'A gentle way to start: three active days, at your own pace.' : `It has been ${ctx.daysSinceActive} days since your last session. Three light active days is a kind restart.`;
    } else if (level === 'beginner' && ['consistency', 'workouts', 'cardio'].includes(c.category)) {
      score += 3;
      reason = 'Beginner-friendly: it builds the habit before the intensity.';
    }
    if (!returning) {
      if ((goal === 'Strength' || goal === 'Muscle building') && ['strength', 'volume', 'muscle'].includes(c.category)) {
        score += 4;
        reason = `Matches your ${goal.toLowerCase()} goal.`;
      } else if ((goal === 'Endurance' || goal === 'Fat loss') && c.category === 'cardio') {
        score += 4;
        reason = `Matches your ${goal.toLowerCase()} goal.`;
      } else if (goal === 'General fitness' && c.category === 'consistency') {
        score += 3;
        reason = 'Consistency is the base of general fitness.';
      }
      if (ctx.avgWeekly >= 3.5 && ['volume', 'strength'].includes(c.category) && c.difficulty !== 'beginner') {
        score += 2;
        reason = 'You train regularly, so this adds a performance target to sessions you already do.';
      }
    }
    if (c.category === 'nutrition') {
      if (ctx.recentLoggedDays >= 3) {
        score += 2;
        reason = 'You already log meals most days, so this rewards what you do.';
      } else score -= 3;
    }
    if (c.tags.includes('limited')) score += 1;
    if (c.period === 'month') score += 0.5;
    if (score > 0) scored.push({ c, score, reason });
  }
  scored.sort((a, b) => b.score - a.score || a.c.endDate.localeCompare(b.c.endDate) || a.c.name.localeCompare(b.c.name));
  const out: Recommendation[] = [];
  const cats = new Set<string>();
  for (const s of scored) {
    if (cats.has(s.c.category)) continue;
    cats.add(s.c.category);
    out.push({ id: s.c.id, reason: s.reason });
    if (out.length >= limit) break;
  }
  return out;
}
