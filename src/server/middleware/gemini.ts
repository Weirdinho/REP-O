import type { NextFunction, Request, Response } from 'express';
import { isGeminiConfigured } from '../gemini.ts';
import { HttpError } from '../utils/http.ts';

/** The studio needs Gemini; say so before doing any work. */
export function requireGemini(_req: Request, _res: Response, next: NextFunction): void {
  next(
    isGeminiConfigured()
      ? undefined
      : new HttpError(
          503,
          'Gemini AI is not connected. Add GEMINI_API_KEY to the server environment, or author scenes manually in the editor.',
          { configured: false },
        ),
  );
}
