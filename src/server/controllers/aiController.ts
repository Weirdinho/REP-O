import crypto from 'node:crypto';
import type { AuthedRequest } from '../auth.ts';
import { generateAICoachReply, generateAIWorkoutPlan, isGeminiConfigured } from '../gemini.ts';
import { ConversationModel, UserModel, toPlain } from '../models/index.ts';
import { listExercises, listUserConversations, listUserSessions, personalRecordsFrom } from '../repository.ts';
import { HttpError, route, text } from '../utils/http.ts';
import { buildCoachNutritionContext } from './nutritionController.ts';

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

const notAvailable = (feature: string) =>
  new HttpError(503, `${feature} is not available yet. Please check back later.`, { configured: false });

export const generateWorkoutPlan = route(async (req: AuthedRequest, res) => {
  if (!isGeminiConfigured()) {
    throw new HttpError(503, 'AI plan generation is not available yet. Use "Build Split Routine" instead.', {
      configured: false,
    });
  }
  const user = req.authUser!;
  const settings = {
    split: req.body?.split || 'Upper/Lower',
    goal: req.body?.goal || user.profile.goal,
    experience: req.body?.experience || user.profile.experience,
    location: req.body?.location || user.profile.location,
    durationMin: Number(req.body?.durationMin) || user.profile.sessionDurationMin,
  };
  let generated;
  try {
    generated = await generateAIWorkoutPlan({
      ...settings,
      availableEquipment: req.body?.availableEquipment || user.profile.availableEquipment,
      targetMuscles: req.body?.targetMuscles || user.profile.targetMuscles,
      daysPerWeek: Number(req.body?.daysPerWeek) || user.profile.daysPerWeek,
      catalog: await listExercises(),
    });
  } catch (err) {
    console.error(err);
    throw new HttpError(502, 'The AI planner could not create a routine just now. Please try again.');
  }
  if (generated.exercises.length === 0) {
    throw new HttpError(502, 'The AI planner returned no usable exercises. Please try again.');
  }
  res.json({ configured: true, planDraft: { ...generated, ...settings, source: 'ai' } });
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

export const askCoach = route(async (req: AuthedRequest, res) => {
  if (!isGeminiConfigured()) throw notAvailable('REPWISE AI Coach');

  const user = req.authUser!;
  const message = text(req.body?.message, 4000);
  if (!message) throw new HttpError(400, 'Message cannot be empty.');

  // Load the conversation and training history together instead of one after the other.
  const [existing, sessions] = await Promise.all([
    ConversationModel.findOne({ _id: text(req.body?.conversationId, 80), userId: user.id }),
    listUserSessions(user.id),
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

  let reply: string;
  try {
    reply = await generateAICoachReply({
      user,
      sessions,
      prs: personalRecordsFrom(sessions),
      history: priorMessages.map((m: any) => ({ role: m.role, content: m.content })),
      message,
      nutrition,
      isPro,
      library: libraryDigest(await listExercises()),
    });
  } catch (err) {
    console.error(err);
    throw new HttpError(502, 'REPWISE AI could not respond just now. Please try again.');
  }

  const createdAt = new Date().toISOString();
  conv.messages.push(
    { id: `msg-${crypto.randomUUID()}`, role: 'user', content: message, createdAt },
    { id: `msg-${crypto.randomUUID()}`, role: 'assistant', content: reply, createdAt, nutrition: Boolean(nutrition) },
  );
  // Keep long threads well within MongoDB's document size limit.
  if (conv.messages.length > 200) conv.messages.splice(0, conv.messages.length - 200);
  await conv.save();
  res.json({
    conversation: sanitizeConversation(toPlain<any>(conv), isPro),
    reply,
    capabilities: { nutrition: isPro },
    usedNutritionData: Boolean(nutrition),
  });
});

export const deleteConversation = route(async (req: AuthedRequest, res) => {
  const result = await ConversationModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (result.deletedCount === 0) throw new HttpError(404, 'Conversation not found.');
  res.json({ ok: true });
});
