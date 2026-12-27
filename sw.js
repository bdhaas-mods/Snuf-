// Eerst de nieuwste versie (updates komen vanzelf), zonder internet de bewaarde bestanden. Alles in d/ heeft een eigen naam per inhoud.
const CACHE = 'snuf-v44';
const FILES = ["./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png","./slot.json","./inhoud.bin","./d/235144074241e309c02e0681.bin","./d/449c2260cdf164da59a21255.bin","./d/854c2903be4f41677c86b9f3.bin","./d/776d732b8dea99071ef5a733.bin","./d/f1c09806cb584fe970e1be10.bin","./d/7cba4b8997bc1a032ae0f60f.bin","./d/711b89d82ff22a4fd54fb7de.bin","./d/4ffbab57e5cc1bf5d39711b2.bin","./d/211197e00cec406d1439feb8.bin","./d/8848659f8f84c28db1251a26.bin","./d/1a445cf76fb0dba0755f58eb.bin","./d/965b8d1434f108165669fc67.bin","./d/342bd6a4187e8a132f8316cf.bin","./d/bd5c01ee7c757866dd1e799e.bin","./d/55acef732c84deb2e5e913e3.bin","./d/0fa868d6679e0a4a8fa39101.bin","./d/7a6738608673f49f06c56783.bin","./d/f2446f8f42bcc93d13cba8db.bin","./d/a0409fdd830ad03b78bc9e1d.bin","./d/1d70add92e75b1b9bdd40b42.bin","./d/e5f5bae1700f41628259726b.bin","./d/02a5a6cba4883213c8a6e966.bin","./d/55f38ca5839810ce1abc8451.bin"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('snuf-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const u = new URL(e.request.url);
  if (/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(u.host)) return e.respondWith(caches.match(e.request).then(h => h || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })));
  if (u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => {
    const oud = () => c.match(e.request, { ignoreSearch: true });
    if (/\/d\/[0-9a-f]+\.bin$/.test(u.pathname)) return oud().then(h => h || fetch(e.request).then(r => { if (r.status === 200) c.put(e.request, r.clone()); return r; }));
    return fetch(e.request, { cache: 'no-cache' }).then(r => r.ok ? r : oud().then(h => h || r), oud);
  }));
});
