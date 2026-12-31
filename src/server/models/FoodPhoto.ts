import mongoose from 'mongoose';

/**
 * Result of a photo recognition, keyed by a hash of the image bytes so the same photo is never paid for twice.
 * Holds the extracted text/numbers only, never the image, and no user reference. Expires after a day.
 */
const recognitionCacheSchema = new mongoose.Schema(
  {
    _id: { type: String }, // sha256 of mode + image bytes
    result: { type: mongoose.Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now, expires: 86_400 },
  },
  { versionKey: false },
);
export const RecognitionCacheModel = mongoose.model('RecognitionCache', recognitionCacheSchema);

/** Photo recognitions used per person per day (cost control). */
const recognitionUsageSchema = new mongoose.Schema(
  {
    _id: { type: String }, // `${userId}:${YYYY-MM-DD}`
    userId: { type: String, required: true, index: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, expires: 0 },
  },
  { versionKey: false },
);
export const RecognitionUsageModel = mongoose.model('RecognitionUsage', recognitionUsageSchema);
