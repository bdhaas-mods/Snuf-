// geld.js — al het geld dat je in beeld ziet: los biljet, bundel, stapel, goudstaaf en berg goud. Eigen ontwerp: groen papier met een paddenstoel erop, dikke inktrand.
import * as THREE from 'three';
const INKT = 0x1d1240;
/** hoe rijk het eruitziet, 0..5: het gebied waar je bent, plus wat je geld inmiddels waard is */
export const geldRang = (zone, keer) => Math.min(5, zone + (keer > 5 ? 1 : 0) + (keer > 28 ? 1 : 0));
// per rang: de kans op biljet, bundel, stapel, goudstaaf, goudberg
const MIX = [[1, 0, 0, 0, 0], [0.60, 0.40, 0, 0, 0], [0.28, 0.42, 0.30, 0, 0], [0.12, 0.26, 0.40, 0.22, 0], [0, 0.18, 0.30, 0.40, 0.12], [0, 0.06, 0.22, 0.44, 0.28]];
export const geldSoort = (rang, h) => { const M = MIX[Math.max(0, Math.min(5, rang))]; for (let i = 0; i < 5; i++) if ((h -= M[i]) < 0) return i; return M[4] ? 4 : 0; };

function bouwer(bocht) {
  const P = [], C = [], c = new THREE.Color();
  const plus = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position.array; c.set(hex); for (let i = 0; i < p.length; i += 3) { const x = p[i]; P.push(x, p[i + 1], p[i + 2] - bocht * (x * x - 0.12)); C.push(c.r, c.g, c.b); } };
  return { plus, klaar() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; } };
}
function papier(bundel) {
  const W = 1.16, H = 0.68, D = bundel ? 0.24 : 0.05, b = bouwer(bundel ? 0.10 : 0.34), plus = b.plus;
  const plaat = (w, h, d, hex, x = 0, y = 0) => plus(new THREE.BoxGeometry(w, h, d, 8, 1, 1).translate(x, y, 0), hex);
  const vorm = (sh, d, hex) => plus(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 7 }).translate(0, 0, -d / 2), hex);
  const zwam = (k, y0) => { const s = new THREE.Shape(); s.moveTo(-0.23 - k, y0 - k); s.absellipse(0, y0, 0.23 + k, 0.21 + k, Math.PI, 0, true); s.lineTo(0.23 + k, y0 - k); s.lineTo(0.09 + k, y0 - k); s.lineTo(0.10 + k, y0 - 0.21 - k); s.lineTo(-0.10 - k, y0 - 0.21 - k); s.lineTo(-0.09 - k, y0 - k); s.closePath(); return s; };
  const cap = (y0) => { const s = new THREE.Shape(); s.absellipse(0, y0, 0.23, 0.21, 0, Math.PI, false); s.closePath(); return s; };
  plaat(W + 0.16, H + 0.16, D * 0.7, INKT); plaat(W, H, D, 0x3fbf62); plaat(W - 0.14, H - 0.14, D + 0.012, 0xbdf0a8); plaat(W - 0.22, H - 0.22, D + 0.022, 0x58cf72);
  if (bundel) { plaat(0.62, H + 0.17, D + 0.03, INKT); plaat(0.52, H + 0.05, D + 0.07, 0xfff1cf); }
  else { const o = new THREE.Shape(); o.absellipse(0, 0, 0.33, 0.28, 0, Math.PI * 2, false); vorm(o, D + 0.03, 0xfff1cf); }
  vorm(zwam(0.045, 0.0), D + 0.09, INKT); vorm(zwam(0, 0.0), D + 0.11, 0xffe0b0); vorm(cap(0.0), D + 0.13, 0xff4a3d);
  for (const [x, y] of [[-0.10, 0.07], [0.09, 0.11]]) { const s = new THREE.Shape(); s.absellipse(x, y, 0.045, 0.04, 0, Math.PI * 2, false); vorm(s, D + 0.15, 0xffffff); }
  return b.klaar();
}
// platte tekening in laagjes: elke volgende vorm ligt net iets verder naar voren
function tekening(f) {
  const b = bouwer(0); let z = 0; const TAU = Math.PI * 2;
  const vlak = (pts, hex) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } const L = a < 0 ? [...pts].reverse() : pts, s = new THREE.Shape(L.map(([x, y]) => new THREE.Vector2(x, y))); z += 0.012; b.plus(new THREE.ShapeGeometry(s, 8).translate(0, 0, z), hex); };
  const dik = (pts, k) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } const L = a < 0 ? [...pts].reverse() : pts, n = L.length; return L.map((p, i) => { const v = L[(i + n - 1) % n], w = L[(i + 1) % n], N = (o, q) => { const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }, [ax, ay] = N(v, p), [bx, by] = N(p, w), d = 1 + ax * bx + ay * by, m = Math.min(1 / Math.max(0.35, d), 2); return [p[0] + (ax + bx) * k * m, p[1] + (ay + by) * k * m]; }); };      // bolle vorm k groter: de inktrand
  const rond = (x, y, rx, ry, hex, van = 0, tot = TAU, n = 14) => vlak(Array.from({ length: n + (tot - van < 6.2 ? 1 : 0) }, (_, i) => { const h = van + (tot - van) * i / n; return [x + Math.cos(h) * rx, y + Math.sin(h) * ry]; }), hex);
  f({ vlak, dik, rond }); return b.klaar();
}
const paddo = (T, x, y, s, a, b, w) => { T.vlak([[x - 0.09 * s, y - 0.15 * s], [x + 0.09 * s, y - 0.15 * s], [x + 0.07 * s, y + 0.02 * s], [x - 0.07 * s, y + 0.02 * s]], b); T.rond(x, y, 0.21 * s, 0.18 * s, a, 0, Math.PI, 10); if (w) { T.rond(x - 0.08 * s, y + 0.07 * s, 0.04 * s, 0.035 * s, w, 0, 6.283, 7); T.rond(x + 0.08 * s, y + 0.09 * s, 0.04 * s, 0.035 * s, w, 0, 6.283, 7); } };
// stapel: pakken biljetten op elkaar, schuin van boven gezien
const stapel = () => tekening((T) => {
  const X = 0.60, h = 0.215, dx = 0.20, dy = 0.24, y0 = -0.50, L = [-0.03, 0.04, -0.02], n = 3;
  for (let i = 0; i < n; i++) { const a = L[i], y = y0 + i * h; T.vlak(T.dik([[-X + a, y], [X - dx + a, y], [X + a, y + dy], [X + a, y + h + dy], [-X + dx + a, y + h + dy], [-X + a, y + h]], 0.075), INKT); }
  for (let i = 0; i < n; i++) {
    const a = L[i], y = y0 + i * h, r = X - dx; if (i) T.vlak([[-X + a, y - 0.028], [r + a, y - 0.028], [r + a, y + 0.02], [-X + a, y + 0.02]], INKT);
    T.vlak([[-X + a, y + 0.012], [r + a, y + 0.012], [r + a, y + h], [-X + a, y + h]], 0x46c266); for (const q of [0.34, 0.68]) T.vlak([[-X + a, y + h * q - 0.012], [r + a, y + h * q - 0.012], [r + a, y + h * q + 0.012], [-X + a, y + h * q + 0.012]], 0xbdf0a8);
    T.vlak([[r + a, y + 0.012], [X + a, y + dy + 0.012], [X + a, y + h + dy], [r + a, y + h]], 0x238a4e); T.vlak([[-0.26 + a, y + 0.004], [0.02 + a, y + 0.004], [0.02 + a, y + h], [-0.26 + a, y + h]], 0xfff1cf);
  }
  const a = L[n - 1], y = y0 + n * h, S = (u, v) => [-X + a + u * (2 * X - dx) + v * dx, y + v * dy], Q = (u0, u1, v0, v1) => [S(u0, v0), S(u1, v0), S(u1, v1), S(u0, v1)];
  T.vlak(Q(0, 1, 0, 1), 0x58cf72); T.vlak(Q(0.06, 0.94, 0.14, 0.86), 0xbdf0a8); T.vlak(Q(0.10, 0.90, 0.24, 0.76), 0x58cf72); T.vlak(Q(0.34, 0.62, 0, 1), 0xfff1cf); T.rond(...S(0.48, 0.5), 0.13, 0.065, 0xff4a3d); T.rond(S(0.48, 0.5)[0] - 0.04, S(0.48, 0.5)[1] + 0.012, 0.025, 0.014, 0xffffff, 0, 6.283, 6);
});
// goudstaaf: schuine blokvorm met glans en een ingeslagen paddenstoel
const staaf = (T, x, y, s) => {
  const p = (a, b) => [x + a * s, y + b * s], V = [p(-0.62, -0.28), p(0.42, -0.28), p(0.30, 0.14), p(-0.50, 0.14)], B = [p(-0.50, 0.14), p(0.30, 0.14), p(0.50, 0.32), p(-0.28, 0.32)], Z = [p(0.42, -0.28), p(0.64, -0.06), p(0.50, 0.32), p(0.30, 0.14)];
  T.vlak(T.dik([p(-0.62, -0.28), p(0.42, -0.28), p(0.64, -0.06), p(0.50, 0.32), p(-0.28, 0.32), p(-0.50, 0.14)], 0.075), INKT);
  T.vlak(V, 0xffc22e); T.vlak(B, 0xffee9a); T.vlak(Z, 0xd9791a); T.vlak([p(-0.62, -0.28), p(0.42, -0.28), p(0.40, -0.19), p(-0.595, -0.19)], 0xf09a1e); T.vlak([p(-0.47, 0.05), p(-0.34, 0.05), p(-0.42, -0.14), p(-0.52, -0.14)], 0xfff6cf); T.vlak([p(-0.28, 0.05), p(-0.23, 0.05), p(-0.30, -0.14), p(-0.36, -0.14)], 0xfff6cf); paddo(T, x + 0.05 * s, y - 0.06 * s, 0.86 * s, 0xc96a14, 0xc96a14);
};
const goud = () => tekening((T) => staaf(T, 0, 0, 1));
const berg = () => tekening((T) => { staaf(T, -0.42, -0.28, 0.78); staaf(T, 0.44, -0.30, 0.78); staaf(T, 0.0, 0.20, 0.78); });
/** de vijf soorten, in volgorde van waarde; groot = de versie die in de lucht hangt */
export const geldGeos = () => [papier(false), papier(true), stapel(), goud(), berg()];
const geldT = { value: 0 }; export const geldTijd = (t) => { geldT.value = t; };
const geldMat = (slap) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); m.onBeforeCompile = (s) => { s.uniforms.uT = geldT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z += ${slap} * sin(position.x * 4.5 + uT * 13.0 + instanceMatrix[3].x * 0.7);`); }; m.customProgramCacheKey = () => 'geld' + slap; return m; };
/** een set van vijf InstancedMeshes met één teller per soort */
export function geldSet(scene, max, orde = 0) {
  const G = geldGeos(), M = G.map((g, i) => { const m = new THREE.InstancedMesh(g, geldMat(['0.10', '0.035', '0.0', '0.0', '0.0'][i]), max); m.frustumCulled = false; m.count = 0; m.renderOrder = orde; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; }), n = [0, 0, 0, 0, 0];
  return { meshes: M, begin() { n.fill(0); }, zet(soort, mat) { if (n[soort] < max) M[soort].setMatrixAt(n[soort]++, mat); }, klaar() { M.forEach((m, i) => { m.count = n[i]; if (n[i]) m.instanceMatrix.needsUpdate = true; }); }, warm(on) { M.forEach((m) => { m.count = on ? 1 : 0; }); } };
}
