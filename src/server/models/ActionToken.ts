import mongoose from 'mongoose';

const actionTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, ref: 'User', required: true },
    type: { type: String, enum: ['reset', 'verify', 'app', 'delete'], required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    /** App sign-in only: hash of a secret that never left the app which asked for it (as in PKCE). */
    challenge: { type: String },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

actionTokenSchema.index({ userId: 1, type: 1 }, { unique: true });

export const ActionTokenModel = mongoose.model('ActionToken', actionTokenSchema);
