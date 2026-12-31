/**
 * Keeps the app opening without a connection.
 *  - Built files (/assets/…) carry a hash in their name and never change, so the stored copy is used straight away.
 *  - Pages always come from the network when there is one, so a deploy shows up at once; the stored shell is only the fallback.
 *  - API answers are never stored here.
 */
const SHELL = 'repwise-shell-v2';
const ASSETS = 'repwise-assets-v2';
const MAX_ASSETS = 150;
const SHELL_FILES = ['/', '/manifest.webmanifest', '/icon.svg', '/pwa-192x192.png', '/pwa-512x512.png'];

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
      // Every page is the same shell, so one copy is enough.
      caches.open(SHELL).then((cache) => cache.put(isPage ? '/' : request, copy)).catch(() => undefined);
    }
    return res;
  } catch (err) {
    const hit = await caches.match(isPage ? '/' : request);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(url.pathname.startsWith('/assets/') ? fromAssets(request) : fromNetwork(request, request.mode === 'navigate'));
});
