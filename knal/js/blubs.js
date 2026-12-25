// blubs.js — alles wat beneden rent: Blubs (gelei-gespuis), Rovertjes (gemaskerde paddenstoelboefjes), helm-Rovers en juichende dorpelingen.
// Soorten: drup, bolle, sliert, knob, gulle, plak, rover, helm, juicher.  Een schok (fx.burst('duikklap'|'knal'|'schok')) laat wie dichtbij is vanzelf opspringen.
// Oorspronkelijk: glibberige gelei-sporenwezentjes. Per soort één instanced mesh; alle beweging (rennen, paniek, omhoog
// kijken, pannenkoek, drillen) zit in de vertex-shader, de CPU houdt per Blub alleen een paar veren bij.
import * as THREE from 'three';
import { TEK, vel, platMat, plat } from './p2.js';
import { ST, V2D, F2D, HULL_FS, reg, hullMat, regHull, dropHull, schilGeo, onStyle } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, hash, U, SHADE, builder, blobGeo, lathe, sph, eye, detail, IMPACT } from './artkit.js';

// het volk: drie gebieden met elk vijf typetjes (Puntje, Bolle, Slungel, Ukkie, Stoer)
const HOED = [[0x5fe07a, 0x9be83a, 0x35dfa8, 0xc4ec4a, 0x7ee85a], [0xff8a2e, 0xff6a4a, 0xffa04a, 0xff7a66, 0xff9a2e], [0xff5cae, 0xff7ac0, 0xff8a9a, 0xff6a8a, 0xff9ad0], [0x4a90ff, 0xb4d0f4, 0x3ad0f0, 0x6ab0ff, 0xc4d8f4], [0xff4b4b, 0xff8a6a, 0xe83a48, 0xff6a4a, 0xff9a80]];   // per gebied
const VOLK = HOED.flatMap((r, z) => r.map((_, w) => 'zwam' + z + w));
const VLIEG = ['ballon0', 'ballon1', 'ballon2', 'ballon3'], VKL = [0xff9a2e, 0x5ad0ff, 0xb0f03a, 0xff7ac0];      // ballon, paraplu, propellerpet, ballontros
export const BLUB_KINDS = ['drup', 'bolle', 'sliert', 'knob', 'gulle', 'plak', 'rover', 'helm', 'juicher', ...VOLK, 'goud', ...VLIEG];
export const BLUB_COLORS = { drup: 0x25e6d2, bolle: 0xff5cae, sliert: 0xa6f23a, knob: 0xff9226, gulle: 0xffcf2e, plak: 0x3aa04e, rover: 0x8a4a9a, helm: 0xb8c4d8, juicher: 0x35c8d8, ...Object.fromEntries(VOLK.map((k) => [k, HOED[k[4]][k[5]]])), goud: 0xffcf2e, ...Object.fromEntries(VLIEG.map((k, i) => [k, VKL[i]])) };
export const MENS = { rover: 1, helm: 1, juicher: 1, ...Object.fromEntries(VOLK.map((k) => [k, 1])), goud: 1, ...Object.fromEntries(VLIEG.map((k) => [k, 1])) };
const KS = { drup: 1.10, bolle: 1.16, knob: 1.14, plak: 1.1 };   // ± 16% van de beeldhoogte
const HIP = 0.36, LIFT = 0.20;
const B = { body: 0, fL: 1, fR: 2, aL: 3, aR: 4, eL: 5, eR: 6, pL: 7, pR: 8, mo: 9, sp: 10, br: 11 };
const FA = 1.02, FD = [Math.cos(FA), 0, Math.sin(FA)], FR = [Math.sin(FA), 0, -Math.cos(FA)];   // kijkrichting van het gezicht (3/4 naar de camera) en 'rechts'
const face = (u, y, d) => [FD[0] * d + FR[0] * u, y, FD[2] * d + FR[2] * u];

