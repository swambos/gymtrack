// Offline: rete se disponibile entro 3 secondi, altrimenti la copia salvata
const V = 'gymtrack-50a6a59bc2', F = ['./', 'piani.json', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(k => k.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gymtrack-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const page = e.request.mode === 'navigate', nav = page || e.request.url.endsWith('/piani.json'), key = page ? './' : e.request.url;
  const net = fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(V).then(c => c.put(key, k)); } return r; });
  e.respondWith(caches.match(key).then(old => !old ? net : nav ? Promise.race([net.catch(() => old), new Promise(ok => setTimeout(() => ok(old), 3000))]) : old));
});
