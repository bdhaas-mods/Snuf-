// scheur.js — barsten in de maan: de korst valt uiteen in schollen, en tussen die schollen loopt één samenhangend net van scheuren. Eerst donker, later met gloeiende lava erin.
const ruis = (a, b = 0) => { const q = Math.sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return q - Math.floor(q); };
/** het net tussen de schollen op [0,W]x[0,H]; maat = grootte van een scholl; rond = links en rechts sluiten op elkaar aan. Geeft hoekige lijnstukken die in de knopen precies samenkomen */
export function schollen(W, H, maat, zaad, rond) {
  const nx = Math.max(2, Math.round(W / maat)), ny = Math.max(2, Math.round(H / maat)), dx = W / nx, dy = H / ny, P = []; 
  for (let j = -2; j < ny + 2; j++) for (let i = -2; i < nx + 2; i++) { const k = rond ? ((i % nx) + nx) % nx : i; P.push([(i + 0.5 + (j & 1 ? 0.25 : -0.25) + (ruis(k + zaad, j) - 0.5) * 0.75) * dx, (j + 0.5 + (ruis(k + 31 + zaad, j + 17) - 0.5) * 0.75) * dy]); }
  const uit = [], R2 = (maat * 3.2) ** 2;
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) { const A = P[a], B = P[b], ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey; if (l2 > R2) continue;
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, l = Math.sqrt(l2), ux = -ey / l, uy = ex / l; let t0 = -maat * 2.5, t1 = maat * 2.5;      // de middellijn, afgeknipt door elk ander punt
    for (let c = 0; c < P.length && t0 < t1; c++) { if (c === a || c === b) continue; const C = P[c], fx = C[0] - A[0], fy = C[1] - A[1], n = ux * fx + uy * fy, r = ((C[0] ** 2 + C[1] ** 2) - (A[0] ** 2 + A[1] ** 2)) / 2 - mx * fx - my * fy; if (Math.abs(n) < 1e-9) { if (r < 0) t1 = t0; } else if (n > 0) t1 = Math.min(t1, r / n); else t0 = Math.max(t0, r / n); }
    if (t1 - t0 < maat * 0.02) continue; const L = t1 - t0, N = Math.max(1, Math.round(L / (maat * 0.20))), q = []; let kant = ruis(Math.round(mx * 9), Math.round(my * 9)) < 0.5 ? 1 : -1;
    for (let i = 0; i <= N; i++) { const t = t0 + L * i / N, z = i && i < N ? (kant = -kant) * maat * (0.015 + 0.055 * ruis(Math.round(my * 13) + i, i)) : 0; q.push([mx + ux * t + ex / l * z, my + uy * t + ey / l * z]); } uit.push(q); }
  return uit;
}
/** breedte(x, y) = 0..1: hoe ver de barst daar open staat; d = de volle breedte. Alles gaat laag voor laag over het hele net, dus nergens loopt een inktrand door de lava heen */
export function trekNet(x, L, breedte, d, lava, inkt = '#1a0b38') {
  const S = []; for (const p of L) for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], n = 3; let u = a, w0 = breedte(a[0], a[1]); for (let k = 1; k <= n; k++) { const t = k / n, v = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], w1 = breedte(v[0], v[1]); if (w0 + w1 > 0.05) S.push([u[0], u[1], v[0], v[1], (w0 + w1) / 2]); u = v; w0 = w1; } }
  const laag = (c, k, f, e = 0, ox = 0, oy = 0, min = 0) => { c.strokeStyle = k; c.lineCap = c.lineJoin = 'round'; for (const [a, b, p, q, w] of S) { const B = w * d * f + e * Math.min(1, w * 4); if (w < min || B < Math.min(0.2, d * 0.05)) continue; c.lineWidth = B; c.beginPath(); c.moveTo(a + ox, b + oy); c.lineTo(p + ox, q + oy); c.stroke(); } };
  const g = document.createElement('canvas'), T = x.getTransform(); g.width = x.canvas.width; g.height = x.canvas.height; const c = g.getContext('2d'), gloed = (k, f, a, ox = 0, oy = 0) => { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, g.width, g.height); c.setTransform(T); laag(c, k, f, 0, ox, oy); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = a; x.drawImage(g, 0, 0); x.restore(); };
  if (!lava) { gloed('#fff8ee', 1.0, 0.75, d * 0.55, d * 0.6); laag(x, inkt, 1); return; }      // de rand van de schol vangt licht
  // de rots eromheen is geblakerd en gloeit na
  gloed('#ff5a1e', 3.0, 0.36);
  laag(x, inkt, 1.12, d * 0.30, -d * 0.07, -d * 0.09); laag(x, inkt, 1.12, d * 0.22);      // de donkere wand van de scheur, linksboven dikker: de lava ligt dieper
  laag(x, '#d42410', 1.0); laag(x, '#ff6a12', 0.78, 0, d * 0.03, d * 0.04); laag(x, '#ffb81c', 0.50, 0, d * 0.05, d * 0.06, 0.16); laag(x, '#fff3a6', 0.22, 0, d * 0.06, d * 0.08, 0.42);
}
export { ruis };
