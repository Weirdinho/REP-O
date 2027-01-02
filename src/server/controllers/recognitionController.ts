import type { AuthedRequest } from '../auth.ts';
import { isGeminiConfigured } from '../gemini.ts';
import { MAX_BASE64_CHARS, recogniseMeal, recognisePackage, refundAllowance, takeAllowance } from '../services/recognition.ts';
import { withinAiCeiling } from '../services/aiCeiling.ts';
import { cleanImage } from '../utils/cleanImage.ts';
import { HttpError, route } from '../utils/http.ts';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * POST /api/food/recognize { mode: 'package' | 'meal', image: <base64, no data: prefix> }
 * The photo is analysed in memory and discarded. Only the extracted text is cached (by hash), never the image.
 */
export const recognizeFood = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { mode, image } = req.body ?? {};
  if (mode !== 'package' && mode !== 'meal') throw new HttpError(400, 'Choose whether this is a package or a meal.');
  if (typeof image !== 'string' || image.length < 100) throw new HttpError(400, 'No photo was received. Please try again.');
  if (image.length > MAX_BASE64_CHARS) throw new HttpError(413, 'That photo is too large. Try again, the app will shrink it automatically.');
  if (!/^[A-Za-z0-9+/=]+$/.test(image)) throw new HttpError(400, 'That photo could not be read. Please send a JPEG, PNG or WebP image.');
  // Only the picture itself goes on to Google: not where it was taken, nor anything else that was put into the file.
  const clean = cleanImage(Buffer.from(image, 'base64'));
  if (!clean) throw new HttpError(415, 'That photo could not be read. Please use a JPEG, PNG or WebP photo.');
  if (!isGeminiConfigured()) {
    throw new HttpError(503, 'Photo recognition is not available right now. You can search for the food or enter it by hand.', { code: 'RECOGNITION_UNAVAILABLE' });
  }

  const allowance = await takeAllowance(user.id, user.planTier === 'pro', today());
  if (!allowance.ok) {
    const free = user.planTier !== 'pro';
    throw new HttpError(429, `You have used today's ${allowance.limit} photos. Search for the food or enter it by hand, or try again tomorrow.`, {
      code: 'RECOGNITION_LIMIT', limit: allowance.limit, ...(free ? { upgradeRequired: true, gate: 'food_photos' } : {}),
    });
  }
  const photo = clean.data.toString('base64');
  try {
    await withinAiCeiling(req);
    const out = mode === 'package' ? await recognisePackage(photo, clean.type) : await recogniseMeal(photo, clean.type);
    // A repeat of the same photo cost nothing, so it does not use the allowance.
    if (out.fromCache) await refundAllowance(user.id, today());
    res.json({ ...out.result, cached: out.fromCache, allowance: { used: Math.max(0, allowance.used - (out.fromCache ? 1 : 0)), limit: allowance.limit } });
  } catch (err) {
    await refundAllowance(user.id, today());
    if (err instanceof HttpError) throw err;
    console.error('[recognize] failed:', err instanceof Error ? err.message : 'unknown');
    throw new HttpError(502, 'We could not analyse that photo. Check your connection and try again, or search for the food instead.', { code: 'RECOGNITION_FAILED' });
  }
});