function common(b, o) {
  const piv = [];
  piv[B.body] = [0, 0, 0];
  // beentjes: heup → knie → voet (de shader laat ze echt rennen)
  for (const [k, sd] of [[B.fL, 1], [B.fR, -1]]) { const z = 0.19 * sd * (o.stance || 1); piv[k] = [0, HIP, z]; b.tube(o.foot, [[0, HIP, z, 0.085], [0.01, HIP * 0.5, z, 0.07], [0, 0.09, z, 0.07]], { b: k, j: 0.5, g: 0.8, seg: 6, div: 2 }); b.ell(o.foot, [0.08, 0.075, z], [0.19, 0.085, 0.11], { b: k, j: 0.5, g: 0.8, seg: [10, 7] }); }
  // armpjes (naar buiten gemodelleerd)
  for (const [k, s] of [[B.aL, 1], [B.aR, -1]]) { const p = face(o.arm[0] * -s, o.arm[1], 0.05); piv[k] = p; const L = Math.hypot(p[0], p[2]), ox = p[0] / L, oz = p[2] / L;
    b.tube(o.foot, [[p[0] - ox * 0.08, p[1], p[2] - oz * 0.08, 0.075], [p[0] + ox * 0.12, p[1], p[2] + oz * 0.12, 0.062], [p[0] + ox * 0.24, p[1] + 0.02, p[2] + oz * 0.24, 0.088]], { b: k, j: 0.6, g: 0.8, seg: 7, div: 2 }); }
  // ogen
  for (const [w, q, s] of [[B.eL, B.pL, -1], [B.eR, B.pR, 1]]) {
    const r = o.er * (s < 0 ? 1.0 : (o.eq || 0.88)), p = face(o.eu * s, o.ey + (s < 0 ? 0.02 : 0), o.ed); piv[w] = p; piv[q] = p;
    eye(b, { p, r, dir: [FD[0] + FR[0] * s * 0.12, 0.05, FD[2] + FR[2] * s * 0.12], bw: w, bp: q, pr: o.pr || 0.5, white: o.white || 0xffffff });
    if (o.lid) b.add(new THREE.SphereGeometry(1, 14, 6, 0, TAU, 0, PI * 0.5), o.lid, { b: w, p, s: r * 1.1, r: [0.35 * FD[2], 0, -0.35 * FD[0] + s * (o.lidT || 0)], j: 0.8, g: 0.8 });
  }
  // mond: donkere binnenkant + tongetje
  { const p = face(0, o.my, o.md); piv[B.mo] = p; const ry = PI / 2 - FA; b.ell(0x4a0f3c, p, [o.mw, 0.105, 0.07], { b: B.mo, r: [0, ry, 0], g: 0.3, seg: [12, 8] }); b.ell(0xff6f8f, [p[0] + FD[0] * 0.035, p[1] - 0.045, p[2] + FD[2] * 0.035], [o.mw * 0.62, 0.05, 0.05], { b: B.mo, r: [0, ry, 0], gl: 0.15, seg: [10, 6] }); }
  { const p = piv[B.mo]; for (let i = -2; i <= 2; i++) { const q = face(i * o.mw * 0.34, o.my + 0.062, o.md + 0.052); b.add(new THREE.ConeGeometry(o.mw * 0.17, 0.085, 4), 0xfffbe8, { b: B.mo, p: q, r: [PI, FA, 0], gl: 0.35, g: 0.4 }); } }
  { const y = o.ey + o.er * 0.86, d = o.ed + o.er * 0.62, c = o.brow || 0x1a0b38; piv[B.br] = face(0, y, d); for (const q of [-1, 1]) b.tube(c, [[...face(q * o.eu * 0.18, y - 0.075, d + 0.10), 0.034], [...face(q * o.eu * 1.0, y + 0.015, d + 0.07), 0.05], [...face(q * o.eu * 1.85, y + 0.12, d - 0.06), 0.022]], { b: B.br, seg: 5, div: 2, g: 0.4 }); }
  piv[B.sp] = o.sp || [0, 1, 0];
  return piv;
}
const dots = (b, col, L) => { for (const [u, y, d, r] of L) b.ell(col, face(u, y, d), [r, r, r * 0.7], { gl: 0.55, g: 0.6, seg: [8, 6] }); };
const MAKE = {
  drup(b) {   // druppel met omgekrulde punt en een piepklein paddenstoeltje
    const c = BLUB_COLORS.drup;
    const g = lathe([[0, 0.06], [0.33, 0.08], [0.5, 0.3], [0.45, 0.62], [0.26, 0.9], [0.13, 1.1], [0.05, 1.24], [0, 1.28]], 22), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i), k = Math.max(0, y - 0.72); P.setX(i, P.getX(i) - k * k * 1.05); P.setY(i, y - k * k * 0.32); } g.computeVertexNormals();
    b.add(g, c, { j: 1, g: 1, c2: 0x0b9fd0, gy: [0, 0.7] });
    b.tube(0xfff0dc, [[-0.02, 0.86, 0.12, 0.035], [0.03, 1.02, 0.17, 0.03], [0.05, 1.14, 0.18, 0.03]], { b: B.sp, seg: 6, gl: 0.2 });
    b.add(new THREE.SphereGeometry(1, 11, 5, 0, TAU, 0, PI * 0.56), 0xff4b4b, { b: B.sp, p: [0.05, 1.11, 0.18], s: [0.155, 0.13, 0.155], r: [0.1, 0, -0.15], g: 0.8, gl: 0.1 });
    for (const [x, y, z] of [[0.06, 1.235, 0.22], [0.15, 1.17, 0.24], [-0.03, 1.18, 0.29]]) b.ell(0xffffff, [x, y, z], 0.026, { b: B.sp, gl: 0.4, seg: [6, 5] });
    dots(b, 0xd8fffb, [[-0.33, 0.42, 0.33, 0.045], [-0.38, 0.55, 0.2, 0.03], [0.34, 0.28, 0.34, 0.035]]);
    return common(b, { foot: 0x0fb0c8, arm: [0.44, 0.44], er: 0.19, eu: 0.185, ey: 0.64, ed: 0.32, my: 0.37, md: 0.445, mw: 0.12, sp: [0, 0.9, 0.12] });
  },
  bolle(b) {   // dikke poffer met knoppen-oortjes en stippen
    const c = BLUB_COLORS.bolle;
    b.add(blobGeo((x, y, z) => [x * 0.62 * (1 + 0.05 * Math.cos(Math.atan2(z, x) * 8) * sst(0.1, -0.7, y)), 0.5 + y * 0.44 - 0.04 * sst(-0.5, -1, y), z * 0.6], 26, 16), c, { j: 1, g: 1, c2: 0xc22ad0, gy: [0.05, 0.62] });
    for (const s of [-1, 1]) { const e = face(0.3 * s, 0.93, -0.02); b.tube(c, [[e[0] * 0.8, 0.8, e[2] * 0.8, 0.12], [e[0], 0.98, e[2], 0.075], [e[0] * 1.12, 1.07, e[2] * 1.12, 0.07]], { b: B.sp, j: 1, g: 1, div: 2 }); b.ell(0xffe27a, [e[0] * 1.16, 1.13, e[2] * 1.16], 0.105, { b: B.sp, gl: 0.6, g: 0.8, seg: [10, 8] }); }
    dots(b, 0xffd3ee, [[-0.42, 0.66, 0.33, 0.07], [-0.52, 0.48, 0.18, 0.045], [0.4, 0.72, 0.3, 0.05], [0.0, 0.9, 0.2, 0.06]]);
    return common(b, { foot: 0xd036b8, arm: [0.57, 0.42], stance: 1.2, er: 0.2, eu: 0.215, ey: 0.61, ed: 0.48, my: 0.33, md: 0.56, mw: 0.16, sp: [0, 0.8, 0] });
  },
  sliert(b) {   // lange boon met lampjes-voelsprieten
    const c = BLUB_COLORS.sliert;
    const g = lathe([[0, 0.05], [0.26, 0.07], [0.37, 0.26], [0.33, 0.56], [0.27, 0.8], [0.32, 1.06], [0.25, 1.28], [0, 1.38]], 20);
    b.add(g, c, { j: 1, g: 1, c2: 0x1fbf5a, gy: [0.05, 0.85] });
    for (const s of [-1, 1]) { const e = face(0.13 * s, 1.3, 0.02); b.tube(0x46c93e, [[e[0], 1.28, e[2], 0.035], [e[0] * 1.5, 1.5, e[2] * 1.5, 0.026], [e[0] * 3 - 0.06, 1.62, e[2] * 3, 0.026]], { b: B.sp, seg: 5, j: 0.6 }); b.ell(0xfff7a0, [e[0] * 3.2 - 0.07, 1.67, e[2] * 3.2], 0.085, { b: B.sp, gl: 0.9, g: 0.6, seg: [10, 8] }); }
    for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.33 - i * 0.025, 0.028, 4, 16), 0xe8ff9a, { p: [0, 0.2 + i * 0.13, 0], r: [PI / 2, 0, 0], j: 0.6, g: 0.8, gl: 0.12 });
    dots(b, 0xf4ffc8, [[-0.2, 1.18, 0.18, 0.04], [-0.25, 1.06, 0.13, 0.028]]);
    return common(b, { foot: 0x2fae4a, arm: [0.3, 0.68], stance: 0.8, er: 0.185, eu: 0.16, ey: 1.06, ed: 0.25, my: 0.78, md: 0.25, mw: 0.095, sp: [0, 1.28, 0] });
  },
  knob(b) {   // gelobde bloesemknop met bladkraag en bloemkelk-hoedje
    const c = BLUB_COLORS.knob;
    b.add(blobGeo((x, y, z) => { const a = Math.atan2(z, x), l = 1 + 0.085 * Math.cos(a * 6 - FA * 6) * (1 - y * y); return [x * 0.53 * l, 0.5 + y * 0.42, z * 0.53 * l]; }, 36, 14), c, { j: 1, g: 1, c2: 0xff4a3a, gy: [0.05, 0.75] });
    for (let i = 0; i < 6; i++) { const a = FA + (i + 0.5) / 6 * TAU, x = Math.cos(a), z = Math.sin(a); b.ell(0x8a4bff, [x * 0.2, 0.93, z * 0.2], [0.2, 0.05, 0.12], { b: B.sp, r: [0, -a, -0.45], ro: 'YXZ', j: 0.5, g: 0.6, gl: 0.12, seg: [10, 6] }); }
    b.tube(0x8a4bff, [[0, 0.9, 0, 0.13], [0, 1.05, 0, 0.09], [-0.04, 1.17, 0, 0.04]], { b: B.sp, j: 0.5, g: 0.6, div: 2 }); b.ell(0xffe15a, [-0.06, 1.24, 0], 0.075, { b: B.sp, gl: 0.8, seg: [8, 6] });
    dots(b, 0xffe9b8, [[-0.36, 0.6, 0.3, 0.05], [-0.45, 0.46, 0.16, 0.035], [0.4, 0.4, 0.28, 0.04]]);
    return common(b, { foot: 0xe05a2a, arm: [0.52, 0.42], er: 0.195, eu: 0.19, ey: 0.62, ed: 0.41, my: 0.34, md: 0.49, mw: 0.13, sp: [0, 0.88, 0] });
  },
  gulle(b) {   // gouden mollige Blub, volgegeten met sterrenstof
    const c = BLUB_COLORS.gulle;
    b.add(blobGeo((x, y, z) => { const k = sst(0.5, 1, y); return [x * 0.66 * (1 - 0.35 * k) - k * 0.03, 0.58 + y * 0.52 + k * 0.2, z * 0.64 * (1 - 0.35 * k)]; }, 28, 20), c, { j: 0.8, g: 1, gl: 0.16, c2: 0xff8a1e, gy: [0.05, 0.75] });
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + PI / 2, r = i % 2 ? 0.09 : 0.19; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const sg = new THREE.ExtrudeGeometry(star, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
    b.add(sg, 0xfff6b0, { b: B.sp, p: [-0.03, 1.5, 0], r: [0, PI / 2 - FA, 0.15], gl: 0.8, g: 0.8 });
    for (const [u, y, d, s] of [[-0.44, 0.5, 0.4, 0.42], [0.42, 0.72, 0.38, 0.32], [0.36, 0.3, 0.46, 0.36]]) b.add(sg, 0xfff3a0, { p: face(u, y, d), r: [0, PI / 2 - FA + u, 0.3], s, gl: 0.7 });
    return common(b, { foot: 0xf08a1a, arm: [0.62, 0.46], stance: 1.25, er: 0.205, eu: 0.21, ey: 0.76, ed: 0.46, my: 0.45, md: 0.6, mw: 0.17, sp: [-0.03, 1.3, 0] });
  },
  plak(b) {   // slome drab-Blub: breed, druipend, half dichte ogen
    const c = BLUB_COLORS.plak;
    b.add(blobGeo((x, y, z) => { const a = Math.atan2(z, x), k = sst(0.15, -0.95, y), d = 0.5 + 0.5 * Math.cos(a * 7 + 1.3) * Math.cos(a * 3); return [x * (0.48 + 0.34 * k * (0.75 + 0.5 * d)), Math.max(0.02, 0.44 + y * 0.44 - k * 0.04), z * (0.46 + 0.32 * k * (0.75 + 0.5 * d))]; }, 42, 20), c, { j: 0.9, g: 1, c2: 0x146a58, gy: [0, 0.6] });
    for (const [u, y, d, l] of [[-0.42, 0.5, 0.22, 0.2], [0.44, 0.44, 0.24, 0.26], [-0.2, 0.28, 0.6, 0.14], [0.3, 0.7, 0.24, 0.16]]) { const p = face(u, y, d); b.tube(0x9be85a, [[p[0] * 0.9, y + 0.05, p[2] * 0.9, 0.035], [p[0], y - l * 0.5, p[2], 0.04], [p[0] * 1.05, y - l, p[2] * 1.05, 0.062]], { j: 0.8, g: 1, gl: 0.15, seg: 6, div: 2 }); }
    for (const [u, y, h] of [[-0.16, 0.86, 0.15], [0.1, 0.88, 0.21], [0.28, 0.8, 0.11]]) { const p = face(u, y, 0); b.tube(c, [[p[0], y - 0.1, p[2], 0.09], [p[0], y + h * 0.6, p[2], 0.035], [p[0], y + h, p[2], 0.05]], { b: B.sp, j: 0.9, g: 1, seg: 6, div: 2 }); }
    return common(b, { foot: 0x1b7a52, arm: [0.5, 0.36], stance: 1.4, er: 0.19, eu: 0.2, ey: 0.62, ed: 0.36, my: 0.31, md: 0.59, mw: 0.2, white: 0xfff09a, lid: 0x2b8a48, lidT: 0.12, pr: 0.42, sp: [0, 0.8, 0] });
  },
};
// ======================= STRAK VOLK: gladde vormen, stippen en tanden liggen precies óp het oppervlak =======================
const GEENLIJN = 0.777;   // onderdelen met deze j krijgen geen inktlijn (stippen, tanden, strepen, glans)
const STEKELLIJN = 0.888;   // dunne, lange punten met toch een stevige inktlijn
const HOEDLIJN = 0.3;     // de lijn van de hoed ligt iets naar achteren: wel om de hoed heen, nooit over het gezicht
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// rond oppervlak uit een doorsnede [[r, y], …] (gladde kromme) met een vervorming; P(a, v) geeft elk punt erop
function opp(prof, vorm = null) {
  const c = new THREE.SplineCurve(prof.map(([r, y]) => new THREE.Vector2(r, y))), q = new THREE.Vector2();
  const P = (a, v) => { c.getPoint(clamp(v, 0, 1), q); const r = Math.max(0, q.x), p = V3(Math.cos(a) * r, q.y, Math.sin(a) * r); return vorm ? vorm(p) : p; };
  const N = (a, v) => { v = clamp(v, 0.004, 0.996); const e = 0.003, A = P(a + e, v).sub(P(a - e, v)), B2 = P(a, v + e).sub(P(a, v - e)); return A.cross(B2).normalize().multiplyScalar(c.getPoint(0).y > c.getPoint(1).y ? 1 : -1); };
  const geo = (na, nv, v0 = 0, v1 = 1, uit = 0) => {
    const pos = [], nor = [], idx = []; for (let i = 0; i <= nv; i++) for (let j = 0; j <= na; j++) { const v = v0 + (v1 - v0) * i / nv, a = j / na * TAU, n = N(a, v), p = P(a, v).addScaledVector(n, uit); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); }
    for (let i = 0; i < nv; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + na + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
  };
  // plakker: een platte vorm (rand(t) → [x, y]) die precies met het oppervlak meebuigt
  const plak = (a0, v0, rand, uit = 0.010, n = 18, rot = 0) => {
    const C = P(a0, v0), nn = N(a0, v0), e = 0.004, Ta = P(a0 + e, v0).sub(P(a0 - e, v0)).multiplyScalar(0.5 / e), Tv = P(a0, v0 + e).sub(P(a0, v0 - e)).multiplyScalar(0.5 / e), e1 = Ta.clone().normalize(), e2 = V3(0, 0, 0).crossVectors(nn, e1).normalize(); if (e2.y < 0) e2.negate();
    if (e1.dot(V3(FR[0], 0, FR[2])) < 0) e1.negate(); const la = Ta.lengthSq(), lv = Tv.lengthSq(), pos = [], nor = [], idx = [], cr = Math.cos(rot), sr = Math.sin(rot), R3 = 2;
    const punt = (x, y) => { const o = e1.clone().multiplyScalar(x * cr - y * sr).addScaledVector(e2, x * sr + y * cr), T = C.clone().add(o); let a = a0 + o.dot(Ta) / la, v = v0 + o.dot(Tv) / lv; for (let k = 0; k < 3; k++) { const d = T.clone().sub(P(a, v)); d.addScaledVector(nn, -d.dot(nn)); a += d.dot(Ta) / la; v = clamp(v + d.dot(Tv) / lv, 0.002, 0.998); } const m = N(a, v), p = P(a, v).addScaledVector(m, uit); pos.push(p.x, p.y, p.z); nor.push(m.x, m.y, m.z); };
    punt(0, 0); for (let k = 1; k <= R3; k++) for (let j = 0; j < n; j++) { const [x, y] = rand(j / n * TAU); punt(x * k / R3, y * k / R3); }
    for (let j = 0; j < n; j++) { const b = 1 + (j + 1) % n; idx.push(0, 1 + j, b); for (let k = 0; k < R3 - 1; k++) { const p = 1 + k * n + j, q2 = 1 + k * n + (j + 1) % n; idx.push(p, p + n, q2, q2, p + n, q2 + n); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
  };
  return { P, N, geo, plak };
}
const ovaal = (x, y = x) => (t) => [Math.cos(t) * x, Math.sin(t) * y], blok = (x, y, k = 4) => (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / k) * x, Math.sign(s) * Math.pow(Math.abs(s), 2 / k) * y]; };
const lach = (x, y) => (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 0.62) * x, Math.sign(s) * Math.pow(Math.abs(s), 0.62) * y + 0.16 * x * (c * c)]; };
const PL = (bone) => ({ b: bone, j: GEENLIJN, g: 0, gl: 0.25 });
/** hoed: prof = buitenkant van top naar rand; stippen = [hoek t.o.v. gezicht, v, straal]; kantel = achterover */
function hoed(b, kleur, prof, { bot = B.sp, p = [0, 1.3, 0], kantel = 0.1, vorm = null, stippen = [], stip = 0xfffaf0, na = 28, nv = 10, glansV = 0.42, glansA = 0.95 } = {}) {
  const c = Math.cos(kantel), s = Math.sin(kantel), zet = (q) => { if (vorm) q = vorm(q); return V3(q.x * c - q.y * s + p[0], q.x * s + q.y * c + p[1], q.z + p[2]); };
  const [R, y0] = prof[prof.length - 1], rand = [[R * 1.0, y0 - 0.045], [R * 0.955, y0 - 0.085], [R * 0.86, y0 - 0.085]], buiten = opp([...prof, ...rand], zet);
  const dicht = opp([[R * 0.875, y0 - 0.0855], [R * 0.66, y0 - 0.03], [R * 0.3, y0 + 0.01], [0, y0 + 0.02]], zet);
  const vR = (v) => v * (prof.length - 1) / (prof.length + 2);   // v telt van top (0) tot rand (1)
  b.add(buiten.geo(na, nv + 2), kleur, { b: bot, g: 0.4, j: HOEDLIJN }); b.add(dicht.geo(na, 2), 0xffe4cc, { ...PL(bot), gl: 0 });
  for (const [a, v, r, ry] of stippen) b.add(buiten.plak(FA - a, vR(v), ovaal(r, ry || r)), stip, PL(bot));
  b.add(buiten.plak(FA + glansA, vR(glansV), ovaal(R * 0.17, R * 0.07), 0.012, 14, 0.5), 0xffffff, { ...PL(bot), gl: 0.6 });
  return buiten;
}
const kopP = [[0, 1.40], [0.17, 1.375], [0.275, 1.27], [0.302, 1.13], [0.300, 1.02], [0.262, 0.915], [0.17, 0.86], [0, 0.845]];
const rompP = [[0, 0.95], [0.15, 0.925], [0.215, 0.84], [0.25, 0.70], [0.283, 0.55], [0.292, 0.44], [0.255, 0.385], [0, 0.37]];
function mens(b, o) {
  const piv = [[0, 0, 0]], hip = 0.44, skin = o.skin || 0xffd9b8, don = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex(), ry = PI / 2 - FA;
  // benen en laarzen (zool, neus, schacht, omslag)
  for (const [k, sd] of [[B.fL, 1], [B.fR, -1]]) {
    const z = 0.13 * sd; piv[k] = [0, hip, z]; b.tube(o.broek, [[0, hip + 0.05, z, 0.118], [0.008, 0.34, z, 0.106], [0.004, 0.25, z, 0.096], [0, 0.17, z, 0.09]], { b: k, seg: 10, div: 1, g: 0.2 });
    b.add(blobGeo((x, y, q) => [0.055 + (x > 0 ? x * 0.225 : x * 0.135), 0.032 + (y > 0 ? y * (0.125 - 0.022 * x) : y * 0.012), z + q * (0.108 + 0.016 * x)], 20, 12), o.laars, { b: k, g: 0.7 });
    b.add(blobGeo((x, y, q) => [0.055 + (x > 0 ? x * 0.236 : x * 0.142), 0.014 + clamp(y * 3, -1, 1) * 0.022, z + q * (0.115 + 0.016 * x)], 14, 4), don(o.laars, 0.45), { b: k, g: 0.1 });
    b.add(lathe([[0.098, 0.07], [0.100, 0.15], [0.106, 0.215]], 11), o.laars, { b: k, p: [-0.008, 0, z], g: 0.4 }); b.add(new THREE.TorusGeometry(0.103, 0.026, 5, 13), don(o.laars, 0.72), { b: k, p: [-0.008, 0.215, z], r: [PI / 2, 0, 0], g: 0.3 });
  }
  // armen: schouder → elleboog → vuist, met manchet en duim
  for (const [k, sd] of [[B.aL, 1], [B.aR, -1]]) {
    const z = 0.262 * sd; piv[k] = [0, 0.84, z];
    if (o.lief) { b.tube(o.mouw, [[0, 0.86, z, 0.090], [-0.01, 0.70, z + 0.035 * sd, 0.082], [0, 0.53, z + 0.065 * sd, 0.074], [0.01, 0.38, z + 0.085 * sd, 0.070]], { b: k, seg: 10, div: 2, g: 0.2 }); b.add(new THREE.TorusGeometry(0.066, 0.022, 5, 12), don(o.mouw, 0.7), { b: k, p: [0.01, 0.37, z + 0.087 * sd], r: [PI / 2, 0, 0], g: 0.2 }); b.ell(o.hand, [0.015, 0.275, z + 0.095 * sd], [0.098, 0.102, 0.088], { b: k, g: 0.4, seg: [11, 8] }); b.ell(o.hand, [0.09, 0.30, z + 0.11 * sd], [0.05, 0.036, 0.036], { b: k, g: 0.4, seg: [8, 6], r: [0, 0, 0.5] }); continue; }
    b.tube(o.mouw, [[0, 0.86, z, 0.092], [-0.045, 0.745, z + 0.035 * sd, 0.085], [-0.035, 0.645, z + 0.045 * sd, 0.080], [0.06, 0.60, z + 0.04 * sd, 0.075], [0.155, 0.625, z + 0.02 * sd, 0.072]], { b: k, seg: 10, div: 2, g: 0.2 });
    b.add(new THREE.TorusGeometry(0.068, 0.022, 5, 12), don(o.mouw, 0.7), { b: k, p: [0.168, 0.63, z + 0.018 * sd], r: [0, PI / 2, 0.25], g: 0.2 });
    b.ell(o.hand, [0.262, 0.665, z + 0.008 * sd], [0.105, 0.098, 0.092], { b: k, g: 0.4, seg: [11, 8] }); b.ell(o.hand, [0.235, 0.752, z + 0.005], [0.036, 0.055, 0.04], { b: k, g: 0.4, seg: [8, 6], r: [0, 0, 0.45] });
  }
  // romp: trui met rechte banen, boord, riem en gesp
  const romp = opp(rompP); b.add(romp.geo(22, 9), o.trui, { g: 0.2 });
  if (o.strepen) for (const [a, c] of [[0.24, 0.31], [0.38, 0.45], [0.62, 0.69]]) b.add(romp.geo(22, 1, a, c, 0.007), o.strepen, PL(0));
  b.add(romp.geo(22, 1, 0.500, 0.578, 0.022), o.riem, { g: 0.4 });
  { const a = FA, q = romp.P(a, 0.54), v = romp.N(a, 0.54); const g = new THREE.Shape(), w = 0.068, h = 0.052, r = 0.018; g.moveTo(-w + r, -h); g.lineTo(w - r, -h); g.quadraticCurveTo(w, -h, w, -h + r); g.lineTo(w, h - r); g.quadraticCurveTo(w, h, w - r, h); g.lineTo(-w + r, h); g.quadraticCurveTo(-w, h, -w, h - r); g.lineTo(-w, -h + r); g.quadraticCurveTo(-w, -h, -w + r, -h);
    b.add(new THREE.ExtrudeGeometry(g, { depth: 0.03, bevelEnabled: false, curveSegments: 4 }), 0xffc93a, { p: [q.x + v.x * 0.022, q.y, q.z + v.z * 0.022], r: [0, ry, 0], g: 0.4, gl: 0.1 }); }
  // hoofd en gezicht
  const kop = opp(kopP), vy = (y) => { let a = 0, c = 1; for (let i = 0; i < 18; i++) { const m = (a + c) / 2; if (kop.P(0, m).y > y) a = m; else c = m; } return (a + c) / 2; };
  b.add(kop.geo(22, 9), skin, { g: 0.2 });
  const er = o.er || 0.135, eu = o.eu || er * 0.98, ey = o.ey || 1.135;
  for (const [w, q, sd] of [[B.eL, B.pL, -1], [B.eR, B.pR, 1]]) {
    const r = er * (sd < 0 ? 1 : o.eq || 1), u = eu * sd * (sd > 0 ? (o.eq || 1) : 1), p = face(u, ey - (er - r) * 0.6, 0.235), a = FA - u / 0.42, d = [Math.cos(a), 0, Math.sin(a)], rr = [0, PI / 2 - a, 0]; piv[w] = p; piv[q] = p; const op = (k) => [p[0] + d[0] * k, p[1], p[2] + d[2] * k];
    if (o.geenOog) continue;
    b.ell(o.oog || 0xffffff, p, [r, r * 1.06, r * 0.62], { b: w, r: rr, g: 0.2, gl: 0.6, seg: [16, 10] }); const pr = r * (o.pr || 0.46); b.ell(0x1d1240, op(r * 0.44), [pr, pr * 1.14, r * 0.27], { b: q, r: rr, g: 0, j: GEENLIJN, seg: [12, 7] });
    const h = op(r * 0.70); b.ell(0xffffff, [h[0] - FR[0] * pr * 0.32, h[1] + pr * 0.42, h[2] - FR[2] * pr * 0.32], [pr * 0.30, pr * 0.30, r * 0.05], { b: q, r: rr, gl: 1, g: 0, j: GEENLIJN, seg: [10, 6] });
  }
  { const y = o.my || 0.962, mw = 0.122 * (o.mw || 1), v = vy(y), p = kop.P(FA, v); piv[B.mo] = [p.x, p.y, p.z]; const at = (u) => FA - u / 0.29;
    b.add(kop.plak(FA, v, lach(mw, 0.046 + 0.010 * (o.mw || 1)), 0.008, 22), 0x3a0a2a, PL(B.mo));
    if (o.tand) { b.add(kop.plak(at(0.02), vy(y + 0.026), blok(0.052, 0.042, 5), 0.016, 14), 0xfffbe8, { ...PL(B.mo), gl: 0.6 }); }
    else { const n = o.mw > 1.3 ? 6 : 5, w = mw * 1.62 / n; for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * w, k = Math.abs(u) / mw; b.add(kop.plak(at(u), vy(y + 0.024 + 0.030 * k * k * (mw / 0.135)), blok(w * 0.445, 0.030 - 0.006 * k, 5), 0.015, 10), i === n - 2 && !o.lief ? 0xffc93a : 0xfffbe8, { ...PL(B.mo), gl: 0.6 }); } }
    if (o.tong) { const q = face(0.045, y - 0.055, 0.315); b.add(blobGeo((x, y2, z) => [x * 0.050, y2 * 0.075 + 0.0, z * 0.026], 14, 10), 0xff5f86, { b: B.mo, p: q, r: [0, ry, 0], g: 0.3, gl: 0.1 }); }
  }
  // wenkbrauwen: twee stevige, gladde halen
  piv[B.br] = face(0, ey + er * 0.9, 0.33); const wy = ey + er * (o.lief || o.hoog ? 1.10 : 0.62), wh = o.lief || o.hoog ? 0.045 : 0.105; if (!o.geenOog) for (const q of [-1, 1]) b.tube(o.wenk, [[...face(q * 0.028, wy, 0.345), 0.030], [...face(q * eu * 0.85, wy + wh * 0.42, 0.345), 0.036], [...face(q * eu * 1.95, wy + wh, 0.235), 0.017]], { b: B.br, seg: 7, div: 3, g: 0 });
  b.ell(o.neus || 0xff9a7a, face(0, 1.045, 0.345), [0.062, 0.054, 0.058], { g: 0.7, seg: [11, 8] });
  piv[B.sp] = o.sp || [-0.2, 1.1, 0]; return piv;
}
const dome = (b, c, p, sc, o = {}) => b.add(new THREE.SphereGeometry(1, o.w || 18, o.h || 7, 0, TAU, 0, PI * 0.54), c, { p, s: sc, g: 0.8, ...o });
const stip = (b, c, L, R, H, y0, o = {}) => { for (const [a, h, r] of L) { const k = Math.sqrt(1 - h * h), n = new THREE.Vector3(Math.cos(a) * k * H, h * R, Math.sin(a) * k * H).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)); b.ell(c, [Math.cos(a) * k * R, y0 + h * H, Math.sin(a) * k * R], [r, r, 0.02], { r: [e.x, e.y, e.z], seg: [8, 4], gl: 0.12, ...o }); } };
MAKE.rover = (b) => {   // boefje: donkere rafelhoed, masker met wapperende knoop, streepjestrui, buitzak
  const m = 0x17102c; dome(b, 0x6a3c98, [-0.06, 1.33, 0], [0.56, 0.40, 0.54], { c2: 0x2e1a56, gy: [1.28, 1.65], r: [0, 0, 0.16] }); b.add(new THREE.CylinderGeometry(0.545, 0.22, 0.09, 18, 1, true), 0xc8a890, { p: [-0.06, 1.305, 0], r: [0, 0, 0.16] }); stip(b, 0xff8a2a, [[1.2, 0.45, 0.10], [0.4, 0.62, 0.075], [2.1, 0.55, 0.085], [1.5, 0.86, 0.07], [2.9, 0.4, 0.08], [0.0, 0.25, 0.06]], 0.555, 0.40, 1.33);
  b.add(new THREE.CylinderGeometry(0.295, 0.295, 0.21, 18, 1, true), m, { p: [0, 1.135, 0], g: 0.5 }); for (const [y, z, l] of [[1.14, 0.05, 0.42], [1.08, -0.04, 0.34]]) b.tube(m, [[-0.24, 1.12, z, 0.05], [-0.42, y, z * 2, 0.055], [-0.28 - l, y - 0.05, z * 2.6, 0.02]], { b: B.sp, seg: 5, div: 2 });
  b.ell(0x9a6a3a, [-0.36, 0.76, 0.06], [0.25, 0.28, 0.26], { g: 0.2, c2: 0x5a3520, gy: [0.5, 0.9] }); b.tube(0x5a3520, [[-0.28, 0.98, 0.06, 0.07], [-0.16, 1.0, 0.1, 0.05]], { seg: 6 }); b.ell(0xffd23a, [-0.38, 0.80, 0.315], [0.085, 0.085, 0.02], { gl: 0.5, seg: [8, 4] });
  return mens(b, { broek: 0x2a2148, laars: 0x6a3a1e, mouw: 0x1f8a86, hand: 0x3a2a22, trui: 0xe8dcc0, strepen: 0x176a70, riem: 0x2a1610, wenk: 0x0c0618, oog: 0xfff6c8, sp: [-0.24, 1.12, 0] });
};
// stekelhelm: gladde stalen pot met een kroon van manshoge stekels. Elke stekel is een zeskante punt (één lichte en één donkere kant) in een ronde voet.
const stekel = (b, c, p, n, r, h, o = {}) => {
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), n.clone().normalize()), e = new THREE.Euler().setFromQuaternion(q), rr = [e.x, e.y, e.z], op = (k) => [p.x + n.x * k, p.y + n.y * k, p.z + n.z * k];
  const g = new THREE.ConeGeometry(r, h, 6, 1, true).toNonIndexed(); g.computeVertexNormals(); b.add(g, c, { p: op(h * 0.5 - 0.02), r: rr, g: 0.3, j: STEKELLIJN, ...o });
  b.add(lathe([[r * 1.42, 0], [r * 1.40, r * 0.30], [r * 1.02, r * 0.62]], 12), 0x6a7694, { p: op(-0.015), r: rr, g: 0.3 });
};
MAKE.helm = (b) => {
  const st = 0xa9b6d2, licht = 0xdfe7f8, dk = 0x55607e, k = 0.07, c = Math.cos(k), s = Math.sin(k), zet = (q) => V3(q.x * c - q.y * s - 0.03, q.x * s + q.y * c + 1.27, q.z);
  const pot = opp([[0, 0.46], [0.18, 0.445], [0.35, 0.37], [0.465, 0.22], [0.505, 0.06], [0.51, 0]], zet), L = V3(0, 1, 0);
  b.add(pot.geo(28, 10), st, { g: 1, j: HOEDLIJN }); b.add(pot.geo(28, 1, 0.80, 0.995, 0.032), dk, { g: 0.4 });      // pot met een zware donkere rand
  for (let i = 0; i < 10; i++) { const p = pot.P(FA + (i + 0.5) / 10 * TAU, 0.90), n = pot.N(FA + (i + 0.5) / 10 * TAU, 0.90); b.ell(0xffc93a, [p.x + n.x * 0.04, p.y, p.z + n.z * 0.04], 0.030, { ...PL(0), seg: [8, 5] }); }
  // de kroon: één hoge in het midden, zes eromheen die naar buiten wijzen
  stekel(b, licht, pot.P(0, 0), L.clone().applyAxisAngle(V3(0, 0, 1), k), 0.165, 1.36);
  for (let i = 0; i < 6; i++) { const a = FA + PI / 6 + i / 6 * TAU, p = pot.P(a, 0.44), n = pot.N(a, 0.44).lerp(L, 0.50).normalize(); stekel(b, licht, p, n, 0.140, i % 2 ? 0.92 : 1.02); }
  // neusstuk en wangplaten
  { const g = new THREE.Shape(); g.moveTo(-0.040, 0.10); g.lineTo(0.040, 0.10); g.lineTo(0.030, -0.03); g.lineTo(0, -0.08); g.lineTo(-0.030, -0.03); g.closePath(); b.add(new THREE.ExtrudeGeometry(g, { depth: 0.045, bevelEnabled: false }), dk, { p: face(0, 1.17, 0.375), r: [0, PI / 2 - FA, 0], g: 0.4 }); }
  // borstplaat en schouderstukken
  const romp = opp(rompP); b.add(romp.geo(22, 5, 0.06, 0.47, 0.030), st, { g: 1 }); b.add(romp.geo(22, 1, 0.42, 0.49, 0.045), dk, { g: 0.4 });
  for (const q of [-1, 1]) dome(b, st, [0, 0.80, 0.265 * q], [0.135, 0.125, 0.125], { w: 14, h: 6, b: q > 0 ? B.aL : B.aR, r: [0.45 * q, 0, 0], g: 1 });
  return mens(b, { broek: 0x3a2f55, laars: 0x4a5270, mouw: 0xb03a2e, hand: 0x6a7694, trui: 0xb03a2e, riem: 0x2a1610, wenk: 0x1a0b18, oog: 0xfff0b8, er: 0.122, eu: 0.138, pr: 0.42, mw: 1.35, my: 0.94, neus: 0xff9a7a, sp: HP });
};
MAKE.juicher = (b) => {   // dorpeling die meerent en juicht met een vaantje
  dome(b, 0x18b0c4, [-0.04, 1.31, 0], [0.54, 0.44, 0.53], { c2: 0x0c5a8a, gy: [1.28, 1.6] }); b.add(new THREE.CylinderGeometry(0.525, 0.22, 0.09, 18, 1, true), 0xffe4cc, { p: [-0.04, 1.285, 0] }); stip(b, 0xfff4e0, [[1.1, 0.4, 0.11], [0.3, 0.6, 0.08], [2.0, 0.6, 0.09], [1.5, 0.88, 0.08], [2.9, 0.4, 0.08]], 0.535, 0.44, 1.31);
  b.tube(0x8a5a30, [[0, 0.40, -0.40, 0.025], [0, -0.42, -0.40, 0.022]], { b: B.aR, seg: 5, div: 1 }); { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(-0.5, 0.13); f.lineTo(0, 0.28); b.add(new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }), 0xff5a3a, { b: B.aR, p: [0, -0.42, -0.41], r: [0, PI, 0], gl: 0.2 }); }
  return mens(b, { broek: 0x3a4a8a, laars: 0xb8602a, mouw: 0xffb52e, hand: 0xfff0d8, trui: 0xffb52e, riem: 0x7a3a1a, wenk: 0x5a2a1a, lief: 1 });
};
const donker = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();
// vijf typetjes, elk met een eigen hoed, gezicht en bouw. De hoed zit los op het hoofd en flappert mee met het rennen.
const HP = [0, 1.26, 0], LOS = { b: B.sp };
const bolP = (R, h, k = 0.9) => [[0, h], [R * 0.34, h * 0.955], [R * 0.66, h * 0.78], [R * 0.90, h * 0.46], [R, h * 0.12], [R * 1.01, 0]];
const TYPE = [
  (b, c) => {   // Puntje: lange slappe punthoed met een pompon; huppelt
    const buig = (q) => { const k = Math.max(0, q.y - 0.30); return V3(q.x - k * k * 0.80, q.y - k * k * 0.34, q.z); };
    const h = hoed(b, c, [[0, 1.24], [0.075, 1.17], [0.16, 0.92], [0.27, 0.62], [0.385, 0.34], [0.50, 0.12], [0.565, 0]], { p: [0, 1.40, 0], kantel: 0.06, vorm: buig, nv: 15, glansV: 0.55, stippen: [[0.10, 0.78, 0.085], [0.95, 0.62, 0.066], [-0.75, 0.72, 0.074], [0.45, 0.50, 0.052], [2.2, 0.7, 0.07]] });
    const t = h.P(0, 0); b.ell(0xffffff, [t.x - 0.05, t.y + 0.02, 0], 0.145, { ...LOS, gl: 0.3, g: 0.2, seg: [14, 9] });
    return mens(b, { broek: 0x3a2f8a, laars: 0xe05a3a, mouw: 0xfff0d0, hand: 0xfff0d8, trui: 0xfff0d0, strepen: c, riem: 0x6a3a1e, wenk: 0x1a0b18, er: 0.150, eq: 0.86, mw: 1.15, sp: HP });
  },
  (b, c) => {   // Bolle: rond en breed, platte pet van een hoed, tong uit zijn mond; waggelt
    const h = hoed(b, c, bolP(0.69, 0.35), { p: [-0.10, 1.44, 0], kantel: 0.12, na: 28, stippen: [[0.05, 0.62, 0.125], [0.95, 0.64, 0.10], [-0.85, 0.66, 0.105], [0.3, 0.28, 0.085], [2.1, 0.55, 0.10], [-2.0, 0.5, 0.1]] }), t = h.P(0, 0); b.ell(donker(c, 0.6), [t.x, t.y + 0.01, 0], [0.10, 0.055, 0.10], { ...LOS, g: 0.3, seg: [14, 9] });
    return mens(b, { broek: 0x7a4a2a, laars: 0x3a2f55, mouw: 0xff9a4a, hand: 0xfff0d8, trui: 0xff9a4a, strepen: 0xffe0a0, riem: 0x6a3a1e, wenk: 0x1a0b18, er: 0.135, mw: 1.35, tong: 1, sp: HP });
  },
  (b, c) => {   // Slungel: lang en dun, mini-hoedje met een sprietje, wijd open ogen; grote stappen
    const h = hoed(b, c, bolP(0.405, 0.36), { p: [-0.02, 1.36, 0], kantel: 0.10, na: 28, stippen: [[0.02, 0.62, 0.080], [1.0, 0.60, 0.064], [-0.95, 0.66, 0.068], [0.45, 0.28, 0.050]] }), t = h.P(0, 0);
    b.tube(0x3fae4a, [[t.x, t.y - 0.03, 0, 0.030], [t.x - 0.03, t.y + 0.12, 0, 0.026], [t.x - 0.01, t.y + 0.24, 0, 0.022]], { ...LOS, seg: 9, div: 4 });
    for (const q of [-1, 1]) b.add(blobGeo((x, y, z) => { const w = Math.sqrt(Math.max(0, 1 - x * x)); return [(x + 1) * 0.145, y * 0.028 * w + 0.07 * Math.sin((x + 1) * 1.2), z * 0.085 * (0.5 + 0.5 * w)]; }, 16, 10), 0x7af05a, { ...LOS, p: [t.x - 0.01, t.y + 0.235, 0], r: [0.5, q < 0 ? PI : 0, 0.18], ro: 'YXZ', g: 0.3, gl: 0.1 });
    return mens(b, { broek: 0x2f6a8a, laars: 0xffc23a, mouw: 0x9a5cff, hand: 0xfff0d8, trui: 0x9a5cff, riem: 0x6a3a1e, wenk: 0x1a0b18, er: 0.162, eq: 0.76, pr: 0.38, mw: 1.0, tand: 1, sp: HP });
  },
  (b, c) => {   // Ukkie: klein mannetje onder een veel te grote hoed; rent gillend met zijn armen omhoog
    hoed(b, c, bolP(0.80, 0.70), { p: [-0.10, 1.47, 0], kantel: 0.13, na: 32, nv: 11, glansV: 0.40, glansA: 0.35, stippen: [[0.10, 0.62, 0.165], [0.88, 0.70, 0.11], [-0.95, 0.66, 0.13], [0.50, 0.33, 0.105], [-0.75, 0.36, 0.09], [1.9, 0.55, 0.14], [-1.8, 0.55, 0.15]] });
    return mens(b, { broek: 0xe0527a, laars: 0x2f6a8a, mouw: 0x3fd0c0, hand: 0xfff0d8, trui: 0x3fd0c0, riem: 0x6a3a1e, wenk: 0x1a0b18, lief: 0, hoog: 1, er: 0.165, ey: 1.16, mw: 1.3, tong: 1, my: 0.945, sp: [0, 1.30, 0] });
  },
  (b, c) => {   // Stoer: hoed scheef met een bloem, zonnebril op en brede grijns
    const h = hoed(b, c, bolP(0.60, 0.47), { p: [-0.05, 1.40, 0], kantel: 0.17, na: 28, stippen: [[-0.30, 0.66, 0.110], [-1.15, 0.64, 0.085], [0.05, 0.30, 0.075], [2.2, 0.5, 0.1]] });
    { const p = h.P(FA - 0.62, 0.36), n = h.N(FA - 0.62, 0.36), t = V3(0, 1, 0).cross(n).normalize(), u = V3(0, 0, 0).crossVectors(n, t), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), n)); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3, q = p.clone().addScaledVector(n, 0.03).addScaledVector(t, Math.cos(a) * 0.085).addScaledVector(u, Math.sin(a) * 0.085); b.ell(0xffffff, [q.x, q.y, q.z], [0.062, 0.062, 0.03], { ...LOS, r: [e.x, e.y, e.z], gl: 0.4, g: 0, seg: [9, 5] }); } p.addScaledVector(n, 0.055); b.ell(0xffc23a, [p.x, p.y, p.z], [0.052, 0.052, 0.035], { ...LOS, r: [e.x, e.y, e.z], gl: 0.4, g: 0, seg: [9, 5] }); }
    const piv = mens(b, { broek: 0x2a2148, laars: 0xffffff, mouw: 0x2a2148, hand: 0xfff0d8, trui: 0xff4f6e, strepen: 0xffffff, riem: 0xffc23a, wenk: 0x1a0b18, geenOog: 1, mw: 1.35, sp: HP });
    // zonnebril: twee gladde glazen met één strakke glans, een brug en pootjes
    const gl = new THREE.Shape(); gl.moveTo(-0.125, 0.068); gl.lineTo(0.125, 0.068); gl.quadraticCurveTo(0.138, 0.0, 0.10, -0.052); gl.quadraticCurveTo(0.06, -0.085, -0.02, -0.08); gl.quadraticCurveTo(-0.125, -0.072, -0.125, 0.068);
    for (const q of [-1, 1]) { const a = FA - q * 0.42, p = [Math.cos(a) * 0.318, 1.145, Math.sin(a) * 0.318], g = new THREE.ExtrudeGeometry(gl, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.010, bevelSegments: 1, curveSegments: 5 }); if (q > 0) g.scale(-1, 1, 1); b.add(g, 0x1a0b18, { p, r: [0, PI / 2 - a, 0], g: 0.3 }); const s = new THREE.Shape(); s.moveTo(-0.075, 0.045); s.lineTo(-0.030, 0.045); s.lineTo(-0.062, -0.035); s.lineTo(-0.092, -0.010); s.closePath(); b.add(new THREE.ShapeGeometry(s), 0xbfe8ff, { ...PL(0), p: [p[0] + Math.cos(a) * 0.050, p[1], p[2] + Math.sin(a) * 0.050], r: [0, PI / 2 - a, 0], gl: 0.8 }); b.tube(0x1a0b18, [[Math.cos(a - q * 0.40) * 0.325, 1.19, Math.sin(a - q * 0.40) * 0.325, 0.018], [Math.cos(a - q * 1.1) * 0.312, 1.185, Math.sin(a - q * 1.1) * 0.312, 0.016]], { seg: 7, div: 3 }); }
    { const p = face(0, 1.185, 0.345); b.ell(0x1a0b18, p, [0.05, 0.018, 0.02], { r: [0, ry0, 0], seg: [10, 6] }); }
    return piv;
  },
];
const ry0 = PI / 2 - FA;
const BOUW = [[1, 1], [1.10, 0.97], [1.04, 1.12], [0.82, 0.80], [1.03, 1.02]];      // breed, hoog
for (const k of VOLK) { MAKE[k] = (b) => TYPE[k[5]](b, BLUB_COLORS[k]); MAKE[k].bouw = BOUW[k[5]]; }
MAKE.goud = (b) => {   // Gouden Zwam: glimmende gouden hoed met vonken
  hoed(b, 0xffd23a, bolP(0.64, 0.50), { p: [-0.04, 1.38, 0], kantel: 0.10, stip: 0xfff6b0, stippen: [[0.05, 0.62, 0.12], [0.95, 0.64, 0.10], [-0.85, 0.66, 0.105], [0.4, 0.30, 0.08], [2.1, 0.55, 0.1]] });
  for (const [u, y, d, r] of [[-0.55, 2.05, 0, 0.09], [0.50, 2.12, 0.1, 0.12], [0, 2.30, 0, 0.08]]) b.add(new THREE.OctahedronGeometry(r, 0), 0xfff6b0, { b: B.sp, p: face(u, y, d), gl: 0.9 });
  return mens(b, { broek: 0xc8701a, laars: 0x8a4a28, mouw: 0xffc23a, hand: 0xfff0d8, trui: 0xffc23a, strepen: 0xf08a1a, riem: 0x6a3a1e, wenk: 0x1a0b18, mw: 1.2, sp: HP });
};
const LUCHT = { b: B.sp }, lijf = (b, i, o) => { if (i !== 2) hoed(b, VKL[i], bolP(0.57, 0.44), { bot: 0, p: [-0.04, 1.38, 0], stippen: [[0.05, 0.62, 0.105], [0.95, 0.64, 0.085], [-0.85, 0.66, 0.09], [0.4, 0.30, 0.07]] }); return mens(b, { broek: 0x3a2f8a, laars: 0xe05a3a, hand: 0xfff0d8, riem: 0x2a1610, wenk: 0x1a0b18, er: 0.150, eq: 0.86, mw: 1.25, sp: [0, 1.7, 0], ...o }); };
const bol = (b, c, x, y, r) => { b.add(blobGeo((X, Y, Z) => [x + X * r, y + Y * r * (Y < 0 ? 1.36 : 1.18), Z * r], 16, 12), c, { ...LUCHT, g: 1, j: 0.4, gl: 0.08 }); b.tube(0xfff0d0, [[x, y - r * 1.36, 0, 0.026], [x * 0.3, 1.72, 0, 0.026]], { ...LUCHT, seg: 5, div: 1 }); };
MAKE.ballon0 = (b) => { bol(b, 0xff4f5e, 0, 2.95, 0.62); return lijf(b, 0, { mouw: 0xfff0d0, trui: 0xfff0d0, strepen: 0xff9a2e }); };
MAKE.ballon1 = (b) => {      // hangt aan een veel te grote paraplu
  for (let i = 0; i < 8; i++) b.add(new THREE.SphereGeometry(1, 4, 7, i / 8 * TAU, TAU / 8, 0, PI * 0.5), i % 2 ? 0xffffff : 0xff5a8a, { ...LUCHT, p: [0, 2.55, 0], s: [1.05, 0.62, 1.05], g: 0.7 }); b.tube(0x5a3520, [[0, 3.3, 0, 0.035], [0, 1.7, 0, 0.035]], { ...LUCHT, seg: 6, div: 1 }); b.ell(0xffd23a, [0, 3.3, 0], 0.08, { ...LUCHT, seg: [8, 6] });
  return lijf(b, 1, { mouw: 0xffc23a, trui: 0xffc23a, tong: 1 }); };
