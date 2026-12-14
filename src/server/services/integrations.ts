import { config } from '../config.ts';
import { isGeminiConfigured } from '../gemini.ts';
import { isEmailConfigured } from './email.ts';
import { isGoogleConfigured } from './google.ts';
import type { PlatformSettings } from '../../types/repwise.ts';

/** Booleans only: secrets themselves never leave the server. */
export function getPlatformIntegrations(): PlatformSettings['integrations'] {
  return {
    geminiConfigured: isGeminiConfigured(),
    stripeConfigured: Boolean(config.stripeSecretKey),
    paystackConfigured: Boolean(config.paystackSecretKey),
    // Voice synthesis and MP4 rendering are not implemented, so they are never reported as live.
    ttsConfigured: false,
    videoRendererConfigured: false,
    googleAuthConfigured: isGoogleConfigured(),
    emailConfigured: isEmailConfigured(),
    databaseMode: 'mongodb',
  };
}
