// The page is refreshed when online; the converter (10 MB) is kept, so the app also works offline.
const CACHE = 'ringtone-v2', FILES = ['./', 'index.html', 'worker.js', 'ffmpeg-core.js', 'ffmpeg-core.bin', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'LICENSE-ffmpeg.txt'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ringtone-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r, { cache: 'no-store' }).then(x => { if (x.ok) { const c = x.clone(); caches.open(CACHE).then(k => k.put('index.html', c)); } return x; }).catch(() => caches.match('index.html'))); return; }
  e.respondWith(caches.open(CACHE).then(k => k.match(r)).then(h => h || fetch(r)));
});