MAKE.ballon2 = (b) => {      // propellerpet op volle kracht
  hoed(b, 0xb0f03a, bolP(0.42, 0.36), { bot: 0, p: [-0.02, 1.35, 0], na: 30 }); b.ell(0xff5a3a, face(0, 1.36, 0.42), [0.24, 0.035, 0.20], { g: 0.4, seg: [18, 8], r: [0, PI / 2 - FA, 0] }); b.tube(0x5a6480, [[0, 1.6, 0, 0.045], [0, 1.95, 0, 0.045]], { ...LUCHT, seg: 6, div: 1 }); for (const q of [-1, 1]) b.ell(q < 0 ? 0xff5a3a : 0xffd23a, [q * 0.52, 1.98, 0], [0.54, 0.07, 0.17], { ...LUCHT, g: 0.8, seg: [12, 6] }); b.ell(0xffffff, [0, 2.0, 0], 0.1, { ...LUCHT, seg: [8, 6] });
  return lijf(b, 2, { mouw: 0xff5a3a, trui: 0xff5a3a, strepen: 0xffe0a0, tand: 1, er: 0.162, pr: 0.38 }); };
MAKE.ballon3 = (b) => { bol(b, 0x5ad0ff, -0.42, 2.62, 0.40); bol(b, 0xffd23a, 0.42, 2.66, 0.40); bol(b, 0xff7ac0, 0, 3.12, 0.44); return lijf(b, 3, { mouw: 0x9a5cff, trui: 0x9a5cff, tong: 1 }); };
export { opp };
const _geo = new Map();
export function blubGeo(kind) {
  if (!_geo.has(kind)) { const b = builder(); let g; const piv = detail(MENS[kind] ? 1 : 0.72, () => { const q = MAKE[kind](b); g = b.build(); return q; }); { const m = g.attributes.aMat.array, a = g.attributes.aO?.array; if (a) for (let i = 0; i < m.length; i += 3) if (Math.abs(m[i + 2] - GEENLIJN) < 1e-3) { a[i] = a[i + 1] = a[i + 2] = 0; m[i + 2] = 0; } else if (Math.abs(m[i + 2] - STEKELLIJN) < 1e-3) { const L = 0.8 / (Math.hypot(a[i], a[i + 1], a[i + 2]) || 1); a[i] *= L; a[i + 1] *= L; a[i + 2] *= L; m[i + 2] = 0; } } const w = MAKE[kind].bouw || [1, 1]; if (MAKE[kind].bouw) g.scale(w[0], w[1], w[0]); g.userData.piv = piv.map((p) => new THREE.Vector3(p[0] * w[0], p[1] * w[1], p[2] * w[0])); _geo.set(kind, g); }
  return _geo.get(kind);
}

