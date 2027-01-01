import type { User, WorkoutPlan } from '../../types/repwise.ts';
import { planLimitMessage } from '../../utils/planUsage.ts';
import { WorkoutPlanModel } from '../models/index.ts';
import { planLimits, proRequired } from './entitlements.ts';

type Owner = Pick<User, 'id' | 'planTier'>;
const waiting = new Map<string, Promise<unknown>>();

/** Runs the jobs of one person after each other. Counting and saving are two steps, and a second request must not get in between. */
async function inTurn<T>(userId: string, job: () => Promise<T>): Promise<T> {
  const run = (waiting.get(userId) ?? Promise.resolve()).then(job);
  const tail = run.catch(() => undefined);
  waiting.set(userId, tail);
  try {
    return await run;
  } finally {
    if (waiting.get(userId) === tail) waiting.delete(userId);
  }
}

/** Saves and counts again. Another copy of the server may have saved at the same moment; then this save is taken back, so the limit always holds. */
async function save(user: Owner, docs: Array<Partial<WorkoutPlan> & Record<string, unknown>>) {
  const limited = user.planTier !== 'pro', limit = planLimits.savedPlans;
  const count = () => WorkoutPlanModel.countDocuments({ userId: user.id });
  const before = limited ? await count() : 0;
  if (limited && before + docs.length > limit) throw proRequired('saved_plans', planLimitMessage(before, docs.length, limit));
  const saved = await WorkoutPlanModel.insertMany(docs.map((d) => ({ ...d, userId: user.id })));
  if (limited && (await count()) > limit) {
    await WorkoutPlanModel.deleteMany({ _id: { $in: saved.map((d) => d._id) }, userId: user.id });
    throw proRequired('saved_plans', planLimitMessage(limit, docs.length, limit));
  }
  return saved;
}

/** The only way a plan is added to an account: all of `docs`, or none of them. Changing a plan does not come through here. */
export const addPlans = (user: Owner, docs: Array<Partial<WorkoutPlan> & Record<string, unknown>>) => inTurn(user.id, () => save(user, docs));

/** The starter plan of a new account. Skipped when the person has a plan by now, however often the last step of the setup is sent. */
export const addStarterPlan = (user: Owner, doc: Partial<WorkoutPlan> & Record<string, unknown>) =>
  inTurn(user.id, async () => ((await WorkoutPlanModel.exists({ userId: user.id })) ? [] : save(user, [doc])));
