import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import {
  ADMIN_COOKIE_NAME,
  claimFirstAdminPasscode,
  clearSessionCookie,
  hashPassword,
  isAdminClaimedOrEnvConfigured,
  optionalUser,
  requireAdmin,
  requireUser,
  setSessionCookie,
  signToken,
  USER_COOKIE_NAME,
  verifyAdminPasscode,
  verifyPassword,
  verifyToken,
  type AuthedRequest,
} from './src/server/auth.ts';
import {
  db,
  getMeta,
  getPricingConfig,
  listContentProjects,
  listContentVideos,
  listExercises,
  listPayments,
  listUserConversations,
  listUserMeasurements,
  listUserPlans,
  listUserSessions,
  rowToUser,
  seedDatabaseIfEmpty,
  setMeta,
  type DbUserRow,
} from './src/server/db.ts';
import {
  generateAICoachReply,
  generateAIWorkoutPlan,
  generateStudioScriptAndScenes,
  isGeminiConfigured,
  regenerateStudioScene,
} from './src/server/gemini.ts';
import {
  buildStructuredPlan,
  calculateSessionMetrics,
  detectNewPersonalRecords,
} from './src/utils/fitnessMath.ts';
import type {
  AIConversation,
  BodyMeasurement,
  ContentProject,
  ContentVideo,
  Exercise,
  LoggedExercise,
  PersonalRecord,
  PlatformSettings,
  UserProfile,
  WorkoutPlan,
  WorkoutSession,
} from './src/types/repwise.ts';

seedDatabaseIfEmpty();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Short-lived in-memory reset codes for forgot/reset password flow
const resetTokens = new Map<string, { email: string; code: string; expiresAt: number }>();

function getPlatformIntegrations(): PlatformSettings['integrations'] {
  return {
    geminiConfigured: isGeminiConfigured(),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
    ttsConfigured: Boolean(process.env.TTS_API_KEY?.trim()),
    videoRendererConfigured: Boolean(process.env.VIDEO_RENDERER_URL?.trim()),
    googleAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID?.trim()),
    databaseMode: process.env.MONGODB_URI?.trim() ? 'mongodb' : 'sqlite-local',
  };
}

function getAllUserPRs(userId: string): PersonalRecord[] {
  const sessions = listUserSessions(userId);
  const byEx = new Map<string, PersonalRecord>();
  for (const s of [...sessions].reverse()) {
    for (const pr of s.newPRs ?? []) {
      const prev = byEx.get(pr.exerciseId);
      if (!prev || pr.estimated1RM > prev.estimated1RM) {
        byEx.set(pr.exerciseId, pr);
      }
    }
  }
  return Array.from(byEx.values()).sort((a, b) => (a.achievedAt > b.achievedAt ? -1 : 1));
}

// ---------- HEALTH & CONFIG ----------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, integrations: getPlatformIntegrations() });
});

app.get('/api/public/config', (_req: Request, res: Response) => {
  res.json({
    pricing: getPricingConfig(),
    integrations: getPlatformIntegrations(),
    brandTagline: getMeta('brand_tagline') || 'Your intelligent, visual and personal fitness companion.',
  });
});

// ---------- CONSUMER AUTH ----------
app.post('/api/auth/signup', (req: Request, res: Response) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = `usr-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const defaultProfile: UserProfile = {
    name,
    age: 25,
    heightCm: 175,
    weightKg: 72,
    experience: 'Beginner',
    goal: 'General fitness',
    location: 'Both',
    availableEquipment: ['Bodyweight', 'Dumbbells'],
    daysPerWeek: 3,
    sessionDurationMin: 40,
    targetMuscles: ['Chest', 'Back', 'Quadriceps'],
    limitations: '',
    onboardingCompleted: false,
  };

  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, email_verified, plan_tier, subscription_status, billing_interval, profile_json, created_at)
    VALUES (?, ?, ?, ?, 'consumer', 0, 'free', 'free', NULL, ?, ?)
  `).run(id, name, email, hashPassword(password), JSON.stringify(defaultProfile), now);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as DbUserRow;
  const user = rowToUser(row);
  const token = signToken({ sub: user.id, role: user.role, kind: 'user' });
  setSessionCookie(req, res, USER_COOKIE_NAME, token);
  res.status(201).json({ user, token });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUserRow | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = rowToUser(row);
  const token = signToken({ sub: user.id, role: user.role, kind: 'user' });
  setSessionCookie(req, res, USER_COOKIE_NAME, token);
  res.json({ user, token });
});

