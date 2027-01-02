import type { User, WorkoutPlan } from '../../types/repwise.ts';
import { planLimitMessage } from '../../utils/planUsage.ts';
import { WorkoutPlanModel } from '../models/index.ts';
import { HttpError } from '../utils/http.ts';
import { inTurn } from '../utils/inTurn.ts';
import { planLimits, proRequired } from './entitlements.ts';

/** Pro has no limit that matters to a person; this one stops a script. */
const MOST = 500;
type Owner = Pick<User, 'id' | 'planTier'>;
/** Saves and counts again. Another copy of the server may have saved at the same moment; then this save is taken back, so the limit always holds. */
async function save(user: Owner, docs: Array<Partial<WorkoutPlan> & Record<string, unknown>>) {
  const limited = user.planTier !== 'pro', limit = planLimits.savedPlans;
  const count = () => WorkoutPlanModel.countDocuments({ userId: user.id });
  const before = await count();
  if (before + docs.length > MOST) throw new HttpError(400, `You have ${before} saved plans. Delete some you no longer use.`);
  if (limited && before + docs.length > limit) throw proRequired('saved_plans', planLimitMessage(before, docs.length, limit));
  const saved = await WorkoutPlanModel.insertMany(docs.map((d) => ({ ...d, userId: user.id })));
  if (limited && (await count()) > limit) {
    await WorkoutPlanModel.deleteMany({ _id: { $in: saved.map((d) => d._id) }, userId: user.id });
    throw proRequired('saved_plans', planLimitMessage(limit, docs.length, limit));
  }
  return saved;
}

/** The only way a plan is added to an account: all of `docs`, or none of them. Changing a plan does not come through here. */
export const addPlans = (user: Owner, docs: Array<Partial<WorkoutPlan> & Record<string, unknown>>) => inTurn(`plans:${user.id}`, () => save(user, docs));

/** The starter plan of a new account. Skipped when the person has a plan by now, however often the last step of the setup is sent. */
export const addStarterPlan = (user: Owner, doc: Partial<WorkoutPlan> & Record<string, unknown>) =>
  inTurn(`plans:${user.id}`, async () => ((await WorkoutPlanModel.exists({ userId: user.id })) ? [] : save(user, [doc])));
