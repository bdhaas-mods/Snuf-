// fx_blad.js — het tekenvel van de effecten (ART). Alle klodders, wolkjes, knallen en biljetten worden één keer bij het opstarten
// beeld voor beeld getekend op één vel; de deeltjes in fx.js bladeren erdoorheen als een flipboekje.
// Rood = silhouet met inktrand · groen = binnenwerk (zonder rand) · blauw = toon 0..4 (de kleur komt pas in de shader).
import * as THREE from 'three';
const TAU = Math.PI * 2, W = 2048, H = 1024;
// plek op het vel: x, y, maat, aantal beelden
export const VEL = {
  kroon: [0, 0, 256, 8], boem: [0, 256, 256, 8], ring: [0, 512, 256, 4], muur: [1024, 512, 256, 4], inslag: [0, 768, 256, 2],
  wolk: [512, 768, 128, 8], plas: [1536, 768, 128, 4], biljet: [512, 896, 128, 4], druppel: [1024, 896, 64, 2], gelei: [1152, 896, 64, 1], rots: [1216, 896, 64, 3], splinter: [1408, 896, 64, 2],
  blad: [1024, 960, 64, 1], hart: [1088, 960, 64, 1], glim: [1152, 960, 64, 1], snipper: [1216, 960, 64, 1], oog: [1280, 960, 64, 1], streep: [1344, 960, 64, 1], homp: [1536, 896, 64, 3],
};
let zaad = 5; const rn = () => (zaad = (zaad * 16807) % 2147483647) / 2147483647, lerp = (a, b, t) => a + (b - a) * t, cl = (v) => Math.max(0, Math.min(1, v));
const doek = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: false }); };

// ---- vormen ----
function glad(p) { const s = new Path2D(), n = p.length; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (!i) { const z = p[n - 1]; s.moveTo((z[0] + a[0]) / 2, (z[1] + a[1]) / 2); } s.quadraticCurveTo(a[0], a[1], mx, my); } s.closePath(); return s; }
const hoekig = (p) => { const s = new Path2D(); p.forEach((q, i) => (i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1]))); s.closePath(); return s; };
// ronde klont met zachte deuken; w = hoe grillig
function klont(x, y, rx, ry = rx, w = 0.12, f = 0) { const p = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, r = 1 + w * (0.6 * Math.sin(a * 2 + f) + 0.5 * Math.sin(a * 3 - f * 1.7)); p.push([x + Math.cos(a) * rx * r * 1.02, y + Math.sin(a) * ry * r * 1.02]); } return glad(p); }
// taps toelopende sliert langs een baan: pts = [x, y, halve dikte]
function sliert(P) { const L = [], R = [], n = P.length; for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, w = P[i][2]; L.push([P[i][0] + nx * w, P[i][1] + ny * w]); R.push([P[i][0] - nx * w, P[i][1] - ny * w]); } return glad([...L, ...R.reverse()]); }
// spitse ster met ongelijke punten
function ster(x, y, r, n, bin, f, plat = 1, sp = 0.45) { const p = []; for (let i = 0; i < n; i++) { const a = f + (i + 0.35 * Math.sin(i * 5.1 + f)) / n * TAU, l = r * (1 - sp * (0.5 + 0.5 * Math.sin(i * 7.7 + f * 3))), b = f + (i + 0.5) / n * TAU; p.push([x + Math.cos(a) * l, y + Math.sin(a) * l * plat], [x + Math.cos(b) * r * bin, y + Math.sin(b) * r * bin * plat]); } return hoekig(p); }

