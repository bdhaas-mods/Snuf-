// Snuf Knalt!-app: eerst de nieuwste versie (updates komen vanzelf), zonder internet de bewaarde bestanden.
const CACHE = 'knal-v71';
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./js/actors.js", "./js/admin.js", "./js/artkit.js", "./js/balance.js", "./js/blubs.js", "./js/character.js", "./js/eifx.js", "./js/fx.js", "./js/game.js", "./js/geld.js", "./js/intro.js", "./js/kastplaat.js", "./js/katapult.js", "./js/keuze.js", "./js/kleding.js", "./js/kleding3d.js", "./js/lod.js", "./js/maan.js", "./js/main.js", "./js/meta.js", "./js/mijn.js", "./js/model.js", "./js/model_lod.js", "./js/p2.js", "./js/p2_alles.js", "./js/p2_decora.js", "./js/p2_decorb.js", "./js/p2_held.js", "./js/p2_hulpa.js", "./js/p2_hulpb.js", "./js/p2_katapult.js", "./js/p2_kleding.js", "./js/p2_portier.js", "./js/p2_rug.js", "./js/p2_ruimte.js", "./js/p2_vogel.js", "./js/p2_volk.js", "./js/p2_walvis.js", "./js/physics.js", "./js/regel.js", "./js/reward.js", "./js/sfx.js", "./js/sporen.js", "./js/stijl.js", "./js/tekenwerk.js", "./js/ui.js", "./js/ui_art.js", "./js/ui_iconen.js", "./js/world.js", "./css/knal.woff", "./css/tekst.woff", "./css/ui.css", "./three/examples/jsm/loaders/GLTFLoader.js", "./three/examples/jsm/utils/BufferGeometryUtils.js", "./three/build/three.module.js", "./audio/m_C_arp.mp3", "./audio/m_C_basis.mp3", "./audio/m_C_gitaar.mp3", "./audio/m_C_laag.mp3", "./audio/m_C_lead.mp3", "./audio/m_C_riff.mp3", "./audio/m_menu.mp3", "./audio/m_menulead.mp3"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
// alleen eigen oude versies opruimen: andere Snuf-spellen staan op hetzelfde adres
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('knal-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => {
    const oud = () => c.match(e.request, { ignoreSearch: true });
    if (/\/film\//.test(e.request.url)) return oud().then(h => h || fetch(e.request.url).then(r => { if (r.status === 200) c.put(e.request.url, r.clone()); return r; }));      // filmpjes: in hun geheel ophalen en bewaren
    if (/\/(audio|three)\//.test(e.request.url)) return oud().then(h => h || fetch(e.request).then(r => { if (r.status === 200) c.put(e.request, r.clone()); return r; }));
    return fetch(e.request, { cache: 'no-cache' }).then(r => r.ok ? r : oud().then(h => h || r), oud);
  }));
});
