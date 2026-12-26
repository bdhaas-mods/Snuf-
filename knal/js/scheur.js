// scheur.js — barsten in de maan, met de hand op een canvas: eerst donker, later met gloeiende lava erin
const mulb = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** paden van één barst: begint in (x, y), loopt in richting h over lengte L en vertakt */
export function barst(zaad, x, y, h, L, tak = 2) {
  const R = mulb(zaad * 7919 + 13), uit = []; const loop = (x, y, h, L, w, tak) => { const n = Math.max(3, Math.min(tak > 1 ? 10 : 6, Math.round(L / 9))), p = [[x, y, w]], s = L / n; let a = h, kant = R() < 0.5 ? 1 : -1; for (let i = 1; i <= n; i++) { a = h + (kant = -kant) * (0.30 + 0.55 * R()); x += Math.cos(a) * s; y += Math.sin(a) * s; p.push([x, y, w * Math.pow(1 - i / n, 0.7) + 0.06]); if (tak > 0 && i > 0 && i < n && R() < 0.24) loop(x, y, h + (R() < 0.5 ? -1 : 1) * (0.6 + 0.5 * R()), L * (0.30 + 0.25 * R()), w * 0.62 * (1 - i / n) + 0.1, tak - 1); } uit.push(p); };
  loop(x, y, h, L, 1, tak); return uit;
}
/** x = 2d-context, P = paden, d = dikte, lava = 0 (alleen inkt) of 1 */
export function trekBarst(x, P, d, lava, inkt = '#1a0b38') {
  const laag = (k, f, e) => { x.fillStyle = k; for (const p of P) { const A = [], B = []; p.forEach(([a, b, w], i) => { const u = p[Math.max(0, i - 1)], v = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, r = Math.max(0, (w * d * f + e) / 2); A.push([a - (v[1] - u[1]) / l * r, b + (v[0] - u[0]) / l * r]); B.unshift([a + (v[1] - u[1]) / l * r, b - (v[0] - u[0]) / l * r]); }); x.beginPath(); A.concat(B).forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0], q[1])); x.closePath(); x.fill(); x.beginPath(); x.arc(p[0][0], p[0][1], Math.max(0, (p[0][2] * d * f + e) / 2), 0, 7); x.fill(); } };
  if (!lava) { laag(inkt, 1, 0); return; } laag(inkt, 1.25, d * 0.16); laag('#ff4a16', 1.12, 0); laag('#ffb01e', 0.62, 0); laag('#fff6c0', 0.20, 0);
}
