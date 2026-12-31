/** Opening questions for the AI Coach, written from the person's own logs. The screen they came from decides the order. */
import type { LiftTrend } from './strengthTrends.ts';
import type { MuscleInsight } from './muscleInsights.ts';
import type { ScheduleFit } from './scheduleFit.ts';

export type CoachTopic = 'lift' | 'muscle' | 'schedule' | 'workout' | 'nutrition' | 'technique' | 'start';
export interface CoachSuggestion { text: string; topic: CoachTopic }
export interface CoachSuggestionInput {
  screen?: string;
  isPro: boolean;
  lifts: LiftTrend[];
  muscles: MuscleInsight[];
  schedule: ScheduleFit | null;
  lastWorkout: { title: string; weekday: string; daysAgo: number } | null;
  hasNutritionGoal: boolean;
}

const FIRST: Record<string, CoachTopic[]> = {
  home: ['workout', 'lift'], workouts: ['schedule', 'workout'], plans: ['schedule', 'workout'], progress: ['lift', 'muscle'], nutrition: ['nutrition'], exercises: ['technique', 'lift'], library: ['technique', 'lift'],
};
export const MAX_SUGGESTIONS = 6;

export function coachSuggestions(i: CoachSuggestionInput): CoachSuggestion[] {
  const out: CoachSuggestion[] = [];
  const add = (topic: CoachTopic, text: string) => { if (!out.some((s) => s.text === text)) out.push({ topic, text }); };
  if (i.lastWorkout && i.lastWorkout.daysAgo <= 3) add('workout', `How did my ${i.lastWorkout.title} workout on ${i.lastWorkout.weekday} compare with the one before?`);
  for (const l of i.lifts.filter((x) => x.status === 'plateau').slice(0, 1)) add('lift', `My ${l.name} has stalled. What should I change next session?`);
  for (const l of i.lifts.filter((x) => x.status === 'progressing').slice(0, 1)) add('lift', `My ${l.name} is going up. When should I add weight again?`);
  for (const m of i.muscles.filter((x) => x.flag).slice(0, 2)) {
    add('muscle', m.flag === 'under' ? `I only do about ${m.weeklyAvg} sets a week for my ${m.muscle.toLowerCase()}. How do I fit in more?`
      : m.flag === 'spike' ? `I did ${m.last7} sets for ${m.muscle.toLowerCase()} this week, a lot more than usual. Should I back off?`
        : `I do about ${m.weeklyAvg} sets a week for ${m.muscle.toLowerCase()}. Is that too much?`);
  }
  if (i.schedule?.suggestion) add('schedule', `I mostly train on ${i.schedule.suggestion.days.join(', ')} instead of my planned days. How should I arrange my week?`);
  if (i.isPro && i.hasNutritionGoal) add('nutrition', 'How is my protein intake supporting my training?');
  if (i.lifts.length) add('technique', `What are the most common mistakes on ${i.lifts[0].name}?`);
  if (i.lastWorkout) add('workout', 'What should I train next, based on my recent workouts?');
  if (!i.lastWorkout && !i.lifts.length) {
    add('start', 'What should my first two weeks of training look like?');
    add('start', 'How do I choose a starting weight?');
  }
  add('technique', 'How do I squat with clean depth?');
  add('nutrition', 'How much protein do I need for my goal?');
  add('schedule', 'How can I stay consistent in a busy week?');
  const first = FIRST[i.screen ?? ''] ?? [];
  const rank = (s: CoachSuggestion) => { const k = first.indexOf(s.topic); return k < 0 ? first.length : k; };
  return out.map((s, idx) => ({ s, idx })).sort((a, b) => rank(a.s) - rank(b.s) || a.idx - b.idx).slice(0, MAX_SUGGESTIONS).map((x) => x.s);
}
