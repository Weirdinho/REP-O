import { Router } from 'express';
import {
  acknowledgeCelebrations, addFriend, listCelebrations, createChallenge, getBadges, getGamification, getRecommended, getXpHistory, getChallenge, getLeaderboard, getLeaderboardProfile, getMyBadges,
  inviteFriend, join, joinByCode, leave, listChallenges, listFriends, removeFriend, saveLeaderboardProfile,
} from '../controllers/communityController.ts';
import {
  deleteNotification, getNotificationPrefs, getUnreadCount, listNotifications, markAllRead, markRead,
  getPushStatus, registerPushDevice, removePushDevice, saveNotificationPrefs, streamNotifications,
} from '../controllers/notificationController.ts';
import { mobilityCatalogue, mobilityFinish, mobilityList, mobilityManual, mobilityStart, stepsConsent, stepsGoal, stepsStatus, stepsSummary, stepsSync } from '../controllers/mobilityController.ts';
import { answerDuel, createMyDuel, getMyDuel, listMyDuels } from '../controllers/duelController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const notificationsRouter = Router();
notificationsRouter.use(requireUser);
notificationsRouter.get('/', listNotifications);
notificationsRouter.get('/unread-count', getUnreadCount);
notificationsRouter.get('/preferences', getNotificationPrefs);
notificationsRouter.put('/preferences', saveNotificationPrefs);
notificationsRouter.get('/stream', streamNotifications);
notificationsRouter.get('/push-status', getPushStatus);
notificationsRouter.post('/devices', rateLimit(30, 60 * 60_000), registerPushDevice);
notificationsRouter.delete('/devices', removePushDevice);
notificationsRouter.post('/read-all', markAllRead);
notificationsRouter.post('/:id/read', markRead);
notificationsRouter.delete('/:id', deleteNotification);

export const challengesRouter = Router();
challengesRouter.use(requireUser);
challengesRouter.get('/', listChallenges);
challengesRouter.post('/', requirePro('Custom challenges'), createChallenge);
challengesRouter.get('/recommended', getRecommended);
challengesRouter.post('/join-by-code', joinByCode);
challengesRouter.get('/:id', getChallenge);
challengesRouter.post('/:id/join', join);
challengesRouter.post('/:id/leave', leave);
challengesRouter.post('/:id/invite', inviteFriend);

export const badgesRouter = Router();
badgesRouter.use(requireUser);
badgesRouter.get('/', getBadges);
badgesRouter.get('/mine', getMyBadges);

export const leaderboardRouter = Router();
leaderboardRouter.use(requireUser);
leaderboardRouter.get('/', getLeaderboard);
leaderboardRouter.get('/profile', getLeaderboardProfile);
leaderboardRouter.put('/profile', saveLeaderboardProfile);
leaderboardRouter.get('/friends', listFriends);
leaderboardRouter.post('/friends', addFriend);
leaderboardRouter.delete('/friends/:handle', removeFriend);

export const gamificationRouter = Router();
gamificationRouter.use(requireUser);
gamificationRouter.get('/summary', getGamification);
gamificationRouter.get('/xp', getXpHistory);
gamificationRouter.get('/celebrations', listCelebrations);
gamificationRouter.post('/celebrations/seen', acknowledgeCelebrations);

/** Friend challenges. Scores are computed on the server from saved workouts; no endpoint accepts a score. */
export const duelsRouter = Router();
duelsRouter.use(requireUser);
duelsRouter.get('/', listMyDuels);
duelsRouter.post('/', rateLimit(30, 60 * 60_000), createMyDuel);
duelsRouter.get('/:id', getMyDuel);
duelsRouter.post('/:id/accept', answerDuel('accept'));
duelsRouter.post('/:id/decline', answerDuel('decline'));
duelsRouter.post('/:id/cancel', answerDuel('cancel'));

/** Mobility sessions: timed ones are verified against the server clock; typed-in ones are history only. */
export const mobilityRouter = Router();
mobilityRouter.use(requireUser);
mobilityRouter.get('/', mobilityCatalogue);
mobilityRouter.get('/sessions', mobilityList);
mobilityRouter.post('/start', rateLimit(60, 60 * 60_000), mobilityStart);
mobilityRouter.post('/:id/finish', rateLimit(60, 60 * 60_000), mobilityFinish);
mobilityRouter.post('/manual', rateLimit(30, 60 * 60_000), mobilityManual);

/** Step data from the phone's health platform. Requires consent; nothing typed by hand is accepted. */
export const stepsRouter = Router();
stepsRouter.use(requireUser);
stepsRouter.get('/', stepsStatus);
stepsRouter.get('/summary', stepsSummary);
stepsRouter.put('/goal', rateLimit(60, 60 * 60_000), stepsGoal);
stepsRouter.post('/consent', rateLimit(20, 60 * 60_000), stepsConsent);
stepsRouter.post('/sync', rateLimit(60, 60 * 60_000), stepsSync);
