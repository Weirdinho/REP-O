import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanImage } from './cleanImage.ts';

// 16 x 12 pictures made for this test. Each says "SecretPhone" in its hidden part; the JPEG and the WebP also hold a position, and the JPEG is turned.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4QB8RXhpZgAATU0AKgAAAAgAAwEPAAIAAAAMAAAAMgESAAMAAAABAAYAAIglAAQAAAABAAAAPgAAAABTZWNyZXRQaG9uZQAAAgABAAIAAAACTgAAAAACAAUAAAADAAAAXAAAAAAAAAAGAAAAAQAAAB8AAAABAAAANwAAAAL//gANU2VjcmV0UGhvbmX/2wBDACgcHiMeGSgjISMtKygwPGRBPDc3PHtYXUlkkYCZlo+AjIqgtObDoKrarYqMyP/L2u71////m8H////6/+b9//j/2wBDASstLTw1PHZBQXb4pYyl+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj/wAARCAAMABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCha9q2LXtWPa9q2LXtQB//2Q==', 'base64');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAAEnRFWHRBdXRob3IAU2VjcmV0UGhvbmWrcz58AAAAGklEQVR4XmNkYGDgJwUwMZAIRjUQA4ZDKAEA5/0CuyCbQY8AAAAASUVORK5CYII=', 'base64');
const WEBP = Buffer.from('UklGRroAAABXRUJQVlA4WAoAAAAIAAAADwAACwAAVlA4ICAAAACQAQCdASoQAAwABUB8JaQAAh2+uSAA/u8/ZC9nHMxAAEVYSUZ0AAAATU0AKgAAAAgAAwEPAAIAAAAMAAAAMgESAAMAAAABAAYAAIglAAQAAAABAAAAPgAAAABTZWNyZXRQaG9uZQAAAgABAAIAAAACTgAAAAACAAUAAAADAAAAXAAAAAAAAAAGAAAAAQAAAB8AAAABAAAANwAAAAI=', 'base64');
const has = (b: Buffer, s: string) => b.includes(Buffer.from(s, 'latin1'));

test('the picture stays, what is hidden in it does not', () => {
  for (const [type, photo] of [['image/jpeg', JPEG], ['image/png', PNG], ['image/webp', WEBP]] as const) {
    assert.ok(has(photo, 'SecretPhone'));
    const c = cleanImage(photo);
    assert.ok(c, type);
    assert.equal(c.type, type);
    assert.deepEqual([c.width, c.height], [16, 12]);
    for (const s of ['SecretPhone', 'GPS', 'XMP']) assert.ok(!has(c.data, s), `${type} ${s}`);
    assert.deepEqual(cleanImage(c.data)?.data, c.data, 'cleaning again changes nothing');
  }
});
test('which way up a photo is, is kept: without it the picture would lie on its side', () => {
  const c = cleanImage(JPEG)!.data, at = c.indexOf(Buffer.from('Exif\0\0', 'latin1'));
  assert.equal(at, 6);
  assert.equal(c.readUInt16BE(at + 6 + 18), 6);
});
test('a second file behind the end of the picture is cut off', () => {
  const tail = Buffer.from('PK\x03\x04<script>alert(1)</script>'.repeat(5), 'latin1');
  for (const photo of [JPEG, PNG, WEBP]) assert.ok(!has(cleanImage(Buffer.concat([photo, tail]))!.data, '<script>'));
});
test('the first bytes alone do not make a picture', () => {
  for (const head of ['ffd8ffe0', '89504e470d0a1a0a']) assert.equal(cleanImage(Buffer.concat([Buffer.from(head, 'hex'), Buffer.from('<script>alert(1)</script>'.repeat(20))])), null);
  assert.equal(cleanImage(Buffer.from('RIFF\x40\x01\0\0WEBP<script>'.padEnd(400, 'x'), 'latin1')), null);
  for (const other of ['<svg onload=alert(1)>', 'GIF89a', '%PDF-1.7', '']) assert.equal(cleanImage(Buffer.from(other.padEnd(300, ' '))), null);
});
test('a damaged picture is refused or repaired, never an error', () => {
  for (const photo of [JPEG, PNG, WEBP]) for (let i = 0; i < photo.length; i += 3) {
    assert.doesNotThrow(() => cleanImage(photo.subarray(0, i)));
    const hit = Buffer.from(photo); hit[i] ^= 0xff;
    assert.doesNotThrow(() => cleanImage(hit));
  }
});
test('dimensions that would need gigabytes to open are refused', () => {
  const png = Buffer.from(PNG); png.writeUInt32BE(200_000, 16); png.writeUInt32BE(200_000, 20);
  assert.equal(cleanImage(png), null);
  const jpeg = Buffer.from(JPEG), sof = jpeg.indexOf(Buffer.from([0xff, 0xc0])); jpeg.writeUInt16BE(65_000, sof + 5); jpeg.writeUInt16BE(65_000, sof + 7);
  assert.equal(cleanImage(jpeg), null);
});
