// Snuf-app: haalt eerst de nieuwste versie op (updates komen vanzelf binnen),
// en valt terug op de bewaarde bestanden als er geen internet is.
const CACHE = 'snuf-v16';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './js/main.js', './js/audio.js', './js/env.js', './js/character.js', './js/world.js', './js/monsters.js',
  './js/cutscene.js', './js/menu.js', './js/model.js', './js/bird_model.js', './js/village.js', './audio/stream.mp3', './audio/waterfall.mp3'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const cdn = /cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url.host);
  if (cdn) { // bibliotheken veranderen niet: bewaarde versie eerst
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return res; })));
    return;
  }
  if (url.origin !== location.origin) return;
  // eigen bestanden: nieuwste eerst, anders bewaarde versie
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return res; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
