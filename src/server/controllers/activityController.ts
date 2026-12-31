import type { AuthedRequest } from '../auth.ts';
import { localToday } from '../services/adaptiveTraining.ts';
import { activityRows } from '../services/activity.ts';
import { userTimezone } from '../services/notifications.ts';
import { route } from '../utils/http.ts';
import { buildCalendar, buildConsistency, buildMilestones } from '../../utils/consistency.ts';

/** GET /api/progress/activity: the consistency score, a year of active days and the next milestones. */
export const getActivity = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const [today, tz] = await Promise.all([localToday(user.id), userTimezone(user.id)]);
  const rows = await activityRows(user.id, tz);
  res.json({ today, consistency: buildConsistency(rows, today, user.profile.daysPerWeek), calendar: buildCalendar(rows, today), milestones: buildMilestones(rows, user.profile.units?.weight) });
});
