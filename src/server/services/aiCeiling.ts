import type { Request } from 'express';
import { counter } from '../middleware/rateLimit.ts';
import { HttpError } from '../utils/http.ts';
import { logSecurity } from '../utils/log.ts';

/**
 * The most all people together may ask Google in a day, so that nobody (and no mistake) can run up an unlimited bill. AI_REQUESTS_PER_DAY changes it.
 * Counted after the personal limits, so somebody who is over theirs does not use it up for others.
 */
const everybody = counter('ai-everybody', Math.max(1, Number(process.env.AI_REQUESTS_PER_DAY) || 5000), 86_400_000);
export async function withinAiCeiling(req: Request): Promise<void> {
  if (!(await everybody.hit('all')).over) return;
  logSecurity('ai-ceiling', req);
  throw new HttpError(503, 'REPWISE AI is very busy today. Everything else works as usual. Please try again tomorrow.', { code: 'AI_BUSY' });
}
