// node build.js: unisce i sorgenti in un'unica pagina pronta per GitHub Pages
const fs = require('fs'), c = require('crypto'), r = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8'), w = (f, s) => fs.writeFileSync(__dirname + '/' + f, s);
const html = r('index.html').replace('/*CSS*/', () => r('style.css')).replace('/*CORE*/', () => r('core.js')).replace('/*APP*/', () => r('app.js'));
w('index.html', html);
w('manifest.webmanifest', JSON.stringify({ name: 'GymTrack', short_name: 'GymTrack', lang: 'it', start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#0d0e10', theme_color: '#0d0e10', icons: [192, 512].map(s => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png' })) }, null, 1));
w('sw.js', `// Offline: rete se disponibile entro 3 secondi, altrimenti la copia salvata
const V = 'gymtrack-${c.createHash('md5').update(html).digest('hex').slice(0, 10)}', F = ['./', 'piani.json', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(k => k.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gymtrack-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const page = e.request.mode === 'navigate', nav = page || e.request.url.endsWith('/piani.json'), key = page ? './' : e.request.url;
  const net = fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(V).then(c => c.put(key, k)); } return r; });
  e.respondWith(caches.match(key).then(old => !old ? net : nav ? Promise.race([net.catch(() => old), new Promise(ok => setTimeout(() => ok(old), 3000))]) : old));
});
`);
