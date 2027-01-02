/**
 * Transactional email. Two ways to send, chosen by what is set in .env:
 *  - SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS): works with a Gmail app password, no domain needed.
 *  - Resend (RESEND_API_KEY, EMAIL_FROM): needs a verified domain.
 * SMTP wins when both are set.
 */
import { lookup } from 'node:dns/promises';
import type { Request } from 'express';
import nodemailer from 'nodemailer';
import { config, isProduction } from '../config.ts';
import { HttpError } from '../utils/http.ts';
import { logError } from '../utils/log.ts';

const smtpConfigured = () => Boolean(config.smtpHost && config.smtpUser && config.smtpPass);

export function isEmailConfigured(): boolean {
  const ready = smtpConfigured() || Boolean(config.resendApiKey && config.emailFrom);
  // Emailed links must come from APP_URL in production, never from a request header.
  return ready && Boolean(config.appUrl || !isProduction);
}

/** What to fix goes into the server log. The person only learns that it did not work: how the server is set up is not for visitors. */
export function emailFailure(err: unknown, req?: Request): HttpError {
  const code = (err as { code?: string })?.code ?? '';
  logError(err, req);
  if (code === 'EAUTH') console.error('[email] The email server rejected the login. Check SMTP_USER and SMTP_PASS (Gmail needs an App Password, with no spaces).');
  else if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS'].includes(code)) console.error('[email] The email server could not be reached. Check SMTP_HOST and SMTP_PORT.');
  return new HttpError(502, 'The email could not be sent right now. Please try again later.');
}

export async function sendEmail(to: string, subject: string, body: string, headers?: Record<string, string>): Promise<void> {
  if (smtpConfigured()) {
    // Resolve the host with the operating system's resolver (the one browsers use). Nodemailer's own DNS
    // queries can time out on networks where the OS resolver works fine.
    let host = config.smtpHost;
    try {
      host = (await lookup(config.smtpHost, { family: 4 })).address;
    } catch {
      // keep the name and let nodemailer try
    }
    const transport = nodemailer.createTransport({
      host,
      port: config.smtpPort,
      tls: { servername: config.smtpHost },
      secure: config.smtpPort === 465,
      auth: { user: config.smtpUser, pass: config.smtpPass },
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    });
    await transport.sendMail({ from: config.emailFrom, to, subject, text: body, ...(headers ? { headers } : {}) });
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text: body, ...(headers ? { headers } : {}) }),
  });
  if (!res.ok) throw new Error(`Email delivery failed (${res.status}): ${await res.text()}`);
}
