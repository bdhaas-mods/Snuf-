// Snuf-app: bewaart alle bestanden zodat het spel ook zonder internet start
const CACHE = 'snuf-v1';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './js/main.js', './js/audio.js', './js/env.js', './js/character.js', './js/world.js', './js/monsters.js',
  './js/cutscene.js', './js/menu.js', './js/model.js', './js/bird_model.js', './audio/stream.mp3', './audio/waterfall.mp3'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    // three.js en lettertypes van de CDN ook bewaren
    if (res.ok && /cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(e.request.url)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  })));
});