// iA: x,y,z,schaal · iB: richting, plat (1 = normaal), dril, fase · iC: ren, paniek, kijk-x, kijk-y · iD: knipper, kantel, flits, mond
const VS = `
attribute vec3 color; attribute vec3 aMat; attribute float aB; attribute vec4 iA, iB, iC, iD;
#if STIJL > 0
attribute vec2 iE; varying float vFl;
#endif
uniform vec3 uPv[12]; uniform float uTime, uMens, uLift, uProp; varying vec3 vC, vN, vW, vM; varying float vF;
${V2D}
vec3 rod(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  int id = int(aB + 0.5); vec3 pv = uPv[id], p = position - pv, n = NRM; float ph = iB.w, run = iC.x, pan = iC.y, sq = iB.y;
  vec3 R = vec3(${FR.map((x) => x.toFixed(4)).join(',')}), D = vec3(${FD.map((x) => x.toFixed(4)).join(',')}); float flat01 = smoothstep(0.75, 0.25, sq);
  float bob = abs(sin(ph)) * 0.15 * run, sa = sin(ph), zz = 0.0; const vec3 Z = vec3(0.0, 0.0, 1.0); bool leg = id == 1 || id == 2;
  if (leg) {   // heup zwaait, knie buigt in de zwaai naar voren, voet klapt na
    float a = ph + (id == 1 ? 0.0 : 3.14159), hi = sin(a) * 1.02 * run + 0.10 * run, kn = -(0.18 + 1.55 * max(0.0, cos(a))) * run, H = pv.y, K = -H * 0.5; float lo = smoothstep(K + 0.05, K - 0.05, p.y);
    vec3 q = p - vec3(0.0, K, 0.0); q = rod(q, Z, kn * lo); p = q + vec3(0.0, K, 0.0); n = rod(n, Z, kn * lo + hi); p = rod(p, Z, hi); if (uMens < 0.5) p.y += 0.0; }
  else if (id == 3 || id == 4) { float sd = id == 3 ? 1.0 : -1.0;
    if (uMens > 0.5) { float a = mix(-sd * sa * 1.15 * run + 0.15, 3.35 + 0.35 * sin(uTime * 22.0 + ph + sd), pan); p = rod(p, Z, a); n = rod(n, Z, a); }
    else { vec3 o = normalize(vec3(pv.x, 0.0, pv.z)), k = cross(o, vec3(0.0, 1.0, 0.0)); float a = mix(-0.75, 0.95 + 0.5 * sin(uTime * 24.0 + ph + sd), pan); p = rod(p, k, a); n = rod(n, k, a); float w = -sd * sa * 1.1 * run * (1.0 - pan); p = rod(p, Z, w); n = rod(n, Z, w); } }
  else if (id >= 5 && id <= 8) { p *= 1.0 + 0.16 * pan; float bl = max(0.08, 1.0 - iD.x);
    if (id >= 7) { p = mix(p, p - D * 0.0, 0.0); p = D * dot(p, D) + (p - D * dot(p, D)) * (1.0 - 0.28 * pan); p += (R * iC.z + vec3(0.0, iC.w, 0.0)) * 0.085 - D * dot(iC.zw, iC.zw) * 0.022; }
    p.y *= bl; p *= 1.0 + 0.25 * flat01; p.y *= 1.0 + 1.1 * flat01; pv.y += 0.55 * flat01; p.x += flat01 * 0.0; }
  else if (id == 9) { p.y *= mix(0.62, 1.5, iD.w); p.xz *= mix(1.15, 0.92, iD.w); }
  else if (id == 10) { float a = -iB.z * 1.3 - run * 0.16 * sin(ph * 2.0); p = rod(p, vec3(0.0, 0.0, 1.0), a); n = rod(n, vec3(0.0, 0.0, 1.0), a); }
  else if (id == 11) { p.y += 0.10 * pan - 0.015 * run; }
  if (uProp > 0.5 && id == 10 && p.y + pv.y > 1.88) { float a = uTime * 23.0 + ph, c = cos(a), s = sin(a); p.xz = vec2(c * p.x + s * p.z, c * p.z - s * p.x); n.xz = vec2(c * n.x + s * n.z, c * n.z - s * n.x); p.y += 0.02 * s; }      // propeller draait om zijn as
  p += pv; if (!leg) p.y += uLift; if (uProp > 0.5) p.y += 0.13 * sin(uTime * 3.4 + iA.x * 0.05) + 0.018 * sin(uTime * 46.0); p.y += bob * (leg ? 0.8 : 1.0);
  float yy = max(0.0, p.y); if (uMens < 0.5) { p.x += yy * 0.20 * run; p.x += (sin(yy * 4.2 - uTime * 17.0 + ph) * 0.35 + 0.65) * iB.z * yy * 0.42; }      // alleen gelei trekt scheef; het volk leunt als geheel (iD.y)
  float br = 1.0 + 0.025 * sin(uTime * 5.0 + iB.w * 0.1); float sy = sq * br, sx = min(2.1, 1.0 / sqrt(max(sy, 0.05)));
  p.y *= sy; p.xz *= sx; n = normalize(vec3(n.x / sx, n.y / sy, n.z / sx));
  float c = cos(iD.y), s = sin(iD.y); vec2 q = vec2(p.x, p.y - 0.5 * sq); p.x = c * q.x - s * q.y; p.y = s * q.x + c * q.y + 0.5 * sq; n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
  if (iB.x > 5.0) { float w = iB.x - 10.0, cw = cos(w), sw = sin(w); p.xz = vec2(cw * p.x + sw * p.z, cw * p.z - sw * p.x); n.xz = vec2(cw * n.x + sw * n.z, cw * n.z - sw * n.x); }      // tollen: echt om de eigen as
  else { p.x *= iB.x; n.x *= iB.x; }
  vec4 w = modelMatrix * vec4(p * iA.w + iA.xyz, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * n; vC = color; vM = aMat; vF = iD.z;
#if STIJL > 0
  { vec2 o = (modelMatrix * vec4(iA.xyz, 1.0)).xy; vC = NAAR_INKT(vC); vFl = iB.x; w.xyz = smeer(w.xyz, vN, o + vec2(0.0, 0.6), iE); gl_Position = knalPos(w.xyz, vN, o, 0.0, 1.0); 
#ifdef HULL
  if (aMat.z > 0.29 && aMat.z < 0.31) gl_Position.z += 0.0034;   // HOEDLIJN
#endif
  }
#else
  gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`;
