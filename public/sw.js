/**
 * Keeps the app opening without a connection.
 *  - Built files (/assets/…) carry a hash in their name and never change, so the stored copy is used straight away.
 *  - Pages come from the network, so a deploy shows up at once. The stored shell is used when there is no connection, when the server
 *    answers with an error, or when it is slow (a sleeping server): then the app opens on its splash instead of a blank screen.
 *  - API answers are never stored here.
 */
const SHELL = 'repwise-shell-v3';
const ASSETS = 'repwise-assets-v2';
const MAX_ASSETS = 150;
/** The app's own page. Not '/': for visitors the server answers that with the public page already filled in, which must not open inside the app. */
const APP = '/app';
const SHELL_FILES = [APP, '/manifest.webmanifest', '/icon.svg', '/pwa-192x192.png', '/pwa-512x512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(SHELL_FILES)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k)))));
  self.clients.claim();
});

async function fromAssets(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.status === 200 && res.type === 'basic') {
    await cache.put(request, res.clone()).catch(() => undefined);
    // Oldest first: files from earlier releases drop out as new ones arrive.
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)));
  }
  return res;
}

async function fromNetwork(request, isPage) {
  try {
    const res = await fetch(request);
    if (res.status === 200 && res.type === 'basic') {
      const copy = res.clone();
      // Every page of the app is the same shell, so one copy is enough. Public pages are not kept.
      if (!isPage || new URL(request.url).pathname.startsWith(APP)) caches.open(SHELL).then((cache) => cache.put(isPage ? APP : request, copy)).catch(() => undefined);
    }
    return res;
  } catch (err) {
    const hit = await caches.match(isPage ? APP : request);
    if (hit) return hit;
    throw err;
  }
}

const PATIENCE_MS = 1500;

/** The stored page, but only if every file it starts from is stored too: an old page without its files would never finish loading. */
async function completeShell() {
  const shell = await (await caches.open(SHELL)).match(APP);
  if (!shell) return undefined;
  const files = [...(await shell.clone().text()).matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  const assets = await caches.open(ASSETS);
  const stored = await Promise.all(files.map((f) => assets.match(f)));
  return files.length > 0 && stored.every(Boolean) ? shell : undefined;
}

async function page(network) {
  const shell = await completeShell().catch(() => undefined);
  if (!shell) return network;
  const first = await Promise.race([network, new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))]);
  return first && first.status < 500 ? first : shell;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    const network = fromNetwork(request, true);
    event.waitUntil(network.catch(() => undefined)); // a slow answer still refreshes the stored page for next time
    event.respondWith(page(network));
    return;
  }
  event.respondWith(url.pathname.startsWith('/assets/') ? fromAssets(request) : fromNetwork(request, false));
});
