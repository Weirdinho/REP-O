import type { User } from '../../types/repwise.ts';
import { UserModel } from '../models/index.ts';

export const today = () => new Date().toISOString().slice(0, 10);

export const sampleExpiry = async (user: User) =>
  user.isSample ? (await UserModel.findById(user.id).lean())?.expiresAt : undefined;