app.post('/api/auth/demo', (req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get('demo-user-alex') as DbUserRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'Demo athlete profile not found.' });
    return;
  }
  const user = rowToUser(row);
  const token = signToken({ sub: user.id, role: user.role, kind: 'user' });
  setSessionCookie(req, res, USER_COOKIE_NAME, token);
  res.json({ user, token });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const row = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
  if (row) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    resetTokens.set(email, { email, code, expiresAt: Date.now() + 15 * 60 * 1000 });
    res.json({
      sent: true,
      message: 'Verification code generated for password reset.',
      previewResetCode: code,
    });
    return;
  }
  res.json({
    sent: true,
    message: 'If an account matches that email, a verification code has been issued.',
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const code = String(req.body?.code ?? '').trim();
  const newPassword = String(req.body?.newPassword ?? '');

  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  const entry = resetTokens.get(email);
  if (!entry || entry.code !== code || entry.expiresAt < Date.now()) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(hashPassword(newPassword), email);
  resetTokens.delete(email);
  res.json({ ok: true, message: 'Password updated. You can now sign in.' });
});

app.post('/api/auth/verify-email', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(user.id);
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUserRow;
  res.json({ user: rowToUser(row) });
});

app.get('/api/auth/me', optionalUser, (req: AuthedRequest, res: Response) => {
  if (!req.authUser) {
    res.json({ user: null });
    return;
  }
  res.json({ user: req.authUser });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  clearSessionCookie(req, res, USER_COOKIE_NAME);
  res.json({ ok: true });
});

// ---------- PROFILE & ONBOARDING ----------
app.put('/api/profile', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const body = req.body as Partial<UserProfile>;

  const updatedProfile: UserProfile = {
    ...user.profile,
    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : user.profile.name,
    age: Number(body.age) > 10 && Number(body.age) < 110 ? Number(body.age) : user.profile.age,
    heightCm: Number(body.heightCm) > 90 && Number(body.heightCm) < 250 ? Number(body.heightCm) : user.profile.heightCm,
    weightKg: Number(body.weightKg) > 25 && Number(body.weightKg) < 350 ? Number(body.weightKg) : user.profile.weightKg,
    experience: body.experience ?? user.profile.experience,
    goal: body.goal ?? user.profile.goal,
    location: body.location ?? user.profile.location,
    availableEquipment: Array.isArray(body.availableEquipment) ? body.availableEquipment : user.profile.availableEquipment,
    daysPerWeek: Number(body.daysPerWeek) >= 1 && Number(body.daysPerWeek) <= 7 ? Number(body.daysPerWeek) : user.profile.daysPerWeek,
    sessionDurationMin:
      Number(body.sessionDurationMin) >= 15 && Number(body.sessionDurationMin) <= 150
        ? Number(body.sessionDurationMin)
        : user.profile.sessionDurationMin,
    targetMuscles: Array.isArray(body.targetMuscles) && body.targetMuscles.length > 0 ? body.targetMuscles : user.profile.targetMuscles,
    limitations: typeof body.limitations === 'string' ? body.limitations : user.profile.limitations,
    onboardingCompleted: body.onboardingCompleted !== undefined ? Boolean(body.onboardingCompleted) : user.profile.onboardingCompleted,
  };

  db.prepare('UPDATE users SET name = ?, profile_json = ? WHERE id = ?').run(
    updatedProfile.name,
    JSON.stringify(updatedProfile),
    user.id
  );

  // If onboarding just completed and user has 0 plans, generate a personalized starter plan
  const existingPlans = listUserPlans(user.id);
  if (updatedProfile.onboardingCompleted && existingPlans.length === 0) {
    const starter = buildStructuredPlan(
      {
        goal: updatedProfile.goal,
        experience: updatedProfile.experience,
        location: updatedProfile.location,
        availableEquipment: updatedProfile.availableEquipment,
        targetMuscles: updatedProfile.targetMuscles,
        durationMin: updatedProfile.sessionDurationMin,
        split: updatedProfile.location === 'Home' ? 'Home Bodyweight' : 'Upper/Lower',
        daysPerWeek: updatedProfile.daysPerWeek,
      },
      listExercises()
    );
    const plan: WorkoutPlan = {
      ...starter,
      id: `plan-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      createdAt: new Date().toISOString(),
    };
    db.prepare('INSERT INTO workout_plans (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)').run(
      plan.id,
      user.id,
      JSON.stringify(plan),
      plan.createdAt
    );

    // Seed initial weight measurement
    const existingMeas = listUserMeasurements(user.id);
    if (existingMeas.length === 0) {
      const m: BodyMeasurement = {
        id: `m-${crypto.randomUUID().slice(0, 8)}`,
        userId: user.id,
        date: new Date().toISOString().slice(0, 10),
        weightKg: updatedProfile.weightKg,
      };
      db.prepare('INSERT INTO body_measurements (id, user_id, data_json, recorded_date) VALUES (?, ?, ?, ?)').run(
        m.id,
        user.id,
        JSON.stringify(m),
        m.date
      );
    }
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUserRow;
  res.json({ user: rowToUser(row) });
});

// ---------- EXERCISES ----------
app.get('/api/exercises', (_req: Request, res: Response) => {
  res.json({ exercises: listExercises() });
});

// ---------- WORKOUT PLANS & SESSIONS ----------
app.get('/api/plans', requireUser, (req: AuthedRequest, res: Response) => {
  res.json({ plans: listUserPlans(req.authUser!.id) });
});

app.post('/api/plans', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const body = req.body as Partial<WorkoutPlan>;
  if (!body.title || !Array.isArray(body.exercises) || body.exercises.length === 0) {
    res.status(400).json({ error: 'Plan title and at least one exercise are required.' });
    return;
  }

  const currentPlans = listUserPlans(user.id);
  if (user.planTier === 'free' && currentPlans.length >= 3) {
    res.status(403).json({
      error: 'Free plan is limited to 3 saved workout plans. Upgrade to REPWISE Pro for unlimited plans.',
      upgradeRequired: true,
    });
    return;
  }

  const plan: WorkoutPlan = {
    id: `plan-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    title: body.title.trim(),
    split: body.split || 'Full Body',
    goal: body.goal || user.profile.goal,
    experience: body.experience || user.profile.experience,
    location: body.location || user.profile.location,
    durationMin: Number(body.durationMin) || 45,
    scheduledDays: Array.isArray(body.scheduledDays) ? body.scheduledDays : ['Mon', 'Wed', 'Fri'],
    exercises: body.exercises,
    source: body.source || 'custom',
    createdAt: new Date().toISOString(),
  };

  db.prepare('INSERT INTO workout_plans (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)').run(
    plan.id,
    user.id,
    JSON.stringify(plan),
    plan.createdAt
  );
  res.status(201).json({ plan });
});

