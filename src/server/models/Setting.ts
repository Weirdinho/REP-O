import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema(
  { _id: { type: String }, value: { type: mongoose.Schema.Types.Mixed, required: true } },
  { versionKey: false },
);

export const SettingModel = mongoose.model('Setting', settingSchema);
