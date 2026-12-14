import { subSchema } from './shared.ts';

export const sceneSchema = subSchema({
  sceneNumber: { type: Number, required: true },
  narration: { type: String, default: '' },
  onScreenText: { type: String, default: '' },
  poseLabel: { type: String, default: '' },
  exerciseId: { type: String, ref: 'Exercise' },
  animationInstructions: { type: String, default: '' },
  durationSec: { type: Number, min: 1, max: 60, default: 6 },
  transition: { type: String, enum: ['Cut', 'Crossfade', 'Slide Up', 'Zoom In'], default: 'Cut' },
  captionTiming: { type: String, default: '' },
});
