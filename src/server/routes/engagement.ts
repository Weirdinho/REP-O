import { Router } from 'express';
import {
  acknowledgeCelebrations, addFriend, listCelebrations, createChallenge, getBadges, getGamification, getRecommended, getXpHistory, getChallenge, getLeaderboard, getLeaderboardProfile, getMyBadges,
  inviteFriend, join, joinByCode, leave, listChallenges, listFriends, removeFriend, saveLeaderboardProfile,
} from '../controllers/communityController.ts';
import {
  deleteNotification, getNotificationPrefs, getUnreadCount, listNotifications, markAllRead, markRead,
  getPushStatus, registerPushDevice, removePushDevice, saveNotificationPrefs, streamNotifications,
} from '../controllers/notificationController.ts';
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
