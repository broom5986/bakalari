/* Service worker: aplikace se načte i bez internetu. Data z Bakalářů se sem NECACHUJÍ
   (ta ukládá aplikace sama do localStorage s časovou značkou). Při změně index.html zvyš VERZI. */
const V = 'bk-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const fonts = /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (u.origin !== location.origin && !fonts) return;       // API Bakalářů a seznam škol nechávám být
  if (r.mode === 'navigate') {                               // online vždy nejnovější, offline z cache
    e.respondWith(fetch(r).then(res => {
      const c = res.clone(); caches.open(V).then(x => x.put('index.html', c)); return res;
    }).catch(() => caches.match('index.html').then(m => m || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); }
    return res;
  })));
});
