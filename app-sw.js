/*
 * Opens bMoneyX with no internet. It keeps a copy of the app's own files, the ones listed here and nothing else, and uses that copy only when
 * the network doesn't answer. It never writes anything it is given: no statement, no payment and nothing about a person can end up in it.
 * VERSION is made from those files by `node test/stamp.mjs`; the tests fail if it is out of date.
 */
const VERSION = 'b66998d860a4';
const FILES = ['/app', '/app.css', '/app.js', '/money.js', '/example.js', '/keep.js', '/to-sheets.js', '/app-early.js', '/app-frame.js', '/office-menu.js', '/bwx-connect.js', '/vendor/bwalletx-connect/bwalletx-connect-0.9.9.global.js', '/b.svg', '/wallet.svg', '/space-grotesk-700.woff2', '/app-favicon.svg', '/app-icon-192.png', '/app-icon-512.png', '/app-icon-full-192.png', '/app-icon-full-512.png', '/app.webmanifest'];
const MINE = 'bmoneyx-app-', CACHE = MINE + VERSION;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith(MINE) && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).catch(async (gone) => { const kept = await (await caches.open(CACHE)).match(url.pathname); if (kept) return kept; throw gone; }));
});
