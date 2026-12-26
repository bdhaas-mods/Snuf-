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
const WH = MIJN.hoog - MIJN.laag + 6.2;      // hoogte van de grote gang
const TB = 32, VL = (n) => 5.15 + MIJN.stap * n;      // breedte van de tegel · vloer van spoor n (y omlaag vanaf het plafond)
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
function wand(x, w, h) {      // voorste wand van de grote gang; 32 m breed, herhaalt. y = 0 is het plafond. Doorzichtig waar je de verre grot ziet
  const R = rng(71), keer = (f) => { for (const d of [-w, 0, w]) { x.save(); x.translate(d, 0); f(); x.restore(); } };
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#3d2458'); g.addColorStop(0.5, '#30235e'); g.addColorStop(1, '#25285c'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 150; i++) { const a = R() * w, b = R() * h, r = 0.6 + R() * 1.4, k = ['rgba(98,66,140,.38)', 'rgba(24,14,58,.38)', 'rgba(70,80,160,.25)'][(R() * 3) | 0], s = R() * 1e6 + 1; keer(() => { const Q = rng(s | 0); pad(x, Array.from({ length: 6 }, (_, j) => { const q = r * (0.7 + Q() * 0.5); return [a + Math.cos(j * 1.047) * q, b + Math.sin(j * 1.047) * q * 0.75]; })); x.fillStyle = k; x.fill(); }); }
  // gaten met uitzicht op de verre grot
  const GAT = [[8, 0, 6.2], [23.5, 0, 6.6], [16, 1, 6.4], [30.5, 1, 5.0], [5, 2, 5.4], [20.5, 2, 6.6], [12, 3, 6.6], [27.5, 3, 6.0]];
  for (const [a, n, b2] of GAT) { const vl = VL(n) - 0.75, H = 3.35, s = Math.round(a * 97 + n * 13); keer(() => { const Q = rng(s), P = []; for (let i = 0; i < 16; i++) { const u = i / 16 * 6.2832, q = 0.90 + 0.20 * Q(), cx = Math.cos(u), sy = Math.sin(u); P.push([a + Math.sign(cx) * Math.pow(Math.abs(cx), 0.7) * b2 / 2 * q, vl - H / 2 + Math.sign(sy) * Math.pow(Math.abs(sy), 0.75) * H / 2 * q]); }
      x.save(); x.translate(0, 0); pad(x, P); x.lineWidth = 0.62; x.strokeStyle = '#5a3f86'; x.stroke(); x.globalCompositeOperation = 'destination-out'; pad(x, P); x.fillStyle = '#000'; x.fill(); x.restore(); pad(x, P); x.strokeStyle = INK; x.lineWidth = 0.15; x.stroke(); }); }
  // edelstenen in de wand
  for (let i = 0; i < 34; i++) { const a = R() * w, n = (R() * 4) | 0, b = VL(n) - 4.6 + R() * 3.4, q = (R() * 5) | 0, s = 0.13 + 0.12 * R(); if (GAT.some(([c, m, l]) => m === n && Math.min(Math.abs(c - a), w - Math.abs(c - a)) < l / 2 + 0.7)) continue; keer(() => { licht(x, a, b, s * 5, ZW[q][2], 0.35); vlak(x, [[a - s, b], [a - s * 0.4, b - s], [a + s * 0.6, b - s * 0.8], [a + s, b + s * 0.2], [a, b + s]], ZW[q][0], 0.055, () => { x.fillStyle = ZW[q][1]; x.fillRect(a - s, b - s, s * 0.9, s * 0.9); }); }); }
  // stutten en balken
  for (const a of [0, 12.6, 19.8]) keer(() => { balk(x, a, h + 0.3, a, 0.5, 0.60, '#8a5236'); balk(x, a, 2.5, a + 1.6, 0.7, 0.36, '#74432f'); balk(x, a, 2.5, a - 1.6, 0.7, 0.36, '#74432f'); });
  balk(x, -1, 0.42, w + 1, 0.42, 0.60, '#915a3c');
  // hangende ranken met lichtknoppen
  for (const [a, n, l, k] of [[3.4, 0, 2.0, 2], [4.3, 0, 1.3, 2], [15.2, 0, 1.7, 4], [27.4, 0, 2.1, 1], [28.2, 0, 1.4, 1], [9.6, 1, 1.6, 1], [22.6, 1, 1.9, 2], [23.3, 1, 1.2, 2], [15.4, 2, 1.9, 0], [31.0, 2, 1.6, 3], [3.0, 3, 1.7, 4], [21.0, 3, 1.5, 1]]) { const y0 = n ? VL(n - 1) + 0.75 : 0.7; keer(() => { x.strokeStyle = INK; x.lineWidth = 0.14; x.beginPath(); x.moveTo(a, y0); x.quadraticCurveTo(a + 0.25, y0 + l * 0.5, a, y0 + l); x.stroke(); x.strokeStyle = '#3f9f6a'; x.lineWidth = 0.07; x.stroke(); for (const u of [0.45, 0.72, 1]) { const px = a + 0.5 * u * (1 - u), py = y0 + l * u, r = u === 1 ? 0.21 : 0.13; licht(x, px, py, r * 5, ZW[k][2], 0.5); x.beginPath(); x.ellipse(px, py, r, r * 1.2, 0, 0, 7); x.fillStyle = ZW[k][0]; x.fill(); x.strokeStyle = INK; x.lineWidth = 0.06; x.stroke(); x.fillStyle = ZW[k][1]; x.beginPath(); x.arc(px - r * 0.3, py - r * 0.35, r * 0.38, 0, 7); x.fill(); } }); }
  // kristallen en lichtgevende paddenstoelen langs de sporen
  for (const [a, n, s, k] of [[2.4, 1, 0.85, 0], [26.2, 0, 0.8, 4], [10.0, 2, 0.95, 1], [17.4, 3, 1.0, 0], [31.0, 3, 0.8, 4], [24.6, 2, 0.7, 2]]) keer(() => kristal(x, a, VL(n) - 0.05, s, k));
  for (const [a, n, k, L] of [[3.2, 0, 1, [[-0.9, 0.9], [0, 1.7], [0.85, 1.1]]], [14.6, 0, 0, [[-0.6, 1.5], [0.5, 1.0]]], [29.8, 0, 2, [[-0.7, 1.0], [0.3, 1.8], [1.2, 0.8]]], [8.2, 1, 3, [[-0.8, 1.2], [0.3, 1.9], [1.2, 1.0]]], [21.6, 1, 4, [[-0.7, 1.0], [0.4, 1.6]]], [26.6, 1, 0, [[0, 1.3], [0.9, 0.8]]], [0.9, 2, 2, [[0.2, 1.6], [1.1, 0.9]]], [14.6, 2, 1, [[-0.8, 1.0], [0.2, 1.8], [1.1, 1.2]]], [29.4, 2, 0, [[-0.7, 1.7], [0.4, 1.1]]], [6.0, 3, 1, [[-0.9, 1.1], [0.1, 1.9], [1.0, 1.0]]], [22.6, 3, 3, [[-0.8, 1.3], [0.3, 1.8]]]]) keer(() => { for (const [d, H] of L) glim(x, a + d, VL(n) - 0.02, H, k, d * 0.10); });
  // een paar warme mijnlampen
  for (const [a, n] of [[12.6, 0], [0, 1], [32, 1], [19.8, 2], [12.6, 3]]) { const b = VL(n) - 3.5; licht(x, a, b + 0.4, 3.2, '255,196,90', 0.45); vlak(x, [[a - 0.34, b], [a + 0.34, b], [a + 0.27, b + 0.8], [a - 0.27, b + 0.8]], '#ffd968', 0.1, () => { x.fillStyle = '#fff6c8'; x.fillRect(a - 0.14, b, 0.2, 0.9); }); vlak(x, [[a - 0.44, b + 0.02], [a, b - 0.34], [a + 0.44, b + 0.02]], '#7a4634', 0.09); }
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
const FS = `precision highp float; varying vec2 p; uniform sampler2D map, ver; uniform float uT; uniform vec4 uM; uniform vec3 uInk; uniform float uVol; const float STAP = float(#STAP#), WH = float(#WH#);
float h2(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float gol(float x, float f){ return sin(x * f) + 0.5 * sin(x * f * 2.3 + 1.7) + 0.3 * sin(x * f * 4.1 + 0.6); }
float baan(float u){ return uM.x * smoothstep(0.0, uM.z, u) * (1.0 - smoothstep(uM.w, uM.w + uM.z, u)); }
float heuvel(float u){ float q = (u - 6.0) / 9.5; return -0.95 + 8.6 * max(0.0, 1.0 - q * q) + (abs(q) < 1.0 ? 0.34 * gol(u, 1.25) * (1.0 - q * q) : 0.0); }
// rails: d = hoogte boven de bovenkant van de rail
vec4 rail(float d, float s, float a){ if (d > 0.07 || d < -0.80) return vec4(0.0); if (d > -0.30) return vec4(d > 0.0 || d < -0.23 ? uInk : d > -0.09 ? vec3(0.93, 0.96, 1.0) : vec3(0.58, 0.64, 0.82), 1.0);
  float m = abs(fract(s / 1.5) - 0.5) * 1.5; if (m > 0.50) return vec4(0.0); return vec4(m > 0.42 || d < -0.72 ? uInk : d > -0.42 ? vec3(0.74, 0.47, 0.27) : vec3(0.52, 0.30, 0.22), 1.0); }
void main(){
  float L = uM.w + uM.z, u = p.x, y = p.y, top = max(heuvel(u), heuvel(L - u)); if (y > top || (uVol < 0.5 && y > -2.7 && (u < -3.4 || u > L + 3.4))) discard;
  // aarde en rots
  float l1 = -3.6 + 0.28 * gol(u, 0.21), l2 = -15.6 + 0.34 * gol(u + 40.0, 0.17); bool rots = top > -0.9 && y > -0.7 + 0.2 * gol(u, 0.7);
  vec3 c = rots ? vec3(0.44, 0.40, 0.56) : y > l1 ? vec3(0.47, 0.26, 0.33) : y > l2 ? vec3(0.36, 0.19, 0.33) : vec3(0.26, 0.14, 0.31);
  vec2 g = p / vec2(2.6, 1.9), k = floor(g); float q = h2(k); if (q > 0.45) { vec2 m = (fract(g) - 0.5 - 0.42 * (vec2(h2(k + 3.1), h2(k + 7.7)) - 0.5)) * vec2(2.6, 1.9); float r = 0.14 + 0.30 * fract(q * 17.0), d = max(abs(m.x) * 0.9 + abs(m.y) * 0.5, abs(m.y) * 1.2) - r; if (d < 0.0) c = m.y > r * 0.1 ? c * 1.45 : c * 1.2; else if (d < 0.05) c *= 0.6; }
  if (y > top - 0.13) c = uInk; else if (y > top - 0.42) c = rots ? vec3(0.66, 0.63, 0.78) : vec3(0.60, 0.36, 0.38);
  // de holte: grote gang plus de twee hellingen
  float b = baan(u), n = 0.16 * gol(u, 0.8), dg = max(y - (b + 5.1 + n), (b - 0.85) - y); if (u < -0.4 || u > L + 0.4) dg = 9.0;
  float dm = max(max(uM.z - 7.0 - u + 0.3 * gol(y, 0.9), u - uM.w - 7.0 + 0.3 * gol(y, 0.8)), max((uM.y - 0.80) - y, y + 1.55 + 0.8 * n)), d = min(dg, dm);
  if (d < 0.0) { float vy = (y - uM.y + 1.05) / WH; vec3 far = texture2D(ver, vec2(u * 0.55 / 32.0, clamp(vy, 0.01, 0.99))).rgb;
    if (dm < 0.0) { vec4 m = texture2D(map, vec2(u / 32.0, vy)); c = mix(far * 0.74, m.rgb * 0.84, m.a); float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); c += c * 0.22 * smoothstep(0.62, 0.95, mx) * smoothstep(0.15, 0.5, mx - mn) * sin(uT * 2.6 + u * 0.35 + y * 0.5); }
    else c = far * 0.55;
    vec2 sg = vec2(u * 0.85 + 0.5 * sin(uT * 0.5 + y), y + uT * 0.45) / vec2(5.0, 3.7), sk = floor(sg); float sq = h2(sk); if (sq > 0.40) { vec2 sm = (fract(sg) - 0.5 - 0.5 * (vec2(h2(sk + 1.7), h2(sk + 5.3)) - 0.5)) * vec2(5.0, 3.7); float sd = length(sm), fl = 0.55 + 0.45 * sin(uT * 3.0 + sq * 40.0); vec3 sc = sq > 0.8 ? vec3(1.0, 0.85, 0.45) : sq > 0.6 ? vec3(0.5, 1.0, 0.9) : vec3(1.0, 0.6, 0.9); c += sc * fl * (0.30 * smoothstep(0.55, 0.0, sd) + step(sd, 0.085)); } if (d > -0.55) c *= 0.62; if (d > -0.13) c = uInk; } else if (d < 0.26 && y < top - 0.4) c *= 1.35;
  if (dm < 0.0 || dg < 0.0 || y < b) for (int i = 0; i < 4; i++) { float f = float(i), d2 = y - (i == 0 ? b : uM.x - STAP * f); if (d2 > 0.1 || d2 < -1.36) continue; if (i > 0 && (dm >= 0.0 || u < uM.z - 6.5 || u > uM.w + 6.5)) continue;
    vec4 r = rail(d2, u + 0.7 * f, 0.0); if (dm < 0.0 && i < 3 && r.a < 0.5 && d2 < -0.7 && d2 > -1.35 && u > uM.z - 5.0 && u < uM.w + 5.0) r = vec4(d2 > -0.80 || d2 < -1.25 ? uInk : d2 > -0.93 ? vec3(0.66, 0.42, 0.27) : vec3(0.48, 0.28, 0.23), 1.0); if (r.a > 0.5 && u > -0.2 && u < L + 0.2) c = r.rgb; }
  gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}`.replace('#STAP#', MIJN.stap.toFixed(3)).replace('#WH#', WH.toFixed(3));
export function maakMijn(scene) {
  const root = new THREE.Group(); root.visible = false; root.name = 'mijn'; scene.add(root); let klaar = false, mat, vl, P = [], ST_ = [], ZK = [];
  const dy = 0.24 * AARDE_Z, tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  function bouw() {
    klaar = true; const wt = tex(doek(TB, WH, wand, 52), false), vt = tex(doek(TB, WH, verte, 26), false); wt.wrapS = vt.wrapS = THREE.RepeatWrapping;
    mat = new THREE.ShaderMaterial({ toneMapped: false, uniforms: { map: { value: wt }, ver: { value: vt }, uT: { value: 0 }, uM: { value: new THREE.Vector4(MIJN.hoog, MIJN.laag, MIJN.helling, 200) }, uInk: { value: new THREE.Color(0.11, 0.06, 0.20) }, uC: { value: new THREE.Vector2() }, uVol: { value: 0 } }, vertexShader: 'varying vec2 p; uniform vec2 uC; void main(){ p = position.xy + uC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FS });
    mat.uniforms.uInk.value.setRGB(0.11, 0.06, 0.20, THREE.LinearSRGBColorSpace);
    vl = new THREE.Mesh(new THREE.PlaneGeometry(120, 64), mat); vl.frustumCulled = false; root.add(vl);
    const mk = (w, h, f, voet, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2 - voet, 0), new THREE.MeshBasicMaterial({ map: tex(doek(w, h, f)), transparent: true, depthWrite: false, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 2.5; m.position.z = z; root.add(m); return m; };
    P = [mk(8, 8, poort, 0.9, 4.35)]; P.push(P[0].clone()); root.add(P[1]);
    const a = mk(8, 6.2, puin, 0.62, 4.4), z = mk(4.4, 4.8, zak, 0.2, 4.45), meer = (m, n) => [m, ...Array.from({ length: n - 1 }, () => { const q = m.clone(); root.add(q); return q; })]; ST_ = meer(a, 10); ZK = meer(z, 4);
  }
  return { root, bouw() { if (!klaar) bouw(); },
    /** m = s.mijn (of niets), hx = plek van de kar in de wereld, cx/w = midden en breedte van het beeld */
    sync(m, hx, cx, w, t) {
      root.visible = !!m; if (!m) return; if (!klaar) bouw(); const X = (u) => hx + u - m.u, zet = (o, u, y) => { o.position.x = X(u); o.position.y = y + 0.24 * o.position.z; };
      vl.position.set(cx, -18 + dy, AARDE_Z); mat.uniforms.uM.value.w = m.eind; mat.uniforms.uT.value = t % 600; mat.uniforms.uVol.value = m.u > 10 ? 1 : 0; mat.uniforms.uC.value.set(cx - hx + m.u, -18);
      zet(P[0], 0.4, 0); zet(P[1], m.eind + MIJN.helling - 0.4, 0); let ns = 0, nz = 0; const Y = (n) => MIJN.hoog - MIJN.stap * n;
      m.st.forEach((q, i) => { if (Math.abs(X(q.u) - cx) > w / 2 + 6) return;
        for (const n of q.puin) if (q.klap !== n && ns < ST_.length) { const o = ST_[ns++]; o.visible = true; o.scale.set(((i + n) % 2 ? 0.86 : -0.86), 0.80 + 0.05 * ((i * 3 + n) % 3), 1); zet(o, q.u, Y(n)); }
        if (q.klap !== q.zak && nz < ZK.length) { const o = ZK[nz++]; o.visible = true; o.scale.setScalar(1.0 + 0.05 * Math.sin(t * 9)); o.rotation.z = 0.06 * Math.sin(t * 5 + i); zet(o, q.u, Y(q.zak) + 0.1 + 0.16 * Math.sin(t * 7 + i)); } });
      for (; ns < ST_.length; ns++) ST_[ns].visible = false; for (; nz < ZK.length; nz++) ZK[nz].visible = false;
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
  return { sync(D, cx, w, t) { const n = [0, 0, 0]; if (D) for (const [i, d] of D.entries()) if (d.heel && Math.abs(d.x - cx) < w / 2 + 3 && n[d.soort] < 3) { const m = L[d.soort][n[d.soort]++]; m.visible = true; m.position.x = d.x; m.position.y = d.y + 0.12 * Math.sin(t * 4 + i) + 0.24 * m.position.z; m.rotation.z = 0.12 * Math.sin(t * 3 + i * 2); m.scale.setScalar(0.98 + 0.07 * Math.sin(t * 8 + i)); } for (let k = 0; k < 3; k++) for (let i = n[k]; i < 3; i++) L[k][i].visible = false; } };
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
