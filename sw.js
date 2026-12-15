/* Service worker: aplikace se načte i bez internetu. Data z Bakalářů se sem NECACHUJÍ
   (ta ukládá aplikace sama do localStorage s časovou značkou). Při změně index.html zvyš VERZI. */
const V = 'bk-v2';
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

/* ===== Oznámení o aktuální hodině =====
   Stránka posílá seznam hodin (zpráva 'snapshot'), SW ho uloží do IndexedDB a zobrazí oznámení.
   Tlačítka Předchozí/Další hodina obsluhuje SW sám, takže fungují i při zavřené aplikaci. */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('bk-notif', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kvGet(k) {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function kvSet(k, v) {
  const db = await idb();
  return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
async function showLesson(k) {
  const snap = await kvGet('snap'); if (!snap) return;
  const L = snap.lessons || [], now = Date.now();
  let base = L.findIndex(x => x.end > now); if (base < 0) base = L.length;   // právě probíhající, jinak nejbližší další
  const x = L[base + k];
  const pre = k ? (k > 0 ? '+' : '') + k + ': ' : '';
  await self.registration.showNotification(pre + (x ? x.title : snap.labels.none), {
    body: x ? x.body : '', tag: 'bk-now', renotify: false, silent: true, requireInteraction: true,
    icon: 'icons/icon-512.png', badge: 'icons/icon-512.png', data: { k },
    actions: [{ action: 'prev', title: snap.labels.prev }, { action: 'next', title: snap.labels.next }]
  });
}
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type === 'snapshot') e.waitUntil(kvSet('snap', m.snap).then(() => showLesson(m.k || 0)));
  if (m.type === 'clear') e.waitUntil(kvSet('snap', null).then(() => self.registration.getNotifications({ tag: 'bk-now' })).then(ns => ns.forEach(n => n.close())));
});
self.addEventListener('notificationclick', e => {
  const k = (e.notification.data && e.notification.data.k) || 0;
  e.notification.close();
  if (e.action === 'prev' || e.action === 'next') { e.waitUntil(showLesson(k + (e.action === 'next' ? 1 : -1))); return; }
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    if (cs[0]) { cs[0].focus(); return 'navigate' in cs[0] ? cs[0].navigate('./#/timetable') : null; }
    return clients.openWindow('./#/timetable');
  }));
});