app.put('/api/plans/:id', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const row = db.prepare('SELECT data_json, user_id FROM workout_plans WHERE id = ?').get(req.params.id) as
    | { data_json: string; user_id: string }
    | undefined;
  if (!row || row.user_id !== user.id) {
    res.status(404).json({ error: 'Workout plan not found.' });
    return;
  }
  const existing = JSON.parse(row.data_json) as WorkoutPlan;
  const updated: WorkoutPlan = {
    ...existing,
    ...req.body,
    id: existing.id,
    userId: user.id,
  };
  db.prepare('UPDATE workout_plans SET data_json = ? WHERE id = ?').run(JSON.stringify(updated), existing.id);
  res.json({ plan: updated });
});

app.delete('/api/plans/:id', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const info = db.prepare('DELETE FROM workout_plans WHERE id = ? AND user_id = ?').run(req.params.id, user.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Workout plan not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/workouts', requireUser, (req: AuthedRequest, res: Response) => {
  const sessions = listUserSessions(req.authUser!.id);
  const prs = getAllUserPRs(req.authUser!.id);
  res.json({ sessions, personalRecords: prs });
});

app.post('/api/workouts', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const { planId, title, durationSec, exercises, notes } = req.body as {
    planId?: string;
    title: string;
    durationSec: number;
    exercises: LoggedExercise[];
    notes?: string;
  };

  if (!title || !Array.isArray(exercises) || exercises.length === 0) {
    res.status(400).json({ error: 'Workout title and exercises are required.' });
    return;
  }

  const completedAt = new Date().toISOString();
  const metrics = calculateSessionMetrics(exercises);
  const existingPRs = getAllUserPRs(user.id);
  const newPRs = detectNewPersonalRecords(exercises, existingPRs, completedAt);

  const session: WorkoutSession = {
    id: `sess-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    planId,
    title: title.trim(),
    durationSec: Math.max(60, Number(durationSec) || 600),
    totalVolumeKg: metrics.totalVolumeKg,
    totalSets: metrics.totalSets,
    totalReps: metrics.totalReps,
    exercises,
    notes: String(notes ?? '').trim(),
    newPRs,
    completedAt,
  };

  db.prepare('INSERT INTO workout_sessions (id, user_id, data_json, completed_at) VALUES (?, ?, ?, ?)').run(
    session.id,
    user.id,
    JSON.stringify(session),
    session.completedAt
  );
  res.status(201).json({ session, personalRecords: getAllUserPRs(user.id) });
});

// ---------- PROGRESS & BODY MEASUREMENTS ----------
app.get('/api/progress', requireUser, (req: AuthedRequest, res: Response) => {
  const userId = req.authUser!.id;
  res.json({
    measurements: listUserMeasurements(userId),
    sessions: listUserSessions(userId),
    personalRecords: getAllUserPRs(userId),
  });
});

app.post('/api/progress/measurement', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const weightKg = Number(req.body?.weightKg);
  if (!weightKg || weightKg < 25 || weightKg > 350) {
    res.status(400).json({ error: 'Please enter a valid body weight in kg (25–350).' });
    return;
  }

  const m: BodyMeasurement = {
    id: `m-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    date: String(req.body?.date || new Date().toISOString().slice(0, 10)),
    weightKg,
    chestCm: req.body?.chestCm ? Number(req.body.chestCm) : undefined,
    waistCm: req.body?.waistCm ? Number(req.body.waistCm) : undefined,
    armCm: req.body?.armCm ? Number(req.body.armCm) : undefined,
    thighCm: req.body?.thighCm ? Number(req.body.thighCm) : undefined,
    bodyFatPct: req.body?.bodyFatPct ? Number(req.body.bodyFatPct) : undefined,
  };

  db.prepare('INSERT INTO body_measurements (id, user_id, data_json, recorded_date) VALUES (?, ?, ?, ?)').run(
    m.id,
    user.id,
    JSON.stringify(m),
    m.date
  );

  // Sync latest weight back to user profile
  const updatedProfile = { ...user.profile, weightKg };
  db.prepare('UPDATE users SET profile_json = ? WHERE id = ?').run(JSON.stringify(updatedProfile), user.id);

  res.status(201).json({ measurement: m, measurements: listUserMeasurements(user.id) });
});

