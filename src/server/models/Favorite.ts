import mongoose from 'mongoose';
import { expiresAtField } from './shared.ts';

const favoriteSchema = new mongoose.Schema(
  {
    userId: { type: String, ref: 'User', required: true },
    videoId: { type: String, ref: 'ContentVideo', required: true },
    expiresAt: expiresAtField,
  },
  { timestamps: true, versionKey: false },
);

favoriteSchema.index({ userId: 1, videoId: 1 }, { unique: true });

export const FavoriteModel = mongoose.model('Favorite', favoriteSchema);
