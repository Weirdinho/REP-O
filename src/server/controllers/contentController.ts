import type { AuthedRequest } from '../auth.ts';
import { ContentVideoModel, FavoriteModel, UserModel } from '../models/index.ts';
import { listContentVideos, serializeVideo } from '../repository.ts';
import { HttpError, route } from '../utils/http.ts';

const favoriteIdsFor = async (userId: string) =>
  (await FavoriteModel.find({ userId }).lean()).map((f) => f.videoId);

/** Increments one of a video's real engagement counters. */
export const recordEngagement = (field: 'views' | 'completions' | 'clicks') =>
  route(async (req, res) => {
    const video = await ContentVideoModel.findByIdAndUpdate(
      String(req.params.id),
      { $inc: { [field]: 1 } },
      { returnDocument: 'after' },
    );
    if (!video) throw new HttpError(404, 'Content item not found.');
    res.json({ video: serializeVideo(video) });
  });

export const getContent = route(async (req: AuthedRequest, res) => {
  const [videos, favoriteIds] = await Promise.all([
    listContentVideos(),
    req.authUser ? favoriteIdsFor(req.authUser.id) : [],
  ]);
  res.json({ videos, favoriteIds });
});

export const toggleFavorite = route(async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const videoId = String(req.params.id);
  if (!(await ContentVideoModel.exists({ _id: videoId }))) throw new HttpError(404, 'Content item not found.');

  const removed = await FavoriteModel.deleteOne({ userId, videoId });
  if (removed.deletedCount === 0) {
    const expiresAt = req.authUser!.isSample ? (await UserModel.findById(userId).lean())?.expiresAt : undefined;
    await FavoriteModel.updateOne({ userId, videoId }, { $setOnInsert: { expiresAt } }, { upsert: true });
  }
  // "likes" counts real saves (sample sessions excluded).
  if (!req.authUser!.isSample) {
    await ContentVideoModel.updateOne(
      { _id: videoId },
      { $set: { likes: await FavoriteModel.countDocuments({ videoId, expiresAt: null }) } },
    );
  }
  res.json({ favoriteIds: await favoriteIdsFor(userId) });
});
