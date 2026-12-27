import mongoose from 'mongoose';
import { idField } from './shared.ts';

/**
 * Tracks an account deletion so it can be resumed if the server stops half-way, and keeps a minimal
 * audit trail afterwards. Once completed the opaque user id is removed and only a one-way hash,
 * timing and per-collection counts remain; the record itself expires after 180 days.
 */
const accountDeletionSchema = new mongoose.Schema(
  {
    _id: idField('del'),
    userId: { type: String },
    subjectHash: { type: String },
    status: { type: String, enum: ['processing', 'completed'], default: 'processing' },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date },
    counts: { type: mongoose.Schema.Types.Mixed, default: {} },
    expiresAt: { type: Date, expires: 0 },
  },
  { versionKey: false },
);
accountDeletionSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { userId: { $type: 'string' } } });
accountDeletionSchema.index({ status: 1 });

export const AccountDeletionModel = mongoose.model('AccountDeletion', accountDeletionSchema);