const FS = `varying vec3 vC, vN, vW, vM; varying float vF;\n${F2D}\n${SHADE}
void main() {
#if STIJL > 0
  gl_FragColor = vec4(mix(toon(vC, normalize(vN), vM), vec3(1.0, 0.97, 0.9), step(0.35, vF)), 1.0); return;
#endif
  vec3 c = knalShade(vC, normalize(vN), normalize(cameraPosition - vW), vM); c = mix(c, vec3(1.0, 0.97, 0.9), vF * 0.8); gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
// platte versie (stijl 5): zelfde beweging, maar de botjes dragen platte tekeningen in plaats van een model
const VSP = VS.slice(0, VS.indexOf('#if STIJL > 0\n  { vec2 o')).replace(/#if STIJL > 0\nattribute vec2 iE; varying float vFl;\n#endif/, 'attribute vec2 iE; varying vec2 vU;').replace('attribute vec3 color; attribute vec3 aMat;', '').replace(V2D, '').replace('n = NRM;', 'n = vec3(0.0, 0.0, 1.0); vU = uv;').replace('vC = color; vM = aMat;', '')
  + ' w = vec4((modelMatrix * vec4(p * iA.w + iA.xyz, 1.0)).xy, modelMatrix[3].z + iA.z, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }';
const FSB = 'varying vec2 vU; varying float vF; uniform sampler2D map; void main(){ vec4 c = texture2D(map, vU, -0.8); if (c.a < 0.004) discard; c.rgb = mix(c.rgb, vec3(1.0, 0.97, 0.90) * c.a, step(0.35, vF) * 0.9); gl_FragColor = c; }';
class Batch {
  constructor(kind, cap) {
    const g0 = blubGeo(kind), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    this.cap = cap; this.n = 0; this.a = []; for (const k of ['iA', 'iB', 'iC', 'iD']) { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); this.a.push(at); }
    this.mat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uPv: { value: g0.userData.piv }, uMens: { value: MENS[kind] ? 1 : 0 }, uLift: { value: MENS[kind] ? 0 : LIFT }, uProp: { value: kind === 'ballon2' ? 1 : 0 } }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide }); reg(this.mat); this.aE = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); this.aE.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iE', this.aE);
    this.uit = onStyle((s) => { const t = 'r_' + kind; if (s === 5 && !this.pm && TEK[t]) { const N = {}; for (const k in B) N[k] = [...g0.userData.piv[B[k]]]; const v = vel(t, B, N), q = new THREE.InstancedBufferGeometry(); q.index = v.geo.index; for (const k in v.geo.attributes) q.setAttribute(k, v.geo.attributes[k]); for (const [i, k] of ['iA', 'iB', 'iC', 'iD'].entries()) q.setAttribute(k, this.a[i]); q.setAttribute('iE', this.aE); q.instanceCount = 0; this.pm = new THREE.Mesh(q, platMat(VSP, v.tex, { uTime: U.uTime, uPv: this.mat.uniforms.uPv, uMens: this.mat.uniforms.uMens, uLift: this.mat.uniforms.uLift, uProp: this.mat.uniforms.uProp }, FSB)); this.pm.frustumCulled = false; this.pm.renderOrder = /^(goud|gulle|helm)$/.test(kind) ? 2.6 : 2; } if (this.pm && this.mesh) this.kies(s); });
    g.instanceCount = 0; this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.name = 'blub_' + kind; this.hull = regHull(new THREE.Mesh(schilGeo(g, 0.2), hullMat(this.mat, HULL_FS.replace('varying vec3 vC;', 'varying vec3 vC; varying float vFl;').replace('void main() {', 'void main() { if (gl_FrontFacing == (vFl > 0.0)) discard;'), THREE.DoubleSide))); this.mesh.add(this.hull); this.groep = new THREE.Group(); this.groep.add(this.mesh); if (this.pm) this.kies(ST.n);
  }
  kies(s) { if (!this.pm.parent) this.groep.add(this.pm); this.vlak = s === 5; this.mesh.visible = !this.vlak && this.n > 0; this.pm.visible = this.vlak; }
  put(b) {
    const i = this.n; if (i >= this.cap || b.hid) return; this.n++; const j = i * 4, [A, Bb, C, D] = this.a;
    let a = A.array; a[j] = b.x; a[j + 1] = b.y + b.hy; a[j + 2] = b.z; a[j + 3] = b.scale * b.vis;
    a = Bb.array; a[j] = b.tol ? 10 + b.tol % TAU : b.d; a[j + 1] = b.sq; a[j + 2] = b.wob; a[j + 3] = ST.n === 5 ? Math.floor(b.ph / 0.785398) * 0.785398 : b.ph;
    a = C.array; a[j] = b.run; a[j + 1] = b.pan; a[j + 2] = b.lx; a[j + 3] = b.ly;
    a = D.array; a[j] = b.bl; a[j + 1] = b.rot; a[j + 2] = b.fl; a[j + 3] = b.mo;
    if (ST.n) { const e = this.aE.array, w = b.state === 'weg', k = w ? Math.max(0, 1 - b.st * 7) * 0.03 : 0; e[i * 2] = clamp(-b.vx * k, -0.6, 0.6); e[i * 2 + 1] = w ? clamp(-b.vy * k, -0.6, 0) : 0; }
  }
  flush() { this.geo.instanceCount = this.hull.geometry.instanceCount = this.n; if (this.pm) this.pm.geometry.instanceCount = this.vlak ? this.n : 0; this.mesh.visible = !this.vlak && this.n > 0; if (this.n) { for (const a of this.a) a.needsUpdate = true; if (ST.n) this.aE.needsUpdate = true; } this.n = 0; }
  dispose() { this.uit(); this.pm?.material.dispose(); this.groep.parent?.remove(this.groep); dropHull(this.hull); this.hull.material.dispose(); this.geo.dispose(); this.mat.dispose(); }
}

let _seed = 1;
class Blub {
  constructor() { this.x = this.y = this.z = 0; this.reset('drup', 0, {}); }
  reset(kind, x, o) {
    const s = this.seed = hash(_seed++);
    this.kind = kind; this.x = x; this.y = o.y || 0; this.z = o.z ?? (s - 0.5) * 1.3; this.vx = o.vx ?? 0; this.vy = 0; this.scale = (o.scale || 1) * (0.95 + 0.10 * hash(s * 91)) * (KS[kind] || 1);
    this.dir = o.dir || (this.vx < 0 ? -1 : 1); this.d = this.dir; this.state = o.state || (this.vx ? 'loop' : 'stil'); this.st = 0; this.alive = true; this.used = true; this.hid = false; this.opPlof = null; this.userData = o.data ?? null;
    this.sq = 1; this.sqV = 0; this.wob = 0; this.wobV = 0; this.ph = s * TAU; this.run = 0; this.pan = 0; this.lx = 0; this.ly = 0; this.bl = 0; this.blT = s * 4; this.rot = 0; this.rotV = 0; this.fl = 0; this.mo = 0.1; this.vis = 1; this.pvx = this.vx; this.hy = 0; this.hv = 0; this.nb = 0; this.tol = 0; this.wie = kind.startsWith('zwam') ? +kind[5] : -1; this.kT = s * 2; this.kA = 0;
    return this;
  }
  set(state) { if (state !== this.state) { this.state = state; this.st = 0; } return this; }
  // tik/bots: veer indrukken (−) of uitrekken (+)
  bump(v) { this.sqV += v; }
  step(dt, t, h) {
    this.st += dt; const S = this.state;
    if (this.vis < 1 && this.alive) this.vis = Math.min(1, this.vis + dt * 5);
    let run = 0, pan = 0, lx = 0.35, ly = -0.05, mo = 0.25, rest = 1; const hum = MENS[this.kind], jui = this.kind === 'juicher';
    const near = h && S !== 'plat' && S !== 'weg' && S !== 'vrij';
    if (S === 'loop') { run = 1; mo = 0.35; if (jui) { pan = 1; mo = 0.9; } }
    if (S === 'loop' && this.wie >= 0) {      // elk typetje rent op zijn eigen manier
      const w = this.wie, v0 = Math.abs(this.vx); this.kT -= dt; if (this.kT < 0) { this.kT = 0.9 + 2.2 * hash(t + this.seed * 3); this.kA = 0.55; if (this.y < 0.1 && this.hy <= 0 && w !== 1) { this.hv = w === 0 ? 11 : 8; this.hy = 0.01; } } this.kA -= dt;
      this.rot = damp(this.rot, (w === 1 ? Math.sin(this.ph) * 0.14 : w === 2 ? Math.sin(this.ph) * 0.05 : w === 4 ? 0.07 * Math.sin(this.ph * 0.5) : 0) - Math.min(0.17, 0.05 + v0 * 0.003), 14, dt);
      if (w === 3) mo = 0.95; else if (w === 1) mo = 0.6; else if (this.kA > 0) { mo = 0.9; if (w === 0) pan = 0.8; }
      if (w === 2 && this.kA > 0) lx = -0.9;      // kijkt om
    }
    if (S === 'paniek') { run = 1; pan = 1; mo = 0.9; }
    if (S === 'prik') { run = 1; pan = 1; mo = 1; lx = 0; ly = 0.9; rest = 0.93; }      // Snuf zit op zijn stekels: hollen en tollen (tol = draaihoek, gezet door game.js)
    if (S === 'kijk') { ly = 1; lx = 0.2; mo = 0.75; pan = 0.25 + 0.2 * Math.sin(t * 5 + this.seed * 9); rest = 0.94; }
    if (S === 'vrij' || S === 'kleef') { pan = S === 'kleef' ? 0 : 0.8; mo = 0.6; }
    if (S === 'juich') { pan = 1; mo = 0.8; this.y = Math.abs(Math.sin(t * 11 + this.seed * 7)) * 0.4; }
    if (near) {   // kijkt naar de vlieger; schrikt als hij laag en dichtbij komt
      const dx = h.x - this.x, dy = h.y - this.y - 0.7, L = Math.hypot(dx, dy) + 1e-3;
      if (L < 22 && dy > -1) { const k = sst(22, 9, L); lx = lerp(lx, clamp(dx / L * this.d, -1, 1), k); ly = lerp(ly, clamp(dy / L, -0.6, 1), k); if (L < 7 && this.kind !== 'plak' && this.kind !== 'helm' && !jui) { pan = Math.max(pan, sst(7, 3.5, L)); mo = Math.max(mo, 0.95 * k); } }
    }
    const v = Math.abs(this.vx); if (run && v < 0.02) run = 0.0; if (S === 'plat' || S === 'weg') { run = 0; }
    this.run = damp(this.run, run, 18, dt); this.pan = damp(this.pan, pan, 18, dt); this.lx = damp(this.lx, lx, 18, dt); this.ly = damp(this.ly, ly, 18, dt); this.mo = damp(this.mo, mo, 24, dt);
    this.ph += dt * (this.run > 0.05 ? TAU * clamp(2.7 + v * 0.17 + (jui ? 0 : this.pan * 0.9), 2.7, 5.2) : 2);   // 2,7–5 volle passen per seconde if (this.ph > 628.3) this.ph -= 628.3185;
    this.blT -= dt; if (this.blT < 0) { this.blT = 1.5 + 3 * hash(t + this.seed); this.bl = 1; } this.bl = Math.max(0, this.bl - dt * 7);
    this.d = damp(this.d, this.dir, 22, dt); if (this.hy > 0 || this.hv > 0) { this.hv -= 48 * dt; this.hy += this.hv * dt; if (this.hy <= 0) { this.hy = this.hv = 0; this.sqV -= 9; } this.pan = Math.max(this.pan, 0.8); } this.fl = Math.max(0, this.fl - dt * 6);
    // drillen: veren op plat en zijwaarts
    if (S !== 'plat') { this.sqV += ((rest - this.sq) * 620 - this.sqV * 24) * dt; this.sq = clamp(this.sq + this.sqV * dt, 0.3, 1.7); }
    const ax = (this.vx - this.pvx) * 0.35; this.pvx = this.vx;
    this.wobV += (-this.wob * 420 - this.wobV * 15) * dt - ax * (hum ? 1 : 4); this.wob = clamp(this.wob + this.wobV * dt, hum ? -0.22 : -0.6, hum ? 0.22 : 0.6); if (hum && S === 'loop') this.sq = clamp(this.sq, 0.88, 1.10);
if (S === 'plat') {   // pannenkoek: in één klap plat, trilt kort en spat weg (0,26 s)
      const k = this.st; this.sq = k < 0.03 ? lerp(this.sq, 0.13, 0.8) : 0.13 + 0.05 * Math.sin(k * 95) * Math.exp(-k * 14); this.bl = 0; this.ly = 0.9; this.mo = 0.3; this.x += this.vx * dt * Math.exp(-k * 9);
      if (k > 0.19) this.vis = Math.max(0, 1 - (k - 0.19) / 0.07); if (k > 0.26) this.used = false;
    } else if (S === 'weg') {   // weggeslingerd: zwaartekracht, tollen, stuitert één of twee keer na
      this.vy -= 46 * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.rotV * dt; this.pan = 1; this.mo = 1; this.sq = clamp(1 + Math.abs(this.vy) * 0.005, 1, 1.1);
      if (this.y < 0 && this.vy < 0) { if (this.nb++ > 1 || this.vy > -7) { this.set('plof'); this.y = 0; } else { this.y = 0; this.vy *= -0.42; this.vx *= 0.62; this.rotV *= 0.7; } } if (this.st > 2.5) this.used = false; if (this.state === 'plof' && this.opPlof) this.opPlof(this);
    } else if (S === 'plof') { const k = this.st / 0.08; this.vis = k < 1 ? 1 + k * 0.35 : 0; this.fl = 1; if (k >= 1) this.used = false; } else if (S !== 'vrij' && S !== 'kleef') { this.x += this.vx * dt; if (this.vx) this.dir = this.vx < 0 ? -1 : 1; }
  }
}
// ---- schaduwvlekjes (gedeeld) ----
export class Shadows {
  constructor(cap) {
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.cap = cap; this.n = 0; this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iS', this.a); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 iS; varying vec2 q; varying float a; void main(){ q = position.xz; a = iS.w; gl_Position = projectionMatrix * viewMatrix * vec4(position.x * iS.z + iS.x, 0.035, position.z * iS.z * 0.62 + iS.y, 1.0); }', fragmentShader: 'varying vec2 q; varying float a; uniform vec3 uInk; void main(){ float r = dot(q, q); \n#if STIJL > 0\n gl_FragColor = vec4(uInk, step(r, 0.8) * min(a, 0.55));\n#else\n gl_FragColor = vec4(0.035, 0.012, 0.10, a * smoothstep(1.0, 0.25, r));\n#endif\n }' }); reg(this.mat);
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  put(x, z, r, a) { if (this.n >= this.cap || a < 0.02) return; const j = this.n++ * 4, q = this.a.array; q[j] = x; q[j + 1] = z; q[j + 2] = r; q[j + 3] = a; }
  flush() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.a.needsUpdate = true; this.n = 0; }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}
// Veld: spawn(kind, x, {vx, y, z, scale, dir, state, data}) → Blub (x, y, vx, dir, state vrij te schrijven) · kill(blub, 'plat'|'weg'|'plof', {vx, vy})
// update(dt, t, {x, y}) met de positie van de vlieger. list = levende Blubs (alleen lezen).
export function createBlubField(scene, { cap = 40 } = {}) {
  const root = new THREE.Group(); root.name = 'blubveld'; scene.add(root);
  const bat = {}; for (const k of BLUB_KINDS) { bat[k] = new Batch(k, /^(gulle|plak|juicher|goud|rover|drup|bolle|sliert|knob)$/.test(k) ? 8 : cap); root.add(bat[k].groep); }
  const sh = new Shadows(cap * 4 + 24); root.add(sh.mesh);
  const pool = [], act = [], list = []; let seen = IMPACT.n;
  return {
    root, list, all: act,
    spawn(kind, x, o = {}) { if (!bat[kind]) kind = 'drup'; const b = (pool.pop() || new Blub()).reset(kind, x, o); act.push(b); list.push(b); return b; },
    kill(b, how = 'plat', o = {}) {
      if (!b || !b.alive) return; b.alive = false; const i = list.indexOf(b); if (i >= 0) { list[i] = list[list.length - 1]; list.pop(); }
      if (how === 'direct') { b.used = false; return; } b.set(how); b.fl = how === 'plat' ? 0.7 : 0.4;
      if (how === 'plat') { b.vx *= 0.3; b.y = 0; } if (how === 'weg') { const p = o.power || 1; b.vx = o.vx ?? (8 + b.seed * 12) * p; b.vy = o.vy ?? (13 + b.seed * 9) * p; b.rotV = -(10 + b.seed * 14) * Math.sign(b.vx || 1); b.nb = 0; }
    },
    clear() { for (const b of act) { b.alive = false; pool.push(b); } act.length = list.length = 0; },
    update(dt, t, hero) {
      if (IMPACT.n !== seen) { seen = IMPACT.n; for (const b of list) { const d = Math.abs(b.x - IMPACT.x), r = 3 + 5 * IMPACT.p; if (d < r && b.y < 0.5) { b.hv = (7 + 9 * IMPACT.p) * (1 - d / r); b.hy = 0.01; b.sqV += 6; } } }
      let rest = Math.min(dt, 0.5); do { const h = Math.min(rest, 0.034); rest -= h; for (let i = act.length - 1; i >= 0; i--) if (act[i].used) act[i].step(h, t - rest, hero); } while (rest > 1e-4);   // echte tijd wordt altijd ingehaald
      for (let i = act.length - 1; i >= 0; i--) {
        const b = act[i];
        if (!b.used) { act[i] = act[act.length - 1]; act.pop(); pool.push(b); continue; }
        bat[b.kind].put(b); if (!b.hid) sh.put(b.x, b.z, (b.state === 'plat' ? 1.0 : 0.62) * b.scale * b.vis, 0.62 * clamp(1 - (b.y + b.hy) / 7, 0, 1));
      }
      for (const k of BLUB_KINDS) bat[k].flush(); sh.flush();
    },
    dispose() { for (const k of BLUB_KINDS) bat[k].dispose(); sh.dispose(); scene.remove(root); },
  };
}
// Losse Blub (menu, ei-kaartje, kleven aan Snuf): zelfde vorm en animatie
export function createBlub(kind = 'drup') {
  const bt = new Batch(kind, 1), root = new THREE.Group(), b = new Blub().reset(kind, 0, { z: 0 }); b.vis = 1; b.scale = 1; root.add(bt.groep); let vx = 0;
  return { root, kind, blub: b, setAction(n) { if (n === 'plat') b.fl = 0.6; b.set(n); vx = n === 'loop' ? 5 : n === 'paniek' ? 7 : 0; if (n === 'weg') { b.vy = 14; b.rotV = -14; } }, bump: (v) => b.bump(v), get action() { return b.state; },
    update(dt, t, o) { b.vx = b.pvx = o?.vx ?? vx; let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; b.step(h, t - q, o?.hero || null); } while (q > 1e-4); b.x = 0; if (b.state !== 'weg' && b.state !== 'juich') b.y = 0; b.used = true; bt.put(b); bt.flush(); }, dispose() { root.parent?.remove(root); bt.dispose(); } };
}

/** draaipunten van een rennertje, voor tests/p2piv.py */
export const pivots = (k) => { const g = blubGeo(k), o = {}; for (const n in B) o[n] = [...g.userData.piv[B[n]]]; return o; };
