// Gjør at appen åpner uten dekning. Nett først for appen, lager først for kartruter du alt har sett.
const APP = 'gravkart-app', RUTER = 'gravkart-ruter', MAKS = 1500;
const FILER = ['./', 'app.css', 'app.js', 'lib.js', 'gravlunder.json', 'felt.json', 'veier.json', 'firebase.json', 'sky.js', 'ikon.svg', 'manifest.webmanifest', 'leaflet/leaflet.js', 'leaflet/leaflet.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILER)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
async function app(req) {
  const c = await caches.open(APP);
  try { const r = await fetch(req); if (r.ok) await c.put(req, r.clone()); return r; }
  catch (f) { const r = await c.match(req, { ignoreSearch: true }); if (r) return r; throw f; }
}
async function rute(req) {
  const c = await caches.open(RUTER), funnet = await c.match(req.url);
  if (funnet) return funnet;
  const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
  if (r.ok) { await c.put(req.url, r.clone()); const k = await c.keys(); if (k.length > MAKS) await Promise.all(k.slice(0, 100).map(x => c.delete(x))); }
  return r;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(app(e.request));
  else if (['cache.kartverket.no', 'tile.openstreetmap.org'].includes(u.hostname)) e.respondWith(rute(e.request));
});
