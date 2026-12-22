/* Daily Mastery service worker. The app opens at once from the copy saved on this
   device: it never waits for the network to start, however slow or absent that is.
   Each time it opens, that copy is refreshed in the background for next time, and a
   new version (a new sw.js) is downloaded and saved while you use the app — the page
   decides when to switch to it (see "Service worker" at the end of index.html).
   Offline, everything the app ships with is here: icons, the PDF reader, Firebase. */
const VERSION = 'v67-2026-12-22';
const CACHE = 'daily-mastery-' + VERSION;   // the page, its manifest and icons: saved anew by each version
// The libraries are big (about 1.9 MB) and seldom change, so they have a store of their own
// that every version keeps: an update downloads only the page. Bump LIBS when one of them changes.
const LIBS = 'daily-mastery-libs-1';
const SHELL = './index.html';
const SHELL_FILES = [SHELL, './summit.css', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon-32.png'];
const LIB_FILES = [
  // self-hosted libraries → PDF import and sync start with no connection to any CDN
  './pdf.min.js', './pdf.worker.min.js',
  './firebase-app-compat.js', './firebase-auth-compat.js', './firebase-firestore-compat.js'
];
const abs = (path) => new URL(path, self.location).href;
const SHELL_ABS = abs(SHELL);
const LIB_URLS = new Set(LIB_FILES.map(abs));
const ASSET_URLS = new Set([...SHELL_FILES, ...LIB_FILES].map(abs));
const SHELL_URLS = new Set(['./', SHELL].map(abs));   // the app page, with or without "index.html"
// Only a real copy of the app page is ever saved: an error page, or another file opened
// under this address (the reminders calendar), can't replace it.
const isPage = (res) => !!res && res.ok && (res.headers.get('content-type') || '').includes('text/html');

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(Promise.all([
    // The page must be saved, or this version isn't installed: the one in use stays, and
    // the update is tried again next time. 'no-cache' asks the server about every file, so
    // the saved copies are really current — and a file the browser already has in its
    // latest form (the page, often: the app just fetched it) isn't downloaded again.
    // The rest one at a time: a missing icon can't stop it.
    caches.open(CACHE).then(async (c) => {
      const page = await fetch(new Request(SHELL, { cache: 'no-cache' }));
      if (!isPage(page)) throw new Error('the app page could not be saved');
      await c.put(SHELL, page);
      await Promise.all(SHELL_FILES.slice(1).map(a => c.add(new Request(a, { cache: 'no-cache' })).catch(() => {})));
    }),
    // Libraries already saved (in their store, or by a version before it had one) are kept;
    // only a missing one is downloaded.
    caches.open(LIBS).then(c => Promise.all(LIB_FILES.map(async (a) => {
      if (await c.match(a)) return;
      const old = await caches.match(a);
      if (old) await c.put(a, old);
      else await c.add(new Request(a, { cache: 'no-cache' }));
    }).map(p => p.catch(() => {}))))
  ]));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // earlier versions' copies go; anything else saved on this address (another app) is left alone
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('daily-mastery-') && k !== CACHE && k !== LIBS)
      .map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url.split('#')[0].split('?')[0];

  // The app page: the saved copy, at once. Meanwhile the page is fetched ('no-cache' asks
  // the server whether it changed, so an unchanged page costs next to nothing) and saved
  // for next time. With no saved copy yet (the very first start), the network answers.
  if (req.mode === 'navigate' && SHELL_URLS.has(url)) {
    const fresh = fetch(new Request(SHELL_ABS, { cache: 'no-cache' })).then(async (res) => {
      // (not when a newer version has taken over meanwhile and cleared this one's store)
      if (isPage(res) && await caches.has(CACHE)) {
        const copy = res.clone();
        try { await (await caches.open(CACHE)).put(SHELL, copy); } catch (err) { /* the older copy stays */ }
      }
      return res;
    });
    // this version's own copy of the page (any saved copy, should it be missing)
    const saved = caches.match(SHELL, { cacheName: CACHE }).then(m => m || caches.match(SHELL));
    e.respondWith(saved.then(m => m || fresh).catch(() => Response.error()));
    e.waitUntil(fresh.catch(() => {}));
    return;
  }

  // Files the app ships with: saved copy first, network as the fallback
  // (and that answer is saved for next time, in the store it belongs to).
  if (ASSET_URLS.has(url)) {
    e.respondWith(caches.match(url).then(m => m || fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(LIB_URLS.has(url) ? LIBS : CACHE).then(c => c.put(url, copy)));
      }
      return res;
    })));
  }
  // Everything else (the calendar file, Google sign-in, sync traffic, a CDN
  // fallback) goes straight to the network, untouched.
});
