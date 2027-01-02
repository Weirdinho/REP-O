/**
 * Takes a photo apart and puts only the picture back together. What is not a well-formed JPEG, PNG or WebP is refused; what is hidden in one (the place
 * it was taken, the phone's serial number, a thumbnail of the uncropped photo, another file behind the end) does not travel on.
 */
export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';
export interface CleanImage { type: ImageType; data: Buffer; width: number; height: number }

const MAX_SIDE = 12_000, MAX_PIXELS = 50_000_000;
const sizeOk = (w: number, h: number) => w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE && w * h <= MAX_PIXELS;

/** Which way up the photo is (1 to 8). The one thing from the EXIF block that the picture needs. */
function orientationOf(exif: Buffer): number {
  try {
    if (exif.toString('latin1', 0, 6) !== 'Exif\0\0') return 1;
    const t = exif.subarray(6), le = t.toString('latin1', 0, 2) === 'II', u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    const at = u32(4), n = Math.min(u16(at), 200);
    for (let i = 0; i < n; i++) { const e = at + 2 + i * 12; if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 1; } }
  } catch { /* a damaged block: the picture is used as it is */ }
  return 1;
}
function orientationBlock(v: number): Buffer {
  const b = Buffer.from('ffe10022457869660000' + '4d4d002a00000008' + '0001' + '0112000300000001' + '00000000' + '00000000', 'hex');
  b.writeUInt16BE(v, 28);
  return b;
}

function jpeg(b: Buffer): CleanImage | null {
  const out: Buffer[] = [b.subarray(0, 2)];
  let i = 2, width = 0, height = 0, turned = 1, scans = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    while (b[i + 1] === 0xff) i += 1; // fill bytes
    const m = b[i + 1];
    if (m === 0xd9) {
      if (!scans || !sizeOk(width, height)) return null;
      out.push(Buffer.from([0xff, 0xd9]));
      if (turned > 1) out.splice(1, 0, orientationBlock(turned));
      return { type: 'image/jpeg', data: Buffer.concat(out), width, height };
    }
    if (m < 0xc0 || (m >= 0xd0 && m <= 0xd8)) return null;
    const len = b.readUInt16BE(i + 2), end = i + 2 + len;
    if (len < 2 || end > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (len < 8) return null;
      height = b.readUInt16BE(i + 5); width = b.readUInt16BE(i + 7);
      if (!sizeOk(width, height)) return null;
    }
    if (m === 0xe1) turned = Math.max(turned, orientationOf(b.subarray(i + 4, end)));
    // Of the application blocks only these two describe the picture: JFIF, and Adobe's note on its colours. No comments either.
    if (!(m >= 0xe1 && m <= 0xef && m !== 0xee) && m !== 0xfe) out.push(b.subarray(i, end));
    i = end;
    if (m === 0xda) {
      if (!width) return null;
      scans += 1;
      let j = i;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7) && b[j + 1] !== 0xff)) j += 1;
      if (j + 1 >= b.length) return null; // it never ends
      out.push(b.subarray(i, j));
      i = j;
    }
  }
  if (i + 2 === b.length && b[i] === 0xff && b[i + 1] === 0xd9 && scans && sizeOk(width, height)) {
    if (turned > 1) out.splice(1, 0, orientationBlock(turned));
    return { type: 'image/jpeg', data: Buffer.concat([...out, b.subarray(i)]), width, height };
  }
  return null;
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT']);
function png(b: Buffer): CleanImage | null {
  const out: Buffer[] = [b.subarray(0, 8)];
  let i = 8, width = 0, height = 0, data = false;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i), name = b.toString('latin1', i + 4, i + 8), end = i + 12 + len;
    if (end > b.length || !/^[A-Za-z]{4}$/.test(name)) return null;
    if (i === 8) {
      if (name !== 'IHDR' || len !== 13) return null;
      width = b.readUInt32BE(i + 8); height = b.readUInt32BE(i + 12);
      if (!sizeOk(width, height)) return null;
    }
    if (name === 'IDAT') data = true;
    if (PNG_KEEP.has(name)) out.push(b.subarray(i, end));
    if (name === 'IEND') return data ? { type: 'image/png', data: Buffer.concat(out), width, height } : null;
    i = end;
  }
  return null;
}

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
function webp(b: Buffer): CleanImage | null {
  const total = b.readUInt32LE(4) + 8;
  if (total > b.length) return null;
  const out: Buffer[] = [];
  let i = 12, width = 0, height = 0, picture = false;
  while (i + 8 <= total) {
    const name = b.toString('latin1', i, i + 4), len = b.readUInt32LE(i + 4), at = i + 8, end = at + len + (len & 1);
    if (at + len > total) return null;
    if (name === 'VP8X' && len >= 10) { width = b.readUIntLE(at + 4, 3) + 1; height = b.readUIntLE(at + 7, 3) + 1; }
    if (name === 'VP8 ' && len >= 10) { if (b.readUIntBE(at + 3, 3) !== 0x9d012a) return null; width ||= b.readUInt16LE(at + 6) & 0x3fff; height ||= b.readUInt16LE(at + 8) & 0x3fff; picture = true; }
    if (name === 'VP8L' && len >= 5) { if (b[at] !== 0x2f) return null; const v = b.readUInt32LE(at + 1); width ||= (v & 0x3fff) + 1; height ||= ((v >>> 14) & 0x3fff) + 1; picture = true; }
    if (name === 'ANMF') picture = true;
    if (WEBP_KEEP.has(name)) {
      const part = Buffer.from(b.subarray(i, Math.min(end, total)));
      if (name === 'VP8X') part[8] &= ~0x0c; // says that EXIF and XMP follow
      out.push(part);
    }
    i = end;
  }
  if (!picture || !sizeOk(width, height)) return null;
  const body = Buffer.concat(out), head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  return { type: 'image/webp', data: Buffer.concat([head, body]), width, height };
}

/** Goes by the bytes, whatever the file calls itself. Null: not a picture we accept. */
export function cleanImage(b: Buffer): CleanImage | null {
  try {
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return jpeg(b);
    if (b.length > 45 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return png(b);
    if (b.length > 20 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return webp(b);
  } catch { /* lengths that point outside the file */ }
  return null;
}
