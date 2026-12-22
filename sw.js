// Snuf-app: haalt eerst de nieuwste versie op (updates komen vanzelf binnen),
// en valt terug op de bewaarde bestanden als er geen internet is.
const CACHE = 'snuf-v40';
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./js/audio.js", "./js/bird_model.js", "./js/character.js", "./js/course_sky.js", "./js/courses.js", "./js/creatures.js", "./js/cutscene.js", "./js/env.js", "./js/legend.js", "./js/lod.js", "./js/main.js", "./js/menu.js", "./js/model.js", "./js/model_lod.js", "./js/monsters.js", "./js/music.js", "./js/scores.js", "./js/treehouse.js", "./js/treehouse_vip.js", "./js/village.js", "./js/world.js", "./audio/stream.mp3", "./audio/waterfall.mp3"];
// three.js (CDN) + lettertype: best-effort mee bewaren, zodat ook de eerste offline start werkt
const CDN = ["https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js", "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js", "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/BufferGeometryUtils.js", "https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;700;800&display=swap"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES).then(() => Promise.all(CDN.map(u => c.add(u).catch(() => {}))))).then(() => self.skipWaiting())));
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
