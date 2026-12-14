/**
 * Optional one-off: copies real accounts and their training data from the old SQLite
 * database into MongoDB. Seeded demo users are skipped. Safe to run more than once.
 *
 *   npm run migrate:sqlite -- .data/repwise.db
 */
import 'dotenv/config';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/server/db.ts';
import {
  BodyMeasurementModel,
  ConversationModel,
  UserModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from '../src/server/models/index.ts';

const SEEDED_USERS = /@(example\.com|repwise\.fit)$/i;

const file = process.argv[2] ?? '.data/repwise.db';
if (!fs.existsSync(file)) {
  console.error(`SQLite database not found: ${file}`);
  process.exit(1);
}
const sqlite = new DatabaseSync(file, { readOnly: true });

const all = (table: string): Array<Record<string, any>> => sqlite.prepare(`SELECT * FROM ${table}`).all() as any;

/** Accepts both snake_case columns and JSON-encoded values. */
function toDocument(row: Record<string, any>): Record<string, any> {
  const doc: Record<string, any> = {};
  for (const [column, value] of Object.entries(row)) {
    const key = column.replace(/_json$/, '').replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
    if (value === null) continue;
    if (typeof value === 'string' && /^[[{]/.test(value)) {
      try {
        doc[key] = JSON.parse(value);
        continue;
      } catch {
        // plain text that happens to start with a bracket
      }
    }
    doc[key] = value;
  }
  // Most tables keep the whole record in data_json; flatten it, letting real columns win.
  const { data, ...columns } = doc;
  return { ...(data ?? {}), ...columns };
}

await connectDatabase();
const counts: Record<string, number> = {};
const userIds = new Set<string>();

async function insertIfMissing(model: any, label: string, id: string, doc: Record<string, unknown>) {
  try {
    const res = await model.updateOne({ _id: id }, { $setOnInsert: doc }, { upsert: true, runValidators: true });
    if (res.upsertedCount) counts[label] = (counts[label] ?? 0) + 1;
    return true;
  } catch (err) {
    console.warn(`Skipped ${label} ${id}: ${(err as Error).message}`);
    return false;
  }
}

for (const row of all('users')) {
  const { id, ...user } = toDocument(row);
  if (SEEDED_USERS.test(user.email)) continue;
  // Old "pro" flags were granted without a payment, so everyone starts on the free tier.
  const ok = await insertIfMissing(UserModel, 'users', id, {
    name: user.name,
    email: String(user.email).toLowerCase(),
    passwordHash: user.passwordHash,
    emailVerified: Boolean(user.emailVerified),
    profile: user.profile,
    createdAt: user.createdAt,
  });
  if (ok) userIds.add(id);
}

for (const [table, model] of [
  ['workout_plans', WorkoutPlanModel],
  ['workout_sessions', WorkoutSessionModel],
  ['body_measurements', BodyMeasurementModel],
  ['ai_conversations', ConversationModel],
] as const) {
  for (const row of all(table)) {
    const { id, ...doc } = toDocument(row);
    if (userIds.has(doc.userId)) await insertIfMissing(model, table, id, doc);
  }
}

console.log('Migrated:', Object.keys(counts).length ? counts : 'nothing new');
await mongoose.disconnect();
