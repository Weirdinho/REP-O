/**
 * Encrypted copies of the whole database, and bringing one back. Used by scripts/backup.ts; the server itself never runs this.
 *
 * A file is: "RWB1", 12 random bytes, the contents (lines that begin with H for the head, C for a collection, D for a
 * document or E for the count at the end; compressed, AES-256-GCM), 16 bytes that prove nothing was
 * changed. Without the key it is noise. Nothing unencrypted is ever written to disk.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import type { mongo } from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;
const MAGIC = Buffer.from('RWB1'), IV = 12, TAG = 16;
/** Kept for minutes or days and worth nothing later. Ended sessions are kept: without them a copied session would work again. */
const SKIP = new Set(['ratelimits', 'idempotencykeys', 'recognitioncaches']);
export const EXTENSION = '.rwb';

export function keyFrom(text: string | undefined): Buffer {
  const key = Buffer.from((text ?? '').trim(), 'base64');
  if (key.length !== 32) throw new Error('BACKUP_KEY has to be 32 random bytes in base64. Make one with: node scripts/backup.ts key');
  return key;
}

export interface Contents { collections: Record<string, number>; documents: number; at: string }

/** Writes `file`. Under a temporary name until it is complete, so a run that was cut off never looks like a backup. */
export async function writeBackup(db: mongo.Db, file: string, key: Buffer): Promise<Contents> {
  const at = new Date().toISOString(), collections: Record<string, number> = {};
  async function* lines() {
    yield `H${JSON.stringify({ repwise: 1, at, database: db.databaseName })}\n`;
    const names = (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.') && !SKIP.has(n)).sort();
    for (const name of names) {
      const col = db.collection(name), indexes = (await col.indexes()).filter((i) => i.name !== '_id_');
      yield `C${JSON.stringify({ name, indexes })}\n`;
      let n = 0;
      for await (const doc of col.find({}, { batchSize: 500 })) { n += 1; yield `D${EJSON.stringify(doc, { relaxed: false })}\n`; }
      collections[name] = n;
    }
    yield `E${JSON.stringify(collections)}\n`;
  }
  const iv = crypto.randomBytes(IV), cipher = crypto.createCipheriv('aes-256-gcm', key, iv), part = `${file}.part`;
  const out = fs.createWriteStream(part, { mode: 0o600, flags: 'wx' });
  out.write(Buffer.concat([MAGIC, iv]));
  const sealed = new Transform({ transform(b, _e, cb) { cb(null, cipher.update(b)); }, flush(cb) { this.push(cipher.final()); this.push(cipher.getAuthTag()); cb(); } });
  try {
    await pipeline(Readable.from(lines()), zlib.createGzip({ level: 9 }), sealed, out);
  } catch (err) { fs.unlinkSync(part); throw err; }
  fs.renameSync(part, file);
  return { collections, documents: Object.values(collections).reduce((a, b) => a + b, 0), at };
}

/** Everything in the file, decrypted line by line. Throws at the end when a single bit differs, so callers look through it once before they use it. */
async function* read(file: string, key: Buffer): AsyncGenerator<string> {
  const size = fs.statSync(file).size;
  if (size < MAGIC.length + IV + TAG) throw new Error('This is not a REPWISE backup.');
  const fd = fs.openSync(file, 'r'), head = Buffer.alloc(MAGIC.length + IV), tag = Buffer.alloc(TAG);
  fs.readSync(fd, head, 0, head.length, 0); fs.readSync(fd, tag, 0, TAG, size - TAG); fs.closeSync(fd);
  if (!head.subarray(0, 4).equals(MAGIC)) throw new Error('This is not a REPWISE backup.');
  const plain = crypto.createDecipheriv('aes-256-gcm', key, head.subarray(4)); plain.setAuthTag(tag);
  const gunzip = zlib.createGunzip();
  const done = pipeline(fs.createReadStream(file, { start: head.length, end: size - TAG - 1 }), plain, gunzip).then(() => null, (e: Error) => e);
  try {
    for await (const line of createInterface({ input: gunzip, crlfDelay: Infinity })) if (line) yield line;
  } catch { /* reported below */ }
  if (await done) throw new Error('The backup cannot be read: the key is not the right one, or the file was changed or cut off.');
}

/** Reads all of it without writing anything: the key fits, nothing was changed, and every document that was counted is there. */
export async function checkBackup(file: string, key: Buffer): Promise<Contents> {
  let at = '', current = '', end: Record<string, number> | null = null; const seen: Record<string, number> = {};
  for await (const line of read(file, key)) {
    const kind = line[0], o = JSON.parse(line.slice(1)) as any;
    if (kind === 'H') at = o.at;
    else if (kind === 'C') { current = o.name; seen[current] = 0; } else if (kind === 'D') seen[current] += 1;
    else if (kind === 'E') end = o;
  }
  if (!end || JSON.stringify(Object.entries(end).sort()) !== JSON.stringify(Object.entries(seen).sort())) throw new Error('The backup is incomplete.');
  return { collections: seen, documents: Object.values(seen).reduce((a, b) => a + b, 0), at };
}

/**
 * Puts a backup into an EMPTY database; it never writes over anything. `deleted`: hashes of accounts that were deleted since (accountdeletions.subjectHash
 * of the live database). Those are marked, and the server deletes them again when it starts.
 */
export async function restoreBackup(file: string, key: Buffer, db: mongo.Db, deleted: Set<string> = new Set()): Promise<Contents & { forgotten: number }> {
  const there = await db.listCollections({}, { nameOnly: true }).toArray();
  if (there.length) throw new Error(`The database "${db.databaseName}" is not empty. Restore into a new one.`);
  const info = await checkBackup(file, key);
  let col: mongo.Collection | null = null, batch: any[] = [], forgotten = 0;
  const flush = async () => { if (col && batch.length) await col.insertMany(batch, { ordered: false }); batch = []; };
  for await (const line of read(file, key)) {
    if (line[0] === 'C') {
      await flush();
      const o = JSON.parse(line.slice(1)) as { name: string; indexes: any[] };
      col = await db.createCollection(o.name);
      // Without the clock that removes old rows: a copy from last month must not lose them while it is being looked at. The server adds it when it starts.
      for (const { v: _v, ns: _ns, key: fields, expireAfterSeconds, ...options } of o.indexes) if (expireAfterSeconds === undefined) await col.createIndex(fields, options);
    } else if (line[0] === 'D') { batch.push(EJSON.parse(line.slice(1), { relaxed: false })); if (batch.length >= 500) await flush(); }
  }
  await flush();
  for (const [name, n] of Object.entries(info.collections)) { const got = await db.collection(name).countDocuments(); if (got !== n) throw new Error(`"${name}" has ${got} documents instead of ${n}.`); }
  if (deleted.size) for await (const u of db.collection('users').find({}, { projection: { _id: 1 } })) {
    if (!deleted.has(crypto.createHash('sha256').update(`repwise-deletion:${u._id}`).digest('hex'))) continue;
    await db.collection('accountdeletions').updateOne({ userId: String(u._id) }, { $set: { status: 'processing', startedAt: new Date(), counts: {} }, $setOnInsert: { _id: `del-again-${u._id}` as any } }, { upsert: true });
    forgotten += 1;
  }
  return { ...info, forgotten };
}

/** The newest of each of the last `days` days and `weeks` weeks stay; older copies go. Only files this tool named are looked at. */
export function expired(names: string[], days = 7, weeks = 4): string[] {
  const mine = names.filter((n) => /^repwise-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ\.rwb$/.test(n)).sort().reverse(), keep = new Set(mine.slice(0, 1)), seenDays = new Set<string>(), seenWeeks = new Set<number>();
  for (const n of mine) {
    const day = n.slice(8, 18), week = Math.floor((Date.parse(`${day}T00:00:00Z`) / 86_400_000 + 3) / 7);
    if (!seenDays.has(day) && seenDays.size < days) { seenDays.add(day); keep.add(n); }
    if (!seenWeeks.has(week) && seenWeeks.size < weeks) { seenWeeks.add(week); keep.add(n); }
  }
  return mine.filter((n) => !keep.has(n));
}
export const nameFor = (d = new Date()): string => `repwise-${d.toISOString().slice(0, 19).replace(/:/g, '-')}Z${EXTENSION}`;
