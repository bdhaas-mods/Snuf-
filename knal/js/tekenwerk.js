// tekenwerk.js — tekengereedschap voor figuren: vloeiende ledematen (vlees), bollen die mooi rond zijn waar je de omtrek ziet (bol),
// en inkt die precies op een vorm ligt (druk = vlak, streep = penseelstreek). Alles in ruststand, kijkrichting = z.
import * as THREE from 'three';
import { TAU, PI, clamp } from './artkit.js';
const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const op = (P, u) => { const f = clamp(u, 0, 1) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(f)), t = f - k, A = P[Math.max(0, k - 1)], B = P[k], C = P[k + 1], D = P[Math.min(P.length - 1, k + 2)]; return B.map((_, i) => cat(A[i], B[i], C[i], D[i], t)); };
const lijn = (P, u) => { const f = clamp(u, 0, 1) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(f)), t = f - k; return P[k].map((v, i) => v + (P[k + 1][i] - v) * t); };
const mk = (pos, nor, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g; };
// vlees: ledemaat of lijf langs punten [x, y, z, dikte in het vlak, diepte], alles vloeiend, met ronde uiteinden.
// o: seg rondom, n ringen, k0/k1 = lengte van de eindkap (0 = plat, 1 = halve bol), van/tot = stuk van de lengte, v = kleurgrens in een V,
//    t0/t1 = stuk van de omtrek (0 = bovenkant bij een lijf naar +x, 0.25 = naar de kijker, 0.5 = onderkant)
export function vlees(pts, o = {}) {
  const seg = o.seg || 12, n = o.n || (pts.length - 1) * 3, k0 = o.k0 ?? 1, k1 = o.k1 ?? 1, van = o.van ?? 0, tot = o.tot ?? 1, v = o.v || 0, t0 = o.t0 ?? 0, t1 = o.t1 ?? 1, P = pts.map((p) => [p[0], p[1], p[2], p[3], p[4] ?? p[3]]), R = [], pos = [], nor = [], idx = [];
  if (van <= 0) for (const h of k0 ? [0, 0.35, 0.68] : [0]) R.push([0, h * PI / 2, -k0]); for (let i = 0; i <= n; i++) { const u = i / n; if (u > van + v + 0.01 && u < tot - 0.01 || (u === 0 && van <= 0) || (u === 1 && tot >= 1)) R.push([u, PI / 2, 0]); } if (tot >= 1) for (const h of k1 ? [0.68, 0.35, 0] : [0]) R.push([1, h * PI / 2, k1]);
  if (van > 0) R.unshift([van, PI / 2, 0, 1]); if (tot < 1) R.push([tot, PI / 2, 0, 1]);
  const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const [u0, h, kap, grens] of R) for (let j = 0; j <= seg; j++) {
    const a = (t0 + (t1 - t0) * j / seg) * TAU, c = Math.cos(a), s = Math.sin(a), u = grens ? u0 + v * (1 - Math.abs(c)) : u0, q = op(P, u), e = 0.004, p0 = op(P, u - e), p1 = op(P, u + e);
    T.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const L = T.length() || 1; T.divideScalar(L); if (Math.hypot(T.x, T.y) < 0.15) A.set(0, 1, 0).addScaledVector(T, -T.y).normalize(); else A.set(-T.y, T.x, 0).normalize(); B.crossVectors(T, A);
    const f = Math.sin(h), k = Math.cos(h), hel = clamp((p1[3] - p0[3]) / L, -1.5, 1.5) * f, ra = Math.max(q[3], 1e-4), rb = Math.max(q[4], 1e-4), O = kap * k * ra;
    pos.push(q[0] + A.x * c * ra * f + B.x * s * rb * f + T.x * O, q[1] + A.y * c * ra * f + B.y * s * rb * f + T.y * O, q[2] + A.z * c * ra * f + B.z * s * rb * f + T.z * O);
    const nx = c * rb, ny = s * ra, l = Math.hypot(nx, ny) || 1, tz = kap ? Math.sign(kap) * k : -hel; const X = [0, 1, 2].map((i) => { const g = ['x', 'y', 'z'][i]; return (A[g] * nx + B[g] * ny) / l * Math.max(f, 1e-3) + T[g] * tz; }), m = Math.hypot(...X) || 1; nor.push(X[0] / m, X[1] / m, X[2] / m);
  }
  const W = seg + 1; for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + W; if (R[i][1] > 0) idx.push(a, a + 1, b); if (R[i + 1][1] > 0) idx.push(b, a + 1, b + 1); }
  return mk(pos, nor, idx);
}
// bol met de pool naar de kijker: ronde omtrek met weinig driehoeken
const bk = new Map(); export function bol(w = 24, h = 8) { const k = w * 100 + h; if (!bk.has(k)) { const g = new THREE.SphereGeometry(1, w, h); g.rotateX(PI / 2); g.deleteAttribute('uv'); bk.set(k, g); } return bk.get(k); }
// vorm op zijn plek zetten en teruggeven, zodat er inkt op gedrukt kan worden
export function zet(g, p = [0, 0, 0], s = 1, r = [0, 0, 0]) { const q = g.clone(), m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)); q.applyMatrix4(m); return q; }
// hoogste punt (naar de kijker) van een stel vormen boven (x, y): [z, nx, ny, nz] of null
function hoogte(G, x, y) {
  let z = -1e9, r = null; for (const g of G) { const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a] - x, ay = P[a + 1] - y, bx = P[b] - x, by = P[b + 1] - y, cx = P[c] - x, cy = P[c + 1] - y; if ((ax > 0 && bx > 0 && cx > 0) || (ax < 0 && bx < 0 && cx < 0) || (ay > 0 && by > 0 && cy > 0) || (ay < 0 && by < 0 && cy < 0)) continue;
    const D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-9) continue; const u = (bx * cy - cx * by) / D, v = (cx * ay - ax * cy) / D, w = 1 - u - v; if (u < -1e-5 || v < -1e-5 || w < -1e-5) continue; const h = u * P[a + 2] + v * P[b + 2] + w * P[c + 2]; if (h > z) { z = h; r = [h, u * N[a] + v * N[b] + w * N[c], u * N[a + 1] + v * N[b + 1] + w * N[c + 1], u * N[a + 2] + v * N[b + 2] + w * N[c + 2]]; } } }
  if (r) { const l = Math.hypot(r[1], r[2], r[3]) || 1; r[1] /= l; r[2] /= l; r[3] /= l; } return r;
}
// o.sch: de inkt krijgt altijd de schaduwtoon van zijn kleur (zachte plooi in plaats van zwarte lijn)
const toonS = (N) => { for (let i = 0; i < N.length; i += 3) { N[i] = 0.45; N[i + 1] = -0.35; N[i + 2] = 0.82; } };
// druk: vlak met een getekende omtrek [[x, y], …] op de vormen G. o: d = dikte van de inktlaag, hoek = hoekig, m = punten per stuk
export function druk(G, vorm, o = {}) {
  const N = vorm.length, m = o.hoek ? (o.m || 1) : (o.m || 4), C = [], pos = [], nor = [], idx = []; for (let i = 0; i < N; i++) for (let k = 0; k < m; k++) { const t = k / m, a = vorm[(i + N - 1) % N], b = vorm[i], c = vorm[(i + 1) % N], d = vorm[(i + 2) % N]; C.push(o.hoek ? [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t] : [cat(a[0], b[0], c[0], d[0], t), cat(a[1], b[1], c[1], d[1], t)]); }
  const mx = o.c ? o.c[0] : C.reduce((s, q) => s + q[0], 0) / C.length, my = o.c ? o.c[1] : C.reduce((s, q) => s + q[1], 0) / C.length, d = o.d ?? 0.014, ringen = o.r || 3, M = hoogte(G, mx, my) || [0, 0, 0, 1];
  const zetP = (x, y, L) => { let h = null, f = 1; for (let i = 0; i < 12 && !h; i++) { h = hoogte(G, mx + (x - mx) * f, my + (y - my) * f); if (!h) f *= 0.93; } h = h || L; pos.push(mx + (x - mx) * f, my + (y - my) * f, h[0] + d); nor.push(h[1], h[2], h[3]); };
  zetP(mx, my, M); const n = C.length; for (let r = 1; r <= ringen; r++) for (const [x, y] of C) zetP(mx + (x - mx) * r / ringen, my + (y - my) * r / ringen, M);
  for (let j = 0; j < n; j++) { const e = (j + 1) % n; idx.push(0, 1 + j, 1 + e); for (let r = 0; r < ringen - 1; r++) { const a = 1 + r * n + j, b = 1 + r * n + e; idx.push(a, a + n, b, b, a + n, b + n); } }
  if (o.sch) toonS(nor); return mk(pos, nor, idx);
}
// streep: penseelstreek [[x, y, halve breedte], …] op de vormen G (zonder G: los in de lucht op hoogte o.z)
export function streep(G, pts, o = {}) {
  const n = (pts.length - 1) * (o.m || 5), pos = [], nor = [], idx = [], d = o.d ?? 0.018; let L = [o.z || 0, 0, 0, 1];
  for (let i = 0; i <= n; i++) { const u = i / n, F = o.hoek ? lijn : op, p = F(pts, u), a = F(pts, u - 0.01), b = F(pts, u + 0.01), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = Math.max(p[2], 0.002); for (const s of [-1, 0, 1]) { const x = p[0] + nx * w * s, y = p[1] + ny * w * s, h = (G && hoogte(G, x, y)) || L; if (!s) L = h; pos.push(x, y, h[0] + d); nor.push(h[1], h[2], h[3]); } }
  for (let i = 0; i < n; i++) for (const k of [0, 1]) { const a = i * 3 + k, b = a + 3; idx.push(a, a + 1, b, b, a + 1, b + 1); } if (o.sch) toonS(nor); return mk(pos, nor, idx);
}
// grillige vlek rond (x, y): geen perfecte ovaal (z = 0: wel een zuivere ovaal, voor ogen)
export const vlekje = (x, y, rx, ry, a = 0, z = 1, n = 9) => { const C = [], c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < n; i++) { const t = i / n * TAU, q = z ? 1 + 0.16 * Math.sin(t * 2 + z * 1.7) + 0.13 * Math.sin(t * 3 + z * 4.1) : 1, X = Math.cos(t) * rx * q, Y = Math.sin(t) * ry * q; C.push([x + X * c - Y * s, y + X * s + Y * c]); } return C; };
// plat blad met een getekende omtrek, dun genoeg voor een vleugel, met nette rand voor de inktlijn
export function blad(vorm, dik = 0.03, z = 0, m = 4) { const N = vorm.length, S = new THREE.Shape(); for (let i = 0; i < N; i++) for (let k = 0; k < m; k++) { const t = k / m, a = vorm[(i + N - 1) % N], b = vorm[i], c = vorm[(i + 1) % N], d = vorm[(i + 2) % N], x = cat(a[0], b[0], c[0], d[0], t), y = cat(a[1], b[1], c[1], d[1], t); if (i || k) S.lineTo(x, y); else S.moveTo(x, y); } S.closePath(); const g = new THREE.ExtrudeGeometry(S, { depth: dik, bevelEnabled: false }); g.deleteAttribute('uv'); g.translate(0, 0, z - dik / 2); const q = g.attributes.position.count; if (!g.index) g.setIndex([...Array(q).keys()]); return g; }
