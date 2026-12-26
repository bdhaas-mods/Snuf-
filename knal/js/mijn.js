// mijn.js — de mijn van de Geldkar: heuvel met poort, gang naar beneden, vier sporen, zakken geld en ingestorte stukken.
// Alles in mijnmaat: u = meters in de mijn (0 = poort), y = hoogte. De mijn schuift in zijn eigen tempo voorbij (zie physics.js), los van de weg erboven.
import * as THREE from 'three';
import { MIJN } from './physics.js';
import { AARDE_Z } from './world.js';
const INK = '#1c0f33', PP = 72;
const doek = (w, h, f, k = PP) => { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.scale(k, k); x.lineJoin = x.lineCap = 'round'; f(x, w, h); return c; };
const pad = (x, P) => { x.beginPath(); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); };
/** vlak met inktrand; licht = streep langs de bovenkant */
const vlak = (x, P, k, w = 0.13, licht) => { pad(x, P); x.fillStyle = k; x.fill(); if (licht) { x.save(); x.clip(); licht(); x.restore(); pad(x, P); } if (w) { x.strokeStyle = INK; x.lineWidth = w; x.stroke(); } };
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function balk(x, x0, y0, x1, y1, d, k = '#a8683a') {      // ruwe houten balk
  const L = Math.hypot(x1 - x0, y1 - y0); x.save(); x.translate(x0, y0); x.rotate(Math.atan2(y1 - y0, x1 - x0)); const h = d / 2;
  vlak(x, [[0, -h], [L * 0.5, -h * 1.08], [L, -h * 0.94], [L, h], [L * 0.4, h * 1.06], [0, h * 0.96]], k, 0.11, () => { x.fillStyle = 'rgba(255,214,150,.32)'; x.fillRect(0, -h, L, d * 0.26); x.fillStyle = 'rgba(40,12,40,.30)'; x.fillRect(0, h * 0.45, L, d); x.strokeStyle = 'rgba(60,24,30,.55)'; x.lineWidth = 0.04; for (let i = 0.5; i < L; i += 1.3) { x.beginPath(); x.moveTo(i, 0.02 * d); x.lineTo(i + 0.7, 0.10 * d); x.stroke(); } });
  x.fillStyle = INK; for (const a of [0.24, L - 0.24]) { x.beginPath(); x.arc(a, 0, 0.06, 0, 7); x.fill(); } x.restore();
}
function steen(x, cx, cy, r, R, k = ['#8d8aa8', '#625d80', '#b9b7cf']) {
  const n = 7, a0 = R() * 6, P = Array.from({ length: n }, (_, i) => { const a = a0 + i / n * 6.283, q = r * (0.84 + R() * 0.26); return [cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.9]; });
  vlak(x, P, k[0], 0.13, () => { x.fillStyle = k[1]; pad(x, P.map(([a, b]) => [a + r * 0.28, b + r * 0.62])); x.fill(); x.fillStyle = k[2]; pad(x, P.map(([a, b]) => [cx - r * 0.30 + (a - cx) * 0.42, cy - r * 0.40 + (b - cy) * 0.34])); x.fill(); });
}
const gloed = (x, a, b, r, k) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, k); g.addColorStop(1, 'rgba(255,190,90,0)'); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); };
const WH = 23, TB = 32, VL = (n) => 5.15 + 5.6 * n;      // hoogte en breedte van de tegel met de verre grot
const ZW = [['#35e0d0', '#b8fff2', '53,224,208', '#1c8f9c'], ['#ff6fd0', '#ffd0f2', '255,111,208', '#a8379a'], ['#8dff6a', '#e8ffc0', '141,255,106', '#3f9f4a'], ['#ffb84a', '#fff0b0', '255,184,74', '#c06a2a'], ['#8f8bff', '#dcdaff', '143,139,255', '#5148c0']];
const licht = (x, a, b, r, rgb, k) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, 'rgba(' + rgb + ',' + k + ')'); g.addColorStop(0.45, 'rgba(' + rgb + ',' + k * 0.35 + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); x.fillStyle = g; x.fillRect(a - r, b - r, 2 * r, 2 * r); };
/** lichtgevende paddenstoel: voet op (a, b), hoogte h */
function glim(x, a, b, h, k, scheef = 0, inkt = 0.09) {
  const [c, l, rgb, d] = ZW[k], r = h * 0.52, tx = a + scheef * h, ty = b - h; licht(x, tx, ty + r * 0.2, h * 1.5, rgb, 0.50);
  x.beginPath(); x.moveTo(a - h * 0.10, b); x.quadraticCurveTo(a - h * 0.05, b - h * 0.5, tx - h * 0.08, ty + r * 0.35); x.lineTo(tx + h * 0.09, ty + r * 0.35); x.quadraticCurveTo(a + h * 0.10, b - h * 0.5, a + h * 0.13, b); x.closePath(); x.fillStyle = l; x.fill(); x.strokeStyle = INK; x.lineWidth = inkt; x.stroke();
  x.beginPath(); x.moveTo(tx - r, ty + r * 0.42); x.bezierCurveTo(tx - r * 0.95, ty - r * 0.62, tx + r * 0.95, ty - r * 0.62, tx + r, ty + r * 0.42); x.quadraticCurveTo(tx, ty + r * 0.72, tx - r, ty + r * 0.42); x.closePath(); x.fillStyle = c; x.fill(); x.save(); x.clip(); x.fillStyle = d; x.beginPath(); x.ellipse(tx + r * 0.35, ty + r * 0.75, r * 1.15, r * 0.52, 0.1, 0, 7); x.fill(); x.fillStyle = l; for (const [u, v, q] of [[-0.45, 0.05, 0.17], [0.05, -0.16, 0.21], [0.52, 0.08, 0.13]]) { x.beginPath(); x.ellipse(tx + u * r, ty + v * r, q * r, q * r * 0.75, 0, 0, 7); x.fill(); } x.restore(); x.stroke();
}
function kristal(x, a, b, s, k) {
  const [c, l, rgb, d] = ZW[k]; licht(x, a, b - 0.7 * s, 2.3 * s, rgb, 0.42);
  for (const [dx, q, z, w] of [[-0.62, 0.95, -0.55, 0.24], [0.60, 1.05, 0.5, 0.26], [-0.26, 1.45, -0.18, 0.30], [0.22, 1.9, 0.1, 0.34]]) { x.save(); x.translate(a + dx * s, b + 0.12 * s); x.rotate(z); x.scale(s, s); vlak(x, [[-w, 0], [-w * 1.05, -q * 0.68], [0, -q], [w, -q * 0.70], [w, 0]], c, 0.09, () => { x.fillStyle = d; x.fillRect(w * 0.15, -q, w, q); x.fillStyle = l; x.beginPath(); x.moveTo(-w * 0.8, -0.1); x.lineTo(-w * 0.8, -q * 0.66); x.lineTo(-w * 0.35, -q * 0.80); x.lineTo(-w * 0.35, -0.1); x.fill(); }); x.restore(); }
}
/** verre grot, ziet je door de gaten in de wand: reuzenzwammen in de nevel, zuilen en een ondergronds meer */
function verte(x, w, h) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#241046'); g.addColorStop(0.45, '#1d2f6a'); g.addColorStop(0.8, '#146a7c'); g.addColorStop(1, '#1b8f8a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const R = rng(37), keer = (f) => { for (const d of [-w, 0, w]) { x.save(); x.translate(d, 0); f(); x.restore(); } };
  for (const [laag, n, k0, kop] of [[0, 22, '#2c3a80', 0.45], [1, 20, '#232c6a', 0.7], [2, 18, '#1d2058', 1]]) for (let i = 0; i < n; i++) {
    const a = (i + 0.2 + 0.6 * R()) / n * w, vl = VL((i + laag) % 4) - 0.5, H = 1.1 + R() * 1.1 + laag * 0.3, b = vl, q = Math.floor(R() * 5), r = H * (0.40 + 0.14 * R()), [c, l, rgb] = ZW[q];
    keer(() => { licht(x, a, b - H, r * 2.4, rgb, 0.20 + 0.10 * laag); x.fillStyle = k0; x.beginPath(); x.moveTo(a - H * 0.09, b + 3); x.quadraticCurveTo(a - H * 0.05, b - H * 0.5, a - H * 0.06, b - H + 0.2); x.lineTo(a + H * 0.06, b - H + 0.2); x.quadraticCurveTo(a + H * 0.06, b - H * 0.5, a + H * 0.12, b + 3); x.fill();
      x.globalAlpha = 0.42 + 0.20 * kop; x.fillStyle = c; x.beginPath(); x.moveTo(a - r, b - H + r * 0.35); x.bezierCurveTo(a - r * 0.9, b - H - r * 0.6, a + r * 0.9, b - H - r * 0.6, a + r, b - H + r * 0.35); x.quadraticCurveTo(a, b - H + r * 0.62, a - r, b - H + r * 0.35); x.fill(); x.globalAlpha = 0.5 * kop; x.fillStyle = l; x.beginPath(); x.ellipse(a, b - H + r * 0.40, r * 0.80, r * 0.11, 0, 0, 7); x.fill(); x.globalAlpha = 1; }); }
  for (let i = 0; i < 26; i++) { const a = R() * w, b = R() * 4.5, l = 0.5 + R() * 2.0; keer(() => { x.fillStyle = '#170c38'; x.beginPath(); x.moveTo(a - 0.35, -0.1); x.lineTo(a, b * 0.4 + l); x.lineTo(a + 0.35, -0.1); x.fill(); }); }
  const y0 = h - 2.6, m = x.createLinearGradient(0, y0, 0, h); m.addColorStop(0, 'rgba(120,255,240,.55)'); m.addColorStop(1, 'rgba(30,110,160,.75)'); x.fillStyle = m; x.fillRect(0, y0, w, h - y0); x.fillStyle = 'rgba(220,255,250,.55)'; for (let i = 0; i < 40; i++) { const a = R() * w, b = y0 + 0.1 + R() * 2.3, l = 0.4 + R() * 1.5; keer(() => { x.fillRect(a, b, l, 0.07); }); }
}
function poort(x) {      // houten poort, voorkant van de heuvel; 8 x 8, grond op y = 6.6
  const g = 7.2; balk(x, 1.5, g, 1.7, 1.7, 0.85); balk(x, 6.4, g, 6.2, 1.7, 0.85); balk(x, 0.7, 1.7, 7.2, 1.55, 1.0, '#bb7742'); balk(x, 1.8, 3.4, 3.1, 1.9, 0.5, '#8f5733'); balk(x, 6.1, 3.4, 4.8, 1.9, 0.5, '#8f5733');
  vlak(x, [[2.0, 0.35], [5.9, 0.2], [6.0, 1.5], [2.1, 1.65]], '#d99a55', 0.13, () => { x.fillStyle = 'rgba(255,230,170,.4)'; x.fillRect(1.9, 0.2, 5, 0.35); }); x.font = '900 1.0px knal, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(4, 0.98); x.rotate(-0.035); x.lineWidth = 0.26; x.strokeStyle = INK; x.strokeText('MINE', 0, 0); x.fillStyle = '#fff3cc'; x.fillText('MINE', 0, 0); x.restore();
}
function puin(x) {      // ingestort stuk: stenen, geknakte balken en een kromme rail; 8 x 6.2, spoor op y = 5.6
  const R = rng(19), G = ['#a7683d', '#6d3d32', '#d29a5e'];
  balk(x, 0.7, 5.3, 2.9, 1.2, 0.5, '#8a5236'); balk(x, 7.2, 5.4, 5.0, 0.9, 0.55, '#a8683a');
  for (const [a, b, r, w] of [[4.2, 1.5, 0.95], [3.0, 2.6, 0.95, 1], [5.3, 2.5, 1.1], [2.0, 3.9, 1.05], [3.9, 3.5, 1.25], [5.9, 3.9, 1.15, 1], [1.0, 5.0, 0.72, 1], [2.7, 5.0, 0.95], [4.6, 5.0, 1.0], [6.4, 5.1, 0.85], [7.35, 5.35, 0.5]]) steen(x, a, b, r, R, w ? G : undefined);
  balk(x, 1.2, 2.4, 5.4, 4.4, 0.5, '#bb7742'); for (const [k, w] of [[INK, 0.36], ['#c9d3ea', 0.16]]) { x.strokeStyle = k; x.lineWidth = w; x.beginPath(); x.moveTo(-0.2, 5.62); x.quadraticCurveTo(1.0, 5.6, 0.9, 4.1); x.stroke(); }
}
function zak(x) {      // dikke geldzak; 4.4 x 4.8, onderkant op y = 4.6
  gloed(x, 2.2, 2.6, 2.2, 'rgba(255,220,110,.55)');
  for (const [a, b, z] of [[1.55, 0.85, -0.45], [2.75, 0.75, 0.4], [2.15, 0.55, 0]]) { x.save(); x.translate(a, b); x.rotate(z); vlak(x, [[-0.34, -0.5], [0.34, -0.5], [0.34, 0.6], [-0.34, 0.6]], '#4fbf6a', 0.1, () => { x.fillStyle = '#c8f5b8'; x.beginPath(); x.arc(0, 0, 0.17, 0, 7); x.fill(); }); x.restore(); }
  x.beginPath(); x.moveTo(1.6, 1.5); x.bezierCurveTo(0.2, 2.4, 0.1, 4.55, 1.0, 4.6); x.lineTo(3.4, 4.6); x.bezierCurveTo(4.3, 4.55, 4.2, 2.4, 2.8, 1.5); x.closePath(); x.fillStyle = '#e0a53c'; x.fill(); x.save(); x.clip(); x.fillStyle = '#b97427'; x.beginPath(); x.ellipse(3.9, 4.2, 1.5, 2.2, 0.3, 0, 7); x.fill(); x.fillStyle = '#f8d27a'; x.beginPath(); x.ellipse(1.15, 2.9, 0.34, 0.85, 0.35, 0, 7); x.fill(); x.restore(); x.strokeStyle = INK; x.lineWidth = 0.15; x.stroke();
  vlak(x, [[1.4, 1.62], [1.25, 0.95], [1.8, 1.2], [2.2, 0.9], [2.6, 1.2], [3.15, 0.95], [3.0, 1.62]], '#f0bd58', 0.13); vlak(x, [[1.35, 1.5], [3.05, 1.5], [3.0, 1.85], [1.4, 1.85]], '#c8413f', 0.11);
  x.font = '900 2.0px knal, Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 0.34; x.strokeStyle = INK; x.strokeText('$', 2.2, 3.2); x.fillStyle = '#7ef08c'; x.fillText('$', 2.2, 3.2);
}
const BAK = (x) => {      // stuk rails van 3 m: glimmende rail op bielzen met een ligger eronder; 3 x 1.1
  for (const a of [0.4, 1.4, 2.4]) vlak(x, [[a, 0.30], [a + 0.55, 0.30], [a + 0.5, 0.74], [a + 0.05, 0.74]], '#c07a45', 0.09, () => { x.fillStyle = '#7e4a34'; x.fillRect(a, 0.54, 1, 0.3); });
  x.fillStyle = INK; x.fillRect(0, 0.70, 3, 0.34); x.fillStyle = '#8a5236'; x.fillRect(0, 0.77, 3, 0.20); x.fillStyle = '#b57047'; x.fillRect(0, 0.77, 3, 0.07);
  x.fillStyle = INK; x.fillRect(0, 0, 3, 0.36); x.fillStyle = '#8f9bcb'; x.fillRect(0, 0.07, 3, 0.22); x.fillStyle = '#f2f6ff'; x.fillRect(0, 0.07, 3, 0.10);
};
const PAAL = (x) => { x.fillStyle = INK; x.fillRect(0, 0, 0.9, 8); x.fillStyle = '#7b4733'; x.fillRect(0.13, 0, 0.64, 8); x.fillStyle = '#a8653f'; x.fillRect(0.13, 0, 0.20, 8); };
const KRUIS = (x) => { balk(x, 0.3, 0.4, 6.7, 3.6, 0.42, '#6d4032'); balk(x, 0.3, 3.6, 6.7, 0.4, 0.42, '#7b4733'); };
const BORD = (x) => {      // waarschuwing vlak voor een kloof
  balk(x, 1.1, 3.4, 1.1, 1.2, 0.26, '#8a5236'); vlak(x, [[1.1, 0.10], [2.1, 1.62], [0.1, 1.62]], '#ffc62e', 0.13, () => { x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(0, 0.1, 1.0, 1.6); }); x.fillStyle = INK; pad(x, [[0.99, 0.62], [1.21, 0.62], [1.16, 1.14], [1.04, 1.14]]); x.fill(); x.beginPath(); x.arc(1.1, 1.34, 0.10, 0, 7); x.fill();
};
const BRIEF = (x) => { vlak(x, [[0.12, 0.16], [1.88, 0.12], [1.9, 1.04], [0.1, 1.08]], '#3fbf6a', 0.11, () => { x.strokeStyle = '#c8f5b8'; x.lineWidth = 0.09; x.strokeRect(0.28, 0.30, 1.44, 0.60); x.fillStyle = '#f4ffe6'; x.beginPath(); x.arc(1, 0.6, 0.24, 0, 7); x.fill(); x.fillStyle = '#f0384a'; x.beginPath(); x.arc(1, 0.6, 0.16, Math.PI, 0); x.fill(); }); };
const PLANT = [(x) => { glim(x, 1.6, 4.7, 2.0, 0, -0.1); glim(x, 3.2, 4.75, 3.3, 0, 0.08); }, (x) => { glim(x, 3.3, 4.7, 1.8, 1, 0.12); glim(x, 1.8, 4.75, 3.0, 1, -0.06); }, (x) => { kristal(x, 2.4, 4.7, 1.7, 4); }, (x) => { kristal(x, 2.4, 4.7, 1.4, 3); glim(x, 3.9, 4.75, 1.3, 3); }];
const FS = `precision highp float; varying vec2 p; uniform sampler2D ver; uniform float uT, uVol; uniform vec4 uM; uniform vec3 uInk;
float h2(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float gol(float x, float f){ return sin(x * f) + 0.5 * sin(x * f * 2.3 + 1.7) + 0.3 * sin(x * f * 4.1 + 0.6); }
float baan(float u){ return uM.x * smoothstep(0.0, uM.z, u) * (1.0 - smoothstep(uM.w, uM.w + uM.z, u)); }
float heuvel(float u){ float q = (u - 6.0) / 9.5; return -0.95 + 8.6 * max(0.0, 1.0 - q * q) + (abs(q) < 1.0 ? 0.34 * gol(u, 1.25) * (1.0 - q * q) : 0.0); }
void main(){
  float L = uM.w + uM.z, u = p.x, y = p.y, top = max(heuvel(u), heuvel(L - u)); if (y > top || (uVol < 0.5 && y > -2.7 && (u < -3.4 || u > L + 3.4))) discard;
  float b = baan(u), dg = (u < -0.4 || u > L + 0.4) ? 9.0 : max(y - (b + 5.1 + 0.16 * gol(u, 0.8)), (b - 1.0) - y), dak = -3.0 + 0.7 * gol(u, 0.23) - 2.6 * pow(abs(sin(u * 0.19 + 0.6 * sin(u * 0.07))), 9.0), vloer = uM.y + 1.2 * gol(u, 0.11);
  float dm = max(max(uM.z - 5.0 - u + 0.6 * gol(y, 0.5), u - uM.w - 5.0 + 0.6 * gol(y, 0.45)), max(vloer - y, y - dak)), d = min(dg, dm); vec3 c;
  if (d < 0.0) {      // de grot: ver weg reuzenzwammen boven een gloeiend meer, daarvoor donkere rotszuilen
    vec2 q = vec2(u * 0.30, y * 0.52); c = texture2D(ver, vec2(q.x / 32.0, clamp((q.y + 23.0) / 23.0, 0.01, 0.99))).rgb * 0.80;
    float z = u * 0.62, zb = abs(fract(z / 17.0 + 0.13 * sin(floor(z / 17.0) * 7.0)) - 0.5) * 17.0, dik = 1.5 + 0.55 * gol(y, 0.34) + 0.010 * (y + 22.0) * (y + 22.0); if (zb < dik) c = zb > dik - 0.16 ? vec3(0.07, 0.03, 0.17) : mix(vec3(0.15, 0.10, 0.34), vec3(0.22, 0.17, 0.45), step(dik - 0.6, zb));
    vec2 sg = vec2(u * 0.75, y + uT * 0.5) / vec2(6.0, 4.6), sk = floor(sg); float sq = h2(sk); if (sq > 0.55) { float sd = length((fract(sg) - 0.5 - 0.5 * (vec2(h2(sk + 1.7), h2(sk + 5.3)) - 0.5)) * vec2(6.0, 4.6)); c += (sq > 0.78 ? vec3(1.0, 0.85, 0.45) : vec3(0.5, 1.0, 0.9)) * (0.26 * smoothstep(0.7, 0.0, sd) + step(sd, 0.09)); }
    if (dm > 0.0) c *= 0.7; if (d > -0.8) c *= 0.62; if (d > -0.16) c = uInk;
  } else {
    float l1 = -3.6 + 0.28 * gol(u, 0.21), l2 = -15.6 + 0.34 * gol(u + 40.0, 0.17); bool rots = top > -0.9 && y > -0.7 + 0.2 * gol(u, 0.7);
    c = rots ? vec3(0.44, 0.40, 0.56) : y > l1 ? vec3(0.47, 0.26, 0.33) : y > l2 ? vec3(0.36, 0.19, 0.33) : vec3(0.26, 0.14, 0.31);
    vec2 g = p / vec2(2.6, 1.9), k = floor(g); float q = h2(k); if (q > 0.45) { vec2 m = (fract(g) - 0.5 - 0.42 * (vec2(h2(k + 3.1), h2(k + 7.7)) - 0.5)) * vec2(2.6, 1.9); float r = 0.14 + 0.30 * fract(q * 17.0), e = max(abs(m.x) * 0.9 + abs(m.y) * 0.5, abs(m.y) * 1.2) - r; if (e < 0.0) c = m.y > r * 0.1 ? c * 1.45 : c * 1.2; else if (e < 0.05) c *= 0.6; }
    if (d < 0.30 && y < top - 0.4) c *= 1.35; if (y > top - 0.13) c = uInk; else if (y > top - 0.42) c = rots ? vec3(0.66, 0.63, 0.78) : vec3(0.60, 0.36, 0.38);
  }
  gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}`;
