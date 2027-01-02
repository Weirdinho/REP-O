/**
 * After `vite build`: writes dist/prerendered/<page>.html, the built index.html with the public page already in it. The server sends these to
 * visitors without an account; the app takes over as soon as it has loaded. If this step fails the site still works, it only starts later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';

const dist = path.resolve('dist'), temp = path.resolve('node_modules/.prerender');
try {
  await build({ logLevel: 'error', build: { ssr: 'src/prerender.tsx', outDir: temp, emptyOutDir: true, copyPublicDir: false }, ssr: { noExternal: true } });
  const { pages } = await import(path.join(temp, 'prerender.js'));
  const shell = fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), out = path.join(dist, 'prerendered');
  fs.mkdirSync(out, { recursive: true });
  for (const [name, { title, html }] of Object.entries(pages())) {
    // Until the script runs, a button cannot do anything: those that lead to sign-in are links to the app instead.
    const ready = html.replace(/<button\b([^>]*\bdata-enter="[^"]*"[^>]*)>([\s\S]*?)<\/button>/g, (_, attrs, inner) => `<a href="/app"${attrs.replace(/\stype="button"/, '')}>${inner}</a>`);
    let doc = shell.replace('<html lang="en" class="dark">', '<html lang="en" class="dark prerendered">').replace('<div id="root"></div>', `<div id="prerendered">${ready}</div>\n    <div id="root"></div>`);
    if (title) doc = doc.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
    if (!doc.includes('id="prerendered"') || !doc.includes('class="dark prerendered"')) throw new Error('index.html has changed: nowhere to put the page');
    fs.writeFileSync(path.join(out, `${name}.html`), doc);
  }
  console.log(`Pre-rendered ${Object.keys(pages()).join(', ')}.`);
} catch (err) {
  fs.rmSync(path.join(dist, 'prerendered'), { recursive: true, force: true });
  console.warn('Pre-rendering was skipped; the site works without it.', err);
}
