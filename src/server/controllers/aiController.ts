import crypto from 'node:crypto';
import type { AuthedRequest } from '../auth.ts';
import { eligibleExercises, generatorInputFrom } from '../../utils/workoutGen/index.ts';
import { generateFor, loadGenerator } from '../services/workoutGenerator.ts';
import { generateAICoachReply, suggestExercises, isGeminiConfigured, streamAICoachReply } from '../gemini.ts';
import { blockToFence, validateBlock } from '../../utils/coachBlocks.ts';

import { ConversationModel, UserModel, toPlain } from '../models/index.ts';
import { advancedInsights, basicInsights } from '../../utils/insights.ts';
import { lastSessionAt, listExercises, listRecentSessions, listUserConversations, listUserMeasurements, listUserPersonalRecords } from '../repository.ts';
import { HttpError, route, text } from '../utils/http.ts';
import { suggestionsFor } from '../services/trainingInsights.ts';
import { normalizeUnits, weightTextIn } from '../../utils/units.ts';
import { buildCoachTrainingContext } from '../services/coachContext.ts';
import { buildCoachNutritionContext } from './nutritionController.ts';

/** The richer, rule-built context. A failure here must never stop the coach from answering. */
/** The logs are in kilograms; people who train in pounds get every number, and the answer, in pounds. */
function inTheirUnits(user: any, facts: string): string {
  const u = normalizeUnits(user.profile?.units);
  if (u.weight === 'kg' && u.length === 'cm') return facts;
  return `${weightTextIn(facts, u.weight)}\nUnits: the athlete uses ${u.weight === 'lb' ? 'pounds (lb)' : 'kilograms (kg)'} for weights and ${u.length === 'in' ? 'inches' : 'centimetres'} for body measurements. Write every load in ${u.weight}. A field named weightKg must still hold kilograms.`;
}

async function coachContext(user: any, isPro: boolean): Promise<string> {
  try {
    return await buildCoachTrainingContext(user, isPro);
  } catch (err) {
    console.error('coach context failed:', String((err as Error)?.message ?? err).slice(0, 200));
    return '';
  }
}

const LOCKED_NUTRITION_REPLY =
  'This answer used your logged nutrition data, which is available with REPWISE Pro.';

/** Free members never receive replies that were produced from nutrition data (e.g. from a past trial). */
function sanitizeConversation<T extends { messages: Array<{ role: string; content: string; nutrition?: boolean }> }>(
  conv: T,
  isPro: boolean,
): T {
  if (isPro) return conv;
  return {
    ...conv,
    messages: conv.messages.map((m) => (m.nutrition && m.role === 'assistant' ? { ...m, content: LOCKED_NUTRITION_REPLY } : m)),
  };
}

/** "Chest: Barbell Bench Press; ..." — lets the coach recommend real library exercises by their exact names. */
function libraryDigest(exercises: Array<{ name: string; muscleGroup: string }>): string {
  const groups = new Map<string, string[]>();
  for (const e of exercises) groups.set(e.muscleGroup, [...(groups.get(e.muscleGroup) ?? []), e.name]);
  return Array.from(groups, ([g, names]) => `${g}: ${names.join('; ')}`).join('\n');
}

/** Plain-text digest of the member's real training history for the coach (advanced parts only for Pro). */
async function trainingDigest(user: any, sessions: any[], isPro: boolean, lastAt: string | null = null): Promise<string> {
  const b = basicInsights(sessions, await listUserMeasurements(user.id), user.profile, new Date(), lastAt);
  const w = b.summary.week;
  const pw = b.summary.previousWeek;
  const lines = [
    `This week: ${w.workouts}/${b.consistency.targetPerWeek} workouts, ${w.sets} sets, ${w.volumeKg} kg volume (last week: ${pw.workouts} workouts, ${pw.volumeKg} kg).`,
    `Average ${b.consistency.avgPerWeek} workouts/week over the last 11 full weeks; ${b.consistency.weekStreak}-week streak of hitting the weekly target; ${
      b.consistency.daysSinceLastWorkout === null ? 'no workouts logged yet' : `${b.consistency.daysSinceLastWorkout} day(s) since the last workout`
    }.`,
  ];
  if (b.bodyweight) {
    const bw = b.bodyweight;
    lines.push(
      `Body weight: ${bw.startKg} kg at start, ${bw.currentKg} kg now (${bw.changeKg >= 0 ? '+' : ''}${bw.changeKg} kg)${
        bw.targetKg ? `; target ${bw.targetKg} kg${bw.progressPct !== undefined ? ` (${bw.progressPct}% of the way)` : ''}` : ''
      }.`,
    );
  }
  if (isPro) {
    const a = advancedInsights(sessions, user.profile);
    if (a.muscleDistribution.length) {
      lines.push(`Last 30 days set share by muscle group: ${a.muscleDistribution.map((m) => `${m.group} ${m.pct}%`).join(', ')}.`);
    }
    if (a.report.topLifts.length) {
      lines.push(`Top lifts (30 days): ${a.report.topLifts.map((l) => `${l.name} ${l.weightKg} kg x ${l.reps}`).join('; ')}.`);
    }
    lines.push(...a.report.notes);
  }
  return lines.join('\n');
}