/** De baan wordt per rit één keer opgebouwd en schuift daarna alleen nog op: per beeldje kost hij bijna niets. */
export function maakMijn(scene) {
  const root = new THREE.Group(), weg = new THREE.Group(); root.visible = false; root.name = 'mijn'; root.add(weg); scene.add(root); let klaar = false, mat, vl, P = [], rails, palen, kruis, planten, brief, borden, ST_ = [], ZK = [], van = null, y0 = () => 0;
  const dy = 0.24 * AARDE_Z, NR = 760, tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  const M4 = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z_ = new THREE.Vector3(0, 0, 1), zetI = (m, i, x, y, sx = 1, sy = 1, r = 0) => m.setMatrixAt(i, M4.compose(V.set(x, y + 0.24 * m.userData.z, m.userData.z), Q.setFromAxisAngle(Z_, r), S.set(sx, sy, 1)));
  function bouw() {
    klaar = true; const vt = tex(doek(TB, WH, verte, 26), false); vt.wrapS = THREE.RepeatWrapping;
    mat = new THREE.ShaderMaterial({ toneMapped: false, uniforms: { ver: { value: vt }, uT: { value: 0 }, uM: { value: new THREE.Vector4(MIJN.hoog, MIJN.laag, MIJN.helling, 200) }, uInk: { value: new THREE.Color(0.11, 0.06, 0.20) }, uC: { value: new THREE.Vector2() }, uVol: { value: 0 } }, vertexShader: 'varying vec2 p; uniform vec2 uC; void main(){ p = position.xy + uC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FS });
    mat.uniforms.uInk.value.setRGB(0.11, 0.06, 0.20, THREE.LinearSRGBColorSpace);
    vl = new THREE.Mesh(new THREE.PlaneGeometry(76, 72), mat); vl.frustumCulled = false; root.add(vl);
    const plat = (w, h, f, k) => new THREE.MeshBasicMaterial({ map: tex(doek(w, h, f, k)), transparent: true, depthWrite: false, toneMapped: false });
    const mk = (w, h, f, voet, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2 - voet, 0), plat(w, h, f)); m.frustumCulled = false; m.renderOrder = 2.54; m.position.z = z; weg.add(m); return m; };
    const veel = (w, h, f, voet, z, n, or, k) => { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(w, h).translate(0, voet === null ? 0 : h / 2 - voet, 0), plat(w, h, f, k), n); m.frustumCulled = false; m.count = 0; m.renderOrder = or; m.userData.z = z; weg.add(m); return m; };
    palen = veel(0.9, 1, PAAL, 1, 4.24, 90, 2.50); kruis = veel(7, 4, KRUIS, 4, 4.25, 90, 2.51, 40); planten = PLANT.map((f) => veel(12, 11, (x) => { x.translate(3.5, 3.3); f(x); }, 3.0, 4.26, 26, 2.52, 30)); borden = veel(2.2, 3.4, BORD, 0, 4.33, 8, 2.535); brief = veel(2, 1.2, BRIEF, null, 4.5, 170, 2.56);
    { const g = new THREE.BufferGeometry(), I = new Uint16Array((NR - 1) * 6); for (let i = 0; i < NR - 1; i++) I.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3], i * 6); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NR * 6), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(NR * 4), 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); const m = plat(3, 1.1, BAK); m.map.wrapS = THREE.RepeatWrapping; m.side = THREE.DoubleSide; rails = new THREE.Mesh(g, m); rails.frustumCulled = false; rails.renderOrder = 2.53; weg.add(rails); }
    P = [mk(8, 8, poort, 0.9, 4.35)]; P.push(P[0].clone()); weg.add(P[1]);
    const a = mk(8, 6.2, puin, 0.62, 4.4), z = mk(4.4, 4.8, zak, 2.6, 4.55), meer = (m, n) => [m, ...Array.from({ length: n - 1 }, () => { const q = m.clone(); weg.add(q); return q; })]; ST_ = meer(a, 4); ZK = meer(z, 8);
  }
  /** baan van deze rit neerleggen */
  function leg(m) {
    van = m.K; const K = m.K, Y = (u) => { let i = 1; while (i < K.length - 1 && K[i][0] < u) i++; const [a, p] = K[i - 1], [b, q] = K[i], v = Math.max(0, Math.min(1, (u - a) / (b - a))); return p + (q - p) * v * v * (3 - 2 * v); }, eind = m.eind + MIJN.helling, r = MIJN.lus; y0 = Y;
    const pos = rails.geometry.attributes.position, uv = rails.geometry.attributes.uv, zr = 4.3; let n = 0, s = 0, vx = 0, vy = 0; const punt = (x, y, nx, ny, nieuw) => { if (n >= NR - 3) return; if (nieuw && n) { pos.setXYZ(2 * n, vx, vy, zr); pos.setXYZ(2 * n + 1, vx, vy, zr); uv.setXY(2 * n, s, 1); uv.setXY(2 * n + 1, s, 1); n++; pos.setXYZ(2 * n, x, y, zr); pos.setXYZ(2 * n + 1, x, y, zr); n++; } else if (n) s += Math.hypot(x - vx, y - vy) / 3; vx = x; vy = y; const by = 0.24 * zr; pos.setXYZ(2 * n, x + nx * 0.05, y + ny * 0.05 + by, zr); pos.setXYZ(2 * n + 1, x - nx * 1.05, y - ny * 1.05 + by, zr); uv.setXY(2 * n, s, 1); uv.setXY(2 * n + 1, s, 0); n++; vy = y; };
    const snij = [...m.gat.map((g) => [g[0], g[1]]), ...m.lus.map((l) => [l.u, l.u + 6, l])].sort((a, b) => a[0] - b[0]); let u = 0, nieuw = true; const recht = (tot) => { for (; u < tot; u += K.some(([a], i) => i && u > K[i - 1][0] && u < a && K[i][1] === K[i - 1][1]) ? 3 : 1.25) { const h = Y(u + 0.4) - Y(u - 0.4), l = Math.hypot(h, 0.8); punt(u, Y(u), -h / l, 0.8 / l, nieuw); nieuw = false; } u = tot; const h = Y(u - 0.01) - Y(u - 0.81), l = Math.hypot(h, 0.8); punt(u, Y(u), -h / l, 0.8 / l, false); };
    for (const [a, b, l] of snij) { recht(a); if (l) { for (let i = 1; i <= 40; i++) { const f = i / 40 * 6.2832; punt(l.u + r * Math.sin(f) + 6 * i / 40, l.y + r * (1 - Math.cos(f)), -Math.sin(f), Math.cos(f), false); } nieuw = false; } else nieuw = true; u = b; } recht(eind);
    rails.geometry.setDrawRange(0, (n - 1) * 6); pos.needsUpdate = uv.needsUpdate = true;
    let np = 0, nk = 0; const dicht = (x) => m.gat.some((g) => x > g[0] - 0.4 && x < g[1] + 0.4) || m.lus.some((l) => x > l.u - 1 && x < l.u + 7), np_ = [0, 0, 0, 0]; for (let x = MIJN.helling + 1; x < m.eind; x += 7) { if (!dicht(x) && np < 90) { const y = Y(x) - 1.0; zetI(palen, np++, x, y, 1, Math.max(1, y - MIJN.laag + 3)); if (!dicht(x + 7) && !dicht(x + 3.5) && x + 7 < m.eind && nk < 90) zetI(kruis, nk++, x + 3.5, Math.min(y, Y(x + 7) - 1.0) - 0.4); } }
    for (const [i, x] of [...m.gat.flatMap((g) => [g[0] - 0.6, g[1] + 0.6])].entries()) if (np < 90) { const y = Y(x) - 1.0; zetI(palen, np++, x, y, 1.15, Math.max(1, y - MIJN.laag + 3)); }
    palen.count = np; kruis.count = nk; const R = rng(Math.floor(m.eind * 7) + 3); for (let x = MIJN.helling + 6; x < m.eind; x += 6 + R() * 8) { const k = Math.floor(R() * 4); if (np_[k] < 26) zetI(planten[k], np_[k]++, x, MIJN.laag + 1.4 + R(), 1.2 + R() * 1.3, 1.2 + R() * 1.3); } planten.forEach((p, k) => { p.count = np_[k]; p.instanceMatrix.needsUpdate = true; });
    let nb = 0; for (const g of m.gat) if (nb < 8) zetI(borden, nb++, g[0] - 3.6, Y(g[0] - 3.6)); borden.count = nb; brief.count = Math.min(170, m.geld.length); m.geld.forEach((g, i) => { if (i < 170) zetI(brief, i, g.u, g.y, 0.95, 0.95, 0.16 * Math.sin(i * 1.7)); g.nr = i; g.weg = 0; });
    for (const q of [palen, kruis, borden, brief]) q.instanceMatrix.needsUpdate = true;
    const zet = (o, x, y) => { o.position.x = x; o.position.y = y + 0.24 * o.position.z; }; zet(P[0], 0.4, 0); zet(P[1], eind - 0.4, 0); ST_.forEach((o, i) => { const p = m.puin[i]; o.visible = !!p; if (p) { o.scale.set(i % 2 ? 0.60 : -0.60, 0.56, 1); zet(o, p.u, p.y - 0.05); } });
  }
  return { root, bouw() { if (!klaar) bouw(); },
    /** m = s.mijn (of niets), hx = plek van de kar in de wereld, cx = midden van het beeld */
    sync(m, hx, cx, w, t, cy = -14) {
      root.visible = !!m; if (!m) { van = null; return; } if (!klaar) bouw(); if (van !== m.K) leg(m); const x0 = hx - (m.ux ?? m.u); weg.position.x = x0;
      const my = Math.min(-20, cy); vl.position.set(cx, my + dy, AARDE_Z); mat.uniforms.uM.value.w = m.eind; mat.uniforms.uT.value = t % 600; mat.uniforms.uVol.value = m.u > 10 ? 1 : 0; mat.uniforms.uC.value.set(cx - x0, my);
      let ver = false; for (const g of m.geld) if (g.pak && !g.weg) { g.weg = 1; if (g.nr < 170) { zetI(brief, g.nr, 0, -999, 0.001, 0.001); ver = true; } } if (ver) brief.instanceMatrix.needsUpdate = true;
      m.puin.forEach((p, i) => { if (ST_[i] && p.raak) ST_[i].visible = false; }); ZK.forEach((o, i) => { const q = m.st[i]; o.visible = !!q && q.pak !== 1; if (o.visible) { o.scale.setScalar(0.92 + 0.05 * Math.sin(t * 9)); o.rotation.z = 0.08 * Math.sin(t * 5 + i); o.position.x = q.u; o.position.y = q.y + 0.16 * Math.sin(t * 7 + i) + 0.24 * o.position.z; } });
    } };
}