// ---- tekentafel: drie losse lagen die samen één vakje op het vel worden ----
function tafel(m, vel) {
  const S = doek(m), V = doek(m), T = doek(m), all = [S, V, T]; const grijs = (t) => { const v = Math.round(t / 4 * 255); return `rgb(${v},${v},${v})`; };
  for (const c of all) c.lineCap = c.lineJoin = 'round';
  const K = { S, V, T, ink: 5, v: [],
    schoon() { for (const c of all) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, m, m); } K.v.length = 0; },
    vorm(p, ink = K.ink) { S.fillStyle = S.strokeStyle = '#fff'; S.lineWidth = ink * 2; if (ink) { S.stroke(p); S.save(); S.translate(ink * 0.22, ink * 0.34); S.stroke(p); S.restore(); } S.fill(p); V.fillStyle = '#fff'; V.fill(p); K.v.push(p); },
    toon(p, t) { T.fillStyle = grijs(t); T.fill(p); },
    // licht van linksboven: wat buiten de verschoven vorm valt, is schaduw
    schaduw(d, t = 3, s = 1) { T.fillStyle = grijs(s); T.fillRect(0, 0, m, m); T.save(); T.translate(-d * 0.62, -d); for (const p of K.v) { T.fillStyle = grijs(t); T.fill(p); } T.restore(); },
    glans(P, t = 4) { T.fillStyle = grijs(t); T.fill(sliert(P)); },
    lijn(P) { V.fillStyle = '#000'; V.fill(sliert(P)); },
    gat(p, ink = K.ink) { V.fillStyle = V.strokeStyle = '#000'; V.lineWidth = ink * 2; if (ink) V.stroke(p); V.fill(p); S.fillStyle = '#000'; S.fill(p); },
    af(x, y) { for (const [c, k] of [[S, '#f00'], [V, '#0f0'], [T, '#00f']]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'multiply'; c.fillStyle = k; c.fillRect(0, 0, m, m); c.globalCompositeOperation = 'source-over'; vel.globalCompositeOperation = 'lighter'; vel.drawImage(c.canvas, x, y); } vel.globalCompositeOperation = 'source-over'; } };
  return K;
}
const krul = (x, y, r, a0, dr, w) => { const P = []; for (let i = 0; i <= 12; i++) { const u = i / 12, a = a0 + dr * u * 4.6, q = r * (1 - 0.72 * u); P.push([x + Math.cos(a) * q, y + Math.sin(a) * q, w * (0.25 + Math.sin(u * 2.6 + 0.3))]); } return P; };

