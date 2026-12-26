// maan.js — de klap tegen de maan: stofwolk, een gloeiend brokstuk naar beneden, de vuurstaart en de schokgolf op de grond. Alles met de hand getekend op een canvas.
import * as THREE from 'three';
import { MAAN, PLANEET, MAAN_STOF } from './physics.js';
import { LAVA, ROOD, isWeg } from './stand.js';
import { brokTex } from './ramp.js';
import { schollen, trekNet } from './scheur.js';
let dakNet = null;
const INK = '#1a0b38', TAU = Math.PI * 2, doek = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const mat = (map, o = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const vlak = new THREE.PlaneGeometry(1, 1);
function wolkje(licht, schaduw) { const [c, x] = doek(320, 320), L = [[160, 150, 88], [92, 172, 58], [226, 176, 62], [118, 108, 56], [200, 104, 60], [160, 214, 60]]; const vul = (k, d, dx = 0, dy = 0) => { x.fillStyle = k; for (const [a, b, r] of L) { x.beginPath(); x.arc(a + dx, b + dy, r + d, 0, TAU); x.fill(); } }; vul(INK, 10); vul(schaduw, 0); x.save(); x.beginPath(); for (const [a, b, r] of L) { x.moveTo(a + r, b); x.arc(a, b, r, 0, TAU); } x.clip(); vul(licht, -6, -14, -20); x.restore(); return tex(c); }
/** één grote, aaneengesloten stofbank vol bollen: dekt het hele beeld af zonder tientallen lagen over elkaar */
const BANK_ONDER = 11, BANK_H = 38;
function bank(zaad) {
  const W = 1536, H = 832, [c, x] = doek(W, H); let k = zaad; const R = () => (k = (k * 16807) % 2147483647) / 2147483647, L = [];
  for (let i = 0; i < 34; i++) { const u = i / 34 * TAU + R() * 0.12, r = 78 + 44 * R(); L.push([W / 2 + Math.cos(u) * (W / 2 - r - 14), H / 2 + Math.sin(u) * (H / 2 - r - 14), r]); } const rand = L.length; for (let i = 0; i < 84; i++) L.push([W * (0.12 + 0.76 * R()), H * (0.15 + 0.70 * R()), 66 + 52 * R()]);
  const vul = (kl, d) => { x.fillStyle = kl; for (const [a, b, r] of L) { x.beginPath(); x.arc(a, b, r + d, 0, TAU); x.fill(); } }; vul(INK, 9); vul('#b79ad2', 0); x.fillRect(W * 0.12, H * 0.16, W * 0.76, H * 0.68);
  L.sort((a, b) => a[1] - b[1]); for (const [a, b, r] of L) { x.fillStyle = '#b79ad2'; x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); x.fillStyle = '#d5bfdc'; x.beginPath(); x.arc(a - r * 0.06, b - r * 0.10, r * 0.90, 0, TAU); x.fill(); x.fillStyle = '#f3e6e2'; x.beginPath(); x.arc(a - r * 0.13, b - r * 0.20, r * 0.76, 0, TAU); x.fill(); x.strokeStyle = '#8d6fb4'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.arc(a, b, r * 0.97, 0.5, 1.9); x.stroke(); }
  return tex(c);
}
// brokstuk van de maan: hoekige steen met kraters; heet = dezelfde steen, roodgloeiend met gele barsten
const VORM = [[-0.92, 0.10], [-0.78, 0.58], [-0.40, 0.86], [0.10, 0.94], [0.58, 0.74], [0.90, 0.36], [0.96, -0.14], [0.70, -0.60], [0.26, -0.92], [-0.30, -0.86], [-0.74, -0.52]];
export function steen(heet) {
  const [c, x] = doek(640, 640), P = (q) => [320 + q[0] * 290, 320 - q[1] * 290], pad = (L) => { x.beginPath(); L.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.closePath(); }, K = heet ? ['#ff3018', '#b01010', '#ffb02a', '#ff6a2a'] : ['#e2cfcf', '#a98ad0', '#c39ac8', '#f6e8dc'];
  x.lineJoin = x.lineCap = 'round'; pad(VORM); x.fillStyle = K[0]; x.fill(); x.save(); x.clip(); x.fillStyle = K[1]; x.beginPath(); [[1.1, 0.7], [0.62, 0.42], [0.40, -0.10], [0.06, -0.44], [-0.9, -0.60], [-0.5, -1.1], [1.1, -1.1]].forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.fill(); x.fillStyle = K[3]; x.beginPath(); [[-0.9, 0.2], [-0.72, 0.62], [-0.36, 0.86], [0.1, 0.92], [-0.2, 0.62], [-0.56, 0.36]].forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.fill();
  for (const [a, b, r] of [[-0.30, 0.22, 0.24], [0.36, 0.40, 0.15], [0.16, -0.30, 0.20], [-0.48, -0.30, 0.12], [0.64, -0.10, 0.11]]) { const [u, v] = P([a, b]); x.fillStyle = K[2]; x.beginPath(); x.ellipse(u, v, r * 290, r * 250, 0, 0, TAU); x.fill(); x.strokeStyle = INK; x.lineWidth = 13; x.beginPath(); x.ellipse(u, v, r * 290, r * 250, 0, 2.7, 5.6); x.stroke(); }
  if (heet) for (const L of [[[-0.9, 0.0], [-0.52, 0.02], [-0.30, -0.12], [-0.02, -0.02], [0.18, 0.12], [0.5, 0.14], [0.9, 0.24]], [[-0.02, -0.02], [-0.10, -0.42], [0.04, -0.62], [-0.02, -0.92]], [[0.18, 0.12], [0.10, 0.52], [0.22, 0.86]]]) for (const [w, k] of [[24, '#ffb01e'], [11, '#fff6b8']]) { x.strokeStyle = k; x.lineWidth = w; x.beginPath(); L.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...P(q))); x.stroke(); }
  x.restore(); pad(VORM); x.strokeStyle = INK; x.lineWidth = 20; x.stroke(); return tex(c);
}
export function vuur() {      // neus onderaan, de staart loopt naar boven in tongen uit
  const [c, x] = doek(512, 1280), lap = (b, h, k, s) => { x.fillStyle = k; x.beginPath(); x.moveTo(256 - b, 1040); x.bezierCurveTo(256 - b, 1040 + b * 1.15, 256 + b, 1040 + b * 1.15, 256 + b, 1040); const N = 5; for (let i = 0; i <= N * 2; i++) { const u = i / (N * 2), px = 256 + b * (1 - 2 * u), top = i % 2 ? 1040 - h * (0.55 + 0.45 * Math.sin(u * Math.PI)) * (0.82 + 0.18 * Math.sin(i * 2.7 + s)) : 1040 - h * 0.34 * Math.sin(u * Math.PI + 0.001); if (i) x.quadraticCurveTo(px + b * 0.10, (top + 1040 - h * 0.3) / 2, px, top); } x.closePath(); x.fill(); };
  lap(238, 1020, INK, 0); lap(226, 1000, '#e02a1e', 0); lap(180, 820, '#ff7a1e', 1); lap(128, 600, '#ffc42e', 2); lap(76, 380, '#fff3a8', 3); return tex(c);
}
// het maanoppervlak als plafond: naadloos herhalend, met een bobbelige onderrand en kraters van onderaf gezien
const TB = 80, TH = 30;
const KLEUR = { licht: '#fffaea', gewoon: '#fff0c8', schaduw: '#e2c0dc', diep: '#a883d4', zee: '#f0d0c4', krater: '#dfb0c2' }, HEET = { licht: '#d2402a', gewoon: '#a8241f', schaduw: '#7a141e', diep: '#4a0a1c', zee: '#8f1a1e', krater: '#7c1520' }, RUWW = 3072, RUWH = 1152;
const vlek = (x, a, b, r, z, plat) => { x.beginPath(); for (let i = 0; i <= 48; i++) { const h = i / 48 * TAU, w = r * (1 + 0.15 * Math.sin(h * 3 + z) + 0.09 * Math.sin(h * 5 + z * 2.3) + 0.04 * Math.sin(h * 11 + z)); x.lineTo(a + Math.cos(h) * w, b + Math.sin(h) * w * plat); } x.closePath(); };
/** de rots zelf, in dezelfde hand als de maan aan de hemel: licht in banen, zeeën, kraters met een opgeworpen rand. Tekent in meters */
function schilderRots(heet) {
  const s = RUWW / TB, [c, x] = doek(RUWW, RUWH), K = heet ? HEET : KLEUR, rand = (u, d) => TH - 2.6 - d + (0.85 * Math.sin(u / TB * TAU * 3) + 0.5 * Math.sin(u / TB * TAU * 7 + 1) + 0.28 * Math.sin(u / TB * TAU * 13 + 2)) * (d > 1 ? 1 + d * 0.05 : 1), vorm = (d) => { x.beginPath(); x.moveTo(0, 0); for (let i = 0; i <= 320; i++) x.lineTo(i / 4, rand(i / 4, d)); x.lineTo(TB, 0); x.closePath(); }, rondom = (u, r, f) => { for (const o of [-TB, 0, TB]) if (u + o > -r && u + o < TB + r) { x.save(); x.translate(u + o, 0); f(); x.restore(); } };
  x.scale(s, s); vorm(-0.42); x.fillStyle = INK; x.fill(); vorm(0); x.fillStyle = K.diep; x.fill(); x.save(); x.clip(); vorm(1.5); x.fillStyle = K.schaduw; x.fill(); vorm(3.4); x.fillStyle = K.gewoon; x.fill(); if (!heet) { vorm(8.6); x.fillStyle = K.licht; x.fill(); }
  x.globalAlpha = 0.85; x.fillStyle = K.zee; for (const [u, v, r, z, p] of [[3, 13, 6, 1, 0.62], [19, 7, 4.5, 2.4, 0.6], [30, 14, 7, 4, 0.6], [43, 8, 5, 5.1, 0.55], [55, 15, 6.5, 0.4, 0.6], [70, 8.5, 5.5, 3.1, 0.6], [12, 21, 7, 2, 0.5], [48, 22, 8, 3, 0.5], [75, 20, 6, 5, 0.5]]) rondom(u, 10, () => { vlek(x, 0, TH - 2.6 - v, r, z, p); x.fill(); });
  x.globalAlpha = heet ? 0.35 : 0.7; x.strokeStyle = K.licht; x.lineCap = 'round'; for (const [u, v, r] of [[34, 9, 4.4], [62, 5.6, 3.9]]) for (let i = 0; i < 13; i++) { const h = i / 13 * TAU + 0.2, l = r * (1.35 + 0.75 * Math.abs(Math.sin(i * 4.7))); x.lineWidth = 0.22; x.beginPath(); x.moveTo(u + Math.cos(h) * r * 1.2, TH - 2.6 - v + Math.sin(h) * r * 0.74); x.lineTo(u + Math.cos(h) * l, TH - 2.6 - v + Math.sin(h) * l * 0.62); x.stroke(); } x.globalAlpha = 1;
  for (const [u, v, r] of [[7, 5.2, 3.2], [17, 10.5, 2.0], [25, 4.6, 2.3], [34, 9.0, 4.4], [46, 4.4, 2.6], [54, 11.0, 2.3], [62, 5.6, 3.9], [73, 9.8, 2.6], [40, 17, 2.8], [12, 18, 3.4], [68, 18, 3.2], [26, 20, 2.4], [55, 19.5, 2.6], [30, 2.9, 0.9], [20, 3.2, 0.7], [52, 2.8, 0.8], [2, 9.4, 1.1], [49, 13.8, 1.0], [22, 13.5, 1.2], [66, 12.6, 1.0], [78, 4.8, 1.0], [59, 14.6, 0.8]]) rondom(u, r * 1.3, () => {
    x.translate(0, TH - 2.6 - v); x.scale(1, 0.62); const el = (kl, f, dx = 0, dy = 0) => { x.fillStyle = kl; x.beginPath(); x.arc(dx * r, dy * r, r * f, 0, TAU); x.fill(); }; el(K.licht, 1.16, -0.05, 0.09); el(K.diep, 1.03, 0.02, -0.03); el(K.krater, 0.92, 0.10, 0.16); if (r > 1.6) { el(K.zee, 0.54, 0.20, 0.30); if (r > 2.9) { el(K.schaduw, 0.17, 0.10, 0.12); el(K.licht, 0.13, 0.07, 0.07); } }
    if (r > 0.75) { x.strokeStyle = heet ? '#2e0614' : INK; x.lineWidth = Math.min(0.34, r * 0.16); x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, r * 1.02, 2.9, 5.7); x.stroke(); } });
  for (let i = 0; i < 230; i++) { const R = (k) => { const q = Math.sin(i * 91.7 + k * 47.3) * 43758.5453; return q - Math.floor(q); }, r = 0.07 + 0.17 * R(3) ** 2; x.globalAlpha = 0.6; x.fillStyle = i % 3 ? K.diep : K.licht; x.beginPath(); x.ellipse(R(1) * TB, 3 + R(2) * 25, r * 1.5, r, 0, 0, TAU); x.fill(); }
  x.globalAlpha = 0.5; x.strokeStyle = K.diep; x.lineWidth = 0.13; for (let i = 0; i < 40; i++) { const a = (i * 0.618 % 1) * TB, b = 5 + (i * 0.377 % 1) * 20, l = 0.7 + (i * 0.71 % 1) * 1.5; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l * 0.5, b + 0.35, a + l, b); x.stroke(); } x.globalAlpha = 1; x.restore(); return c;
}
let gaafDak = null, gaafHeet = null;
function plafondTex() { gaafDak ||= schilderRots(false); const [c, x] = doek(RUWW, RUWH); x.drawImage(gaafDak, 0, 0); const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
const hapB = (i) => TH - 2.6 - (i >= 10 ? 2 : 0), hapU = (i) => (i * 0.382 * TB + 9) % TB;
/** barsten in het plafond, elke klap een erbij; de laatste zit precies waar Snuf hem raakte. Vanaf tien klappen zie je er lava doorheen, na twintig gloeit alles */
const onderlijn = (u, d) => TH - 2.6 - d + 0.85 * Math.sin(u / TB * TAU * 3) + 0.5 * Math.sin(u / TB * TAU * 7 + 1) + 0.28 * Math.sin(u / TB * TAU * 13 + 2);
function* scheurDeel(t, n) {
  const c = t.image, x = c.getContext('2d'), s = c.width / TB, lava = n >= LAVA, rood = n >= ROOD, u = lava ? Math.min(1, (n - LAVA + 1) / 10) : 0; if (rood) gaafHeet ||= schilderRots(true);
  x.globalCompositeOperation = 'copy'; x.drawImage(rood ? gaafHeet : gaafDak, 0, 0); x.globalCompositeOperation = 'source-atop';
  const L = []; for (let i = 0; i < n; i++) for (const o of [-TB, 0, TB]) { const a = hapU(i) + o, r = 3.5 + (i * 3 % 4) * 0.45, b = hapB(i); if (a < -12 || a > TB + 12) continue; L.push([a, b, r]); if (b < TH - 3) L.push([a, b + 3, r]); for (let j = -2; j <= 2; j++) { const q = -Math.PI / 2 + j * 0.62; L.push([a + Math.cos(q) * r * 0.86, b + Math.sin(q) * r * 0.86, r * 0.40]); } }
  const vul = (k, e, y = x, dy = 0) => { y.fillStyle = k; for (const [a, b, r] of L) { y.beginPath(); y.arc(a * s, (b + dy) * s, (r + e) * s, 0, TAU); y.fill(); } }, K = Array.from({ length: n }, (_, i) => [hapU(i), hapB(i) - 3.5, 7.5 + Math.min(8, (n - i) * 0.7)]);
  const waas = (al, f) => { const [g, y] = doek(c.width, c.height); f(y); x.save(); x.globalAlpha = al; x.drawImage(g, 0, 0); x.restore(); };
  yield;
  // rond elke hap welft de rots naar binnen: twee banen schaduw, net als aan de nachtkant van de bol
  if (n) { const S = rood ? HEET : KLEUR; waas(0.75, (y) => vul(S.schaduw, 2.7, y)); yield; waas(0.85, (y) => vul(S.diep, 1.35, y)); x.fillStyle = INK; x.beginPath(); for (const d of [-0.42, 0]) { x.moveTo(0, 0); for (let i = 0; i <= 320; i++) x.lineTo(i / 4 * s, onderlijn(i / 4, d) * s); x.lineTo(c.width, 0); x.closePath(); } x.fill('evenodd'); }
  yield;
  // waar de lava komt, wordt de korst heet en donker
  if (lava && !rood) for (const [f, kl, al] of [[1.05, '#ff8a4a', 0.24], [0.74, '#e2502e', 0.24], [0.46, '#8a1c2c', 0.32]]) { yield; waas(al, (y) => { y.fillStyle = kl; for (const [i, [a, b, r]] of K.entries()) for (const o of [-TB, 0, TB]) { vlek(y, (a + o) * s, (b - 1.5) * s, r * f * (0.62 + 0.38 * u) * s, i * 2 + 1, 0.72); y.fill(); } }); }
  dakNet ||= schollen(TB, TH + 2, 7.2, 3, true); const open = (a, b, plus = 0) => { let w = 0; for (const [p, v, r] of K) { let q = Math.abs(a - p) % TB; q = Math.min(q, TB - q); const l = Math.hypot(q, b - v) / (r + plus); if (l < 1) w = Math.max(w, Math.pow(1 - l, 0.55)); } return w; };
  x.save(); x.scale(s, s); if (n && !rood) trekNet(x, dakNet, (a, b) => open(a, b, lava ? 9 : 4), lava ? 0.24 : 0.20, 0, '#5a2038');      // haarscheuren lopen vooruit
  x.restore(); yield; x.save(); x.scale(s, s); if (n) trekNet(x, dakNet, (a, b) => { let w = Math.max(open(a, b), rood ? 0.58 : 0); if (lava && w > 0) for (let i = 0; i < 9; i++) { const q = Math.hypot(((a - i * 9.3 - 3 + TB * 1.5) % TB) - TB / 2, b - (TH - 7 - (i * 5 % 4) * 1.7)); if (q < 3.2) w *= 1 + (rood ? 1 : 0.4 + 0.6 * u) * (1 - q / 3.2); } return w; }, lava ? (rood ? 1.45 : 0.92 + 0.05 * (n - LAVA)) : 0.58, lava ? 1 : 0, rood ? '#2e0614' : lava ? '#5a1020' : INK); x.restore();
  yield;
  // de happen: elke klap neemt er één uit de onderrand, met tandafdrukken; is er lava, dan gloeit de beet na, anders vangt de rand licht
  if (lava) { vul(rood ? '#2e0614' : '#5a1020', 1.05); vul('#d42410', 0.80); vul('#ff6a12', 0.62); vul('#ffb81c', 0.42); vul(INK, 0.26); } else { waas(0.62, (y) => { vul('#ffffff', 0.68, y); }); vul(INK, 0.5); }
  x.globalCompositeOperation = 'destination-out'; vul('#000', 0); x.globalCompositeOperation = 'source-over'; t.needsUpdate = true;
}
/** in één keer (bij de start), of in hapjes: dan elk beeld een stukje, onzichtbaar achter de stofwolk */
function scheurUit(t, n, rustig) { if (t.hap === n) return; t.hap = n; const g = scheurDeel(t, n); if (rustig) t.werk = g; else { t.werk = null; while (!g.next().done); } }
/** de onderkant van de planeet: warme banden, wervelstormen en brokken van zijn ring */
function planeetTex() {
  const W = 3072, H = 1152, s = W / TB, [c, x] = doek(W, H), golf = (u, k, a) => a * Math.sin(u / TB * TAU * k + k), rand = (u, d) => (TH - 3.4 - d + golf(u, 2, 0.9) + golf(u, 5, 0.4)) * s, vorm = (d) => { x.beginPath(); x.moveTo(0, 0); for (let i = 0; i <= 320; i++) x.lineTo(i / 320 * W, rand(i / 320 * TB, d)); x.lineTo(W, 0); x.closePath(); x.fill(); };
  for (const [d, k] of [[-0.5, INK], [0, '#c42a5c'], [1.7, '#f0566a'], [4.4, '#ff8a4a'], [7.2, '#ffc266'], [9.6, '#ff8a4a'], [12.6, '#f0566a'], [15.0, '#ffc266'], [18.5, '#ff8a4a'], [22.5, '#f0566a']]) { x.fillStyle = k; vorm(d); }
  for (const [u, v, r] of [[14, 8.2, 3.2], [47, 13.5, 4.4], [66, 6.4, 2.4], [32, 19, 2.6]]) for (const [f, k] of [[1.12, INK], [1, '#c42a5c'], [0.66, '#ff8a4a'], [0.34, '#fff0c0']]) { x.fillStyle = k; x.beginPath(); x.ellipse(u * s, (TH - 3.4 - v) * s, r * f * s, r * f * 0.5 * s, 0, 0, TAU); x.fill(); }
  for (let i = 0; i < 16; i++) { const u = (i * 5.0 + 2 * Math.sin(i * 3.3) + 2) , r = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.9)), v = TH - 1.7 + 0.8 * Math.sin(i * 2.3); for (const [f, k] of [[0.28, INK], [0, i % 2 ? '#6ff0e0' : '#b8fff0']]) { x.fillStyle = k; x.beginPath(); for (let j = 0; j < 7; j++) { const a = j / 7 * TAU + i, q = (r + f) * (0.8 + 0.2 * Math.sin(j * 2.7 + i)); x.lineTo((u + Math.cos(a) * q * 1.25) * s, (v + Math.sin(a) * q * 0.8) * s); } x.closePath(); x.fill(); } }
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
export function maakMaan(scene) {
  const stroom = { value: 0 }; let licht = null, stand = 0, schuif = 0, hoogte = MAAN, planTex = null, maanTex = null; const kies = (rustig) => { if (!dak) return; if (hoogte > MAAN) { if (!planTex) { planTex = planeetTex(); planTex.repeat.x = 3; } dak.material.map = planTex; } else { dak.material.map = maanTex; scheurUit(maanTex, Math.min(stand, ROOD), rustig); } };
  let klaar = null; const g = new THREE.Group(); g.visible = false; g.name = 'maanklap'; scene.add(g); let dak = null; const maakDak = () => { const dm = mat(plafondTex(), { depthTest: true }); dm.onBeforeCompile = (S) => { S.uniforms.uT = stroom; S.fragmentShader = S.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 c = diffuseColor.rgb; float lv = smoothstep(0.72, 0.95, c.r) * smoothstep(0.075, 0.16, c.g) * (1.0 - smoothstep(0.10, 0.30, c.b)); vec2 p = vMapUv * vec2(80.0, 30.0); float f = sin(p.x * 1.1 + 1.6 * sin(p.y * 0.8 + uT * 0.7) - uT * 1.9) * sin(p.y * 1.3 - uT * 1.3 + p.x * 0.4); diffuseColor.rgb = mix(c, f > 0.0 ? mix(c, vec3(1.0, 0.62, 0.06), f * 0.7) : c * (1.0 + 0.45 * f), lv); }'); }; dak = new THREE.Mesh(new THREE.PlaneGeometry(TB * 3, TH), dm); const gc = doek(4, 256), gg = gc[1].createLinearGradient(0, 0, 0, 256); gg.addColorStop(0, 'rgba(255,120,30,0)'); gg.addColorStop(0.16, 'rgba(255,110,30,.62)'); gg.addColorStop(0.60, 'rgba(255,60,20,.20)'); gg.addColorStop(1, 'rgba(255,40,20,0)'); gc[1].fillStyle = gg; gc[1].fillRect(0, 0, 4, 256); licht = new THREE.Mesh(new THREE.PlaneGeometry(TB * 3, 30), mat(tex(gc[0]), { depthTest: true, blending: THREE.AdditiveBlending })); licht.renderOrder = -51; licht.frustumCulled = false; licht.visible = false; scene.add(licht); dak.material.map.repeat.x = 3; dak.renderOrder = -50; dak.frustumCulled = false; dak.visible = false; dak.name = 'maandak'; scene.add(dak); maanTex = dak.material.map; kies(); };
  const bouw = () => {
    const G = klaar = { puf: [], t: 0 }, zet = (m, orde) => { const q = new THREE.Mesh(vlak, m); q.renderOrder = orde; q.frustumCulled = false; q.visible = false; g.add(q); return q; };
    const mm = mat(wolkje('#f3e6e2', '#b79ad2')), ma = mat(wolkje('#ffd9a0', '#c8763e')); G.mm = mm; G.ma = ma;
    G.staart = zet(mat(vuur(), { depthTest: true }), 2.30); G.koud = zet(mat(brokTex(1, 0), { depthTest: true }), 2.40); G.heet = zet(mat(brokTex(1, 1), { depthTest: true }), 2.41);      // achter Snuf: hij zit er bovenop
    G.golf = [['#ffffff', 1.0], ['#ffd23a', 0.93], ['#ff6a2a', 0.84]].map(([k, r], i) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.10, r, 72, 1, 0, Math.PI), new THREE.MeshBasicMaterial({ color: k, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.renderOrder = 4.2 + i * 0.01; m.frustumCulled = false; m.visible = false; m.userData.r = r; g.add(m); return m; });
    G.bank = [zet(mat(bank(5)), 5.8), zet(mat(bank(77)), 5.7)];
    for (let i = 0; i < 64; i++) { const q = zet(mm, 6 + i * 0.001); q.userData = { a: 9 }; G.puf.push(q); }
  };
  const puf = (n, x, y, o) => { if (!klaar) bouw(); let k = 0; for (const q of klaar.puf) { const u = q.userData; if (u.a < u.d || k >= n) continue; const h = o.hoek ? o.hoek[0] + Math.random() * (o.hoek[1] - o.hoek[0]) : Math.random() * TAU, v = o.v * (0.35 + 0.75 * Math.random()); Object.assign(u, { m: 0, a: -Math.random() * (o.wacht || 0), d: o.d * (0.75 + 0.5 * Math.random()), x: x + Math.cos(h) * o.r * Math.random(), y: y + Math.sin(h) * o.r * Math.random(), vx: Math.cos(h) * v, vy: Math.sin(h) * v, s: o.s * (0.6 + 0.7 * Math.random()), rz: Math.random() * TAU, w: (Math.random() - 0.5) * 1.6, vol: o.volg || 0 }); q.material = o.aarde ? klaar.ma : klaar.mm; k++; } g.visible = true; };
  return {
    /** x = midden van het beeld, b = beeldbreedte: eerst een klap van wolken, daarna blijft het twee seconden stuiven */
    raak(x, y, b = 62) { puf(26, x - b * 0.15, y + 1, { v: 62, r: 11, d: 1.2, s: 17, wacht: 0.14, hoek: [-3.5, 0.36] }); klaar.st = { x, b, T: 0, puf: 0, val: -1 }; },
    /** het brok zakt door de wolk heen naar beneden */
    /** n klappen gehad; x = waar de laatste zat */
    zetStand(n, x) { stand = n; if (n && x !== undefined) schuif = x - hapU(Math.min(n, ROOD) - 1); hoogte = isWeg(n) && x === undefined ? PLANEET : MAAN; kies(x !== undefined); },
    /** hoogte van de onderrand van de maan bij x, of null als hij daar niet hangt */
    onderkant(x) { if (!dak || !dak.visible || hoogte > MAAN) return null; let u = ((x - dak.position.x + TB * 1.5) % TB + TB) % TB, v = TH - 2.6 + 0.85 * Math.sin(u / TB * TAU * 3) + 0.5 * Math.sin(u / TB * TAU * 7 + 1) + 0.28 * Math.sin(u / TB * TAU * 13 + 2); for (let i = 0; i < Math.min(stand, ROOD); i++) { let q = Math.abs(hapU(i) - u); q = Math.min(q, TB - q); const r = 3.5 + (i * 3 % 4) * 0.45 + 0.4; if (q < r) v = Math.min(v, hapB(i) - Math.sqrt(r * r - q * q)); } return dak.position.y + TH / 2 - v; },
    door(x) { if (klaar && klaar.st) { klaar.st.val = 0; klaar.st.gx = x; klaar.st.uit = 0; } },
    slag(x) { puf(44, x, 0, { v: 34, r: 8, d: 1.15, s: 11, hoek: [0.05, 3.09], aarde: 1, wacht: 0.10 }); },
    warm(aan) { if (!klaar) bouw(); if (!dak) maakDak(); dak.visible = licht.visible = aan; g.visible = aan; for (const q of g.children) q.visible = aan; },
    /** s = de simulatie; x, y = Snuf; geeft terug of hij het brokstuk berijdt */
    sync(s, x, y, dt, t, xk, cam) {
      if (maanTex && maanTex.werk && maanTex.werk.next().done) maanTex.werk = null;
      if (s && (hoogte > MAAN) !== s.weg && s.mode !== 'maan') { hoogte = s.weg ? PLANEET : MAAN; kies(); }      // de maan is net gebroken: voortaan hangt daarboven de planeet
      if (s && cam && cam.y > hoogte - 45 && !(s.mode === 'maan' && s.fase === 2)) {      // tijdens de val is de maan even helemaal weg
        if (!dak) maakDak(); dak.visible = true; dak.position.set(Math.round((cam.x - schuif - TB / 2) / TB) * TB + schuif + TB / 2, hoogte + 2.6 + TH / 2 - 2.6 + 0.72 - (hoogte > MAAN ? 0 : Math.min(6.8, Math.max(0, Math.min(stand, ROOD) - 4) * 0.72)), -3); stroom.value = t % 1000; licht.visible = hoogte === MAAN && stand >= LAVA; if (licht.visible) { licht.position.set(dak.position.x, dak.position.y - TH / 2 + 15 - 15, -3.2); licht.material.opacity = (stand >= ROOD ? 1 : 0.55 + 0.03 * (stand - LAVA)) * (0.92 + 0.08 * Math.sin(t * 3.1)); } } else if (dak) dak.visible = licht.visible = false;
     
      const M = s && s.mode === 'maan'; if (!M && !g.visible) return; if (!klaar) bouw(); const K = klaar; let bezig = M;
      const S = K.st; if (S) {
        const dx = S.hx === undefined ? 0 : x - S.hx; S.hx = x; S.x += dx; for (const q of K.puf) { const u = q.userData; if (u.x !== undefined && u.a < u.d) { const m = Math.abs(dx) > 12 ? dx : dx * 0.97; u.x += m; } }      // de wolk vliegt met je mee, de losse plukken blijven een tikje achter
        S.T += dt; if (S.val >= 0) S.val += dt; bezig = true; const op = Math.min(1, S.T / 0.42), pop = 1 - Math.pow(1 - op, 3), weg = S.val > 2.1 ? Math.max(0, 1 - (S.val - 2.1) / 0.7) : 1;
        K.bank.forEach((q, i) => { const w = S.b * (i ? 1.75 : 1.62) * pop * (0.35 + 0.65 * weg), h = BANK_H * (i ? 1.0 : 0.94) * pop * (0.35 + 0.65 * weg); q.visible = weg > 0; q.scale.set(w * (1 + 0.018 * Math.sin(S.T * (i ? 2.1 : 2.9) + i)), h * (1 + 0.025 * Math.sin(S.T * (i ? 3.1 : 2.3) + 2 * i)), 1); q.position.set(S.x + (i ? 1.6 : -1.6) * Math.sin(S.T * 1.3), hoogte - BANK_ONDER + BANK_H * 0.5 * pop + (i ? 1.0 : 0), 0); });
        S.puf -= dt; if (S.T > 0.15 && S.T < MAAN_STOF + 0.9 && S.puf <= 0) { S.puf = 0.075; const u = Math.random() - 0.5; puf(1, S.x + u * S.b * 0.95, hoogte - BANK_ONDER + 3 + Math.random() * 3, { v: 7, r: 2, d: 1.05, s: 8.5, hoek: [-2.6, -0.5] }); puf(1, S.x + (Math.random() - 0.5) * S.b * 0.9, hoogte + (Math.random() - 0.3) * 11, { v: 9, r: 3, d: 1.1, s: 12 }); }      // het blijft borrelen
        if (S.val >= 0 && y < hoogte - BANK_ONDER + 7 && S.uit < 3 && M) {      // het brok breekt door de onderkant: wolkjes schieten opzij en omlaag
          const n = S.uit++; if (n === 0) for (const p of K.puf) { const u = p.userData, dx = p.position.x - x; if (u.a > 0 && u.a < u.d && Math.abs(dx) < 15 && p.position.y < hoogte) { const v = (dx < 0 ? -1 : 1) * (16 + 10 * Math.random()); Object.assign(u, { x: p.position.x, y: p.position.y, vx: v, vy: -7 - 6 * Math.random(), m: 0, d: u.a + 0.9, w: v * 0.08 }); } }
          for (const k of [-1, 1]) puf(5, x + k * 3.2, hoogte - BANK_ONDER + 3 - n * 2.4, { v: 30 - n * 5, r: 1.6, d: 0.95, s: 5.6 - n * 0.7, wacht: 0.05, hoek: k < 0 ? [-3.35, -2.2] : [-0.94, 0.2] });
        }
        if (S.val >= 0 && S.val < 1.9 && y < hoogte - BANK_ONDER) { S.spoor = (S.spoor || 0) - dt; if (S.spoor <= 0) { S.spoor = 0.05; puf(1, x, y + 7, { v: 3, r: 1.6, d: 0.6, s: 4.2 }); } }      // een sliert stof achter hem aan
        if (S.val > 2.9 || !M) { K.st = null; K.bank.forEach((q) => { q.visible = false; }); }
      }
      const val = M && s.fase === 2, heet = val ? Math.max(0, Math.min(1, s.heet)) : 0; K.koud.visible = K.heet.visible = val; K.staart.visible = val && heet > 0.03; g.visible = true;
      if (val) { K.koud.material.color.setHex(s.weg ? 0xffa878 : 0xffffff); const vx = s.vx * xk, h = Math.atan2(s.vy, vx), c = Math.cos(h), q = Math.sin(h), tril = 0.10 * Math.sin(t * 83), bx = x + c * 2.5 + tril, by = y + 0.9 + q * 2.5; for (const m of [K.koud, K.heet]) { m.position.set(bx, by + 0.36, -1.5); m.rotation.z = 0.25; m.scale.setScalar(6.6); } K.heet.material.opacity = heet; const L = (13 + 12 * heet) * (1 + 0.07 * Math.sin(t * 61)), B = 6.2 + 3.4 * heet + 0.3 * Math.sin(t * 47); K.staart.rotation.z = h + Math.PI / 2; K.staart.scale.set(B, L, 1); K.staart.position.set(bx - c * L * 0.27, by - q * L * 0.27 + 0.38, -1.6); K.staart.material.opacity = Math.min(1, heet * 5); }
      const w = M && s.fase === 3 ? s.golf : 0; for (const m of K.golf) { m.visible = w > 0; if (w > 0) { m.position.set(s.klapX, 0, 0); m.scale.set(w, w * 0.62, 1); m.material.opacity = Math.max(0, 1 - Math.pow(w / 82, 3)); } }
      for (const p of K.puf) { const u = p.userData; if (!(u.a < u.d)) { p.visible = false; continue; } bezig = true; u.a += dt; if (u.a <= 0) { p.visible = false; continue; } u.m += dt; const k = u.a / u.d, rem = Math.exp(-2.6 * u.m); p.visible = true; p.position.set(u.x + u.vx * (1 - rem) / 2.6, u.y + u.vy * (1 - rem) / 2.6, 0); p.rotation.z = u.rz + u.w * u.a; p.scale.setScalar(u.s * Math.min(1, k * 7) * (k < 0.55 ? 1 + 0.25 * k : (1 + 0.25 * k) * Math.max(0, 1 - Math.pow((k - 0.55) / 0.45, 1.6)))); }
      g.visible = bezig;
    },
  };
}
