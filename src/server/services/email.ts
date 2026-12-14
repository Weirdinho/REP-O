/** Transactional email through Resend's REST API (no SDK required). */
import { config, isProduction } from '../config.ts';

export function isEmailConfigured(): boolean {
  // Emailed links must come from APP_URL in production, never from a request header.
  return Boolean(config.resendApiKey && config.emailFrom && (config.appUrl || !isProduction));
}

export async function sendEmail(to: string, subject: string, body: string): Promise<void> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text: body }),
  });
  if (!res.ok) throw new Error(`Email delivery failed (${res.status}): ${await res.text()}`);
}
