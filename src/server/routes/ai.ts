/** Athlete-facing AI endpoints (server-side Gemini). */
import crypto from 'node:crypto';
import { Router } from 'express';
import { requireUser, type AuthedRequest } from '../auth.ts';
import { generateAICoachReply, generateAIWorkoutPlan, isGeminiConfigured } from '../gemini.ts';
import { HttpError, rateLimit, route, text } from '../http.ts';
import { ConversationModel, UserModel, toPlain } from '../models/index.ts';
import { listExercises, listUserConversations, listUserSessions, personalRecordsFrom } from '../repository.ts';

export const aiRouter = Router();

// Each call costs money, so usage is capped per signed-in athlete.
const aiLimit = rateLimit(30, 60 * 60_000, (req) => (req as AuthedRequest).authUser?.id ?? '');

// A second cap per network, so creating many accounts or sample profiles does not lift it.
const aiNetworkLimit = rateLimit(90, 60 * 60_000);

const notAvailable = (feature: string) =>
  new HttpError(503, `${feature} is not available yet. Please check back later.`, { configured: false });

aiRouter.post(
  '/workout-plan',
  requireUser,
  aiNetworkLimit,
  aiLimit,
  route(async (req: AuthedRequest, res) => {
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
  })
);

aiRouter.get(
  '/conversations',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    res.json({
      configured: isGeminiConfigured(),
      conversations: await listUserConversations(req.authUser!.id),
    });
  })
);

aiRouter.post(
  '/coach',
  requireUser,
  aiNetworkLimit,
  aiLimit,
  route(async (req: AuthedRequest, res) => {
    if (!isGeminiConfigured()) throw notAvailable('REPWISE AI Coach');

    const user = req.authUser!;
    const message = text(req.body?.message, 4000);
    if (!message) throw new HttpError(400, 'Message cannot be empty.');

    const conv =
      (await ConversationModel.findOne({ _id: text(req.body?.conversationId, 80), userId: user.id })) ??
      new ConversationModel({
        userId: user.id,
        title: message.slice(0, 46),
        expiresAt: user.isSample ? (await UserModel.findById(user.id).lean())?.expiresAt : undefined,
      });

    const sessions = await listUserSessions(user.id);
    let reply: string;
    try {
      reply = await generateAICoachReply({
        user,
        sessions,
        prs: personalRecordsFrom(sessions),
        history: conv.messages.map((m: any) => ({ role: m.role, content: m.content })),
        message,
      });
    } catch (err) {
      console.error(err);
      throw new HttpError(502, 'REPWISE AI could not respond just now. Please try again.');
    }

    const createdAt = new Date().toISOString();
    conv.messages.push(
      { id: `msg-${crypto.randomUUID()}`, role: 'user', content: message, createdAt },
      { id: `msg-${crypto.randomUUID()}`, role: 'assistant', content: reply, createdAt }
    );
    // Keep long threads well within MongoDB's document size limit.
    if (conv.messages.length > 200) conv.messages.splice(0, conv.messages.length - 200);
    await conv.save();
    res.json({ conversation: toPlain(conv), reply });
  })
);

aiRouter.delete(
  '/conversations/:id',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const result = await ConversationModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
    if (result.deletedCount === 0) throw new HttpError(404, 'Conversation not found.');
    res.json({ ok: true });
  })
);
