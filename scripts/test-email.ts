/** Sends one test email with the settings in .env: npm run test:email -- you@example.com */
import 'dotenv/config';
import { isEmailConfigured, sendEmail } from '../src/server/services/email.ts';

const to = process.argv[2];
if (!to) {
  console.error('Usage: npm run test:email -- you@example.com');
  process.exit(1);
}
if (!isEmailConfigured()) {
  console.error('Email is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS (and EMAIL_FROM) in .env.');
  process.exit(1);
}
try {
  await sendEmail(to, 'REPWISE test email', 'If you can read this, REPWISE email sending works.');
  console.log(`Sent. Check the inbox (and spam folder) of ${to}.`);
} catch (err) {
  console.error('Sending failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
