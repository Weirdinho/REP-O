// Fails when something that looks like a secret is in Git or in the built website. Names the file and the kind, never the value.
// Usage: node scripts/check-secrets.mjs   (after "npm run build" it looks at dist as well)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const KINDS = [
  ['database address with a password', /mongodb(?:\+srv)?:\/\/(?!USER:PASSWORD@)[^\s:/@'"`<>$]+:[^\s@'"`<>$]{4,}@/],
  ['Google API key', /\bAIza[\w-]{35}\b/], ['Google OAuth secret', /\bGOCSPX-[\w-]{20,}/],
  ['Stripe or Paystack secret key', /\b[sr]k_(?:live|test)_[A-Za-z0-9]{20,}/], ['webhook secret', /\bwhsec_[A-Za-z0-9+/]{24,}/],
  ['Resend key', /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}/], ['AWS key', /\bAKIA[0-9A-Z]{16}\b/], ['Anthropic or OpenAI key', /\bsk-(?:ant-|proj-)?[\w-]{32,}/],
  ['RevenueCat secret key', /\bsk_[A-Za-z]{28,}\b/], ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['signed session', /\beyJ[\w-]{15,}\.eyJ[\w-]{20,}\.[\w-]{40,}/],
];
/** Files that have no place in the repository at all. */
const FORBIDDEN = /(^|\/)(\.env(\.(?!example$)[\w.]+)?|.*\.(pem|p8|p12|pfx|jks|keystore|mobileprovision|rwb|sqlite|db)|google-services\.json|GoogleService-Info\.plist|credentials\.json|id_rsa.*)$/i;
/** Names of server settings. Their presence in the website would mean that server code, or a value, was built into it. */
const SERVER_ONLY = /MONGODB_URI|JWT_SECRET|ADMIN_PASSCODE|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|PAYSTACK_SECRET_KEY|SMTP_PASS|RESEND_API_KEY|GEMINI_API_KEY|GOOGLE_CLIENT_SECRET|REVENUECAT_(WEBHOOK_SECRET|SECRET_API_KEY)|BACKUP_KEY/;

const found = [];
const look = (file, text, more = []) => { for (const [kind, re] of [...KINDS, ...more]) if (re.test(text)) found.push(`${file}: ${kind}`); };
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
for (const f of tracked) {
  if (FORBIDDEN.test(f)) found.push(`${f}: this kind of file must not be in Git`);
  if (/\.(png|jpe?g|webp|ico|woff2?|ttf|otf|gif|mp4)$/i.test(f) || !fs.existsSync(f)) continue;
  look(f, fs.readFileSync(f, 'utf8'));
}
let built = 0;
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { built += 1; if (e.name.endsWith('.map')) found.push(`${p}: a source map shows the original code to visitors`); else if (/\.(js|css|html|json|webmanifest|txt)$/.test(e.name)) look(p, fs.readFileSync(p, 'utf8'), [['name of a server setting', SERVER_ONLY]]); } } };
if (fs.existsSync('dist')) walk('dist');
for (const f of found) console.log(`FOUND ${f}`);
console.log(`${tracked.length} files in Git and ${built} built files looked at, ${found.length} problem(s).`);
process.exit(found.length ? 1 : 0);
