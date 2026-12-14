import { generateStudioScriptAndScenes, regenerateStudioScene } from '../gemini.ts';
import { listExercises } from '../repository.ts';
import { HttpError, route, text } from '../utils/http.ts';

const studioFailure = (err: unknown) => {
  console.error(err);
  return new HttpError(502, 'The AI studio request failed. Please try again.');
};

export const generateScript = route(async (req, res) => {
  const topic = text(req.body?.topic, 500);
  if (!topic) throw new HttpError(400, 'Enter an exercise or topic first.');
  try {
    const result = await generateStudioScriptAndScenes({
      topic,
      targetAudience: text(req.body?.targetAudience, 40) || 'Beginner',
      targetMuscleGroup: req.body?.targetMuscleGroup || 'Quadriceps',
      durationSec: Number(req.body?.durationSec) || 30,
      category: req.body?.category || 'Exercise tutorials',
      language: text(req.body?.language, 40) || 'English',
      objective: text(req.body?.objective, 1000),
      cta: text(req.body?.cta, 300) || 'Practice this movement in REPWISE.',
      catalog: await listExercises(),
    });
    res.json({ configured: true, ...result });
  } catch (err) {
    throw studioFailure(err);
  }
});

export const regenerateScene = route(async (req, res) => {
  if (!req.body?.scene) throw new HttpError(400, 'Choose a scene to regenerate.');
  try {
    res.json({
      scene: await regenerateStudioScene({
        projectTitle: text(req.body?.projectTitle, 160) || 'REPWISE Short',
        scene: req.body.scene,
        instruction: text(req.body?.instruction, 500),
      }),
    });
  } catch (err) {
    throw studioFailure(err);
  }
});