// ---- spetterkroon: slierten volgen elk hun eigen boog, rekken uit, breken in druppels en vallen terug ----
const ARM = [[-1.02, 0.62, 12, 0], [-0.60, 0.92, 16, 0.015], [-0.22, 0.70, 10, 0.07], [0.12, 1.04, 18, 0], [0.52, 0.74, 11, 0.055], [0.96, 0.84, 15, 0.01]];
function kroon(K, f) {
  const gx = 128, gy = 226;
  if (f === 0) { K.ink = 6; K.vorm(hoekig([[14, gy - 4], [58, gy - 26], [34, gy - 72], [84, gy - 50], [92, gy - 118], [120, gy - 62], [158, gy - 136], [160, gy - 58], [214, gy - 84], [196, gy - 32], [246, gy - 12], [190, gy + 8], [150, gy + 2], [118, gy + 14], [80, gy + 2]])); K.schaduw(0, 4, 4); return; }
  const t = [0, 0.13, 0.25, 0.38, 0.53, 0.70, 0.87, 1.04][f], h = [0, 34, 36, 30, 22, 12, 0, 0][f], br = [0, 40, 54, 62, 64, 56, 0, 0][f]; K.ink = 5.5;
  const baan = (A, q) => [gx + A[0] * 26 + A[0] * 164 * q * (1 - 0.42 * q), gy - 8 - (A[1] * 520 * q - 520 * q * q * 0.94)], druppels = [];
  if (h) K.vorm(glad([[gx - br - 26, gy + 3], [gx - br - 4, gy - h * 0.22], [gx - br * 0.72, gy - h * 0.95], [gx - br * 0.34, gy - h * 0.55], [gx - br * 0.08, gy - h * 0.62], [gx + br * 0.14, gy - h * 1.1], [gx + br * 0.42, gy - h * 0.55], [gx + br * 0.86, gy - h * 0.8], [gx + br + 6, gy - h * 0.15], [gx + br + 30, gy + 4], [gx + 34, gy + 9], [gx - 6, gy + 6], [gx - 40, gy + 10]]));
  const licht = [];
  for (const A of ARM) {
    const tt = t - A[3]; if (tt <= 0.03) continue; const los = Math.max(0, tt - 0.40) * 1.32, dik = A[2] * (1 - 0.30 * cl(tt)), heel = tt < 0.62;
    if (heel) {   // hele sliert: brede voet, slanke hals, dikke kop
      const P = [], n = 12; for (let i = 0; i <= n; i++) { const u = i / n, q = lerp(los, tt, u), [x, y] = baan(A, q); const w = los > 0.02 ? dik * (0.12 + 0.62 * u) : dik * (0.95 * Math.pow(1 - u, 1.6) + 0.34); P.push([x, y, w * (1 - 0.25 * Math.max(0, u - 0.8) * 5)]); }
      if (P[n][1] > gy) continue; { const [x, y] = P[n], [x1, y1] = P[n - 2], a = Math.atan2(y - y1, x - x1), r = dik * 0.72, B = []; for (let i = 0; i < 12; i++) { const c = i / 12 * TAU, l = Math.cos(c) < 0 ? 1.45 : 1.05; const ex = Math.cos(c) * r * l, ey = Math.sin(c) * r * (Math.cos(c) < 0 ? 0.86 : 1); B.push([x + Math.cos(a) * ex - Math.sin(a) * ey, y + Math.sin(a) * ex + Math.cos(a) * ey]); } K.vorm(sliert(P)); K.vorm(glad(B)); } licht.push(P.slice(4, 11).map((p, i) => [p[0] - p[2] * 0.36, p[1] - p[2] * 0.30, p[2] * 0.26 * Math.sin(0.4 + i * 0.42)]));
    } else {      // gebroken: kop, middendruppel en een kleintje op dezelfde boog
      for (const [q0, m] of [[0, 1], [0.17, 0.58]]) { const q = tt - q0; if (q < los * 0.7) continue; const [x, y] = baan(A, q), [x2, y2] = baan(A, q - 0.10); if (y > gy - 3) continue; const r = dik * m * (1.02 - 0.42 * cl((tt - 0.62) * 2)), P = []; for (let i = 0; i <= 7; i++) { const u = i / 7; P.push([lerp(x2, x, u), lerp(y2, y, u), r * (u < 0.7 ? 0.08 + 0.92 * Math.pow(u / 0.7, 1.5) : Math.sqrt(Math.max(0.05, 1 - Math.pow((u - 0.7) / 0.34, 2))))]); } K.vorm(sliert(P), 4.6); if (m > 0.5) druppels.push([x - r * 0.3, y - r * 0.2, r]); }
    }
  }
  K.schaduw(10); for (const P of licht) K.glans(P); for (const [x, y, r] of druppels) K.toon(klont(x, y, r * 0.24), 4);
}
// ---- plas op de grond ----
function plas(K, f) {
  K.ink = 3.4; const q = [0.72, 1, 1, 0.8][f], b = 54 * q, p = [], n = 18; for (let i = 0; i < n; i++) { const a = i / n * TAU, l = 1 + (f === 0 ? 0.30 : 0.15) * Math.sin(a * 5 + 0.6) + 0.10 * Math.sin(a * 3 + 2); p.push([64 + Math.cos(a) * b * 0.84 * l, 74 + Math.sin(a) * b * 0.27 * (1 + (l - 1) * 0.6)]); }
  if (f < 3) K.vorm(glad(p)); else for (const [x, y, r] of [[44, 73, 26], [84, 76, 19], [108, 71, 7]]) K.vorm(klont(x, y, r, r * 0.34, 0.12, x));
  if (f && f < 3) { K.vorm(klont(17, 80, 6, 3.4)); K.vorm(klont(112, 64, 5, 3)); }
  K.schaduw(7); if (f < 3) K.glans([[36 + f * 3, 71, 0.6], [46, 67, 2.6], [58, 65.5, 2.8], [70 - f * 4, 65.5, 0.6]]); else K.glans([[34, 71, 0.5], [42, 69, 2], [50, 69, 0.5]]);
}
// ---- klodder tegen de muur: slaat plat, zakt uit ----
function muur(K, f) {
  K.ink = 6; const x = 128, y = 108, q = [0.82, 0.95, 0.93, 0.78][f], z = [0, 8, 46, 84][f], A = [[-2.75, 92, 13], [-2.05, 84, 10], [-1.30, 100, 15], [-0.45, 86, 11], [0.25, 98, 14], [0.95, 70, 10], [2.55, 76, 12]];
  if (f === 0) { K.vorm(ster(x, y, 116, 12, 0.5, 0.2, 1, 0.42)); K.schaduw(0, 4, 4); return; }
  K.vorm(klont(x, y, 52 * q, 47 * q, 0.16, 1)); for (const [a, l, w] of A) { const P = [], L = l * q * (f === 1 ? 1 : 0.94); for (let i = 0; i <= 8; i++) { const u = i / 8, r = 30 + (L - 30) * u; P.push([x + Math.cos(a) * r, y + Math.sin(a) * r + z * 0.05 * u, (w * (2.1 * Math.pow(1 - u, 2.2) + 0.42)) * q]); } K.vorm(sliert(P)); const e = P[8]; K.vorm(klont(e[0], e[1], w * 0.62 * q, w * 0.55 * q, 0.1, a)); }
  for (const [dx, l, w] of [[-30, 0.62, 9], [4, 1, 12], [32, 0.45, 8]]) { const L = 40 + z * l * 0.82, P = []; for (let i = 0; i <= 8; i++) { const u = i / 8; P.push([x + dx + 2 * Math.sin(u * 3), y + 14 + L * u, w * (1 - 0.55 * Math.sin(u * 1.9)) * (f === 3 ? 0.85 : 1)]); } K.vorm(sliert(P)); K.vorm(klont(P[8][0], P[8][1], w * 0.86, w * 1.1, 0.06)); }
  K.vorm(klont(x - 96, y - 62, 7)); K.vorm(klont(x + 92, y + 46, 6)); K.schaduw(11); K.glans([[x - 34, y - 2, 1], [x - 32, y - 20, 6], [x - 20, y - 34, 6.5], [x - 4, y - 40, 1]]); K.toon(klont(x - 38, y + 14, 4.5), 4);
}
// ---- knal: flits, vuurbal, vuur kruipt weg in rook, rook krijgt gaten en valt uiteen ----
const BOL = [[0.02, 0.05, 0.62], [-0.62, 0.20, 0.46], [0.66, 0.12, 0.42], [-0.34, -0.50, 0.50], [0.36, -0.56, 0.44], [0.02, -0.86, 0.36], [-0.88, -0.24, 0.30], [0.90, -0.30, 0.28], [0.34, 0.44, 0.36], [-0.34, 0.46, 0.34]];
function boem(K, f) {
  const x = 128, y = 136; K.ink = 5;
  if (f === 0) { K.ink = 0; K.vorm(ster(x, y, 122, 13, 0.46, 0.3, 1, 0.5)); K.schaduw(0, 3, 3); K.toon(ster(x, y, 98, 13, 0.46, 0.3, 1, 0.5), 4); return; }
  const G = [0, 62, 78, 86, 90, 93, 95, 97][f], rk = [0, 1.04, 1.06, 1.02, 0.96, 0.88, 0.74, 0.56][f], op = [0, 0, 0, 3, 7, 12, 18, 25][f], F = [[], [1, 0.98, 0.84, 0.66], [1, 0.90, 0.76, 0.54], [0.90, 0.72, 0.52, 0.26], [0.86, 0.36, 0.16, 0], [0.84, 0, 0, 0], [0.82, 0, 0, 0], [0.78, 0, 0, 0]][f];
  const L = BOL.map(([a, b, r], i) => [x + a * G, y + b * G - op, r * G * rk * (0.94 + 0.12 * Math.sin(i * 2.3 + f * 0.7)), i]);
  if (f === 1) K.vorm(ster(x, y, 118, 12, 0.5, 0.45, 1, 0.45)); for (const [a, b, r, i] of L) K.vorm(klont(a, b, r, r * 0.95, 0.07, i + f * 0.3)); K.T.fillStyle = '#000'; K.T.fillRect(0, 0, 256, 256); if (f === 1) K.toon(ster(x, y, 118, 12, 0.5, 0.45, 1, 0.45), 2);
  for (let q = 0; q < 4; q++) if (F[q]) for (const [a, b, r, i] of L) { const u = q ? [1.15, 0.9, 1.1, 1, 0.8, 0.7, 0.55, 0.5, 1, 0.95][i] * (q === 3 && i % 3 === 1 ? 0 : 1) : 1, c = q ? 1 - 0.13 * q : 1; if (r * F[q] * u < 8 || q && f === 4 && i !== 0 && i !== 1 && i !== 8) continue; K.toon(klont(lerp(x, a, c) - r * 0.10, lerp(y, b, c) - r * (q ? -0.04 : 0.13), r * F[q] * u, r * F[q] * u * 0.94, 0.09, i * 1.7 + f * 0.3 + q), q + 1); }
  if (f > 1 && f < 6) for (const [i, d] of [[3, 1], [2, -1], [9, 1]]) { const [a, b, r] = L[i]; K.lijn(krul(a, b, r * 0.62, d > 0 ? 2.4 : 0.8, d, 2.5)); }
  // gaten van binnenuit
  const Gt = [[], [], [], [], [[0.30, -0.12, 0.17]], [[0.26, -0.10, 0.40], [0.62, -0.42, 0.20]], [[0.22, -0.02, 0.60], [0.72, -0.30, 0.36], [-0.34, 0.30, 0.26], [0.95, 0.30, 0.24]], [[0.24, 0.02, 0.74], [0.70, -0.22, 0.50], [-0.42, 0.34, 0.42], [-0.30, -0.62, 0.20], [0.60, 0.62, 0.40]]][f];
  for (const [a, b, r] of Gt) K.gat(klont(x + a * G, y + b * G - op, r * G, r * G * 0.9, 0.16, a * 9 + 2), 4);
}
// ---- stofwolkje met krul ----
function wolk(K, f) {
  const x = 64, y = 68, g = [0.50, 0.74, 0.90, 0.98, 1, 1, 0.98, 0.95][f], B = [[0, 8, 27], [-26, 10, 21], [27, 11, 19], [-13, -14, 23], [15, -12, 20], [2, -26, 13]], kr = [1, 1, 1, 1, 0.96, 0.90, 0.78, 0.62][f]; K.ink = 3;
  for (const [a, b, r] of B) K.vorm(klont(x + a * g, y + b * g - f * 0.8, r * g * kr, r * g * kr * 0.95, 0.06, a)); K.schaduw(7 * g); if (f && f < 5) K.lijn(krul(x + 9 * g, y - 5 * g, 15 * g, 2.7, 1, 1.9)); if (f > 1 && f < 5) K.lijn(krul(x - 22 * g, y + 10 * g, 9 * g, 0.4, -1, 1.5));
  const Gt = [[], [], [], [], [[14, 6, 8]], [[12, 4, 19]], [[9, 3, 28], [30, -8, 12], [-14, 24, 9]], [[7, 4, 34], [30, -10, 18], [-18, 22, 15]]][f]; for (const [a, b, r] of Gt) K.gat(klont(x + a, y + b, r, r * 0.88, 0.14, a + 1), 2.4);
}
// ---- schokring: penseelhaal die dunner wordt en in stukken breekt ----
function ring(K, f) {
  K.ink = 0; const w = [21, 14, 9, 5][f], stuk = [[[0.3, 6.45]], [[0.5, 6.35]], [[0.6, 2.5], [2.75, 4.6], [4.95, 6.5]], [[0.75, 1.75], [2.2, 3.5], [4.05, 4.7], [5.3, 6.4]]][f];
  for (const [a, b] of stuk) { const P = [], n = Math.ceil((b - a) * 9); for (let i = 0; i <= n; i++) { const u = i / n, h = lerp(a, b, u), e = Math.min(1, Math.min(u, 1 - u) * (b - a) * 2.2), d = w * (0.62 + 0.38 * Math.sin(h * 1.0 + 0.5)) * Math.pow(e, 0.7) + 0.3; P.push([128 + Math.cos(h) * (121 - w * 0.5 - d * 0.35), 128 + Math.sin(h) * (121 - w * 0.5 - d * 0.35), d * 0.62]); } K.vorm(sliert(P)); } K.schaduw(0, 3, 3);
  T4(K); function T4(k) { if (f > 1) return; const P = []; for (let i = 0; i <= 14; i++) { const h = 3.3 + i / 14 * 1.7; P.push([128 + Math.cos(h) * (118 - w * 0.6), 128 + Math.sin(h) * (118 - w * 0.6), w * 0.22 * Math.sin(i / 14 * 3.14) + 0.2]); } k.glans(P); }
}
function inslag(K, f) { K.ink = 0; const p = f ? ster(128, 128, 122, 9, 0.24, 0.9, 1, 0.62) : ster(128, 128, 122, 11, 0.44, 0.2, 1, 0.42); K.vorm(p); K.schaduw(0, 3, 3); K.toon(f ? ster(128, 128, 84, 9, 0.24, 0.9, 1, 0.62) : ster(128, 128, 99, 11, 0.44, 0.2, 1, 0.42), 4); if (f) K.gat(klont(128, 128, 20, 18, 0.2, 1), 0); }
// ---- kleingoed (64 px) ----
const KLEIN = {
  druppel(K, f) { K.ink = 5; const P = f ? [[7, 34, 0.8], [18, 32, 2.6], [28, 31, 5], [38, 32, 10], [47, 32, 13], [54, 32, 9], [58, 32, 3]] : [[6, 29, 0.8], [15, 31, 3.4], [23, 33, 3.6], [32, 33, 8], [42, 32, 14.5], [51, 32, 12.5], [58, 32, 4]]; K.vorm(sliert(P)); K.schaduw(5); K.glans([[37, 27, 0.6], [42, 24.5, 2.3], [48, 25.5, 0.8]]); },
  gelei(K) { K.ink = 5; K.vorm(klont(32, 32, 22, 19, 0.16, 2)); K.schaduw(7); K.glans([[19, 31, 0.6], [22, 24, 2.8], [30, 19, 0.8]]); },
  rots(K, f) {   // steenbrok: afgesleten hoeken, licht bovenvlak, één barstje
    K.ink = 4; const p = [[[9, 44], [11, 29], [20, 20], [25, 12], [42, 13], [53, 23], [51, 34], [57, 43], [47, 52], [22, 53]], [[8, 38], [14, 25], [27, 21], [36, 14], [50, 21], [56, 35], [51, 47], [36, 48], [27, 53], [13, 49]], [[14, 48], [12, 34], [21, 26], [22, 14], [36, 11], [44, 21], [52, 30], [49, 46], [38, 53], [25, 50]]][f], z = (q, d) => { const s = new Path2D(), n = q.length; for (let i = 0; i < n; i++) { const a = q[(i + n - 1) % n], b = q[i], c = q[(i + 1) % n], h = (u, v) => [lerp(b[0], u[0], d), lerp(b[1], u[1], d)], A = h(a), C = h(c); i ? s.lineTo(...A) : s.moveTo(...A); s.quadraticCurveTo(b[0], b[1], ...C); } s.closePath(); return s; };
    K.vorm(z(p, 0.22)); K.schaduw(0, 1, 1); const m = [[36, 32], [31, 36], [33, 31]][f]; K.toon(z([p[0], p[1], p[2], p[3], p[4], p[5], [m[0] + 6, m[1] - 3], [m[0] - 5, m[1] + 4], [m[0] - 13, m[1] + 3]], 0.18), 3); K.toon(z([p[2], p[3], p[4], [m[0] + 2, m[1] - 12], [m[0] - 8, m[1] - 9]], 0.2), 4); K.lijn([[m[0] + 9, m[1] + 4, 0.3], [m[0] + 7, m[1] + 9, 1.3], [m[0] + 10, m[1] + 13, 0.4]]);
  },
  homp(K, f) {   // uitgescheurde hap: rond en zacht, met een rafelkant
    K.ink = 4; const n = 16, p = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, rf = Math.cos(a - 0.9 - f) > 0.35 ? (i % 2 ? 0.80 : 1.06) : 1; p.push([32 + Math.cos(a) * 23 * rf * (1 + 0.08 * Math.sin(a * 2 + f)), 32 + Math.sin(a) * [18, 21, 16][f] * rf]); } K.vorm(glad(p)); K.schaduw(9); K.glans([[17, 29, 0.6], [21, 22, 2.6], [30, 18, 0.7]]); K.toon(klont(38, 33, 3.4, 2.6), 1); K.toon(klont(28, 38, 2.4, 2), 1);
  },
  splinter(K, f) { K.ink = 3.6; const p = f ? [[5, 34], [16, 25], [50, 24], [60, 29], [48, 33], [57, 38], [20, 40]] : [[5, 30], [13, 26], [40, 22], [59, 32], [44, 35], [50, 41], [15, 39], [19, 34]]; K.vorm(hoekig(p)); K.schaduw(6); K.lijn([[20, 33, 0.3], [31, 31, 1.1], [42, 31, 0.3]]); },
  blad(K) { K.ink = 3.6; K.vorm(glad([[4, 36], [16, 21], [34, 14], [52, 20], [62, 34], [48, 44], [28, 48], [13, 44]])); K.schaduw(9); K.lijn([[7, 37, 0.8], [26, 34, 1.5], [50, 32, 0.4]]); },
  hart(K) { K.ink = 4; const s = new Path2D('M32 55C10 40 5 27 10 17C15 8 27 9 32 20C36 9 50 7 55 17C59 28 50 42 32 55Z'); K.vorm(s); K.schaduw(6); K.glans([[15, 27, 0.6], [16, 20, 2.6], [22, 15, 0.8]]); },
  glim(K) { K.ink = 0; const s = new Path2D('M31 2C33 24 38 30 60 33C38 35 34 40 33 62C30 40 26 36 4 32C26 29 29 24 31 2Z'); K.vorm(s); K.schaduw(0, 3, 3); K.toon(new Path2D('M31 14C33 26 37 31 50 33C37 34 34 38 33 50C30 38 27 35 14 32C27 30 29 26 31 14Z'), 4); },
  snipper(K) { K.ink = 0; K.vorm(glad([[19, 6], [38, 9], [46, 26], [43, 44], [47, 58], [28, 56], [19, 42], [22, 24]])); K.schaduw(16); },
  oog(K) { K.ink = 5; K.vorm(klont(32, 32, 22, 21, 0.05)); K.schaduw(5, 4, 1); K.lijn([[37, 24, 7], [38, 30, 8], [38, 36, 7]]); },
  streep(K) { K.ink = 0; K.vorm(sliert([[3, 32, 0.4], [16, 32.5, 6], [32, 32, 15], [46, 31, 25], [55, 31, 25], [60, 32, 10]])); K.schaduw(0, 3, 3); K.toon(sliert([[22, 32, 0.4], [36, 32, 7], [48, 31, 14], [56, 31, 12]]), 4); },
};
// ---- het biljet: eigen ontwerp, een paddenstoeltje in een crème ovaal ----
// kl = [groen donker, groen, lichtgroen, crème, rood, inkt, wit]; licht = 0 geeft de afgewende (donkere) kant
export function tekenBiljet(x, w, h, kl, licht = 1) {
  const z = (t) => kl[licht ? t : Math.max(0, t - 1)], s = w / 128; x.save(); x.scale(s, h / 76); x.lineJoin = x.lineCap = 'round'; const inkt = kl[5];
  const papier = new Path2D('M8 9C30 5 50 9 70 7C88 5 104 8 119 6C122 24 119 40 121 57L108 69C84 67 60 71 38 68C26 67 17 70 7 68C9 50 5 30 8 9Z'); x.strokeStyle = inkt; x.lineWidth = 9; x.stroke(papier); x.fillStyle = z(2); x.fill(papier);
  x.fillStyle = z(1); x.fill(new Path2D('M16 16C44 13 84 15 112 13C114 28 112 42 113 53L104 61C74 60 44 63 15 61C17 46 14 32 16 16Z'));
  x.fillStyle = kl[licht ? 0 : 1]; for (const [a, b] of [[25, 25], [103, 23], [25, 52]]) { x.beginPath(); x.ellipse(a, b, 4.5, 4, 0, 0, TAU); x.fill(); }
  x.fillStyle = z(3); x.strokeStyle = inkt; x.lineWidth = 3; x.beginPath(); x.ellipse(64, 38, 30, 26, -0.06, 0, TAU); x.stroke(); x.fill();
  const steel = new Path2D('M57 38C58 46 56 51 54 57C60 60 69 60 75 56C71 50 71 44 71 38Z'), hoed = new Path2D('M41 40C41 25 52 16 65 17C78 17 88 26 87 39C78 44 50 45 41 40Z'); x.lineWidth = 7; x.stroke(steel); x.fillStyle = z(3); x.fill(steel); x.stroke(hoed); x.fillStyle = kl[4]; x.fill(hoed);
  x.fillStyle = kl[6]; for (const [a, b, r] of [[56, 30, 4.6], [72, 26, 3.6], [77, 36, 2.8]]) { x.beginPath(); x.ellipse(a, b, r, r * 0.9, 0, 0, TAU); x.fill(); }
  x.fillStyle = z(3); x.strokeStyle = inkt; x.lineWidth = 3; const oor = new Path2D('M121 57L108 69C108 64 107 60 106 56C111 58 116 58 121 57Z'); x.fill(oor); x.stroke(oor); x.restore();   // omgevouwen hoekje
}
const GR = (t) => { const v = Math.round(t / 4 * 255); return `rgb(${v},${v},${v})`; };
function biljet(K, f) {   // vier wappertekeningen: het papier golft, de afgewende kant is donker
  const N = 128, a = doek(N, 76), b = doek(N, 76), sil = doek(N, 76), vul = doek(N, 76), kl = [0, 1, 2, 3, 4].map(GR).concat(['#000', GR(3)]); tekenBiljet(a, N, 76, kl, 1); tekenBiljet(b, N, 76, kl, 0); tekenBiljet(sil, N, 76, Array(7).fill('#fff')); tekenBiljet(vul, N, 76, [...Array(5).fill('#fff'), '#000', '#fff']);
  const P = [0.2, 1.8, 3.4, 5.0][f], y = (u) => 15 * Math.sin(u * 4.4 + P) + (u - 0.5) * [10, -4, -14, 6][f], br = [0.84, 0.74, 0.86, 0.66][f]; let X = 64 - 64 * br;
  for (let i = 0; i < N; i++) { const u = i / N, h = Math.cos(u * 4.4 + P), dx = br * (1 - 0.30 * h * h) * 1.17, yy = 26 + y(u); K.S.drawImage(sil.canvas, i, 0, 1, 76, X, yy, dx + 0.7, 76); K.V.drawImage(vul.canvas, i, 0, 1, 76, X, yy, dx + 0.7, 76); K.T.drawImage((h > 0.58 ? b : a).canvas, i, 0, 1, 76, X, yy, dx + 0.7, 76); X += dx; }
}

let vel = null;
export function effectVel() {
  if (vel) return vel; if (typeof document === 'undefined') return (vel = new THREE.Texture());
  const c = doek(W, H); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); const groot = tafel(256, c), mid = tafel(128, c), kl = tafel(64, c), D = { kroon, plas, muur, boem, wolk, ring, inslag, biljet, ...KLEIN };
  for (const k in VEL) { const [x, y, m, n] = VEL[k], K = m === 256 ? groot : m === 128 ? mid : kl; for (let f = 0; f < n; f++) { K.schoon(); K.ink = 5; D[k](K, f); K.af(x + f * m, y); } }
  vel = new THREE.CanvasTexture(c.canvas); vel.flipY = false; vel.colorSpace = THREE.NoColorSpace; vel.minFilter = THREE.LinearMipmapLinearFilter; vel.magFilter = THREE.LinearFilter; vel.anisotropy = 2; return vel;
}
