// actors.js — alle figuren van SNUF KNALT!  (ART)
// ---------------------------------------------------------------------------------------------------------------------
// await loadActors()                       één keer, vóór createSnuf/createPip/createHelper('vuurvogel')  (rest werkt meteen)
// Elk figuur: { root, update(dt, t, opts), setAction(naam, extra), action, dispose() } — 1 eenheid = 1 m, voeten op y=0, kijkt naar +x.
// createSnuf() / createPip()               ± 2,2 m / 1,8 m hoog. Draaipunt in de lucht = CENTER (0,9 m boven de voeten): zet root.position = zwaartepunt − CENTER.
//    opts: { vx, vy, pull }  acties: klaar, gespannen, vlieg, stuiter, duik, inslag, vuurvogelhang, slak, bubbel, moe, juich
//    'stuiter' gaat na 0,31 s vanzelf over in 'vlieg'.  .bump(v) = extra veer (− plat, + lang).  .anchor('nose'|'handL'|'handR'|'head', out)
// createBlub(kind) kinds: drup, bolle, sliert, knob, gulle (alleen munten), plak, rover, helm (alleen te dashen), juicher (sfeer)   acties: stil, loop, paniek, kijk, plat, juich, vrij
// createBlubField(scene) → zie blubs.js: spawn/kill/update/list/clear
// createPortier(0|1|2)  Dommel, Miss Mirror, Colonel Chestnut (3–3,6 m, kijkt naar −x, naar de Knalpaddo). acties: idle, geraakt, ko, juich.
//    .weak (true op het zwakke moment), .weakIn (sec tot volgende zwakke moment), .hitY (hoogte buik), .naam; opts: { hp: 0..1 } → pleister en bult
// createKnalpaddo()  .setPull(0..1, hoekRad)  .release()  .seat(out) = wereldpunt waar Snufs voeten staan, .axis = hoek van de kelk (rad)
// createHelper(kind) boembes, raketslak, vuurvogel, pluis, bubbel, doornstruik, gulle, plak   .r = straal voor botsing, .cy = midden-hoogte
//    boembes: loop, tik, boem · raketslak: idle, vlieg · vuurvogel: vlieg, grijp, slag · pluis: zweef, toverij · bubbel: rol (opts.n = gevangen Blubs 0-3, opts.rider = true als Snuf erin zit: gezicht weg), plop
//    HANG = afstand voeten Snuf → voeten vuurvogel bij hangen; RIDE = zadel op de raketslak
// createEi()  acties: zweef, tik (elke keer een barst erbij), open   .crack 0..3
// ---------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { ST, V2D, F2D, reg, hullMat, regHull, setStyle, STIJLEN } from './stijl.js';
export { setStyle, STIJLEN };
import { TAU, PI, clamp, lerp, damp, sst, fr, hash, back, U, SHADE, FS_HEAD, builder, blobGeo, lathe, sph, tubeGeo, eye, Rig } from './artkit.js';
import { POSES, createSnuf, createPip } from './held.js';
import { vlees, bol, zet, druk, streep, vlekje, blad } from './tekenwerk.js';
import { createBlub, createBlubField, BLUB_KINDS, BLUB_COLORS, opp } from './blubs.js';
import { VEREN } from './physics.js';
import { METER_GROEN, METER_ORANJE } from './balance.js';
export { createBlub, createBlubField, BLUB_KINDS, BLUB_COLORS };
export const CENTER = 0.9;
export const HANG = { x: -0.15, y: 1.75 };   // vuurvogel.root = snuf.root + HANG
export const RIDE = { x: -0.05, y: 0.62 };   // snuf.root = slak.root + RIDE (in de draaiing van de slak)

let _load = null;
export function loadActors() { return _load || (_load = Promise.resolve()); }   // de helden worden in held.js zelf opgebouwd; het zware basismodel hoeft niet meer mee

// =====================================================================================================================
// SNUF en PIP
// =====================================================================================================================
// getekend en geanimeerd in held.js
export const SNUF_ACTIONS = Object.keys(POSES);
export { createSnuf, createPip };

// =====================================================================================================================
// gezicht en ledematen voor de grote figuren (kijkrichting 3/4 naar de camera)
// =====================================================================================================================
const FA = 1.06, FD = [Math.cos(FA), 0, Math.sin(FA)], FR = [Math.sin(FA), 0, -Math.cos(FA)], RY = PI / 2 - FA;
const face = (u, y, d) => [FD[0] * d + FR[0] * u, y, FD[2] * d + FR[2] * u];
const xGeo = () => { const b = new THREE.BoxGeometry(1, 0.24, 0.2); return b; };
function xEye(b, bone, p, r) { for (const s of [-1, 1]) b.add(xGeo(), 0x2a1550, { b: bone, p, r: [0, RY, s * 0.78], s: r * 1.7, g: 0.3 }); }
const wrap = (rig, flip) => { const root = new THREE.Group(); if (flip) rig.root.scale.x = -1; root.add(rig.root); return root; };

// =====================================================================================================================
// PORTIERS  (getekend als lofts: ringen [y, u, d, ru, rd, helling] — u = opzij, d = naar voren in de kijkrichting)
// =====================================================================================================================
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qe = new THREE.Euler(), V3 = (a) => new THREE.Vector3(...a), AF = V3(FR), AD = V3(FD), INKT = 0x2a1550;
const om = (as, h) => { const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromAxisAngle(as, h)); return [e.x, e.y, e.z]; };   // draaiing om een as, voor de bouwer
const knik = (q, h) => { _qe.setFromQuaternion(_qa.setFromAxisAngle(AF, h), 'ZYX'); q.rx = _qe.x; q.ry = _qe.y; q.rz = _qe.z; };                 // knoop voorover (+) of achterover (−) in de kijkrichting
const rol = (q, h) => { _qe.setFromQuaternion(_qa.setFromAxisAngle(AD, h), 'ZYX'); q.rx = _qe.x; q.ry = _qe.y; q.rz = _qe.z; };
function loft(R, seg = 28, o = {}) {
  const n = R.length - 1, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const ring = (t) => { const f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, g = (j) => R[clamp(j, 0, n)], q = []; for (let c = 0; c < 6; c++) q.push(cr(g(i - 1)[c] || 0, g(i)[c] || 0, g(i + 1)[c] || 0, g(i + 2)[c] || 0, k)); return q; };
  const at = (y) => { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (ring(m)[0] < y) a = m; else b = m; } return ring(a); };
  const punt = (q, a, m = 1) => face(q[1] + q[3] * m * Math.cos(a), q[0] + (q[5] || 0) * Math.sin(a), q[2] + q[4] * m * Math.sin(a));
  const geo = () => {
    const M = n * (o.div || 2), a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, P = [], I = [], W = seg + 1, dicht = a1 - a0 > TAU - 0.01;
    for (let i = 0; i <= M; i++) { const q = ring(i / M); for (let j = 0; j <= seg; j++) { let a = lerp(a0, a1, j / seg); if (o.ag) a = o.ag(a, i / M); const p = punt(q, a, o.f ? o.f(a, i / M) : 1); if (o.fy) p[1] += o.fy(a, i / M); P.push(...p); } }
    for (let i = 0; i < M; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + W; if (o.binnen) I.push(a, a + 1, b, a + 1, b + 1, b); else I.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    if (dicht) { const N = g.attributes.normal; for (let i = 0; i <= M; i++) { const a = i * W, b = a + seg, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); } }
    return g;
  };
  // op: punt op de voorkant; band: riem of kraag die de vorm precies volgt
  return { geo, at, op: (u, y, e = 0) => { const q = at(y), x = clamp((u - q[1]) / q[3], -0.98, 0.98); return face(u, y, q[2] + q[4] * Math.sqrt(1 - x * x) + e); },
    band: (y0, y1, dik, hel = 0, sg = seg, uit = 0) => { const a = at(y0), b = at(y1), m = (q, y, e) => [y, q[1], q[2], q[3] + e, q[4] + e, hel]; const tus = y1 - y0 > 0.3 ? [0.33, 0.66].map((k) => { const y = lerp(y0, y1, k); return m(at(y), y, dik); }) : []; return loft([m(a, y0, -0.06), m(a, y0 + 0.01, dik), ...tus, m(b, y1 - 0.01, dik + uit), m(b, y1, -0.06)], sg, { div: 1 }).geo(); } };
}
const lijn = (b, bone, pts, r = 0.022, c = INKT) => b.tube(c, pts.map((p, i) => [...p, i === 0 || i === pts.length - 1 ? r * 0.45 : r]), { b: bone, seg: 4, div: 2, g: 0 });   // één penstreek
// buis met vloeiend verlopende dikte (geen knikken in de omtrek)
function worm(b, c, P, o) { const n = o.n || 8, m = P.length - 1, A = P.map((p) => new THREE.Vector3(p[0], p[1], p[2])), K = new THREE.CatmullRomCurve3(A), pts = []; for (let i = 0; i <= n; i++) { const u = i / n, f = u * m, j = Math.min(m - 1, Math.floor(f)), k = f - j, g = (x) => P[clamp(x, 0, m)][3], v = K.getPoint(u), a = g(j - 1), b0 = g(j), c0 = g(j + 1), d = g(j + 2); pts.push([v.x, v.y, v.z, Math.max(0.006, 0.5 * (2 * b0 + (c0 - a) * k + (2 * a - 5 * b0 + 4 * c0 - d) * k * k + (3 * b0 - a - 3 * c0 + d) * k * k * k))]); } b.tube(c, pts, { ...o, div: 1 }); }
const kapje = new THREE.SphereGeometry(1, 16, 5, 0, TAU, 0, PI / 2);
// ogen: wit in het hoofd, kijkers en oogleden als eigen knoop; het ooglid draagt de wimperlijn mee
const om2 = () => { const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), AD)); return [e.x, e.y, e.z]; };   // kapje dat naar voren kijkt
function ogen(b, B, q, o) {
  for (const s of [-1, 1]) {
    const r = q.er * (s > 0 ? o.ver ?? 0.93 : 1), c = face(s * q.eu, q.ey, q.ed), v = (u, y, d) => { const f = face(u, y, d); return [c[0] + f[0], c[1] + f[1], c[2] + f[2]]; }, sl = (o.scheef || 0) * s;
    b.add(kapje, 0xffffff, { b: B.kop, p: c, r: om2(), s: r, g: 0.4, gl: 0.3 });
    b.ell(0x1d1240, v(r * (o.kijk ?? 0.12), 0, r * 0.68), [r * 0.47, r * 0.54, r * 0.38], { b: B.pup, r: [0, RY, 0], g: 0.2, seg: [12, 8] }); b.ell(0xffffff, v(r * (o.kijk ?? 0.12) - r * 0.17, r * 0.22, r * 1.02), [r * 0.13, r * 0.15, r * 0.06], { b: B.pup, r: [0, RY, 0], gl: 1.2, g: 0, seg: [8, 6] });
    b.add(kapje, o.lid, { b: B.lid, p: c, r: om(AD, sl), s: r * 1.09, g: 0.3 });
    const rand = []; for (let i = 0; i <= 6; i++) { const a = lerp(0.12, PI - 0.12, i / 6), x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * 1.1; rand.push([...v(x * Math.cos(sl), -x * Math.sin(sl), z), i === 0 || i === 6 ? 0.012 : o.wimper || 0.034]); } b.tube(INKT, rand, { b: B.lid, seg: 4, div: 2, g: 0 });
    for (let k = 0; k < (o.krul || 0); k++) { const a = s < 0 ? PI - 0.35 - k * 0.33 : 0.35 + k * 0.33, x = Math.cos(a) * r * 1.08, z = Math.sin(a) * r * 1.08; b.tube(INKT, [[...v(x, 0, z), 0.034], [...v(x * 1.28 + s * 0.02, r * 0.10, z * 1.18), 0.026], [...v(x * 1.5 + s * 0.04, r * (0.42 + 0.12 * k), z * 1.24), 0.008]], { b: B.lid, seg: 5, div: 2, g: 0 }); }
    if (o.wal) b.tube(o.wal, [[...v(-r * 0.92, -r * 0.42, r * 0.42), 0.02], [...v(-r * 0.05, -r * 0.94, r * 0.62), 0.075], [...v(r * 0.85, -r * 0.5, r * 0.42), 0.02]], { b: B.kop, seg: 6, div: 3, g: 0.3 });
    if (o.geenX) continue; const X = r * 0.52, L = (x0, y0, x1, y1) => b.tube(INKT, [[...v(x0, y0, r * 1.02), 0.05], [...v((x0 + x1) / 2 + 0.02, (y0 + y1) / 2, r * 1.12), 0.075], [...v(x1, y1, r * 1.02), 0.04]], { b: B.x, seg: 5, div: 1, g: 0.2 }); L(-X, X, X, -X * 0.9); L(X * 0.9, X * 1.1, -X * 1.1, -X);
  }
}
// arm: schouder die in de romp overloopt, elleboog, manchet, en een vuist met knokkels en duim
function arm(b, B, D, s, o) {
  const [S, E, H] = D.arm(s), k = s < 0 ? 'L' : 'R', ba = B['a' + k], bh = B['h' + k], g = o.r || 0.2, dx = H[0] - E[0], dy = H[1] - E[1], z = o.hs || 1;
  worm(b, o.c, [[S[0] - s * (g < 0.16 ? 0.03 : 0.2), S[1] + 0.02, S[2], g * 1.25], [S[0] + s * 0.05, S[1] - 0.04, S[2], g * 1.42], [lerp(S[0], E[0], 0.6), lerp(S[1], E[1], 0.55), lerp(S[2], E[2], 0.6), g * 1.12], [...E, g]], { b: ba, seg: 11, n: 7, g: 0.5 });
  b.ell(o.c2 || o.c, E, g * 1.02, { b: bh, seg: [11, 8], g: 0.4 }); worm(b, o.c2 || o.c, [[...E, g], [E[0] + dx * 0.45, E[1] + dy * 0.45, lerp(E[2], H[2], 0.5), g * 1.06], [E[0] + dx * 0.86, E[1] + dy * 0.86, H[2] - 0.02, g * 0.82]], { b: bh, seg: 11, n: 4, g: 0.5 });
  if (o.manchet) { const m = 0.80; b.tube(o.manchet, [[E[0] + dx * (m - 0.16), E[1] + dy * (m - 0.16), H[2] - 0.05, g * 1.02], [E[0] + dx * (m - 0.12), E[1] + dy * (m - 0.12), H[2] - 0.05, g * 1.26], [E[0] + dx * m, E[1] + dy * m, H[2] - 0.03, g * 1.24], [E[0] + dx * (m + 0.03), E[1] + dy * (m + 0.03), H[2] - 0.02, g * 0.95]], { b: bh, seg: 12, div: 1, g: 0.6 }); }
  const h = o.hand, at = (x, y, zz) => [H[0] + x * z, H[1] + y * z, H[2] + zz * z];
  b.ell(h, at(0, 0, 0), [0.25 * z, 0.24 * z, 0.21 * z], { b: bh, seg: [10, 7], g: 0.4 });
  for (let i = 0; i < 4; i++) b.ell(h, at(s * (0.17 - i * 0.108), -0.10 - 0.035 * Math.sin((i + 0.6) * 0.9), 0.13), [0.066 * z, 0.125 * z, 0.10 * z], { b: bh, r: [0.25, 0, s * (0.16 - i * 0.09)], seg: [7, 5], g: 0.3 });
  if (o.pink) b.tube(h, [[...at(s * 0.2, -0.02, 0.08), 0.055], [...at(s * 0.33, 0.06, 0.14), 0.05], [...at(s * 0.38, 0.2, 0.14), 0.03]], { b: bh, seg: 6, div: 2 });
  b.tube(h, [[...at(-s * 0.2, 0.12, 0.10), 0.085 * z], [...at(-s * 0.10, 0.02, 0.24), 0.08 * z], [...at(s * 0.07, 0.02, 0.27), 0.06 * z]], { b: bh, seg: 7, div: 2, g: 0.3 });
}
// schoen met neus, hak en zool
function schoen(b, bone, s, p, o) {
  const y = RY - s * (o.spreid ?? 0.35), f = (e, laag) => blobGeo((x, yy, z) => { const v = z > 0 ? 1 + 0.16 * Math.sin(z * 2.6) : 0.86 + 0.14 * (1 + z); return [x * o.w * v * e, laag ? clamp(yy, -0.5, 0.5) * 0.13 : Math.max(-0.1, yy) * o.h * (z > 0 ? 1 - 0.16 * z * z : 1 + 0.35 * z * z * (o.schacht || 0)), z * o.l * e]; }, 16, laag ? 5 : 8);
  b.add(f(1, 0), o.c, { b: bone, p: [p[0], 0.14, p[2]], r: [0, y, 0], g: o.g ?? 0.5 }); b.add(f(1.07, 1), o.zool, { b: bone, p: [p[0], 0.075, p[2]], r: [0, y, 0], g: 0.2 });
}
const wissel = (h, a, b, c, d) => { h[0] = a; h[1] = b; h[2] = c; h[3] = d; };
const meng = (h, k, a, b, c, d) => { h[0] = lerp(h[0], a, k); h[1] = lerp(h[1], b, k); h[2] = lerp(h[2], c, k); h[3] = lerp(h[3], d, k); };
const TP = 1.25;   // tempo van de portier-cyclus
// h = plek van de handen [achterste x,y, voorste x,y]; n.lid.q = stand van de oogleden (−0,9 wijd open · 0 half · 1,1 dicht); n.e1.q/n.e2.q = hoek van wat hij vasthoudt
const PORTIERS = [
  { // ---- DOZER: breed gebouwde piccolo die dolgraag naar bed wil — in uniform, maar op pantoffels. Zwak: als hij enorm gaapt ----
    naam: 'Dozer', hitY: 1.5, cyc: 3.6, w0: 2.0, w1: 2.95, straal: 1.05,
    q: { ky: 1.75, eu: 0.33, ey: 2.37, ed: 0.55, er: 0.315, my: 1.83, md: 0.98, ax: 0.98, ay: 1.72, ad: 0.02, l1: 0.55, l2: 0.62, hat: [0, 2.85, 0], fu: 0.52, pl: face(-0.52, 1.36, 1.08), plO: 'lijf', bu: face(-0.36, 2.76, 0.2), e1: 'hL', e2: 'lijf' },
    romp: loft([[0.24, 0, 0, 0.45, 0.4], [0.42, 0, 0, 0.92, 0.82], [0.80, 0, 0.09, 1.17, 1.06], [1.18, 0, 0.13, 1.17, 1.10], [1.55, 0, 0.04, 1.04, 0.92], [1.88, 0, -0.06, 0.86, 0.70], [2.1, 0, -0.06, 0.3, 0.3]], 28),
    hoofd: loft([[1.46, 0, 0.12, 0.2, 0.2], [1.58, 0, 0.19, 0.64, 0.58], [1.82, 0, 0.21, 0.88, 0.78], [2.14, 0, 0.14, 0.83, 0.75], [2.50, 0, 0.05, 0.66, 0.63], [2.82, 0, 0, 0.55, 0.55], [2.98, 0, 0, 0.2, 0.2]], 28),
    build(b, B, D) {
      const q = D.q, c = 0x5a7dff, broek = new THREE.Color(0x7a3cf0), R = D.romp, K = D.hoofd;
      b.add(R.geo(), c, { b: B.lijf, g: 0.5, paint: (x, y, z) => [broek, y < 0.86 - 0.10 * (x * FD[0] + z * FD[2]) ? 1 : 0] });
      b.add(R.band(0.74, 0.99, 0.055, -0.13, 30), 0xff4668, { b: B.lijf, g: 0.4 });   // riem hangt onder de buik door
      { const p = R.op(0.06, 0.74, 0.10), t = om(AF, -0.2); b.add(new THREE.CylinderGeometry(0.23, 0.25, 0.09, 20), 0xffd84a, { b: B.lijf, p, r: [PI / 2 - 0.12, 0, -RY], ro: 'YXZ', g: 0.8 }); b.add(new THREE.TorusGeometry(0.13, 0.028, 5, 16), 0xf08a1e, { b: B.lijf, p: [p[0] + FD[0] * 0.05, p[1], p[2] + FD[2] * 0.05], r: [0, RY, 0] }); }
      lijn(b, B.lijf, [R.op(0.10, 1.62, 0.0), R.op(0.13, 1.3, 0.005), R.op(0.10, 0.98, 0.0)], 0.026);   // knoopsluiting, onderste knoop scheef dicht
      for (const [u, y] of [[-0.06, 1.44], [-0.09, 1.16]]) b.ell(0xffd84a, R.op(u, y, 0.01), [0.085, 0.085, 0.05], { b: B.lijf, r: [0, RY, 0], g: 0.8, seg: [12, 8] });
      b.add(loft([[1.50, 0, 0.10, 0.80, 0.72, -0.12], [1.52, 0, 0.10, 1.0, 0.88, -0.12], [1.76, 0, 0.08, 0.99, 0.90, -0.06], [1.80, 0, 0.08, 0.84, 0.76, -0.06]], 30, { div: 2 }).geo(), 0xff4668, { b: B.lijf, g: 0.4 }); b.add(loft([[1.75, 0, 0.08, 0.93, 0.84, -0.06], [1.76, 0, 0.08, 1.025, 0.935, -0.06], [1.83, 0, 0.08, 1.02, 0.93, -0.06], [1.84, 0, 0.08, 0.9, 0.8, -0.06]], 30, { div: 1 }).geo(), 0xffd84a, { b: B.lijf, g: 0.6 });
      for (const s of [-1, 1]) {
        const f = B[s < 0 ? 'fL' : 'fR'], p = face(s * q.fu, 0.2, 0.30), e = face(s * 0.46, 0.55, 0.05); b.tube(0x7a3cf0, [[...e, 0.46], [e[0], 0.34, e[2] + 0.03, 0.42], [lerp(e[0], p[0], 0.4), 0.2, lerp(e[2], p[2], 0.4), 0.36]], { b: f, seg: 13, div: 2, g: 0.3 });
        schoen(b, f, s, p, { w: 0.34, l: 0.50, h: 0.30, c: 0xff4668, zool: 0xfff0d8 }); { const n = [Math.cos(FA + s * 0.35), 0, Math.sin(FA + s * 0.35)]; b.ell(0xfff0d8, [p[0] + n[0] * 0.36, 0.38, p[2] + n[2] * 0.36], [0.13, 0.12, 0.13], { b: f, seg: [8, 6] }); }   // pantoffels met een pluim
        b.add(new THREE.SphereGeometry(1, 14, 4, 0, TAU, 0, PI * 0.5), 0xffd84a, { b: B[s < 0 ? 'aL' : 'aR'], p: [D.arm(s)[0][0] + s * 0.03, q.ay + 0.14, D.arm(s)[0][2]], r: [0, 0, -s * 0.5], s: [0.34, 0.17, 0.32], g: 0.7 });
        arm(b, B, D, s, { c, r: 0.225, manchet: 0xff4668, hand: 0xfff0d8, hs: 1.05 });
      }
      // hoofd in één stuk met hangwangen
      b.add(K.geo(), c, { b: B.kop, g: 0.5 });
      ogen(b, B, q, { lid: c, scheef: 0.16, wal: c, wimper: 0.04 });
      b.ell(c, K.op(0.05, 2.10, 0.08), [0.235, 0.20, 0.21], { b: B.kop, r: [0, RY, 0], g: 0.9, seg: [13, 9] });
      for (const s of [-1, 1]) {   // hangsnor: dik in het midden, punt net naast de kin
        worm(b, 0x3b2bc0, [[...K.op(s * 0.02, 1.985, 0.06), 0.09], [...K.op(s * 0.24, 1.985, 0.09), 0.135], [...K.op(s * 0.47, 1.84, 0.08), 0.10], [...K.op(s * 0.60, 1.62 + (s > 0 ? 0.05 : 0), 0.10), 0.018]], { b: B.kop, g: 0.6, seg: 9, n: 8 });
        worm(b, 0x3b2bc0, [[...face(s * 0.10, 2.655 - (s > 0 ? 0 : 0.0), 0.80), 0.04], [...face(s * 0.32, 2.765 + (s > 0 ? 0.07 : 0), 0.76), 0.085], [...face(s * (s > 0 ? 0.52 : 0.60), 2.66 + (s > 0 ? 0.08 : 0), 0.50), 0.025]], { b: B.brow, seg: 8, n: 6, g: 0.4 });
      }
      { const m = face(0, q.my, q.md); b.ell(0x4a0f3c, m, [0.36, 0.20, 0.12], { b: B.mond, r: [0, RY, 0], g: 0.2, seg: [16, 8] }); b.ell(0xff5cae, [m[0] + FD[0] * 0.05, m[1] - 0.09, m[2] + FD[2] * 0.05], [0.23, 0.095, 0.085], { b: B.mond, r: [0, RY, 0], g: 0.2, seg: [12, 8] }); b.add(new THREE.CapsuleGeometry(0.05, 0.12, 3, 8), 0xffffff, { b: B.mond, p: [m[0] + FD[0] * 0.09 + 0.06, m[1] + 0.13, m[2] + FD[2] * 0.09], r: [0, RY, 0], s: [1.2, 0.8, 0.6] }); }
      // piccolohoed: iets ingedeukt en scheef, met een hotelbel als knop
      const hp = [0.03, 0, 0], hr = [0, 0, -0.13], H = loft([[2.74, 0, 0, 0.3, 0.3], [2.75, 0, 0, 0.545, 0.545], [3.0, 0, 0, 0.555, 0.555], [3.2, 0, 0, 0.60, 0.60], [3.27, 0, 0, 0.56, 0.56], [3.28, 0, 0, 0.1, 0.1]], 28), o = { b: B.hoed, p: [-0.36, 0.02, 0], r: hr };
      b.add(H.geo(), 0xff4668, { ...o, g: 0.5 }); b.add(H.band(2.74, 2.87, 0.035, 0, 28), 0xffd84a, { ...o, g: 0.6 }); b.add(H.band(3.17, 3.255, 0.03, 0, 28), 0xffd84a, { ...o, g: 0.6 });
      { const h = (x, y) => [x + 0.055, y + 0.02, 0]; b.add(new THREE.SphereGeometry(1, 18, 7, 0, TAU, 0, PI / 2), 0xffd84a, { b: B.hoed, p: h(0, 3.30), r: hr, s: [0.21, 0.20, 0.21], g: 0.9 }); b.ell(0xf08a1e, h(0.025, 3.52), [0.045, 0.05, 0.045], { b: B.hoed, seg: [8, 6] }); }
      // lantaarn hangt aan zijn vuist
      { const p = D.arm(-1)[2], x = p[0], z = p[2] + 0.12, y = p[1]; b.add(new THREE.TorusGeometry(0.15, 0.03, 5, 14), 0xffd84a, { b: B.e1, p: [x, y - 0.20, z], g: 0.6 }); const L = (r, e) => { const a = new THREE.LatheGeometry(r.map((v) => new THREE.Vector2(v[0], v[1])), e); a.deleteAttribute('uv'); return a; };
        b.add(L([[0.02, 0.14], [0.10, 0.12], [0.14, 0.03], [0.27, -0.02], [0.25, -0.07], [0.1, -0.07]], 14), 0xff4668, { b: B.e1, p: [x, y - 0.42, z], g: 0.5 }); b.ell(0xfff0a0, [x, y - 0.65, z], [0.185, 0.21, 0.185], { b: B.e1, gl: 1, g: 0.4, seg: [12, 7] }); b.ell(0xffb52e, [x, y - 0.68, z + 0.14], [0.05, 0.09, 0.05], { b: B.e1, gl: 1, seg: [8, 6] }); b.add(L([[0.02, 0.06], [0.19, 0.06], [0.24, 0], [0.22, -0.07], [0.02, -0.07]], 14), 0xffd84a, { b: B.e1, p: [x, y - 0.87, z], g: 0.6 }); }
    },
    idle(n, u, t, h) {   // 0–0,9 streng, voet tikt · 0,9–1,6 knikkebollen · 2,0–2,95 REUZENGAAP met uitrekken · daarna smakken en schouders recht
      const inh = sst(1.55, 2.0, u) * (1 - sst(2.0, 2.15, u)), g = sst(1.95, 2.13, u) * (1 - sst(2.85, 3.05, u)), sm = sst(3.0, 3.1, u) * (1 - sst(3.45, 3.6, u)), z = sst(0.85, 1.5, u) * (1 - sst(1.55, 1.68, u)), adem = Math.sin(t * 2.6), rek = sst(2.0, 2.45, u) * g;
      n.lijf.sy = 1 + 0.014 * adem + 0.07 * inh + 0.06 * rek - 0.035 * z; n.lijf.sx = n.lijf.sz = 1 + 0.010 * adem - 0.03 * inh - 0.02 * rek; n.lijf.rz = -0.05 * z + 0.05 * inh + 0.13 * g;
      n.kop.rz = -0.26 * z + 0.10 * inh + 0.13 * g + 0.02 * adem; n.kop.y = -0.11 * z + 0.05 * inh; n.kop.sy = 1 + 0.10 * g;
      n.lid.q = lerp(lerp(-0.30, 0.95, z), 1.05, g) - 0.45 * inh + 0.35 * sm; n.pup.y = -0.02; n.pup.x = 0.03; n.brow.y = 0.13 * g + 0.10 * inh + 0.05 * z; rol(n.brow, -0.05 * (1 - g));
      n.mond.sy = lerp(0.26 + 0.12 * z + 0.45 * sm * Math.abs(Math.sin(t * 15)), 2.15 + 0.12 * Math.sin(t * 9), g); n.mond.sx = n.mond.sz = lerp(0.85, 1.12, g); n.mond.y = -0.13 * g;
      const tk = Math.max(0, Math.sin(t * 9)) * (1 - g) * (1 - sst(0.8, 1.0, u) * (1 - sst(3.2, 3.4, u))); knik(n.fL, -0.42 * tk);
      wissel(h, -1.36, 0.86 - 0.05 * z, 1.06, 0.98); meng(h, g, -1.42 + 0.05 * Math.sin(t * 13), 2.55 + 0.12 * rek, 1.36, 2.62 + 0.05 * Math.sin(t * 12)); n.e1.q = 0.05 * Math.sin(t * 2.6) + 0.35 * inh;
    },
    klap(n, k, h) { const e = Math.exp(-k * 9); n.hoed.y = 0.95 * Math.sin(Math.min(1, k / 0.36) * PI); n.hoed.rz = 0.9 * Math.sin(Math.min(1, k / 0.36) * PI); n.lijf.sx *= 1 + 0.10 * Math.sin(k * 44) * e; meng(h, 1 - sst(0.28, 0.5, k), -1.7, 1.9, 1.75, 1.55); },   // buik golft na, hoed wipt op
    ko(n, k, h) { wissel(h, -1.75, 2.1, 1.7, 2.2); n.hoed.y = 0.5 * Math.min(1, k * 5); n.hoed.rz = 0.5; n.mond.sy = k > 0.7 ? 1.1 + 0.6 * Math.sin((k - 0.7) * 5) : 1.9; },   // eindelijk op bed: hij snurkt meteen
  },
  { // ---- MISS MIRROR: ijdel, achter een groot bladschild. Er staat een kus op haar eigen spiegel. Zwak: als ze het schild laat zakken om zichzelf te bekijken ----
    naam: 'Miss Mirror', hitY: 1.6, cyc: 3.9, dicht: 1.12, w0: 2.15, w1: 3.05, straal: 0.62,
    q: { ky: 2.12, eu: 0.27, ey: 2.62, ed: 0.34, er: 0.265, my: 2.235, md: 0.62, ax: 0.52, ay: 1.86, ad: 0.0, l1: 0.55, l2: 0.58, hat: [0, 2.95, 0], fu: 0.3, pl: face(-0.30, 2.93, 0.44), plO: 'kop', bu: face(0.42, 3.0, 0.2), e1: 'lijf', e2: 'hL', schild: [1.18, 1.45, 0.45] },
    romp: loft([[0.55, 0, 0, 0.2, 0.2], [0.75, -0.06, 0, 0.62, 0.55], [1.05, -0.07, 0, 0.58, 0.5], [1.32, -0.03, 0.02, 0.38, 0.35], [1.62, 0.03, 0.09, 0.52, 0.48], [1.88, 0.02, 0.02, 0.52, 0.38], [2.04, 0, 0, 0.27, 0.25], [2.3, 0, 0.02, 0.19, 0.19]], 24),
    hoofd: loft([[2.03, 0.01, 0.16, 0.08, 0.08], [2.10, 0.01, 0.15, 0.27, 0.25], [2.30, 0.0, 0.10, 0.47, 0.45], [2.62, 0, 0.03, 0.57, 0.53], [2.90, 0, -0.02, 0.52, 0.5], [3.08, 0, -0.03, 0.2, 0.2]], 26),
    build(b, B, D) {
      const q = D.q, c = 0xff62b8, R = D.romp, K = D.hoofd, han = 0x7a3cf0;
      b.add(R.geo(), c, { b: B.lijf, g: 0.5 });
      // rok: onderrok met golvende zoom, daaroverheen lange bloembladen
      b.add(loft([[1.32, -0.03, 0.02, 0.36, 0.33], [1.12, -0.05, 0, 0.60, 0.54], [0.78, -0.05, 0, 0.80, 0.72], [0.36, -0.05, 0, 0.96, 0.88], [0.32, -0.05, 0, 0.7, 0.65]].reverse(), 40, { f: (a, t) => 1 + 0.045 * Math.sin(a * 9) * (1 - t), fy: (a, t) => 0.05 * Math.sin(a * 9 + 1) * (1 - sst(0, 0.4, t)) }).geo(), 0xa430e8, { b: B.lijf, g: 0.3 });
      const blad = (w, L) => blobGeo((x, y, z) => { const k = (1 - y) / 2, br = Math.pow(Math.sin(Math.min(1, k * 0.93 + 0.12) * PI), 0.62); return [x * w * (0.55 + 0.75 * br) * (0.6 + 0.4 * br), -k * L, z * 0.09 + 0.02 + 0.62 * k - 0.02 * k * k - 0.10 * x * x * k]; }, 14, 12);
      const gb = blad(0.27, 1.02), as = [-2.55, -1.95, -1.33, -0.68, 0.0, 0.66, 1.3, 1.95]; as.forEach((a, i) => { const p = face(-0.05 + Math.sin(a) * 0.40, 1.31, Math.cos(a) * 0.37); b.add(gb, i % 2 ? 0xffd84a : 0xffa03a, { b: B.lijf, p, r: [0, RY + a, 0], s: [1, 0.94 + 0.10 * hash(i + 2), 1], g: 0.4 }); });
      b.add(loft([[1.24, -0.05, 0.01, 0.4, 0.37], [1.25, -0.05, 0.01, 0.47, 0.44], [1.37, -0.02, 0.02, 0.45, 0.42], [1.38, -0.02, 0.02, 0.36, 0.33]], 24, { div: 2 }).geo(), 0xa430e8, { b: B.lijf, g: 0.5 }); b.ell(0xffd84a, face(0.0, 1.31, 0.46), [0.10, 0.09, 0.05], { b: B.lijf, r: [0, RY, 0], g: 0.8, seg: [12, 8] });
      for (let i = 0; i < 9; i++) { const a = lerp(-1.75, 1.75, i / 8), k = Math.cos(a); b.ell(0xfff4ff, face(Math.sin(a) * 0.35, 1.99 - 0.15 * k, 0.06 + 0.36 * k), 0.052 + 0.03 * Math.max(0, k), { b: B.lijf, gl: 0.2, g: 0.8, seg: [10, 7] }); }
      for (const s of [-1, 1]) {   // slanke enkels, pumps
        const f = B[s < 0 ? 'fL' : 'fR'], p = face(s * q.fu, 0.2, 0.22 + (s > 0 ? 0.12 : 0)); b.tube(c, [[p[0], 0.5, p[2] - 0.12, 0.13], [p[0], 0.2, p[2] - 0.10, 0.08]], { b: f, seg: 9 }); schoen(b, f, s, p, { w: 0.20, l: 0.36, h: 0.20, c: 0x7a3cf0, zool: 0xffd84a, spreid: 0.5 });
        arm(b, B, D, s, { c, c2: han, r: 0.13, manchet: s < 0 ? 0xffd84a : 0, hand: han, hs: 0.74, pink: s < 0 });
      }
      b.add(K.geo(), c, { b: B.kop, g: 0.5 });
      ogen(b, B, q, { lid: 0xb088f0, scheef: -0.10, wimper: 0.042, krul: 3, ver: 0.95, kijk: 0.2 });
      for (const s of [-1, 1]) { b.tube(0x6a3cff, [[...face(s * 0.12, 2.945, 0.55), 0.028], [...face(s * 0.30, 3.045 + (s < 0 ? 0.05 : 0), 0.50), 0.045], [...face(s * 0.50, 2.95 + (s < 0 ? 0.05 : 0), 0.30), 0.014]], { b: B.brow, seg: 7, div: 4 }); }
      b.ell(c, K.op(0.02, 2.40, 0.05), [0.085, 0.08, 0.12], { b: B.kop, r: [0, RY, 0], g: 0.9, seg: [12, 8] }); b.ell(0x4a0f3c, K.op(-0.27, 2.21, 0.0), [0.026, 0.026, 0.02], { b: B.kop, r: [0, RY, 0], seg: [7, 5] });
      for (const s of [-1, 1]) b.ell(0xff8a6a, K.op(s * 0.36, 2.40, -0.045), [0.115, 0.07, 0.06], { b: B.kop, r: [0, RY + s * 0.75, 0], g: 0, seg: [12, 8] });
      { const m = face(0.0, q.my, q.md), l = (u, y, d) => { const f = face(u, y, d); return [m[0] + f[0], m[1] + f[1], m[2] + f[2]]; }; for (const s of [-1, 1]) b.ell(0xc22a3a, l(s * 0.062, 0.055, 0), [0.105, 0.062, 0.075], { b: B.mond, r: om(AD, s * 0.35), g: 0.8, seg: [12, 8] }); b.ell(0xc22a3a, l(0, -0.055, 0), [0.115, 0.068, 0.08], { b: B.mond, r: [0, RY, 0], g: 0.8, seg: [14, 8] }); b.ell(0x4a0f3c, l(0, 0.002, 0.055), [0.10, 0.026, 0.035], { b: B.mond, r: [0, RY, 0], g: 0, seg: [12, 6] }); }
      // kapsel: één lange krul die als softijs omhoog draait
      { const kr = [], W = 3.6; for (let i = 0; i <= 30; i++) { const k = i / 30, a = k * W * TAU + 2.2, r = lerp(0.43, 0.03, Math.pow(k, 0.85)), y = 2.98 + 0.92 * Math.pow(k, 0.92); kr.push([-0.03 + 0.10 * k * k + Math.cos(a) * r, y, -0.02 + Math.sin(a) * r, lerp(0.235, 0.055, k)]); } kr.push([0.20, 3.98, 0.02, 0.05], [0.27, 3.90, 0.04, 0.012]); b.tube(0x6a3cff, kr, { b: B.hoed, seg: 10, div: 2, g: 0.6 });
        b.add(loft([[2.86, 0, -0.10, 0.52, 0.44], [3.05, 0, -0.03, 0.5, 0.5], [3.4, 0, -0.03, 0.34, 0.34], [3.75, 0, 0, 0.12, 0.12]], 16).geo(), 0x6a3cff, { b: B.hoed, g: 0.2 });
        b.tube(0x6a3cff, [[...face(0.10, 3.10, 0.44), 0.10], [...face(0.36, 3.0, 0.42), 0.085], [...face(0.52, 2.80, 0.30), 0.06], [...face(0.47, 2.62, 0.36), 0.035], [...face(0.40, 2.68, 0.42), 0.012]], { b: B.hoed, seg: 8, div: 3, g: 0.6 }); }   // lok langs de wang
      { const p = face(-0.42, 3.12, 0.42); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; b.ell(0xffd84a, [p[0] + FR[0] * Math.cos(a) * 0.13, p[1] + Math.sin(a) * 0.13, p[2] + FR[2] * Math.cos(a) * 0.13], [0.10, 0.085, 0.05], { b: B.hoed, r: om(AD, -a), seg: [10, 7], g: 0.3 }); } b.ell(0xff4f4a, [p[0] + 0.03, p[1], p[2] + 0.06], [0.07, 0.07, 0.05], { b: B.hoed, seg: [10, 7] }); }
      // bladschild: gouden rand, licht scheef gegroeid
      const S = new THREE.Shape(); S.moveTo(0.05, -1.36); S.bezierCurveTo(0.55, -1.2, 0.98, -0.62, 1.0, -0.02); S.bezierCurveTo(1.0, 0.55, 0.52, 1.12, -0.10, 1.58); S.bezierCurveTo(-0.50, 1.18, -0.92, 0.62, -0.96, 0.05); S.bezierCurveTo(-0.99, -0.55, -0.55, -1.15, 0.05, -1.36);
      const pr = q.schild, hk = PI / 2 - 0.62, gx = (d, bv) => { const g = new THREE.ExtrudeGeometry(S, { depth: d, bevelEnabled: true, bevelSize: bv, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 9 }); return g; }, f = (u, y, d) => [pr[0] + Math.sin(hk) * d + Math.cos(hk) * u, pr[1] + y, pr[2] + Math.cos(hk) * d - Math.sin(hk) * u];
      b.add(gx(0.08, 0.10), 0xffd84a, { b: B.e1, p: pr, r: [0, hk, 0], g: 0.4 }); b.add(gx(0.06, 0.01), 0x3fb060, { b: B.e1, p: f(0, 0, 0.11), r: [0, hk, 0], s: [0.96, 0.96, 1], g: 0.3 });
      b.tube(0xa6f23a, [[...f(0.05, -1.22, 0.24), 0.055], [...f(0.10, -0.2, 0.25), 0.05], [...f(0.0, 0.8, 0.25), 0.035], [...f(-0.08, 1.34, 0.24), 0.015]], { b: B.e1, seg: 6, g: 0 });
      for (const [y, s, l] of [[-0.72, 1, 0.52], [-0.55, -1, 0.5], [-0.12, 1, 0.62], [0.42, 1, 0.5], [0.62, -1, 0.42]]) b.tube(0xa6f23a, [[...f(0.08, y, 0.245), 0.034], [...f(0.08 + s * l * 0.55, y + 0.16, 0.25), 0.026], [...f(0.08 + s * l, y + 0.42, 0.24), 0.008]], { b: B.e1, seg: 5, div: 2, g: 0 });
      // handspiegel in haar vuist
      { const p = D.arm(-1)[2], x = p[0], y = p[1], z = p[2] + 0.12, m = [x, y + 0.72, z]; b.tube(0xffd84a, [[x, y - 0.22, z, 0.05], [x, y, z, 0.045], [x, y + 0.32, z, 0.06]], { b: B.e2, seg: 8, g: 0.6 }); b.ell(0xffd84a, [x, y - 0.25, z], 0.075, { b: B.e2, seg: [9, 7] }); b.add(new THREE.TorusGeometry(1, 0.17, 8, 28), 0xffd84a, { b: B.e2, p: m, r: [0, 0.25, 0], s: [0.33, 0.39, 0.33], g: 0.6 }); b.ell(0xb4c0d8, m, [0.32, 0.38, 0.05], { b: B.e2, r: [0, 0.25, 0], gl: 0.5, g: 0, seg: [22, 10] });
        for (const s of [-1, 1]) b.ell(0xff5cae, [m[0] + 0.07 + s * 0.035, m[1] - 0.10, m[2] + 0.055], [0.055, 0.03, 0.02], { b: B.e2, r: [0, 0.25, s * 0.35], seg: [9, 6], g: 0 }); b.ell(0xff5cae, [m[0] + 0.07, m[1] - 0.155, m[2] + 0.055], [0.06, 0.03, 0.02], { b: B.e2, r: [0, 0.25, 0], seg: [9, 6], g: 0 }); b.tube(0xffffff, [[m[0] - 0.17, m[1] + 0.02, m[2] + 0.06, 0.012], [m[0] - 0.09, m[1] + 0.16, m[2] + 0.06, 0.035], [m[0] + 0.02, m[1] + 0.25, m[2] + 0.05, 0.012]], { b: B.e2, seg: 5, div: 2, gl: 1 }); }
    },
    idle(n, u, t, h) {   // schild hoog en erlangs loeren · spiegel gaat omhoog · schild zakt, zoentjes = zwak · schrikt, schild op
      const w = sst(1.85, 2.15, u) * (1 - sst(3.05, 3.2, u)), pre = sst(1.2, 1.65, u) * (1 - w), sch = sst(3.02, 3.12, u) * (1 - sst(3.3, 3.6, u)), lo = Math.sin(t * 2.2), wieg = Math.sin(t * 1.7), kus = w * Math.pow(Math.max(0, Math.sin(t * 8)), 2), lk = Math.max(w, pre);
      n.lijf.rz = lerp(-0.05 + 0.025 * wieg, 0.11 + 0.02 * wieg, w) + 0.10 * sch; n.lijf.sy = 1 + 0.012 * Math.sin(t * 2.8) + 0.03 * w + 0.07 * sch; n.lijf.sx = n.lijf.sz = 1 - 0.04 * sch;
      n.kop.rz = lerp(-0.07 + 0.03 * lo, 0.16 - 0.10 * kus, lk); n.kop.x = 0.06 * kus - 0.05 * lk; n.kop.y = 0.04 * sch;
      n.e1.x = lerp(0.05, 0.50, w); n.e1.y = lerp(0.12 + 0.03 * lo, -0.72, w) + 0.12 * sch; n.e1.rz = lerp(0.03 * lo - 0.04, -0.95, w);
      n.lid.q = lerp(lerp(-0.12, -0.35, pre), -0.55, w) + 1.25 * kus - 0.6 * sch; n.pup.x = lerp(0.07, -0.10, lk); n.pup.y = lerp(0, 0.03, lk); n.brow.y = 0.05 * w + 0.09 * sch + 0.03 * lk;
      n.mond.sx = n.mond.sz = lerp(0.95, 0.80 + 0.25 * kus, w); n.mond.sy = lerp(0.78, 0.95 + 0.35 * kus, w) + 0.8 * sch;
      wissel(h, -0.98, 1.12 + 0.03 * wieg, 1.02 + n.e1.x, 1.42 + n.e1.y * 0.9); meng(h, lk, -1.22, 2.10 + 0.04 * Math.sin(t * 4), h[2], h[3]); n.e2.q = lerp(1.15, -0.10 + 0.05 * Math.sin(t * 4), lk);
      knik(n.fL, -0.3 * Math.pow(Math.max(0, Math.sin(t * 4.5)), 3) * (1 - w));
    },
    klap(n, k, h) { const e = 1 - sst(0.3, 0.5, k); n.e1.rz = -0.9 * e; n.e1.x = 0.35 * e; n.e1.y = 0.12 - 0.5 * e; meng(h, e, -1.25, 2.35, 1.35, 1.0); n.e2.q = 1.6 * e + 6.28 * sst(0.02, 0.3, k); n.hoed.sy = 1 + 0.28 * Math.sin(k * 34) * Math.exp(-k * 7); n.mond.sy = 1.7; },   // spiegel tolt om haar vinger, kapsel veert
    ko(n, k, h) { n.e1.rz = -2.2 * Math.min(1, k * 2); n.e1.x = 0.8 * Math.min(1, k * 3); n.e1.y = -0.4; wissel(h, -0.35, 2.75, 1.25, 1.3); n.e2.q = 0.5; n.hoed.sy = 1 + 0.2 * Math.sin(k * 26) * Math.exp(-k * 2.5); },   // valt flauw, handrug tegen het voorhoofd
  },
  { // ---- COLONEL CHESTNUT: borst vooruit in een bolster als harnas — met hartjesbroek eronder. Zwak: na een reuzen-HATSJOE staat de bolster wijd open ----
    naam: 'Colonel Chestnut', hitY: 1.55, cyc: 4.2, w0: 2.6, w1: 3.45, straal: 1.0,
    q: { ky: 1.75, eu: 0.30, ey: 2.21, ed: 0.58, er: 0.275, my: 1.66, md: 0.90, ax: 1.16, ay: 1.52, ad: 0.12, l1: 0.50, l2: 0.55, hat: [0, 2.4, 0], fu: 0.5, pl: face(-0.55, 1.95, 0.71), plO: 'kop', bu: face(-0.5, 2.62, 0.4), e1: 'lijf', e2: 'lijf', scharnier: face(0, 1.1, -0.95) },
    romp: loft([[0.30, 0, 0, 0.3, 0.3], [0.45, 0, 0.0, 0.78, 0.70], [0.80, 0, 0.06, 0.98, 0.90], [1.18, 0, 0.14, 1.02, 0.96], [1.52, 0, 0.10, 0.94, 0.86], [1.85, 0, 0, 0.66, 0.58], [2.0, 0, 0, 0.2, 0.2]], 30),
    hoofd: loft([[1.44, 0, 0.16, 0.12, 0.12], [1.54, 0, 0.19, 0.48, 0.44], [1.76, 0, 0.16, 0.75, 0.68], [2.05, 0, 0.09, 0.78, 0.71], [2.35, 0, 0.02, 0.72, 0.68], [2.62, 0, 0, 0.55, 0.55], [2.75, 0, 0, 0.15, 0.15]], 28),
    build(b, B, D) {
      const q = D.q, c = 0xff9a5a, R = D.romp, K = D.hoofd, wit = new THREE.Color(0xffffff), g0 = 0x3fb060;
      b.add(R.geo(), c, { b: B.lijf, g: 0.5 });
      b.add(R.band(0.40, 0.90, 0.045, -0.06), 0xffffff, { b: B.lijf, g: 0 }); b.add(R.band(0.86, 0.945, 0.07, -0.06), 0xff4668, { b: B.lijf, g: 0.3 });
      for (const [u, y] of [[-0.62, 0.66], [-0.20, 0.56], [0.24, 0.68], [0.62, 0.58]]) for (const s of [-1, 1]) { const p = R.op(u + s * 0.035, y, 0.075); b.ell(0xff4668, p, [0.058, 0.082, 0.02], { b: B.lijf, r: om(AD, s * 0.62), seg: [7, 4], g: 0 }); }
      b.ell(0xffe0b8, R.op(0, 1.22, -0.27), [0.60, 0.42, 0.29], { b: B.lijf, r: [0, RY, 0], g: 0.3, seg: [20, 9] }); lijn(b, B.lijf, [R.op(-0.05, 1.14, 0.08), R.op(0.0, 1.09, 0.085), R.op(0.05, 1.14, 0.08)], 0.028, 0xc24a4a);
      // bolster: twee schillen, scharnieren op de rug; stekels in vegen naar beneden
      const RS = [[0.36, 0, 0.05, 0.74, 0.70], [0.52, 0, 0.06, 1.04, 0.99], [0.86, 0, 0.10, 1.25, 1.22], [1.20, 0, 0.09, 1.20, 1.16], [1.46, 0, 0.05, 1.04, 0.97], [1.66, 0, 0.03, 1.08, 1.0]];
      for (const s of [-1, 1]) {
        const bone = s < 0 ? B.e1 : B.e2, a0 = s < 0 ? PI / 2 + 0.02 : -PI / 2, a1 = s < 0 ? PI * 1.5 : PI / 2 - 0.02, fy = (a, t) => 0.09 * t * t * Math.sin(a * 5 + s), ag = (a, t) => a + 0.13 * Math.sin(t * 11) * Math.pow(Math.max(0, Math.sin(a)), 6), L = loft(RS, 20, { a0, a1, fy, ag }), Bi = loft(RS.map((r) => [r[0] + 0.01, r[1], r[2], r[3] - 0.13, r[4] - 0.13]), 16, { div: 1, binnen: 1, a0, a1, fy, ag });
        b.add(L.geo(), g0, { b: bone, g: 0.2, c2: 0x1f8a80, gy: [0.3, 0.55] }); b.add(Bi.geo(), 0xfff0d8, { b: bone, g: 0, gl: 0.1 });
        const kant = (a, f) => { const p = []; for (let i = 0; i <= 5; i++) { const r = L.at(lerp(0.36, 1.65, i / 5)); const g = ag(a, i / 5); p.push([...face(r[1] + (r[3] - 0.03) * Math.cos(g), r[0] + fy(g, i / 5), r[2] + (r[4] - 0.03) * Math.sin(g)), 0.05]); } b.tube(s < 0 ? 0xa6f23a : g0, p, { b: bone, seg: 6, div: 2, g: 0.2 }); }; kant(s < 0 ? a0 : a1); { const p = []; for (let i = 0; i <= 12; i++) { const a = lerp(a0, a1, i / 12), r = RS[5]; p.push([...face((r[3] - 0.03) * Math.cos(a), r[0] + fy(a, 1), r[2] + (r[4] - 0.03) * Math.sin(a)), 0.055]); } b.tube(0xa6f23a, p, { b: bone, seg: 6, div: 1, g: 0.2 }); }
        const rijen = [[0.56, 7], [0.84, 8], [1.12, 8], [1.36, 7], [1.58, 6]]; rijen.forEach(([y, m], j) => { for (let i = 0; i < m; i++) { const a = lerp(a0 + 0.22, a1 - 0.22, (i + (j % 2 ? 0.72 : 0.28)) / m), r = L.at(y), hh = hash(i * 7.3 + j * 3.1 + s), p = face(r[1] + r[3] * Math.cos(a), y, r[2] + r[4] * Math.sin(a)), d = V3(face(Math.cos(a), lerp(-0.55, 0.45, j / 4), Math.sin(a))).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)), l = 0.40 + 0.16 * hh; b.add(new THREE.ConeGeometry(0.115, l, 6, 1, true), hh > 0.5 ? 0xa6f23a : 0x8edc3c, { b: bone, p: [p[0] + d.x * l * 0.42, p[1] + d.y * l * 0.42, p[2] + d.z * l * 0.42], r: [e.x, e.y, e.z], g: 0 }); } });
      }
      { const r = loft(RS, 20).op(-0.52, 1.22, 0.10); b.add(new THREE.BoxGeometry(0.17, 0.20, 0.04), 0xff4668, { b: B.e1, p: [r[0], r[1] + 0.10, r[2]], r: [0, RY - 0.5, 0], g: 0 }); b.add(new THREE.CylinderGeometry(0.135, 0.135, 0.06, 16), 0xffd84a, { b: B.e1, p: [r[0], r[1] - 0.10, r[2] + 0.02], r: [PI / 2, 0, -(RY - 0.5)], ro: 'YXZ', g: 0.7 }); }   // zijn enige medaille
      for (const s of [-1, 1]) {
        const f = B[s < 0 ? 'fL' : 'fR'], p = face(s * q.fu, 0.2, 0.26), e = face(s * 0.42, 0.55, 0.04); b.tube(c, [[...e, 0.30], [lerp(e[0], p[0], 0.5), 0.34, lerp(e[2], p[2], 0.45), 0.24]], { b: f, seg: 12 }); b.tube(0x8a4a28, [[lerp(e[0], p[0], 0.5), 0.40, lerp(e[2], p[2], 0.45), 0.27], [lerp(e[0], p[0], 0.55), 0.15, lerp(e[2], p[2], 0.55), 0.25]], { b: f, seg: 14, g: 0.3 }); schoen(b, f, s, p, { w: 0.30, l: 0.47, h: 0.29, c: 0x8a4a28, zool: 0x4a2a6e, g: 0.8 });
        arm(b, B, D, s, { c, r: 0.20, manchet: 0xffffff, hand: 0xffffff, hs: 1.05 });
      }
      b.add(K.geo(), c, { b: B.kop, g: 0.5 });
      ogen(b, B, q, { lid: 0xff8a4a, scheef: -0.12, wimper: 0.036, wal: c });
      b.ell(0xff7a4a, K.op(0.05, 1.99, 0.11), [0.21, 0.185, 0.22], { b: B.kop, r: [0, RY, 0], g: 0.9, seg: [13, 9] });
      for (const s of [-1, 1]) {   // krulsnor in twee lokken en borstelige wenkbrauwen
        worm(b, 0xffffff, [[...K.op(s * 0.02, 1.865, 0.08), 0.08], [...K.op(s * 0.24, 1.80, 0.12), 0.15], [...K.op(s * 0.50, 1.78, 0.12), 0.105], [...K.op(s * 0.70, 1.93, 0.17), 0.06], [...K.op(s * 0.66, 2.08, 0.20), 0.014]], { b: B.kop, seg: 9, n: 10, g: 0 });
        worm(b, 0xffffff, [[...face(s * 0.07, 2.47, 0.84), 0.045], [...face(s * 0.28, 2.545 + (s < 0 ? 0.03 : 0), 0.88), 0.085], [...face(s * 0.50, 2.54 + (s < 0 ? 0.05 : 0), 0.72), 0.07], [...face(s * 0.70, 2.44 + (s < 0 ? 0.05 : 0), 0.52), 0.016]], { b: B.brow, seg: 8, n: 7, g: 0 });
      }
      { const m = face(0, q.my, q.md); b.ell(0x4a0f3c, m, [0.25, 0.17, 0.11], { b: B.mond, r: [0, RY, 0], g: 0.2, seg: [14, 8] }); b.ell(0xff5cae, [m[0] + FD[0] * 0.05, m[1] - 0.08, m[2] + FD[2] * 0.05], [0.16, 0.075, 0.075], { b: B.mond, r: [0, RY, 0], seg: [11, 7] }); }
      // helm: glimmende kastanje met lichte kruin, klep, bies en pluim
      { const H = loft([[2.38, 0, 0, 0.6, 0.58], [2.40, 0, 0, 0.83, 0.79], [2.62, 0, 0, 0.82, 0.78], [2.88, 0, 0, 0.62, 0.60], [3.03, -0.04, 0, 0.28, 0.28], [3.10, -0.07, 0, 0.03, 0.03]], 30), o = { b: B.hoed, p: [-0.25, 0.10, 0], r: [0, 0, 0.09] };
        b.add(H.geo(), 0x8a4a28, { ...o, g: 0.9 }); b.add(H.band(2.38, 2.505, 0.035, 0, 30), 0xffd84a, { ...o, g: 0.6 });
        b.add(blobGeo((x, y, z) => [x * 0.60, y * 0.035 - 0.10 * z * z * (z > 0 ? 1 : 0) - 0.05 * x * x, z > 0 ? z * 0.36 : z * 0.1], 22, 10), 0x5a3234, { b: B.hoed, p: face(0, 2.55, 0.70), r: [0, RY, 0], g: 0.8 });
        b.ell(0xffd84a, face(0, 2.71, 0.78), [0.11, 0.13, 0.05], { b: B.hoed, r: [0, RY, 0], g: 0.6, seg: [6, 6] });
        b.tube(0xffd84a, [[-0.06, 3.09, 0, 0.09], [-0.06, 3.24, 0, 0.065]], { b: B.hoed, seg: 9, g: 0.5 }); worm(b, 0xff4668, [[-0.06, 3.20, 0, 0.06], [-0.09, 3.45, 0, 0.17], [-0.29, 3.65, 0, 0.21], [-0.59, 3.61, 0, 0.165], [-0.81, 3.41, 0, 0.09], [-0.87, 3.21, 0, 0.012]], { b: B.hoed, seg: 11, n: 11, g: 0.4 }); lijn(b, B.hoed, [[-0.14, 3.47, 0.16], [-0.33, 3.60, 0.19], [-0.57, 3.53, 0.15]], 0.026, 0xa81c4c); }
    },
    idle(n, u, t, h) {   // marcheert dicht als een vesting · ha… ha… (zwelt op) · HATSJOE: bolster klapt open · grijpt hem snel weer dicht
      const ha1 = sst(1.3, 1.5, u) * (1 - sst(1.6, 1.75, u)), ha2 = sst(1.8, 2.2, u) * (1 - sst(2.42, 2.5, u)), sn = sst(2.42, 2.50, u) * (1 - sst(2.64, 2.9, u)), op = sst(2.46, 2.58, u) * (1 - sst(3.45, 3.62, u)), na = op * (1 - sn), m = 1 - sst(1.1, 1.3, u) + sst(3.75, 3.95, u), ha = ha1 * 0.6 + ha2;
      const st = Math.sin(t * 9), pas = Math.pow(Math.abs(st), 0.7); n.lijf.y = 0.09 * pas * m; n.lijf.rz = 0.045 * st * m + 0.13 * ha - 0.26 * sn + 0.04 * na; n.lijf.sy = 1 + 0.10 * ha - 0.16 * sn; n.lijf.sx = n.lijf.sz = 1 + 0.045 * ha + 0.08 * sn;
      n.fL.y = 0.26 * Math.max(0, st) * m; n.fR.y = 0.26 * Math.max(0, -st) * m; if (m > 0.01) { knik(n.fL, -0.35 * Math.max(0, st) * m); knik(n.fR, -0.35 * Math.max(0, -st) * m); }
      n.kop.rz = 0.14 * ha - 0.20 * sn - 0.03 * st * m; n.kop.y = 0.05 * ha - 0.06 * sn; const tr = na * 0.05 * Math.sin(t * 13); n.e1.ry = -1.62 * op - tr; n.e2.ry = 1.42 * op + tr; n.e1.rz = 0.10 * op; n.e2.rz = -0.10 * op;
      n.lid.q = lerp(-0.34, 0.45, ha) + 0.8 * sn - 0.75 * na; n.pup.x = 0.03 * (1 - na); n.pup.y = -0.10 * na; n.pup.sx = n.pup.sy = 1 - 0.22 * na;
      n.mond.sy = 0.28 + 1.0 * ha + 1.4 * sn + 0.35 * na; n.mond.sx = n.mond.sz = 0.9 + 0.25 * sn - 0.15 * na; n.brow.y = 0.09 * ha + 0.10 * na - 0.02 * m - 0.05 * sn; n.hoed.y = 0.30 * sn + 0.04 * pas * m; n.hoed.rz = -0.12 * sn;
      wissel(h, -1.42 - 0.10 * st * m, 0.86 + 0.13 * st * m, 1.40 - 0.10 * st * m, 0.86 - 0.13 * st * m); meng(h, ha, -1.55, 1.35, 1.5, 1.35); meng(h, op, -1.72 + 0.05 * Math.sin(t * 15), 1.95, 1.70, 2.0 + 0.05 * Math.sin(t * 16));
    },
    klap(n, k, h) { const e = 1 - sst(0.26, 0.46, k); n.hoed.y = -0.30 * e; n.hoed.rz = -0.12 * e; n.e1.ry = -0.7 * e - 0.3 * Math.sin(k * 60) * e; n.e2.ry = 0.7 * e; meng(h, e, -1.8, 1.7, 1.75, 1.45); },   // helm zakt over zijn ogen, schillen rammelen
    ko(n, k, h) { const e = Math.min(1, k * 8); n.e1.ry = -1.62 * e; n.e2.ry = 1.42 * e; n.hoed.y = 0.45 * e; n.hoed.rz = -0.4 * e; wissel(h, -1.85, 1.9, 1.85, 2.0); },
  },
];
for (const D of PORTIERS) {   // vaste maten: schouder, elleboog, hand in rust
  const q = D.q; D.arm = (s) => { const S = face(s * q.ax, q.ay, q.ad), E = [S[0] + s * 0.17, S[1] - q.l1, S[2] + 0.06]; return [S, E, [E[0] + s * 0.03, E[1] - q.l2, E[2] + 0.12]]; };
  const oog = face(0, q.ey, q.ed), [SL, EL, HL] = D.arm(-1), [SR, ER, HR] = D.arm(1);
  D.N = { lijf: [null, 0, 0, 0], kop: ['lijf', ...face(0, q.ky, 0)], hoed: ['kop', ...q.hat], lid: ['kop', ...oog], pup: ['kop', ...oog], x: ['kop', ...oog], brow: ['kop', ...face(0, q.ey + q.er, q.ed)], mond: ['kop', ...face(0, q.my, q.md)], aL: ['lijf', ...SL], aR: ['lijf', ...SR], hL: ['aL', ...EL], hR: ['aR', ...ER],
    fL: [null, ...face(-q.fu, 0.12, 0.05)], fR: [null, ...face(q.fu, 0.12, 0.05)], pleister: [q.plO, ...q.pl], bult: ['kop', ...q.bu], e1: [q.e1, ...(q.schild || (q.e1 === 'hL' ? HL : q.scharnier))], e2: [q.e2, ...(q.e2 === 'hL' ? HL : q.scharnier || HL)] };
  const g = (a, b) => [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; D.ik = [[SL, ...g(SL, EL), ...g(EL, HL)], [SR, ...g(SR, ER), ...g(ER, HR)]];
}
/** arm naar een punt (in rust-maten van de romp): schouder en elleboog volgen vanzelf, elleboog naar buiten */
function reik(n, D, s, x, y) {
  const [S, l1, a1, l2, a2] = D.ik[s < 0 ? 0 : 1], a = n[s < 0 ? 'aL' : 'aR'], h = n[s < 0 ? 'hL' : 'hR'], dx = x - S[0], dy = y - S[1], d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.995), w = Math.atan2(dy, dx), c = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), e = w - s * -c * (y > S[1] + 0.25 ? -1 : 1) * 1;
  const ex = Math.cos(e) * l1, ey = Math.sin(e) * l1, f = Math.atan2(Math.sin(w) * d - ey, Math.cos(w) * d - ex); a.rz = e - a1; h.rz = f - a2 - a.rz;
}
export const PORTIER_NAMEN = PORTIERS.map((p) => p.naam);
const _pg = [];
export function createPortier(i = 0) {
  i = clamp(i | 0, 0, 2); const D = PORTIERS[i], N = D.N, B = Rig.bones(N);
  if (!_pg[i]) { const b = builder(), q = D.q; D.build(b, B, D); { const p = q.pl, r = [0, RY - 0.55, 0.85], u = [Math.sin(r[1]), 0, Math.cos(r[1])]; b.add(new THREE.CapsuleGeometry(0.10, 0.36, 4, 10), 0xffd0a8, { b: B.pleister, p, r, ro: 'YXZ', s: [1, 1, 0.5], g: 0 }); b.ell(0xfff0d8, [p[0] + u[0] * 0.03, p[1], p[2] + u[2] * 0.03], [0.085, 0.085, 0.045], { b: B.pleister, r, ro: 'YXZ', g: 0, seg: [8, 6] }); } b.ell(0xff7a8a, [q.bu[0], q.bu[1] + 0.10, q.bu[2]], [0.17, 0.24, 0.17], { b: B.bult, g: 0.9 }); _pg[i] = b.build(); }
  const rig = new Rig(_pg[i], N), root = wrap(rig, true), n = rig.n, h = [0, 0, 0, 0], hs = [0, 0, 0, 0]; let action = 'idle', k = 0, u = 0, hp = 1, fl = 0, spr = 0, sprV = 0, eerst = true, blink = 1.5 + i, l1 = 0, v1 = 0, l2 = 0, v2 = 0, plk = 0, blk = 0;
  return {
    root, rig, naam: D.naam, hitY: D.hitY, get action() { return action; }, get done() { return action === 'ko' && k > 1.0; },
    get weak() { return action === 'idle' && u > D.w0 && u < D.w1; },
    /** wat er gebeurt als Snuf over dt seconden inslaat: 'schild' (omhoog), 'open' (zakt of gaat weer op) of 'crit' (hij let niet op) */
    straks(dt) { if (action !== 'idle' && action !== 'juich') return 'open'; const q = (u + dt * TP) % D.cyc; return q > D.w0 && q < D.w1 ? 'crit' : q > D.w0 - 0.55 && q < D.w1 + 0.3 ? 'open' : 'schild'; },
    /** hoe hoog het schild staat, 0..1 (Miss Mirror en Colonel Chestnut hebben hun eigen schild) */
    get dekking() { return action === 'idle' || action === 'juich' ? 1 - sst(D.w0 - 0.62, D.w0 - 0.38, u) * (1 - sst(D.w1 + 0.2, D.w1 + 0.42, u)) : 0; }, los: i > 0, get weakIn() { return (u < D.w0 ? D.w0 - u : u < D.w1 ? 0 : D.cyc - u + D.w0) / TP; }, cycle: D.cyc / TP,
    setAction(a) { action = a; k = 0; if (a === 'geraakt') { fl = 1; sprV = -16; } if (a === 'ko') { fl = 1; sprV = -20; } if (a === 'idle') u = 0; },
    update(dt, t, o) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; this.step(h, t - q, o); } while (q > 1e-4); },
    step(dt, t, o) {
      k += dt; if (o?.hp !== undefined) hp = o.hp; rig.rest(); n.e1.q = n.e2.q = 0;
      if (action === 'idle' || action === 'juich') u = (u + dt * TP) % D.cyc;
      const raak = action === 'geraakt', ko = action === 'ko', moe = hp < 0.36 && !ko ? 1 : 0; D.idle(n, raak || ko ? 0.3 : u, t, h);
      plk = damp(plk, hp < 0.7 ? 1 : 0.001, 9, dt); blk = damp(blk, hp < 0.36 ? 1 : 0.001, 9, dt); n.pleister.sx = n.pleister.sy = n.pleister.sz = plk; n.bult.sx = n.bult.sy = n.bult.sz = blk; n.pleister.x = -FD[0] * 0.4 * (1 - plk); n.pleister.z = -FD[2] * 0.4 * (1 - plk); n.hoed.rz += 0.16 * blk; n.kop.rz -= 0.05 * moe; if (moe) n.lid.q = Math.max(n.lid.q, 0.02);
      blink -= dt; if (blink < -0.12) blink = 1.8 + 2.6 * hash(t); if (blink < 0) n.lid.q = 1.1; 
      sprV += (-spr * 620 - sprV * 22) * dt; spr = clamp(spr + sprV * dt, -0.55, 0.5); const s = 1 + spr; rig.root.position.set(0, 0, 0); rig.root.rotation.z = 0; n.x.sx = n.x.sy = n.x.sz = 0.001;
      if (raak) {   // incasseren (dubbelgeklapt, ogen dicht) → wankelen op één been → schudden en herstellen
        const e = Math.exp(-k * 7), in1 = 1 - sst(0.05, 0.13, k), wk = sst(0.05, 0.13, k) * (1 - sst(0.36, 0.5, k)); rig.root.position.x = 1.5 * e * Math.min(1, k * 30); rig.root.rotation.z = -0.36 * e * Math.cos(k * 18);
        n.lijf.rz = -0.22 * in1 + 0.12 * wk; n.kop.rz = -0.30 * in1 + 0.34 * wk + 0.12 * Math.sin(k * 48) * sst(0.28, 0.34, k) * (1 - sst(0.4, 0.5, k)); n.kop.y = -0.10 * in1; n.lid.q = lerp(1.1, -0.6, sst(0.2, 0.34, k)); n.brow.y = -0.05 * in1 + 0.08 * wk; n.mond.sy = 1.7 - 0.9 * sst(0.25, 0.45, k); n.mond.sx = 0.9;
        n.fL.y = 0.34 * wk; n.fL.x = -0.22 * wk; n.fR.rz = 0.2 * in1; D.klap(n, k, h); if (k > 0.5) { action = 'idle'; u = 0; }
      }
      if (ko) {   // vliegt op, tolt om en ligt voor pampus
        const T1 = 0.62, y0 = D.straal * 0.86, f = Math.min(1, k / T1), v0 = 14.5, hg = Math.max(y0 * f, y0 * f + v0 * k - (v0 / T1) * k * k), lig = k > T1; rig.root.position.set(13 * f + (lig ? 2.2 * (1 - Math.exp(-(k - T1) * 7)) : 0), k < T1 ? hg : y0 + Math.max(0, 6 * (k - T1) - 24 * (k - T1) ** 2), 0); rig.root.rotation.z = -(TAU + PI * 0.5) * f;
        const vl = 1 - sst(T1 - 0.05, T1 + 0.05, k); n.lijf.rz = 0.10 * vl; n.lijf.sy *= 1 + 0.14 * vl * Math.min(1, k * 14); n.lijf.sx *= 1 - 0.07 * vl; n.kop.rz = 0.32 * vl; n.lid.q = -0.7; n.mond.sy = 1.7; n.brow.y = 0.10; n.x.sx = n.x.sy = n.x.sz = 1; n.pup.sx = n.pup.sy = n.pup.sz = 0.001; n.fL.x = -0.30 * vl; n.fL.y = 0.12; n.fR.x = 0.22 * vl; n.fL.rz = -0.5 * vl; n.fR.rz = 0.5 * vl; D.ko(n, k, h);
        if (lig) { const q = Math.exp(-(k - T1) * 12) * Math.sin((k - T1) * 40) * 0.24; n.lijf.sx *= 1 - q; n.lijf.sy *= 1 + q; n.fL.rz = 0.22 * Math.sin(t * 11) * Math.exp(-(k - T1) * 1.4); n.fR.rz = -0.3; }
      }
      if (action === 'juich') { const q = Math.abs(Math.sin(t * 7)); rig.root.position.y = 0.35 * q; h[0] = -1.55; h[1] = 2.5 + 0.15 * q; h[2] = 1.5; h[3] = 2.6; n.mond.sy = 1.4; n.lid.q = -0.5; n.fL.y = n.fR.y = 0.05 * q; }
      // naijlen: hoofd en hoed komen een tel later aan dan het lijf
      const A = n.lijf.rz - rig.root.rotation.z * (ko ? 0.25 : 1) - spr * 0.25; if (eerst) { l1 = l2 = A; } v1 += ((A - l1) * 420 - v1 * 24) * dt; l1 += v1 * dt; v2 += ((l1 - l2) * 260 - v2 * 15) * dt; l2 += v2 * dt; n.kop.rz += clamp((l1 - A) * 0.45, -0.3, 0.3); n.hoed.rz += clamp((l2 - A) * 0.55, -0.4, 0.4); n.kop.y += spr * 0.10; n.hoed.y += Math.max(0, -spr) * 0.25;
      const r = eerst ? 1 : 1 - Math.exp(-(ko || raak ? 45 : 24) * dt); eerst = false; for (let j = 0; j < 4; j++) hs[j] += (h[j] - hs[j]) * r; reik(n, D, -1, hs[0], hs[1]); reik(n, D, 1, hs[2], hs[3]);
      const houd = n.lijf.rz + n.aL.rz + n.hL.rz; if (D.q.e1 === 'hL') n.e1.rz = n.e1.q - houd + clamp((l2 - A) * 1.2, -0.9, 0.9); if (D.q.e2 === 'hL') n.e2.rz = n.e2.q - houd;
      if (n.lid.q > 0.8 && !ko) n.pup.sx = n.pup.sy = n.pup.sz = 0.8; knik(n.lid, clamp(n.lid.q, -1.0, D.dicht || 0.86)); rig.root.scale.set(-1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); fl = Math.max(0, fl - dt * 14); rig.flash(fl); rig.apply();
    },
    dispose() { root.parent?.remove(root); rig.dispose(); },
  };
}

// =====================================================================================================================
// KNALPADDO: levende kelk-paddenstoel als katapult — één gegroeide vorm van wortel tot rand, gezicht als knoesten in de steel
// =====================================================================================================================
let _kp = null;
export function createKnalpaddo() {
  const H = 2.45, q0 = { eu: 0.235, ey: 0.16, ed: 0.345, er: 0.21 }, N = { steel: [null, 0, 0, 0], kelk: [null, 0, H, 0], gez: [null, 0, 0, 0], lid: ['gez', ...face(0, q0.ey, q0.ed)], pup: ['gez', ...face(0, q0.ey, q0.ed)], mond: ['gez', ...face(0.02, -0.27, 0.50)], brow: ['gez', ...face(0, 0.36, 0.46)], wang: ['gez', ...face(0, -0.18, 0.34)], voet: [null, 0, 0, 0] }, B = Rig.bones(N);
  if (!_kp) {
    const b = builder(), cr = 0xffe9d6, S = loft([[-0.02, 0, 0, 1.00, 0.95], [0.16, 0, 0, 0.80, 0.77], [0.45, -0.01, 0, 0.62, 0.60], [0.85, -0.02, 0, 0.55, 0.53], [1.35, 0.02, 0, 0.53, 0.51], [1.8, 0.02, 0, 0.45, 0.44], [2.2, 0, 0, 0.40, 0.40], [2.52, 0, 0, 0.47, 0.47]], 32, { f: (a, t) => 1 + 0.13 * Math.pow(1 - t, 3) * Math.sin(a * 5 + 0.6) });
    b.add(S.geo(), cr, { b: 0, g: 0.3 });
    for (const [u, y0, y1] of [[-0.40, 1.42, 1.72], [0.30, 0.42, 0.72], [-0.24, 0.30, 0.56]]) lijn(b, 0, [S.op(u, y0, 0.004), S.op(u + 0.03, (y0 + y1) / 2, 0.006), S.op(u - 0.01, y1, 0.004)], 0.026, 0x8a5a78);   // drie nerven, meer niet
    // rafelige manchet onder de kelk
    b.add(loft([[1.66, 0, 0, 0.70, 0.68], [1.73, 0, 0, 0.71, 0.69], [1.90, 0, 0, 0.56, 0.55], [2.06, 0, 0, 0.43, 0.42]], 42, { f: (a, t) => 1 + 0.07 * (1 - t) * Math.sin(a * 7 + 1), fy: (a, t) => (1 - t) * (0.055 * Math.sin(a * 7) + 0.05 * Math.sin(a * 2 + 1)) }).geo(), 0xff9ad0, { b: 0, g: 0.3 });
    // kelk: onderkant met echte lamellen, bolle rand, zachte kom
    const golf = { f: (a, t) => 1 + 0.018 * t * Math.sin(a * 3 + 0.5), fy: (a, t) => 0.035 * t * Math.sin(a * 2 + 0.8) }, K0 = [[-0.10, 0, 0, 0.42, 0.42], [0.06, 0, 0, 0.50, 0.50], [0.26, 0, 0, 0.78, 0.78], [0.46, 0, 0, 1.08, 1.08], [0.62, 0, 0, 1.22, 1.22]], h = (R) => R.map((r) => [r[0] + H, ...r.slice(1)]);
    b.add(loft(h(K0), 40, { div: 2, ...golf }).geo(), 0xb01fb8, { b: B.kelk, g: 0.2 });
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU + 0.05, P = (y, r, w) => [...face(Math.cos(a) * r, H + y + 0.02 * Math.sin(a * 2 + 0.8), Math.sin(a) * r), w]; b.tube(0xff62b8, [P(0.0, 0.47, 0.02), P(0.20, 0.72, 0.045), P(0.42, 1.04, 0.05), P(0.60, 1.21, 0.035)], { b: B.kelk, seg: 4, div: 2, g: 0 }); }
    b.add(loft(h([[0.56, 0, 0, 1.19, 1.19], [0.57, 0, 0, 1.28, 1.28], [0.68, 0, 0, 1.375, 1.375], [0.84, 0, 0, 1.36, 1.36], [0.95, 0, 0, 1.25, 1.25], [0.94, 0, 0, 1.13, 1.13], [0.84, 0, 0, 1.06, 1.06]]), 44, { div: 2, f: (a) => golf.f(a, 1), fy: (a) => golf.fy(a, 1) }).geo(), 0xff3f8f, { b: B.kelk, g: 0.8 });
    b.add(loft(h([[0.44, 0, 0, 0.02, 0.02], [0.47, 0, 0, 0.5, 0.5], [0.62, 0, 0, 0.85, 0.85], [0.92, 0, 0, 1.12, 1.12]]), 36, { div: 2 }).geo(), 0xffd9a0, { b: B.kelk, g: 0.2, gl: 0.2 });
    for (const [a, y, r] of [[0.35, 0.72, 0.15], [0.98, 0.80, 0.09], [1.62, 0.70, 0.13], [2.35, 0.79, 0.16], [2.95, 0.70, 0.08], [-0.45, 0.76, 0.11]]) b.ell(0xfff6e0, face(Math.cos(a) * 1.355, H + y + 0.03 * Math.sin(a * 2 + 0.8), Math.sin(a) * 1.355), [r * 1.15, r * 0.72, 0.045], { b: B.kelk, r: [0, RY + PI / 2 - a, 0], g: 0.2, seg: [12, 7] });
    // gezicht: wenkbrauwen, oogleden, neusknoest en wangen in de kleur van de steel, dus één geheel
    ogen(b, { kop: B.gez, pup: B.pup, lid: B.lid }, q0, { lid: cr, scheef: 0.06, wimper: 0.03, geenX: 1, wal: cr });
    for (const s of [-1, 1]) { worm(b, cr, [[...face(s * 0.05, 0.375, 0.50), 0.05], [...face(s * 0.22, 0.465 + (s > 0 ? 0.04 : 0), 0.50), 0.105], [...face(s * 0.42, 0.365 + (s > 0 ? 0.04 : 0), 0.36), 0.03]], { b: B.brow, seg: 9, n: 7, g: 0.3 }); b.ell(cr, face(s * 0.33, -0.20, 0.33), [0.17, 0.15, 0.15], { b: B.wang, r: [0, RY - s * 0.5, 0], g: 0.3, seg: [12, 9] }); }
    b.ell(cr, face(0.03, 0.0, 0.53), [0.10, 0.088, 0.11], { b: B.gez, r: om(AD, 0.2), g: 0.5, seg: [12, 8] });
    { const m = N.mond.slice(1); b.ell(0x4a0f3c, m, [0.175, 0.095, 0.07], { b: B.mond, r: [0, RY, 0], g: 0, seg: [16, 9] }); b.ell(0xff5cae, [m[0] + FD[0] * 0.03, m[1] - 0.045, m[2] + FD[2] * 0.03], [0.10, 0.042, 0.05], { b: B.mond, r: [0, RY, 0], g: 0, seg: [10, 6] }); lijn(b, B.mond, [face(-0.25, -0.17, 0.46), face(-0.17, -0.255, 0.52), face(0.0, -0.285, 0.57), face(0.18, -0.24, 0.53), face(0.28, -0.10, 0.46)], 0.036); }   // scheve grijns
    // voet: wortels groeien uit de steel, mosheuvel, en één groepje kleintjes
    b.add(blobGeo((x, y, z) => [x * (1.62 + 0.12 * Math.sin(z * 4)) + 0.08, Math.max(0, y) * (0.26 + 0.07 * x) + 0.01, z * 1.12], 28, 10), 0x3fae6a, { b: B.voet, g: 0 });
    for (const [a, L, d] of [[-0.15, 1.55, 0.5], [0.75, 1.25, -0.4], [1.45, 1.42, 0.45], [2.25, 1.30, -0.35], [3.0, 1.72, 0.3], [4.2, 1.3, 0.3], [5.3, 1.3, -0.3]]) { const x = Math.cos(a), z = Math.sin(a), k = -z, l = x; worm(b, cr, [[x * 0.42, 0.62, z * 0.40, 0.24], [x * 0.74, 0.32, z * 0.70, 0.20], [x * L * 0.78 + k * d * 0.16, 0.14, z * L * 0.74 + l * d * 0.16, 0.13], [x * L + k * d * 0.4, 0.0, z * L * 0.9 + l * d * 0.4, 0.03]], { b: B.voet, seg: 9, n: 7, g: 0.2 }); }
    for (const [x, z, y, r, c] of [[1.28, 0.72, 0.50, 0.25, 0xffb52e], [1.60, 0.56, 0.30, 0.18, 0xffb52e]]) { b.tube(0xfff0dc, [[x - 0.05, 0, z, 0.075], [x, y, z, 0.05]], { b: B.voet, seg: 8, div: 2 }); b.add(new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, PI * 0.56), c, { b: B.voet, p: [x, y - 0.03, z], r: [0, 0, -0.12], s: [r, r * 0.85, r], g: 0.7 }); }
    _kp = b.build();
  }
  const P1 = new THREE.Vector2(0, H * 0.6), P2 = new THREE.Vector2(0, H), rig = new Rig(_kp, N, { bend: true, uniforms: { uP1: { value: P1 }, uP2: { value: P2 }, uH: { value: H }, uFat: { value: 0 } } }), root = wrap(rig, false), n = rig.n;
  let pull = 0, ang = 0.8, ox = 0, oy = 0, vx = 0, vy = 0, free = true, rel = 9, axis = PI / 2, blink = 2, tx = 0, ty = 0, cur = 0, na = 0, vna = 0, wg = 0, vwg = 0;
  const pt = { x: 0, y: 0, a: 0 }; const at = (s) => { const q = 1 - s; pt.x = 2 * q * s * P1.x + s * s * P2.x; pt.y = 2 * q * s * P1.y + s * s * P2.y; pt.a = Math.atan2(2 * q * P1.y + 2 * s * (P2.y - P1.y), 2 * q * P1.x + 2 * s * (P2.x - P1.x)); return pt; };
  const self = {
    root, rig, H, get axis() { return axis; }, get pull() { return pull; }, action: 'klaar', setAction() {},
    setPull(p, a = ang) { pull = clamp(p, 0, 1); ang = a; free = pull <= 0.001 && free; if (pull > 0.001) free = false; tx = -(0.35 + 0.65 * Math.cos(a)) * 1.55 * pull; ty = -(0.18 + 0.35 * Math.max(0, Math.sin(a))) * 1.5 * pull * pull; },
    release() { if (!free) { free = true; rel = 0; vx = -ox * 24; vy = 16 * pull; vna = 9 * pull; } pull = 0; tx = ty = 0; },
    seat(out) { const c = Math.cos(axis), s = Math.sin(axis), sc = root.scale.x; return out.set(root.position.x + (P2.x + c * 0.62) * sc, root.position.y + (P2.y + s * 0.62) * sc, root.position.z); },
    update(dt, t) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.03); q -= h; self.step(h, t - q); } while (q > 1e-4); },
    step(dt, t) {
      rel += dt; rig.rest();
      if (free) { for (let i = 0; i < 2; i++) { const h = dt / 2; vx += (-ox * 800 - vx * 11) * h; vy += (-oy * 900 - vy * 18) * h; ox += vx * h; oy = clamp(oy + vy * h, -1.4, 0.7); } } else { ox = damp(ox, tx, 45, dt); oy = damp(oy, ty, 45, dt); vx = vy = 0; }
      cur = damp(cur, pull, 38, dt); const id = (1 - cur) * Math.sin(t * 1.6) * 0.045, tr = Math.sin(t * 62) * 0.016 * cur * cur;
      // naijlers: de kelk en de wangen komen later tot rust dan de steel
      vna += (-na * 210 - vna * 7.5) * dt; na = clamp(na + vna * dt, -0.5, 0.5); vwg += ((cur - wg) * 300 - vwg * 13) * dt; wg += vwg * dt;
      P2.set(ox + id + tr, H + oy + 0.03 * Math.sin(t * 3.2) - 0.05 * ox * ox); P1.set(-ox * 0.10 + 0.12 * cur, H * 0.60 + oy * 0.22); rig.uni.uFat.value = 0.34 * cur + clamp(-oy * 0.16, -0.16, 0.24);
      const e = at(1), want = free ? e.a : lerp(e.a, PI / 2 + 0.12, cur * 0.62); axis = want; n.kelk.x = P2.x; n.kelk.y = P2.y - H; n.kelk.rz = axis - PI / 2 - na * 0.55; const sq = 1 + clamp(vy * 0.03, -0.2, 0.25) - 0.18 * cur + 0.02 * Math.sin(t * 3.2) + na * 0.45; n.kelk.sy = sq; n.kelk.sx = n.kelk.sz = 1 / Math.sqrt(sq);
      const f = at(0.45); n.gez.x = f.x; n.gez.y = f.y; n.gez.rz = f.a - PI / 2 + na * 0.25; const fat = 1 + rig.uni.uFat.value * 0.98; n.gez.sx = n.gez.sz = fat; n.gez.sy = 1 - 0.10 * cur + 0.35 * na;
      // slaperige rust → tanden op elkaar bij spannen → ogen open van plezier na de knal → tevreden dicht
      blink -= dt; if (blink < -0.13) blink = 2 + 2.5 * hash(t); const wow = 1 - sst(0.35, 0.7, rel), blij = sst(0.6, 0.8, rel) * (1 - sst(1.5, 1.8, rel)), kijk = Math.sin(t * 0.8) > 0.2 ? 1 : Math.sin(t * 0.8) < -0.6 ? -1 : 0;
      n.pup.q = damp(n.pup.q || 0, kijk, 9, dt); n.pup.x = (0.035 * n.pup.q + 0.01) * (1 - cur); n.pup.y = 0.05 * cur + 0.03 * wow;
      let l = lerp(-0.40 + 0.06 * Math.sin(t * 1.6), 0.42, cur); l = lerp(l, -0.75, wow); l = lerp(l, 0.75, blij); if (blink < 0 && cur < 0.3) l = 1.1; if (l > 0.8) n.pup.sx = n.pup.sy = n.pup.sz = 0.8; knik(n.lid, l);
      n.wang.sx = n.wang.sy = n.wang.sz = 1 + 0.36 * wg; n.wang.y = 0.03 * wg + 0.05 * blij; n.mond.sx = 1 - 0.42 * cur + 0.10 * wow; n.mond.sy = lerp(0.55, 0.85, cur) + 2.1 * wow; n.mond.y = -0.05 * wow; n.brow.y = -0.10 * cur + 0.12 * wow + 0.02 * blij; rig.apply();
    },
    dispose() { root.parent?.remove(root); rig.dispose(); },
  };
  self.update(0.016, 0); return self;
}

// =====================================================================================================================
// HULPJES
// =====================================================================================================================
const _hg = new Map(); const geoOf = (k, f) => { if (!_hg.has(k)) { const b = builder(); f(b); _hg.set(k, b.build()); } return _hg.get(k); };
function rigActor(rig, o) {
  const root = wrap(rig, false); let k = 0; const self = { root, rig, action: o.start, r: o.r, cy: o.cy, setAction(a) { if (a === self.action && a !== 'tik') return; self.action = a; k = 0; o.on?.(a, self); }, update(dt, t, q) { dt = Math.min(dt, 0.5); k += dt; rig.rest(); o.anim(rig.n, dt, t, k, self, q || NONE); rig.apply(); }, dispose() { root.parent?.remove(root); rig.dispose(); } };
  self.update(0.016, 0); return self;
}
const NONE = {};
// wielweb: spaken, doorhangende vangdraden, lange ankerdraden naar buiten beeld en een paar dauwdruppels (platte linten, zonder inktrand)
let _wg = null, _wk = null, _wm = null; const webMat = () => _wm || (_wm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false }));
function webGeo(stuk) {      // stuk: met een groot gat in het midden
  if (stuk ? _wk : _wg) return stuk ? _wk : _wg; const P = [], C = [], D = new THREE.Color(0xf4f0ff), Z = new THREE.Color(0xb9a8ec), W = new THREE.Color(0xffffff);
  const tri = (a, b, c, k) => { P.push(...a, 0, ...b, 0, ...c, 0); for (let i = 0; i < 3; i++) C.push(k.r, k.g, k.b); };
  const lint = (x0, y0, x1, y1, w, k) => { if (stuk) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(mx, my), L = Math.hypot(x1 - x0, y1 - y0); if (L > 1) { const R1 = Math.hypot(x1, y1), t = 1.35 / R1; x0 = x1 * t; y0 = y1 * t; if (t >= 1) return; } else if (r < 1.30 + 0.35 * hash(Math.round(Math.atan2(my, mx) * 5) + 9)) return; } const L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L * w / 2, ny = (x1 - x0) / L * w / 2, a = [x0 + nx, y0 + ny], b = [x0 - nx, y0 - ny], c = [x1 + nx, y1 + ny], d = [x1 - nx, y1 - ny]; tri(a, b, c, k); tri(c, b, d, k); };
  const lint2 = (...a) => { const s = stuk; stuk = false; lint(...a); stuk = s; };
  const n = 15, A = [], R = []; for (let i = 0; i < n; i++) { A.push(-PI / 2 + i / n * TAU + (i ? 0.16 * (hash(i * 3 + 1) - 0.5) : 0)); R.push(2.35 + 0.5 * hash(i * 7 + 2)); }
  const pt = (i, r) => { const k = ((i % n) + n) % n; return [Math.cos(A[k]) * r, Math.sin(A[k]) * r]; };
  if (stuk) for (let i = 0; i < n; i++) if (i % 2) { const a = pt(i, 1.36), o = 0.35 + 0.5 * hash(i + 3); lint2(a[0], a[1], a[0] * 0.9, a[1] - o, 0.045, D); }      // losse eindjes hangen naar beneden
  for (let i = 0; i < n; i++) { const up = Math.sin(A[i]), ver = i === 0 ? 1.2 : i === 5 || i === 7 || i === 8 || i === 10 ? 24 : R[i] + 0.12; lint(0, 0, ...pt(i, ver), 0.05, D); }
  for (let q = 0; q < 10; q++) for (let i = 0; i < n; i++) { const f = q < 2 ? 0.07 + q * 0.05 : 0.22 + (q - 2) * 0.108, r0 = f * R[i], r1 = f * R[(i + 1) % n]; if (q > 2 && hash(q * 31 + i * 5) < 0.05) continue;
    const a = pt(i, r0), c = pt(i + 1, r1), m = [(a[0] + c[0]) / 2 * 0.90, (a[1] + c[1]) / 2 * 0.90]; let v = a; for (let u = 1; u <= 4; u++) { const t = u / 4, z = [(1 - t) * (1 - t) * a[0] + 2 * t * (1 - t) * m[0] + t * t * c[0], (1 - t) * (1 - t) * a[1] + 2 * t * (1 - t) * m[1] + t * t * c[1]]; lint(...v, ...z, 0.036, q % 2 ? Z : D); v = z; }
    if (q > 2 && hash(q * 17 + i * 11) < 0.20) { const o = 0.05 + 0.035 * hash(q + i), x = (a[0] + c[0]) / 2 * 0.95, y = (a[1] + c[1]) / 2 * 0.95 - o * 0.4; for (let u = 0; u < 7; u++) tri([x, y], [x + Math.cos(u / 7 * TAU) * o, y + Math.sin(u / 7 * TAU) * o], [x + Math.cos((u + 1) / 7 * TAU) * o, y + Math.sin((u + 1) / 7 * TAU) * o], W); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return stuk ? (_wk = g) : (_wg = g);
}
// draad van 1 lang (wordt uitgerekt) met onderaan een knoop spinrag met een paar losse eindjes en dauwdruppels
function draadGeo() { if (_dr) return _dr; const vlak = (L) => { const P = [], C = []; for (const [p, k] of L) { const c = new THREE.Color(k); for (let i = 1; i < p.length - 1; i++) for (const v of [p[0], p[i], p[i + 1]]) { P.push(v[0], v[1], v[2] || 0); C.push(c.r, c.g, c.b); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; };
  const bar = (x, w, z) => [[x - w, 0, z], [x - w, -1, z], [x + w, -1, z], [x + w, 0, z]], rond = (x, y, rx, ry, z, s = 0) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * TAU, r = 1 + 0.07 * Math.sin(a * 5 + s); return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, z]; }), haal = (x0, y0, x1, y1, w, z) => { const L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L * w, ny = (x1 - x0) / L * w; return [[x0 - nx, y0 - ny, z], [x1, y1, z], [x0 + nx, y0 + ny, z]]; };
  const I = 0x1d1240, W = 0xffffff, L = 0xc9bcf2; _dr = vlak([[bar(0, 0.085, 0), I], [bar(0, 0.045, 0.02), W]]);
  _kn = vlak([[haal(-0.10, -0.25, -0.42, -0.80, 0.09, 0), I], [haal(0.10, -0.25, 0.34, -0.92, 0.09, 0), I], [haal(-0.10, -0.25, -0.38, -0.72, 0.045, 0.02), W], [haal(0.10, -0.25, 0.31, -0.84, 0.045, 0.02), W], [rond(0, 0, 0.36, 0.44, 0.03), I], [rond(0, 0, 0.29, 0.37, 0.05), W], [rond(0.08, -0.09, 0.19, 0.25, 0.06, 2), L], [rond(-0.02, 0.03, 0.17, 0.24, 0.07, 1), W], ...[0.16, 0, -0.16].map((y, i) => [[[-0.24, y - 0.04, 0.08], [0.02, y - 0.10 + 0.02 * i, 0.08], [0.24, y + 0.02, 0.08], [0.02, y - 0.055, 0.08]], 0x8f7fd6])]); return _dr; }
let _dr = null, _kn = null;
const HELP = {
  boembes() {   // bosbes-bom: lont als steeltje, kroonblaadjes, rode laarsjes
    const Y = 0.88, N = { lijf: [null, 0, 0, 0], eL: ['lijf', ...face(-0.22, Y + 0.12, 0.5)], eR: ['lijf', ...face(0.22, Y + 0.12, 0.5)], pL: ['eL', ...face(-0.22, Y + 0.12, 0.5)], pR: ['eR', ...face(0.22, Y + 0.12, 0.5)], mond: ['lijf', ...face(0, Y - 0.17, 0.62)], lont: ['lijf', 0, Y + 0.62, 0], vonk: ['lont', -0.22, Y + 1.13, 0], aL: ['lijf', ...face(-0.62, Y - 0.05, 0.05)], aR: ['lijf', ...face(0.62, Y - 0.05, 0.05)], fL: [null, 0, 0.42, 0.22], fR: [null, 0, 0.42, -0.22] }, B = Rig.bones(N);
    const g = geoOf('boembes', (b) => {
      const c = 0x4452ff; b.add(blobGeo((x, y, z) => [x * 0.7, Y + y * 0.66, z * 0.7], 28, 20), c, { g: 1, j: 0.55, c2: 0x5a1fd0, gy: [0.3, 1.3], gl: 0.1 });
      for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, x = Math.cos(a), z = Math.sin(a); b.add(new THREE.ConeGeometry(0.13, 0.36, 5), 0x8d7bff, { p: [x * 0.3, Y + 0.64, z * 0.3], r: [0, -a, -1.0], ro: 'YXZ', s: [1, 1, 0.5], g: 0.6, gl: 0.15 }); }
      b.tube(0xffe2a8, [[0, Y + 0.6, 0, 0.075], [-0.05, Y + 0.85, 0, 0.06], [-0.22, Y + 1.05, 0, 0.055]], { b: B.lont }); for (const [r, c2, gl] of [[0.2, 0xff7a1e, 0.9], [0.12, 0xfff3a0, 1.6]]) b.add(new THREE.OctahedronGeometry(r, 0), c2, { b: B.vonk, p: [-0.22, Y + 1.13, 0], gl }); b.add(new THREE.OctahedronGeometry(0.19, 0), 0xffd84a, { b: B.vonk, p: [-0.22, Y + 1.13, 0], r: [0.7, 0.5, 0.8], gl: 1.1 });
      for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.2, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], pr: 0.52 }); const f = N[s < 0 ? 'fR' : 'fL']; b.tube(0x5a1fd0, [[0, 0.5, f[3], 0.09], [0, 0.22, f[3], 0.08]], { b: B[s < 0 ? 'fR' : 'fL'], g: 0.5 }); b.ell(0xff4668, [0.09, 0.13, f[3]], [0.26, 0.14, 0.16], { b: B[s < 0 ? 'fR' : 'fL'], g: 1 }); b.add(new THREE.TorusGeometry(0.11, 0.045, 6, 14), 0xffffff, { b: B[s < 0 ? 'fR' : 'fL'], p: [0, 0.25, f[3]], r: [PI / 2, 0, 0], g: 0.4 });
        const a = N[s < 0 ? 'aL' : 'aR'], d = s < 0 ? -1 : 1; b.tube(0x5a1fd0, [[a[1], a[2], a[3], 0.07], [a[1] + 0.2 * d, a[2] - 0.05, a[3] + 0.1, 0.06]], { b: B[s < 0 ? 'aL' : 'aR'] }); b.ell(0xffffff, [a[1] + 0.28 * d, a[2] - 0.05, a[3] + 0.12], 0.115, { b: B[s < 0 ? 'aL' : 'aR'], g: 0.6 }); b.tube(0x1d1240, [[...face(s * 0.09, Y + 0.33, 0.68), 0.035], [...face(s * 0.32, Y + 0.42, 0.62), 0.045]], { div: 1 }); }
      const m = N.mond.slice(1); b.ell(0x3a0a3c, m, [0.19, 0.11, 0.08], { b: B.mond, r: [0, RY, 0] }); b.add(new THREE.BoxGeometry(0.26, 0.06, 0.05), 0xffffff, { b: B.mond, p: [m[0] + 0.04, m[1] + 0.05, m[2] + 0.05], r: [0, RY, 0], g: 0.8 });
    });
    const rig = new Rig(g, N);
    return rigActor(rig, { start: 'loop', r: 0.75, cy: 0.9, anim(n, dt, t, k, s) {
      const a = s.action, w = t * (a === 'tik' ? 34 : 23), q = Math.sin(w); n.lijf.y = 0.10 * Math.abs(q); n.lijf.rz = -0.14 + 0.06 * q; n.fL.rz = q * 1.05; n.fR.rz = -q * 1.05; n.fL.y = 0.1 * Math.max(0, Math.cos(w)); n.fR.y = 0.1 * Math.max(0, -Math.cos(w)); n.lont.rz = 0.16 * Math.sin(w - 0.7); const v = 0.85 + 0.35 * Math.sin(t * 31) * Math.sin(t * 17); n.vonk.sx = n.vonk.sy = n.vonk.sz = v * (a === 'tik' ? 1.7 : 1); n.vonk.rz = t * 9;
      n.aL.rz = -0.9 + 0.4 * q; n.aR.rz = 0.9 + 0.4 * q; n.mond.sy = 1; n.pL.x = n.pR.x = 0.02; rig.root.visible = true; let fl = 0, z = 1;
      if (a === 'tik') { const p = Math.pow(fr(k * (2.5 + k * 3)), 2); z = 1 + 0.16 * p + 0.06 * k; fl = p > 0.55 ? 0.55 : 0; n.eL.sy = n.eR.sy = n.eL.sx = n.eR.sx = 1.25; n.mond.sy = 2; }
      if (a === 'boem') { z = 1 + sst(0, 0.09, k) * 0.9; fl = 1; if (k > 0.09) rig.root.visible = false; }
      n.lijf.sx = n.lijf.sy = n.lijf.sz = z; rig.flash(fl);
    } });
  },
  raketslak() {   // slak met een raketschelp: een opgerolde rood-gele hoorn met koperen straalpijp, vinnen, zadelriem en een wapperende sjaal
    const N = { lijf: [null, 0, 0, 0], kop: ['lijf', 0.80, 0.40, 0], oL: ['kop', 1.14, 1.42, 0.18], oR: ['kop', 1.20, 1.42, -0.12], pL: ['oL', 1.30, 2.02, 0.30], pR: ['oR', 1.52, 1.94, -0.12], schelp: ['lijf', -0.2, 0.42, 0], vlam: ['schelp', -1.50, 0.90, 0], sjaal: ['kop', 0.80, 0.86, 0.34], punt: ['sjaal', 0.28, 0.94, 0.46], sjaalB: ['kop', 0.80, 0.82, 0.30], mond: ['kop', 1.42, 1.12, 0.30], staart: ['lijf', -0.95, 0.14, 0] }, B = Rig.bones(N);
    const g = geoH('raketslak', (b) => {
      const c = 0x25e6d2, d = 0x1f8a80, RO = 0xff4b4b, GE = 0xffcf2e, KO = 0xc89060;
      // voet: platte zool met golvende zoom, loopt taps uit in een staartje
      const zoom = (u, h) => 1 + 0.07 * Math.sin(u * 34 + 1) * Math.max(0, Math.sin(h)) ** 2;
      b.add(loftH([[-0.80, 0.16, 0, 0.15, 0.30], [-0.35, 0.20, 0, 0.19, 0.44], [0.25, 0.23, 0, 0.22, 0.46], [0.72, 0.32, 0, 0.31, 0.40], [1.00, 0.36, 0, 0.27, 0.31]], { seg: 16, div: 2, kap: [0.8, 1] }), c, { b: B.lijf, g: 0.8 }); b.add(loftH([[-0.62, 0.17, 0, 0.15, 0.33], [-1.05, 0.13, 0, 0.12, 0.22], [-1.45, 0.11, 0, 0.07, 0.12], [-1.78, 0.17, 0, 0.025, 0.03]], { seg: 14, div: 2 }), c, { b: B.staart, g: 0.6 });
      b.add(loftH([[-0.85, 0.05, 0, 0.05, 0.32], [-0.3, 0.05, 0, 0.055, 0.54], [0.35, 0.05, 0, 0.06, 0.57], [0.95, 0.06, 0, 0.06, 0.46], [1.28, 0.10, 0, 0.045, 0.20]], { seg: 14, div: 5, f: zoom }), d, { b: B.lijf, g: 0 });
      // hals en kop in één doorlopende lijn
      b.add(loftH([[0.86, 0.40, 0, 0.32, 0.38], [0.98, 0.70, 0, 0.27, 0.32], [1.04, 0.98, 0, 0.25, 0.30], [1.08, 1.20, 0, 0.29, 0.34], [1.18, 1.36, 0.0, 0.25, 0.29]], { seg: 16, div: 3, kap: [1, 0.8] }), c, { b: B.kop, g: 0.8 }); b.add(loftH([[0.98, 1.27, 0, 0.27, 0.32], [1.22, 1.25, 0.03, 0.29, 0.34], [1.46, 1.19, 0.08, 0.235, 0.27], [1.62, 1.17, 0.11, 0.17, 0.19]], { seg: 16, div: 2, kap: [0.8, 0.95] }), c, { b: B.kop, g: 0.8 });
      for (const [x, y, z, q] of [[0.96, 0.52, 0.36, 0.085], [1.13, 0.60, 0.30, 0.055], [0.30, 0.36, 0.44, 0.07], [0.06, 0.32, 0.45, 0.045]]) b.ell(0x2fa9c4, [x, y, z], [q, q * 0.8, 0.03], { ...LOS, b: x > 0.5 ? B.kop : B.lijf, r: [-0.2, x > 0.5 ? 0.35 : 0, 0], seg: [10, 5], gl: 0 });
      b.add(loftH([[1.22, 1.20, 0.46, 0.014], [1.33, 1.10, 0.46, 0.028], [1.50, 1.075, 0.42, 0.032], [1.67, 1.17, 0.36, 0.014]], { seg: 6, div: 3 }), 0x1a0b38, { ...LOS, b: B.mond, gl: 0 }); b.ell(0xff5cae, [1.17, 1.27, 0.40], [0.085, 0.060, 0.03], { ...LOS, b: B.kop, r: [0, 0.25, 0], gl: 0.4, seg: [12, 6] }); for (const x of [1.63, 1.71]) b.ell(0x1a0b38, [x, 1.30, 0.38], [0.014, 0.026, 0.014], { ...LOS, b: B.kop, gl: 0, seg: [6, 4] });
      // oogstelen met een koperen vliegbril
      for (const [o, p, z, dx, R] of [['oR', 'pR', -0.12, 0.30, 0.185], ['oL', 'pL', 0.18, 0.12, 0.225]]) { const [, x, y] = N[o], ex = x + dx, ey = N[p][2] - 0.02, ez = N[p][3], D = [0.62, 0.02, 0.78]; b.add(loftH([[x, y - 0.06, z * 0.8, 0.125], [x + dx * 0.25, y + 0.20, z * 1.0, 0.078], [ex - 0.05, ey - 0.16, ez - 0.02, 0.085], [ex - 0.02, ey, ez - 0.03, 0.15]], { seg: 11, div: 2 }), c, { b: B[o], g: 0.7 });
        oog(b, { p: [ex, ey, ez], r: R, dir: D, bw: B[o], bp: B[p], huid: c, lid: o === 'oL' ? 0.22 : 0.10, scheef: 0.18, pr: 0.48, kijk: [0.16, 0] }); const tr = new THREE.TorusGeometry(R * 1.10, 0.050, 7, 22); tr.rotateY(Math.atan2(D[0], D[2])); b.add(tr, KO, { b: B[o], p: [ex + 0.02, ey, ez + 0.035], g: 1 }); for (const q of [-1, 1]) b.ell(0x8a4a28, [ex + q * R * 1.02 * D[2], ey + 0.02, ez - q * R * 1.02 * D[0]], [0.045, 0.075, 0.06], { b: B[o], g: 0, seg: [8, 6] }); }
      // schelp: twee strengen die om elkaar heen tot een hoorn opgerold zijn
      const as = new THREE.CatmullRomCurve3([[-1.10, 0.92, 0], [-0.65, 0.98, 0], [-0.18, 1.05, 0], [0.22, 1.15, 0], [0.56, 1.32, 0]].map((v) => new THREE.Vector3(...v))), dikte = [0.34, 0.52, 0.575, 0.47, 0.25], wR = (u) => { const k = u * 4, i = Math.min(3, Math.floor(k)); return lerp(dikte[i], dikte[i + 1], (1 - Math.cos((k - i) * PI)) / 2); }, WN = 2.6;
      for (const st of [0, 1]) { const P = [], n = 28; for (let i = 0; i <= n; i++) { const u = i / n, a = u * WN * TAU + st * PI + 0.6, C = as.getPointAt(u), T = as.getTangentAt(u), r = wR(u), br = lerp(0.23, 0.155, u); P.push([C.x - T.y * Math.cos(a) * r * 0.60, C.y + T.x * Math.cos(a) * r * 0.60, Math.sin(a) * r * 0.60, r * 0.46, br]); } b.add(loftH(P, { seg: 8, div: 1, ref: [1, 0.25, 0], kap: [0.4, 0.6] }), st ? GE : RO, { b: B.schelp, g: 0.8 }); }
      b.add(loftH([[-1.10, 0.90, 0, 0.26], [-0.05, 1.05, 0, 0.42], [0.25, 1.16, 0, 0.33], [0.56, 1.32, 0, 0.20]], { seg: 10, div: 2 }), 0xa81c4c, { ...LOS, b: B.schelp, gl: 0 });
      { const p = as.getPointAt(1); b.add(loftH([[p.x - 0.04, p.y - 0.05, 0, 0.335], [p.x + 0.06, p.y + 0.04, 0, 0.330]], { seg: 14, div: 1, kap: [0.4, 0.4] }), KO, { b: B.schelp, g: 0.9 }); b.add(loftH([[p.x + 0.03, p.y + 0.02, 0, 0.285], [p.x + 0.17, p.y + 0.13, 0, 0.245], [p.x + 0.29, p.y + 0.26, 0, 0.135], [p.x + 0.36, p.y + 0.36, 0, 0.04]], { seg: 16, div: 2, kap: [0, 1] }), 0xfff0d8, { b: B.schelp, g: 0.9 }); }
      // vinnen: geklonken plaat, naar achteren gezwaaid
      const vinP = [[0.44, 0.36, 1], [0.14, 0.62], [-0.22, 0.98], [-0.60, 1.10, 1], [-0.52, 0.80], [-0.44, 0.52], [-0.30, 0.26, 1]]; for (const a of [-0.12, 1.85, -2.2]) { const f = plaat(vinP, 0.09, 0.022, 3); if (a > 1) f.scale(0.86, 0.70, 1); f.rotateX(a); b.add(f, 0x4a90ff, { b: B.schelp, p: [-0.86, 0.93, 0], g: 0.5 }); const r = plaat([[-0.06, 0.94, 1], [-0.22, 1.02], [-0.61, 1.12, 1], [-0.53, 0.82, 1], [-0.30, 0.84]], 0.105, 0.012, 3); if (a > 1) r.scale(0.86, 0.70, 1); r.rotateX(a); if (a > -1) b.add(r, 0xfff0d8, { ...LOS, b: B.schelp, p: [-0.86, 0.93, 0], gl: 0 }); }
      // koperen straalpijp met ring en roet
      const pijp = opp([[0.20, 0.16], [0.255, 0.10], [0.245, 0.0], [0.30, -0.13], [0.385, -0.27], [0.375, -0.31], [0.30, -0.29], [0.18, -0.12], [0, -0.10]], (p) => new THREE.Vector3(-1.24 + p.y * 1.1, 0.89 - p.x, p.z)); b.add(pijp.geo(18, 8, 0, 0.72), KO, { b: B.schelp, g: 1 }); b.add(pijp.geo(18, 3, 0.70, 1), 0x4a2a6e, { ...LOS, b: B.schelp, gl: 0 }); { const t = new THREE.TorusGeometry(0.392, 0.042, 6, 22); t.rotateY(PI / 2); b.add(t, 0xffcf2e, { b: B.schelp, p: [-1.555, 0.89, 0], g: 0.9 }); } for (const [y, z, l] of [[0.98, 0.33, 0.16], [0.80, 0.35, 0.11], [1.10, 0.25, 0.10]]) b.add(loftH([[-1.50, y, z + 0.04, 0.035], [-1.50 + l, y + 0.005, z - 0.045, 0.008]], { seg: 6, div: 1 }), 0x4a2a6e, { ...LOS, b: B.schelp, gl: 0 });
      // vlam: tongen die in punten uitwaaieren
      for (const [R, L, k, z, gl] of [[0.34, 1.55, 0xff9226, 0, 0.8], [0.235, 1.15, 0xffcf2e, 0.18, 1], [0.13, 0.72, 0xffffff, 0.30, 1.2]]) b.add(loftH([[-1.52, 0.89, z, R * 0.70], [-1.52 - L * 0.22, 0.89, z, R * 1.02], [-1.52 - L * 0.55, 0.885, z, R * 0.66], [-1.52 - L, 0.90, z, 0.015]], { seg: 12, div: 3, f: (u, h) => 1 + 0.13 * u * Math.sin(h * 5 + u * 5) }), k, { b: B.vlam, gl, g: 0, ...(z ? LOS : {}), ...(z ? { gl } : {}) });
      // zadel op een kleedje, met een riem om de schelp en een gesp
      b.add(loftH([[-0.52, 1.545, 0, 0.045, 0.30], [-0.10, 1.60, 0, 0.055, 0.40], [0.26, 1.60, 0, 0.045, 0.32]], { seg: 14, div: 3 }), 0x7a3cf0, { b: B.schelp, g: 0 }); b.add(loftH([[-0.52, 1.72, 0, 0.055, 0.17], [-0.40, 1.645, 0, 0.07, 0.24], [-0.10, 1.645, 0, 0.065, 0.27], [0.16, 1.68, 0, 0.055, 0.17], [0.27, 1.80, 0, 0.045, 0.07]], { seg: 14, div: 2 }), 0x8a4a28, { b: B.schelp, g: 0.7 });
      b.add(loftH([[-0.10, 1.60, 0.30, 0.080, 0.03], [-0.10, 1.40, 0.545, 0.080, 0.03], [-0.10, 1.06, 0.655, 0.080, 0.03], [-0.10, 0.70, 0.575, 0.080, 0.03], [-0.10, 0.40, 0.44, 0.080, 0.03]], { seg: 8, div: 3 }), 0x8a4a28, { b: B.schelp, j: DUN, g: 0.4 }); b.add(plaat([[-0.13, -0.10, 1], [0.13, -0.10, 1], [0.13, 0.10, 1], [-0.13, 0.10, 1]], 0.05, 0.02), GE, { b: B.schelp, p: [-0.10, 1.00, 0.685], j: DUN, g: 0.8 }); b.add(plaat([[-0.06, -0.04, 1], [0.06, -0.04, 1], [0.06, 0.04, 1], [-0.06, 0.04, 1]], 0.02, 0), 0x8a4a28, { ...LOS, b: B.schelp, p: [-0.10, 1.00, 0.72], gl: 0 });
      // sjaal: dikke kraag, knoop en twee slippen
      b.add(loftH([[0.74, 0.86, 0.10, 0.10], [0.86, 0.83, 0.33, 0.115], [1.10, 0.80, 0.37, 0.12], [1.32, 0.80, 0.16, 0.11], [1.33, 0.82, -0.16, 0.09]], { seg: 10, div: 3, ref: [0, 1, 0] }), RO, { b: B.kop, g: 0 }); b.ell(RO, [0.80, 0.85, 0.38], [0.11, 0.105, 0.09], { b: B.kop, r: [0, 0, 0.4], g: 0, seg: [11, 7] });
      b.add(loftH([[0.82, 0.86, 0.38, 0.05, 0.04], [0.55, 0.93, 0.47, 0.100, 0.035], [0.25, 0.94, 0.47, 0.115, 0.035]], { seg: 9, div: 2, kap: [0.5, 0.8] }), RO, { b: B.sjaal, j: DUN, g: 0 }); b.add(loftH([[0.32, 0.94, 0.47, 0.112, 0.035], [0.08, 0.89, 0.48, 0.120, 0.035], [-0.18, 0.93, 0.47, 0.13, 0.03]], { seg: 9, div: 2, kap: [0.5, 0.1] }), RO, { b: B.punt, j: DUN, g: 0 }); b.add(plaat([[-0.20, 0.79, 1], [-0.11, 0.80, 1], [-0.09, 1.06, 1], [-0.18, 1.07, 1]], 0.085, 0.005), 0xfff0d8, { ...LOS, b: B.punt, p: [0.03, 0, 0.47], gl: 0 });
      b.add(loftH([[0.82, 0.83, 0.36, 0.05, 0.04], [0.62, 0.74, 0.44, 0.085, 0.03], [0.42, 0.70, 0.46, 0.095, 0.025]], { seg: 8, div: 2, kap: [0.5, 0.2] }), 0xc22a3a, { b: B.sjaalB, j: DUN, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'idle', r: 1.0, cy: 0.95, anim(n, dt, t, k, s, q) {
      // span: q.q 0..1 = hoe ver hij is opgespannen. Hij trekt zijn lijf in, de schelp zwelt en trilt, de vlam groeit. los: alles schiet uit.
      const span = s.action === 'span', c = span ? clamp(q.q ?? 0.5, 0, 1) : 0, los = s.action === 'los' ? Math.exp(-k * 3) : 0, fly = s.action === 'vlieg' || los > 0, tr = c * c * (c >= 1 ? 1.5 : 1), sh = Math.sin(t * 91) * tr, sv = Math.sin(t * 113 + 1) * tr;
      // kruipen: eerst strekt de kop zich, dan trekt de schelp bij, dan de staart
      const f = fr(t * 1.5), rek = fly || span ? 0 : f < 0.45 ? sst(0, 0.45, f) : 1 - sst(0.45, 1, f), na = fly || span ? 0 : (() => { const g2 = fr(f - 0.20); return g2 < 0.45 ? sst(0, 0.45, g2) : 1 - sst(0.45, 1, g2); })(), w = Math.sin(t * (fly ? 20 : 5));
      n.lijf.sx = 1 + 0.07 * rek + 0.012 * w * (fly ? 1 : 0) - 0.20 * c + 0.45 * los; n.lijf.sy = 1 - 0.05 * rek + 0.10 * c - 0.18 * los; n.lijf.x = 0.03 * sh; n.staart.sx = 1 - 0.16 * na + 0.10 * rek; n.staart.rz = fly ? -0.10 + 0.10 * Math.sin(t * 15) : 0.05 * Math.sin(t * 3 - 1) - 0.12 * c;
      n.kop.rz = (fly ? -0.30 + 0.03 * w : -0.10 * rek + 0.05) + 0.10 * c; n.kop.x = 0.10 * c + 0.05 * rek; n.kop.y = 0.12 * c; n.kop.sx = n.kop.sy = 1 + 0.12 * c; const st = fly ? 0.62 : 0.20 * na - 0.10 * rek + 0.03 * Math.sin(t * 2.3); n.oL.rz = st - 0.15 * c + 0.1 * sh + (fly ? 0.05 * Math.sin(t * 13) : 0); n.oR.rz = st * 0.9 + 0.05 * Math.sin(t * 2.3 - 1.1) - 0.15 * c + 0.1 * sv;
      n.schelp.x = -0.10 * c - 0.03 * na; n.schelp.sx = (1 - 0.10 * c + 0.06 * sh) / (1 - 0.20 * c); n.schelp.sy = (1 + 0.50 * c + 0.06 * sv) / (1 + 0.10 * c); n.schelp.sz = 1 + 0.50 * c; n.schelp.y = 0.04 * sv; n.schelp.rz = (fly ? 0.02 * w : 0.045 * (na - 0.5)) + 0.05 * sh; n.schelp.rx = (fly ? 0.05 * Math.sin(t * 27) : 0) + 0.06 * sv;
      const tel = Math.floor(t * 18), v = fly ? (0.92 + 0.30 * hash(tel) + 0.08 * Math.sin(t * 60) + 1.4 * los) * back(clamp(k / 0.10, 0, 1)) : 0.15 + 0.05 * hash(tel) + c * (0.75 + 0.22 * Math.sin(t * 47)); n.vlam.sx = v; n.vlam.sy = n.vlam.sz = fly ? 0.92 + 0.5 * los + 0.14 * hash(tel + 3) : 0.4 + 0.6 * c; n.vlam.rz = fly ? 0.05 * (hash(tel + 7) - 0.5) : 0;
      const wa = t * (fly ? 17 : 4), kr = fly ? 0.20 : 0.10, hang = fly ? -0.12 : 0.62 - 0.5 * c; n.sjaal.rz = hang + kr * Math.sin(wa); n.punt.rz = (fly ? 0 : 0.18) + kr * 1.7 * Math.sin(wa - 1.1); n.sjaalB.rz = hang * 0.8 + kr * 1.2 * Math.sin(wa - 0.6);
      n.mond.sy = 1 + (fly ? 0.12 : 0) + 0.2 * c; n.mond.sx = 1 + 0.10 * c; n.oL.sx = n.oL.sy = n.oR.sx = n.oR.sy = 1 + 0.15 * c; const kn = fly || span ? 1 : knipper(t, 3.3); n.pL.sy = n.pR.sy = kn; n.pL.x = n.pR.x = 0.02;
    } });
  },
  worm() {   // reuzenregenworm met een leren zadel: elk lid is een eigen botje, het spel legt ze op het gegraven spoor
    const n = 14, R = [0.64, 0.73, 0.76, 0.76, 0.79, 0.80, 0.77, 0.70, 0.65, 0.60, 0.53, 0.45, 0.35, 0.24], N = {}; for (let i = 0; i < n; i++) N['s' + i] = [null, 0, 0, 0]; N.kaakB = ['s0', 0.22, 0.10, 0]; N.kaakO = ['s0', 0.22, -0.16, 0]; N.hoop = [null, -0.75, 0, 0]; N.oog = ['kaakB', 0.40, 0.36, 0.46]; const B = Rig.bones(N), A = 0xff8a6a, L = 0xffd0a8, IN = 0x1a0b38;
    const g = geoOf('worm', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      // leden: tonnetjes die in elkaar schuiven; lid 4-6 is het lichte, gezwollen zadel dat elke regenworm heeft
      let lid2; for (let i = 0; i < n; i++) { const r = R[i], k = B['s' + i], za = i > 3 && i < 7, na = R[Math.min(n - 1, i + 1)], staart = i === n - 1;
        const v = staart ? vlees([[-0.42, 0, 0, 0.07], [-0.1, 0, 0, r * 0.9], [0.30, 0, 0, r]], { seg: 14, n: 4, k0: 0.8, k1: 0.3 }) : vlees([[-0.33, 0, 0, na * 0.94], [-0.10, 0, 0, (r + na) / 2 * 1.02], [0.12, 0, 0, r], [0.33, 0, 0, r * 0.93]], { seg: 22, n: 4, k0: 0.45, k1: 0.45 }); if (i === 2) lid2 = v;
        b.add(v, za ? L : A, { b: k, g: za ? 0.65 : 0.3 }); if (i > 0 && i !== 2 && !staart) { const e = hash(i * 3) * 0.1, o = za ? 0.5 : 1; ink(streep([v], [[-0.10, r * (0.90 - e), 0.008], [-0.03, r * 0.55, 0.026 * o + 0.010], [0.0, r * 0.05, 0.028 * o + 0.008], [-0.04, -r * (0.48 + e), 0.006]], { sch: 1 }), k, za ? L : A); } }
      // kop: neuslob die over de onderlip hangt, zachte bek met een paar stompe tandjes
      const kop = vlees([[-0.33, 0, 0, 0.66], [0.02, 0.01, 0, 0.64], [0.32, 0.0, 0, 0.50], [0.52, -0.04, 0, 0.34]], { seg: 20, n: 7, k0: 0.4, k1: 0.5 }); b.add(kop, A, { b: B.s0, g: 0.3 }); ink(streep([kop], [[-0.17, 0.56, 0.008], [-0.10, 0.28, 0.030], [-0.09, -0.08, 0.028], [-0.14, -0.40, 0.006]], { sch: 1 }), B.s0, A);
      b.add(zet(bol(20, 6), [0.62, -0.09, 0.10], [0.27, 0.27, 0.34]), 0x4a2a6e, { b: B.s0, g: 0 }); b.add(vlees([[0.42, -0.24, 0.24, 0.09, 0.16], [0.66, -0.20, 0.26, 0.085, 0.15], [0.84, -0.17, 0.24, 0.05, 0.10]], { seg: 10, n: 4 }), 0xff5cae, { b: B.kaakO, g: 0 });
      const lob = vlees([[0.04, 0.20, 0, 0.42, 0.50], [0.38, 0.26, 0.02, 0.33, 0.46], [0.68, 0.25, 0.04, 0.27, 0.42], [0.88, 0.17, 0.05, 0.22, 0.32]], { seg: 20, n: 10 }), lip = vlees([[0.06, -0.26, 0, 0.32, 0.44], [0.40, -0.36, 0.02, 0.20, 0.40], [0.68, -0.37, 0.04, 0.16, 0.34], [0.82, -0.31, 0.05, 0.13, 0.24]], { seg: 16, n: 8 }); b.add(lob, A, { b: B.kaakB, g: 0.65 }); b.add(lip, A, { b: B.kaakO, g: 0.2 });
      for (const [x, y, z, k, u] of [[0.70, 0.02, 0.36, 'kaakB', -1], [0.855, 0.00, 0.28, 'kaakB', -1]]) b.add(vlees([[x, y - 0.02 * u, z, 0.062, 0.04], [x + 0.004, y + 0.03 * u, z, 0.062, 0.035], [x + 0.006, y + 0.055 * u, z, 0.050, 0.03]], { seg: 8, n: 3 }), 0xfff0d8, { b: B[k], g: 0.2 });
      ink(streep([lob], [[0.62, 0.42, 0.004], [0.69, 0.33, 0.017], [0.69, 0.20, 0.005]], { sch: 1 }), B.kaakB, A);
      // levendig kraaloog onder een luie plooi
      const oog = zet(bol(22, 7), [0.40, 0.36, 0.44], [0.158, 0.168, 0.10]); b.add(zet(bol(22, 6), [0.39, 0.375, 0.40], [0.215, 0.215, 0.10]), L, { b: B.kaakB, g: 0 }); b.add(oog, IN, { b: B.oog, g: 0 }); ink(druk([oog], [[0.32, 0.30], [0.36, 0.262], [0.43, 0.255], [0.49, 0.29], [0.50, 0.335], [0.43, 0.305]], { d: 0.02 }), B.oog, 0xc89060, 0.6); ink(druk([oog], vlekje(0.355, 0.435, 0.048, 0.042, 0.4, 2, 7), { d: 0.02 }), B.oog, 0xffffff, 1); ink(druk([oog], vlekje(0.455, 0.385, 0.018, 0.018, 0, 1, 6), { d: 0.02 }), B.oog, 0xffffff, 1);
      ink(streep(null, [[0.19, 0.50, 0.006], [0.30, 0.592, 0.021], [0.44, 0.60, 0.024], [0.585, 0.53, 0.007]], { z: 0.55 }), B.kaakB);
      // leren zadel: hoge boog achter, knop voor, flap met stiksel, singel met gesp
      const Z = R[2], flap = vlees([[-0.02, Z + 0.10, 0.30, 0.31, 0.05], [-0.03, Z * 0.72, 0.58, 0.33, 0.05], [-0.03, Z * 0.40, 0.74, 0.25, 0.045]], { seg: 14, n: 6 });
      b.add(vlees([[-0.02, Z * 0.30, 0.74, 0.060, 0.03], [-0.03, -Z * 0.15, 0.80, 0.060, 0.03], [-0.03, -Z * 0.62, 0.62, 0.060, 0.03], [-0.02, -Z * 0.98, 0.2, 0.060, 0.04]], { seg: 8, n: 7 }), 0x8a4a28, { b: B.s2, g: 0 });
      b.add(flap, 0x8a4a28, { b: B.s2, g: 0.2 }); ink(streep([flap], [[0.23, Z * 0.80, 0.008], [0.17, Z * 0.42, 0.012], [-0.03, Z * 0.26, 0.013], [-0.23, Z * 0.42, 0.012], [-0.29, Z * 0.76, 0.006]]), B.s2, 0xc89060);
      b.add(vlees([[-0.50, Z + 0.21, 0, 0.10, 0.24], [-0.38, Z + 0.12, 0, 0.13, 0.33], [-0.12, Z + 0.05, 0, 0.16, 0.37], [0.18, Z + 0.06, 0, 0.15, 0.33], [0.40, Z + 0.17, 0, 0.10, 0.18], [0.46, Z + 0.29, 0, 0.085, 0.10]], { seg: 16, n: 14 }), 0x8a4a28, { b: B.s2, g: 0.65 });
      { const gx = -0.03, gy = -0.12, gz = 0.85; b.add(blad([[gx - 0.10, gy - 0.085], [gx + 0.10, gy - 0.085], [gx + 0.10, gy + 0.085], [gx - 0.10, gy + 0.085]], 0.04, gz, 2), 0xffcf2e, { b: B.s2, g: 0.3 }); ink(druk(null || [zet(bol(8, 4), [gx, gy, gz - 0.2], [0.2, 0.2, 0.225])], [[gx - 0.05, gy - 0.04], [gx + 0.05, gy - 0.04], [gx + 0.05, gy + 0.04], [gx - 0.05, gy + 0.04]], { hoek: 1, r: 1, d: 0.025 }), B.s2, 0x4a2a6e); }
      // omgewoelde aarde om het gat waar hij uit steekt
      const wal = (z, h, P, s) => { const v = vlees(P.map(([x, y, r]) => [x, y + h, z, r, r * 1.1]), { seg: s, n: 20 }), Q = v.attributes.position; for (let i = 0; i < Q.count; i++) { const x = Q.getX(i), y = Q.getY(i); Q.setY(i, y + 0.055 * Math.sin(x * 7 + z) * (y > 0 ? 1 : 0.2) + 0.022 * Math.sin(x * 15)); } return v; };
      b.add(wal(-0.35, 0.10, [[-1.75, 0, 0.16], [-1.35, 0.10, 0.28], [-0.70, 0.14, 0.34], [-0.1, 0.08, 0.27], [0.28, 0, 0.14]], 9), 0x8a4a28, { b: B.hoop, g: 0 });
      const voor = wal(0.72, 0.03, [[-1.98, -0.02, 0.14], [-1.62, 0.12, 0.33], [-1.10, 0.20, 0.44], [-0.45, 0.15, 0.42], [0.05, 0.10, 0.34], [0.46, 0.0, 0.15]], 16); b.add(voor, 0x8a4a28, { b: B.hoop, g: 0 });
      for (const [x, y, w] of [[-1.22, 0.30, 0.26], [-0.42, 0.24, 0.24]]) ink(streep([voor], [[x - w, y - 0.10, 0.006], [x - w * 0.2, y - 0.02, 0.024], [x + w, y - 0.16, 0.005]], { sch: 1 }), B.hoop, 0x8a4a28);
      for (const [x, y, z, r, q] of [[-1.62, 0.32, 0.55, 0.17, 1], [-0.12, 0.33, 0.6, 0.20, 2], [0.62, -0.02, 0.7, 0.13, 3], [-2.12, 0.02, 0.6, 0.11, 4], [-0.72, 0.03, 1.12, 0.15, 5]]) b.add(zet(blobGeo((u, v, w) => 1 + 0.16 * Math.sin(u * 5 + q) + 0.13 * Math.sin(v * 6 + q * 2), 10, 7), [x, y, z], [r * 1.2, r * 0.85, r]), 0x8a4a28, { b: B.hoop, g: 0 });
    });
    const K = new THREE.CatmullRomCurve3([[1.25, 2.02], [0.62, 2.46], [-0.10, 2.42], [-0.62, 1.86], [-0.78, 1.05], [-0.78, 0.2], [-0.78, -0.9]].map(([x, y]) => new THREE.Vector3(x, y, 0))), p = new THREE.Vector3(), q0 = new THREE.Vector3(), KL = K.getLength();
    return rigActor(new Rig(g, N), { start: 'gat', r: 1.4, cy: 1.8, anim(m, dt, t, k, s, q) {
      const graaf = s.action === 'graaf', hap = Math.max(0, 1 - (t - (s.hapT ?? -9)) * 6), hz = graaf ? 0.001 : 1; m.hoop.sx = m.hoop.sy = m.hoop.sz = hz;
      // kijkt rond in houdingen: even hier, even daar, met een snelle draai ertussen; de rest van het lijf volgt later
      const c = t / 1.7, w0 = Math.floor(c), gl = sst(0, 0.22, fr(c)), hier = lerp(hash(w0 * 1.7), hash((w0 + 1) * 1.7), gl) - 0.5, smak = Math.max(0, Math.sin(t * 9)) * (hash(w0 * 2.3) > 0.55 ? 1 : 0), open = graaf ? 0.10 + 0.10 * Math.sin(t * 22) + 0.32 * hap : 0.05 + 0.03 * Math.sin(t * 2.4) + 0.16 * smak; m.kaakB.rz = open * 0.8; m.kaakO.rz = -open * 1.2;
      const kn = fr(t / 2.7); m.oog.sy = kn > 0.95 || hap > 0.5 ? 0.12 : graaf ? 0.82 : 1; m.oog.sx = kn > 0.95 ? 1.1 : 1;
      for (let i = 0; i < n; i++) { const o = m['s' + i]; if (graaf) { const w = q.leden && q.leden[i]; if (w) { o.x = w[0]; o.y = w[1]; o.rz = w[2]; } const f = 1 + 0.075 * Math.sin(t * 20 - i * 1.1) * (i ? 1 : 0.4); o.sx = 1 / f; o.sy = o.sz = f; continue; }
        const u = Math.min(1, i * 0.46 / KL); K.getPointAt(u, p); K.getTangentAt(u, q0); const f = (1 - u) ** 1.3, z = 0.42 * hier * f + 0.06 * Math.sin(t * 2.1 - i * 0.25) * f, bult = 1 + 0.045 * Math.max(0, Math.sin(t * 3.0 - i * 0.55)) ** 2; o.x = p.x + z; o.y = p.y + (0.10 * Math.sin(t * 2.6 - i * 0.3) - 0.20 * hier) * f; o.rz = Math.atan2(-q0.y, -q0.x) - 0.28 * hier * f; const v = i * 0.46 > KL ? 0.001 : 1; o.sx = v; o.sy = o.sz = v * bult; }
    } });
  },
  kikker() {   // Bullfrog: blauwe pijlgifkikker met gespierde dijen en hechtschijfjes aan zijn tenen; hurkt bij de landing en strekt zich helemaal uit in de sprong
    const HE = [-0.62, 0.72], KN = [0.12, 1.02], EN = [-0.86, 0.30], SC = [0.62, 0.70], N = { lijf: [null, 0, 0.7, 0], keel: ['lijf', 0.74, 0.66, 0], lid: ['lijf', 0.78, 1.45, 0], armN: ['lijf', ...SC, 0.42], armV: ['lijf', ...SC, -0.42], handN: ['armN', 0.74, 0.14, 0.6], handV: ['armV', 0.74, 0.14, -0.6] }; for (const q of ['N', 'V']) { const z = q === 'N' ? 0.52 : -0.52; N['d' + q] = ['lijf', ...HE, z]; N['s' + q] = ['d' + q, ...KN, z * 1.25]; N['v' + q] = ['s' + q, ...EN, z * 1.2]; N['t' + q] = ['v' + q, -0.28, 0.10, z * 1.2]; } const B = Rig.bones(N), BL = 0x2f86f0, DB = 0x2a4fc0, ZW = 0x1a0b38, GE = 0xffcf2e;
    const g = geoOf('kikker', (b) => {
      // lijf in één lijn van stuit tot snuit; de gele buik is hetzelfde vlees, met een scherpe kleurgrens
      const L = [[-0.88, 0.62, 0, 0.27, 0.34], [-0.52, 0.80, 0, 0.47, 0.52], [-0.05, 0.93, 0, 0.51, 0.62], [0.40, 0.99, 0, 0.42, 0.60], [0.80, 1.00, 0, 0.30, 0.52], [1.08, 0.98, 0, 0.17, 0.32]], rug = vlees(L, { seg: 20, n: 16, t0: -0.31, t1: 0.31 }), buik = vlees(L, { seg: 10, n: 16, t0: 0.31, t1: 0.69 }), lijf = [rug, buik];
      b.add(rug, BL, { g: 0.5 }); b.add(buik, GE, { g: 0.2 });
      b.add(vlees([[0.24, 0.66, 0, 0.12, 0.34], [0.62, 0.66, 0, 0.27, 0.46], [0.98, 0.78, 0, 0.16, 0.34]], { seg: 16, n: 7 }), GE, { b: B.keel, g: 0.2 });
      const ink = (g2, k = 0, c = ZW) => b.add(g2, c, { b: k, g: 0 });
      // elke pijlgifkikker heeft zijn eigen vlekken: een paar grote, wat kleine
      for (const [x, y, rx, ry, a, z] of [[-0.62, 1.00, 0.19, 0.12, 0.7, 1], [-0.16, 1.17, 0.26, 0.13, 0.12, 2.2], [0.33, 1.20, 0.13, 0.10, 0.2, 3.1], [0.12, 0.92, 0.17, 0.10, 0.5, 4], [-0.30, 0.90, 0.09, 0.07, 0.2, 5.4], [0.43, 0.96, 0.055, 0.05, 0, 6]]) ink(druk(lijf, vlekje(x, y, rx, ry, a, z)));
      // bek met een kalme krul, neusgat, trommelvlies achter het oog
      ink(streep(lijf, [[1.235, 1.00, 0.010], [1.08, 0.90, 0.020], [0.84, 0.855, 0.022], [0.62, 0.90, 0.017], [0.55, 0.965, 0.007]])); ink(druk(lijf, vlekje(1.17, 1.075, 0.026, 0.017, 0.5, 1)));
      // ogen: hoog op de kop, gouden iris met liggende pupil, zwaar bovenlid
      for (const z of [-0.36, 0.36]) {
        const v = z > 0, kas = zet(bol(26, 9), [0.74, 1.38, z], [0.27, 0.255, 0.22]), iris = zet(bol(24, 8), [0.785, 1.405, z + 0.10], [0.212, 0.212, 0.16]); b.add(kas, BL, { g: 0.4 }); b.add(iris, 0xffcf2e, { g: 0.2 });
        ink(druk([iris], [[0.655, 1.42], [0.73, 1.462], [0.83, 1.468], [0.935, 1.425], [0.85, 1.372], [0.74, 1.368]].map(([x, y]) => [x, y - 0.005]), { d: 0.02 })); b.add(druk([iris], vlekje(0.722, 1.497, 0.040, 0.032, 0.5, 1, 7), { d: 0.034 }), 0xffffff, { gl: 1 });
        if (v) ink(streep([iris, kas], [[0.555, 1.45, 0.005], [0.63, 1.575, 0.017], [0.78, 1.635, 0.023], [0.93, 1.575, 0.017], [1.005, 1.45, 0.005]], { d: 0.03 })); if (v) ink(streep(lijf.concat([kas]), [[0.60, 1.20, 0.004], [0.72, 1.150, 0.011], [0.86, 1.155, 0.004]]), 0, DB);
        b.add(zet(bol(22, 7), [0.782, 1.413, z + 0.115], [0.224, 0.222, 0.175]), BL, { b: B.lid, g: 0.4 });
      }
      for (const q of ['N', 'V']) {
        const v = q === 'N', S = v ? 1 : -1, z = 0.52 * S, z2 = z * 1.25, z3 = z * 1.2, za = 0.42 * S, D = B['d' + q], K = B['s' + q], V = B['v' + q], T = B['t' + q], A = B['arm' + q], H = B['hand' + q];
        // dij: dikke spier die in de heup verdwijnt; kuit met een bult vlak onder de knie; lange voetwortel
        const dij = vlees([[HE[0] - 0.02, HE[1] + 0.02, z * 0.82, 0.29, 0.20], [-0.36, 0.95, z * 1.12, 0.285, 0.23], [-0.08, 1.04, z * 1.22, 0.215, 0.19], [KN[0], KN[1], z2, 0.135, 0.14]], { seg: v ? 14 : 10, n: v ? 9 : 6 }), kuit = vlees([[KN[0], KN[1], z2, 0.135], [-0.10, 0.90, z2, 0.165], [-0.48, 0.61, z2, 0.118], [EN[0], EN[1], z3, 0.092]], { seg: v ? 12 : 9, n: v ? 8 : 5 });
        b.add(dij, BL, { b: D, g: 0.4 }); b.add(kuit, BL, { b: K, g: 0.4 }); b.add(vlees([[EN[0], EN[1], z3, 0.095], [-0.66, 0.15, z3, 0.10], [-0.28, 0.10, z3, 0.075]], { seg: 10, n: 6 }), BL, { b: V, g: 0.2 });
        for (const [x, y, e] of [[0.10, 0.17, -0.17], [0.40, 0.135, -0.05], [0.34, 0.045, 0.08], [0.10, -0.01, 0.16]]) { b.add(vlees([[-0.34, 0.10, z3, 0.055], [-0.10 + x * 0.35, (y + 0.10) / 2 + 0.035, z3 + e * 0.6, 0.036], [x, y, z3 + e, 0.030]], { seg: 6, n: 3, k0: 0, k1: 0 }), BL, { b: T, g: 0 }); b.add(zet(bol(12, 5), [x + 0.045, y - 0.008, z3 + e], [0.078, 0.060, 0.06]), DB, { b: T, g: 0 }); }
        if (v) { ink(druk([dij], vlekje(-0.36, 1.03, 0.17, 0.085, 0.34, 2)), D); ink(druk([dij], vlekje(-0.05, 1.05, 0.065, 0.05, 0, 3)), D); ink(druk([kuit], vlekje(-0.22, 0.83, 0.085, 0.05, 0.75, 1)), K); ink(druk([kuit], vlekje(-0.52, 0.58, 0.060, 0.042, 0.75, 4)), K); }
        // voorpoot: korte bovenarm, elleboog naar achteren, spreidvingers
        const arm = vlees([[SC[0], SC[1] + 0.04, za, 0.17, 0.15], [0.50, 0.42, za * 1.3, 0.125], [0.58, 0.25, za * 1.42, 0.098], [0.74, 0.13, za * 1.42, 0.075]], { seg: v ? 11 : 8, n: v ? 8 : 6 }); b.add(arm, BL, { b: A, g: 0.3 }); if (v) ink(druk([arm], vlekje(0.525, 0.46, 0.05, 0.065, 0.2, 2)), A);
        for (const [x, y, e] of [[1.03, 0.105, -0.09], [1.02, 0.02, 0.05], [0.84, -0.02, 0.10]]) { b.add(vlees([[0.70, 0.13, za * 1.42, 0.058], [(x + 0.72) / 2, (y + 0.13) / 2 + 0.03, za * 1.42 + e * 0.6, 0.036], [x, y, za * 1.42 + e, 0.028]], { seg: 6, n: 3, k0: 0, k1: 0 }), BL, { b: H, g: 0 }); b.add(zet(bol(12, 5), [x + 0.03, y - 0.008, za * 1.42 + e], [0.068, 0.053, 0.05]), DB, { b: H, g: 0 }); }
      }
      // leren zadeldekje dat over de rug hangt
      b.add(vlees([[-0.50, 1.27, 0, 0.055, 0.20], [-0.20, 1.40, 0, 0.075, 0.36], [0.10, 1.44, 0, 0.075, 0.38], [0.36, 1.44, 0, 0.085, 0.24]], { seg: 14, n: 8 }), 0x8a4a28, { g: 0.2 });
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.3, cy: 1.0, anim(m, dt, t, k, s, q) {
      // los in het veld: duiken → afzet → zweven met slepende poten → landen → even uitblazen
      const rit = s.action === 'spring', P = 0.80, f = fr(t / P); let u, hop = 0, pers = 0, rz = 0;
      if (rit) { u = q.strek || 0; pers = q.hurk || 0; m.lijf.y = -0.16 * pers; } else { const h = clamp((f - 0.30) / 0.52, 0, 1); hop = 4 * h * (1 - h); u = h > 0 && h < 1 ? 0.92 * sst(0, 0.16, h) * (1 - sst(0.42, 0.86, h)) : 0; pers = 0.9 * sst(0.10, 0.27, f) * (1 - sst(0.29, 0.34, f)) + 0.75 * sst(0.80, 0.85, f) * (1 - sst(0.87, 1, f)); rz = h > 0 && h < 1 ? lerp(0.34, -0.20, sst(0.15, 0.85, h)) : 0; m.lijf.y = 0.75 * hop - 0.15 * pers; m.lijf.rz = rz; }
      s.u = damp(s.u || 0, u, 26, dt); s.w = damp(s.w || 0, s.u, 13, dt); const v = s.u, na = s.w, adem = 0.012 * Math.sin(t * 3.1) * (1 - v); m.lijf.sx = 1 + 0.10 * v + 0.09 * pers; m.lijf.sy = 1 - 0.07 * v - 0.20 * pers + adem;
      for (const z of ['N', 'V']) { const e = z === 'N' ? 1 : 0.92; m['d' + z].rz = (-2.75 * v + 0.10 * pers) * e; m['s' + z].rz = (2.62 * v - 0.12 * pers) * e; m['v' + z].rz = -1.95 * v * e + 0.02 * pers; m['t' + z].rz = -0.55 * na * e + 0.75 * (na - v); m['arm' + z].rz = -1.35 * lerp(v, na, 0.4) * e - 0.12 * pers; m['hand' + z].rz = 0.30 * v - 0.9 * (v - na); }
      const pomp = Math.max(0, Math.sin(t * 7)) * (0.5 + 0.5 * Math.sin(t * 1.3)), kf = 1 + (rit ? 0.32 * pers + 0.05 * pomp * (1 - v) : 0.13 * pomp * (1 - v) + 0.18 * pers); m.keel.sx = 1 + (kf - 1) * 0.5; m.keel.sy = m.keel.sz = kf;
      // knipperen; bij een harde afzet knijpt hij zijn ogen even half dicht
      const kn = fr(t / 3.3), dicht = Math.max(kn > 0.955 ? 1 : 0, pers > 0.6 ? 0.55 : 0), l = Math.max(0.001, dicht); m.lid.sy = dicht ? l : 0.001; m.lid.sx = m.lid.sz = dicht ? 1 : 0.001; m.lid.y = dicht && dicht < 1 ? 0.10 : 0;
    } });
  },
  wolk() {   // slaapwolk onder een lange slaapmuts: trampoline in de lucht
    const N = { lijf: [null, 0, 0.5, 0], wL: ['lijf', -1.2, 0.5, 0], wR: ['lijf', 1.45, 0.45, 0], muts: ['lijf', 0.74, 1.40, 0], punt: ['muts', 1.34, 1.90, 0], kwast: ['punt', 1.92, 1.62, 0], ogen: ['lijf', 0.22, 0.74, 1.1], wakker: ['lijf', 0.22, 0.78, 1.1], mond: ['lijf', 0.27, 0.44, 1.1] }, B = Rig.bones(N), WI = 0xffffff, IN = 0x1a0b38;
    const g = geoOf('wolk', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl }), bult = (k, x, y, z, rx, ry, rz) => { const q = zet(bol(28, 5), [x, y, z], [rx, ry, rz]); b.add(q, WI, { b: B[k], g: 0 }); return q; };
      // eigen omtrek: hoge kruin links van het midden, lange lage flank rechts, sliert die achteraan wegkrult, vlakke onderkant
      const L = [bult('lijf', -0.92, 0.72, -0.05, 0.80, 0.66, 0.6), bult('lijf', 0.02, 0.98, -0.1, 0.92, 0.78, 0.66), bult('lijf', 1.02, 0.78, -0.05, 0.78, 0.62, 0.6), bult('lijf', 0.20, 0.44, 0.30, 1.18, 0.58, 0.78), bult('lijf', -0.85, 0.28, 0.24, 0.70, 0.42, 0.6), bult('lijf', 1.18, 0.27, 0.24, 0.66, 0.38, 0.58)], l = bult('wL', -1.66, 0.42, 0, 0.60, 0.48, 0.5), r = bult('wR', 1.86, 0.36, 0, 0.56, 0.42, 0.5);
      b.add(vlees([[-1.60, 0.24, 0, 0.26, 0.24], [-2.10, 0.12, 0, 0.17, 0.2], [-2.46, 0.20, 0, 0.115, 0.14], [-2.58, 0.40, 0, 0.075, 0.09], [-2.42, 0.48, 0, 0.018, 0.03]], { seg: 9, n: 11, k0: 0 }), WI, { b: B.wL, g: 0 });
      // drie wolkkrullen in de schaduwkleur, verder niets
      const krul = (G, k, x, y, R, z) => { const P = []; for (let i = 0; i < 8; i++) { const u = i / 7, a = 2.5 - u * 4.6 * z, q = R * (1 - 0.72 * u); P.push([x + (z > 0 ? 1 : -1) * Math.cos(a) * q, y + Math.sin(a) * q * 0.85, 0.008 + 0.034 * Math.sin(u * PI)]); } ink(streep(G, P, { sch: 1, m: 2 }), k, WI); }; krul([L[0]], B.lijf, -0.98, 0.98, 0.25, 1); krul([r], B.wR, 1.92, 0.42, 0.20, 1); krul([l], B.wL, -1.70, 0.48, 0.19, 1);
      // slapend gezicht: zware wimpers, blosjes, een mondje dat ademt
      const F = [zet(new THREE.PlaneGeometry(4, 3), [0.2, 0.7, 1.12])]; for (const [x, s, w] of [[-0.21, -1, 0.21], [0.64, 1, 0.20]]) { ink(streep(F, [[x - w, 0.815, 0.010], [x - w * 0.55, 0.715, 0.036], [x + w * 0.1, 0.675, 0.043], [x + w * 0.65, 0.715, 0.036], [x + w, 0.80, 0.010]], { d: 0.03 }), B.ogen); for (const u of [0, 0.42]) { const h = x + s * w * (0.62 + u), y = 0.722 + u * 0.13; ink(streep(F, [[h, y, 0.020], [h + s * 0.06, y - 0.05, 0.013], [h + s * 0.12, y - 0.062, 0.003]], { d: 0.034, m: 3 }), B.ogen); } if (s < 0) ink(streep(F, [[x - s * 0.16, 1.07, 0.006], [x, 1.105, 0.024], [x + s * 0.17, 1.045, 0.005]], { d: 0.03 }), B.ogen);
        ink(druk(F, vlekje(x + s * 0.30, 0.535, 0.135, 0.068, 0, 2), { d: 0.020 }), B.lijf, 0xff8a6a, 0.3); ink(druk(F, vlekje(x, 0.80, 0.180, 0.212, 0, 0, 9), { d: 0.06, m: 3, r: 2 }), B.wakker); ink(druk(F, vlekje(x, 0.80, 0.142, 0.174, 0, 0, 9), { d: 0.085, m: 3, r: 2 }), B.wakker, 0xffffff, 0.6); ink(druk(F, vlekje(x, 0.79, 0.070, 0.085, 0, 0, 8), { d: 0.11, m: 2, r: 1 }), B.wakker); }
      ink(druk(F, vlekje(0.27, 0.44, 0.115, 0.095, 0, 3), { d: 0.030 }), B.mond, 0x8a2f52); ink(druk(F, [[0.19, 0.405], [0.27, 0.435], [0.35, 0.405], [0.31, 0.360], [0.23, 0.360]], { d: 0.042 }), B.mond, 0xff5cae);
      // slaapmuts: gevouwen rand, gestreepte zak die omvalt, kwast die blijft bungelen
      const M = [[0.70, 1.36, 0, 0.500, 0.46], [0.90, 1.66, 0, 0.415, 0.38], [1.16, 1.86, 0, 0.300, 0.28], [1.42, 1.90, 0, 0.225, 0.21]], K = [[1.24, 1.89, 0, 0.268, 0.25], [1.52, 1.90, 0, 0.198, 0.19], [1.76, 1.79, 0, 0.130, 0.13], [1.92, 1.60, 0, 0.065, 0.07]], q = { seg: 14, n: 9, k0: 0, k1: 0.8 };
      b.add(vlees(M, { ...q, tot: 0.40 }), 0x4a90ff, { b: B.muts, g: 0.2 }); b.add(vlees(M, { ...q, van: 0.40, tot: 0.62 }), 0xfff0d8, { b: B.muts, g: 0 }); b.add(vlees(M, { ...q, van: 0.62 }), 0x4a90ff, { b: B.muts, g: 0 }); b.add(vlees(K, { ...q, tot: 0.38 }), 0x4a90ff, { b: B.punt, g: 0 }); b.add(vlees(K, { ...q, van: 0.38, tot: 0.64 }), 0xfff0d8, { b: B.punt, g: 0 }); b.add(vlees(K, { ...q, van: 0.64 }), 0x4a90ff, { b: B.punt, g: 0 });
      const zak = [vlees(M, q)]; ink(streep(zak, [[1.16, 1.60, 0.005], [1.02, 1.62, 0.020], [0.92, 1.52, 0.005]], { sch: 1 }), B.muts, 0x4a90ff);
      const rand = vlees([[0.24, 1.56, 0.30, 0.10, 0.16], [0.42, 1.40, 0.62, 0.145, 0.17], [0.74, 1.26, 0.78, 0.155, 0.17], [1.06, 1.18, 0.66, 0.140, 0.17], [1.22, 1.17, 0.34, 0.10, 0.14]], { seg: 10, n: 10 }); b.add(rand, 0xfff0d8, { b: B.muts, g: 0 }); ink(streep([rand], [[0.52, 1.42, 0.005], [0.56, 1.34, 0.018], [0.55, 1.25, 0.005]], { sch: 1 }), B.muts, 0xfff0d8); ink(streep([rand], [[0.94, 1.30, 0.005], [0.95, 1.22, 0.018], [0.92, 1.13, 0.005]], { sch: 1 }), B.muts, 0xfff0d8);
      const kw = blobGeo((x, y, z) => { const a = Math.atan2(y, x), s = 1 + 0.10 * Math.abs(Math.sin(a * 4.5 + 1)) * (1 - z * z); return [x * s, y * s, z]; }, 18, 8); b.add(zet(kw, [1.95, 1.44, 0.02], [0.205, 0.215, 0.19]), 0xffcf2e, { b: B.kwast, g: 0.3 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.6, cy: 0.7, anim(n, dt, t, k, s) {
      // ademen: langzaam vollopen, sneller leeg. boing: indeuken → opveren → uittrillen; flanken en muts komen er laat achteraan
      const bo = s.action === 'boing', v = (d) => (bo && k > d ? Math.exp(-(k - d) * 5.5) * Math.cos((k - d) * 25) : 0), b = v(0), b1 = v(0.05), b2 = v(0.09), b3 = v(0.14), p = fr(t / 3.4 + (s.ph || 0)), ad = p < 0.6 ? sst(0, 0.6, p) : 1 - sst(0.6, 1, p), a = 0.05 * (ad - 0.5), dr = Math.sin(t * 1.5 + (s.ph || 0));
      n.lijf.sy = 1 - 0.50 * b + a; n.lijf.sx = n.lijf.sz = 1 + 0.24 * b - a * 0.4; n.lijf.y = -0.30 * b + 0.08 * dr; n.lijf.rz = 0.015 * Math.sin(t * 1.1); n.wL.sy = 1 + 0.5 * (b - b1) + 0.03 * dr; n.wL.y = 0.32 * (b - b1); n.wL.x = -0.10 * b1; n.wL.rz = 0.05 * Math.sin(t * 1.5 - 1.2) - 0.18 * (b - b1); n.wR.y = 0.30 * (b - b1); n.wR.x = 0.10 * b1; n.wR.rz = -0.04 * Math.sin(t * 1.5 - 0.8) + 0.15 * (b - b1);
      n.muts.rz = 0.04 * Math.sin(t * 1.5 - 0.7) - 0.30 * b1; n.muts.y = 0.25 * (b - b1); n.muts.sy = 1 + 0.25 * (b - b1); n.punt.rz = 0.10 * Math.sin(t * 1.5 - 1.5) + 0.65 * b2; n.kwast.rz = 0.22 * Math.sin(t * 1.5 - 2.2) + 0.95 * b3; n.kwast.y = -0.02 * dr;
      // even klaarwakker van de klap, dan vallen de ogen weer dicht
      const wak = bo && k > 0.03 && k < 0.62, open = wak ? back(clamp((k - 0.03) / 0.09, 0, 1)) * (1 - sst(0.50, 0.62, k)) : 0; n.wakker.sx = wak ? 1 : 0.001; n.wakker.sy = Math.max(0.001, open); n.ogen.sx = n.ogen.sy = wak ? 0.001 : 1; n.ogen.y = -0.02 * ad; const m = bo && k < 0.62 ? 1.25 + 0.4 * b : 0.45 + 0.55 * (p < 0.6 ? 0.35 : 1) * (1 - 0.5 * ad); n.mond.sx = m * (1 - 0.15 * ad); n.mond.sy = m;
    } });
  },
  hemelpijl() {   // paddenstoelmannetje dat zwoegend een vuurpijl boven zijn hoofd sjouwt; een oud roestig ding vol klinknagels, met een manometer erop geschroefd
    const RY0 = 3.0, MZ = 0.52, N = { man: [null, 0, 0.36, 0], fL: ['man', 0.02, 0.46, 0.17], fR: ['man', 0.02, 0.46, -0.17], raket: [null, 0, RY0, 0], vlam: ['raket', 0, RY0 - 1.42, 0], meter: ['raket', 0, RY0 - 0.12, 0], naald: ['meter', 0, RY0 - 0.12, 0], l0: ['raket', -0.2, RY0 + 0.60, 0.43], l1: ['raket', 0, RY0 + 0.60, 0.47], l2: ['raket', 0.2, RY0 + 0.60, 0.43], hoed: ['man', 0, 1.36, 0], aN: ['man', -0.30, 0.86, 0.16], aV: ['man', 0.30, 0.86, -0.16], lid: ['man', 0.16, 1.14, 0.3], pup: ['man', 0.16, 1.05, 0.3] }, B = Rig.bones(N), IN = 0x1a0b38, HU = 0xffd0a8, BL = 0x4a90ff;
    const g = geoOf('hemelpijl', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      // mannetje: stevig lijf, opgekropen truitje, hoed platgedrukt door het gewicht
      const LP = [[-0.01, 0.40, 0, 0.25, 0.24], [0.02, 0.60, 0, 0.345, 0.33], [0.01, 0.84, 0, 0.330, 0.31], [0, 1.12, 0, 0.345, 0.32], [0, 1.44, 0, 0.28, 0.26]], lijf = vlees(LP, { seg: 20, n: 12, k0: 0 }), trui = vlees([[0.0, 0.50, 0, 0.345, 0.33], [0.02, 0.62, 0, 0.378, 0.36], [0.01, 0.76, 0, 0.352, 0.335]], { seg: 20, n: 6, k0: 0, k1: 0.12 }); b.add(vlees([[-0.01, 0.38, 0, 0.25, 0.24], [0.01, 0.52, 0, 0.335, 0.32]], { seg: 18, n: 4, k0: 0.5 }), 0x4a2a6e, { b: B.man, g: 0 }); b.add(lijf, HU, { b: B.man, g: 0.2 }); b.add(trui, BL, { b: B.man, g: 0.2 });
      ink(streep([trui], [[-0.27, 0.58, 0.005], [-0.10, 0.52, 0.016], [0.10, 0.53, 0.006]], { sch: 1 }), B.man, BL); ink(streep([trui], [[0.30, 0.66, 0.005], [0.18, 0.60, 0.014], [0.06, 0.62, 0.005]], { sch: 1 }), B.man, BL);
      const hoed = (() => { const q = lathe([[0, 1.72], [0.26, 1.72], [0.50, 1.61], [0.68, 1.42], [0.715, 1.33], [0.68, 1.275], [0.58, 1.29], [0.36, 1.36], [0, 1.38]], 34), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x), rand = sst(0.35, 0.7, r); P.setXYZ(i, x * 1.03 - 0.02, y + 0.09 + rand * (0.035 * Math.sin(a * 3 + 0.6) + 0.02 * Math.sin(a * 5)) - 0.05 * x, z * 0.95); } q.computeVertexNormals(); return q; })(); b.add(hoed, 0xff9226, { b: B.hoed, g: 0.65 });
      for (const [x, y, rx, ry, a, z] of [[-0.36, 1.54, 0.125, 0.085, 0.5, 1], [0.10, 1.47, 0.105, 0.062, 0, 2], [0.03, 1.69, 0.10, 0.045, -0.1, 3], [0.47, 1.49, 0.075, 0.07, -0.6, 4]]) ink(druk([hoed], vlekje(x, y, rx, ry, a, z)), B.hoed, 0xfff0d8);
      // gezicht: grote ogen die omhoog gluren, knijpende wenkbrauwen, tanden op elkaar
      for (const [x, y, rx, ry, a] of [[0.020, 1.005, 0.138, 0.146, 0], [0.250, 1.010, 0.078, 0.136, 0]]) { ink(druk([lijf], vlekje(x, y, rx + 0.017, ry + 0.017, a, 0, 12), { d: 0.012 }), B.man); ink(druk([lijf], vlekje(x, y, rx, ry, a, 0, 12), { d: 0.024 }), B.man, 0xffffff, 0.6); ink(druk([lijf], vlekje(x + 0.022, y + 0.030, rx * 0.50, ry * 0.54, a, 2), { d: 0.036 }), B.pup); ink(druk([lijf], vlekje(x + 0.005, y + 0.065, 0.024, 0.022, 0, 1, 6), { d: 0.046, r: 1 }), B.pup, 0xffffff, 1); ink(druk([lijf], vlekje(x, y, rx + 0.012, ry + 0.012, a, 0, 12), { d: 0.052 }), B.lid, HU); ink(streep([lijf], [[x - rx * 0.9, y - ry * 0.55, 0.004], [x, y - ry * 0.85, 0.014], [x + rx * 0.9, y - ry * 0.5, 0.004]], { d: 0.06, m: 3 }), B.lid); }
      ink(streep([lijf], [[-0.125, 1.165, 0.004], [-0.03, 1.215, 0.017], [0.085, 1.225, 0.020], [0.105, 1.215, 0.006]], { d: 0.05 }), B.pup); ink(streep([lijf], [[0.330, 1.17, 0.004], [0.285, 1.21, 0.015], [0.215, 1.225, 0.006]], { d: 0.05 }), B.pup);
      ink(streep([lijf], [[0.02, 0.785, 0.012], [0.08, 0.81, 0.036], [0.19, 0.815, 0.040], [0.27, 0.80, 0.014]], { d: 0.022 }), B.man); ink(streep([lijf], [[0.045, 0.792, 0.006], [0.09, 0.81, 0.021], [0.19, 0.815, 0.024], [0.25, 0.80, 0.006]], { d: 0.034 }), B.man, 0xffffff, 0.6); for (const x of [0.11, 0.18]) ink(streep([lijf], [[x, 0.835, 0.005], [x + 0.004, 0.79, 0.005]], { d: 0.044, m: 2 }), B.man);
      ink(druk([lijf], vlekje(-0.145, 0.865, 0.065, 0.040, 0.2, 1), { d: 0.012 }), B.man, 0xff8a6a);
      // benen met knie, schoenen met neus en hak
      for (const [k, z] of [['fL', 0.17], ['fR', -0.17]]) { b.add(vlees([[0.0, 0.48, z, 0.135], [0.045, 0.32, z, 0.115], [0.0, 0.17, z, 0.092]], { seg: 10, n: 5 }), 0x4a2a6e, { b: B[k], g: 0 }); const sch = vlees([[-0.10, 0.125, z, 0.105, 0.105], [0.05, 0.12, z, 0.110, 0.115], [0.22, 0.095, z, 0.100, 0.120], [0.31, 0.085, z, 0.070, 0.09]], { seg: 14, n: 8 }); b.add(sch, 0x8a4a28, { b: B[k], g: 0.2 }); b.add(vlees([[-0.16, 0.030, z, 0.038, 0.10], [-0.03, 0.030, z, 0.030, 0.10], [0.12, 0.012, z, 0.026, 0.115], [0.36, 0.030, z, 0.024, 0.09]], { seg: 8, n: 6 }), IN, { b: B[k], g: 0 }); b.add(zet(new THREE.TorusGeometry(0.095, 0.034, 6, 14), [-0.01, 0.215, z], 1, [PI / 2, 0.12, 0]), 0xffd0a8, { b: B[k], g: 0 }); }
      // armen: mouw, onderarm, hand die de vin van onderen vastpakt
      for (const [k, s, z] of [['aN', -1, 0.30], ['aV', 1, -0.28]]) { const sx = (x) => x * s; b.add(vlees([[sx(0.24), 0.70, z * 0.55, 0.135, 0.12], [sx(0.44), 0.78, z * 0.9, 0.125], [sx(0.57), 0.99, z, 0.115]], { seg: 11, n: 6, k1: 0.4 }), BL, { b: B[k], g: 0 }); b.add(vlees([[sx(0.55), 0.98, z, 0.088], [sx(0.625), 1.20, z, 0.090], [sx(0.60), 1.42, z, 0.070], [sx(0.555), 1.60, z, 0.075]], { seg: 11, n: 7 }), HU, { b: B[k], g: 0 }); const hand = vlees([[sx(0.57), 1.58, z, 0.095, 0.08], [sx(0.55), 1.72, z, 0.125, 0.09], [sx(0.50), 1.83, z, 0.10, 0.08]], { seg: 12, n: 6 }); b.add(hand, HU, { b: B[k], g: 0.2 }); b.add(vlees([[sx(0.47), 1.64, z + 0.02, 0.050], [sx(0.38), 1.72, z + 0.03, 0.048], [sx(0.36), 1.79, z + 0.03, 0.036]], { seg: 8, n: 4 }), HU, { b: B[k], g: 0 }); if (s < 0) for (const e of [0, 1]) ink(streep([hand], [[sx(0.60 - e * 0.075), 1.875 - e * 0.02, 0.004], [sx(0.585 - e * 0.06), 1.80, 0.011], [sx(0.58 - e * 0.05), 1.745, 0.003]]), B[k]); }
      // oude vuurpijl: verweerde plaatstalen romp, één deuk, een opgelapt plaatje en roest die uitloopt
      const Y = RY0, ST = 0xb4c0d8, RO = 0x8a4a28, KO = 0xc89060, VR = 0xc22a3a, up = (P) => P.map(([y, r, x = 0]) => [x, Y + y, 0, r]);
      const romp = vlees(up([[-1.22, 0.30], [-0.90, 0.435], [-0.45, 0.475], [0.10, 0.47], [0.60, 0.445], [0.95, 0.40]]), { seg: 26, n: 14, k0: 0, k1: 0 }), R = [romp], RD = (y) => y < -0.9 ? 0.435 : y < 0.1 ? 0.475 : 0.47 - (y - 0.1) * 0.08; b.add(romp, ST, { b: B.raket, g: 0.3 });
      for (const y of [0.42, -0.70]) ink(streep(R, [-0.98, -0.6, 0, 0.6, 0.98].map((q) => [q * RD(y) * 0.99, Y + y, 0.011]), { d: 0.012 }), B.raket, 0x5a6480);
      for (const y of [0.34, -0.62]) for (const x of [-0.40, -0.26, -0.09, 0.09, 0.26, 0.40]) b.add(zet(bol(9, 4), [x * (y > 0 ? 0.97 : 1), Y + y, Math.sqrt(RD(y) ** 2 - x * x) + 0.006], [0.028, 0.028, 0.02]), 0xffffff, { b: B.raket, g: 0 });
      const roest = (P) => { ink(druk(R, P.map(([x, y]) => [x, Y + y]), { d: 0.013 }), B.raket, RO); }; roest([[-0.46, 0.47], [-0.30, 0.42], [-0.27, 0.28], [-0.32, 0.20], [-0.345, 0.02], [-0.38, 0.17], [-0.42, 0.14], [-0.46, 0.22]]); roest([[0.13, -0.74], [0.24, -0.66], [0.43, -0.66], [0.43, -0.86], [0.36, -0.82], [0.33, -0.94], [0.28, -0.80], [0.19, -0.82]]);
      { const lap = druk(R, [[0.20, 0.24], [0.42, 0.27], [0.43, 0.06], [0.22, 0.03]].map(([x, y]) => [x, Y + y]), { hoek: 1, d: 0.030, m: 3 }); ink(druk(R, [[0.18, 0.26], [0.44, 0.29], [0.45, 0.04], [0.20, 0.01]].map(([x, y]) => [x, Y + y]), { hoek: 1, d: 0.018, m: 3 }), B.raket); ink(lap, B.raket, KO); }
      ink(streep(R, [[-0.36, Y - 0.62, 0.004], [-0.31, Y - 0.78, 0.022], [-0.19, Y - 0.84, 0.004]], { sch: 1 }), B.raket, ST);
      // koperen banden
      for (const [y, h] of [[-0.98, 0.085], [0.84, 0.07]]) { const band = vlees(up([[y - h, RD(y) + (y < 0 ? -0.045 : 0.0)], [y - h * 0.5, RD(y) + 0.03], [y + h * 0.5, RD(y) + (y < 0 ? 0.035 : 0.018)], [y + h, RD(y) - 0.01]]), { seg: 26, n: 5, k0: 0, k1: 0 }); b.add(band, KO, { b: B.raket, g: 0.65 }); for (const x of [-0.33, -0.12, 0.12, 0.33]) ink(druk([band], vlekje(x, Y + y, 0.026, 0.026, 0, 0, 7), { r: 1 }), B.raket, 0x4a2a6e); }
      // neus: afgebladderde rode verf, licht verbogen, met een koperen punt
      const neus = vlees([[0, Y + 0.90, 0, 0.415], [0.0, Y + 1.12, 0, 0.375], [0.012, Y + 1.36, 0, 0.255], [0.035, Y + 1.55, 0, 0.125], [0.05, Y + 1.64, 0, 0.06]], { seg: 26, n: 11, k0: 0, k1: 0.4 }); b.add(neus, VR, { b: B.raket, g: 0.65 }); b.add(zet(bol(12, 5), [0.055, Y + 1.69, 0], [0.078, 0.07, 0.078]), KO, { b: B.raket, g: 0.3 });
      ink(druk([neus], [[0.12, 1.00], [0.17, 1.10], [0.27, 1.07], [0.36, 1.13], [0.375, 1.02], [0.30, 0.97], [0.22, 1.00]].map(([x, y]) => [x, Y + y])), B.raket, ST); ink(druk([neus], vlekje(-0.14, Y + 1.27, 0.055, 0.075, 0.3, 3)), B.raket, ST);
      // vinnen: getekende blaadjes, de achterste punt is ooit omgeklapt
      for (const s of [-1, 1]) { const V = [[0.34, -0.38], [0.62, -0.56], [0.86, -0.90], [0.97, -1.36], [s < 0 ? 0.88 : 0.93, -1.60], [0.72, -1.44], [0.52, -1.27], [0.30, -1.12]].map(([x, y]) => [s * x, Y + y]), vin = blad(s < 0 ? V : V.reverse(), 0.09, 0, 3); b.add(vin, VR, { b: B.raket, g: 0 }); const vl = [zet(new THREE.PlaneGeometry(3, 4), [0, Y - 1, 0.045])]; ink(druk(vl, [[0.90, -1.06], [0.945, -1.34], [0.875 + (s > 0 ? 0.04 : 0), -1.555], [0.74, -1.41], [0.79, -1.30], [0.76, -1.20], [0.86, -1.18]].map(([x, y]) => [s * x, Y + y]), { d: 0.006 }), B.raket, RO); for (const [x, y] of [[0.53, -0.72], [0.55, -0.96], [0.54, -1.18]]) ink(druk(vl, vlekje(s * x, Y + y, 0.026, 0.026, 0, 0, 7), { d: 0.008, r: 1 }), B.raket, 0xffffff); ink(streep(vl, [[s * 0.64, Y - 0.68, 0.004], [s * 0.76, Y - 0.98, 0.014], [s * 0.80, Y - 1.20, 0.004]], { sch: 1, d: 0.008 }), B.raket, VR); }
      b.add(vlees(up([[-1.50, 0.36], [-1.36, 0.30], [-1.22, 0.26]]), { seg: 22, n: 4, k0: 0.1, k1: 0 }), 0x5a6480, { b: B.raket, g: 0 }); b.add(zet(new THREE.TorusGeometry(0.355, 0.032, 6, 26), [0, Y - 1.48, 0], 1, [PI / 2, 0, 0]), RO, { b: B.raket, g: 0 });
      for (const [Rr, L, c, gl] of [[0.36, 1.7, 0xff9226, 0.8], [0.25, 1.25, 0xffcf2e, 1.1], [0.14, 0.8, 0xffffff, 1.4]]) b.add(blobGeo((x, y, z) => { const p = y > 0 ? 1 : (1 + y) ** 0.35 * (1 - 0.25 * y); return [x * Rr * Math.min(1.12, p), y > 0 ? y * Rr * 0.5 : y * L, z * Rr * Math.min(1.12, p)]; }, 16, 12), c, { b: B.vlam, p: [0, Y - 1.46, (0.36 - Rr) * 2.2], gl, g: 0 });
      // manometer: messing huis, roomwitte wijzerplaat met streepjes, smalle gekleurde boog, dunne wijzer, aansluiting met moer onderaan
      const D = [0, Y - 0.12, MZ], opm = (q, h, z, o = {}) => b.add(q, h, { b: B.meter, p: [0, D[1], D[2] + z], g: 0, gl: 0.25, ...o }), boog = (h, van, tot) => opm(new THREE.RingGeometry(0.205, 0.335, Math.max(5, Math.round((tot - van) * 60)), 1, PI / 2 + van * TAU, (tot - van) * TAU), h, 0.014);
      b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 12), KO, { b: B.meter, p: [0, D[1] - 0.48, D[2] - 0.10], g: 0 }); b.add(new THREE.CylinderGeometry(0.125, 0.125, 0.11, 6), 0xffcf2e, { b: B.meter, p: [0, D[1] - 0.50, D[2] - 0.08], g: 0.2 });
      opm(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 40), 0xb8792a, -0.10, { r: [PI / 2, 0, 0], g: 0, gl: 0 }); opm(new THREE.TorusGeometry(0.385, 0.05, 8, 44), 0xffcf2e, 0, { g: 0.65, gl: 0 }); opm(new THREE.CircleGeometry(0.37, 36), 0xfff0d8, 0.008);
      boog(0xe0301f, METER_ORANJE, 1 - METER_ORANJE); boog(0xffa31a, METER_GROEN, METER_ORANJE); boog(0xffa31a, -METER_ORANJE, -METER_GROEN); boog(0x1fc83a, -METER_GROEN, METER_GROEN);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, g2 = new THREE.PlaneGeometry(0.018, i % 3 ? 0.05 : 0.085); g2.translate(0, i % 3 ? 0.325 : 0.31, 0); g2.rotateZ(a); opm(g2, 0x2a1a14, 0.020); }
      { const w = new THREE.Shape(); w.moveTo(-0.045, -0.12); w.lineTo(0.045, -0.12); w.lineTo(0.026, 0); w.lineTo(0.010, 0.325); w.lineTo(-0.010, 0.325); w.lineTo(-0.026, 0); w.closePath(); b.add(new THREE.ExtrudeGeometry(w, { depth: 0.02, bevelEnabled: false }), IN, { b: B.naald, p: [0, D[1], D[2] + 0.035] }); b.add(zet(bol(14, 5), [0, D[1], D[2] + 0.06], [0.055, 0.055, 0.03]), KO, { b: B.naald, g: 0 }); }
      ink(streep(null, [[-0.26, D[1] + 0.13, 0.004], [-0.20, D[1] + 0.225, 0.016], [-0.08, D[1] + 0.29, 0.004]], { z: D[2] + 0.075 }), B.meter, 0xffffff, 1);      // glans op het glas
      for (let i = 0; i < 3; i++) { const [, x, y, z] = N['l' + i]; b.add(zet(bol(16, 5), [x, y, z - 0.02], [0.086, 0.086, 0.03]), IN, { b: B.raket, g: 0 }); b.add(zet(bol(16, 5), [x, y, z], [0.062, 0.062, 0.05]), 0xffcf2e, { b: B['l' + i], gl: 0.8, g: 0 }); }      // drie lampjes op de romp: zoveel knallen heb je nog
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.0, cy: 1.6, anim(n, dt, t, k, s, q) {
      const vl = s.action === 'vlieg', w = t * 17, z = Math.sin(w); s.f = vl ? q.wijzer ?? 0 : (s.f || 0) + dt * 0.8; n.naald.rz = -TAU * s.f; n.lid.sy = 0.001; n.lid.sx = 0.001;
      if (vl) {      // het mannetje laat los en blijft achter; de raket is nu het draaipunt
        n.raket.y = -RY0; n.raket.sx = n.raket.sz = 1 + 0.06 * Math.sin(t * 60) * (q.gas || 0); n.raket.sy = 1 + 0.12 * (q.gas || 0); n.meter.rz = -(q.kant || 0); n.meter.sx = n.meter.sy = 1.25; const v = 0.45 + 0.9 * (q.gas || 0); n.vlam.sx = n.vlam.sz = (0.8 + 0.12 * Math.sin(t * 57)) * Math.min(1, 0.6 + v * 0.4); n.vlam.sy = v * (1 + 0.25 * Math.sin(t * 43)) * Math.min(1, k * 9); n.vlam.rz = 0.05 * Math.sin(t * 31);
        const m = Math.max(0.001, 1 - k * 2.6); n.man.sx = n.man.sy = n.man.sz = m; n.man.y = -RY0 + 0.4 - 30 * k; n.man.x = -14 * k; n.man.rz = 9 * k; n.aN.rz = 0.9; n.aV.rz = -0.9; for (let i = 0; i < 3; i++) { const u = i < 3 - (q.knal || 0) ? 1 : 0.001; n['l' + i].sx = n['l' + i].sy = n['l' + i].sz = u; }
      } else {      // zwoegende draf: door de knieën bij elke stap, de zware raket deint een tel later na en helt; hij corrigeert
        const stap = Math.abs(z), klap = Math.max(0, 1 - stap * 2.4), na = Math.abs(Math.sin(w - 0.55)), hel = 0.085 * Math.sin(t * 2.3) + 0.03 * Math.sin(t * 5.1); n.vlam.sx = n.vlam.sy = n.vlam.sz = 0.001;
        n.man.y = 0.10 * stap - 0.03 * klap; n.man.sy = 1 - 0.07 * klap; n.man.sx = n.man.sz = 1 + 0.05 * klap; n.man.rz = -0.09 - 0.5 * hel + 0.03 * z; n.man.x = 0.25 * hel; n.fL.rz = z * 0.95 + 0.1; n.fR.rz = -z * 0.95 + 0.1; n.fL.y = 0.09 * Math.max(0, Math.cos(w)); n.fR.y = 0.09 * Math.max(0, -Math.cos(w));
        n.raket.y = 0.10 * na + 0.03; n.raket.rz = -0.10 + hel; n.raket.x = -0.6 * hel + 0.04; n.meter.rz = -n.raket.rz + 0.05 * Math.sin(w - 1); n.hoed.sy = 1 - 0.10 * klap; n.hoed.sx = n.hoed.sz = 1 + 0.04 * klap; n.hoed.rz = 0.4 * hel; n.aN.rz = 0.5 * (n.raket.rz - n.man.rz); n.aV.rz = n.aN.rz; n.aN.y = n.aV.y = 0.6 * (n.raket.y - n.man.y);
        n.pup.x = 0.022 * Math.sin(t * 2.3 + 1.2); n.pup.y = 0.018 * Math.max(0, Math.sin(t * 1.1)); if (fr(t / 2.4) > 0.94) { n.lid.sy = n.lid.sx = 1; }
      }
    } });
  },
  bij() {   // Rodeobij: een zware hommel met een leren zadel; bokt op en neer
    const N = { lijf: [null, 0, 1.45, 0], abd: ['lijf', -0.35, 1.45, 0], punt: ['abd', -1.35, 1.12, 0], kop: ['lijf', 0.98, 1.52, 0], aL: ['kop', 1.42, 1.98, 0.20], aR: ['kop', 1.50, 1.98, -0.12], vL: ['lijf', 0.28, 2.10, 0.42], vR: ['lijf', 0.34, 2.12, -0.40], wL: ['lijf', -0.02, 2.06, 0.46], wR: ['lijf', 0.06, 2.08, -0.44], p1: ['lijf', 0.72, 0.90, 0.2], p2: ['lijf', 0.32, 0.80, 0.2], p3: ['lijf', -0.12, 0.86, 0.2], ooglid: ['kop', 1.34, 1.66, 0.42] }, B = Rig.bones(N);
    const GO = 0xffb52e, LG = 0xffd84a, DO = 0x2a1a3c, WI = 0xfff2dc, LE = 0xa4582c, LD = 0x6b3a22, C = (h) => new THREE.Color(h), KD = C(DO), KG = C(GO), KW = C(WI);
    const g = geoOf('bij', (b) => {
      // achterlijf: dikke gebogen druppel, banden met een harig randje; op bot-overgang loopt hij door in de punt
      const mid = (u) => [-0.72 + 0.98 * u - 0.10 * (1 - u) * (1 - u), 1.40 - 0.13 * (1 - u) * (1 - u) + 0.10 * u, 0], dik = (u) => (0.90 - 0.10 * u) * (u < 0 ? 1 - 0.16 * u * u : 1);
      const band = (u, a) => { const r = u + 0.035 * Math.sin(a * 13) + 0.022 * Math.sin(a * 29 + 1); return r > 0.62 ? KG : r > 0.26 ? KD : r > -0.12 ? KG : r > -0.50 ? KD : KW; };
      b.add(blobGeo((X, Y, Z) => { const m = mid(Y), d = dik(Y); return [m[0] - X * 0.10 * (1 - Y), m[1] - X * d, Z * d * 0.95]; }, 40, 46), GO, { b: B.abd, g: 0.3, paint: (x, y, z) => { let u = 0; for (let k = 0; k < 6; k++) { const m = mid(u); u += (x - m[0]) / 1.25; } return [band(u, Math.atan2(y - mid(u)[1], z)), 1]; } });
      for (let i = 0; i < 11; i++) { const a = -0.5 + i / 10 * (PI + 0.9), u = i % 2 ? 0.26 : -0.50, m = mid(u), d = dik(u) * Math.sqrt(1 - u * u), y = Math.sin(a), z = Math.cos(a); if (z < -0.35) continue; b.tube(u > 0 ? GO : DO, [[m[0] + 0.06, m[1] + y * d * 0.96, z * d * 0.92, 0.07], [m[0] - 0.10, m[1] + y * d * 1.05, z * d * 1.0, 0.045], [m[0] - 0.22, m[1] + y * d * 1.05, z * d * 1.0, 0.004]], { b: B.abd, seg: 5, div: 1 }); }
      b.tube(DO, [[-1.62, 0.98, 0, 0.10], [-1.86, 0.80, 0, 0.055], [-2.02, 0.60, 0, 0.004]], { b: B.punt, seg: 8, g: 0.8 });
      // borststuk: bontkraag met plukken langs de omtrek
      b.add(blobGeo((X, Y, Z) => { const r = 1 + 0.035 * Math.sin(X * 11 + Y * 7) * Math.sin(Z * 9 + Y * 5); return [0.42 + X * 0.72 * r, 1.50 + Y * 0.76 * r, Z * 0.72 * r]; }, 30, 22), LG, { b: B.lijf, g: 0.2, c2: GO, gy: [0.85, 1.6] });
      const pluk = (x, y, z, a, L, w, c, k) => b.tube(c, [[x, y, z, w], [x + Math.cos(a) * L * 0.55, y + Math.sin(a) * L * 0.55, z, w * 0.72], [x + Math.cos(a - 0.35) * L, y + Math.sin(a - 0.35) * L, z, 0.004]], { b: k, seg: 6, div: 2 });
      for (let i = 0; i < 15; i++) { const a = 0.45 + i / 14 * 5.2, h = hash(i * 3 + 1); if (a > 1.75 && a < 2.75) continue; pluk(0.42 + Math.cos(a) * 0.62, 1.50 + Math.sin(a) * 0.66, 0.05 + 0.18 * h, a + 0.25, 0.24 + 0.12 * h, 0.13, i % 3 ? LG : GO, B.lijf); }
      for (let i = 0; i < 5; i++) { const y = 1.12 + i * 0.19; pluk(0.80 - 0.05 * Math.abs(i - 2), y, 0.52 - 0.05 * Math.abs(i - 2), -0.5 + 0.22 * i, 0.30, 0.12, WI, B.lijf); }      // lichte bef
      // kop: donker gezicht, groot glanzend oog met zwaar ooglid (nuchtere blik), kaken
      b.add(blobGeo((X, Y, Z) => [1.24 + X * (0.42 + 0.07 * Y), 1.50 + Y * 0.52, Z * 0.48], 22, 18), 0x4b3880, { b: B.kop, g: 0.5, c2: DO, gy: [1.0, 1.7] });
      b.ell(0xffffff, [1.36, 1.56, 0.36], [0.22, 0.28, 0.15], { b: B.kop, g: 0.4, r: [0, 0.42, -0.12], seg: [18, 14] }); b.ell(0x1d1240, [1.45, 1.54, 0.475], [0.105, 0.155, 0.05], { b: B.kop, r: [0, 0.42, -0.12], seg: [14, 10] }); b.ell(0xffffff, [1.41, 1.61, 0.525], [0.04, 0.05, 0.02], { b: B.kop, gl: 1, seg: [8, 6] });
      b.ell(0xffffff, [1.60, 1.58, 0.12], [0.11, 0.24, 0.13], { b: B.kop, g: 0.4, seg: [14, 10] }); b.ell(0x1d1240, [1.695, 1.55, 0.14], [0.03, 0.13, 0.07], { b: B.kop, seg: [10, 8] });
      b.add(blobGeo((X, Y, Z) => [1.35 + X * 0.27, 1.60 + Math.max(0.02, Y) * 0.29, 0.37 + Z * 0.20], 18, 14), 0x5d439c, { b: B.ooglid, g: 0.4, r: [0, 0, -0.10], piv: [1.35, 1.6, 0.37] });
      for (let i = 0; i < 4; i++) pluk(1.12 + i * 0.11, 1.94 - 0.03 * i * i * 0.4, 0.10 + 0.05 * i, 1.75 - 0.30 * i, 0.30 - 0.03 * i, 0.105, i % 2 ? GO : LG, B.kop);      // kuif
      b.tube(DO, [[1.50, 1.20, 0.26, 0.085], [1.66, 1.10, 0.22, 0.07], [1.72, 0.99, 0.12, 0.02]], { b: B.kop, seg: 8, g: 0.8 }); b.tube(DO, [[1.56, 1.22, 0.02, 0.08], [1.72, 1.13, 0.02, 0.06], [1.76, 1.02, 0.06, 0.02]], { b: B.kop, seg: 8, g: 0.8 });
      b.tube(0x1d1240, [[1.40, 1.26, 0.44, 0.02], [1.52, 1.235, 0.38, 0.035], [1.63, 1.27, 0.27, 0.015]], { b: B.kop, seg: 5 });
      for (const [k, x, z] of [['aL', 1.42, 0.20], ['aR', 1.50, -0.12]]) { b.tube(DO, [[x, 1.96, z, 0.055], [x + 0.10, 2.26, z * 1.3, 0.045], [x + 0.18, 2.42, z * 1.4, 0.05]], { b: B[k], seg: 7 }); b.tube(DO, [[x + 0.18, 2.42, z * 1.4, 0.055], [x + 0.44, 2.44, z * 1.7, 0.06], [x + 0.68, 2.30, z * 1.8, 0.075]], { b: B[k], seg: 7 }); }
      // vleugels: breed blad met nerven
      const vleugel = (k, x, y, z, L, W, a) => { const ca = Math.cos(a), sa = Math.sin(a), P = (u, v, d = 0) => [x + ca * u * L - sa * v * W, y + sa * u * L + ca * v * W, z + d]; b.add(blobGeo((X, Y, Z) => { const u = (Y + 1) / 2, w = Math.pow(Math.sin(PI * Math.min(1, 0.06 + u * 0.92)), 0.75) * (0.45 + 0.65 * u); return P(u, -X * w * 0.5 - 0.10 * u * u, Z * 0.035); }, 72, 40), 0xe6f8ff, { b: B[k], gl: 0.25, paint: (px, py) => { const dx = px - x, dy = py - y, u = (ca * dx + sa * dy) / L, v = (-sa * dx + ca * dy) / W + 0.10 * u * u; let d = 9; for (const [e, h] of [[0.92, 0.30], [0.95, 0.03], [0.80, -0.26]]) if (u < e) d = Math.min(d, Math.abs(v - h * Math.pow(u / e, 0.8)) - 0.022 * (1 - 0.6 * u)); return d < 0 ? [C(0x7fa8e0), 1] : u < 0.30 + 0.05 * Math.sin(v * 9) ? [C(0x9fd8ff), 0.9] : [KW, 0]; } });
      };
      vleugel('vR', 0.34, 2.12, -0.40, 2.15, 1.0, 2.55); vleugel('wR', 0.06, 2.08, -0.44, 1.4, 0.78, 2.95); vleugel('wL', -0.02, 2.06, 0.46, 1.45, 0.80, 3.02); vleugel('vL', 0.28, 2.10, 0.42, 2.2, 1.05, 2.70);
      // poten: dij, scheen, voetje; de achterste met een dikke klont stuifmeel
      for (const [k, x, y, q] of [['p1', 0.72, 0.92, [[0.20, -0.30], [0.10, -0.62], [0.26, -0.80]]], ['p2', 0.32, 0.82, [[0.10, -0.36], [-0.10, -0.72], [0.06, -0.92]]], ['p3', -0.12, 0.88, [[-0.16, -0.40], [-0.44, -0.78], [-0.34, -1.06]]]]) for (const z of [-0.34, 0.42]) { const f = [x, y, z * 0.8, 0.11], p = q.map(([a, c], i) => [x + a, y + c, z, [0.10, 0.085, 0.05][i]]); b.tube(DO, [f, p[0]], { b: B[k], seg: 10, div: 1 }); b.tube(DO, [p[0], p[1]], { b: B[k], seg: 10, div: 1 }); b.tube(LE, [p[1], p[2]], { b: B[k], seg: 7, div: 2 }); if (k === 'p3') b.add(blobGeo((X, Y, Z) => [x - 0.32 + X * 0.17 * (1 + 0.3 * Y), y - 0.62 + Y * 0.27, z + Z * 0.15], 14, 10), 0xff8a3a, { b: B[k], g: 0.2 }); }
      // zadel: leren zitting met opstaande voor- en achterkant, singel met gesp en een lus om je aan vast te houden
      b.add(blobGeo((X, Y, Z) => { const e = 0.16 * X * X * X * X + 0.05 * X; return [-0.18 + X * 0.60, 2.20 + e + Y * 0.10 - 0.18 * Z * Z, Z * 0.52]; }, 24, 12), LE, { b: B.lijf, g: 0.6 }); b.tube(WI, [[-0.66, 2.26, 0.44, 0.016], [-0.18, 2.13, 0.52, 0.02], [0.30, 2.30, 0.42, 0.016]], { b: B.lijf, seg: 5 });
      b.tube(LD, [[-0.02, 2.12, 0.50, 0.085], [0.04, 1.80, 0.76, 0.085], [0.04, 1.40, 0.82, 0.085], [0.0, 1.0, 0.70, 0.085], [-0.02, 0.76, 0.35, 0.08]], { b: B.lijf, seg: 8 }); b.ell(0xffd84a, [0.05, 1.46, 0.90], [0.13, 0.15, 0.05], { b: B.lijf, g: 1 }); b.ell(LD, [0.05, 1.46, 0.945], [0.065, 0.08, 0.03], { b: B.lijf });
      b.tube(LD, [[0.30, 2.26, 0.16, 0.06], [0.44, 2.56, 0.12, 0.055], [0.62, 2.50, 0.06, 0.055], [0.62, 2.18, 0.0, 0.06]], { b: B.lijf, seg: 7 });
    });
    return rigActor(new Rig(g, N), { start: 'zweef', r: 1.4, cy: 1.4, anim(n, dt, t, k, s, q) {
      const rijd = s.action !== 'zweef', op = s.action === 'op', neer = s.action === 'neer', gooi = s.action === 'gooi', e = Math.exp(-k * 9), los = rijd ? 1 - (q.grip === undefined ? 1 : q.grip) : 0;
      // bokken: kop en achterlijf slaan tegen elkaar in, achterlijf komt later
      const klap = op ? e : neer ? -e : 0; s.na = damp(s.na || 0, klap, 14, dt); const na = s.na;
      n.lijf.y = rijd ? 0.03 * Math.sin(t * 31) : 0.07 * Math.sin(t * 5); n.lijf.rz = klap * 0.16 + (gooi ? -5.8 * Math.min(1, k * 2.6) * (1 - 0.0) : 0.03 * Math.sin(t * 2.3)); n.lijf.sy = 1 + 0.10 * klap; n.lijf.sx = 1 - 0.07 * klap;
      n.abd.rz = na * 0.42 + 0.05 * Math.sin(t * 3.1) + los * 0.10 * Math.sin(t * 27); n.punt.rz = na * 0.5; n.abd.sy = 1 + 0.025 * Math.sin(t * 4.2); n.kop.rz = -klap * 0.30 + 0.04 * Math.sin(t * 2.7 + 1); n.aL.rz = -na * 0.7 + 0.10 * Math.sin(t * 6); n.aR.rz = -na * 0.6 + 0.10 * Math.sin(t * 6 + 0.8);
      const f = Math.floor(t * 30) % 3, w = [0.34, 0.0, -0.38][f]; n.vL.rz = w; n.vR.rz = w * 0.9 + 0.08; n.wL.rz = w * 0.75 - 0.1; n.wR.rz = w * 0.7; n.vL.sy = n.vR.sy = f === 1 ? 0.92 : 1;
      n.p1.rz = 0.10 * Math.sin(t * 4) - na * 0.5; n.p2.rz = 0.12 * Math.sin(t * 4 + 1) - na * 0.6; n.p3.rz = 0.10 * Math.sin(t * 4 + 2) - na * 0.8 + (rijd ? -0.25 : 0);
      n.ooglid.y = fr(t / 3.4) > 0.955 ? -0.24 : 0.11 + 0.04 * (rijd ? 1 : 0); n.ooglid.sy = fr(t / 3.4) > 0.955 ? 1.9 : 1;
    } });
  },
  bommer() {   // paddenstoelmannetje dat een gietijzeren reuzenbom op zijn hoofd draagt: de hoed zakt in, de knieën buigen door, de lont vonkt
    const BY = 2.62, N = { lijf: [null, 0, 0.42, 0], hoed: ['lijf', 0, 1.40, 0], bom: ['lijf', 0, 1.62, 0], lont: ['bom', 0.20, BY + 1.08, 0], vonk: ['lont', 0.62, BY + 1.44, 0.05], doods: ['bom', ...face(0.12, BY - 0.02, 0.96)], eL: ['lijf', ...face(-0.165, 1.10, 0.35)], eR: ['lijf', ...face(0.175, 1.085, 0.34)], pL: ['eL', ...face(-0.165, 1.10, 0.35)], pR: ['eR', ...face(0.175, 1.085, 0.34)], brow: ['lijf', ...face(0, 1.28, 0.42)], mond: ['lijf', ...face(0.01, 0.815, 0.42)], aL: ['lijf', ...face(-0.34, 0.86, 0.04)], aR: ['lijf', ...face(0.34, 0.86, 0.04)], fL: [null, 0, 0.52, 0.18], fR: [null, 0, 0.52, -0.18], drup: ['lijf', ...face(-0.52, 1.20, 0.30)] }, B = Rig.bones(N);
    const g = geoH('bommer', (b) => {
      const H = 0xffd9b8, HD = 0xe8a490, IJ = 0x1a0b38;
      // lijf: gedrongen peer, hemd, brede sjouwriem, broek
      const lijf = opp([[0, 1.52], [0.27, 1.47], [0.365, 1.26], [0.385, 1.05], [0.355, 0.86], [0.375, 0.72], [0.415, 0.58], [0.385, 0.47], [0.22, 0.40], [0, 0.39]], (p) => { p.x += 0.05 * Math.sin((p.y - 0.3) * 2.2); return p; }); b.add(lijf.geo(18, 5, 0.1, 0.55), H, { b: B.lijf, g: 0.3 }); b.add(lijf.geo(18, 3, 0.52, 0.72, 0.018), 0xffffff, { b: B.lijf, g: 0 }); b.add(lijf.geo(18, 4, 0.72, 1, 0.020), 0x4452ff, { b: B.lijf, g: 0 }); b.add(lijf.geo(18, 2, 0.655, 0.745, 0.055), 0x8a4a28, { b: B.lijf, g: 0.5 });
      for (const s of [-1, 1]) b.add(loftH([[...face(s * 0.24, 0.78, 0.29), 0.045, 0.02], [...face(s * 0.29, 0.95, 0.20), 0.045, 0.02]], { seg: 8, div: 2, ref: FD }), 0xffffff, { ...LOS, b: B.lijf, gl: 0 });
      b.add(lijf.plak(FA, 0.70, (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.4 * 0.10, Math.sign(s) * Math.abs(s) ** 0.4 * 0.075]; }, 0.07, 16), 0xffcf2e, { b: B.lijf, j: DUN, g: 0.6 }); b.add(lijf.plak(FA, 0.70, (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.4 * 0.05, Math.sign(s) * Math.abs(s) ** 0.4 * 0.035]; }, 0.08, 12), 0x8a4a28, { ...LOS, b: B.lijf, gl: 0 });
      // hoed: door het gewicht ingedeukt tot een schaal, rand golft en hangt voor
      const hoed = opp([[0, 1.52], [0.30, 1.53], [0.50, 1.66], [0.66, 1.69], [0.80, 1.58], [0.85, 1.44], [0.79, 1.39]], (p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z); p.y += 0.03 * p.z + r * r * (0.055 * Math.sin(a * 3 + 0.6) + 0.03 * Math.sin(a * 5)) - 0.05 * p.x; return p; }), dicht = opp([[0.80, 1.402], [0.55, 1.45], [0, 1.47]]); b.add(hoed.geo(28, 9), 0xff4b4b, { b: B.hoed, g: 0.5 }); b.add(dicht.geo(18, 2), 0xffd0a8, { b: B.hoed, g: 0 });
      for (const [a, v, x, y] of [[0.62, 0.66, 0.13, 0.10], [-0.12, 0.70, 0.17, 0.12], [-0.95, 0.65, 0.12, 0.10], [1.35, 0.72, 0.09, 0.10], [0.25, 0.86, 0.06, 0.045], [-0.62, 0.86, 0.05, 0.04]]) b.add(hoed.plak(FA + a, v, rondje(x, y), 0.012, 13), 0xfff4e4, { ...LOS, b: B.hoed });
      // gezicht: grote ogen, opgetrokken wenkbrauwen, bolle wangen en op elkaar geklemde tanden
      for (const s of [-1, 1]) { const L = s < 0, e = L ? 'eL' : 'eR'; oog(b, { p: N[e].slice(1), r: L ? 0.165 : 0.150, dir: [FD[0] + FR[0] * s * 0.12, 0.05, FD[2] + FR[2] * s * 0.12], bw: B[e], bp: B[L ? 'pL' : 'pR'], huid: H, lid: 0.12, scheef: -s * 0.25, pr: 0.42, kijk: [0.10, 0.12] });
        b.add(loftH([[...face(s * 0.07, L ? 1.36 : 1.335, 0.44), 0.026], [...face(s * 0.17, L ? 1.355 : 1.325, 0.46), 0.036], [...face(s * 0.29, L ? 1.29 : 1.265, 0.41), 0.014]], { seg: 6, div: 2 }), 0x4a2a6e, { b: B.brow, j: DUN, g: 0 }); b.ell(0xff9a8a, face(s * 0.255, 0.90, 0.31), [0.095, 0.078, 0.07], { ...LOS, b: B.mond, r: [0, RY, 0], gl: 0, seg: [12, 7] }); }
      b.add(loftH([[...face(0.005, 1.02, 0.38), 0.05], [...face(0.03, 0.985, 0.48), 0.085, 0.08], [...face(0.04, 0.955, 0.53), 0.07]], { seg: 10, div: 2 }), HD, { b: B.lijf, g: 0.7 });
      { const M = (P, dz, h, o = {}) => { const m = plaat(P, 0.03, 0.006); m.rotateY(RY); b.add(m, h, { b: B.mond, p: face(0.01, 0.815, 0.415 + dz), ...o }); }; M([[-0.155, 0.045], [-0.05, 0.040], [0.08, 0.055], [0.165, 0.030], [0.150, -0.045], [0.03, -0.062], [-0.12, -0.055]], 0, 0x2a0a2c, { ...LOS, gl: 0 }); M([[-0.128, 0.030], [0, 0.026], [0.135, 0.022], [0.122, -0.030], [0.01, -0.042], [-0.10, -0.036]], 0.022, 0xffffff, LOS); for (const u of [-0.06, 0.01, 0.075]) M([[u - 0.006, 0.026, 1], [u + 0.006, 0.026, 1], [u + 0.003, -0.034, 1], [u - 0.003, -0.034, 1]], 0.030, 0x8d6fcc, { ...LOS, gl: 0 }); }
      // armen: schouder, elleboog naar buiten, platte handen met vingers tegen het ijzer
      for (const s of [-1, 1]) { const k = B[s < 0 ? 'aL' : 'aR'], F = (u, y, d, r, q) => [...face(s * u, y, d), r, q ?? r]; b.add(loftH([F(0.25, 0.84, 0.02, 0.095), F(0.47, 0.98, 0.12, 0.118), F(0.63, 1.24, 0.20, 0.088), F(0.70, 1.48, 0.26, 0.112), F(0.665, 1.72, 0.32, 0.070), F(0.68, 1.86, 0.37, 0.118, 0.085), F(0.705, 1.98, 0.42, 0.095, 0.07)], { seg: 9, div: 2, kap: [0, 0.8] }), H, { b: k, g: 0.3 }); for (const [u0, u1, y1, d1, r] of [[0.63, 0.57, 2.13, 0.58, 0.047], [0.70, 0.71, 2.19, 0.55, 0.052], [0.77, 0.84, 2.13, 0.46, 0.046]]) b.add(loftH([F(u0, 1.93, 0.40, r * 1.08), F((u0 + u1) / 2, (1.95 + y1) / 2, (0.46 + d1) / 2 + 0.03, r), F(u1, y1, d1, r * 0.86)], { seg: 6, div: 1 }), H, { b: k, j: DUN, g: 0.3 }); b.add(loftH([F(0.64, 1.82, 0.37, 0.05), F(0.53, 1.88, 0.46, 0.052), F(0.46, 1.98, 0.52, 0.038)], { seg: 6, div: 1 }), H, { b: k, j: DUN, g: 0.3 }); }
      // benen: door de knieën, stevige werklaarzen
      for (const [f, s] of [['fL', 1], ['fR', -1]]) { const z = 0.18 * s, k = B[f]; b.add(loftH([[-0.02, 0.55, z, 0.165], [0.08, 0.40, z + 0.05 * s, 0.148], [0.0, 0.24, z + 0.04 * s, 0.11]], { seg: 11, div: 2 }), 0x4452ff, { b: k, g: 0.2 }); laarsH(b, k, 0, z + 0.04 * s, 0.215, { c: 0x8a4a28, om: 0xc89060, s: 0.94 }); }
      // bom: gietijzer met gietnaad, butsen en een zwaar uitgezakte onderkant
      const bom = opp([[0, BY + 0.93], [0.34, BY + 0.87], [0.70, BY + 0.62], [0.92, BY + 0.20], [0.955, BY - 0.18], [0.80, BY - 0.60], [0.46, BY - 0.87], [0, BY - 0.95]]); b.add(bom.geo(36, 14), IJ, { b: B.bom, g: 0 });
      b.add(bom.geo(32, 1, 0.560, 0.585, 0.014), 0x4a2a6e, { ...LOS, b: B.bom, gl: 0 });
      b.add(bom.plak(PI / 2 + 0.52, 0.29, (t) => { const x = Math.cos(t), y = Math.sin(t); return [x * 0.30 + 0.05 * y * y, y * (0.115 + 0.035 * x)]; }, 0.012, 18, 0.62), 0xc4d0ea, { ...LOS, b: B.bom, gl: 0.8 }); b.add(bom.plak(PI / 2 + 0.98, 0.45, rondje(0.05, 0.085), 0.012, 10), 0xc4d0ea, { ...LOS, b: B.bom, gl: 0.8 });
      for (const [a, v, x, y, r] of [[0.75, 0.72, 0.10, 0.035, 0.5], [-0.50, 0.30, 0.085, 0.03, -0.4]]) { b.add(bom.plak(PI / 2 + a, v, rondje(x, y), 0.010, 10, r), 0x5a6480, { ...LOS, b: B.bom, gl: 0 }); }
      { const t = -0.17, h = [0.17, BY, 0]; b.add(opp([[0.36, 0.80], [0.32, 0.91], [0.25, 0.97], [0.25, 1.05], [0.32, 1.08], [0.32, 1.16], [0.22, 1.19], [0, 1.17]].reverse()).geo(20, 14), 0xb4c0d8, { b: B.bom, p: h, r: [0, 0, t], g: 0.8, c2: 0x5a6480, gy: [BY + 0.80, BY + 1.02] }); }
      b.add(loftH([[0.18, BY + 1.06, 0, 0.082], [0.27, BY + 1.30, 0.02, 0.078], [0.42, BY + 1.45, 0.04, 0.074], [0.62, BY + 1.44, 0.05, 0.060]], { seg: 7, div: 5, f: (u, h) => 1 + 0.14 * Math.sin(u * 40 + h) }), 0xffd0a8, { b: B.lont, j: DUN, g: 0 });
      for (const [R, r, c, z, gl] of [[0.37, 0.17, 0xff9226, 0, 0.9], [0.24, 0.12, 0xffcf2e, 0.05, 1], [0.12, 0.07, 0xffffff, 0.09, 1]]) b.add(plaat(vonkVorm(6, R, r, z * 6), 0.05, 0.01), c, { b: B.vonk, p: [0.62, BY + 1.44, 0.07 + z], g: 0, gl, ...(z ? LOS : {}) });
      // waarschuwingsbord op de romp
      { const a = FA - 0.125, v = 0.50, P = (r, u, h, o = {}) => b.add(bom.plak(a, v, r, u, 20), h, { b: B.doods, ...LOS, ...o }); P(rondje(0.40), 0.020, 0xfff0d8, { j: DUN, gl: 0 }); P(rondje(0.335), 0.034, 0xff4b4b, { gl: 0.7 }); P((t) => { const x = Math.cos(t), y = Math.sin(t); return [x * (0.038 + 0.020 * (y + 1)), 0.070 + y * 0.145]; }, 0.046, 0xffffff, { gl: 1 }); b.add(bom.plak(a, v + 0.074, rondje(0.047), 0.046, 14), 0xffffff, { b: B.doods, ...LOS, gl: 1 }); }
      b.add(loftH([[...face(-0.52, 1.27, 0.30), 0.006], [...face(-0.52, 1.20, 0.30), 0.045], [...face(-0.52, 1.15, 0.30), 0.052]], { seg: 9, div: 2 }), 0x56e6e6, { b: B.drup, j: DUN, g: 1, gl: 0.3 });
    });
    return rigActor(new Rig(g, N), { start: 'loop', r: 1.0, cy: 1.6, anim(n, dt, t, k, s) {
      // elke stap valt het gewicht in zijn knieën; de bom komt net later aan en veert na. Soms dreigt hij om te kieperen en vangt hij hem op.
      const w = t * 16.5, q = Math.sin(w), d = w / PI + 0.15, z1 = zak(d), z2 = zak(d - 0.13), wi = fr(t / 3.7), kan = wi > 0.62 ? Math.sin((wi - 0.62) / 0.38 * PI) : 0, zw = 0.055 * Math.sin(w * 0.5 - 0.7) + 0.13 * kan * Math.sin((wi - 0.62) * 24);
      n.lijf.y = 0.06 - 0.12 * z1; n.lijf.sy = 1.02 - 0.09 * z1; n.lijf.sx = n.lijf.sz = 1 + 0.05 * z1; n.lijf.rz = -0.05 + 0.03 * q - 0.45 * zw; n.hoed.sy = 1.04 - 0.16 * z2; n.hoed.sx = n.hoed.sz = 1 + 0.05 * z2; n.hoed.rz = 0.3 * zw;
      n.bom.y = 0.05 - 0.09 * z2; n.bom.rz = zw; n.bom.sy = 1 - 0.025 * z2; n.bom.sx = n.bom.sz = 1 + 0.018 * z2; const r = clamp((0.05 - 0.09 * z2) / 1.0, -0.1, 0.1); n.aL.sy = 1 + r - 0.5 * zw; n.aR.sy = 1 + r + 0.5 * zw; n.aL.rz = n.aR.rz = 0.75 * zw;
      stapH(n, w, 0.17, 0.17);
      const p = Math.pow(0.5 + 0.5 * Math.sin(t * 9), 4); n.doods.sx = n.doods.sy = n.doods.sz = 0.90 + 0.16 * p; n.doods.x = 0.02 * p; n.doods.z = 0.03 * p;
      const tel = Math.floor(t * 14), v = 0.85 + 0.45 * hash(tel); n.vonk.sx = n.vonk.sy = v; n.vonk.rz = hash(tel + 5) * TAU; n.lont.rz = -0.8 * zw + 0.06 * Math.sin(w - 1.4);
      const kn = knipper(t, 2.9); n.eL.sy = n.eR.sy = kn; n.pL.y = n.pR.y = 0.02 + 0.03 * kan; n.pL.x = n.pR.x = 0.015; n.brow.y = 0.02 * z1 + 0.045 * kan; n.mond.sx = 1 + 0.08 * z1; n.mond.sy = 1 + 0.16 * z1 + 0.25 * kan;
      const u = fr(t * 0.85), dr = u < 0.5 ? u / 0.5 : 0; n.drup.x = -0.55 * dr; n.drup.y = 0.55 * dr - 1.3 * dr * dr; n.drup.rz = -0.6 * dr; n.drup.sx = n.drup.sy = n.drup.sz = u < 0.5 ? Math.min(1, dr * 5) * (1 - sst(0.8, 1, dr)) + 0.001 : 0.001;
    } });
  },
  cocon() {   // spinrag om Snuf heen: windingen om zijn lijf, een paar schuin over zijn hoed, en wapperende draden
    const N = { lijf: [null, 0, 0.9, 0], d1: ['lijf', -0.5, 1.0, 0], d2: ['lijf', -0.5, 0.6, 0] }, B = Rig.bones(N);
    const g = geoOf('cocon', (b) => {
      const lus = (y, rx, rz, tilt, r, c, k = 0) => b.tube(c, Array.from({ length: 19 }, (_, i) => { const a = i / 18 * TAU; return [Math.cos(a) * rx * Math.cos(tilt), y + Math.cos(a) * rx * Math.sin(tilt) + 0.03 * Math.sin(a * 3 + k), Math.sin(a) * rz, r]; }), { b: B.lijf, seg: 7, div: 1, gl: 0.15 });
      for (let i = 0; i < 7; i++) { const y = 0.10 + i * 0.135, w = 0.40 + 0.20 * Math.sin((i + 0.8) / 7.4 * PI); lus(y, w, w * 0.95, (i % 2 ? -1 : 1) * (0.10 + 0.08 * hash(i)), 0.085, i % 3 === 1 ? 0xd9cdf6 : 0xf6f2ff, i); }
      lus(1.30, 0.78, 0.74, 0.55, 0.055, 0xf6f2ff, 1); lus(1.36, 0.80, 0.74, -0.42, 0.055, 0xd9cdf6, 2); lus(1.62, 0.70, 0.66, 0.12, 0.05, 0xf6f2ff, 3);
      b.tube(0xf6f2ff, [[-0.5, 1.0, 0, 0.05], [-1.0, 1.15, 0, 0.04], [-1.6, 1.05, 0, 0.012]], { b: B.d1, seg: 6 }); b.tube(0xd9cdf6, [[-0.5, 0.6, 0.1, 0.05], [-0.95, 0.5, 0.1, 0.04], [-1.35, 0.62, 0.1, 0.012]], { b: B.d2, seg: 6 });
    });
    return rigActor(new Rig(g, N), { start: 'om', r: 1, cy: 1, anim(n, dt, t, k) { const q = 1 + 0.5 * Math.exp(-k * 14); n.lijf.sx = n.lijf.sz = q + 0.035 * Math.sin(t * 24); n.lijf.sy = 1 + 0.02 * Math.sin(t * 19); n.d1.rz = 0.35 * Math.sin(t * 13); n.d2.rz = 0.4 * Math.sin(t * 15 + 1); } });
  },
  spin() {   // kruisspin: achterlijf boven, kop met kaken naar beneden, acht gelede poten; haalt met zijn voorpoten de draad in
    const N = { lijf: [null, 0, 1.5, 0], abd: ['lijf', 0, 1.7, 0], kL: ['lijf', -0.16, 0.86, 0.2], kR: ['lijf', 0.16, 0.86, 0.2] };
    const P = [[[0.30, 0.86], [1.02, 0.52], [0.72, -0.12], [0.16, -0.42]], [[0.40, 1.02], [1.42, 1.02], [1.86, 0.30], [1.92, -0.40]], [[0.42, 1.22], [1.42, 1.78], [2.10, 1.52], [2.46, 0.92]], [[0.34, 1.42], [1.02, 2.42], [1.62, 2.98], [1.76, 3.62]]];
    for (let i = 0; i < 4; i++) for (const q of [-1, 1]) N['p' + i + (q < 0 ? 'L' : 'R')] = ['lijf', q * P[i][0][0], P[i][0][1], 0.1]; const B = Rig.bones(N), BR = 0xa4582c, LI = 0xf2c98a, DO = 0x4a2018;
    const g = geoOf('spin', (b) => {
      // achterlijf: druppelvorm met een roestbruin blad, lichte rand en het kruis van de kruisspin
      const C = (h) => new THREE.Color(h), KL = { roest: C(0x7a2412), diep: C(0xb4551c), licht: C(0xffb44e) }, blad = (w) => 0.60 * Math.pow(Math.max(0, 1 - w * w), 0.62) * (0.84 + 0.16 * Math.cos(w * 15 + 0.6));
      b.add(blobGeo((x, y, z) => [x * 0.86 * (1 - 0.22 * y), 2.42 + y * 0.98, z * 0.8 * (1 - 0.2 * y)], 72, 48), 0xef8f2c, { b: B.abd, g: 0.8, paint: (x, y, z) => { const w = (y - 2.42) / 0.98, d = Math.abs(x) - blad(w); if (z < 0) return [KL.diep, 0.6]; return d < 0 ? [KL.roest, 1] : [KL.licht, 0.35 * sst(1.9, 3.0, y)]; } });
      const V = (x, y) => { const w = (y - 2.42) / 0.98, k = 1 - 0.21 * w, r = Math.max(0, 1 - w * w - (x / (0.86 * k)) ** 2); return [x, y, 0.8 * k * Math.sqrt(r) + 0.01]; };
      // strakke lichte rand om het blad en vlammetjes op de flank
      for (const q of [-1, 1]) { b.tube(0xffe2a4, Array.from({ length: 22 }, (_, i) => { const w = -0.90 + i / 21 * 1.80, p = V(q * Math.min(blad(w), 0.80 * (1 - 0.21 * w) * Math.sqrt(1 - w * w)), 2.42 + 0.98 * w); return [...p, 0.036]; }), { b: B.abd, seg: 6, div: 2, gl: 0.1 }); for (const [y, a, c] of [[2.78, 0.60, 0.72], [2.50, 0.66, 0.80], [2.22, 0.64, 0.80], [1.96, 0.56, 0.72]]) b.tube(0xa8400f, [[...V(q * a, y - 0.03), 0.012], [...V(q * (a + c) / 2, y + 0.03), 0.045], [...V(q * c, y + 0.03), 0.02]], { b: B.abd, seg: 6, div: 2 }); }
      // het kruis: druppels die naar buiten kleiner worden
      for (const [x, y, rx, ry] of [[0, 3.04, 0.075, 0.10], [0, 2.83, 0.095, 0.12], [0, 2.60, 0.115, 0.13], [0, 2.36, 0.085, 0.13], [0, 2.12, 0.065, 0.11], [0, 1.92, 0.05, 0.07], [-0.20, 2.63, 0.105, 0.075], [0.20, 2.63, 0.105, 0.075], [-0.36, 2.68, 0.06, 0.05], [0.36, 2.68, 0.06, 0.05]]) b.ell(0xfff4d6, V(x, y), [rx, ry, 0.04], { b: B.abd, gl: 0.2 });
      b.ell(0xffffff, V(-0.38, 3.04), [0.10, 0.05, 0.03], { b: B.abd, r: [0, -0.4, 0.75], gl: 0.6 }); b.ell(0xffffff, V(-0.56, 2.80), [0.035, 0.05, 0.03], { b: B.abd, gl: 0.6 });
      b.ell(DO, [0, 3.38, 0.02], [0.15, 0.14, 0.15], { b: B.abd, g: 0.5 }); for (const q of [-1, 1]) b.ell(BR, [q * 0.09, 3.47, 0.06], [0.05, 0.10, 0.05], { b: B.abd, r: [0, 0, -q * 0.3] });
      // kopborststuk
      b.ell(BR, [0, 1.14, 0.02], [0.47, 0.52, 0.42], { b: B.lijf, g: 0.5, c2: DO, gy: [0.7, 1.3], seg: [20, 14] }); b.ell(LI, [0, 1.36, 0.385], [0.07, 0.15, 0.05], { b: B.lijf }); for (const q of [-1, 1]) for (const [a, c] of [[0.10, 1.50], [0.20, 1.36]]) b.tube(LI, [[q * a, c - 0.06, 0.40 - a * 0.25, 0.022], [q * (a + 0.16), c + 0.01, 0.32 - a * 0.35, 0.03]], { b: B.lijf, seg: 6, div: 1 });
      // acht glimmende oogjes: twee grote, zes kleine
      for (const [x, y, r] of [[-0.14, 0.95, 0.125], [0.14, 0.95, 0.125], [-0.33, 1.0, 0.07], [0.33, 1.0, 0.07], [-0.10, 1.14, 0.06], [0.10, 1.14, 0.06], [-0.26, 1.15, 0.05], [0.26, 1.15, 0.05]]) { const z = 0.42 * Math.sqrt(Math.max(0.1, 1 - (x / 0.47) ** 2 - ((y - 1.14) / 0.52) ** 2)) + 0.03; if (r > 0.1) b.ell(0xffa62e, [x, y, z - 0.035], r * 1.22, { b: B.lijf, g: 0.8 }); b.ell(0x140a1c, [x, y, z], r, { b: B.lijf, g: 1 }); b.ell(0xffffff, [x + r * 0.3, y + r * 0.35, z + r * 0.85], r * 0.3, { b: B.lijf, gl: 1, seg: [7, 5] }); }
      // kaken met gifhaken
      for (const q of [-1, 1]) { const k = B[q < 0 ? 'kL' : 'kR']; b.ell(DO, [q * 0.16, 0.66, 0.26], [0.15, 0.25, 0.16], { b: k, g: 0.7 }); b.tube(0x1c0c18, [[q * 0.17, 0.50, 0.30, 0.085], [q * 0.20, 0.32, 0.32, 0.06], [q * 0.08, 0.17, 0.32, 0.012]], { b: k, seg: 8, g: 1 }); }
      for (const q of [-1, 1]) b.tube(LI, [[q * 0.30, 0.80, 0.28, 0.07], [q * 0.46, 0.58, 0.36, 0.075], [q * 0.36, 0.32, 0.38, 0.055]], { b: B[q < 0 ? 'kL' : 'kR'], seg: 8 });      // tasters
      // poten: dij, knie, geringd scheenbeen, dunne voet
      for (let i = 0; i < 4; i++) for (const q of [-1, 1]) { const k = B['p' + i + (q < 0 ? 'L' : 'R')], z = 0.1 + 0.05 * (1.5 - i), p = P[i].map(([x, y]) => [q * x, y, z]), m = (a, c, t) => a.map((v, j) => lerp(v, c[j], t));
        b.tube(BR, [[...p[0], 0.12], [...m(p[0], p[1], 0.5), 0.145], [...p[1], 0.10]], { b: k, seg: 9 }); b.ell(DO, p[1], 0.125, { b: k });
        b.tube(LI, [[...p[1], 0.10], [...p[2], 0.08]], { b: k, seg: 8, div: 1 }); for (const t of [0.30, 0.72]) b.tube(BR, [[...m(p[1], p[2], t - 0.10), 0.112], [...m(p[1], p[2], t + 0.10), 0.106]], { b: k, seg: 8, div: 1 });
        for (const [a, c, u, w] of [[p[0], p[1], 0.45, 0.13], [p[0], p[1], 0.78, 0.115], [p[1], p[2], 0.18, 0.10], [p[1], p[2], 0.52, 0.09], [p[1], p[2], 0.88, 0.08]]) { const o = m(a, c, u), L = Math.hypot(c[0] - a[0], c[1] - a[1]), dx = (c[0] - a[0]) / L, dy = (c[1] - a[1]) / L; for (const v of [-1, 1]) b.tube(DO, [[o[0] - dy * v * w * 0.7, o[1] + dx * v * w * 0.7, z, 0.022], [o[0] - dy * v * (w + 0.10) + dx * 0.07, o[1] + dx * v * (w + 0.10) + dy * 0.07, z, 0.004]], { b: k, seg: 4, div: 1 }); }      // haartjes
        b.ell(DO, p[2], 0.095, { b: k }); b.tube(BR, [[...p[2], 0.075], [...p[3], 0.03]], { b: k, seg: 7, div: 1 }); }
    });
    const S = rigActor(new Rig(g, N), { start: 'zweef', r: 1.2, cy: 1.3, anim(n, dt, t, k, s, q) {
      const haal = s.action === 'zwaai', eet = s.action === 'hap', los = s.action === 'los', hap = haal ? q.hap || 0 : 0;
      s.ph = (s.ph || 0) + dt * (haal ? 9 + 9 * hap : 2.4); n.lijf.y = haal ? 0.05 * Math.sin(s.ph * 2) : eet ? -0.22 * Math.exp(-k * 5) + 0.06 * Math.sin(t * 26) : los ? 0.4 * Math.exp(-k * 4) * Math.sin(k * 20) : 0.14 * Math.sin(t * 2.2);
      const w = s.web; if (w) { const v = haal ? 0.018 + 0.02 * hap : 0.008; w.rotation.z = v * Math.sin(s.ph * 1.0); w.scale.set(1 - v * Math.sin(s.ph * 2), 1 + v * 1.4 * Math.sin(s.ph * 2), 1); w.position.y = 4.55 + n.lijf.y * 0.5; } n.abd.sx = n.abd.sz = 1 + 0.03 * Math.sin(t * 3) + (eet ? 0.10 * Math.sin(Math.min(1, k * 2.5) * PI) : 0); n.abd.rz = 0.04 * Math.sin(t * 1.7);
      const open = haal ? 0.10 + 0.55 * hap : eet ? 0.30 + 0.30 * Math.sin(t * 26) : los ? 0.5 * Math.exp(-k * 3) : 0.06 + 0.05 * Math.sin(t * 2.6); n.kL.rz = -open; n.kR.rz = open;
      for (let i = 0; i < 4; i++) for (const z of [-1, 1]) { const p = n['p' + i + (z < 0 ? 'L' : 'R')]; if (!i && haal) { const w = Math.sin(s.ph + (z > 0 ? PI : 0)); p.y = 0.16 * w; p.rz = z * (0.10 - 0.16 * w); } else p.rz = z * ((haal ? 0.05 : 0.07) * Math.sin(t * (haal ? 5 : 1.9) + i * 1.7 + z) + (eet ? -0.16 + 0.06 * Math.sin(t * 20 + i) : 0) + (los ? 0.35 * Math.exp(-k * 3) : 0)); }
    } }); S.web = new THREE.Mesh(webGeo(), webMat()); S.web.position.set(0, 4.55, -1.2); S.web.renderOrder = -1; S.web.frustumCulled = false; S.root.add(S.web); S.webStuk = (v) => { S.web.geometry = webGeo(v); };
    // de hangdraad: loopt van zijn achterpoten langs zijn lijf naar beneden en eindigt in een kleverige knoop; wiegt zacht, het eind komt achteraan
    const dr = S.draad = new THREE.Mesh(draadGeo(), webMat()); { const kn = new THREE.Mesh(_kn, dr.material); kn.position.set(0, -1, 0.02); kn.frustumCulled = false; dr.add(kn); } dr.position.set(0, 0.35, 0.3); dr.frustumCulled = false; dr.visible = false; S.root.add(dr);
    S.hang = (L, dt, t) => { dr.visible = L > 0; if (!L) return; dr.scale.set(1, L + 0.35, 1); dr.rotation.z = 0.028 * Math.sin(t * 1.5); dr.children[0].scale.set(1, 1 / (L + 0.35), 1); dr.children[0].rotation.z = 0.10 * Math.sin(t * 1.5 - 0.9); }; return S;
  },
  vuurvogel() {   // onze vuurvogel: glad lijf, brede waaiers van grote veren, stevige haaksnavel
    const N = { lijf: [null, 0, 1.25, 0], kop: ['lijf', 0.72, 1.72, 0], bek: ['kop', 1.28, 1.98, 0.05], vN: ['lijf', 0.12, 1.62, 0.34], tN: ['vN', -0.12, 2.46, 0.34], vV: ['lijf', 0.12, 1.62, -0.34], tV: ['vV', -0.12, 2.46, -0.34], s1: ['lijf', -0.85, 1.02, 0], s2: ['lijf', -0.85, 1.02, 0], s3: ['lijf', -0.85, 1.02, 0], poot: ['lijf', 0.05, 0.8, 0], kuif: ['kop', 0.86, 2.28, 0], lid: ['kop', 1.09, 2.13, 0.34] }, B = Rig.bones(N), RO = 0xff4b4b, OR = 0xff9226, GO = 0xffcf2e, BL = 0x2f86f0, PA = 0x4452ff, IN = 0x1a0b38;
    const g = geoOf('vuurvogel', (b) => {
      const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
      // veer: gebogen blad vanaf (x, y) onder hoek a met lengte l en breedte w; krom = buiging, de punt in een tweede kleur met een V-rand
      const veer = (k, x, y, z, a, l, w, krom, c, c2, o = {}) => { const P = []; for (let i = 0; i < 5; i++) { const u = i / 4, h = a + krom * (u - 0.35), r = l * u; P.push([x + Math.cos(h) * r, y + Math.sin(h) * r, z, w * [0.42, 0.80, 1.0, 0.86, 0.34][i], 0.045]); } const q = { seg: 8, n: 8, k0: 0, k1: 0.95 }, g1 = o.g ?? 0.62; if (!c2) { b.add(vlees(P, q), c, { b: k, g: 0 }); return; } b.add(vlees(P, { ...q, tot: g1, v: 0.09 }), c, { b: k, g: 0 }); b.add(vlees(P, { ...q, van: g1, v: 0.09 }), c2, { b: k, g: 0 });
        if (o.as) ink(streep(null, [[P[0][0], P[0][1], 0.006], [P[2][0], P[2][1], 0.013], [(P[3][0] * 2 + P[4][0]) / 3, (P[3][1] * 2 + P[4][1]) / 3, 0.004]], { z: z + 0.04, m: 4 }), k); };
      // staart: drie lange sierveren met een oogvlek, korte dekveren eroverheen
      veer(B.s1, -0.72, 1.08, -0.12, PI - 0.16, 2.35, 0.19, -0.30, RO, GO, { g: 0.66 }); veer(B.s3, -0.72, 0.98, -0.04, PI + 0.38, 2.0, 0.18, 0.26, RO, OR, { g: 0.6 }); veer(B.s2, -0.72, 1.03, 0.06, PI + 0.07, 2.85, 0.215, -0.12, OR, GO, { g: 0.70, as: 1 });
      veer(B.s1, -0.62, 1.12, 0.12, PI - 0.10, 1.15, 0.15, -0.2, PA); veer(B.s3, -0.62, 0.98, 0.13, PI + 0.32, 1.05, 0.15, 0.2, PA); veer(B.s2, -0.60, 1.05, 0.17, PI + 0.10, 1.30, 0.16, 0, BL);
      // vleugels: armpennen aan de arm, handpennen in een waaier vanaf de pols, dekveren als één zachte rand eroverheen
      for (const [v, t, z, q] of [['vV', 'tV', -0.34, -1], ['vN', 'tN', 0.34, 1]]) {
        const zz = (i) => z - q * 0.02 * i; [[3.02, 1.00], [2.80, 1.28], [2.58, 1.50], [2.38, 1.66]].forEach(([a, l], i) => veer(B[v], -0.02 - 0.02 * i, 1.62 + 0.17 * i, zz(4 - i), a, l, 0.205, 0.28, RO, OR, { g: 0.66 }));
        [[2.36, 1.42], [2.14, 1.62], [1.92, 1.74], [1.70, 1.72], [1.47, 1.52]].forEach(([a, l], i) => veer(B[t], -0.12 + 0.035 * i, 2.36 + 0.03 * i, zz(3 - i * 0.8), a, l, 0.185, 0.24, OR, GO, { g: 0.56, as: q > 0 && i === 2 }));
        // arm en dekveren
        b.add(vlees([[0.16, 1.50, z * 0.8, 0.30, 0.17], [0.05, 1.86, z, 0.255, 0.12], [-0.03, 2.22, z, 0.20, 0.10], [-0.04, 2.58, z, 0.12, 0.08]], { seg: 14, n: 8 }), BL, { b: B[v], g: 0.2 });
        if (q > 0) for (const [k, x, y, a, l] of [['vN', -0.10, 1.86, 2.75, 0.50], ['vN', -0.12, 2.12, 2.50, 0.52], ['tN', -0.10, 2.40, 2.22, 0.50]]) veer(B[k], x, y, z + 0.075, a, l, 0.135, 0.2, PA); else veer(B.vV, -0.10, 2.0, z + 0.06, 2.6, 0.6, 0.2, 0.2, PA);
      }
      // poten: bevederde dij, loopbeen met kniknop, drie tenen met een nagel
      for (const z of [-0.2, 0.24]) { b.add(vlees([[-0.06, 0.92, z, 0.20, 0.18], [0.0, 0.68, z, 0.145], [0.05, 0.52, z, 0.075]], { seg: 10, n: 5 }), BL, { b: B.poot, g: 0 }); b.add(vlees([[0.04, 0.58, z, 0.052], [0.09, 0.38, z, 0.045], [0.12, 0.20, z, 0.058]], { seg: 8, n: 5 }), GO, { b: B.poot, g: 0 }); for (const [dx, dy, e] of [[0.33, -0.06, 0.05], [0.16, -0.17, 0.1], [-0.22, -0.08, 0]]) b.add(vlees([[0.12, 0.21, z, 0.050], [0.12 + dx * 0.55, 0.23 + dy * 0.35, z + e, 0.046], [0.12 + dx, 0.18 + dy, z + e, 0.014]], { seg: 7, n: 4 }), GO, { b: B.poot, g: 0 }); }
      // lijf: ronde borst, slanke stuit, hals die doorloopt in de kop; warme bef over de borst
      const lijf = vlees([[-1.02, 1.04, 0, 0.10, 0.14], [-0.62, 1.04, 0, 0.30, 0.34], [-0.12, 1.13, 0, 0.50, 0.50], [0.32, 1.32, 0, 0.51, 0.52], [0.64, 1.64, 0, 0.36, 0.40], [0.82, 1.92, 0, 0.31, 0.33]], { seg: 22, n: 18 }); b.add(lijf, BL, { b: B.lijf, g: 0.3 });
      ink(druk([lijf], [[0.96, 1.62], [0.72, 1.56], [0.50, 1.36], [0.34, 1.10], [0.10, 0.92], [0.16, 0.74], [0.48, 0.80], [0.80, 1.06], [0.95, 1.36]], { c: [0.60, 1.20], r: 5 }), B.lijf, OR);
      for (const [x, y] of [[0.44, 1.16], [0.64, 1.36], [0.58, 1.02]]) ink(streep([lijf], [[x - 0.09, y + 0.05, 0.004], [x, y - 0.035, 0.020], [x + 0.10, y + 0.03, 0.004]], { d: 0.03, sch: 1 }), B.lijf, OR); for (const [x, y] of [[-0.42, 1.16], [-0.20, 0.96], [-0.52, 0.93]]) ink(streep([lijf], [[x - 0.11, y + 0.05, 0.004], [x, y - 0.045, 0.024], [x + 0.11, y + 0.04, 0.004]], { sch: 1 }), B.lijf, BL);
      // kuif, kop, snavel
      for (const [a, l, c, z, h] of [[2.60, 0.72, OR, -0.06, 0.5], [2.16, 0.98, RO, -0.02, 0.55], [1.72, 0.92, RO, 0.02, 0.6]]) veer(B.kuif, 0.90, 2.18, z, a, l, 0.125, h, c, GO, { g: 0.55 });
      const kop = vlees([[0.70, 1.86, 0, 0.30, 0.30], [0.90, 2.03, 0, 0.375, 0.35], [1.12, 2.06, 0, 0.33, 0.31], [1.26, 2.04, 0, 0.22, 0.22]], { seg: 22, n: 9 }); b.add(kop, BL, { b: B.kop, g: 0.3 });
      ink(druk([kop], [[0.90, 2.12], [1.02, 2.27], [1.20, 2.25], [1.33, 2.10], [1.25, 1.92], [1.08, 1.86], [0.94, 1.95]]), B.kop, 0xffffff);
      const oog = zet(bol(22, 6), [1.10, 2.11, 0.33], [0.135, 0.150, 0.06]); b.add(oog, IN, { b: B.kop, g: 0 }); ink(druk([oog], [[1.03, 2.06], [1.07, 2.015], [1.14, 2.01], [1.19, 2.06], [1.13, 2.055]], { d: 0.02 }), B.kop, OR, 0.5); ink(druk([oog], vlekje(1.065, 2.175, 0.042, 0.038, 0.4, 2, 7), { d: 0.02 }), B.kop, 0xffffff, 1); ink(druk([oog], vlekje(1.15, 2.125, 0.015, 0.015, 0, 1, 6), { d: 0.02 }), B.kop, 0xffffff, 1);
      b.add(zet(bol(20, 6), [1.10, 2.11, 0.36], [0.155, 0.170, 0.06]), BL, { b: B.lid, g: 0 }); ink(streep(null, [[0.92, 2.17, 0.005], [0.98, 2.275, 0.020], [1.11, 2.315, 0.022], [1.23, 2.265, 0.006]], { z: 0.43 }), B.kop);
      const sn = vlees([[1.24, 2.05, 0.04, 0.20, 0.17], [1.46, 2.075, 0.04, 0.165, 0.14], [1.68, 2.00, 0.04, 0.115, 0.10], [1.80, 1.86, 0.04, 0.060, 0.06], [1.81, 1.72, 0.04, 0.014, 0.02]], { seg: 14, n: 12, k0: 0.3 }); b.add(sn, GO, { b: B.kop, g: 0.65 }); ink(streep([sn], [[1.33, 2.00, 0.006], [1.40, 1.985, 0.013], [1.47, 2.00, 0.004]], { d: 0.02 }), B.kop, OR); ink(druk([sn], vlekje(1.39, 2.12, 0.030, 0.016, 0.3, 1)), B.kop);
      b.add(vlees([[1.20, 1.92, 0.03, 0.115, 0.13], [1.42, 1.885, 0.03, 0.085, 0.10], [1.60, 1.865, 0.03, 0.022, 0.04]], { seg: 10, n: 6, k0: 0.3 }), OR, { b: B.bek, g: 0 });
    });
    return rigActor(new Rig(g, N), { start: 'vlieg', r: 1.5, cy: 1.2, anim(n, dt, t, k, s, q) {
      const slag = s.action === 'slag' && k < 0.32; if (s.action === 'slag' && k <= dt) s.ph = 0; s.ph = (s.ph || 0) + dt * (slag ? 20 : s.action === 'vlieg' ? 9 : 10.5);
      // neerslag snel en breed, opslag trager met gevouwen handpennen; het lijf hangt een tel achter de vleugels aan
      const f = s.ph + 0.35 * Math.sin(s.ph), c = Math.cos(f), a = 0.70 - (slag ? 0.95 : 0.74) * c, naijl = 0.50 * Math.sin(f - 0.35), hang = s.action !== 'vlieg', op = Math.max(0, -Math.sin(f)), zw = Math.sin(f - 0.9);
      n.vN.rx = a; n.vV.rx = -a; n.tN.rx = -naijl; n.tV.rx = naijl; n.vN.rz = 0.12 * c + 0.10 * op; n.vV.rz = 0.12 * c + 0.06 * op; n.tN.rz = 0.20 * op - 0.10 * (1 - op); n.tV.rz = 0.20 * op - 0.06 * (1 - op);
      n.lijf.y = 0.11 * Math.cos(f - 0.5); s.rz = damp(s.rz || 0, clamp((q.vy || 0) * 0.022, -0.35, 0.4), 12, dt); n.lijf.rz = (hang ? s.rz : 0.05 * Math.sin(t * 2)) + 0.025 * zw; s.st = damp(s.st || 0, n.lijf.rz, 5, dt);
      n.kop.rz = -0.6 * n.lijf.rz + 0.04 * Math.sin(t * 3) - 0.04 * zw; n.kuif.rz = 0.12 * Math.sin(f - 1.6) + (slag ? 0.35 : 0) + 0.3 * (n.lijf.rz - s.st); n.bek.rz = slag ? -0.42 : -0.03 - 0.10 * Math.max(0, Math.sin(t * 1.1) - 0.9) * 8;
      ['s2', 's1', 's3'].forEach((v, i) => { n[v].rz = 0.075 * Math.sin(f - 1.2 - i * 0.7) + 0.05 * Math.sin(t * 2.3 - i) - 0.9 * (n.lijf.rz - s.st) - 0.25 * n.lijf.rz + (slag ? [0, -0.10, 0.10][i] : 0); }); n.poot.rz = hang ? -n.lijf.rz : -0.9 + 0.06 * zw;
      const dicht = fr(t / 2.6) > 0.95 ? 1 : 0.001; n.lid.sx = n.lid.sy = n.lid.sz = dicht;
    } });
  },
  kanonkrab() {   // krab met een gietijzeren scheepskanon op een houten affuit, vastgesjord met touw; één grote en één kleine schaar
    const N = { lijf: [null, 0, 0.7, 0], loop: ['lijf', 0, 1.35, 0], eL: ['lijf', 1.00, 1.06, 0.58], eR: ['lijf', 1.22, 1.02, 0.28], pL: ['eL', 1.02, 1.70, 0.74], pR: ['eR', 1.40, 1.64, 0.32], s1: ['lijf', 1.0, 0.66, 0.55], t1: ['s1', 1.80, 1.06, 0.95], s2: ['lijf', 0.92, 0.72, -0.5], p1: [null, 0.36, 0.62, 0.5], p2: [null, 0, 0.62, 0.55], p3: [null, -0.55, 0.62, 0.5], p4: [null, 0.5, 0.62, -0.5], p5: [null, 0, 0.62, -0.5], p6: [null, -0.5, 0.62, -0.5], mond: ['lijf', 0.68, 1.06, 1.0] }, B = Rig.bones(N);
    const g = geoH('kanonkrab', (b) => {
      const c = 0xff4b4b, d = 0xc22a3a, L = 0xffd0a8, IJ = 0x5a6480, KO = 0xffcf2e, HO = 0x8a4a28, HL = 0xc89060, T = 0xfff0d8;
      // schild: breed en gewelfd met een scherpe rand, ribbels achteraan en stompe horens; lichte onderkant
      const vorm = (p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z); p.y += 0.10 * p.x * r * 0.5 + 0.02 * r * Math.sin(a * 7); p.z *= 0.80; p.x += 0.06 * Math.max(0, p.x) * r; return p; }, rug = opp([[0, 1.24], [0.42, 1.20], [0.78, 1.04], [1.02, 0.84], [1.10, 0.70], [1.06, 0.64]], vorm), buik = opp([[1.05, 0.655], [0.90, 0.50], [0.55, 0.40], [0, 0.38]], vorm);
      b.add(rug.geo(24, 7), c, { b: B.lijf, g: 0.3 }); b.add(buik.geo(20, 3), L, { b: B.lijf, g: 0 }); b.add(rug.geo(24, 1, 0.90, 0.985, 0.022), 0xff9226, { ...LOS, b: B.lijf, gl: 0 });
      for (const [a, s] of [[2.55, 1], [2.95, 0.8], [0.25, 0.7]]) { const p = rug.P(a, 0.93), n = rug.N(a, 0.93); b.add(loftH([[p.x - n.x * 0.05, p.y, p.z - n.z * 0.05, 0.11 * s], [p.x + n.x * 0.12 * s, p.y + 0.03, p.z + n.z * 0.12 * s, 0.075 * s], [p.x + n.x * 0.26 * s, p.y + 0.13 * s, p.z + n.z * 0.2 * s, 0.015]], { seg: 8, div: 2 }), c, { b: B.lijf, g: 0.4 }); }
      for (const [a, v, x, y] of [[2.05, 0.66, 0.13, 0.085], [2.42, 0.62, 0.08, 0.06], [1.72, 0.74, 0.06, 0.045]]) b.add(rug.plak(a, v, rondje(x, y), 0.012, 13), 0xffb87a, { ...LOS, b: B.lijf });
      // gezicht: oogstelen, vriendelijke bek, wangetjes
      for (const [e, p, r, lid] of [['eR', 'pR', 0.20, 0.10], ['eL', 'pL', 0.245, 0.20]]) { const [, x, y, z] = N[e], [, X, Y, Z] = N[p]; b.add(loftH([[x - 0.02, y - 0.14, z - 0.06, 0.135], [x + 0.01, y + 0.12, z, 0.085], [X - 0.05, Y - 0.15, Z - 0.05, 0.095], [X - 0.03, Y - 0.02, Z - 0.06, 0.16]], { seg: 9, div: 2 }), c, { b: B[e], g: 0.7 }); oog(b, { p: [X, Y + 0.03, Z], r, dir: [0.55, 0.02, 0.84], bw: B[e], bp: B[p], huid: c, lid, scheef: 0.2, pr: 0.46, kijk: [0.10, 0.05] }); }
      b.add(loftH([[0.44, 1.14, 1.05, 0.016], [0.55, 1.01, 1.05, 0.042], [0.78, 1.00, 1.05, 0.044], [0.95, 1.15, 1.05, 0.016]], { seg: 6, div: 3 }), 0x1a0b38, { ...LOS, b: B.mond, gl: 0 }); b.add(plaat([[-0.05, 0.05, 1], [0.05, 0.05, 1], [0.045, -0.05], [-0.035, -0.055]], 0.03, 0.004), 0xffffff, { ...LOS, b: B.mond, p: [0.70, 0.955, 1.10], s: 1.3, r: [0, 0, 0.03] });
      // scharen: gebogen arm, bolle hand, vaste vinger en een losse duim met knobbels
      const schaar = (k, tk, z, q, x0, y0) => { const X = (x) => x0 + (x - x0) * q, Y = (y) => y0 + (y - y0) * q, P = (a) => a.map(([x, y, dz, r, s]) => [X(x), Y(y), z + dz * q, r * q, (s ?? r) * q]);
        b.add(loftH([[0.96, 0.66, z * 0.55, 0.13], ...P([[1.24, 0.46, 0, 0.115], [1.52, 0.54, 0.04, 0.125]])], { seg: 10, div: 2 }), d, { b: B[k], g: 0.6 });
        b.add(loftH(P([[1.46, 0.58, 0.04, 0.13, 0.12], [1.60, 0.78, 0.06, 0.29, 0.21], [1.62, 1.06, 0.06, 0.30, 0.22], [1.54, 1.36, 0.06, 0.205, 0.16], [1.56, 1.60, 0.05, 0.12, 0.10], [1.70, 1.78, 0.04, 0.03, 0.03]]), { seg: 13, div: 2 }), c, { b: B[k], g: 0.9 });
        b.add(loftH(P([[1.78, 0.98, 0.06, 0.13, 0.13], [1.96, 1.16, 0.06, 0.135, 0.12], [2.00, 1.42, 0.05, 0.095, 0.09], [1.86, 1.66, 0.04, 0.025, 0.025]]), { seg: 10, div: 2 }), c, { b: B[tk], g: 0.9 }); for (const [x, y, r] of [[1.735, 1.40, 0.055], [1.665, 1.55, 0.042]]) b.ell(L, [X(x), Y(y), z + 0.12 * q], r * q, { ...LOS, b: B[k], gl: 0, seg: [8, 6] }); b.ell(L, [X(1.88), Y(1.42), z + 0.13 * q], 0.045 * q, { ...LOS, b: B[tk], gl: 0, seg: [8, 6] });
        if (q > 0.9) for (const [x, y, r] of [[1.47, 0.86, 0.045], [1.55, 0.74, 0.03]]) b.ell(0xffb87a, [X(x), Y(y), z + 0.27 * q], r, { ...LOS, b: B[k], gl: 0, seg: [8, 5] }); };
      schaar('s2', 's2', -0.85, 0.72, 1.0, 0.66); schaar('s1', 't1', 0.92, 1, 1.0, 0.66);
      // poten: dij omhoog, scheen als een sikkel naar een punt
      for (const [k, x, v] of [['p1', 0.34, 0.66], ['p2', -0.10, -0.16], ['p3', -0.58, -0.98]]) { b.add(loftH([[x, 0.60, 0.50, 0.12], [lerp(x, v, 0.55), 0.70, 0.84, 0.125], [v, 0.60, 1.05, 0.085]], { seg: 8, div: 2 }), c, { b: B[k], g: 0.7 }); b.add(loftH([[v - 0.01, 0.64, 1.04, 0.090], [v + 0.10 * Math.sign(v), 0.42, 1.12, 0.085], [v + 0.09 * Math.sign(v), 0.17, 1.12, 0.055], [v - 0.02 * Math.sign(v), 0.0, 1.08, 0.012]], { seg: 8, div: 2, kap: [0.8, 0] }), d, { b: B[k], g: 0.6 }); }
      for (const [k, x, v] of [['p4', 0.5, 0.82], ['p5', 0.0, -0.18], ['p6', -0.5, -0.80]]) b.add(loftH([[x, 0.60, -0.5, 0.10], [v, 0.66, -0.86, 0.10], [v * 1.08, 0.36, -0.96, 0.07], [v, 0.02, -0.92, 0.012]], { seg: 6, div: 1 }), d, { b: B[k], g: 0.4 });
      // affuit: twee gezaagde wangen met nerf, bouten, en een sjorring om het schild
      for (const z of [-0.60, 0.60]) { b.add(plaat([[-0.66, 1.00, 1], [-0.62, 1.22, 1], [-0.36, 1.27, 1], [-0.30, 1.42, 1], [-0.12, 1.50], [0.14, 1.50], [0.30, 1.40, 1], [0.38, 1.24, 1], [0.60, 1.18, 1], [0.62, 0.96, 1], [0.0, 1.04]], 0.15, 0.025, 3), HO, { b: B.lijf, p: [0, 0, z], g: 0.2 }); if (z > 0) { for (const [x0, y0, x1, y1] of [[-0.56, 1.16, -0.20, 1.20], [-0.42, 1.09, 0.24, 1.13], [0.10, 1.21, 0.50, 1.13]]) b.add(loftH([[x0, y0, z + 0.08, 0.008], [(x0 + x1) / 2, (y0 + y1) / 2 + 0.025, z + 0.08, 0.015], [x1, y1, z + 0.08, 0.006]], { seg: 5, div: 2 }), 0x4a2a6e, { ...LOS, b: B.lijf, gl: 0 }); b.add(new THREE.CylinderGeometry(0.115, 0.13, 0.12, 14), IJ, { b: B.lijf, p: [0, 1.35, z + 0.09], r: [PI / 2, 0, 0], j: DUN, g: 0.8 }); b.ell(0xb4c0d8, [-0.02, 1.37, z + 0.15], [0.05, 0.05, 0.02], { ...LOS, b: B.lijf, seg: [8, 5] }); } }
      for (const x of [-0.50, 0.24]) b.add(loftH([[x, 1.14, 0.70, 0.055], [x * 1.06, 1.02, 0.80, 0.055], [x * 1.12, 0.84, 0.90, 0.055], [x * 1.12, 0.62, 0.88, 0.055], [x * 1.0, 0.46, 0.72, 0.05]], { seg: 5, div: 3, f: (u, h) => 1 + 0.16 * Math.sin(u * 40 + h) }), T, { b: B.lijf, j: DUN, g: 0 });
      // kanon wijst in ruststand naar +x: kulas met druif, versterkte banden, taps naar de monding die weer uitloopt
      const R = (P, o = {}) => { const q = new THREE.LatheGeometry(P.map(([r, x]) => new THREE.Vector2(r, x)), o.seg || 22); q.deleteAttribute('uv'); q.rotateZ(-PI / 2); q.translate(0, 1.45, 0); return q; }, glad = (P, n) => new THREE.SplineCurve(P.map((v) => new THREE.Vector2(...v))).getPoints(n).map((v) => [Math.max(0, v.x), v.y]);
      b.add(R(glad([[0, -0.74], [0.24, -0.71], [0.45, -0.58], [0.575, -0.34], [0.585, -0.05], [0.545, 0.35], [0.515, 0.80], [0.52, 1.10], [0.60, 1.36], [0.645, 1.46]], 11)), IJ, { b: B.loop, g: 1 }); b.add(R([[0.655, 1.45], [0.645, 1.50], [0.57, 1.505], [0.49, 1.36], [0.46, 0.9]]), 0x4a2a6e, { ...LOS, b: B.loop, gl: 0 });
      b.add(R(glad([[0, -1.02], [0.10, -1.00], [0.145, -0.90], [0.09, -0.80], [0.075, -0.74], [0.15, -0.69]], 9), { seg: 16 }), KO, { b: B.loop, g: 1 });
      for (const [x, r, w, h] of [[-0.36, 0.565, 0.085, 0.05], [0.26, 0.545, 0.075, 0.05], [1.44, 0.63, 0.085, 0.075]]) b.add(R([[r, x - w], [r + h, x - w * 0.75], [r + h * 1.25, x], [r + h, x + w * 0.75], [r, x + w]]), KO, { b: B.loop, g: 1 });
      for (let i = 0; i < 5; i++) { const a = -0.25 + i * 0.48; b.ell(T, [-0.36, 1.45 + Math.sin(a) * 0.63, Math.cos(a) * 0.63], [0.030, 0.030, 0.030], { ...LOS, b: B.loop, seg: [7, 5] }); }
      for (const [x, a, l, w] of [[0.80, 0.52, 0.30, 0.055], [1.16, 0.55, 0.07, 0.045]]) b.add(loftH([[x - l, 1.45 + Math.sin(a) * 0.545, Math.cos(a) * 0.545, w * 0.5, 0.012], [x, 1.45 + Math.sin(a) * 0.525, Math.cos(a) * 0.525, w, 0.012], [x + l * 0.8, 1.45 + Math.sin(a) * 0.525, Math.cos(a) * 0.525, w * 0.5, 0.012]], { seg: 8, div: 2 }), 0xc4d0ea, { ...LOS, b: B.loop, gl: 0.7 }); for (const [x, a, q] of [[0.62, -0.10, 0.05], [1.0, 0.05, 0.035], [0.0, 0.1, 0.04]]) b.ell(0x4a2a6e, [x, 1.45 + Math.sin(a) * 0.52, Math.cos(a) * 0.535], [q * 1.3, q * 0.7, 0.012], { ...LOS, b: B.loop, r: [0, 0, 0.4], gl: 0, seg: [8, 5] });
    });
    const S = rigActor(new Rig(g, N), { start: 'loop', r: 1.3, cy: 1.0, anim(n, dt, t, k, s, q) {
      const w = t * 19, mik = s.action === 'mik', vu = s.action === 'vuur', a = mik ? (s.h = q.hoek ?? 0.5) : vu ? s.h ?? 0.7 : 0.50 + 0.13 * Math.sin(t * 2.6), k2 = vu ? Math.exp(-k * 7) * Math.cos(k * 14) : 0; n.loop.rz = a; n.loop.x = -0.42 * k2 * Math.cos(a); n.loop.y = -0.42 * k2 * Math.sin(a); n.loop.sx = 1 - 0.38 * k2; n.loop.sy = n.loop.sz = 1 + 0.26 * k2;
      // hij leunt tegen de loop in en zijn ogen gaan mee; tijdens het lopen hobbelt het gewicht na
      const z1 = zak(w / PI), z2 = zak(w / PI - 0.16), loop = mik || vu ? 0.35 : 1; n.lijf.y = (0.05 - 0.09 * z1) * loop - 0.24 * k2; n.lijf.sy = 1 - 0.04 * z1 * loop - 0.10 * Math.max(0, k2); n.lijf.sx = 1 + 0.02 * z1 * loop + 0.05 * Math.max(0, k2); n.lijf.rz = (mik ? 0.20 * (a - 0.78) : 0.12 * k2) + 0.025 * Math.sin(w * 0.5) * loop; n.loop.rz += -n.lijf.rz - 0.04 * z2 * loop * (mik || vu ? 0 : 1); if (!mik && !vu) n.loop.y = -0.035 * z2;
      s.o = damp(s.o || 0, mik ? 0.45 * (a - 0.78) : 0, 14, dt); n.eL.rz = s.o + 0.06 * Math.sin(w - 0.9) * loop - 0.25 * k2; n.eR.rz = s.o + 0.06 * Math.sin(w - 1.6) * loop - 0.25 * k2; n.pL.y = n.pR.y = mik ? 0.07 * (a - 0.78) / 0.66 : 0; const kn = vu && k < 0.22 ? 0.12 : knipper(t, 3.5); n.pL.sy = n.pR.sy = kn;
      const poot = (o, f) => { const v = Math.sin(w + f), op = Math.max(0, Math.cos(w + f)); o.rz = (0.26 * v) * loop; o.x = 0.10 * v * loop; o.y = 0.14 * op * loop; }; poot(n.p1, 0); poot(n.p2, 2.2); poot(n.p3, 4.3); poot(n.p4, 3.2); poot(n.p5, 5.3); poot(n.p6, 1.1);
      const kl = Math.max(0, Math.sin(t * 5.2)) ** 6; n.s1.rz = -0.22 + 0.10 * Math.sin(t * 5.2 - 0.6) + (mik ? 0.5 * (a - 0.78) : 0) + 0.35 * k2; n.t1.rz = -0.34 * (1 - kl) - 0.1; n.s2.rz = 0.14 * Math.sin(t * 5.2 + 1.4) + 0.35 * k2; n.mond.sy = 1 + 0.9 * Math.max(0, k2); n.mond.sx = 1 - 0.15 * Math.max(0, k2);
    } }); return S;
  },
  geldkar() {   // houten mijnkar vol biljetten; een stoere mol met mijnlamp duwt, en rijdt tijdens de rit mee op de treeplank
    const MX = -2.12, gkG = (u, y, d) => { const q = face(u, y, d); return [MX + q[0], q[1], q[2]]; }, EL = gkG(-0.17, 1.655, 0.52), ER = gkG(0.17, 1.64, 0.50);
    const N = { kar: [null, 0.78, 0.4, 0], w1: ['kar', 0.78, 0.4, 0], w2: ['kar', -0.78, 0.4, 0], berg: ['kar', 0, 1.42, 0], laag2: ['berg', 0, 1.8, 0], laag3: ['laag2', 0, 2.2, 0], mol: [null, MX, 0.3, 0], kop: ['mol', MX, 1.28, 0], eL: ['kop', ...EL], eR: ['kop', ...ER], pL: ['eL', ...EL], pR: ['eR', ...ER], aL: ['mol', MX + 0.12, 1.12, 0.46], aR: ['mol', MX + 0.12, 1.12, -0.46], fL: [null, MX, 0.46, 0.36], fR: [null, MX, 0.46, -0.2], sjaal: ['mol', MX - 0.36, 1.24, 0.24], punt: ['sjaal', MX - 0.72, 1.26, 0.28] }, B = Rig.bones(N);
    const g = geoH('geldkar', (b) => {
      const HO = 0xc89060, HD = 0x8a4a28, IJ = 0x5a6480, IL = 0xb4c0d8, VA = 0x6a7498, HU = 0xffb09a, NF = 0x4a2a6e;
      // bak: taps toelopend, planken net niet recht gezaagd, met nerf en een kwast; ijzeren randen met deuken
      const kx = (x, y) => x * lerp(0.84, 1.10, y - 0.5), wand = (P, z, d, c, o = {}) => b.add(plaat(P.map(([x, y, h]) => [kx(x, y), y, h ?? 1]), d, 0.022, 2), c, { b: B.kar, p: [0, 0, z], g: 0.2, ...o });
      wand([[-1.18, 0.52], [1.18, 0.52], [1.18, 1.42], [-1.18, 1.42]], 0, 1.24, NF, { g: 0 });
      const rand = [-1.20, -0.74, -0.24, 0.23, 0.73, 1.20]; for (let i = 0; i < 5; i++) { const x0 = rand[i] + 0.014, x1 = rand[i + 1] - 0.014, sc = [0.02, -0.03, 0.025, -0.015, 0.03][i], top = [1.47, 1.50, 1.45, 1.49, 1.46][i]; wand([[x0 + sc, 0.54], [x1 + sc, 0.54], [x1 - sc, top], [x0 - sc, top - 0.02]], 0.68, 0.09, i % 2 ? HD : HO); if (i !== 2) for (const [u, y0, y1] of [[0.32, 0.68, 1.02], [0.68, 0.86, 1.28]]) { const x = lerp(x0, x1, u); b.add(loftH([[kx(x, y0), y0, 0.735, 0.006], [kx(x, y0) + (i % 2 ? 0.02 : -0.02), (y0 + y1) / 2, 0.735, 0.013], [kx(x, y1), y1, 0.735, 0.005]], { seg: 4, div: 2 }), i % 2 ? NF : HD, { ...LOS, b: B.kar, gl: 0 }); } }
      b.ell(HD, [0.50, 0.70, 0.735], [0.055, 0.075, 0.012], { ...LOS, b: B.kar, gl: 0, seg: [9, 5] }); b.ell(NF, [0.50, 0.70, 0.745], [0.022, 0.036, 0.012], { ...LOS, b: B.kar, gl: 0, seg: [7, 4] });
      wand([[-1.27, 1.345], [-0.60, 1.335, 0], [-0.32, 1.36, 0], [-0.05, 1.335, 0], [1.27, 1.35], [1.29, 1.52], [0.4, 1.535, 0], [-0.33, 1.50, 0], [-1.29, 1.53]], 0.74, 0.11, IJ, { g: 0.8 }); wand([[-1.27, 1.34], [1.27, 1.34], [1.28, 1.53], [-1.28, 1.53]], -0.73, 0.10, IJ, { g: 0.8 }); for (const x of [-1.27, 1.17]) wand([[x, 1.34], [x + 0.10, 1.34], [x + 0.10, 1.52], [x, 1.52]], 0, 1.4, IJ, { g: 0.8 }); wand([[-1.22, 0.45], [1.22, 0.45], [1.24, 0.60], [-1.24, 0.60]], 0, 1.54, IJ, { g: 0.8 });
      for (const s of [-1, 1]) { wand([[s * 1.1 - 0.13, 0.56], [s * 1.1 + 0.13, 0.56], [s * 1.1 + 0.12, 1.36], [s * 1.1 - 0.12, 1.36]], 0.75, 0.06, IJ, { g: 0.8 }); for (const y of [0.74, 1.00, 1.24]) b.ell(0xffcf2e, [kx(s * 1.1, y), y, 0.80], [0.052, 0.052, 0.035], { b: B.kar, ...LOS, g: 1, seg: [8, 5] }); }
      // rond uithangbordje met paddenstoel
      { const P = (p, z, h, o = {}) => b.add(plaat(p, 0.03, 0.006), h, { b: B.kar, p: [0, 0.965, z], r: [0, 0, -0.05], ...o }), rond = (r, k = 0) => Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU, q = r * (1 + k * Math.sin(i * 2.4)); return [Math.cos(a) * q, Math.sin(a) * q]; }); P(rond(0.345, 0.02), 0.755, HD, { g: 0.2 }); P(rond(0.275, 0.015), 0.785, 0xfff1cf, { ...LOS, gl: 0 }); P([[-0.075, -0.01], [-0.06, -0.12], [-0.085, -0.19], [0.0, -0.205], [0.085, -0.18], [0.055, -0.10], [0.07, -0.01]], 0.805, 0xffd0a8, { ...LOS, gl: 0 }); P([[-0.215, -0.015], [-0.18, 0.12], [-0.03, 0.20], [0.14, 0.15], [0.215, -0.005], [0.08, -0.035], [-0.08, -0.030]], 0.825, 0xff4b4b, LOS); for (const [x, y, r] of [[-0.09, 0.075, 0.042], [0.055, 0.12, 0.036], [0.125, 0.035, 0.026]]) P(Array.from({ length: 6 }, (_, i) => [x + Math.cos(i / 6 * TAU) * r, y + Math.sin(i / 6 * TAU) * r * 0.85]), 0.842, 0xffffff, LOS); }
      // gegoten wielen: gebogen spaken, naaf met bout, een schilferplek zodat je ze ziet draaien
      for (const [k, x] of [['w1', 0.78], ['w2', -0.78]]) { b.tube(IJ, [[x, 0.4, -0.7, 0.07], [x, 0.4, 0.86, 0.07]], { b: B[k], div: 1, seg: 6 }); for (const z of [0.88, -0.72]) { const v = z > 0; b.add(new THREE.TorusGeometry(0.325, 0.088, v ? 6 : 4, v ? 24 : 10), IL, { b: B[k], p: [x, 0.4, z], g: 0.9 }); if (!v) continue; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, w = a + 0.35, m = a + 0.05; b.add(loftH([[x + Math.cos(a) * 0.05, 0.4 + Math.sin(a) * 0.05, z, 0.060, 0.045], [x + Math.cos(m) * 0.18, 0.4 + Math.sin(m) * 0.18, z, 0.040, 0.035], [x + Math.cos(w) * 0.32, 0.4 + Math.sin(w) * 0.32, z, 0.055, 0.045]], { seg: 6, div: 1, kap: [0, 0] }), IL, { b: B[k], j: DUN, g: 0.6 }); } b.ell(IJ, [x, 0.4, z + 0.03], [0.135, 0.135, 0.09], { b: B[k], g: 0.9, seg: [12, 7] }); b.add(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6), 0xffcf2e, { b: B[k], p: [x, 0.4, z + 0.12], r: [PI / 2, 0, 0], ...LOS }); b.ell(HD, [x + 0.25, 0.4 + 0.20, z + 0.075], [0.060, 0.035, 0.012], { ...LOS, b: B[k], r: [0, 0, 2.2], gl: 0, seg: [8, 4] }); } }
      // duwstang en treeplank achterop
      for (const z of [0.42, -0.42]) b.add(loftH([[-1.05, 1.0, z, 0.055], [-1.36, 1.05, z, 0.05], [-1.58, 1.2, z, 0.055]], { seg: 7, div: 2 }), IL, { b: B.kar, g: 0.9 }); b.tube(IL, [[-1.58, 1.2, -0.62, 0.062], [-1.58, 1.2, 0.64, 0.062]], { b: B.kar, g: 1, div: 1 });
      b.add(plaat([[-2.60, 0.215, 1], [-1.15, 0.20, 1], [-1.15, 0.305, 1], [-2.0, 0.29], [-2.57, 0.325, 1]], 0.62, 0.022, 2), HO, { b: B.kar, g: 0.2 }); b.add(loftH([[-2.45, 0.262, 0.32, 0.007], [-2.0, 0.25, 0.32, 0.012], [-1.6, 0.262, 0.32, 0.006]], { seg: 4, div: 2 }), HD, { ...LOS, b: B.kar, gl: 0 }); for (const z of [0.24, -0.24]) b.tube(IJ, [[-0.95, 0.55, z, 0.05], [-1.3, 0.3, z, 0.05]], { b: B.kar, div: 1, g: 1, seg: 6 });
      // geld: pakken met een crème band en een paddenstoel; elke hoek licht omgekruld
      const pak = (bn, x, y, z, ry = 0, rz = 0, q = 1, rx = 0) => { const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(q, q, q)), zet = (ge, c, o) => { const h = ge.clone().applyMatrix4(M); if (h.attributes.uv) h.deleteAttribute('uv'); b.add(h, c, { b: B[bn], g: 0.1, ...o }); }, vlak = (w, h, d, dx = 0) => { const p = new THREE.PlaneGeometry(w, h); p.translate(dx, 0, d); return p; };
        zet(plaat([[-0.43, -0.25, 1], [0.0, -0.245], [0.43, -0.25, 1], [0.435, 0.0], [0.43, 0.25, 1], [0.0, 0.258], [-0.43, 0.25, 1], [-0.435, 0]], 0.22, 0, 1), 0x3fb060); zet(vlak(0.72, 0.38, 0.119), 0xbdec66, LOS); zet(vlak(0.63, 0.29, 0.127), 0x3fb060, { ...LOS, gl: 0 }); for (const s of [-1, 1]) { const c = new THREE.CircleGeometry(0.062, 8); c.translate(s * 0.235, 0, 0.133); zet(c, 0xbdec66, LOS); }
        zet(plaat([[-0.155, -0.262, 1], [0.155, -0.262, 1], [0.155, 0.265, 1], [-0.155, 0.265, 1]], 0.26, 0), 0xfff1cf, { ...LOS, gl: 0 }); const kap = new THREE.CircleGeometry(0.115, 9, 0, PI); kap.scale(1, 1.08, 1); kap.translate(0, 0.0, 0.142); zet(kap, 0xff4b4b, LOS); const st = new THREE.PlaneGeometry(0.075, 0.11); st.translate(0, -0.055, 0.142); zet(st, 0xc89060, { ...LOS, gl: 0 }); };
      b.ell(0x1f8a80, [0, 1.40, 0], [1.22, 0.42, 0.70], { b: B.berg, g: 0, seg: [14, 6] });
      for (const [x, y, z, ry, rz, rx] of [[-0.45, 1.87, 0.1, 0.3, -0.42, -0.6], [0.44, 1.86, 0.12, -0.2, 0.24, -0.6], [-0.84, 1.66, 0.46, 0.15, 0.26, -0.5], [0.76, 1.68, 0.46, -0.2, 0.30, -0.5], [-0.06, 1.71, 0.56, -0.1, -0.08, -0.45]]) pak('berg', x, y, z, ry, rz, 0.92, rx);
      b.ell(0x1f8a80, [0, 1.84, 0], [0.86, 0.34, 0.52], { b: B.laag2, g: 0, seg: [12, 6] }); for (const [x, y, z, ry, rz, rx] of [[0.76, 1.94, 0.2, -0.3, -0.5, -0.5], [-0.56, 2.02, 0.36, 0.2, 0.34, -0.45], [0.18, 2.06, 0.42, -0.1, -0.13, -0.4]]) pak('laag2', x, y, z, ry, rz, 0.92, rx);
      b.ell(0x1f8a80, [0, 2.2, 0], [0.5, 0.28, 0.36], { b: B.laag3, g: 0, seg: [10, 5] }); for (const [x, y, z, ry, rz, rx] of [[-0.24, 2.38, 0.24, 0.2, 0.48, -0.35], [0.34, 2.37, 0.30, -0.2, -0.26, -0.4]]) pak('laag3', x, y, z, ry, rz, 0.92, rx);
      // mol: hangende buik en korte nek, leren vest met stiksel, rode halsdoek
      const romp = opp([[0, 1.42], [0.30, 1.36], [0.42, 1.18], [0.505, 0.92], [0.565, 0.68], [0.50, 0.44], [0.30, 0.34], [0, 0.33]], (p) => { p.x += MX + 0.05 * Math.sin((p.y - 0.4) * 2.6) + 0.04; p.z *= 1.02; return p; }); b.add(romp.geo(18, 8), VA, { b: B.mol, g: 0.2 }); b.add(romp.geo(18, 4, 0.12, 0.66, 0.035), HO, { b: B.mol, g: 0.2 }); b.add(romp.plak(FA, 0.44, (t) => { const y = Math.sin(t); return [Math.cos(t) * (0.17 - 0.05 * y), y * 0.36]; }, 0.055, 20), 0xffd0a8, { b: B.mol, ...LOS, gl: 0 });
      for (const s of [-1, 1]) for (const v of [0.34, 0.47]) b.add(romp.plak(FA - s * 0.52, v, rondje(0.040), 0.052, 9), HD, { ...LOS, b: B.mol, gl: 0 }); b.add(romp.plak(FA + 0.98, 0.53, (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** 0.5 * 0.13, Math.sign(s) * Math.abs(s) ** 0.5 * 0.10]; }, 0.055, 14, 0.12), HD, { b: B.mol, ...LOS, gl: 0 });
      b.add(loftH(Array.from({ length: 7 }, (_, i) => { const a = -0.55 + i / 6 * 4.7; return [MX + 0.04 + Math.cos(a) * 0.39, 1.30 - 0.07 * Math.max(0, Math.cos(a - FA)) + (i % 2) * 0.012, Math.sin(a) * 0.39, 0.105 + (i % 2) * 0.012]; }), { seg: 7, div: 2, ref: [0, 1, 0] }), 0xff4b4b, { b: B.mol, g: 0 });
      b.add(loftH([[MX - 0.30, 1.25, 0.24, 0.06, 0.05], [MX - 0.52, 1.24, 0.29, 0.105, 0.04], [MX - 0.76, 1.26, 0.28, 0.115, 0.035]], { seg: 8, div: 2 }), 0xff4b4b, { b: B.sjaal, j: DUN, g: 0 }); b.add(loftH([[MX - 0.70, 1.26, 0.28, 0.113, 0.035], [MX - 0.92, 1.31, 0.28, 0.10, 0.03], [MX - 1.14, 1.27, 0.28, 0.015, 0.015]], { seg: 8, div: 2 }), 0xff4b4b, { b: B.punt, j: DUN, g: 0 });
      // kop: één spitse molensnuit vanaf de schedel, roze neus, snorharen, twee voortandjes
      b.add(loftH([[...gkG(-0.02, 1.60, -0.30), 0.30, 0.34], [...gkG(0, 1.62, 0.0), 0.42, 0.48], [...gkG(0.01, 1.56, 0.32), 0.33, 0.37], [...gkG(0.03, 1.475, 0.58), 0.20, 0.22], [...gkG(0.05, 1.45, 0.78), 0.125, 0.14]], { seg: 16, div: 2, ref: FR }), VA, { b: B.kop, g: 0.2 });
      b.add(loftH([[...gkG(0.03, 1.40, 0.48), 0.17, 0.20], [...gkG(0.045, 1.395, 0.68), 0.125, 0.155], [...gkG(0.05, 1.41, 0.80), 0.07, 0.09]], { seg: 12, div: 2, ref: FR }), 0xffd0a8, { b: B.kop, j: DUN, g: 0 }); b.ell(0xff5cae, gkG(0.055, 1.485, 0.90), [0.128, 0.100, 0.105], { b: B.kop, seg: [14, 9], g: 1, r: [0, RY, 0] });
      b.add(loftH([[...gkG(-0.20, 1.41, 0.66), 0.010], [...gkG(-0.10, 1.345, 0.84), 0.024], [...gkG(0.05, 1.325, 0.92), 0.026], [...gkG(0.20, 1.355, 0.86), 0.012]], { seg: 6, div: 2 }), 0x1a0b38, { ...LOS, b: B.kop, gl: 0 }); { const P = plaat([[-0.055, 0.04, 1], [-0.003, 0.04, 1], [-0.003, 0.034, 1], [0.003, 0.034, 1], [0.003, 0.04, 1], [0.055, 0.04, 1], [0.045, -0.055], [0.006, -0.06, 1], [0, 0.0, 1], [-0.006, -0.06, 1], [-0.045, -0.052]], 0.03, 0.003, 2); P.rotateY(RY); b.add(P, 0xffffff, { ...LOS, b: B.kop, p: gkG(0.045, 1.275, 0.94) }); }
      for (const s of [-1, 1]) { const L = s < 0, e = L ? 'eL' : 'eR'; oog(b, { p: L ? EL : ER, r: L ? 0.165 : 0.150, dir: [FD[0] + FR[0] * s * 0.10, 0.06, FD[2] + FR[2] * s * 0.10], bw: B[e], bp: B[L ? 'pL' : 'pR'], huid: VA, lid: 0.24, scheef: -s * 0.12, pr: 0.52, kijk: [0.12, 0] }); for (const h of [0.03, -0.05]) b.add(loftH([[...gkG(s * 0.12, 1.43 + h * 0.4, 0.76), 0.009], [...gkG(s * 0.30, 1.43 + h, 0.74), 0.008], [...gkG(s * 0.43, 1.41 + h * 2, 0.68), 0.003]], { seg: 4, div: 2 }), 0x1a0b38, { ...LOS, b: B.kop, gl: 0 }); }
      for (const [x, y, z, a] of [[-0.44, 1.53, 0.18, 2.75], [-0.46, 1.43, 0.16, 3.15]]) { b.add(loftH([[MX + x + 0.10, y, z, 0.075, 0.05], [MX + x - 0.02, y - 0.01, z, 0.05, 0.03], [MX + x + Math.cos(a) * 0.16, y + Math.sin(a) * 0.12 - 0.03, z, 0.006]], { seg: 7, div: 2 }), VA, { b: B.kop, j: DUN, g: 0 }); }
      // helm: bol met klep voor, versterkingsrib, een buts en de lamp aan een leren band
      { const h = opp([[0, 0.44], [0.24, 0.41], [0.44, 0.24], [0.53, 0.03], [0.56, -0.02], [0.66, -0.05], [0.655, -0.085], [0.54, -0.06]], (p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z), v = Math.max(0, r - 0.53) / 0.13 * Math.max(0, Math.cos(a - FA + 0.2)); const x = p.x + Math.cos(a) * v * 0.10, y = p.y - v * 0.045, z = p.z * 0.96, c = Math.cos(0.20), s = Math.sin(0.20); return new THREE.Vector3(MX - 0.07 + x * c - y * s, 1.96 + x * s + y * c, z); }); b.add(h.geo(24, 10), 0xffcf2e, { b: B.kop, g: 0.9 });
        b.add(loftH([[-0.52, 0.03], [-0.36, 0.31], [-0.02, 0.455], [0.28, 0.41]].map(([x, y]) => [MX - 0.10 + x, 1.95 + y + x * 0.08, 0.02, 0.045, 0.06]), { seg: 7, div: 3 }), 0xff9226, { b: B.kop, j: DUN, g: 0.3 }); b.add(h.plak(FA + 1.05, 0.40, rondje(0.055, 0.030), 0.012, 10, 0.5), 0xff9226, { ...LOS, b: B.kop, gl: 0 }); b.add(h.geo(24, 1, 0.42, 0.50, 0.016), HD, { ...LOS, b: B.kop, gl: 0 });
        const q = gkG(0.02, 2.16, 0.40), as = (P, c, o = {}) => { const l = opp(P); const G = l.geo(14, 4); G.rotateX(PI / 2); G.rotateY(RY); b.add(G, c, { b: B.kop, p: q, ...o }); }; as([[0, 0.20], [0.12, 0.19], [0.165, 0.17], [0.20, 0.17], [0.205, 0.10], [0.15, 0.0], [0.11, -0.12]], IJ, { g: 0.9 }); as([[0, 0.245], [0.10, 0.225], [0.148, 0.175]], 0xfff6b8, { ...LOS, gl: 1.2 }); }
      // armen: brede graafhanden met lange nagels om de duwstang; laarzen
      for (const [k, s] of [['aL', 1], ['aR', -1]]) { b.add(loftH([[MX + 0.06, 1.14, 0.44 * s, 0.175], [MX + 0.24, 0.96, 0.60 * s, 0.155], [MX + 0.42, 1.08, 0.55 * s, 0.115], [MX + 0.50, 1.19, 0.50 * s, 0.105]], { seg: 10, div: 2 }), VA, { b: B[k], g: 0.2 }); b.add(loftH([[MX + 0.42, 1.14, 0.51 * s, 0.10, 0.12], [MX + 0.55, 1.24, 0.49 * s, 0.135, 0.18], [MX + 0.67, 1.27, 0.48 * s, 0.085, 0.17]], { seg: 11, div: 2 }), HU, { b: B[k], g: 0.3 }); for (let i = -1; i < 2; i++) b.add(loftH([[MX + 0.62, 1.30, (0.48 + i * 0.115) * s, 0.052], [MX + 0.78, 1.26, (0.49 + i * 0.13) * s, 0.040], [MX + 0.83, 1.10, (0.49 + i * 0.13) * s, 0.008]], { seg: 6, div: 2 }), 0xfff0d8, { b: B[k], j: DUN, g: 0.6 }); }
      for (const [k, z] of [['fL', 0.36], ['fR', -0.16]]) { b.add(loftH([[MX, 0.50, z, 0.18], [MX + 0.02, 0.24, z, 0.125]], { seg: 10, div: 1 }), VA, { b: B[k], g: 0 }); laarsH(b, B[k], MX, z, 0.22, { c: HD, om: 0xffd0a8 }); }
    });
    // q.vol 0..1 = hoe vol de kar zit; q.vy = springen. acties: loop, rijd, sprong, kiep (alles eruit)
    const self = rigActor(new Rig(g, N), { start: 'loop', r: 1.4, cy: 1.1, on(a, s) { if (a === 'loop') { s.vol = 0; s.vt = 0; s.hop = 0; } if (a === 'tik') { s.hop = 1; s.action = 'rijd'; } }, anim(n, dt, t, k, s, q) {
      const kiep = s.action === 'kiep', r = s.action === 'rijd' || kiep, vy = r && !kiep ? q.vy || 0 : 0, los = r && !kiep && (q.y || 0) > 0.05, doel = r ? clamp(q.vol || 0, 0, 1) : 0; s.vt = r ? damp(s.vt || 0, doel, 14, dt) : 0; s.hop = Math.max(0, (s.hop || 0) - dt * 7); s.wiel = (s.wiel || 0) - dt * (r ? 26 : 15); s.lucht = damp(s.lucht || 0, los ? 1 : 0, 20, dt);
      const V = s.vt, h = s.hop, hob = zak(t * 5.1 + 0.3 * Math.sin(t * 1.9)), ho = (r ? 0.022 : 0.030) * hob * (los ? 0 : 1), om = kiep ? back(clamp(k / 0.16, 0, 1)) : r && q.k > 0.94 ? -0.10 * sst(0.94, 1, q.k) : 0;
      n.w1.rz = n.w2.rz = s.wiel; n.kar.y = ho; n.kar.rz = ho * 0.6 * (fr(t * 2.55) > 0.5 ? 1 : -1) + clamp(vy * 0.008, -0.16, 0.18) - 0.85 * om; n.kar.sy = 1 - 0.10 * h + 0.05 * s.lucht;
      // de berg groeit; bij elke greep veert hij even op, en bij elke hobbel deint hij na
      const leeg = kiep ? Math.max(0.05, 1 - k * 7) : 1, na = los ? 0 : 0.04 * zak(t * 5.1 + 0.3 * Math.sin(t * 1.9) - 0.18), G = (0.62 + 0.5 * V + 0.10 * h - na) * leeg, pop = (a, b2) => back(clamp((V - a) / (b2 - a), 0, 1)); n.berg.sy = G; n.berg.sx = n.berg.sz = (0.93 + 0.07 * V) * (0.4 + 0.6 * leeg); const l2 = Math.max(0.001, pop(0.22, 0.42)), l3 = Math.max(0.001, pop(0.55, 0.78)); n.laag2.sx = n.laag2.sz = l2; n.laag2.sy = l2 * (1 + 0.15 * h); n.laag2.rz = 0.8 * na; n.laag3.sx = n.laag3.sz = l3; n.laag3.sy = l3 * (1 + 0.3 * h); n.laag3.rz = -1.2 * na;
      // mol: rent en duwt met zijn hele gewicht, of staat tijdens de rit op de plank en leunt mee; na het kiepen steekt hij zijn klauw op
      const w = t * 15, z = Math.sin(w), z1 = zak(w / PI), z2 = zak(w / PI - 0.18), sj = t * (r ? 15 : 11);
      if (!r) { n.mol.y = 0.05 - 0.08 * z1; n.mol.sy = 1.01 - 0.05 * z1; n.mol.rz = -0.16 + 0.035 * z; n.kop.rz = 0.13 + 0.07 * z2 - 0.03; n.kop.y = -0.025 * z2; stapH(n, w, 0.17, 0.15); }
      else { const L = 0.20 + n.kar.y, ad = 0.012 * Math.sin(t * 5); n.mol.x = -0.02; n.mol.y = L + 0.20 * s.lucht; n.fL.y = n.fR.y = L + 0.14 * s.lucht; n.fL.rz = 0.10 - 0.55 * s.lucht; n.fR.rz = -0.10 - 0.35 * s.lucht; n.fL.x = 0.12; n.fR.x = -0.12; n.fL.z = -0.14; s.leun = damp(s.leun || 0, clamp(vy * 0.006, -0.12, 0.12), 9, dt); n.mol.rz = 0.10 - 0.22 * s.lucht - s.leun; n.kop.rz = -0.06 + 0.16 * s.lucht + 0.5 * s.leun + 0.03 * hob; n.mol.sy = 1 - 0.08 * h + ad; }
      if (kiep) { n.aL.rz = 0.6 + 0.12 * Math.sin(t * 14); n.aL.x = 0.12; n.mol.rz = 0.12; }
      n.sjaal.rz = 0.10 * Math.sin(sj) + 0.25 * s.lucht; n.punt.rz = 0.24 * Math.sin(sj - 1.1) + 0.2 * s.lucht;
      const kn = knipper(t, 3.4); n.eL.sy = n.eR.sy = kn * (kiep ? 0.7 : 1); n.pL.x = n.pR.x = 0.015; n.pL.y = n.pR.y = r ? 0.02 : 0;
    } }); return self;
  },
  schild() {   // rond houten schild van de portier: gaat omhoog en omlaag
    const N = { s: [null, 0, 0, 0], knop: ['s', -0.16, 0, 0] }, B = Rig.bones(N), g = geoH('schild', (b) => {
      // getekend in het vlak en dan een kwartslag gedraaid: voorkant kijkt naar −x
      const zet = (ge, c, o = {}) => { ge.rotateY(-PI / 2); b.add(ge, c, o); }, HO = 0x8a4a28, HL = 0xc89060, IJ = 0xb4c0d8, NF = 0x4a2a6e, R = 1.40, h = (x) => Math.sqrt(Math.max(0.01, R * R - x * x));
      const X = [-1.38, -0.86, -0.27, 0.31, 0.84, 1.38]; for (let i = 0; i < 5; i++) { const a = X[i] + 0.018, c = X[i + 1] - 0.018, m = (a + c) / 2, s = [0.02, -0.02, 0.015, -0.025, 0.02][i]; const p = plaat([[a + s, -h(a), 1], [m, -h(m)], [c + s, -h(c), 1], [c - s, h(c), 1], [m, h(m)], [a - s, h(a), 1]], 0.16, 0.02, 2); p.translate(0, 0, i % 2 ? 0.02 : 0); zet(p, i % 2 ? HO : HL, { b: B.s, j: DUN, g: 0.2 }); for (const [u, y0, y1] of [[0.35, -0.85, -0.35], [0.68, 0.30, 0.95]]) { const x = lerp(a, c, u); if (h(x) > 0.95) zet(loftH([[x, y0, 0.105, 0.008], [x + 0.03, (y0 + y1) / 2, 0.105, 0.017], [x, y1, 0.105, 0.006]], { seg: 4, div: 2 }), i % 2 ? NF : HO, { ...LOS, b: B.s, gl: 0 }); } }
      // ijzeren hoepel met twee deuken en ongelijk geslagen nagels
      const T = new THREE.TorusGeometry(1.40, 0.155, 7, 40), q = T.attributes.position; T.deleteAttribute('uv'); for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), a = Math.atan2(y, x), d = 1 - 0.040 * Math.exp(-(((a - 2.5) / 0.14) ** 2)) - 0.032 * Math.exp(-(((a + 1.1) / 0.12) ** 2)) + 0.005 * Math.sin(a * 5); q.setXYZ(i, x * d, y * d, q.getZ(i) + 0.02); } zet(T, IJ, { b: B.s, g: 0.9 });
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.3 + 0.10 * hash(i), r = 1.395; const e = sph(7, 4).clone(); if (e.attributes.uv) e.deleteAttribute('uv'); e.scale(0.062, 0.062, 0.045); e.translate(Math.cos(a) * r, Math.sin(a) * r, 0.165); zet(e, 0x5a6480, { ...LOS, b: B.s, gl: 0 }); }
      // geslagen koperen knop
      const kn = opp([[0, 0.36], [0.16, 0.34], [0.30, 0.22], [0.345, 0.10], [0.47, 0.07], [0.49, 0.02], [0.47, -0.02]]), k = kn.geo(22, 7); k.rotateX(PI / 2); k.translate(0, 0, 0.09); zet(k, 0xffcf2e, { b: B.knop, g: 1 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.5, e = sph(6, 4).clone(); if (e.attributes.uv) e.deleteAttribute('uv'); e.scale(0.036, 0.036, 0.03); e.translate(Math.cos(a) * 0.415, Math.sin(a) * 0.415, 0.18); zet(e, 0x8a4a28, { ...LOS, b: B.knop, gl: 0 }); }
    });
    const r = new Rig(g, N), S = rigActor(r, { start: 'op', r: 1, cy: 0, anim(n, dt, t, k, s) { const h = s.action === 'tik' ? Math.exp(-k * 8) : 0, h2 = s.action === 'tik' ? Math.exp(-k * 6) : 0; n.s.rz = 0.25 * h * Math.sin(k * 50); n.s.x = 0.5 * h; n.knop.x = 0.05 * h2 * Math.sin(k * 60 - 1); } }); r.root.rotation.y = 0.62; return S;
  },
  doornstruik() {   // chagrijnige doornstruik
    const N = { lijf: [null, 0, 0, 0], eL: ['lijf', ...face(-0.24, 0.72, 0.5)], eR: ['lijf', ...face(0.24, 0.72, 0.5)], pL: ['eL', ...face(-0.24, 0.72, 0.5)], pR: ['eR', ...face(0.24, 0.72, 0.5)] }, B = Rig.bones(N);
    const g = geoOf('doorn', (b) => {
      b.add(blobGeo((x, y, z) => [x * 0.8, Math.max(0, 0.5 + y * 0.55), z * 0.66], 18, 12), 0x3a8a5a, { g: 0.2, c2: 0x1a2a4a, gy: [0, 0.8] });
      for (let i = 0; i < 9; i++) { const a = hash(i) * TAU, R = 0.55 + 0.6 * hash(i + 9), h = 0.45 + 0.65 * hash(i + 4), x = Math.cos(a), z = Math.sin(a), pts = [[x * R, 0, z * R * 0.7, 0.085], [x * R * 1.1, h * 0.7, z * R * 0.7, 0.08], [x * R * 0.35, h * 1.2, z * R * 0.2 + 0.25 * hash(i + 2), 0.07], [-z * R * 0.7, h * 0.75, x * R * 0.55, 0.06], [-x * R * 0.9, 0.2, -z * R * 0.7, 0.03]]; b.tube(0x9a5ac8, pts, { g: 0.4, c2: 0x5a2f90, gy: [0, 0.9], seg: 6 }); const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))); for (let j = 1; j < 7; j++) { const p = cv.getPoint(j / 7), d = p.clone().sub(new THREE.Vector3(0, 0.35, 0)).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); b.add(new THREE.ConeGeometry(0.055, 0.24, 5), 0xffd0f0, { p: [p.x + d.x * 0.15, p.y + d.y * 0.15, p.z + d.z * 0.15], r: [e.x, e.y, e.z], gl: 0.25 }); } }
      for (const s of [-1, 1]) { const e = s < 0 ? 'eL' : 'eR'; eye(b, { p: N[e].slice(1), r: 0.18, dir: [FD[0], 0, FD[2]], bw: B[e], bp: B[s < 0 ? 'pL' : 'pR'], white: 0xffe27a, pr: 0.42 }); b.tube(0x3a1a60, [[...face(s * 0.08, 0.82, 0.72), 0.045], [...face(s * 0.4, 0.98, 0.6), 0.055]], { div: 1 }); }
    });
    return rigActor(new Rig(g, N), { start: 'idle', r: 0.8, cy: 0.6, anim(n, dt, t, k, s) { const h = s.action === 'geraakt' ? Math.exp(-k * 5) * Math.sin(k * 30) * 0.3 : 0; n.lijf.sy = 1 + 0.03 * Math.sin(t * 3) + h; n.lijf.sx = 1 - h * 0.5; n.eL.sy = n.eR.sy = fr(t / 2.7) > 0.95 ? 0.1 : 0.85; } });
  },
};
// ---- tekengereedschap voor de zelfgetekende hulpjes: tapse gebogen vormen, uitgesneden platen en plakkers zonder inktlijn ----
const LOS = { j: 0.777, g: 0, gl: 0.3 }, DUN = 0.888;      // j = LOS: geen inktlijn (stippen, nerf, glans); j = DUN: smal ding dat toch een stevige lijn verdient
function geoH(k, f) {
  const g = geoOf(k, f), O = g.attributes.aO, M = g.attributes.aMat; if (g.userData.lijn || !O) return g; g.userData.lijn = 1;
  for (let i = 0; i < O.count; i++) { const j = M.getZ(i); if (Math.abs(j - 0.777) < 1e-3) O.setXYZ(i, 0, 0, 0); else if (Math.abs(j - DUN) < 1e-3) { const L = Math.hypot(O.getX(i), O.getY(i), O.getZ(i)) || 1, q = 0.5 / L; O.setXYZ(i, O.getX(i) * q, O.getY(i) * q, O.getZ(i) * q); } } return g;
}
// loft: huid langs een kromme. p = [x, y, z, a, b]: a = halve dikte in het vlak, b = halve diepte (weg = a). o: seg, div, kap [begin, eind] rondheid, ref, f(u, hoek) vervormt
function loftH(p, o = {}) {
  const { seg = 14, div = 4, kap = [0.8, 0.8], ref = [0, 0, 1], f = null } = o, n = (p.length - 1) * div, V = (q) => new THREE.Vector3(q[0], q[1], q[2]), C = new THREE.CatmullRomCurve3(p.map(V), false, 'centripetal'), Rf = new THREE.Vector3(...ref), pos = [], idx = [], mid = [], O = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), Bn = new THREE.Vector3();
  const rad = (k) => { const i = Math.min(p.length - 2, Math.floor(k)), t = k - i, g = (j, w) => { const q = p[clamp(j, 0, p.length - 1)]; return q[w] ?? q[3]; }, h = (w) => { const a = g(i - 1, w), b = g(i, w), c = g(i + 1, w), d = g(i + 2, w); return Math.max(0.002, 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)); }; return [h(3), h(4)]; };
  const ring = (u, uit, kr) => { C.getPoint(u, O); C.getTangent(u, T); S.crossVectors(Rf, T); if (S.lengthSq() < 1e-4) S.set(1, 0, 0); S.normalize(); Bn.crossVectors(T, S).normalize(); const [a, b] = rad(u * (p.length - 1)); O.addScaledVector(T, uit * Math.min(a, b)); mid.push(O.x, O.y, O.z); for (let j = 0; j < seg; j++) { const h = j / seg * TAU, m = kr * (f ? f(u, h) : 1), x = Math.cos(h) * a * m, y = Math.sin(h) * b * m; pos.push(O.x + S.x * x + Bn.x * y, O.y + S.y * x + Bn.y * y, O.z + S.z * x + Bn.z * y); } };
  if (kap[0]) for (const h of [1, 0.55]) ring(0, -Math.sin(h * PI / 2) * kap[0], Math.max(0.02, Math.cos(h * PI / 2))); for (let i = 0; i <= n; i++) ring(i / n, 0, 1); if (kap[1]) for (const h of [0.55, 1]) ring(1, Math.sin(h * PI / 2) * kap[1], Math.max(0.02, Math.cos(h * PI / 2)));
  const m = mid.length / 3; for (let i = 0; i < m - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal; let s = 0; for (let i = 0; i < m; i++) for (let j = 0; j < seg; j++) { const k = i * seg + j; s += N.getX(k) * (pos[k * 3] - mid[i * 3]) + N.getY(k) * (pos[k * 3 + 1] - mid[i * 3 + 1]) + N.getZ(k) * (pos[k * 3 + 2] - mid[i * 3 + 2]); }
  if (s < 0) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); return g;
}
// plaat: met de schaar uitgeknipte vorm; punten [x, y] vloeien in elkaar over, [x, y, 1] is een scherpe hoek
function plaat(p, dik = 0.06, rand = 0.02, div = 4) {
  let i0 = p.findIndex((q) => q[2]); const los = i0 < 0; if (los) i0 = 0; const q = [...p.slice(i0), ...p.slice(0, i0), p[i0]], s = new THREE.Shape(); s.moveTo(q[0][0], q[0][1]);
  if (los) { const c = new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(v[0], v[1], 0)), true, 'centripetal'); for (const v of c.getPoints(p.length * div).slice(1, -1)) s.lineTo(v.x, v.y); } else { let run = [q[0]]; for (let i = 1; i < q.length; i++) { run.push(q[i]); if (q[i][2]) { if (run.length > 2) for (const v of new THREE.CatmullRomCurve3(run.map((w) => new THREE.Vector3(w[0], w[1], 0)), false, 'centripetal').getPoints((run.length - 1) * div).slice(1)) s.lineTo(v.x, v.y); else s.lineTo(q[i][0], q[i][1]); run = [q[i]]; } } }
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, dik - rand * 2), bevelEnabled: rand > 0, bevelSize: rand, bevelThickness: rand, bevelSegments: 1 }); g.translate(0, 0, -dik / 2 + rand); g.deleteAttribute('uv'); return g;
}
const rondje = (x, y = x) => (t) => [Math.cos(t) * x, Math.sin(t) * y];
// oog met ooglid: wit, pupil, twee lichtjes; lid 0..1 = hoe ver het bovenlid zakt, scheef = helling
function oog(b, { p, r, dir, bw, bp, huid, lid = 0.2, scheef = 0, pr = 0.5, kijk = [0.12, 0], onder = 0 }) {
  const d = new THREE.Vector3(...dir).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))), e = new THREE.Euler().setFromQuaternion(q), rr = [e.x, e.y, e.z], at = (x, y, k) => { const v = new THREE.Vector3(x * r, y * r, k * r).applyQuaternion(q); return [p[0] + v.x, p[1] + v.y, p[2] + v.z]; };
  b.ell(0xffffff, p, [r, r * 1.08, r * 0.66], { b: bw, r: rr, g: 0.2, gl: 0.5, seg: [15, 9] }); const [kx, ky] = kijk; b.ell(0x1d1240, at(kx, ky, 0.42), [r * pr, r * pr * 1.16, r * 0.29], { ...LOS, b: bp, r: rr, gl: 0, seg: [11, 6] }); b.ell(0xffffff, at(kx - pr * 0.34, ky + pr * 0.46, 0.69), [r * pr * 0.32, r * pr * 0.34, r * 0.05], { ...LOS, b: bp, r: rr, gl: 1, seg: [7, 4] });
  const half = (onderlid, k) => { const g = new THREE.SphereGeometry(1, 13, 4, 0, TAU, 0, PI * (0.18 + 0.42 * k)); if (onderlid) g.rotateZ(PI); g.rotateX(onderlid ? -0.25 : 0.25); g.rotateZ(onderlid ? 0 : scheef); g.scale(r * 1.09, r * 1.17, r * 0.78); g.applyQuaternion(q); b.add(g, huid, { b: bw, p, g: 0.2 }); }; if (lid) half(0, lid); if (onder) half(1, onder);
}
// laars met neus, hak, zool en omslag
function laarsH(b, bot, x, z, h, o = {}) {
  const s = o.s || 1, L = (q) => q.map(([X, Y, a, c]) => [x + X * s, Y * s, z, a * s, c * s]);
  b.add(loftH(L([[-0.13, 0.125, 0.085, 0.10], [0.02, 0.135, 0.105, 0.115], [0.18, 0.125, 0.092, 0.135], [0.31, 0.125, 0.080, 0.125]]), { seg: 12, div: 1 }), o.c, { b: bot, g: 0.7 });
  b.add(plaat([[-0.22, 0.0, 1], [-0.07, 0.0, 1], [-0.05, 0.025, 1], [0.08, 0.022], [0.30, 0.012], [0.41, 0.045], [0.40, 0.075, 1], [-0.23, 0.075, 1]].map(([X, Y, h2]) => [x + X * s, Y * s, h2]), 0.27 * s, 0.015), o.zool || 0x4a2a6e, { b: bot, p: [0, 0, z], g: 0 });
  b.add(loftH([[x - 0.03 * s, 0.13 * s, z, 0.105 * s], [x - 0.045 * s, h * 0.6, z, 0.098 * s], [x - 0.03 * s, h, z, 0.118 * s]], { seg: 11, div: 1, kap: [0, 0] }), o.c, { b: bot, g: 0.3 }); b.add(loftH([[x - 0.035 * s, h - 0.05 * s, z, 0.13 * s], [x - 0.025 * s, h + 0.04 * s, z, 0.137 * s]], { seg: 11, div: 1, kap: [0.35, 0.35] }), o.om || o.c, { b: bot, g: 0.2 });
}
const knipper = (t, p = 3.1, na = 0) => { const k = fr(t / p + na); return k > 0.965 ? 0.10 : k > 0.945 ? 0.45 : 1; };
const zak = (d) => { d = fr(d); return d < 0.28 ? sst(0, 0.28, d) : 1 - sst(0.28, 1, d); };      // doorveren onder gewicht: snel erin, traag eruit
// stap: been zwaait, voet tilt op en rolt af (hak eerst, dan de neus)
const stapH = (n, w, ver, op) => { for (const [f, m] of [[n.fL, 1], [n.fR, -1]]) { const v = m * Math.sin(w), c = Math.max(0, m * Math.cos(w)); f.x = ver * v; f.y = op * c; f.rz = 0.40 * v - 0.45 * c * (1 - v); } };
const vonkVorm = (n, R, r0, dr = 0) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU + dr, r = i % 2 ? r0 : R * (0.78 + 0.34 * hash(i * 3 + n)); p.push([Math.cos(a) * r, Math.sin(a) * r, 1]); } return p; };
// STUITERPADDENSTOEL: staat stil langs de weg. Hoge gebogen steel met een brede veerkrachtige hoed; alleen de hoed kaatst.
// .druk = zoveel meter is hij ingeveerd (game.js zet dit elke frame zolang Snuf erop staat); daarna veert hij vanzelf na.
function veerPaddo(m) {
  const { hw: R, h: H } = VEREN[m], D = R * 0.62, Y = H - D, r = R * 0.17, N = { voet: [null, 0, 0, 0], steel: ['voet', 0, 0, 0], hoed: ['voet', 0, Y, 0] }, B = Rig.bones(N), c = 0x74e63a, krom = (y) => 0.16 * R * Math.sin(y / Y * PI);
  const g = geoOf('veer' + m, (b) => {
    // lange, licht gebogen steel met een kraag en een voet vol kleine zwammen
    const P = []; for (let i = 0; i <= 9; i++) { const u = i / 9, y = u * (Y + 0.1 * D); P.push([krom(y), y, 0, r * (1.0 + 0.75 * Math.pow(1 - u, 5) + 0.18 * Math.pow(u, 6))]); } b.tube(0xffe6c8, P, { b: B.steel, seg: 16, div: 2, g: 0.3 });
    const ky = Y * 0.80; b.add(lathe([[r * 1.0, 0.16 * R], [r * 1.5, 0.05 * R], [r * 2.5, -0.13 * R], [r * 2.35, -0.17 * R], [r * 1.0, -0.02 * R]], 22), 0xfff6e4, { b: B.steel, p: [krom(ky), ky, 0], g: 0.2 });
    for (const [x, q, k] of [[-r * 2.3, 0.34, 0], [r * 2.4, 0.42, 1], [r * 3.6, 0.24, 0]]) { const h = q * R * 0.8; b.tube(0xffe6c8, [[x, 0, 0.1, q * R * 0.13], [x, h, 0.1, q * R * 0.11]], { b: B.voet, seg: 9, div: 1 }); b.add(new THREE.SphereGeometry(1, 16, 6, 0, TAU, 0, PI * 0.52), k ? 0xff9226 : 0xa6f23a, { b: B.voet, p: [x, h * 0.92, 0.1], s: [q * R * 0.42, q * R * 0.34, q * R * 0.42], g: 0.4 }); }
    // brede, veerkrachtige hoed met lamellen, stippen en een lichte rand
    const kap = opp([[0, H], [R * 0.38, H - D * 0.05], [R * 0.72, H - D * 0.24], [R * 0.95, H - D * 0.56], [R, H - D * 0.84]]); b.add(kap.geo(40, 12), c, { b: B.hoed, g: 0.3 });
    b.add(kap.plak(PI / 2 + 0.62, 0.40, (t) => { const x = Math.cos(t) * R * 0.17, y = Math.sin(t) * R * 0.055; return [x * 0.92 - y * 0.39, x * 0.39 + y * 0.92]; }, 0.014, 18), 0xffffff, { b: B.hoed, gl: 0.6, g: 0 });
    const onder = opp([[R * 0.98, H - D * 0.86], [R * 0.66, Y + D * 0.06], [r * 1.3, Y - D * 0.04], [0, Y - D * 0.04]]); b.add(onder.geo(40, 4), 0xffd9b0, { b: B.hoed, g: 0 });
    b.add(new THREE.TorusGeometry(R * 0.985, 0.07 * R, 10, 44), 0xfff04a, { b: B.hoed, p: [0, H - D * 0.85, 0], r: [PI / 2, 0, 0], gl: 0.9, g: 0 });
    for (const [h, v, q] of [[0.0, 0.62, 0.17], [0.78, 0.60, 0.13], [-0.78, 0.66, 0.13], [0.42, 0.34, 0.09], [1.25, 0.44, 0.10], [-1.25, 0.44, 0.10]]) b.add(kap.plak(PI / 2 + h, v, (t) => [Math.cos(t) * R * q, Math.sin(t) * R * q], 0.010, 20), 0xfff6d8, { b: B.hoed, gl: 0.4, g: 0 });
  });
  let v = 0, los = 9; const self = rigActor(new Rig(g, N), { start: 'rust', r: R, cy: H / 2, anim(n, dt, t, k, s) {
    if (s.druk > 0) { v = s.druk; los = 0; } else los += dt; const na = los * 1.0, d = s.druk > 0 ? s.druk : los < 1.2 ? -v * 0.62 * Math.exp(-na * 4.2) * Math.sin(na * 25) * (na < 0.03 ? na / 0.03 : 1) : 0, rust = Math.max(0, Math.sin(t * 3.4 + m)) ** 6;
    // de hoed deukt breed in en de lange steel buigt door: samen veren ze je terug
    const pl = clamp(d / D * 0.30, -0.18, 0.42), e = 0.025 * rust * (los > 1 ? 1 : 0); n.hoed.sy = 1 - pl + e; n.hoed.sx = n.hoed.sz = 1 + pl * 0.42 - e * 0.5; n.hoed.y = -(d - D * pl); const q = clamp((Y + n.hoed.y) / Y, 0.4, 1.3); n.steel.sy = q; n.steel.sx = 1 + (1 - q) * 3.2; n.steel.sz = 1; n.voet.rz = 0.012 * Math.sin(t * 1.3 + m) * (los > 1 ? 1 : 0);
  } }); self.druk = 0; return self;
}
export const HELPER_KINDS = ['boembes', 'raketslak', 'vuurvogel', 'pluis', 'worm', 'kikker', 'gulle', 'plak', 'doornstruik'];
export function createHelper(kind) {
  if (kind === 'pluis') return pluis();
  if (kind.startsWith('veer')) return veerPaddo(+kind[4]);
  if (HELP[kind]) return HELP[kind]();
  if (BLUB_KINDS.includes(kind)) { const b = createBlub(kind); b.r = 0.65; b.cy = 0.6; b.setAction('loop'); return b; }
  console.warn('createHelper: onbekend', kind); return HELP.boembes();
}
// ---- PLUIS: pluizenbol-fee; haar = paardenbloem, jurk van klokjesbloem ----
function pluis() {   // haar als een uitgebloeide paardenbloem, rok van een klokjesbloem, libelvleugels en een sterrenstaf
  const Y = 0.85, N = { lijf: [null, 0, Y, 0], rok: ['lijf', 0, 0.80, 0], bN: ['rok', 0.0, 0.52, 0.08], bV: ['rok', 0.06, 0.52, -0.08], kop: ['lijf', 0.02, 1.05, 0], pluis: ['kop', -0.06, 1.42, 0], oog: ['kop', 0.11, 1.21, 0.25], pup: ['oog', 0.11, 1.25, 0.27], lid: ['kop', 0.11, 1.33, 0.27], mond: ['kop', 0.145, 1.125, 0.25], aN: ['lijf', -0.09, 0.97, 0.12], aV: ['lijf', 0.10, 0.97, 0.0], staf: ['aV', 0.47, 1.00, 0.1], v1: ['lijf', -0.08, 0.96, -0.14], v2: ['lijf', -0.04, 0.98, -0.2], v3: ['lijf', -0.08, 0.90, -0.13], v4: ['lijf', 0.04, 0.88, -0.2] }, B = Rig.bones(N), HU = 0xffd0a8, PA = 0x7a3cf0, LI = 0xb088f0, GO = 0xffcf2e, IN = 0x1a0b38;
  const g = geoOf('pluis', (b) => {
    const ink = (g2, k, c = IN, gl = 0) => b.add(g2, c, { b: k, g: 0, gl });
    // vleugels: twee grote en twee kleine, met nerven en een lichte cel
    const vleugel = (k, V, cel, nerf, z) => { b.add(blad(V, 0.10, z, 4), 0x25e6d2, { b: B[k], g: 0, gl: 0.2 }); const vl = [zet(new THREE.PlaneGeometry(6, 6), [0, 1, z + 0.05])]; for (const c of cel) ink(druk(vl, c, { d: 0.006, r: 1, m: 3 }), B[k], 0xffffff, 0.6); for (const q of nerf) ink(streep(vl, q, { d: 0.010, m: 3 }), B[k], 0x1f8a80); };
    vleugel('v1', [[-0.06, 0.98], [-0.30, 1.22], [-0.62, 1.60], [-0.98, 1.86], [-1.16, 1.78], [-1.14, 1.52], [-0.98, 1.24], [-0.66, 1.02], [-0.30, 0.92]], [[[-0.66, 1.50], [-0.94, 1.72], [-1.04, 1.66], [-0.92, 1.44], [-0.74, 1.32]], [[-0.44, 1.10], [-0.76, 1.28], [-0.88, 1.24], [-0.68, 1.09]]], [[[-0.10, 0.98, 0.010], [-0.52, 1.24, 0.013], [-1.06, 1.62, 0.004]]], -0.14);
    vleugel('v2', [[-0.02, 1.0], [-0.20, 1.40], [-0.46, 1.86], [-0.66, 2.10], [-0.84, 2.06], [-0.86, 1.80], [-0.66, 1.40], [-0.34, 1.08]], [[[-0.52, 1.72], [-0.68, 1.94], [-0.76, 1.84], [-0.66, 1.60]]], [], -0.24);
    vleugel('v3', [[-0.05, 0.92], [-0.34, 0.86], [-0.66, 0.72], [-0.84, 0.50], [-0.76, 0.36], [-0.54, 0.38], [-0.28, 0.58], [-0.08, 0.80]], [[[-0.38, 0.74], [-0.62, 0.62], [-0.70, 0.48], [-0.52, 0.50], [-0.36, 0.62]]], [[[-0.10, 0.89, 0.009], [-0.38, 0.76, 0.012], [-0.74, 0.46, 0.004]]], -0.10);
    vleugel('v4', [[0.04, 0.90], [0.28, 0.84], [0.50, 0.66], [0.56, 0.50], [0.44, 0.44], [0.24, 0.58], [0.08, 0.78]], [], [], -0.24);
    // benen die achter haar aan zweven, puntschoentjes
    for (const [k, z, P, S] of [['bN', 0.09, [[0.01, 0.62, 0.075], [0.03, 0.44, 0.066], [-0.05, 0.27, 0.047], [-0.15, 0.15, 0.034]], [[-0.11, 0.18, 0.046], [-0.19, 0.095, 0.058], [-0.28, 0.02, 0.040], [-0.37, -0.02, 0.012]]], ['bV', -0.09, [[0.08, 0.62, 0.072], [0.17, 0.47, 0.062], [0.11, 0.33, 0.046], [0.0, 0.26, 0.034]], [[0.04, 0.285, 0.044], [-0.06, 0.225, 0.054], [-0.16, 0.18, 0.038], [-0.25, 0.165, 0.012]]]]) { b.add(vlees(P.map(([x, y, r]) => [x, y, z, r]), { seg: 9, n: 7 }), HU, { b: B[k], g: 0 }); b.add(vlees(S.map(([x, y, r]) => [x, y, z, r]), { seg: 10, n: 7 }), GO, { b: B[k], g: 0.3 }); }
    // rok: omgekeerde klokjesbloem, vijf blaadjes met omkrullende punten
    const rok = (() => { const q = lathe([[0.105, 0.86], [0.125, 0.78], [0.200, 0.70], [0.270, 0.61], [0.310, 0.53], [0.365, 0.475]], 40), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x), t = clamp((0.80 - y) / 0.325, 0, 1), p = Math.abs(Math.cos(2.5 * (a - 1.35))), e = 1 + 0.10 * t * (p - 0.5) + 0.20 * t ** 5 * p; P.setXYZ(i, x * e - 0.05 * t * t, y - 0.12 * t ** 3 * p + 0.05 * t ** 7 * p, z * e); } q.computeVertexNormals(); return q; })(); b.add(rok, PA, { b: B.rok, g: 0.3 });
    for (const [x0, x1, x2] of [[-0.075, -0.20, -0.29], [0.0, 0.025, 0.04], [0.07, 0.19, 0.25]]) ink(streep([rok], [[x0 * 1.3, 0.715, 0.004], [x1, 0.65, 0.028], [x2, 0.50, 0.006]]), B.rok, LI); for (const [x0, x1, x2] of [[-0.04, -0.10, -0.14], [0.045, 0.12, 0.145]]) ink(streep([rok], [[x0 * 1.4, 0.665, 0.003], [x1, 0.62, 0.010], [x2, 0.50, 0.012]], { sch: 1 }), B.rok, PA);
    // lijfje en bladkraag
    b.add(vlees([[0.0, 0.82, 0, 0.098, 0.092], [0.005, 0.90, 0, 0.116, 0.105], [0.015, 0.99, 0, 0.095, 0.085]], { seg: 14, n: 6, k0: 0 }), PA, { b: B.lijf, g: 0.3 }); b.add(vlees([[0.015, 0.99, 0, 0.055], [0.03, 1.12, 0, 0.055]], { seg: 9, n: 2 }), HU, { b: B.lijf, g: 0 });
    for (const [x, y, z] of [[-0.135, 0.965, 0.06], [-0.055, 0.905, 0.125], [0.055, 0.90, 0.13], [0.15, 0.96, 0.06]]) b.add(vlees([[0.012 + (x - 0.012) * 0.2, 1.015, z * 0.7, 0.032, 0.02], [0.012 + (x - 0.012) * 0.7, 0.985, z, 0.044, 0.016], [x, y, z, 0.006, 0.008]], { seg: 7, n: 4 }), 0x3fb060, { b: B.lijf, g: 0 });
    // hoofd met kleine kin en puntoor
    const kop = vlees([[0.075, 1.105, 0, 0.135, 0.15], [0.055, 1.20, 0, 0.235, 0.23], [0.03, 1.32, 0, 0.265, 0.25], [0.01, 1.42, 0, 0.22, 0.22]], { seg: 22, n: 9 }); b.add(kop, HU, { b: B.kop, g: 0, gl: 0.35 }); const oor = vlees([[-0.14, 1.18, 0.13, 0.055, 0.03], [-0.24, 1.225, 0.21, 0.064, 0.03], [-0.37, 1.32, 0.21, 0.010, 0.012]], { seg: 9, n: 5 }); b.add(oor, HU, { b: B.kop, g: 0, gl: 0.35 }); ink(streep([oor], [[-0.17, 1.205, 0.005], [-0.24, 1.24, 0.016], [-0.31, 1.285, 0.003]], { sch: 1 }), B.kop, HU);
    // gezicht: heldere ogen met wimperlijn, klein neusje, scheve glimlach
    for (const [x, y, rx, ry, a, s] of [[0.020, 1.232, 0.086, 0.108, 0.05, -1], [0.208, 1.242, 0.054, 0.100, -0.05, 1]]) { ink(druk([kop], vlekje(x, y, rx, ry, a, 0, 12), { d: 0.012 }), B.oog, 0xffffff, 0.6); ink(druk([kop], vlekje(x + 0.014, y - 0.004, rx * 0.66, ry * 0.76, a, 0, 10), { d: 0.020 }), B.pup, 0x7a3cf0, 0.6); ink(druk([kop], vlekje(x + 0.016, y + 0.004, rx * 0.40, ry * 0.50, a, 0, 8), { d: 0.027, r: 2 }), B.pup); ink(druk([kop], vlekje(x + 0.036 * (s < 0 ? 1 : 0.6), y + 0.036, rx * 0.25, ry * 0.23, 0, 0, 7), { d: 0.034, r: 1 }), B.pup, 0xffffff, 1);
      const e = s * rx; ink(streep([kop], s < 0 ? [[x + rx * 0.95, y + ry * 0.45, 0.006], [x + rx * 0.35, y + ry * 1.0, 0.013], [x - rx * 0.6, y + ry * 0.84, 0.016], [x - rx * 1.40, y + ry * 0.80, 0.003]] : [[x - rx * 0.95, y + ry * 0.45, 0.006], [x - rx * 0.2, y + ry * 1.0, 0.012], [x + rx * 0.7, y + ry * 0.78, 0.012], [x + rx * 1.3, y + ry * 0.80, 0.003]], { d: 0.040 }), B.lid); }
    ink(streep([kop], [[0.145, 1.185, 0.003], [0.170, 1.165, 0.010], [0.150, 1.150, 0.003]], { sch: 1 }), B.kop, HU); ink(streep([kop], [[0.075, 1.112, 0.003], [0.130, 1.082, 0.009], [0.198, 1.108, 0.010], [0.212, 1.128, 0.003]], { d: 0.014 }), B.kop); ink(druk([kop], [[0.085, 1.118], [0.145, 1.128], [0.205, 1.122], [0.188, 1.062], [0.135, 1.045], [0.100, 1.070]], { d: 0.026 }), B.mond, 0x8a2f52); ink(druk([kop], [[0.110, 1.070], [0.150, 1.082], [0.186, 1.072], [0.160, 1.052], [0.130, 1.052]], { d: 0.034, r: 1 }), B.mond, 0xff5cae);
    ink(druk([kop], vlekje(-0.085, 1.125, 0.036, 0.020, 0.1, 1), { d: 0.010 }), B.kop, 0xff8a6a);
    // haar: één grote zachte pluisbol met een geschulpte rand, vezels vanuit de kruin, en een paar zaadjes die er bijna af waaien
    const bolle = (() => { const q = bol(72, 9).clone(), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, y), a = Math.atan2(y, x), s = Math.abs(Math.sin(a * 6.5 + 0.5)), f = 1 + sst(0.45, 1, r) * (0.17 * Math.sqrt(s) - 0.10) + 0.05 * Math.sin(a * 2 + 2.2); P.setXYZ(i, -0.085 + x * f * 0.485, 1.475 + y * f * 0.455, -0.01 + z * 0.20); } q.computeVertexNormals(); return q; })(); b.add(bolle, 0xffffff, { b: B.pluis, g: 0 });
    for (const [a, r0, r1] of [[2.95, 0.22, 0.40], [2.55, 0.26, 0.43], [2.15, 0.20, 0.38], [1.75, 0.27, 0.42], [1.35, 0.22, 0.39], [0.95, 0.27, 0.42], [3.4, 0.26, 0.40]]) { const c = Math.cos(a), s = Math.sin(a), ox = -0.085, oy = 1.475; ink(streep([bolle], [[ox + c * r0, oy + s * r0, 0.004], [ox + c * (r0 + r1) / 2, oy + s * (r0 + r1) / 2, 0.009], [ox + c * r1, oy + s * r1, 0.003]], { sch: 1, m: 3 }), B.pluis, 0xffffff); for (const e of [-0.13, 0.13]) ink(streep([bolle], [[ox + c * (r1 - 0.06), oy + s * (r1 - 0.06), 0.004], [ox + Math.cos(a + e) * r1, oy + Math.sin(a + e) * r1, 0.006]], { sch: 1, m: 2 }), B.pluis, 0xffffff); }
    for (const P of [[[0.02, 1.54, 0.10], [-0.10, 1.50, 0.11], [-0.215, 1.38, 0.085], [-0.235, 1.23, 0.012]], [[0.04, 1.55, 0.09], [0.0, 1.50, 0.10], [-0.055, 1.42, 0.07], [-0.085, 1.335, 0.010]], [[0.05, 1.55, 0.09], [0.15, 1.50, 0.105], [0.225, 1.42, 0.075], [0.262, 1.325, 0.010]]]) b.add(vlees(P.map(([x, y, r], i) => [x, y, [0.14, 0.215, 0.235, 0.215][i], r, r * 0.7]), { seg: 10, n: 8 }), LI, { b: B.pluis, g: 0.3 });
    for (const [a, l, s] of [[2.75, 0.20, 1], [2.05, 0.24, 1.1], [1.2, 0.20, 0.95], [0.62, 0.17, 0.85]]) { const c = Math.cos(a), q = Math.sin(a), x0 = -0.085 + c * 0.42, y0 = 1.475 + q * 0.40, x1 = x0 + c * l, y1 = y0 + q * l; b.add(vlees([[x0, y0, -0.16, 0.012], [x1, y1, -0.16, 0.009]], { seg: 5, n: 2, k0: 0, k1: 0 }), 0xffffff, { b: B.pluis, g: 0, gl: 0.6 }); const V = []; for (let i = 0; i < 5; i++) { const h = a + (i - 2) * 0.42, r = 0.115 * s * (1 - 0.06 * Math.abs(i - 2)), m = a + (i - 1.5) * 0.42; V.push([x1 + Math.cos(h) * r, y1 + Math.sin(h) * r]); if (i < 4) V.push([x1 + Math.cos(m) * r * 0.66, y1 + Math.sin(m) * r * 0.66]); } V.push([x1 - c * 0.02, y1 - q * 0.02]); b.add(blad(V.reverse(), 0.03, -0.16, 2), 0xffffff, { b: B.pluis, g: 0, gl: 0.3 }); }
    // armen: pofmouw, slanke arm, handje; de voorste houdt de staf op, de andere zwiert naar achteren
    for (const [k, P, z] of [['aN', [[-0.10, 0.955, 0.050], [-0.245, 0.865, 0.044], [-0.365, 0.895, 0.034]], 0.14], ['aV', [[0.12, 0.95, 0.050], [0.28, 0.875, 0.044], [0.43, 0.965, 0.036]], 0.04]]) { b.add(vlees(P.map(([x, y, r], i) => [x, y, z + i * 0.03, r]), { seg: 9, n: 7 }), HU, { b: B[k], g: 0 }); const [x, y] = P[0]; b.add(zet(bol(14, 6), [x * 1.15, y + 0.005, z], [0.088, 0.078, 0.08]), PA, { b: B[k], g: 0.3 }); }
    b.add(vlees([[-0.36, 0.895, 0.20, 0.042], [-0.42, 0.93, 0.20, 0.046], [-0.485, 0.985, 0.20, 0.016]], { seg: 8, n: 4 }), HU, { b: B.aN, g: 0 }); b.add(vlees([[-0.40, 0.92, 0.21, 0.02], [-0.405, 0.995, 0.21, 0.013]], { seg: 6, n: 2 }), HU, { b: B.aN, g: 0 }); b.add(zet(bol(14, 6), [0.465, 0.995, 0.12], [0.062, 0.058, 0.05]), HU, { b: B.aV, g: 0 });
    b.add(vlees([[0.40, 0.83, 0.09, 0.016], [0.47, 1.00, 0.09, 0.019], [0.545, 1.20, 0.09, 0.016], [0.60, 1.38, 0.09, 0.014]], { seg: 7, n: 6 }), 0xc89060, { b: B.staf, g: 0 });
    { const V = [], S = [0.635, 1.49]; for (let i = 0; i < 10; i++) { const a = PI / 2 - 0.22 + i * PI / 5, r = i % 2 ? 0.088 : 0.185; V.push([S[0] + Math.cos(a) * r, S[1] + Math.sin(a) * r]); } b.add(blad(V, 0.07, 0.10, 2), GO, { b: B.staf, g: 0, gl: 0.35 }); ink(streep(null, [[S[0] - 0.075, S[1] + 0.02, 0.004], [S[0] - 0.035, S[1] + 0.075, 0.015], [S[0] + 0.01, S[1] + 0.105, 0.004]], { z: 0.15 }), B.staf, 0xffffff, 1); }
  });
  const prig = new Rig(g, N); prig.root.scale.setScalar(1.22); return rigActor(prig, { start: 'zweef', r: 1.0, cy: 1.05, anim(n, dt, t, k, s) {
    // zweven op een adem: het lijf gaat voor, rok, benen en haar volgen elk een tel later; na de spreuk draait ze rond en veert na
    const f = Math.sin(t * 46), f2 = Math.sin(t * 46 - 0.9), tv = s.action === 'toverij' ? Math.exp(-k * 2.2) : 0, b = Math.sin(t * 2.4) + 0.25 * Math.sin(t * 4.8 + 0.6), w = (d) => Math.sin(t * 2.4 - d), dr = s.action === 'toverij' ? -TAU * back(clamp(k / 0.62, 0, 1)) : 0, vaart = s.action === 'toverij' && k < 0.62 ? Math.sin(k / 0.62 * PI) : 0;
    n.lijf.y = 0.10 * b; n.lijf.rz = -0.13 + 0.05 * w(0.5) + dr; n.rok.rz = 0.10 * w(1.1) + 0.05 + 0.35 * vaart; n.rok.sx = 1 + 0.05 * w(1.6) + 0.22 * vaart; n.rok.sy = 1 - 0.04 * w(1.6); n.kop.rz = 0.08 * w(1.0) + 0.05 * Math.sin(t * 0.9); n.pluis.rz = 0.07 * w(1.7) + 0.30 * vaart; n.pluis.sx = 1 + 0.02 * w(2.2) + 0.08 * tv; n.pluis.sy = 1 + 0.025 * w(2.6) + 0.08 * tv;
    n.v1.ry = 0.52 * f; n.v2.ry = -0.52 * f; n.v3.ry = 0.5 * f2; n.v4.ry = -0.5 * f2; n.v1.rz = 0.08 * f; n.v3.rz = -0.08 * f2; n.aN.rz = 0.10 + 0.20 * w(1.3) - 0.5 * vaart; n.aV.rz = 0.10 * w(0.9) + 0.55 * tv; n.staf.rz = 0.16 * w(1.6) - 0.35 * vaart; n.bN.rz = 0.10 * w(1.9) - 0.10 - 0.4 * vaart; n.bV.rz = 0.13 * w(2.4) - 0.3 * vaart;
    const kn = fr(t / 3.1), dicht = kn > 0.955 || (kn > 0.86 && kn < 0.89) ? 1 : 0; n.oog.sy = dicht ? 0.05 : 1 + 0.12 * tv; n.lid.y = dicht ? -0.125 : 0.012 * tv; const kijk = sst(0.3, 0.36, fr(t / 4.3)) - sst(0.7, 0.76, fr(t / 4.3)); n.pup.x = 0.012 * kijk; n.pup.y = -0.010 * kijk; n.mond.sx = n.mond.sy = s.action === 'toverij' && k < 1.1 ? back(clamp(k / 0.12, 0, 1)) : 0.001;
  } });
}

// =====================================================================================================================
// VERRASSINGSEI
// =====================================================================================================================
export function createEi() {
  const Y = 0.98, N = { lijf: [null, 0, 0, 0], top: ['lijf', -0.55, 1.12, 0], b1: ['lijf', ...face(0, 0.7, 0.72)], b2: ['lijf', ...face(-0.3, 0.6, 0.66)], b3: ['lijf', ...face(0.3, 0.8, 0.66)], vL: ['lijf', -0.60, 0.98, -0.1], vR: ['lijf', 0.60, 0.98, -0.1], licht: ['lijf', 0, 0.92, 0] }, B = Rig.bones(N), IN = 0x1a0b38, PA = 0x7a3cf0;
  const g = geoOf('ei', (b) => {
    const ink = (g2, k, c, gl = 0, o = 0.65) => b.add(g2, c, { b: k, g: o, gl }), kart = (a) => 0.13 + 0.075 * Math.asin(Math.sin(a * 5 + 0.6)) + 0.02 * Math.sin(a * 3), S = (y, a, d = 1) => { const r = Math.sqrt(Math.max(0, 1 - y * y)) * 0.72 * (1 - 0.16 * y) * d; return [Math.cos(a) * r, Y + y * 0.95 * (d < 1 ? 0.95 : 1), Math.sin(a) * r]; };
    // schaaldelen: beide helften delen precies dezelfde breuklijn
    const deel = (y0, y1, rij, d = 1, om = 0) => { const n = 60, pos = [], idx = []; for (let i = 0; i <= rij; i++) for (let j = 0; j <= n; j++) { const a = j / n * TAU, A = Math.asin(clamp(y0(a), -1, 1)), C = Math.asin(clamp(y1(a), -1, 1)); pos.push(...S(Math.sin(A + (C - A) * i / rij), a, d)); } for (let i = 0; i < rij; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, c = a + n + 1; if (om) idx.push(a, a + 1, c, c, a + 1, c + 1); else idx.push(a, c, a + 1, c, c + 1, a + 1); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); q.computeVertexNormals(); const M = q.attributes.normal; for (let i = 0; i <= rij; i++) { const u = i * (n + 1), v = u + n, x = M.getX(u) + M.getX(v), y = M.getY(u) + M.getY(v), z = M.getZ(u) + M.getZ(v), l = Math.hypot(x, y, z) || 1; M.setXYZ(u, x / l, y / l, z / l); M.setXYZ(v, x / l, y / l, z / l); } return q; };
    const onder = deel(() => -0.9999, kart, 13), boven = deel(kart, () => 0.9999, 13); b.add(onder, PA, { b: B.lijf, g: 0.65 }); b.add(boven, PA, { b: B.top, g: 0.65 });
    // binnenkant met een dikke lichte schaalrand
    const rand = (k) => { const n = 60, pos = [], nor = [], idx = []; for (let j = 0; j <= n; j++) { const a = j / n * TAU, y = kart(a); for (const d of [0.985, 0.88]) { const p = S(y, a, d); pos.push(p[0], Y + y * 0.95, p[2]); nor.push(0, 0.6, 0.8); } } for (let j = 0; j < n; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setIndex(idx); b.add(q, 0xfff0d8, { b: k, g: 0, gl: 0.3 }); }; rand(B.lijf); rand(B.top); b.add(deel(() => -0.9999, kart, 6, 0.88), 0x4a2a6e, { b: B.lijf, g: 0 }); b.add(deel(kart, () => 0.9999, 6, 0.88), 0x4a2a6e, { b: B.top, g: 0 });
    b.add(zet(bol(24, 8), [0, 0.86, 0], [0.50, 0.30, 0.46]), 0xffcf2e, { b: B.licht, gl: 0.9, g: 0 }); b.add(zet(bol(20, 6), [0, 0.90, 0.2], [0.34, 0.20, 0.36]), 0xfff0d8, { b: B.licht, gl: 1.2, g: 0 });
    // met de hand beschilderd: golvende banden en ongelijke stippen, elk op zijn eigen schaaldeel
    const band = (G, k, y, h, golf, w, c, ph) => { const P = []; for (let i = 0; i <= 16; i++) { const a = PI * (0.94 - 0.88 * i / 16), yy = y + h * Math.sin(i * PI / 2 * golf + ph) * Math.min(1, Math.sin(a) * 1.4), p = S(yy, a); P.push([p[0], p[1], w * (1 + 0.18 * Math.sin(i * 2.3 + ph))]); } ink(streep([G], P, { m: 3, d: 0.012 }), k, c); };
    band(boven, B.top, 0.46, 0.05, 1, 0.042, 0xff5cae, 0.4); band(onder, B.lijf, -0.10, 0.075, 1, 0.062, 0xffcf2e, 1.2); band(onder, B.lijf, -0.44, 0.035, 1, 0.034, 0x25e6d2, 0.2);
    for (const [a, y, r, z] of [[2.55, 0.74, 0.050, 1], [2.0, 0.70, 0.066, 2], [1.4, 0.73, 0.060, 3], [0.78, 0.69, 0.054, 4]]) { const p = S(y, a); ink(druk([boven], vlekje(p[0], p[1], r * 0.8, r, 0, z)), B.top, 0x25e6d2); } for (const [a, y, r, z] of [[2.4, -0.68, 0.056, 2], [1.75, -0.72, 0.068, 1], [1.1, -0.69, 0.058, 5]]) { const p = S(y, a); ink(druk([onder], vlekje(p[0], p[1], r, r * 0.75, 0, z)), B.lijf, 0xff5cae); }
    // barsten: hoekige penseelstreken die in een punt uitlopen
    const heel = [onder, boven], crack = (k, P) => { const n = P.length; ink(streep(heel, P.map(([u, y], i) => { const v = (y - Y) / 0.95, r = Math.sqrt(1 - v * v) * 0.72 * (1 - 0.16 * v); return [Math.cos(FA - u / 0.72) * r, y, 0.024 * (1 - i / n) + 0.003]; }), { hoek: 1, m: 2, d: 0.022 }), k, IN, 0, 0); };
    crack(B.b1, [[0.0, 1.22], [-0.10, 1.34], [0.04, 1.42], [-0.06, 1.60]]); crack(B.b1, [[0.0, 1.22], [0.10, 1.08], [-0.01, 0.99], [0.05, 0.84]]); crack(B.b2, [[0.0, 1.22], [-0.20, 1.17], [-0.28, 1.00], [-0.44, 0.96], [-0.46, 0.74]]); crack(B.b2, [[-0.28, 1.00], [-0.24, 0.88], [-0.32, 0.78]]); crack(B.b3, [[0.10, 1.08], [0.26, 1.14], [0.34, 0.98], [0.46, 1.0], [0.50, 0.80]]); crack(B.b3, [[0.26, 1.14], [0.36, 1.26], [0.34, 1.38]]);
    // bladvleugeltjes opzij, met een nerf
    for (const s of [-1, 1]) for (const [L, a, c, z] of [[0.62, 0.95, 0x3fb060, -0.16], [0.70, 0.42, 0xa6f23a, -0.10], [0.46, -0.12, 0x3fb060, -0.14]]) { const P = [0, 0.33, 0.68, 1].map((u, i) => { const h = a + 0.45 * (u - 0.4), l = L * u; return [s * (0.56 + Math.cos(h) * l), 0.98 + Math.sin(h) * l, z, [0.045, 0.125, 0.105, 0.008][i], 0.03]; }), k = s > 0 ? B.vR : B.vL, q = vlees(P, { seg: 10, n: 9 }); b.add(q, c, { b: k, g: 0 }); ink(streep([q], [[P[0][0], P[0][1], 0.006], [P[1][0], P[1][1], 0.013], [(P[2][0] + P[3][0]) / 2, (P[2][1] + P[3][1]) / 2, 0.003]], { sch: 1 }), k, c, 0, 0); }
  });
  const rig = new Rig(g, N); let sh = 0; const c = [0, 0, 0];
  const self = rigActor(rig, { start: 'zweef', r: 0.95, cy: 1.0, on(a, s) { if (a === 'tik') { s.crack = Math.min(3, s.crack + 1); sh = 1; } if (a === 'zweef') s.crack = 0; }, anim(n, dt, t, k, s) {
    // twee vlugge vleugelslagen, dan even zweven; af en toe wiebelt er iets van binnen
    sh = Math.max(0, sh - dt * 3.6); const z = s.action === 'zweef' ? 1 : 0, cy = fr(t / 0.9), sl = cy < 0.62 ? 1 : 1 - sst(0.62, 0.75, cy) * 0.75, f = Math.sin(t * 21) * sl, wi = fr(t / 3.7) > 0.86 ? Math.sin(t * 38) * Math.sin((fr(t / 3.7) - 0.86) / 0.14 * PI) : 0; n.lijf.y = z * (0.11 * Math.sin(t * 2.6) + 0.03 * Math.sin(t * 21 - 1)); n.lijf.rz = z * (0.09 * Math.sin(t * 1.9) + 0.07 * wi) + sh * 0.28 * Math.sin(t * 46); n.lijf.sy = 1 - 0.14 * sh * Math.cos(k * 24) + 0.012 * Math.sin(t * 5); n.lijf.sx = n.lijf.sz = 1 + 0.09 * sh * Math.cos(k * 24);
    const vl = z ? 0.55 * f + 0.1 : -0.75 + 0.5 * sh * Math.sin(t * 40); n.vR.rz = vl; n.vL.rz = -vl; for (let i = 0; i < 3; i++) { c[i] = damp(c[i], (s.crack || 0) > i ? 1 : 0.001, 20, dt); const q = i === 0 ? n.b1 : i === 1 ? n.b2 : n.b3; q.sx = q.sy = q.sz = c[i]; }
    const o = s.action === 'open' ? back(clamp(k / 0.35, 0, 1)) : 0; if (s.action === 'open') n.b1.sx = n.b1.sy = n.b1.sz = n.b2.sx = n.b2.sy = n.b2.sz = n.b3.sx = n.b3.sy = n.b3.sz = 0.001; n.top.rz = 1.7 * o; n.top.y = 0.15 * o; n.licht.sx = n.licht.sy = n.licht.sz = 0.7 + 0.40 * o + 0.05 * Math.sin(t * 12) * o; if (o) { n.lijf.sy *= 1 + 0.2 * Math.exp(-k * 6) * Math.sin(k * 26); }
  } }); self.crack = 0; return self;
}
// ---------------------------------------------------------------------------------------------------------------------
// await prewarm({ renderer, scene, camera, world, fx })   vóór de eerste ronde: bouwt en tekent alles één keer (32×32), zodat er tijdens
// de vlucht niets meer wordt opgebouwd of gecompileerd. De proefexemplaren blijven onzichtbaar bestaan (houden shaders en buffers vast).
// ---------------------------------------------------------------------------------------------------------------------
let _keep = null;
export async function prewarm({ renderer, scene, camera, world, fx, pause = true }) {
  if (_keep) return; _keep = new THREE.Group(); _keep.name = 'voorverwarmd'; scene.add(_keep); const wait = () => pause ? new Promise((r) => setTimeout(r, 0)) : null, x = camera.position.x, y = camera.position.y;
  await loadActors(); const L = [() => createKnalpaddo(), () => createSnuf(), () => createPip(), () => createEi(), ...[0, 1, 2].map((i) => () => createPortier(i)), ...['boembes', 'raketslak', 'vuurvogel', 'pluis', 'worm', 'kikker', 'wolk', 'hemelpijl', 'bij', 'bommer', 'spin', 'cocon', 'kanonkrab', 'schild'].map((k) => () => createHelper(k)), ...BLUB_KINDS.map((k) => () => createBlub(k))];
  for (const f of L) { const a = f(); a.root.position.set(x, y - 1, 0); a.root.traverse((m) => { m.frustumCulled = false; }); a.update(0.016, 0, { n: 3 }); _keep.add(a.root); await wait(); }
  const rt = new THREE.WebGLRenderTarget(32, 32), old = renderer.getRenderTarget(), un = world?.warm?.(true); fx?.warm?.(true);
  try { renderer.compile(scene, camera); renderer.setRenderTarget(rt); renderer.render(scene, camera); } finally { renderer.setRenderTarget(old); rt.dispose(); world?.warm?.(false); fx?.warm?.(false); _keep.visible = false; }
}
export const CREATORS = { createSnuf, createPip, createBlub, createBlubField, createPortier, createHelper, createKnalpaddo, createEi, loadActors };
