import mongoose from 'mongoose';

/** The answer to a request that changed something, kept for a day so that the same request sent again gets the same answer. */
const schema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, ref: 'User', required: true, index: true },
    /** Hash of method, address and body: a key belongs to one request. */
    print: { type: String, required: true },
    state: { type: String, enum: ['running', 'done'], required: true },
    startedAt: { type: Date, required: true },
    status: Number,
    body: String,
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false },
);

export const IdempotencyKeyModel = mongoose.model('IdempotencyKey', schema);