/** diamanten in het vlees van de Reuzenzwammen: lijst van { x, y, R, soort } in de wereld */
export function maakVleesEdel(root) {
  const L = [0, 1, 2].map((k) => { const t = new THREE.CanvasTexture(doek(4.4, 4.4, steentje(k))); t.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, toneMapped: false }), geo = new THREE.PlaneGeometry(4.4, 4.4); return [0, 1, 2].map(() => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = -212.5; m.position.z = -2.25; m.visible = false; root.add(m); return m; }); });
  return { sync(D, t) { const n = [0, 0, 0]; for (const d of D) if (n[d.soort] < 3) { const m = L[d.soort][n[d.soort]++], s = d.R / 1.15; m.visible = true; m.position.x = d.x; m.position.y = d.y + 0.24 * 2.25; m.rotation.z = 0.05 * Math.sin(t * 1.6 + d.x); m.scale.setScalar(s * (1 + 0.025 * Math.sin(t * 4 + d.x))); } for (let k = 0; k < 3; k++) for (let i = n[k]; i < 3; i++) L[k][i].visible = false; } };
}
/** diamanten in de grond voor de Tunnelworm */
function steentje(k) { return (x) => { const [c, l, rgb, d] = [ZW[0], ZW[1], ZW[2]][k]; licht(x, 2.2, 2.2, 2.2, rgb, 0.75); const T = [[1.05, 1.35], [1.55, 0.85], [2.85, 0.85], [3.35, 1.35]], O = [2.2, 3.45];
  vlak(x, [...T, O], c, 0.17, () => { x.fillStyle = l; pad(x, [[1.05, 1.35], [1.55, 0.85], [1.85, 1.35]]); x.fill(); x.fillStyle = '#ffffff'; pad(x, [[1.55, 0.85], [2.2, 0.85], [1.85, 1.35]]); x.fill(); x.fillStyle = l; pad(x, [[2.2, 0.85], [2.55, 1.35], [1.85, 1.35]]); x.fill(); x.fillStyle = d; pad(x, [[2.55, 1.35], [3.35, 1.35], O]); x.fill(); x.fillStyle = l; pad(x, [[1.05, 1.35], [1.85, 1.35], O]); x.fill(); x.strokeStyle = INK; x.lineWidth = 0.05; x.beginPath(); x.moveTo(1.05, 1.35); x.lineTo(3.35, 1.35); x.moveTo(1.85, 1.35); x.lineTo(2.2, 3.45); x.lineTo(2.55, 1.35); x.stroke(); });
  x.fillStyle = '#ffffff'; for (const [a, b, r] of [[1.35, 0.75, 0.34], [3.2, 2.35, 0.24]]) { pad(x, [[a, b - r], [a + r * 0.2, b - r * 0.2], [a + r, b], [a + r * 0.2, b + r * 0.2], [a, b + r], [a - r * 0.2, b + r * 0.2], [a - r, b], [a - r * 0.2, b - r * 0.2]]); x.fill(); } }; }
