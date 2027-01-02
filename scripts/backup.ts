/**
 * Backups of the REPWISE database. Run it on a computer you trust, not on a shared one.
 *
 *   node scripts/backup.ts key                                   makes a key. Keep it in a password manager: without it no backup can be opened
 *   node scripts/backup.ts make <folder>                         writes an encrypted copy, checks it, removes copies past their time (7 days, 4 weeks)
 *   node scripts/backup.ts check <file>                          reads a copy to the end without changing anything
 *   node scripts/backup.ts restore <file> [--deletions-from-live]  puts a copy into the EMPTY database named by RESTORE_MONGODB_URI
 *
 * MONGODB_URI (read only), BACKUP_KEY and RESTORE_MONGODB_URI come from .env or the environment, never from the command line, where others could see them.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { getMongoUri } from '../src/server/config.ts';
import { checkBackup, expired, keyFrom, nameFor, restoreBackup, writeBackup } from '../src/server/services/backup.ts';

const [what, where, ...more] = process.argv.slice(2);
/** The same choice of database as the server makes (src/server/db.ts). */
const nameIn = (uri: string) => { const n = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri)?.[1] ?? ''; return n && n !== 'test' ? n : ''; };
async function open(uri: string, name: string) {
  const c = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 15_000 });
  await c.connect();
  return { db: c.db(name), close: () => c.close() };
}
const live = () => { const uri = getMongoUri(); if (!uri) throw new Error('MONGODB_URI is not set.'); return open(uri, process.env.MONGODB_DB?.trim() || nameIn(uri) || 'repwise'); };
const list = (c: Record<string, number>) => Object.entries(c).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ');

async function main() {
  if (what === 'key') return console.log(crypto.randomBytes(32).toString('base64'));
  if (!where) throw new Error('What to do? See the top of scripts/backup.ts.');
  const key = keyFrom(process.env.BACKUP_KEY);
  if (what === 'make') {
    fs.mkdirSync(where, { recursive: true });
    const { db, close } = await live(), file = path.join(where, nameFor());
    try { await writeBackup(db, file, key); } finally { await close(); }
    const c = await checkBackup(file, key);
    console.log(`Written and checked: ${file} (${Math.round(fs.statSync(file).size / 1024)} kB, ${c.documents} documents).\n${list(c.collections)}`);
    for (const old of expired(fs.readdirSync(where))) { fs.unlinkSync(path.join(where, old)); console.log(`Past its time, removed: ${old}`); }
  } else if (what === 'check') {
    const c = await checkBackup(where, key);
    console.log(`Complete and unchanged, from ${c.at}: ${c.documents} documents.\n${list(c.collections)}`);
  } else if (what === 'restore') {
    const uri = process.env.RESTORE_MONGODB_URI?.trim() ?? '', name = nameIn(uri);
    if (!name) throw new Error('Set RESTORE_MONGODB_URI to the new, empty database, with its name at the end (…mongodb.net/repwise_restored).');
    let gone = new Set<string>();
    if (more.includes('--deletions-from-live')) { const l = await live(); gone = new Set((await l.db.collection('accountdeletions').find({ subjectHash: { $type: 'string' } }).toArray()).map((d) => String(d.subjectHash))); await l.close(); }
    const { db, close } = await open(uri, name);
    try {
      const r = await restoreBackup(where, key, db, gone);
      console.log(`Restored ${r.documents} documents from ${r.at} into "${name}".${r.forgotten ? ` ${r.forgotten} accounts were deleted since; the server deletes them again when it starts.` : ''}\n${list(r.collections)}`);
    } finally { await close(); }
  } else throw new Error(`"${what}" is not one of key, make, check, restore.`);
}
main().then(() => process.exit(0), (err: Error) => { console.error(String(err?.message ?? err).replace(/\/\/[^@/\s]+@/g, '//***@')); process.exit(1); });
