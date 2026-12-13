import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_EXERCISES } from '../data/exercises.ts';
import {
  DEFAULT_PRICING,
  SEED_CONTENT_VIDEOS,
  SEED_MEASUREMENTS,
  SEED_PAYMENTS,
  SEED_PLANS,
  SEED_SESSIONS,
  SEED_STUDIO_PROJECTS,
} from '../data/seedData.ts';
import type {
  AIConversation,
  BodyMeasurement,
  ContentProject,
  ContentVideo,
  Exercise,
  PaymentRecord,
  PricingConfig,
  User,
  WorkoutPlan,
  WorkoutSession,
} from '../types/repwise.ts';

const dataDir = path.resolve(process.cwd(), '.data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'repwise.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'consumer',
    email_verified INTEGER NOT NULL DEFAULT 0,
    plan_tier TEXT NOT NULL DEFAULT 'free',
    subscription_status TEXT NOT NULL DEFAULT 'free',
    billing_interval TEXT,
    profile_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS exercises (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workout_plans (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workout_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    completed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS body_measurements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    recorded_date TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ai_conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS content_videos (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL,
    published_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_favorites (
    user_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    PRIMARY KEY (user_id, video_id)
  );
  CREATE TABLE IF NOT EXISTS content_projects (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export interface DbUserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: 'consumer' | 'admin' | 'content_manager';
  email_verified: number;
  plan_tier: 'free' | 'pro';
  subscription_status: 'active' | 'cancelled' | 'trial' | 'free';
  billing_interval: 'monthly' | 'yearly' | null;
  profile_json: string;
  created_at: string;
}

export function rowToUser(row: DbUserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    planTier: row.plan_tier,
    subscriptionStatus: row.subscription_status,
    billingInterval: row.billing_interval ?? undefined,
    profile: JSON.parse(row.profile_json),
    createdAt: row.created_at,
  };
}

export function getMeta(key: string): string | null {
  const stmt = db.prepare('SELECT value FROM app_meta WHERE key = ?');
  const row = stmt.get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setMeta(key: string, value: string): void {
  const stmt = db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  stmt.run(key, value);
}

export function getPricingConfig(): PricingConfig {
  const raw = getMeta('pricing_config');
  if (!raw) return DEFAULT_PRICING;
  try {
    return { ...DEFAULT_PRICING, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PRICING;
  }
}

export function seedDatabaseIfEmpty(): void {
  const exCount = (db.prepare('SELECT COUNT(*) as c FROM exercises').get() as { c: number }).c;
  if (exCount === 0) {
    const insEx = db.prepare('INSERT INTO exercises (id, data_json) VALUES (?, ?)');
    for (const ex of SEED_EXERCISES) {
      insEx.run(ex.id, JSON.stringify(ex));
    }
  }

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount === 0) {
    const insUser = db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, email_verified, plan_tier, subscription_status, billing_interval, profile_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    // Demo athlete profile (uses dedicated /api/auth/demo endpoint; cannot log in with empty password)
    insUser.run(
      'demo-user-alex',
      'Alex Mercer',
      'alex.mercer@repwise.fit',
      'DEMO_ACCOUNT_NO_PASSWORD_LOGIN',
      'consumer',
      1,
      'pro',
      'active',
      'yearly',
      JSON.stringify({
        name: 'Alex Mercer',
        age: 28,
        heightCm: 179,
        weightKg: 76.9,
        experience: 'Intermediate',
        goal: 'Muscle building',
        location: 'Both',
        availableEquipment: ['Barbell', 'Dumbbells', 'Pull-Up Bar', 'Bench', 'Kettlebell'],
        daysPerWeek: 4,
        sessionDurationMin: 45,
        targetMuscles: ['Chest', 'Back', 'Quadriceps', 'Shoulders'],
        limitations: 'Keep elbows tucked 45 degrees on heavy pressing.',
        onboardingCompleted: true,
      }),
      '2026-10-15T09:00:00Z'
    );

    const sampleMembers: Array<{ id: string; name: string; email: string; tier: 'free' | 'pro'; status: string; goal: string }> = [
      { id: 'usr-tunde', name: 'Tunde Adeyemi', email: 'tunde.a@example.com', tier: 'pro', status: 'active', goal: 'Strength' },
      { id: 'usr-elena', name: 'Elena Rostova', email: 'elena.r@example.com', tier: 'pro', status: 'active', goal: 'Muscle building' },
      { id: 'usr-chidi', name: 'Chidi Okafor', email: 'chidi.o@example.com', tier: 'pro', status: 'active', goal: 'General fitness' },
      { id: 'usr-maya', name: 'Maya Patel', email: 'maya.p@example.com', tier: 'free', status: 'free', goal: 'Fat loss' },
    ];
    for (const m of sampleMembers) {
      insUser.run(
        m.id,
        m.name,
        m.email,
        'SEEDED_READONLY_SAMPLE',
        'consumer',
        1,
        m.tier,
        m.status,
        m.tier === 'pro' ? 'monthly' : null,
        JSON.stringify({
          name: m.name,
          age: 26,
          heightCm: 175,
          weightKg: 72,
          experience: 'Intermediate',
          goal: m.goal,
          location: 'Both',
          availableEquipment: ['Dumbbells', 'Bodyweight'],
          daysPerWeek: 4,
          sessionDurationMin: 40,
          targetMuscles: ['Chest', 'Back', 'Abs & Core'],
          limitations: '',
          onboardingCompleted: true,
        }),
        '2026-11-20T10:00:00Z'
      );
    }
  }

  const planCount = (db.prepare('SELECT COUNT(*) as c FROM workout_plans').get() as { c: number }).c;
  if (planCount === 0) {
    const insPlan = db.prepare('INSERT INTO workout_plans (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)');
    for (const p of SEED_PLANS) {
      insPlan.run(p.id, 'demo-user-alex', JSON.stringify({ ...p, userId: 'demo-user-alex' }), p.createdAt);
    }
  }

  const sessCount = (db.prepare('SELECT COUNT(*) as c FROM workout_sessions').get() as { c: number }).c;
  if (sessCount === 0) {
    const insSess = db.prepare('INSERT INTO workout_sessions (id, user_id, data_json, completed_at) VALUES (?, ?, ?, ?)');
    for (const s of SEED_SESSIONS) {
      insSess.run(s.id, s.userId, JSON.stringify(s), s.completedAt);
    }
  }

  const measCount = (db.prepare('SELECT COUNT(*) as c FROM body_measurements').get() as { c: number }).c;
  if (measCount === 0) {
    const insMeas = db.prepare('INSERT INTO body_measurements (id, user_id, data_json, recorded_date) VALUES (?, ?, ?, ?)');
    for (const m of SEED_MEASUREMENTS) {
      insMeas.run(m.id, m.userId, JSON.stringify(m), m.date);
    }
  }

  const vidCount = (db.prepare('SELECT COUNT(*) as c FROM content_videos').get() as { c: number }).c;
  if (vidCount === 0) {
    const insVid = db.prepare('INSERT INTO content_videos (id, data_json, published_at) VALUES (?, ?, ?)');
    for (const v of SEED_CONTENT_VIDEOS) {
      insVid.run(v.id, JSON.stringify(v), v.publishedAt);
    }
  }

  const projCount = (db.prepare('SELECT COUNT(*) as c FROM content_projects').get() as { c: number }).c;
  if (projCount === 0) {
    const insProj = db.prepare('INSERT INTO content_projects (id, data_json, updated_at) VALUES (?, ?, ?)');
    for (const pr of SEED_STUDIO_PROJECTS) {
      insProj.run(pr.id, JSON.stringify(pr), pr.updatedAt);
    }
  }

  const payCount = (db.prepare('SELECT COUNT(*) as c FROM payments').get() as { c: number }).c;
  if (payCount === 0) {
    const insPay = db.prepare('INSERT INTO payments (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)');
    for (const pay of SEED_PAYMENTS) {
      insPay.run(pay.id, pay.userId, JSON.stringify(pay), pay.createdAt);
    }
  }

  if (!getMeta('pricing_config')) {
    setMeta('pricing_config', JSON.stringify(DEFAULT_PRICING));
  }
  if (!getMeta('brand_tagline')) {
    setMeta('brand_tagline', 'Your intelligent, visual and personal fitness companion.');
  }
}

export function listExercises(): Exercise[] {
  const rows = db.prepare('SELECT data_json FROM exercises').all() as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as Exercise);
}

export function listUserPlans(userId: string): WorkoutPlan[] {
  const rows = db
    .prepare('SELECT data_json FROM workout_plans WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC')
    .all(userId) as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as WorkoutPlan);
}

export function listUserSessions(userId: string): WorkoutSession[] {
  const rows = db
    .prepare('SELECT data_json FROM workout_sessions WHERE user_id = ? ORDER BY completed_at DESC')
    .all(userId) as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as WorkoutSession);
}

export function listUserMeasurements(userId: string): BodyMeasurement[] {
  const rows = db
    .prepare('SELECT data_json FROM body_measurements WHERE user_id = ? ORDER BY recorded_date ASC')
    .all(userId) as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as BodyMeasurement);
}

export function listUserConversations(userId: string): AIConversation[] {
  const rows = db
    .prepare('SELECT data_json FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as AIConversation);
}

export function listContentVideos(): ContentVideo[] {
  const rows = db.prepare('SELECT data_json FROM content_videos ORDER BY published_at DESC').all() as Array<{
    data_json: string;
  }>;
  return rows.map((r) => JSON.parse(r.data_json) as ContentVideo);
}

export function listContentProjects(): ContentProject[] {
  const rows = db.prepare('SELECT data_json FROM content_projects ORDER BY updated_at DESC').all() as Array<{
    data_json: string;
  }>;
  return rows.map((r) => JSON.parse(r.data_json) as ContentProject);
}

export function listPayments(userId?: string): PaymentRecord[] {
  const rows = userId
    ? (db.prepare('SELECT data_json FROM payments WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Array<{
        data_json: string;
      }>)
    : (db.prepare('SELECT data_json FROM payments ORDER BY created_at DESC').all() as Array<{ data_json: string }>);
  return rows.map((r) => JSON.parse(r.data_json) as PaymentRecord);
}
