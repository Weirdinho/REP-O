/**
 * Product analytics event catalogue.
 *
 * Naming convention: `<object>_<past-tense verb>` in snake_case (workout_completed, not completeWorkout or
 * "Workout Completed"). One event per meaningful step, never per click. Property names are snake_case too.
 *
 * Privacy by construction: an event may only carry the properties declared here, and each must be a
 * short string, a finite number or a boolean. Anything else is dropped by sanitizeProps, so free text
 * (workout notes, food names, AI messages, limitations, names, emails) and health measurements
 * (weight, height, calories, body fat) cannot reach analytics even by mistake.
 */

export type PropKind = 'string' | 'number' | 'boolean';

export interface EventSpec {
  /** What the event answers (also shown in docs/ANALYTICS.md). */
  description: string;
  props: Readonly<Record<string, PropKind>>;
  /** `server` events are sent by the API and only for people who agreed to analytics. */
  source: 'client' | 'server';
}

const client = (description: string, props: Record<string, PropKind> = {}): EventSpec => ({ description, props, source: 'client' });
const server = (description: string, props: Record<string, PropKind> = {}): EventSpec => ({ description, props, source: 'server' });

export const EVENTS = {
  session_started: client('App opened by a signed-in person, at most once per 12 hours. Basis for daily and weekly active users and retention.', { plan_tier: 'string' }),
  registration_completed: client('Account created.', { method: 'string' }),
  onboarding_completed: client('Onboarding finished.', { goal: 'string', experience: 'string', days_per_week: 'number' }),
  workout_plan_created: client("A workout plan was saved. 'First workout created' is each person's earliest workout_plan_created.", { kind: 'string', exercise_count: 'number' }),
  workout_started: client("A workout was started. 'First workout started' is each person's earliest workout_started.", { kind: 'string', exercise_count: 'number' }),
  workout_completed: client('A workout was saved.', { kind: 'string', duration_min: 'number', total_sets: 'number', exercise_count: 'number', new_pr_count: 'number' }),
  workout_abandoned: client('An active workout was left without saving.', { kind: 'string', elapsed_min: 'number', sets_logged: 'number' }),
  exercise_viewed: client('An exercise detail was opened.', { exercise_id: 'string', muscle_group: 'string' }),
  ai_coach_message_sent: client('A message was sent to the AI Coach. The message itself is never recorded.', { plan_tier: 'string' }),
  nutrition_entry_created: client('A food entry was logged. The food and its nutrients are never recorded.', { meal: 'string', via: 'string' }),
  progress_viewed: client('The progress area was opened.', { section: 'string' }),
  notification_permission_responded: client('The person answered a notification permission request.', { result: 'string', surface: 'string' }),
  subscription_page_viewed: client('The subscription / pricing page was viewed.', { plan_tier: 'string' }),
  subscription_checkout_started: client('Checkout was started.', { interval: 'string', currency: 'string' }),
  subscription_payment_completed: server('A payment was confirmed and Pro activated.', { interval: 'string', currency: 'string', provider: 'string' }),
  subscription_cancelled: server('The person cancelled Pro.', { interval: 'string' }),
  subscription_expired: server('A Pro period ended without renewal.', { interval: 'string' }),
} as const satisfies Record<string, EventSpec>;

export type EventName = keyof typeof EVENTS;

export const isEventName = (name: string): name is EventName => Object.prototype.hasOwnProperty.call(EVENTS, name);

const MAX_STRING = 40;
const SAFE_STRING = /^[A-Za-z0-9 _\-.:/&+]{1,40}$/;

/**
 * Keeps only the properties declared for the event, with the declared type. Strings must be short and plain
 * (letters, digits and a few separators), which rules out sentences, emails and ids with personal content.
 */
export function sanitizeProps(event: EventName, props: Record<string, unknown> | undefined): Record<string, string | number | boolean> {
  const spec = EVENTS[event].props as Record<string, PropKind>;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, kind] of Object.entries(spec)) {
    const v = props?.[key];
    if (kind === 'number' && typeof v === 'number' && Number.isFinite(v)) out[key] = Math.round(v * 10) / 10;
    else if (kind === 'boolean' && typeof v === 'boolean') out[key] = v;
    else if (kind === 'string' && typeof v === 'string' && v.length <= MAX_STRING && SAFE_STRING.test(v) && !v.includes('@')) out[key] = v;
  }
  return out;
}
