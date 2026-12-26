// maanbeeld.js — de maan aan de hemel, met de hand geschilderd: zeeën, kraters met een rand, licht en schaduw als op een bol; en hoe hij per klap verder openbarst.
import { LAVA, ROOD } from './stand.js';
import { schollen, trekNet, ruis } from './scheur.js';
const TAU = Math.PI * 2, M = 192;
// per tekenstijl: inkt, lijndikte, licht, gewoon, schaduw, diepe schaduw, zee, kraterbodem
const VERF = [['#4a3270', 2.5, '#fff8ea', '#f1e2ea', '#cbb0dc', '#9a7cc4', '#dcc6dc', '#cdb2d2'], ['#160826', 6, '#fffaea', '#fff0c8', '#e2c0dc', '#a883d4', '#f0d0c4', '#dfb0c2'], ['#5a1f5a', 0, '#fff6e4', '#fbe9cf', '#ffb9a8', '#ff7c74', '#ffd2b4', '#ff9fa4'], ['#6b4a94', 4.5, '#fffaf0', '#fff0dc', '#e6cbe0', '#b795d0', '#f3dcd4', '#e2bfce'], ['#2b2430', 5, '#fff3a8', '#ffdc5a', '#f7b43a', '#e08a2a', '#ffcb48', '#f0a83a'], ['#160826', 5, '#fffaf0', '#fff0dc', '#e2c6e2', '#ac8ad2', '#f2dad4', '#dfbccd']];
const KRATERS = [[30, -34, 19], [-42, -16, 15], [6, 42, 25], [-14, -68, 10], [-56, 34, 12], [68, 14, 10], [50, 58, 12], [-22, 14, 7], [58, -34, 6], [-70, -14, 6], [-32, 72, 9], [22, 4, 5], [-6, -36, 6], [82, -14, 5], [40, 26, 5]];
const blob = (x, a, b, r, z, plat = 1) => { x.beginPath(); for (let i = 0; i <= 40; i++) { const h = i / 40 * TAU, w = r * (1 + 0.14 * Math.sin(h * 3 + z) + 0.09 * Math.sin(h * 5 + z * 2.3)); x.lineTo(a + Math.cos(h) * w, b + Math.sin(h) * w * plat); } x.closePath(); };
let net = null;
/** een plat net om de bol leggen: naar de rand toe wordt alles smaller en dichter op elkaar */
const bolNet = () => net ||= schollen(400, 400, 54, 8).map((p) => p.map(([a, b]) => { const x = a - 200, y = b - 200, l = Math.hypot(x, y) || 1, r = 104 * Math.sin(Math.min(1, l / 176) * Math.PI / 2) * (l > 176 ? l / 176 : 1); return [x / l * r, y / l * r]; }));
export function schilderMaan(t, n, stijl) {
  const c = t.image, x = c.getContext('2d'), S = c.width / 384, R = stijl ? 104 : 92, F = R / 104, [ink, lw, LI, GE, SC, DI, ZE, KR] = VERF[stijl] || VERF[1], rood = n >= ROOD, k = n < LAVA ? 0 : Math.min(10, n - LAVA + 1), u = k / 10;
  if (!t.gaaf) { t.gaaf = document.createElement('canvas'); t.gaaf.width = t.gaaf.height = c.width; t.gaaf.getContext('2d').drawImage(c, 0, 0); }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'copy'; x.drawImage(t.gaaf, 0, 0); x.globalCompositeOperation = 'source-over'; x.setTransform(S, 0, 0, S, 0, 0);
  const bol = (r, kl, dx = 0, dy = 0) => { x.fillStyle = kl; x.beginPath(); x.arc(M + dx * F, M + dy * F, r, 0, TAU); x.fill(); };
  // de gloed eromheen groeit met de lava mee, van een zweem oranje tot een vurige krans
  if (k) { if (rood) { x.globalCompositeOperation = 'copy'; bol(188, 'rgba(255,60,20,.15)'); x.globalCompositeOperation = 'source-over'; } for (const [r, kl, a] of [[168, '255,70,20', 0.22], [146, '255,92,24', 0.36], [126, '255,146,40', 0.55]]) { x.fillStyle = `rgba(${kl},${rood ? a : a * (0.06 + 0.40 * u)})`; x.beginPath(); for (let i = 0; i <= 120; i++) { const h = i / 120 * TAU, w = (r + (rood ? 5 : 2) * Math.sin(h * 9 + r) + 2.5 * Math.sin(h * 17)) * F; x.lineTo(M + Math.cos(h) * w, M + Math.sin(h) * w); } x.fill(); } }
  if (stijl === 2) bol(R, rood ? '#ff8a1e' : '#ff5a3c', 11, 9); if (lw) bol(R + lw, ink); x.save(); x.beginPath(); x.arc(M, M, R, 0, TAU); x.clip();
  // 1. de bol: licht van linksboven, in vlakke banen naar de nachtkant
  const P = rood ? ['#b3261f', '#8f1a1e', '#651020', '#430a1c'] : [LI, GE, SC, DI]; bol(R, P[3]); bol(R * 1.02, P[2], -17, -19); bol(R * 1.02, P[1], -34, -37); if (!rood) bol(R * 0.72, P[0], -34, -36);
  x.translate(M, M); x.scale(F, F);
  // 2. zeeën en stralen
  if (!rood) { x.globalAlpha = 0.85; x.fillStyle = ZE; for (const [a, b, r, z, p] of [[-30, -34, 27, 1, 0.8], [2, -8, 22, 2.4, 0.7], [-46, 6, 20, 4, 0.9], [34, 22, 24, 5.1, 0.75], [-12, 62, 18, 0.4, 0.7]]) { blob(x, a, b, r, z, p); x.fill(); } x.globalAlpha = 0.55; x.strokeStyle = LI; x.lineCap = 'round'; for (let i = 0; i < 11; i++) { const h = i / 11 * TAU + 0.2, r1 = 30, r2 = 42 + 22 * ruis(i, 4); x.lineWidth = 2.2; x.beginPath(); x.moveTo(6 + Math.cos(h) * r1, 42 + Math.sin(h) * r1 * 0.9); x.lineTo(6 + Math.cos(h) * r2, 42 + Math.sin(h) * r2 * 0.9); x.stroke(); } x.globalAlpha = 1; }
  // 3. kraters: opgeworpen rand, schaduw binnenin aan de lichtkant, lichtrandje aan de overkant; naar de rand van de bol toe platgedrukt
  for (const [a, b, r] of KRATERS) { const l = Math.hypot(a, b), h = Math.atan2(b, a), q = Math.sqrt(Math.max(0.12, 1 - (l / 108) ** 2)); x.save(); x.translate(a, b); x.rotate(h); x.scale(q, 1); x.rotate(-h); const el = (kl, f, dx = 0, dy = 0) => { x.fillStyle = kl; x.beginPath(); x.arc(dx * r, dy * r, r * f, 0, TAU); x.fill(); };
    el(rood ? '#d2402a' : LI, 1.16, -0.06, -0.07); el(rood ? '#4a0a1c' : DI, 1.03, 0.03, 0.03); el(rood ? '#7c1520' : KR, 0.92, 0.12, 0.13); if (r > 9) { el(rood ? '#9a2222' : ZE, 0.52, 0.22, 0.24); if (r > 17) { el(rood ? '#d2402a' : LI, 0.13, 0.02, 0.0); } } x.restore();
    if (lw > 3 && r > 8) { x.strokeStyle = ink; x.lineWidth = 2.6; x.lineCap = 'round'; x.beginPath(); x.ellipse(a, b, r * 1.02 * (0.5 + 0.5 * q), r * 1.02 * (0.5 + 0.5 * q), 0, 2.75, 5.0); x.stroke(); } }
  for (let i = 0; i < 46; i++) { const h = ruis(i, 1) * TAU, l = Math.sqrt(ruis(i, 2)) * 98, r = 0.8 + 1.5 * ruis(i, 3); x.fillStyle = i % 3 ? (rood ? '#4a0a1c' : DI) : (rood ? '#e8542e' : LI); x.globalAlpha = 0.6; x.beginPath(); x.ellipse(Math.cos(h) * l, Math.sin(h) * l, r * 1.3, r, 0, 0, TAU); x.fill(); } x.globalAlpha = 1;
  if (k) {
    // 4. waar de lava komt, wordt de korst heet en donker
    const H = [[-14, 10, 1], [38, -22, 0.72], [-34, -44, 0.62], [22, 58, 0.66]], hitte = (a, b, r, i) => { const h = Math.atan2(b, a); return r * (1 + 0.22 * Math.sin(h * 3 + i * 2) + 0.12 * Math.sin(h * 7 + i)); };
    const reik = (i) => Math.max(0, (34 + 82 * u) * H[i][2] - (i ? 26 * (1 - u) : 0)), warm = (a, b) => { let w = 0; for (let i = 0; i < 4; i++) { const d = Math.hypot(a - H[i][0], b - H[i][1]), r = hitte(a - H[i][0], b - H[i][1], reik(i), i); if (r > 4) w = Math.max(w, 1 - d / r); } return w; };
    if (!rood) for (const [f, kl, al] of [[1.10, '#ff8a4a', 0.26], [0.80, '#e2502e', 0.26], [0.50, '#8a1c2c', 0.36]]) { const g = document.createElement('canvas'); g.width = g.height = c.width; const y = g.getContext('2d'); y.setTransform(x.getTransform()); y.fillStyle = kl; for (let i = 0; i < 4; i++) { const r = reik(i) * f; if (r < 5) continue; blob(y, H[i][0], H[i][1], r, i * 2 + 1); y.fill(); } x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = al; x.drawImage(g, 0, 0); x.restore(); }
    // 5. eerst haarscheuren die vooruitlopen, dan de lava zelf; hier en daar staat hij in een plas
    const N = bolNet(), rand = (a, b) => Math.sqrt(Math.max(0.10, 1 - (a * a + b * b) / 11600)), plas = [[-20, 16], [44, -14], [-38, -40], [16, 62], [-62, 30], [66, 40]]; if (!rood) trekNet(x, N, (a, b) => { const w = warm(a, b) + 0.42; return w > 0 ? Math.min(1, w * 1.6) * rand(a, b) : 0; }, 2.1, 0, '#5a2038');
    trekNet(x, N, (a, b) => { let w = rood ? 0.62 + 0.55 * Math.max(0, 1 - Math.hypot(a + 10, b - 8) / 74) : Math.pow(Math.max(0, warm(a, b)), 0.5); if (w > 0) plas.forEach(([p, q], i) => { if (u * 7 > i + 1 || rood) w += w * 1.1 * Math.max(0, 1 - Math.hypot(a - p, b - q) / 15); }); return w * (0.35 + 0.65 * rand(a, b)); }, rood ? 9.5 : 7 + 3 * u, 1, rood ? '#2e0614' : '#5a1020');
  }
  // 6. een lichtrandje langs de verlichte kant; bij lava ook gloed aan de nachtkant
  x.lineCap = 'round'; x.lineWidth = 3.4; x.strokeStyle = rood ? '#ff9a3a' : '#ffffff'; x.globalAlpha = 0.8; x.beginPath(); x.arc(0, 0, 100.5, 3.35, 4.65); x.stroke(); if (k) { x.strokeStyle = '#ff7a2a'; x.globalAlpha = 0.25 + 0.6 * u; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 100, -0.1, 1.5); x.stroke(); } x.globalAlpha = 1; x.restore();
  // 7. brokken die losraken en eromheen zweven
  for (let i = 0; i < Math.max(0, n - 13); i++) { const h = i * 2.39996 + 0.4, d = R + 18 + (i * 7 % 5) * 6.5, r = 4.5 + (i * 5 % 4) * 2.3, a = M + Math.cos(h) * d, b = M + Math.sin(h) * d, V = (e, dx = 0, f = 1) => { x.beginPath(); for (let j = 0; j < 8; j++) { const q = j / 8 * TAU + i, w = (r + e) * f * (0.80 + 0.20 * Math.sin(j * 2.3 + i)); x.lineTo(a + dx + Math.cos(q) * w, b + dx + Math.sin(q) * w); } x.closePath(); }; V(2.6); x.fillStyle = ink; x.fill(); V(0); x.fillStyle = rood ? '#7a1420' : SC; x.fill(); V(0, -r * 0.14, 0.74); x.fillStyle = rood ? '#b8301f' : GE; x.fill(); x.strokeStyle = '#ff7a1e'; x.lineWidth = r * 0.24; x.beginPath(); x.moveTo(a - r * 0.55, b + r * 0.1); x.lineTo(a - r * 0.05, b - r * 0.15); x.lineTo(a + r * 0.5, b + r * 0.25); x.stroke(); }
  t.needsUpdate = true;
}