// ---------- AI ENDPOINTS (SERVER-SIDE GEMINI) ----------
app.post('/api/ai/workout-plan', requireUser, async (req: AuthedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      configured: false,
      error:
        'Gemini AI is not connected. Add GEMINI_API_KEY in Settings > Secrets to generate AI plans, or use the Biomechanical Split Builder.',
    });
    return;
  }

  try {
    const user = req.authUser!;
    const generated = await generateAIWorkoutPlan({
      goal: req.body?.goal || user.profile.goal,
      experience: req.body?.experience || user.profile.experience,
      location: req.body?.location || user.profile.location,
      availableEquipment: req.body?.availableEquipment || user.profile.availableEquipment,
      targetMuscles: req.body?.targetMuscles || user.profile.targetMuscles,
      durationMin: Number(req.body?.durationMin) || user.profile.sessionDurationMin,
      split: req.body?.split || 'Upper/Lower',
      daysPerWeek: Number(req.body?.daysPerWeek) || user.profile.daysPerWeek,
      catalog: listExercises(),
    });

    res.json({
      configured: true,
      planDraft: {
        ...generated,
        split: req.body?.split || 'Upper/Lower',
        goal: req.body?.goal || user.profile.goal,
        experience: req.body?.experience || user.profile.experience,
        location: req.body?.location || user.profile.location,
        durationMin: Number(req.body?.durationMin) || user.profile.sessionDurationMin,
        source: 'ai',
      },
    });
  } catch (err) {
    res.status(500).json({
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to generate AI workout plan.',
    });
  }
});

app.get('/api/ai/conversations', requireUser, (req: AuthedRequest, res: Response) => {
  res.json({
    configured: isGeminiConfigured(),
    conversations: listUserConversations(req.authUser!.id),
  });
});

