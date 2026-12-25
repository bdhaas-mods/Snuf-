// maan.js — de klap tegen de maan: stofwolk, een gloeiend brokstuk naar beneden, de vuurstaart en de schokgolf op de grond. Alles met de hand getekend op een canvas.
import * as THREE from 'three';
import { MAAN } from './physics.js';
const INK = '#1a0b38', TAU = Math.PI * 2, doek = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const mat = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const vlak = new THREE.PlaneGeometry(1, 1);
function wolkje(licht, schaduw) { const [c, x] = doek(320, 320), L = [[160, 150, 88], [92, 172, 58], [226, 176, 62], [118, 108, 56], [200, 104, 60], [160, 214, 60]]; const vul = (k, d, dx = 0, dy = 0) => { x.fillStyle = k; for (const [a, b, r] of L) { x.beginPath(); x.arc(a + dx, b + dy, r + d, 0, TAU); x.fill(); } }; vul(INK, 10); vul(schaduw, 0); x.save(); x.beginPath(); for (const [a, b, r] of L) { x.moveTo(a + r, b); x.arc(a, b, r, 0, TAU); } x.clip(); vul(licht, -6, -14, -20); x.restore(); return tex(c); }
// brokstuk van de maan: hoekige steen met kraters; heet = dezelfde steen, roodgloeiend met gele barsten
const VORM = [[-0.92, 0.10], [-0.78, 0.58], [-0.40, 0.86], [0.10, 0.94], [0.58, 0.74], [0.90, 0.36], [0.96, -0.14], [0.70, -0.60], [0.26, -0.92], [-0.30, -0.86], [-0.74, -0.52]];
function steen(heet) {
  const [c, x] = doek(640, 640), P = (q) => [320 + q[0] * 290, 320 - q[1] * 290], pad = (L) => { x.beginPath(); L.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.closePath(); }, K = heet ? ['#ff5a26', '#c42418', '#ffc23a', '#ff8a2e'] : ['#e2cfcf', '#a98ad0', '#c39ac8', '#f6e8dc'];
  x.lineJoin = x.lineCap = 'round'; pad(VORM); x.fillStyle = K[0]; x.fill(); x.save(); x.clip(); x.fillStyle = K[1]; x.beginPath(); [[1.1, 0.7], [0.62, 0.42], [0.40, -0.10], [0.06, -0.44], [-0.9, -0.60], [-0.5, -1.1], [1.1, -1.1]].forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.fill(); x.fillStyle = K[3]; x.beginPath(); [[-0.9, 0.2], [-0.72, 0.62], [-0.36, 0.86], [0.1, 0.92], [-0.2, 0.62], [-0.56, 0.36]].forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.fill();
  for (const [a, b, r] of [[-0.30, 0.22, 0.24], [0.36, 0.40, 0.15], [0.16, -0.30, 0.20], [-0.48, -0.30, 0.12], [0.64, -0.10, 0.11]]) { const [u, v] = P([a, b]); x.fillStyle = K[2]; x.beginPath(); x.ellipse(u, v, r * 290, r * 250, 0, 0, TAU); x.fill(); x.strokeStyle = INK; x.lineWidth = 13; x.beginPath(); x.ellipse(u, v, r * 290, r * 250, 0, 2.7, 5.6); x.stroke(); }
  if (heet) for (const L of [[[-0.9, 0.0], [-0.52, 0.02], [-0.30, -0.12], [-0.02, -0.02], [0.18, 0.12], [0.5, 0.14], [0.9, 0.24]], [[-0.02, -0.02], [-0.10, -0.42], [0.04, -0.62], [-0.02, -0.92]], [[0.18, 0.12], [0.10, 0.52], [0.22, 0.86]]]) for (const [w, k] of [[24, '#ffb01e'], [11, '#fff6b8']]) { x.strokeStyle = k; x.lineWidth = w; x.beginPath(); L.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.stroke(); }
  x.restore(); pad(VORM); x.strokeStyle = INK; x.lineWidth = 20; x.stroke(); return tex(c);
}
function vuur() {      // neus onderaan, de staart loopt naar boven in tongen uit
  const [c, x] = doek(512, 1280), lap = (b, h, k, s) => { x.fillStyle = k; x.beginPath(); x.moveTo(256 - b, 1040); x.bezierCurveTo(256 - b, 1040 + b * 1.15, 256 + b, 1040 + b * 1.15, 256 + b, 1040); const N = 5; for (let i = 0; i <= N * 2; i++) { const u = i / (N * 2), px = 256 + b * (1 - 2 * u), top = i % 2 ? 1040 - h * (0.55 + 0.45 * Math.sin(u * Math.PI)) * (0.82 + 0.18 * Math.sin(i * 2.7 + s)) : 1040 - h * 0.34 * Math.sin(u * Math.PI + 0.001); if (i) x.quadraticCurveTo(px + b * 0.10, (top + 1040 - h * 0.3) / 2, px, top); } x.closePath(); x.fill(); };
  lap(238, 1020, INK, 0); lap(226, 1000, '#e02a1e', 0); lap(180, 820, '#ff7a1e', 1); lap(128, 600, '#ffc42e', 2); lap(76, 380, '#fff3a8', 3); return tex(c);
}
// het maanoppervlak als plafond: naadloos herhalend, met een bobbelige onderrand en kraters van onderaf gezien
const TB = 80, TH = 30;
function plafondTex() {
  const W = 3072, H = 1152, s = W / TB, [c, x] = doek(W, H), rand = (u, d = 0) => (TH - 2.6 - d + 0.85 * Math.sin(u / TB * TAU * 3) + 0.5 * Math.sin(u / TB * TAU * 7 + 1) + 0.28 * Math.sin(u / TB * TAU * 13 + 2)) * s, vorm = (d) => { x.beginPath(); x.moveTo(0, 0); for (let i = 0; i <= 320; i++) x.lineTo(i / 320 * W, rand(i / 320 * TB, d)); x.lineTo(W, 0); x.closePath(); };
  vorm(-0.42); x.fillStyle = INK; x.fill(); vorm(0); x.fillStyle = '#a583d6'; x.fill(); x.save(); x.clip(); vorm(2.3); x.fillStyle = '#cfbabe'; x.fill(); vorm(9.5); x.fillStyle = '#dccbc9'; x.fill();
  for (const [u, v, r] of [[7, 5.2, 3.4], [17, 10.5, 2.0], [25, 4.6, 2.3], [34, 9.0, 4.4], [46, 4.4, 2.8], [54, 11.0, 2.3], [62, 5.6, 3.9], [73, 9.8, 2.6], [40, 17, 2.6], [12, 18, 3.0], [68, 18, 3.2], [30, 2.9, 0.9], [20, 3.2, 0.7], [52, 2.8, 0.8]]) for (const o of [-TB, 0, TB]) { const X = (u + o) * s, Y = (TH - 2.6 - v) * s; if (X < -300 || X > W + 300) continue; x.fillStyle = '#b48fbe'; x.beginPath(); x.ellipse(X, Y, r * s, r * 0.52 * s, 0, 0, TAU); x.fill(); x.fillStyle = '#c4a3c8'; x.beginPath(); x.ellipse(X, Y + r * 0.10 * s, r * 0.80 * s, r * 0.36 * s, 0, 0, TAU); x.fill(); x.strokeStyle = '#38215e'; x.lineWidth = 0.30 * s; x.lineCap = 'round'; x.beginPath(); x.ellipse(X, Y, r * s, r * 0.52 * s, 0, 2.8, 6.0); x.stroke(); }
  x.restore(); const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
export function maakMaan(scene) {
  let klaar = null; const g = new THREE.Group(); g.visible = false; g.name = 'maanklap'; scene.add(g); let dak = null; const maakDak = () => { dak = new THREE.Mesh(new THREE.PlaneGeometry(TB * 3, TH), mat(plafondTex(), { depthTest: true })); dak.material.map.repeat.x = 3; dak.renderOrder = -50; dak.frustumCulled = false; dak.visible = false; dak.name = 'maandak'; scene.add(dak); };
  const bouw = () => {
    const G = klaar = { puf: [], t: 0 }, zet = (m, orde) => { const q = new THREE.Mesh(vlak, m); q.renderOrder = orde; q.frustumCulled = false; q.visible = false; g.add(q); return q; };
    const mm = mat(wolkje('#f3e6e2', '#b79ad2')), ma = mat(wolkje('#ffd9a0', '#c8763e')); G.mm = mm; G.ma = ma;
    G.staart = zet(mat(vuur(), { depthTest: true }), 2.30); G.koud = zet(mat(steen(0), { depthTest: true }), 2.40); G.heet = zet(mat(steen(1), { depthTest: true }), 2.41);      // achter Snuf: hij zit er bovenop
    G.golf = [['#ffffff', 1.0], ['#ffd23a', 0.93], ['#ff6a2a', 0.84]].map(([k, r], i) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.10, r, 72, 1, 0, Math.PI), new THREE.MeshBasicMaterial({ color: k, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.renderOrder = 4.2 + i * 0.01; m.frustumCulled = false; m.visible = false; m.userData.r = r; g.add(m); return m; });
    for (let i = 0; i < 46; i++) { const q = zet(mm, 6 + i * 0.001); q.userData = { a: 9 }; G.puf.push(q); }
  };
  const puf = (n, x, y, o) => { if (!klaar) bouw(); let k = 0; for (const q of klaar.puf) { const u = q.userData; if (u.a < u.d || k >= n) continue; const h = o.hoek ? o.hoek[0] + Math.random() * (o.hoek[1] - o.hoek[0]) : Math.random() * TAU, v = o.v * (0.35 + 0.75 * Math.random()); Object.assign(u, { a: -Math.random() * (o.wacht || 0), d: o.d * (0.75 + 0.5 * Math.random()), x: x + Math.cos(h) * o.r * Math.random(), y: y + Math.sin(h) * o.r * Math.random(), vx: Math.cos(h) * v, vy: Math.sin(h) * v, s: o.s * (0.6 + 0.7 * Math.random()), rz: Math.random() * TAU, w: (Math.random() - 0.5) * 1.6, vol: o.volg || 0 }); q.material = o.aarde ? klaar.ma : klaar.mm; k++; } g.visible = true; };
  return {
    raak(x, y) { puf(46, x + 9, y + 1, { v: 74, r: 13, d: 1.5, s: 21, wacht: 0.16, hoek: [-3.5, 0.36] }); },
    slag(x) { puf(44, x, 0, { v: 34, r: 8, d: 1.15, s: 11, hoek: [0.05, 3.09], aarde: 1, wacht: 0.10 }); },
    warm(aan) { if (!klaar) bouw(); if (!dak) maakDak(); dak.visible = aan; g.visible = aan; for (const q of g.children) q.visible = aan; },
    /** s = de simulatie; x, y = Snuf; geeft terug of hij het brokstuk berijdt */
    sync(s, x, y, dt, t, xk, cam) {
      if (s && cam && cam.y > MAAN - 45) { if (!dak) maakDak(); dak.visible = true; dak.position.set(Math.round(cam.x / TB) * TB, MAAN + 2.6 + TH / 2 - 2.6 + 0.72, -3); } else if (dak) dak.visible = false;
     
      const M = s && s.mode === 'maan'; if (!M && !g.visible) return; if (!klaar) bouw(); const K = klaar; let bezig = M;
      const val = M && s.fase === 2, heet = val ? Math.max(0, Math.min(1, s.heet)) : 0; K.koud.visible = K.heet.visible = val; K.staart.visible = val && heet > 0.03; g.visible = true;
      if (val) { const vx = s.vx * xk, h = Math.atan2(s.vy, vx), c = Math.cos(h), q = Math.sin(h), tril = 0.10 * Math.sin(t * 83), bx = x + c * 2.5 + tril, by = y + 0.9 + q * 2.5; for (const m of [K.koud, K.heet]) { m.position.set(bx, by + 0.36, -1.5); m.rotation.z = 0.25; m.scale.setScalar(6.6); } K.heet.material.opacity = heet; const L = (13 + 12 * heet) * (1 + 0.07 * Math.sin(t * 61)), B = 6.2 + 3.4 * heet + 0.3 * Math.sin(t * 47); K.staart.rotation.z = h + Math.PI / 2; K.staart.scale.set(B, L, 1); K.staart.position.set(bx - c * L * 0.27, by - q * L * 0.27 + 0.38, -1.6); K.staart.material.opacity = Math.min(1, heet * 5); }
      const w = M && s.fase === 3 ? s.golf : 0; for (const m of K.golf) { m.visible = w > 0; if (w > 0) { m.position.set(s.klapX, 0, 0); m.scale.set(w, w * 0.62, 1); m.material.opacity = Math.max(0, 1 - Math.pow(w / 82, 3)); } }
      for (const p of K.puf) { const u = p.userData; if (!(u.a < u.d)) { p.visible = false; continue; } bezig = true; u.a += dt; if (u.a <= 0) { p.visible = false; continue; } const k = u.a / u.d, rem = Math.exp(-2.6 * u.a); p.visible = true; p.position.set(u.x + u.vx * (1 - rem) / 2.6, u.y + u.vy * (1 - rem) / 2.6, 0); p.rotation.z = u.rz + u.w * u.a; p.scale.setScalar(u.s * Math.min(1, k * 7) * (k < 0.55 ? 1 + 0.25 * k : (1 + 0.25 * k) * Math.max(0, 1 - Math.pow((k - 0.55) / 0.45, 1.6)))); }
      g.visible = bezig;
    },
  };
}
