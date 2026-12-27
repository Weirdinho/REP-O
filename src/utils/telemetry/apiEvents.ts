/**
 * Maps successful API calls to analytics events, in one place, so components do not each carry tracking code.
 * Only counts, categories and booleans derived from the request/response are passed on; the sanitiser in
 * events.ts drops everything not declared there.
 */
import type { EventName } from './events.ts';

type Json = Record<string, any>;
type Emit = (event: EventName, props?: Record<string, unknown>) => void;

function parse(body: unknown): Json {
  if (typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Json;
  } catch {
    return {};
  }
}

export function trackApiSuccess(emit: Emit, method: string, url: string, requestBody: unknown, response: Json): void {
  const m = method.toUpperCase();
  const path = url.split('?')[0];
  const body = parse(requestBody);

  if (m === 'POST' && path === '/api/auth/signup') return emit('registration_completed', { method: 'email' });
  if (m === 'PUT' && path === '/api/profile' && body.onboardingCompleted === true) {
    return emit('onboarding_completed', { goal: body.goal, experience: body.experience, days_per_week: body.daysPerWeek });
  }
  if (m === 'POST' && path === '/api/plans') {
    const plan = response.plan ?? {};
    return emit('workout_plan_created', { kind: plan.kind === 'circuit' ? 'circuit' : 'strength', exercise_count: Array.isArray(plan.exercises) ? plan.exercises.length : undefined });
  }
  if (m === 'POST' && path === '/api/workouts' && response.session && !response.duplicate) {
    const s = response.session;
    return emit('workout_completed', {
      kind: s.kind === 'circuit' ? 'circuit' : 'strength',
      duration_min: typeof s.durationSec === 'number' ? s.durationSec / 60 : undefined,
      total_sets: s.totalSets,
      exercise_count: Array.isArray(s.exercises) ? s.exercises.length : undefined,
      new_pr_count: Array.isArray(s.newPRs) ? s.newPRs.length : 0,
    });
  }
  if (m === 'POST' && path === '/api/ai/coach') return emit('ai_coach_message_sent');
  if (m === 'POST' && (path === '/api/nutrition/log' || /^\/api\/nutrition\/meals\/[^/]+\/log$/.test(path) || path === '/api/nutrition/log/copy')) {
    return emit('nutrition_entry_created', { meal: typeof body.meal === 'string' ? body.meal : undefined, via: path.endsWith('/copy') ? 'copy' : path.includes('/meals/') ? 'saved_meal' : 'search' });
  }
  if (m === 'POST' && path === '/api/subscriptions/checkout') return emit('subscription_checkout_started', { interval: body.interval, currency: body.currency });
}