export function maakEdel(scene) {
  const L = [0, 1, 2].map((k) => { const t = new THREE.CanvasTexture(doek(4.4, 4.4, steentje(k))); t.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }), geo = new THREE.PlaneGeometry(4.4, 4.4); return [0, 1, 2].map(() => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 2.6; m.position.z = AARDE_Z + 0.6; m.visible = false; scene.add(m); return m; }); });
  // mestkevertjes graven mee en duwen de diamanten en stenen voor zich uit: daarom gaan die maar langzaam aan je voorbij
  const plaatje = (w, h, f, or, z) => { const t = new THREE.CanvasTexture(doek(w, h, f)); t.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }), geo = new THREE.PlaneGeometry(w, h); return Array.from({ length: 9 }, () => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = or; m.position.z = AARDE_Z + z; m.visible = false; scene.add(m); return m; }); };
  const KV = plaatje(3.0, 2.4, kever, 2.62, 0.62), GA = plaatje(11, 3.2, gangetje, 2.55, 0.3);
  function kevers(D, cx, w, t, dr, rots) { let n = 0; if (D) for (const [l, st] of [[D, 0], [rots || [], 1]]) for (const d of l) { const x = d.x + dr - (st ? d.r : 1.25) - 0.95; if (n >= 9 || Math.abs(x - cx) > w / 2 + 6) continue; const k = KV[n], g = GA[n++], y = d.y + (st ? -0.25 * d.r : -0.2); k.visible = g.visible = true; k.position.x = x + 0.07 * Math.sin(t * 31 + n); k.position.y = y + 0.07 * Math.abs(Math.sin(t * 24 + n)) + 0.24 * k.position.z; k.rotation.z = 0.10 * Math.sin(t * 24 + n); g.position.x = x - 4.6; g.position.y = y + 0.24 * g.position.z; g.scale.y = st ? 0.8 + 0.3 * d.r : 1.05; } for (; n < 9; n++) KV[n].visible = GA[n].visible = false; }
  return { sync(D, cx, w, t, dr = 0, rots = []) { kevers(D, cx, w, t, dr, rots); const n = [0, 0, 0]; if (D) for (const [i, d] of D.entries()) if (d.heel && Math.abs(d.x + dr - cx) < w / 2 + 3 && n[d.soort] < 3) { const m = L[d.soort][n[d.soort]++]; m.visible = true; m.position.x = d.x + dr; m.position.y = d.y + 0.12 * Math.sin(t * 4 + i) + 0.24 * m.position.z; m.rotation.z = 0.12 * Math.sin(t * 3 + i * 2); m.scale.setScalar(0.98 + 0.07 * Math.sin(t * 8 + i)); } for (let k = 0; k < 3; k++) for (let i = n[k]; i < 3; i++) L[k][i].visible = false; } };
}
const gangetje = (x) => { const p = [], q = []; for (let i = 0; i <= 22; i++) { const u = i / 22, h = (0.35 + 0.85 * Math.min(1, u * 1.6)) * (1 + 0.16 * Math.sin(i * 2.1) + 0.10 * Math.sin(i * 4.7)); p.push([0.5 + 10 * u, 1.6 - h]); q.unshift([0.5 + 10 * u, 1.6 + h * 0.95]); } x.fillStyle = 'rgba(16,6,34,.46)'; pad(x, [...p, ...q]); x.fill(); };
function kever(x) {      // rond mestkevertje van opzij, kijkt en duwt naar rechts
  x.lineJoin = x.lineCap = 'round'; const poot = (a) => { x.strokeStyle = INK; x.lineWidth = 0.30; x.beginPath(); a.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.stroke(); x.strokeStyle = '#3b2a78'; x.lineWidth = 0.13; x.stroke(); }; poot([[0.9, 1.6], [0.6, 1.95], [0.45, 2.2]]); poot([[1.35, 1.7], [1.3, 2.05], [1.15, 2.25]]); poot([[1.8, 1.6], [2.0, 1.95], [1.95, 2.22]]); poot([[2.0, 1.3], [2.45, 1.05], [2.8, 1.12]]); poot([[2.0, 1.45], [2.5, 1.45], [2.82, 1.6]]);
  x.beginPath(); x.ellipse(2.05, 1.32, 0.46, 0.42, 0, 0, 7); x.fillStyle = '#4a3796'; x.fill(); x.strokeStyle = INK; x.lineWidth = 0.13; x.stroke(); x.beginPath(); x.ellipse(1.18, 1.18, 0.92, 0.72, -0.12, 0, 7); x.fillStyle = '#2f9fb0'; x.fill(); x.save(); x.clip(); x.fillStyle = '#1f6f92'; x.beginPath(); x.ellipse(1.25, 1.75, 1.0, 0.55, 0, 0, 7); x.fill(); x.fillStyle = '#9af0e0'; x.beginPath(); x.ellipse(0.85, 0.82, 0.30, 0.13, -0.5, 0, 7); x.fill(); x.restore(); x.stroke(); x.beginPath(); x.moveTo(0.36, 1.22); x.quadraticCurveTo(1.1, 0.95, 2.02, 1.0); x.lineWidth = 0.09; x.stroke();
  x.beginPath(); x.arc(2.18, 1.20, 0.17, 0, 7); x.fillStyle = '#ffffff'; x.fill(); x.lineWidth = 0.08; x.stroke(); x.beginPath(); x.arc(2.24, 1.22, 0.08, 0, 7); x.fillStyle = INK; x.fill(); x.lineWidth = 0.09; x.beginPath(); x.moveTo(2.2, 0.95); x.quadraticCurveTo(2.4, 0.55, 2.75, 0.62); x.stroke();
}
/** een geraakte diamant plopt eruit, blijft even glinsterend in beeld hangen en schiet dan bij Snuf naar binnen. klaar(q) = hij is binnen */
const UIT = 0.20, HANG = 0.55, IN = 0.24;
export function maakSteen(scene, klaar) {
  const vlakje = (w, f, or) => { const t = new THREE.CanvasTexture(doek(w, w, f)); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.frustumCulled = false; m.renderOrder = or; m.visible = false; scene.add(m); return m; };
  const ster = (x) => { x.fillStyle = '#ffffff'; x.strokeStyle = INK; x.lineWidth = 0.10; x.lineJoin = 'round'; const p = []; for (let i = 0; i < 8; i++) { const r = i % 2 ? 0.17 : 0.62, a = i * Math.PI / 4; p.push([0.75 + r * Math.cos(a), 0.75 + r * Math.sin(a)]); } pad(x, p); x.stroke(); x.fill(); };
  const L = Array.from({ length: 4 }, (_, i) => ({ t: -1, m: [0, 1, 2].map((k) => vlakje(4.4, steentje(k), 60 + i)), g: null })), g0 = vlakje(1.5, ster, 65); for (const q of L) q.g = Array.from({ length: 6 }, () => { const m = g0.clone(); scene.add(m); return m; });
  const dicht = (q) => { q.t = -1; for (const m of [...q.m, ...q.g]) m.visible = false; }, zacht = (u) => u * u * (3 - 2 * u); let nr = 0;
  return { plop(x, y, soort, R, geld) { let q = L.find((p) => p.t < 0); if (!q) { q = L.reduce((a, b) => (a.t > b.t ? a : b)); klaar(q); dicht(q); } Object.assign(q, { t: 0, x, y, soort, R, geld, plek: nr++ % 3, rel: null }); },
    wis() { for (const q of L) dicht(q); },
    sync(dt, cam, h, w, held) {
      for (const q of L) { if (q.t < 0) continue; const cx = cam.position.x, cy = cam.position.y, S = h / 26; if (!q.rel) q.rel = [q.x - cx, q.y - cy]; q.t += dt; const t = q.t;      // hangt aan het beeld, niet aan de wereld: anders is hij meteen voorbij
        if (t > UIT + HANG + IN) { dicht(q); klaar(q); continue; }
        const dx = w * (0.02 + 0.12 * q.plek), dy = h * (0.04 - 0.07 * (q.plek % 2)), a = Math.min(1, t / UIT), b = Math.max(0, (t - UIT - HANG) / IN), hx = held.x - cx, hy = held.y + 1 - cy; let u = 1 - (1 - a) * (1 - a);
        let x = q.rel[0] + (dx - q.rel[0]) * u, y = q.rel[1] + (dy - q.rel[1]) * u + 3 * S * Math.sin(Math.PI * a) * (1 - b) + 0.25 * S * Math.sin(t * 5); if (b > 0) { u = b * b; x += (hx - x) * u; y += (hy - y) * u; }
        const maat = S * (1.3 + 0.34 * q.R) * (a < 1 ? 0.5 + 0.75 * Math.sin(a * 2.2) : 1 + 0.12 * Math.exp(-(t - UIT) * 9) * Math.cos((t - UIT) * 30)) * (1 - 0.75 * zacht(b)), m = q.m[q.soort]; m.visible = true; m.position.set(cx + x, cy + y, 0); m.scale.set(maat * (1 + 0.05 * Math.sin(t * 7)), maat, 1); m.rotation.z = 0.14 * Math.sin(t * 6) + 5 * b;
        q.g.forEach((g, i) => { const v = (t * 1.7 + i / 6) % 1, r = maat * (0.9 + 2.1 * v), k = i * 2.4 + Math.floor(t * 1.7 + i / 6) * 1.3, s = S * 1.05 * Math.sin(Math.PI * v) * a * (1 - b); g.visible = s > 0.03; g.position.set(cx + x + r * Math.cos(k), cy + y + r * Math.sin(k) - 0.8 * S * v * v, 0); g.scale.set(s, s, 1); g.rotation.z = t * 2 + i; }); }
    } };
}
