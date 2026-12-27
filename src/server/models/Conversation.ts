import mongoose from 'mongoose';
import { expiresAtField, idField, subSchema } from './shared.ts';

const conversationSchema = new mongoose.Schema(
  {
    _id: idField('conv'),
    userId: { type: String, ref: 'User', required: true },
    title: { type: String, required: true, maxlength: 80 },
    messages: [
      subSchema({
        id: String,
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: { type: String, required: true },
        createdAt: String,
        // True when a Pro-only nutrition digest was used to produce this message.
        nutrition: Boolean,
        // True when the reply was cut short (stopped, timed out or the connection dropped).
        partial: Boolean,
      }),
    ],
    expiresAt: expiresAtField,
  },
  { timestamps: { createdAt: false, updatedAt: true }, versionKey: false },
);

conversationSchema.index({ userId: 1, updatedAt: -1 });

export const ConversationModel = mongoose.model('AIConversation', conversationSchema);
