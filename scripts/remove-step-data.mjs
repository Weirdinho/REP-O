// One-off cleanup of data left behind by the removed step-tracking feature.
// DRY RUN by default: only counts. Nothing is changed unless you pass --apply.
// Usage: MONGODB_URI=... MONGODB_DB=... node scripts/remove-step-data.mjs [--apply] [--remove-xp]
// Never touches users, workouts, cardio, nutrition or any non-step challenge, badge or XP row.
import mongoose from 'mongoose';

const apply = process.argv.includes('--apply');
// XP already earned from steps is kept unless you also pass --remove-xp (removing it lowers those users' XP and level).
const removeXp = process.argv.includes('--remove-xp');
const uri = process.env.MONGODB_URI;
if (!uri) { console.error('Set MONGODB_URI (and optionally MONGODB_DB) in the environment.'); process.exit(1); }
await mongoose.connect(uri, process.env.MONGODB_DB ? { dbName: process.env.MONGODB_DB } : {});
const db = mongoose.connection.db;
const has = async (name) => (await db.listCollections({ name }).toArray()).length > 0;

const STEP_METRICS = ['steps_total', 'steps_day', 'steps_goal_days', 'steps_goal_streak', 'steps_best_day', 'steps_days'];
const STEP_BADGES = ['steps-50k', 'steps-250k', 'steps-1m', 'steps-5m', 'steps-day-10k', 'steps-day-20k', 'steps-streak-3', 'steps-streak-7', 'steps-streak-30'];
const challengeFilter = { $or: [{ category: 'steps' }, { metric: { $regex: '^steps_' } }, { metric: { $in: STEP_METRICS } }] };

const plan = [];
if (await has('stepdays')) plan.push({ label: 'daily step records (stepdays)', coll: 'stepdays', filter: {}, drop: true });
if (await has('userprogresses')) plan.push({ label: 'step consent/goal fields on user progress', coll: 'userprogresses', filter: { $or: [{ stepsConsentAt: { $exists: true } }, { stepGoal: { $exists: true } }] }, unset: { stepsConsentAt: '', stepGoal: '' } });
if (removeXp && await has('xpevents')) plan.push({ label: 'XP events with source "steps"', coll: 'xpevents', filter: { source: 'steps' } });
if (await has('userbadges')) plan.push({ label: 'earned step badges', coll: 'userbadges', filter: { badgeId: { $in: STEP_BADGES } } });
let stepChallengeIds = [];
if (await has('challenges')) {
  stepChallengeIds = (await db.collection('challenges').find(challengeFilter, { projection: { _id: 1 } }).toArray()).map((c) => String(c._id));
  plan.push({ label: 'step challenges', coll: 'challenges', filter: challengeFilter });
  if (await has('challengeparticipants')) plan.push({ label: 'participants of step challenges', coll: 'challengeparticipants', filter: { challengeId: { $in: stepChallengeIds } } });
}

console.log(apply ? 'APPLYING cleanup' : 'DRY RUN (nothing is changed; pass --apply to run)');
for (const p of plan) {
  const n = await db.collection(p.coll).countDocuments(p.filter);
  console.log(`- ${p.label}: ${n}`);
  if (!apply || n === 0) continue;
  if (p.drop) await db.collection(p.coll).drop();
  else if (p.unset) await db.collection(p.coll).updateMany(p.filter, { $unset: p.unset });
  else await db.collection(p.coll).deleteMany(p.filter);
}
if (apply) console.log('Done. XP totals are rebuilt from the remaining ledger the next time each user opens the app.');
await mongoose.disconnect();