app.post('/api/ai/coach', requireUser, async (req: AuthedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      configured: false,
      error:
        'REPWISE AI Coach requires a connected Gemini API key. Configure GEMINI_API_KEY in Settings > Secrets to chat with REPWISE AI.',
    });
    return;
  }

  const user = req.authUser!;
  const message = String(req.body?.message ?? '').trim();
  const conversationId = req.body?.conversationId ? String(req.body.conversationId) : null;
  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  let conv: AIConversation | undefined;
  if (conversationId) {
    const row = db.prepare('SELECT data_json, user_id FROM ai_conversations WHERE id = ?').get(conversationId) as
      | { data_json: string; user_id: string }
      | undefined;
    if (row && row.user_id === user.id) {
      conv = JSON.parse(row.data_json) as AIConversation;
    }
  }

  if (!conv) {
    conv = {
      id: `conv-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      title: message.slice(0, 46),
      messages: [],
      updatedAt: new Date().toISOString(),
    };
  }

  try {
    const reply = await generateAICoachReply({
      user,
      sessions: listUserSessions(user.id),
      prs: getAllUserPRs(user.id),
      history: conv.messages.map((m) => ({ role: m.role, content: m.content })),
      message,
    });

    const now = new Date().toISOString();
    conv.messages.push(
      { id: `msg-${crypto.randomUUID().slice(0, 6)}`, role: 'user', content: message, createdAt: now },
      { id: `msg-${crypto.randomUUID().slice(0, 6)}`, role: 'assistant', content: reply, createdAt: now }
    );
    conv.updatedAt = now;

    db.prepare(
      'INSERT INTO ai_conversations (id, user_id, data_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at'
    ).run(conv.id, user.id, JSON.stringify(conv), conv.updatedAt);

    res.json({ conversation: conv, reply });
  } catch (err) {
    res.status(500).json({
      configured: true,
      error: err instanceof Error ? err.message : 'REPWISE AI failed to respond.',
    });
  }
});

app.delete('/api/ai/conversations/:id', requireUser, (req: AuthedRequest, res: Response) => {
  db.prepare('DELETE FROM ai_conversations WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  res.json({ ok: true });
});

// ---------- EXPLORE CONTENT ----------
app.get('/api/content', optionalUser, (req: AuthedRequest, res: Response) => {
  const videos = listContentVideos();
  let favoriteIds: string[] = [];
  if (req.authUser) {
    const rows = db.prepare('SELECT video_id FROM user_favorites WHERE user_id = ?').all(req.authUser.id) as Array<{
      video_id: string;
    }>;
    favoriteIds = rows.map((r) => r.video_id);
  }
  res.json({ videos, favoriteIds });
});

app.post('/api/content/:id/favorite', requireUser, (req: AuthedRequest, res: Response) => {
  const userId = req.authUser!.id;
  const videoId = req.params.id;
  const existing = db
    .prepare('SELECT 1 FROM user_favorites WHERE user_id = ? AND video_id = ?')
    .get(userId, videoId);
  if (existing) {
    db.prepare('DELETE FROM user_favorites WHERE user_id = ? AND video_id = ?').run(userId, videoId);
  } else {
    db.prepare('INSERT INTO user_favorites (user_id, video_id) VALUES (?, ?)').run(userId, videoId);
  }
  const rows = db.prepare('SELECT video_id FROM user_favorites WHERE user_id = ?').all(userId) as Array<{
    video_id: string;
  }>;
  res.json({ favoriteIds: rows.map((r) => r.video_id) });
});

app.post('/api/content/:id/view', (req: Request, res: Response) => {
  const row = db.prepare('SELECT data_json FROM content_videos WHERE id = ?').get(req.params.id) as
    | { data_json: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Content item not found.' });
    return;
  }
  const video = JSON.parse(row.data_json) as ContentVideo;
  video.views += 1;
  db.prepare('UPDATE content_videos SET data_json = ? WHERE id = ?').run(JSON.stringify(video), video.id);
  res.json({ video });
});

// ---------- SUBSCRIPTIONS & BILLING ----------
app.get('/api/subscriptions/me', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  res.json({
    planTier: user.planTier,
    subscriptionStatus: user.subscriptionStatus,
    billingInterval: user.billingInterval ?? 'monthly',
    pricing: getPricingConfig(),
    integrations: getPlatformIntegrations(),
    payments: listPayments(user.id),
  });
});

app.post('/api/subscriptions/checkout', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  const provider = req.body?.provider === 'paystack' ? 'paystack' : 'stripe';
  const interval = req.body?.interval === 'yearly' ? 'yearly' : 'monthly';
  const integrations = getPlatformIntegrations();

  if (provider === 'stripe' && !integrations.stripeConfigured) {
    res.status(503).json({
      configured: false,
      provider: 'stripe',
      error:
        'Stripe live checkout requires STRIPE_SECRET_KEY in Settings > Secrets. Billing architecture is ready once configured.',
    });
    return;
  }
  if (provider === 'paystack' && !integrations.paystackConfigured) {
    res.status(503).json({
      configured: false,
      provider: 'paystack',
      error:
        'Paystack live checkout requires PAYSTACK_SECRET_KEY in Settings > Secrets. Billing architecture is ready once configured.',
    });
    return;
  }

  const pricing = getPricingConfig();
  const amount =
    provider === 'paystack'
      ? interval === 'yearly'
        ? pricing.ngnYearly
        : pricing.ngnMonthly
      : interval === 'yearly'
      ? pricing.usdYearly
      : pricing.usdMonthly;

  db.prepare(
    "UPDATE users SET plan_tier = 'pro', subscription_status = 'active', billing_interval = ? WHERE id = ?"
  ).run(interval, user.id);

  const payId = `pay-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare('INSERT INTO payments (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)').run(
    payId,
    user.id,
    JSON.stringify({
      id: payId,
      userId: user.id,
      userName: user.name,
      provider,
      amount,
      currency: provider === 'paystack' ? 'NGN' : 'USD',
      status: 'succeeded',
      planLabel: `REPWISE Pro · ${interval === 'yearly' ? 'Annual' : 'Monthly'}`,
      createdAt: now,
    }),
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUserRow;
  res.json({ user: rowToUser(row), payments: listPayments(user.id) });
});

app.post('/api/subscriptions/cancel', requireUser, (req: AuthedRequest, res: Response) => {
  const user = req.authUser!;
  db.prepare("UPDATE users SET plan_tier = 'free', subscription_status = 'cancelled' WHERE id = ?").run(user.id);
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUserRow;
  res.json({ user: rowToUser(row) });
});

// ---------- ADMIN AUTH & PROTECTED ROUTES ----------
app.get('/api/admin/status', (req: AuthedRequest, res: Response) => {
  const claimState = isAdminClaimedOrEnvConfigured();
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : req.headers.cookie
    ? req.headers.cookie
        .split(';')
        .map((c) => c.trim().split('='))
        .find(([k]) => k === ADMIN_COOKIE_NAME)?.[1]
    : null;

  let authenticated = false;
  let adminRole: 'admin' | 'content_manager' = 'admin';
  if (token) {
    try {
      const decoded = decodeURIComponent(token);
      const verified = verifyToken(decoded);
      if (verified && verified.kind === 'admin') {
        authenticated = true;
        adminRole = verified.role === 'content_manager' ? 'content_manager' : 'admin';
      }
    } catch {
      authenticated = false;
    }
  }
  res.json({
    ...claimState,
    authenticated,
    adminRole,
  });
});

app.post('/api/admin/claim', (req: Request, res: Response) => {
  const passcode = String(req.body?.passcode ?? '');
  if (passcode.length < 8) {
    res.status(400).json({ error: 'Choose an admin passcode of at least 8 characters.' });
    return;
  }
  const ok = claimFirstAdminPasscode(passcode);
  if (!ok) {
    res.status(409).json({ error: 'Admin passcode is already claimed or configured via environment secret.' });
    return;
  }
  const token = signToken({ sub: 'repwise-admin', role: 'admin', kind: 'admin' }, 60 * 60 * 12);
  setSessionCookie(req, res, ADMIN_COOKIE_NAME, token, 60 * 60 * 12);
  res.json({ ok: true, token, role: 'admin' });
});

app.post('/api/admin/login', (req: Request, res: Response) => {
  const passcode = String(req.body?.passcode ?? '');
  const role = req.body?.role === 'content_manager' ? 'content_manager' : 'admin';
  if (!verifyAdminPasscode(passcode)) {
    res.status(401).json({ error: 'Invalid administrator passcode.' });
    return;
  }
  const token = signToken({ sub: 'repwise-admin', role, kind: 'admin' }, 60 * 60 * 12);
  setSessionCookie(req, res, ADMIN_COOKIE_NAME, token, 60 * 60 * 12);
  res.json({ ok: true, token, role });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
  res.json({ ok: true });
});

app.get('/api/admin/overview', requireAdmin, (req: AuthedRequest, res: Response) => {
  const userRows = db.prepare('SELECT * FROM users').all() as unknown as DbUserRow[];
  const users = userRows.map(rowToUser);
  const exercises = listExercises();
  const videos = listContentVideos();
  const projects = listContentProjects();
  const payments = listPayments();
  const allSessions = db.prepare('SELECT data_json FROM workout_sessions').all() as Array<{ data_json: string }>;
  const sessions = allSessions.map((r) => JSON.parse(r.data_json) as WorkoutSession);

  const proSubscribers = users.filter((u) => u.planTier === 'pro' && u.subscriptionStatus === 'active').length;
  const totalViews = videos.reduce((acc, v) => acc + v.views, 0);
  const totalConversions = videos.reduce((acc, v) => acc + v.appConversions, 0);
  const pricing = getPricingConfig();
  const mrrUsd = proSubscribers * pricing.usdMonthly;

  const exerciseCounts = new Map<string, number>();
  for (const s of sessions) {
    for (const ex of s.exercises) {
      exerciseCounts.set(ex.exerciseName, (exerciseCounts.get(ex.exerciseName) ?? 0) + 1);
    }
  }
  const popularExercises = Array.from(exerciseCounts.entries())
    .map(([name, count]) => ({ name, sessions: count }))
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 6);

  res.json({
    adminRole: req.adminRole,
    stats: {
      totalUsers: users.length,
      activeUsers: Math.max(1, users.filter((u) => u.profile.onboardingCompleted).length),
      proSubscribers,
      mrrUsd,
      totalWorkouts: sessions.length,
      totalContentViews: totalViews,
      conversionRatePct: totalViews > 0 ? Number(((totalConversions / totalViews) * 100).toFixed(2)) : 0,
    },
    popularExercises,
    users,
    exercises,
    videos,
    projects,
    payments,
    settings: {
      pricing,
      integrations: getPlatformIntegrations(),
      brandTagline: getMeta('brand_tagline') || 'Your intelligent, visual and personal fitness companion.',
      maintenanceMode: getMeta('maintenance_mode') === 'true',
    } satisfies PlatformSettings,
  });
});