const notAvailable = (feature: string) =>
  new HttpError(503, `${feature} is not available yet. Please check back later.`, { configured: false });

export const generateWorkoutPlan = route(async (req: AuthedRequest, res) => {
  if (!isGeminiConfigured()) {
    throw new HttpError(503, 'AI plan generation is not available yet. Use "Build my workout" instead.', { configured: false });
  }
  const user = req.authUser!, input = generatorInputFrom(req.body, user.profile);
  const { p, h, catalog } = await loadGenerator(user, input);
  let picked;
  try {
    picked = await suggestExercises({ request: p, offered: eligibleExercises(p, catalog, h), training: inTheirUnits(user, await coachContext(user, user.planTier === 'pro')) });
  } catch (err) {
    console.error(err);
    throw new HttpError(502, 'The AI planner could not create a routine just now. Please try again.');
  }
  if (picked.exerciseIds.length === 0) throw new HttpError(502, 'The AI planner returned no usable exercises. Please try again.');
  // The model only expresses a preference; the generator applies every rule and the quality check.
  const result = await generateFor(user, input, picked.exerciseIds);
  const sessions = result.sessions.map((s, i) => ({ ...s, source: 'ai' as const, ...(i === 0 && result.sessions.length === 1 && picked.title ? { title: picked.title } : {}) }));
  res.json({ configured: true, planDraft: sessions[0], sessions, notes: result.notes });
});

export const getConversations = route(async (req: AuthedRequest, res) => {
  const isPro = req.authUser!.planTier === 'pro';
  const conversations = await listUserConversations(req.authUser!.id);
  res.json({
    configured: isGeminiConfigured(),
    capabilities: { nutrition: isPro },
    conversations: conversations.map((c) => sanitizeConversation(c as any, isPro)),
  });
});

/** Opening questions written from the person's own logs. No AI call is made, so this works (and costs nothing) without Gemini. */
export const getSuggestions = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  res.json({ suggestions: await suggestionsFor(user, user.planTier === 'pro', text(req.query.screen, 20) || undefined) });
});

/** Everything both coach endpoints need: the conversation, the athlete's context and the model parameters. */
async function prepareCoachTurn(req: AuthedRequest) {
  if (!isGeminiConfigured()) throw notAvailable('REPWISE AI Coach');
  const user = req.authUser!;
  const message = text(req.body?.message, 4000);
  if (!message) throw new HttpError(400, 'Message cannot be empty.');

  // Load the conversation and training history together instead of one after the other.
  const [existing, sessions, personalRecords, lastAt] = await Promise.all([
    ConversationModel.findOne({ _id: text(req.body?.conversationId, 80), userId: user.id }),
    listRecentSessions(user.id, 100),
    listUserPersonalRecords(user.id),
    lastSessionAt(user.id),
  ]);
  const conv =
    existing ??
    new ConversationModel({
      userId: user.id,
      title: message.slice(0, 46),
      expiresAt: user.isSample ? (await UserModel.findById(user.id).lean())?.expiresAt : undefined,
    });

  // Subscription is verified here, in the data-access layer: the nutrition digest is only
  // loaded for an active Pro plan, so free members' prompts never contain it.
  const isPro = user.planTier === 'pro';
  const nutrition = isPro ? await buildCoachNutritionContext(user) : null;
  // For free members, drop any earlier turns that were generated from nutrition data.
  const priorMessages = conv.messages.filter((m: any) => isPro || !m.nutrition);
  const params = {
    user,
    sessions,
    prs: personalRecords,
    history: priorMessages.map((m: any) => ({ role: m.role, content: m.content })),
    message,
    nutrition,
    isPro,
    library: libraryDigest((await listExercises()).filter((e) => isPro || !e.isPro)),
    training: inTheirUnits(user, [await trainingDigest(user, sessions, isPro, lastAt), await coachContext(user, isPro)].filter(Boolean).join('\n\n')),
  };
  return { user, message, conv, isPro, nutrition, params };
}

