import mongoose from 'mongoose';
import { expiresAtField, idField } from './shared.ts';

const measurement = (min: number, max: number) => ({ type: Number, min, max });

const bodyMeasurementSchema = new mongoose.Schema(
  {
    _id: idField('m'),
    userId: { type: String, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    weightKg: { type: Number, required: true, min: 25, max: 350 },
    chestCm: measurement(30, 300),
    waistCm: measurement(30, 300),
    armCm: measurement(10, 100),
    thighCm: measurement(20, 150),
    bodyFatPct: measurement(2, 75),
    expiresAt: expiresAtField,
  },
  { versionKey: false },
);

// One entry per athlete per day; logging again on the same day updates it.
bodyMeasurementSchema.index({ userId: 1, date: 1 }, { unique: true });

export const BodyMeasurementModel = mongoose.model('BodyMeasurement', bodyMeasurementSchema);