app.patch('/api/admin/users/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  if (req.adminRole !== 'admin') {
    res.status(403).json({ error: 'Only full administrators can modify user accounts.' });
    return;
  }
  const { planTier, role, emailVerified } = req.body as {
    planTier?: 'free' | 'pro';
    role?: 'consumer' | 'admin' | 'content_manager';
    emailVerified?: boolean;
  };
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id) as DbUserRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const nextTier = planTier ?? row.plan_tier;
  const nextStatus = nextTier === 'pro' ? 'active' : 'free';
  const nextRole = role ?? row.role;
  const nextVerified = emailVerified !== undefined ? (emailVerified ? 1 : 0) : row.email_verified;

  db.prepare('UPDATE users SET plan_tier = ?, subscription_status = ?, role = ?, email_verified = ? WHERE id = ?').run(
    nextTier,
    nextStatus,
    nextRole,
    nextVerified,
    row.id
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id) as unknown as DbUserRow;
  res.json({ user: rowToUser(updated) });
});

app.post('/api/admin/exercises', requireAdmin, (req: AuthedRequest, res: Response) => {
  const ex = req.body as Partial<Exercise>;
  if (!ex.name || !ex.muscleGroup || !ex.equipment) {
    res.status(400).json({ error: 'Exercise name, muscle group, and equipment are required.' });
    return;
  }
  const catalog = listExercises();
  const templatePoses = catalog.find((c) => c.muscleGroup === ex.muscleGroup)?.poses || catalog[0].poses;
  const created: Exercise = {
    id: ex.id || `${ex.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 4)}`,
    name: ex.name.trim(),
    muscleGroup: ex.muscleGroup,
    secondaryMuscles: ex.secondaryMuscles ?? [],
    equipment: ex.equipment,
    difficulty: ex.difficulty ?? 'Beginner',
    exerciseType: ex.exerciseType ?? 'Compound',
    location: ex.location ?? 'Both',
    isPro: Boolean(ex.isPro),
    startingPosition: ex.startingPosition || 'Assume an athletic, balanced starting stance.',
    movementSequence: ex.movementSequence?.length
      ? ex.movementSequence
      : ['Initiate movement under control.', 'Reach target depth or peak contraction.', 'Return smoothly to start.'],
    correctTechnique: ex.correctTechnique?.length ? ex.correctTechnique : ['Maintain neutral spine and controlled tempo.'],
    breathingInstructions: ex.breathingInstructions || 'Inhale during eccentric, exhale on concentric effort.',
    commonMistakes: ex.commonMistakes?.length ? ex.commonMistakes : ['Rushing tempo or using momentum.'],
    safetyTips: ex.safetyTips?.length ? ex.safetyTips : ['Stop if joint discomfort occurs.'],
    recommendedSets: Number(ex.recommendedSets) || 3,
    recommendedReps: ex.recommendedReps || '10-12',
    recommendedRestSec: Number(ex.recommendedRestSec) || 75,
    relatedIds: ex.relatedIds ?? [],
    poses: ex.poses?.length ? ex.poses : templatePoses,
    highlightZones: ex.highlightZones ?? ['chest'],
  };
  db.prepare('INSERT INTO exercises (id, data_json) VALUES (?, ?)').run(created.id, JSON.stringify(created));
  res.status(201).json({ exercise: created });
});

