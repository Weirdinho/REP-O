import { FoodEntryModel } from '../models/index.ts';
import { HttpError } from '../utils/http.ts';
import { inTurn } from '../utils/inTurn.ts';

/** More than anybody eats in a day. Without an end, one person could fill the database. */
export const MAX_ENTRIES_A_DAY = 120;
const full = () => new HttpError(400, `One day holds up to ${MAX_ENTRIES_A_DAY} diary entries.`, { code: 'DAY_FULL' });

/** The only way food gets into a diary: all of `docs` (for one person and one day), or none of them. */
export const addToDiary = (userId: string, date: string, docs: Array<Record<string, unknown>>): Promise<any[]> =>
  inTurn(`diary:${userId}`, async () => {
    const count = () => FoodEntryModel.countDocuments({ userId, date });
    if ((await count()) + docs.length > MAX_ENTRIES_A_DAY) throw full();
    const saved: any[] = await FoodEntryModel.insertMany(docs.map((d) => ({ ...d, userId, date })));
    if ((await count()) > MAX_ENTRIES_A_DAY) { // another copy of the server was adding at the same time
      await FoodEntryModel.deleteMany({ _id: { $in: saved.map((d) => d._id) }, userId });
      throw full();
    }
    return saved;
  });
