/**
 * Dev tool: render the keyframes of an exercise's front and side pose sets to a PNG contact sheet.
 *   npx tsx scripts/render-poses.ts <module> <exportName> <out.png>
 * The export must be `{ front: StickPose[]; side: StickPose[] }`.
 * Mirrors the drawing code of the REPWISE stick-figure player.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
// Playwright is a dev-machine tool (not a project dependency); resolve it from the global install.
const { chromium } = createRequire(import.meta.url)('playwright');

const [, , modArg, exportName, out] = process.argv;
const mod = await import(pathToFileURL(path.resolve(modArg)).href);
const views = mod[exportName] as { front: any[]; side: any[] };
if (!views?.front || !views?.side) throw new Error(`${exportName} must export { front, side }`);

const L = (a: any, b: any) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
function equipment(p: any): string {
  const eq = p.equipment;
  if (!eq || eq === 'none') return '';
  if (eq === 'barbell' && p.propAnchorA && p.propAnchorB) {
    const a = p.propAnchorA, b = p.propAnchorB;
    if (Math.hypot(a.x - b.x, a.y - b.y) < 8) return `<circle cx="${(a.x + b.x) / 2}" cy="${(a.y + b.y) / 2}" r="13" fill="#1D221F" stroke="#B7F36B" stroke-width="3"/>`;
    return `<line x1="${a.x - 16}" y1="${a.y}" x2="${b.x + 16}" y2="${b.y}" stroke="#929B94" stroke-width="3.5" stroke-linecap="round"/><rect x="${a.x - 20}" y="${a.y - 12}" width="6" height="24" rx="2" fill="#B7F36B"/><rect x="${b.x + 14}" y="${b.y - 12}" width="6" height="24" rx="2" fill="#B7F36B"/>`;
  }
  if (eq === 'dumbbell') return [p.wristL, p.wristR].map((w: any) => `<line x1="${w.x - 7}" y1="${w.y}" x2="${w.x + 7}" y2="${w.y}" stroke="#929B94" stroke-width="3" stroke-linecap="round"/><rect x="${w.x - 9}" y="${w.y - 5}" width="4" height="10" rx="1.5" fill="#B7F36B"/><rect x="${w.x + 5}" y="${w.y - 5}" width="4" height="10" rx="1.5" fill="#B7F36B"/>`).join('');
  if (eq === 'kettlebell' && p.propAnchorA) return `<circle cx="${p.propAnchorA.x}" cy="${p.propAnchorA.y + 8}" r="8" fill="#1D221F" stroke="#B7F36B" stroke-width="2.5"/><path d="M ${p.propAnchorA.x - 4} ${p.propAnchorA.y + 1} A 4 4 0 0 1 ${p.propAnchorA.x + 4} ${p.propAnchorA.y + 1}" fill="none" stroke="#B7F36B" stroke-width="2"/>`;
  if (eq === 'pullup_bar' && p.propAnchorA && p.propAnchorB) return `<line x1="${p.propAnchorA.x}" y1="${p.propAnchorA.y}" x2="${p.propAnchorB.x}" y2="${p.propAnchorB.y}" stroke="#929B94" stroke-width="4.5" stroke-linecap="round"/>`;
  if (eq === 'bench') return `<rect x="64" y="160" width="96" height="8" rx="3" fill="#2A312D"/><line x1="78" y1="168" x2="78" y2="210" stroke="#2A312D" stroke-width="4" stroke-linecap="round"/><line x1="148" y1="168" x2="148" y2="210" stroke="#2A312D" stroke-width="4" stroke-linecap="round"/>`;
  if (eq === 'mat') return `<line x1="36" y1="212" x2="214" y2="212" stroke="#B7F36B" stroke-opacity="0.4" stroke-width="4" stroke-linecap="round"/>`;
  return '';
}
function svg(p: any): string {
  const scenery = (p.scenery ?? []).map((s: any) => `<line x1="${s.from.x}" y1="${s.from.y}" x2="${s.to.x}" y2="${s.to.y}" stroke="${s.color ?? '#2A312D'}" stroke-width="${s.width}" stroke-linecap="round"/>`).join('');
  const arrow = p.motionArrow ? `<line x1="${p.motionArrow.from.x}" y1="${p.motionArrow.from.y}" x2="${p.motionArrow.to.x}" y2="${p.motionArrow.to.y}" stroke="#B7F36B" stroke-width="2" stroke-dasharray="4 4"/>` : '';
  const dots = [p.shoulderL, p.shoulderR, p.elbowL, p.elbowR, p.hip, p.kneeL, p.kneeR].map((q: any) => `<circle cx="${q.x}" cy="${q.y}" r="3.4" fill="#B7F36B"/>`).join('');
  return `<div style="position:relative"><svg viewBox="0 0 240 240" width="300" height="300" style="background:#101311;border:1px solid #333"><line x1="20" y1="212" x2="220" y2="212" stroke="rgba(244,246,242,.2)" stroke-width="1.5"/><line x1="120" y1="16" x2="120" y2="212" stroke="rgba(244,246,242,.08)" stroke-dasharray="3 5"/>${scenery}${equipment(p)}${arrow}<g stroke="#F4F6F2" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${L(p.neck, p.hip)}${L(p.shoulderL, p.shoulderR)}${L(p.shoulderL, p.elbowL)}${L(p.elbowL, p.wristL)}${L(p.shoulderR, p.elbowR)}${L(p.elbowR, p.wristR)}${L(p.hip, p.kneeL)}${L(p.kneeL, p.ankleL)}${L(p.hip, p.kneeR)}${L(p.kneeR, p.ankleR)}</g><circle cx="${p.head.x}" cy="${p.head.y}" r="10.5" fill="#101311" stroke="#F4F6F2" stroke-width="3.5"/>${dots}</svg><div style="position:absolute;top:4px;left:6px;color:#B7F36B;font:11px monospace">${p.label} · ${p.phase}</div></div>`;
}
const row = (name: string, poses: any[]) => `<div style="color:#fff;font:bold 14px sans-serif;margin:8px 0 4px">${name}</div><div style="display:flex;gap:6px">${poses.map(svg).join('')}</div>`;
const n = Math.max(views.front.length, views.side.length);
const html = `<body style="margin:0;padding:8px;background:#000">${row('FRONT VIEW', views.front)}${row('SIDE VIEW', views.side)}</body>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: n * 306 + 16, height: 700 } });
await page.setContent(html);
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('wrote', out);