app.delete('/api/admin/exercises/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  db.prepare('DELETE FROM exercises WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- AI CONTENT STUDIO ----------
app.post('/api/ai/studio/script', requireAdmin, async (req: AuthedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      configured: false,
      error:
        'Gemini AI is not connected. Add GEMINI_API_KEY in Settings > Secrets to generate AI scripts & scenes automatically, or author scenes manually in the editor.',
    });
    return;
  }

  try {
    const result = await generateStudioScriptAndScenes({
      topic: String(req.body?.topic ?? ''),
      targetAudience: String(req.body?.targetAudience ?? 'Beginner'),
      targetMuscleGroup: req.body?.targetMuscleGroup || 'Quadriceps',
      durationSec: Number(req.body?.durationSec) || 30,
      category: req.body?.category || 'Exercise tutorials',
      language: String(req.body?.language ?? 'English'),
      objective: String(req.body?.objective ?? ''),
      cta: String(req.body?.cta ?? 'Download REPWISE to master your form.'),
      catalog: listExercises(),
    });
    res.json({ configured: true, ...result });
  } catch (err) {
    res.status(500).json({
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to generate studio script.',
    });
  }
});

app.post('/api/ai/studio/regenerate-scene', requireAdmin, async (req: AuthedRequest, res: Response) => {
  if (!isGeminiConfigured()) {
    res.status(503).json({
      configured: false,
      error: 'Gemini AI is not connected. Configure GEMINI_API_KEY in Settings > Secrets to regenerate scenes.',
    });
    return;
  }
  try {
    const updated = await regenerateStudioScene({
      projectTitle: String(req.body?.projectTitle ?? 'REPWISE Short'),
      scene: req.body?.scene,
      instruction: req.body?.instruction,
    });
    res.json({ scene: updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to regenerate scene.' });
  }
});

app.post('/api/admin/projects', requireAdmin, (req: AuthedRequest, res: Response) => {
  const body = req.body as Partial<ContentProject>;
  const now = new Date().toISOString();
  const project: ContentProject = {
    id: body.id || `proj-${crypto.randomUUID().slice(0, 8)}`,
    title: body.title?.trim() || 'Untitled Studio Short',
    topic: body.topic || '',
    targetAudience: body.targetAudience || 'Beginner',
    targetMuscleGroup: body.targetMuscleGroup || 'Chest',
    durationSec: Number(body.durationSec) || 30,
    category: body.category || 'Exercise tutorials',
    language: body.language || 'English',
    objective: body.objective || '',
    cta: body.cta || 'Try this inside REPWISE.',
    voiceStyle: body.voiceStyle || 'Coach Energetic',
    soundEffects: Boolean(body.soundEffects),
    status: body.status || 'Draft',
    script: body.script || {
      hook: '',
      intro: '',
      explanation: '',
      steps: [],
      tips: [],
      mistakes: [],
      closing: '',
      ctaLine: '',
    },
    scenes: body.scenes || [],
    analytics: body.analytics || { views: 0, engagementRate: 0, completionRate: 0, clicks: 0, conversions: 0 },
    createdAt: body.createdAt || now,
    updatedAt: now,
  };

  db.prepare(
    'INSERT INTO content_projects (id, data_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at'
  ).run(project.id, JSON.stringify(project), project.updatedAt);

  res.status(201).json({ project });
});

app.post('/api/admin/projects/:id/publish', requireAdmin, (req: AuthedRequest, res: Response) => {
  const row = db.prepare('SELECT data_json FROM content_projects WHERE id = ?').get(req.params.id) as
    | { data_json: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const project = JSON.parse(row.data_json) as ContentProject;
  project.status = 'Published';
  project.updatedAt = new Date().toISOString();
  db.prepare('UPDATE content_projects SET data_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(project),
    project.updatedAt,
    project.id
  );

  // Publish into consumer Explore feed
  const videoId = `vid-${project.id}`;
  const relatedExerciseIds = Array.from(
    new Set(project.scenes.map((s) => s.exerciseId).filter((id): id is string => Boolean(id)))
  );
  const video: ContentVideo = {
    id: videoId,
    title: project.title,
    category: project.category,
    creator: 'REPWISE Studio',
    description: project.objective || project.script.explanation || project.topic,
    targetMuscles: [project.targetMuscleGroup],
    relatedExerciseIds,
    durationSec: project.scenes.reduce((acc, s) => acc + s.durationSec, 0) || project.durationSec,
    views: project.analytics.views || 1,
    likes: 0,
    completionRate: project.analytics.completionRate || 80,
    appConversions: project.analytics.conversions || 0,
    ctaLabel: 'Open Related Exercise',
    scenes: project.scenes,
    publishedAt: project.updatedAt,
  };

  db.prepare(
    'INSERT INTO content_videos (id, data_json, published_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, published_at = excluded.published_at'
  ).run(video.id, JSON.stringify(video), video.publishedAt);

  res.json({ project, video });
});

app.delete('/api/admin/projects/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  db.prepare('DELETE FROM content_projects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req: AuthedRequest, res: Response) => {
  if (req.adminRole !== 'admin') {
    res.status(403).json({ error: 'Only administrators can update platform settings.' });
    return;
  }
  const { pricing, brandTagline, maintenanceMode } = req.body as Partial<PlatformSettings>;
  if (pricing) {
    setMeta('pricing_config', JSON.stringify(pricing));
  }
  if (typeof brandTagline === 'string') {
    setMeta('brand_tagline', brandTagline.trim());
  }
  if (typeof maintenanceMode === 'boolean') {
    setMeta('maintenance_mode', String(maintenanceMode));
  }
  res.json({
    settings: {
      pricing: getPricingConfig(),
      integrations: getPlatformIntegrations(),
      brandTagline: getMeta('brand_tagline') || 'Your intelligent, visual and personal fitness companion.',
      maintenanceMode: getMeta('maintenance_mode') === 'true',
    },
  });
});

// ---------- VITE DEV MIDDLEWARE / PROD STATIC ----------
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`REPWISE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
