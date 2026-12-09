/* Service worker: l'app funziona offline. Cambia CACHE quando pubblichi una nuova versione. */
const CACHE = 'gestionale-v124';
const ASSETS = ['./', 'index.html', 'style.css', 'notion.css', 'lib.js', 'gcal.js', 'app.js', 'config.js', 'nota-template.js', 'dpi.js', 'automazioni.js', 'scontrino.js', 'quaderno.js', 'timesheet.js', 'barcode.js', 'vendor/pdf-lib.min.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Cache subito, aggiornamento in background (stale-while-revalidate)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});

// tocco sulla notifica: apre (o riporta in primo piano) il gestionale su "Oggi"
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ('focus' in c) { c.navigate && c.navigate('./#/oggi'); return c.focus(); } }
    return self.clients.openWindow('./#/oggi');
  }));
});