async function saveTurn(conv: any, message: string, reply: string, nutrition: unknown, partial: boolean) {
  const createdAt = new Date().toISOString();
  conv.messages.push(
    { id: `msg-${crypto.randomUUID()}`, role: 'user', content: message, createdAt },
    { id: `msg-${crypto.randomUUID()}`, role: 'assistant', content: reply, createdAt, nutrition: Boolean(nutrition), ...(partial ? { partial: true } : {}) },
  );
  // Keep long threads well within MongoDB's document size limit.
  if (conv.messages.length > 200) conv.messages.splice(0, conv.messages.length - 200);
  await conv.save();
}

export const askCoach = route(async (req: AuthedRequest, res) => {
  const { conv, isPro, nutrition, params, message } = await prepareCoachTurn(req);
  let reply: string;
  try {
    reply = await generateAICoachReply(params);
  } catch (err) {
    console.error(err);
    throw new HttpError(502, 'REPWISE AI could not respond just now. Please try again.');
  }
  await saveTurn(conv, message, reply, nutrition, false);
  res.json({
    conversation: sanitizeConversation(toPlain<any>(conv), isPro),
    reply,
    capabilities: { nutrition: isPro },
    usedNutritionData: Boolean(nutrition),
  });
});

const STREAM_IDLE_MS = Number(process.env.COACH_STREAM_IDLE_MS) || 30_000;
const STREAM_MAX_MS = Number(process.env.COACH_STREAM_MAX_MS) || 90_000;
const MAX_REPLY_CHARS = 20_000;

/**
 * Server-Sent Events version of the coach. Events: meta (conversation id), delta (text as Gemini produces it),
 * done (saved conversation) and error. The athlete's message and whatever part of the reply arrived are saved
 * even when the reply is stopped, times out or the connection drops (marked partial).
 */
export const streamCoach = route(async (req: AuthedRequest, res) => {
  const { conv, isPro, nutrition, params, message } = await prepareCoachTurn(req);

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const send = (event: string, data: unknown) => {
    if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  send('meta', { conversationId: String(conv.id), title: conv.title });

  const abort = new AbortController();
  let clientGone = false;
  res.on('close', () => {
    if (!res.writableFinished) {
      clientGone = true;
      abort.abort();
    }
  });
  const beat = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), 15_000);
  let idle: ReturnType<typeof setTimeout> | undefined;
  let why: 'idle' | 'max' | null = null;
  const armIdle = () => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      why = 'idle';
      abort.abort();
    }, STREAM_IDLE_MS);
  };
  const maxTimer = setTimeout(() => {
    why = 'max';
    abort.abort();
  }, STREAM_MAX_MS);

  let reply = '';
  let failed: unknown = null;
  armIdle();
  try {
    for await (const ev of streamAICoachReply(params, abort.signal)) {
      armIdle();
      let piece = '';
      if (ev.type === 'text') piece = ev.text;
      else {
        // Structured output is validated before it is stored or sent; invalid blocks are dropped.
        // The macros card is only ever offered (and accepted) when real logged nutrition data was provided.
        const block = ev.kind === 'macros' && !nutrition ? null : validateBlock(ev.kind, ev.args);
        if (block) piece = blockToFence(ev.kind, block);
      }
      if (!piece) continue;
      piece = piece.slice(0, Math.max(0, MAX_REPLY_CHARS - reply.length));
      if (!piece) break;
      reply += piece;
      send('delta', { t: piece });
    }
  } catch (err) {
    failed = err;
  } finally {
    clearInterval(beat);
    clearTimeout(maxTimer);
    if (idle) clearTimeout(idle);
  }

  const interrupted = Boolean(failed) || clientGone || why !== null;
  const hasText = reply.trim().length > 0;
  try {
    if (hasText) await saveTurn(conv, message, reply.trim(), nutrition, interrupted);
  } catch (err) {
    console.error('Could not save the coach reply', err);
  }
  if (failed && !clientGone) console.error(failed);
  if (clientGone) return void res.end();

  if (!interrupted) {
    if (!hasText) {
      send('error', { code: 'empty', message: 'REPWISE AI did not return an answer. Please try again.' });
    } else {
      send('done', {
        conversation: sanitizeConversation(toPlain<any>(conv), isPro),
        capabilities: { nutrition: isPro },
        usedNutritionData: Boolean(nutrition),
      });
    }
  } else {
    send('error', {
      code: why ?? 'failed',
      message: why ? 'REPWISE AI took too long to respond.' : 'REPWISE AI could not finish this answer just now.',
      saved: hasText,
    });
  }
  res.end();
});

export const deleteConversation = route(async (req: AuthedRequest, res) => {
  const result = await ConversationModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (result.deletedCount === 0) throw new HttpError(404, 'Conversation not found.');
  res.json({ ok: true });
});
