// blubs.js — alles wat beneden rent: Blubs (gelei-gespuis), Rovertjes (gemaskerde paddenstoelboefjes), helm-Rovers en juichende dorpelingen.
// Soorten: drup, bolle, sliert, knob, gulle, plak, rover, helm, juicher.  Een schok (fx.burst('duikklap'|'knal'|'schok')) laat wie dichtbij is vanzelf opspringen.
// Oorspronkelijk: glibberige gelei-sporenwezentjes. Per soort één instanced mesh; alle beweging (rennen, paniek, omhoog
// kijken, pannenkoek, drillen) zit in de vertex-shader, de CPU houdt per Blub alleen een paar veren bij.
import * as THREE from 'three';
import { ST, V2D, F2D, HULL_FS, reg, hullMat, regHull, dropHull, schilGeo } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, hash, U, SHADE, builder, blobGeo, lathe, sph, eye, detail, IMPACT } from './artkit.js';

// het volk: drie gebieden met elk vijf typetjes (Puntje, Bolle, Slungel, Ukkie, Stoer)
const HOED = [[0x5fe07a, 0x9be83a, 0x35dfa8, 0xc4ec4a, 0x7ee85a], [0xff8a2e, 0xff6a4a, 0xffa04a, 0xff7a66, 0xff9a2e], [0xff5cae, 0xff7ac0, 0xff8a9a, 0xff6a8a, 0xff9ad0]];
const VOLK = HOED.flatMap((r, z) => r.map((_, w) => 'zwam' + z + w));
const VLIEG = ['ballon0', 'ballon1', 'ballon2', 'ballon3'], VKL = [0xff9a2e, 0x4a90ff, 0xb0f03a, 0xff7ac0];      // ballon, paraplu, propellerpet, ballontros
export const BLUB_KINDS = ['drup', 'bolle', 'sliert', 'knob', 'gulle', 'plak', 'rover', 'helm', 'juicher', ...VOLK, 'goud', ...VLIEG];
export const BLUB_COLORS = { drup: 0x25e6d2, bolle: 0xff5cae, sliert: 0xa6f23a, knob: 0xff9226, gulle: 0xffcf2e, plak: 0x3aa04e, rover: 0x8a4a9a, helm: 0xb8c4d8, juicher: 0x35c8d8, ...Object.fromEntries(VOLK.map((k) => [k, HOED[k[4]][k[5]]])), goud: 0xffcf2e, ...Object.fromEntries(VLIEG.map((k, i) => [k, VKL[i]])) };
export const MENS = { rover: 1, helm: 1, juicher: 1, ...Object.fromEntries(VOLK.map((k) => [k, 1])), goud: 1, ...Object.fromEntries(VLIEG.map((k) => [k, 1])) };
const KS = { drup: 1.10, bolle: 1.16, knob: 1.14, plak: 1.1 };   // ± 16% van de beeldhoogte
const HIP = 0.36, LIFT = 0.20;
const B = { body: 0, fL: 1, fR: 2, aL: 3, aR: 4, eL: 5, eR: 6, pL: 7, pR: 8, mo: 9, sp: 10, br: 11, sj: 12, pr: 13 };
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
  piv[B.sj] = piv[B.pr] = [0, 0, 0]; return piv;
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
const zuinig = (n, min) => Math.max(min, Math.round(n * 0.78));      // er rennen er tientallen tegelijk: net genoeg vlakjes voor een gladde omtrek
function opp(prof, vorm = null) {
  const c = new THREE.SplineCurve(prof.map(([r, y]) => new THREE.Vector2(r, y))), q = new THREE.Vector2();
  const P = (a, v) => { c.getPoint(clamp(v, 0, 1), q); const r = Math.max(0, q.x), p = V3(Math.cos(a) * r, q.y, Math.sin(a) * r); return vorm ? vorm(p) : p; };
  const N = (a, v) => { v = clamp(v, 0.004, 0.996); const e = 0.003, A = P(a + e, v).sub(P(a - e, v)), B2 = P(a, v + e).sub(P(a, v - e)); return A.cross(B2).normalize().multiplyScalar(c.getPoint(0).y > c.getPoint(1).y ? 1 : -1); };
  const geo = (na, nv, v0 = 0, v1 = 1, uit = 0, a0 = 0, a1 = TAU) => {
    na = zuinig(na, 9); nv = nv > 3 ? zuinig(nv, 4) : nv; const pos = [], nor = [], idx = []; for (let i = 0; i <= nv; i++) for (let j = 0; j <= na; j++) { const v = v0 + (v1 - v0) * i / nv, a = a0 + (a1 - a0) * j / na, n = N(a, v), p = P(a, v).addScaledVector(n, uit); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); }
    for (let i = 0; i < nv; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + na + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
  };
  // plakker: een platte vorm (rand(t) → [x, y]) die precies met het oppervlak meebuigt
  const plak = (a0, v0, rand, uit = 0.010, n = 18, rot = 0) => { n = zuinig(n, 8);
    const C = P(a0, v0), nn = N(a0, v0), e = 0.004, Ta = P(a0 + e, v0).sub(P(a0 - e, v0)).multiplyScalar(0.5 / e), Tv = P(a0, v0 + e).sub(P(a0, v0 - e)).multiplyScalar(0.5 / e), e1 = Ta.clone().normalize(), e2 = V3(0, 0, 0).crossVectors(nn, e1).normalize(); if (e2.y < 0) e2.negate();
    if (e1.dot(V3(FR[0], 0, FR[2])) < 0) e1.negate(); const la = Ta.lengthSq(), lv = Tv.lengthSq(), pos = [], nor = [], idx = [], cr = Math.cos(rot), sr = Math.sin(rot), R3 = n > 9 ? 2 : 1;
    const punt = (x, y) => { const o = e1.clone().multiplyScalar(x * cr - y * sr).addScaledVector(e2, x * sr + y * cr), T = C.clone().add(o); let a = a0 + o.dot(Ta) / la, v = v0 + o.dot(Tv) / lv; for (let k = 0; k < 3; k++) { const d = T.clone().sub(P(a, v)); d.addScaledVector(nn, -d.dot(nn)); a += d.dot(Ta) / la; v = clamp(v + d.dot(Tv) / lv, 0.002, 0.998); } const m = N(a, v), p = P(a, v).addScaledVector(m, uit); pos.push(p.x, p.y, p.z); nor.push(m.x, m.y, m.z); };
    punt(0, 0); for (let k = 1; k <= R3; k++) for (let j = 0; j < n; j++) { const [x, y] = rand(j / n * TAU); punt(x * k / R3, y * k / R3); }
    for (let j = 0; j < n; j++) { const b = 1 + (j + 1) % n; idx.push(0, 1 + j, b); for (let k = 0; k < R3 - 1; k++) { const p = 1 + k * n + j, q2 = 1 + k * n + (j + 1) % n; idx.push(p, p + n, q2, q2, p + n, q2 + n); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
  };
  return { P, N, geo, plak };
}
const blok = (x, y, k = 4) => (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / k) * x, Math.sign(s) * Math.pow(Math.abs(s), 2 / k) * y]; }, ovaal = (x, y = x) => (t) => [Math.cos(t) * x, Math.sin(t) * y];
const vlek = (r, s) => (t) => { const k = r * (1 + 0.09 * Math.sin(2 * t + s * 7) + 0.055 * Math.sin(3 * t + s * 13)); return [Math.cos(t) * k * (1.02 + 0.14 * Math.sin(s * 5)), Math.sin(t) * k]; };   // stip: met de hand gezet, nooit helemaal rond
const PL = (bone) => ({ b: bone, j: GEENLIJN, g: 0, gl: 0.25 });
const donker = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex(), INKT = 0x1a0b18, ry0 = PI / 2 - FA;
const inSchaduw = (g) => { const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0.2, -0.89, 0.41); return g; };   // vlak dat altijd in de schaduwtint valt (getekende slagschaduw)
// één doorlopende vorm langs een lijn: punten [x, y, z, dikte opzij, dikte in het vlak]; na = nabewerking per punt. Mouwen, broekspijpen, laarzen, handen.
function loft(pts, seg = 10, div = 3, na = null) {
  seg = zuinig(seg, 6); if (div > 2) div = 2;
  const n = pts.length, N = (n - 1) * div, pos = [], idx = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const op = (u) => { const f = clamp(u, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i, P = (j) => pts[clamp(j, 0, n - 1)], v = []; for (let k = 0; k < 5; k++) { const g = (p) => p[k] ?? p[3]; v.push(cr(g(P(i - 1)), g(P(i)), g(P(i + 1)), g(P(i + 2)), t)); } return v; };
  const zet = (x, y, z) => { const q = na ? na(x, y, z) : [x, y, z]; pos.push(q[0], q[1], q[2]); }, T = V3(0, 0, 0), S = V3(0, 0, 0), W = V3(0, 0, 0);
  for (let i = 0; i <= N; i++) { const u = i / N, o = op(u), a = op(u - 0.01), b = op(u + 0.01); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); S.set(0, 0, 1).addScaledVector(T, -T.z).normalize(); W.crossVectors(S, T); for (let j = 0; j < seg; j++) { const h = j / seg * TAU, c = Math.cos(h) * Math.max(0.002, o[3]), s = Math.sin(h) * Math.max(0.002, o[4]); zet(o[0] + S.x * c + W.x * s, o[1] + S.y * c + W.y * s, o[2] + S.z * c + W.z * s); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, a + seg, a + seg, b, b + seg); }
  for (const e of [0, N]) { const o = op(e / N), a = op(e ? 0.97 : 0), b = op(e ? 1 : 0.03), k = (e ? 0.45 : -0.45) * Math.min(o[3], o[4]); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); const c = pos.length / 3; zet(o[0] + T.x * k, o[1] + T.y * k, o[2] + T.z * k); for (let j = 0; j < seg; j++) { const p = e * seg + j, q = e * seg + (j + 1) % seg; if (e) idx.push(p, q, c); else idx.push(q, p, c); } }
  let vol = 0; const A = V3(0, 0, 0), B2 = V3(0, 0, 0), C = V3(0, 0, 0); for (let i = 0; i < idx.length; i += 3) { A.fromArray(pos, idx[i] * 3); B2.fromArray(pos, idx[i + 1] * 3); C.fromArray(pos, idx[i + 2] * 3); vol += A.dot(B2.cross(C)); } if (vol < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** hoed: prof = buitenkant van top naar rand (hoogte 0 = rand). Achterover naar het gezicht toe (voor) zodat je de lamellen ziet, scheef (kantel), golvende rand (golf).
 *  stippen = [hoek t.o.v. gezicht, v, straal] */
function hoed(b, kleur, prof, { bot = B.sp, p = [0, 1.3, 0], kantel = 0, voor = 0.46, golf = 0.022, fase = 0, vorm = null, stippen = [], stip = 0xfffaf0, na = 38, nv = 9, glansV = 0.42, glansA = 0.95, glans = 1, lam = 0xfff0d8, steel = 0.2 } = {}) {
  const [R] = prof[prof.length - 1], c = Math.cos(kantel), s = Math.sin(kantel), cv = Math.cos(voor), sv = Math.sin(voor);
  const zet = (q) => {
    const r = Math.hypot(q.x, q.z), a = Math.atan2(q.z, q.x), k = sst(R * 0.45, R, r); q.y += k * golf * (Math.sin(a * 3 + fase) + 0.6 * Math.sin(a * 5 + fase * 2.3)); const w = 1 + k * golf * 1.1 * Math.sin(a * 2 + 1.7 + fase); q.x *= w; q.z *= w;      // rand golft, midden blijft rustig
    if (vorm) q = vorm(q); const d = q.x * FD[0] + q.z * FD[2], d2 = d * cv - q.y * sv, y2 = d * sv + q.y * cv; q.x += FD[0] * (d2 - d); q.z += FD[2] * (d2 - d); q.y = y2;
    return V3(q.x * c - q.y * s + p[0], q.x * s + q.y * c + p[1], q.z + p[2]);
  };
  const lip = [[R * 1.012, -0.035], [R * 0.985, -0.068], [R * 0.93, -0.066], [R * 0.89, -0.045]], buiten = opp([...prof, ...lip], zet), onder = opp([[R * 0.90, -0.050], [R * 0.62, -0.012], [steel * 1.3, 0.035], [steel * 0.9, 0.05]], zet);
  const vR = (v) => v * (prof.length - 1) / (prof.length + 3);   // v telt van top (0) tot rand (1)
  b.add(buiten.geo(na, nv + 4), kleur, { b: bot, g: 0.4, j: HOEDLIJN }); b.add(inSchaduw(onder.geo(na, 2)), lam, { ...PL(bot), gl: 0 });
  b.add(onder.geo(na, 1, 0, 0.055, 0.004), INKT, PL(bot));      // inktrandje tussen hoed en lamellen
  { const n = 26, pos = [], nor = [], idx = []; for (let i = 0; i < n; i++) { const a = FA + (i + 0.5) / n * TAU, w = 0.034, kort = i % 2 ? 0.30 : 0.62; for (const [da, v] of [[-w, 0.04], [w, 0.04], [0, 0.04 + kort]]) { const q = onder.P(a + da, v), m = onder.N(a, 0.3); if (m.y > 0) m.negate(); pos.push(q.x + m.x * 0.008, q.y + m.y * 0.008, q.z + m.z * 0.008); nor.push(0.2, -0.89, 0.41); } idx.push(i * 3, i * 3 + 1, i * 3 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); b.add(g, 0xc89060, { ...PL(bot), gl: 0 }); }
  stippen.forEach(([a, v, r], i) => b.add(buiten.plak(FA - a, vR(v), vlek(r, i + fase + 1), 0.010, 16), stip, PL(bot)));
  if (glans) { b.add(buiten.plak(FA + glansA, vR(glansV), ovaal(R * 0.17, R * 0.055), 0.012, 12, 0.5), 0xffffff, { ...PL(bot), gl: 0.6 }); b.add(buiten.plak(FA + glansA + 0.42, vR(glansV + 0.17), ovaal(R * 0.05, R * 0.045), 0.012, 8, 0.5), 0xffffff, { ...PL(bot), gl: 0.6 }); }
  return buiten;
}
// ---- monden: rand(t) in het vlak van het gezicht (u naar rechts, y omhoog) ----
const boog = (x, y, op = 0, scheef = 0, k = 0.7) => (t) => { const c = Math.cos(t), s = Math.sin(t), u = Math.sign(c) * Math.pow(Math.abs(c), k) * x; return [u, Math.sign(s) * Math.pow(Math.abs(s), k) * y + op * (u * u) / x + scheef * u]; };
const ROMP = [[0, 0.95], [0.15, 0.93], [0.205, 0.86], [0.245, 0.72], [0.285, 0.56], [0.300, 0.44], [0.262, 0.375], [0, 0.36]];
const HEUP = 0.50, KNIE = 0.305, ENKEL = 0.125, ELB = 0.625;      // hoogtes in rust; de shader buigt precies hier
/** het lijf. o: kleuren (broek, laars, mouw, hand, trui, strepen, riem) · romp (doorsnede) · buik (naar voren) · kop [breed, lang] · gezicht: er [l, r], eu, ey, pr, wenk [[binnen, midden, buiten] l, r], lid, mond(b, kop, plek), neus */
function mens(b, o) {
  const piv = [[0, 0, 0]], skin = o.skin || 0xffd9b8, Z = o.poot || 1;
  for (const [k, sd] of [[B.fL, 1], [B.fR, -1]]) {
    const z = 0.135 * sd * (o.wijd || 1), d = o.dik || 1; piv[k] = [0, HEUP, z];
    b.add(loft([[-0.005, HEUP + 0.07, z, 0.112 * d, 0.115 * d], [0.004, 0.41, z, 0.110 * d, 0.114 * d], [0.012, KNIE, z, 0.094 * d, 0.098 * d], [0, 0.18, z, 0.080, 0.082]], 10, 3), o.broek, { b: k, g: 0.1 });
    // laars uit één stuk: schacht → wreef → bolle neus die iets opwipt; zool met hak
    const vloer = (x, y, q) => [x, Math.max(0.040, y), q];
    b.add(loft([[-0.012, 0.235, z, 0.106 * Z, 0.110 * Z], [-0.010, 0.17, z, 0.092 * Z, 0.092 * Z], [0.004, 0.105, z, 0.094 * Z, 0.105 * Z], [0.095, 0.088, z, 0.106 * Z, 0.080 * Z], [0.195 * Z, 0.100, z, 0.112 * Z, 0.082 * Z], [0.268 * Z, 0.106, z, 0.066 * Z, 0.050 * Z]], 12, 3, vloer), o.laars, { b: k, g: 0.7 });
    b.add(loft([[-0.105 * Z, 0.030, z, 0.066 * Z, 0.030], [-0.03, 0.028, z, 0.094 * Z, 0.032], [0.10, 0.032, z, 0.096 * Z, 0.022], [0.21 * Z, 0.036, z, 0.112 * Z, 0.024], [0.295 * Z, 0.052, z, 0.052 * Z, 0.020]], 8, 2), o.zool || donker(o.laars, 0.42), { b: k, g: 0, j: GEENLIJN });
    b.add(new THREE.TorusGeometry(0.103 * Z, 0.030, 6, 14), o.boord || donker(o.laars, 0.7), { b: k, p: [-0.012, 0.232, z], r: [PI / 2, 0.06 * sd, 0], g: 0.2 });
  }
  // armen hangen recht omlaag gemodelleerd; schouder en elleboog buigen in de shader
  for (const [k, sd] of [[B.aL, 1], [B.aR, -1]]) {
    const z = (o.schouder || 0.255) * sd, d = o.arm || 1, u = (o.spreid || 0.035) * sd, ax = o.armX || 0; piv[k] = [ax, 0.845, z];
    b.add(loft([[ax - 0.005, 0.885, z - u * 0.6, 0.072 * d, 0.078 * d], [ax, 0.80, z, 0.092 * d, 0.096 * d], [ax, 0.70, z + u * 0.6, 0.084 * d, 0.086 * d], [ax, ELB, z + u, 0.080 * d, 0.082 * d], [ax, 0.53, z + u, 0.080 * d, 0.082 * d], [ax, 0.465, z + u, 0.092 * d, 0.095 * d]], 10, 2), o.mouw, { b: k, g: 0.1 });
    b.add(new THREE.TorusGeometry(0.074 * d, 0.026, 6, 12), o.manchet || donker(o.mouw, 0.72), { b: k, p: [ax, 0.462, z + u], r: [PI / 2, 0, 0], g: 0.1 });
    b.add(loft([[ax, 0.475, z + u, 0.052, 0.055], [ax + 0.008, 0.425, z + u, 0.078, 0.092], [ax + 0.016, 0.355, z + u, 0.086, 0.106], [ax + 0.012, 0.292, z + u, 0.060, 0.074]], 10, 2), o.hand, { b: k, g: 0.2 });      // want: rug, knokkels en een duim die ervoor ligt
    b.add(loft([[ax + 0.060, 0.435, z + u, 0.030, 0.030], [ax + 0.112, 0.400, z + u + 0.012 * sd, 0.036, 0.036], [ax + 0.118, 0.345, z + u + 0.016 * sd, 0.026, 0.026]], 7, 2), o.hand, { b: k, g: 0.2 });
  }
  // romp: één doorlopend kledingstuk met een buik die naar voren hangt en een zoom die golft
  const buik = o.buik || 0.03, romp = opp((o.romp || ROMP).map(([r, y]) => [r, 0.95 - (0.95 - y) * 0.87]), (q) => { const k = sst(0.95, 0.58, q.y), a = Math.atan2(q.z, q.x), z = sst(0.57, 0.46, q.y); return V3(q.x + FD[0] * buik * k, q.y + z * 0.012 * Math.sin(a * 4 + 1), q.z + FD[2] * buik * k); });
  b.add(romp.geo(24, 9), o.trui, { g: 0.1 });
  for (const [a, c] of o.banen || (o.strepen ? [[0.25, 0.33], [0.42, 0.50], [0.60, 0.68]] : [])) b.add(romp.geo(24, 1, a, c, 0.007), o.strepen, PL(0));
  if (o.riem) { b.add(romp.geo(24, 1, 0.545, 0.615, 0.020), o.riem, { g: 0.2 }); b.add(romp.plak(FA - 0.10, 0.58, blok(0.070, 0.056, 7), 0.034, 16, -0.06), 0xffc93a, { g: 0.4, gl: 0.1 }); b.add(romp.plak(FA - 0.10, 0.58, blok(0.038, 0.026, 7), 0.040, 12, -0.06), o.riem, PL(0)); }
  if (!o.geenKraag) b.add(new THREE.TorusGeometry(o.kraagR || 0.175, o.kraagD || 0.050, 7, 18), o.kraag || donker(o.trui, 0.72), { p: [0.005, o.kraagY || 0.908, 0], r: [PI / 2, 0.08, 0], g: 0.1 });
  // hoofd: taps naar boven, wangen onderaan, kin iets naar voren
  const [kw, kl] = o.kop || [1, 1], kY = 0.88, kop = opp([[0, 1.42], [0.16, 1.40], [0.262, 1.31], [0.290, 1.18], [0.306, 1.05], [0.285, 0.945], [0.185, 0.885], [0, 0.875]].map(([r, y]) => [r * kw, kY + (y - kY) * kl]), (q) => { const k = sst(1.12, 0.93, q.y); return V3(q.x + FD[0] * 0.030 * k, q.y, q.z + FD[2] * 0.030 * k); });
  const vy = (y) => { let a = 0, c = 1; for (let i = 0; i < 18; i++) { const m = (a + c) / 2; if (kop.P(0, m).y > y) a = m; else c = m; } return (a + c) / 2; }, at = (u) => FA - u / (0.29 * kw);
  b.add(kop.geo(22, 9), skin, { g: 0.1 });
  { const y = o.slag || 1.285, v = vy(y), pos = kop.geo(22, 2, 0.05, v, 0.013); b.add(inSchaduw(pos), skin, { ...PL(0), gl: 0 }); }      // slagschaduw van de hoed op het voorhoofd
  // ogen: echte bollen (altijd een zuivere cirkel in beeld); de pupil is een kapje dat eroverheen schuift
  const [rl, rr] = (o.er || [0.165, 0.150]).map((r) => r * 0.95), eu = o.eu || 0.152, ey = (o.ey || 1.165) + 0.018, ed = o.ed || 0.215 * kw + 0.040;
  for (const [w, q, sd] of [[B.eL, B.pL, -1], [B.eR, B.pR, 1]]) {
    const r = sd < 0 ? rl : rr, p = face(eu * sd, ey + (sd > 0 ? (o.scheefOog || 0) : 0), ed); piv[w] = p; piv[q] = p; if (o.geenOog) continue;
    const kap = (R, t0, t1, n, m) => { const g = new THREE.SphereGeometry(R, n, m, 0, TAU, t0, t1); g.rotateX(PI / 2); g.rotateY(PI / 2 - FA); return g; };      // pool wijst de kijkrichting in
    b.add(kap(r, 0, PI * 0.72, 22, 7), o.oog || 0xffffff, { b: w, p, g: 0, gl: 0.5 });
    const pr = (o.pr || 0.52) * (sd < 0 ? 1 : o.pq || 1); b.add(kap(r * 1.025, 0, pr, 16, 2), 0x1d1240, { b: q, p, g: 0, j: GEENLIJN });
    { const g = new THREE.SphereGeometry(r * 1.045, 9, 1, 0, TAU, 0, pr * 0.36); g.rotateX(PI / 2 - pr * 0.42); g.rotateY(PI / 2 - FA - pr * 0.40); b.add(g, 0xffffff, { b: q, p, gl: 1, g: 0, j: GEENLIJN }); }
    if (o.lid) { const L = o.lid[sd < 0 ? 0 : 1]; const g = new THREE.SphereGeometry(r * 1.075, 18, 5, 0, TAU, 0, PI * L); g.rotateX(0.25); g.rotateY(PI / 2 - FA); g.rotateZ(-0.18 * sd); b.add(g, o.lidK || skin, { b: w, p, g: 0 }); const h = new THREE.SphereGeometry(r * 1.095, 18, 1, 0, TAU, PI * (L - 0.045), PI * 0.05); h.rotateX(0.25); h.rotateY(PI / 2 - FA); h.rotateZ(-0.18 * sd); b.add(h, INKT, { b: w, p, g: 0, j: GEENLIJN }); }
  }
  { const y = o.my || 0.975, u = (o.mu || 0.02) - 0.055, M = 1.16, p = kop.P(at(u), vy(y)); piv[B.mo] = [p.x, p.y, p.z]; o.mond?.((uu, yy, rand, col, uit = 0.008, n = 20, rot = 0) => b.add(kop.plak(at(u + uu * M), vy(y + yy * M), (t) => rand(t).map((q) => q * M), uit, n, rot), col, { ...PL(B.mo), gl: col === INKT ? 0 : 0.35 }), (uu, yy, d = 0.32) => face(u + uu * M, y + yy * M, d)); }
  // wenkbrauwen: penseelhaal, dik in het midden
  piv[B.br] = face(0, ey + 0.16, 0.33); if (o.wenk) for (const q of [-1, 1]) { const w = o.wenk[q < 0 ? 0 : 1], y = ey + (q < 0 ? rl : rr) * 1.02, D = ed + 0.10, L = o.wl || 1; b.add(loft([[...face(q * (eu - 0.085 * L), y + w[0], D), 0.022, 0.024], [...face(q * eu, y + w[1], D + 0.012), 0.036, 0.036], [...face(q * (eu + 0.100 * L), y + w[2], D - 0.055), 0.016, 0.014]], 8, 3), o.wenkK || INKT, { b: B.br, g: 0 }); }
  { const [nw, nh, nd, ny] = o.neus || [0.060, 0.052, 0.07, 1.06]; b.add(blobGeo((x, y, z) => [x * nw * (1 - 0.18 * y), y * nh - 0.012 * z, z * nd], 14, 9), o.neusK || 0xff9a7a, { p: face(0.0, ny + 0.022, 0.318 * kw + 0.012), r: [0.12, ry0, 0], g: 0.7 }); }
  if (o.blos) for (const u of [-0.205, 0.20]) b.add(kop.plak(at(u), vy(1.005), ovaal(0.052, 0.034), 0.006, 12), 0xff8a6a, PL(0));
  piv[B.sp] = o.sp || HP; piv[B.sj] = o.sj || [-0.12, 0.95, 0.05]; piv[B.pr] = o.pp || [0, 1.9, 0]; piv.romp = romp; piv.kop = kop; piv.vy = vy; return piv;
}
const HP = [0, 1.26, 0], LOS = { b: B.sp };
const bolP = (R, h) => [[0, h], [R * 0.36, h * 0.955], [R * 0.68, h * 0.78], [R * 0.91, h * 0.46], [R, h * 0.14], [R * 1.015, 0]];
// monden per typetje: tk(u, y, rand, kleur, hoogte, segmenten, draai)
const ROOD = 0xff5f86, TAND = 0xfffbe8, KEEL = 0x3a0a2a;
const tanden = (tk, x, y, h, op, scheef, n, goud = -1) => { tk(0, h * 0.42, boog(x * 0.90, h * 0.52, op, scheef, 0.5), TAND, 0.014, 20); for (let i = 1; i < n; i++) { const u = (i / n * 2 - 1) * x * 0.86; tk(u, h * 0.42 + op * u * u / x + scheef * u, blok(0.0055, h * 0.46, 6), KEEL, 0.018, 8); } if (goud >= 0) { const u = ((goud + 0.5) / n * 2 - 1) * x * 0.86; tk(u, h * 0.42 + op * u * u / x + scheef * u, blok(x * 0.80 / n, h * 0.44, 6), 0xffc93a, 0.017, 10); } };
const tong = (b, plek, u, y, r = 0) => b.add(loft([[0, 0.02, 0, 0.030, 0.018], [0, -0.035, 0.020, 0.046, 0.020], [0.006, -0.095, 0.012, 0.044, 0.018], [0.012, -0.125, 0, 0.022, 0.010]], 9, 2), ROOD, { b: B.mo, p: plek(u, y), r: [0, ry0, r], g: 0.2, gl: 0.1 });
const sjaal = (b, c, k = 1) => {      // omgeslagen sjaal met een wapperend eind (bot sj)
  b.add(new THREE.TorusGeometry(0.205, 0.066, 8, 20), c, { p: [0.005, 0.905, 0], r: [PI / 2 - 0.05, 0.12, 0], s: [1, 1, 0.9], g: 0.1 });
  const uit = (x, y, z) => [x, y, z]; b.add(loft([[-0.14, 0.945, 0.10, 0.030, 0.050], [-0.27, 0.955, 0.13, 0.030, 0.066], [-0.42 * k, 0.93, 0.14, 0.026, 0.078], [-0.58 * k, 0.90, 0.13, 0.022, 0.088]], 8, 4, uit), c, { b: B.sj, g: 0.1 });
  for (const q of [-0.052, 0, 0.052]) b.add(loft([[-0.57 * k, 0.90 + q, 0.13, 0.016, 0.022], [-0.65 * k, 0.895 + q * 1.25, 0.13, 0.010, 0.012]], 5, 1), 0xfff0d8, { b: B.sj, g: 0 });
};
MAKE.rover = (b) => {   // boefje: donkere rafelhoed, masker met wapperende knoop, streepjestrui, buitzak
  const m = 0x17102c; hoed(b, 0x6a3c98, bolP(0.58, 0.42), { bot: 0, p: [-0.03, 1.33, 0], kantel: -0.10, golf: 0.04, fase: 1, stip: 0xff8a2a, stippen: [[0.1, 0.62, 0.10], [0.95, 0.60, 0.08], [-0.9, 0.62, 0.085], [2.2, 0.55, 0.09]] });
  b.add(loft([[-0.30, 0.52, 0.08, 0.13, 0.12], [-0.40, 0.64, 0.08, 0.24, 0.22], [-0.38, 0.80, 0.08, 0.20, 0.20], [-0.30, 0.95, 0.08, 0.06, 0.07], [-0.27, 1.03, 0.08, 0.10, 0.09]], 12, 3), 0x9a6a3a, { g: 0.1 });
  const piv = mens(b, { broek: 0x2a2148, laars: 0x6a3a1e, mouw: 0x1f8a86, hand: 0x3a2a22, trui: 0xe8dcc0, strepen: 0x176a70, oog: 0xfff6c8, wenk: [[-0.02, 0.03, 0.02], [0.01, 0.05, 0.02]], mond: (tk) => { tk(0, 0, boog(0.115, 0.045, 0.22, 0.08), KEEL); tanden(tk, 0.115, 0, 0.045, 0.22, 0.08, 5); }, sj: [-0.24, 1.12, 0] });
  b.add(piv.kop.geo(22, 2, piv.vy(1.27), piv.vy(1.07), 0.010), m, { g: 0.2 }); for (const [y, l] of [[1.16, 0.40], [1.06, 0.32]]) b.add(loft([[-0.24, 1.13, 0.05, 0.022, 0.035], [-0.42, y, 0.09, 0.022, 0.055], [-0.26 - l, y - 0.03, 0.10, 0.012, 0.018]], 7, 3), m, { b: B.sj, g: 0 }); return piv;
};
// stekelhelm: rode tuniek onder staal, en een zonnekrans van dikke doorns met gloeiend rode punten; het silhouet zelf zegt al 'niet op springen'
const doorn = (b, p, n, r, h) => {
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), n.clone().normalize()), e = new THREE.Euler().setFromQuaternion(q), rr = [e.x, e.y, e.z], op = (k) => [p.x + n.x * k, p.y + n.y * k, p.z + n.z * k];
  const deel = (r0, r1, y0, y1, c) => { const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 6, 1, true).toNonIndexed(); g.computeVertexNormals(); b.add(g, c, { p: op((y0 + y1) / 2), r: rr, g: 0.3, j: STEKELLIJN }); };
  deel(r, r * 0.40, -0.05, h * 0.62, 0xeef2ff); deel(r * 0.40, 0.002, h * 0.62, h, 0xff4b4b);
  b.add(lathe([[r * 1.36, 0], [r * 1.40, r * 0.24], [r * 1.02, r * 0.55]], 12), 0x5a6480, { p: op(-0.015), r: rr, g: 0.3 });
};
MAKE.helm = (b) => {
  const st = 0xb4c0d8, dk = 0x5a6480, rood = 0xc22a3a, zet = (q) => { const k = 0.05, c = Math.cos(k), s = Math.sin(k); return V3(q.x * c - q.y * s - 0.01, q.x * s + q.y * c + 1.29, q.z); };
  const pot = opp([[0, 0.45], [0.19, 0.435], [0.36, 0.36], [0.475, 0.21], [0.515, 0.06], [0.52, 0]], zet);
  b.add(pot.geo(32, 8), st, { g: 1, j: HOEDLIJN }); b.add(pot.geo(32, 1, 0.80, 0.995, 0.034), rood, { g: 0.4 });
  for (let i = 0; i < 9; i++) { const a = FA + (i + 0.5) / 9 * TAU, p = pot.P(a, 0.90), n = pot.N(a, 0.90); b.ell(0xffc93a, [p.x + n.x * 0.04, p.y, p.z + n.z * 0.04], 0.034, { ...PL(0), seg: [8, 5] }); }
  // krans: één hoge in het midden, daarna steeds lager en verder naar buiten; twee korte wijzen naar voren
  const L = (a, z) => V3(Math.sin(a), Math.cos(a), z).normalize(), uit = (n, d) => { const c = zet(V3(0, 0.02, 0)); return V3(c.x + n.x * d, c.y + n.y * d * 0.88, c.z + n.z * d); };
  for (const [a, z, r, h] of [[0.03, 0, 0.170, 1.34], [-0.52, 0.02, 0.150, 1.04], [0.55, 0.02, 0.150, 1.04], [-1.13, 0.05, 0.125, 0.66], [1.16, 0.05, 0.125, 0.66]]) { const n = L(a, z); doorn(b, uit(n, 0.44), n, r, h); }
  for (const [a, z, h] of [[-0.30, 0.85, 0.52], [0.42, 0.85, 0.50], [0, -1.1, 0.6]]) { const n = L(a, z); doorn(b, uit(n, 0.44), n, 0.120, h); }
  const piv = mens(b, { broek: 0x3a2f55, laars: 0x5a6480, zool: 0x2a1450, mouw: 0xc22a3a, hand: 0x5a6480, manchet: 0xb4c0d8, trui: rood, kraag: st, boord: st, poot: 1.12, wijd: 1.12, dik: 1.08, romp: [[0, 0.95], [0.18, 0.93], [0.255, 0.86], [0.285, 0.72], [0.290, 0.56], [0.305, 0.44], [0.27, 0.375], [0, 0.36]], schouder: 0.285,
    er: [0.140, 0.130], eu: 0.140, ey: 1.145, pr: 0.55, wenk: [[-0.055, -0.025, -0.045], [-0.055, -0.020, -0.045]], slag: 1.27, my: 0.955, mond: (tk) => { tk(0, 0, boog(0.115, 0.036, -0.16, 0), KEEL); tanden(tk, 0.112, 0, 0.036, -0.16, 0, 4); } });
  b.add(piv.romp.geo(24, 4, 0.05, 0.50, 0.028), st, { g: 1 }); b.add(piv.romp.geo(24, 1, 0.47, 0.545, 0.044), dk, { g: 0.3 }); { const p = piv.romp.plak(FA - 0.1, 0.34, blok(0.018, 0.075, 5), 0.036, 10); b.add(p, dk, PL(0)); }
  { const g = new THREE.Shape(); g.moveTo(-0.045, 0.11); g.lineTo(0.045, 0.11); g.quadraticCurveTo(0.036, 0.0, 0.036, -0.03); g.lineTo(0, -0.075); g.lineTo(-0.036, -0.03); g.quadraticCurveTo(-0.036, 0.0, -0.045, 0.11); b.add(new THREE.ExtrudeGeometry(g, { depth: 0.05, bevelEnabled: false, curveSegments: 3 }), dk, { p: face(0.012, 1.19, 0.37), r: [0, ry0, 0], g: 0.4 }); }      // neusstuk
  for (const q of [-1, 1]) b.add(blobGeo((x, y, z) => [x * 0.145, 0.835 + (y > 0 ? y * 0.115 : y * 0.045), 0.300 * q + z * 0.115], 14, 7), st, { b: q > 0 ? B.aL : B.aR, g: 1 });
  return piv;
};
MAKE.juicher = (b) => {   // dorpeling die meerent en juicht met een vaantje
  hoed(b, 0x18b0c4, bolP(0.56, 0.46), { bot: 0, p: [-0.03, 1.34, 0], kantel: -0.08, stippen: [[0.05, 0.62, 0.11], [0.95, 0.62, 0.08], [-0.9, 0.62, 0.09], [2.2, 0.55, 0.1]] });
  b.tube(0x8a5a30, [[0.04, 0.50, -0.30, 0.025], [0.04, -0.30, -0.30, 0.022]], { b: B.aR, seg: 6, div: 1 }); { const f = new THREE.Shape(); f.moveTo(0, 0); f.quadraticCurveTo(-0.25, 0.0, -0.52, 0.13); f.quadraticCurveTo(-0.25, 0.20, 0, 0.29); b.add(new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false, curveSegments: 5 }), 0xff5a3a, { b: B.aR, p: [0.04, -0.30, -0.31], r: [0, PI, 0], gl: 0.2 }); }
  return mens(b, { broek: 0x3a4a8a, laars: 0xb8602a, mouw: 0xffb52e, hand: 0xfff0d8, trui: 0xffb52e, kraag: 0xfff0d8, riem: 0x7a3a1a, blos: 1, wenk: [[0.03, 0.06, 0.02], [0.03, 0.06, 0.02]], mond: (tk) => { tk(0, 0, boog(0.115, 0.058, 0.30), KEEL); tanden(tk, 0.115, 0, 0.055, 0.30, 0, 1); } });
};
// vijf typetjes, elk met een eigen hoed, gezicht, bouw en loopje. De hoed zit los op het hoofd en ijlt na bij het rennen.
const TYPE = [
  (b, c) => {   // Puntje, GEHAAST: lange slappe punthoed met pompon, wapperende sjaal, tanden op elkaar, één wenkbrauw hoog
    const buig = (q) => { const k = Math.max(0, q.y - 0.26); return V3(q.x - k * k * 0.72 + 0.05 * Math.sin(k * 7), q.y - k * k * 0.30, q.z); };
    const h = hoed(b, c, [[0.03, 1.26], [0.085, 1.16], [0.165, 0.90], [0.26, 0.62], [0.37, 0.36], [0.49, 0.13], [0.555, 0.03], [0.575, 0]], { p: [-0.02, 1.33, 0], voor: 0.40, kantel: -0.10, golf: 0.026, vorm: buig, nv: 19, na: 32, glansV: 0.50, glansA: 0.95, stippen: [[0.12, 0.82, 0.088], [0.85, 0.72, 0.062], [-0.70, 0.62, 0.070], [0.30, 0.52, 0.050], [2.2, 0.7, 0.07]] });
    const t = h.P(0, 0.01); b.add(blobGeo((x, y, z) => { const k = 0.135 * (1 + 0.055 * Math.sin(Math.atan2(y, x) * 6) * (1 - z * z)); return [x * k, y * k, z * k]; }, 28, 10), 0xffffff, { ...LOS, p: [t.x - 0.05, t.y + 0.01, t.z], g: 0.1 });
    sjaal(b, 0xe05a3a);
    return mens(b, { broek: 0x3a2f8a, laars: 0xe05a3a, mouw: 0xfff0d8, hand: 0xffd9b8, trui: 0xfff0d8, strepen: c, geenKraag: 1, kop: [0.94, 1.02], er: [0.168, 0.146], pr: 0.56, scheefOog: 0.015,
      wenk: [[-0.005, 0.030, 0.0], [0.055, 0.095, 0.05]], neus: [0.058, 0.050, 0.105, 1.055], mond: (tk) => { tk(0, 0, boog(0.108, 0.047, 0.10, 0.10, 0.55), KEEL); tanden(tk, 0.106, 0, 0.066, 0.10, 0.10, 4); } });
  },
  (b, c) => {   // Bolle, SLAPERIG: brede platte hoed, zware oogleden, tong uit zijn mondhoek, buikje onder een te korte trui
    const deuk = (q) => { const d = Math.hypot(q.x + 0.12, q.z - 0.15); return V3(q.x, q.y - 0.055 * Math.exp(-d * d * 30) * sst(0.1, 0.3, q.y), q.z); };
    hoed(b, c, bolP(0.70, 0.35), { p: [-0.05, 1.32, 0], voor: 0.36, kantel: -0.09, golf: 0.034, fase: 2, na: 42, vorm: deuk, glansV: 0.50, glansA: 1.15, stippen: [[0.02, 0.62, 0.125], [0.72, 0.76, 0.080], [-0.85, 0.66, 0.105], [0.42, 0.30, 0.070], [2.1, 0.55, 0.10], [-2.0, 0.5, 0.1]] });
    const lijf = [[0, 0.95], [0.17, 0.93], [0.25, 0.86], [0.315, 0.73], [0.365, 0.58], [0.360, 0.44], [0.29, 0.355], [0, 0.34]];
    const piv = mens(b, { broek: 0x8a4a28, laars: 0x4a2a6e, mouw: 0xff9226, hand: 0xffd9b8, trui: 0xffd9b8, romp: lijf, buik: 0.07, kraag: 0xe0701a, schouder: 0.335, spreid: 0.075, arm: 1.08, wijd: 1.25, dik: 1.12, poot: 1.05, kop: [1.10, 0.96],
      er: [0.150, 0.142], eu: 0.158, ey: 1.145, pr: 0.55, lid: [0.43, 0.37], wenk: [[0.075, 0.055, -0.015], [0.070, 0.055, -0.015]], neus: [0.088, 0.064, 0.075, 1.055], slag: 1.27, my: 0.965, mond: (tk, plek) => { tk(0, 0, boog(0.098, 0.030, 0.06, 0.12), KEEL); tong(b, plek, 0.055, -0.002, 0.10); } });
    b.add(piv.romp.geo(24, 5, 0.03, 0.55, 0.016), 0xff9226, { g: 0.1 }); for (const [x, y] of [[0.20, 0.27], [0.36, 0.43]]) b.add(piv.romp.geo(24, 1, x, y, 0.024), 0xffcf2e, PL(0)); b.add(piv.romp.geo(24, 1, 0.505, 0.56, 0.030), 0xd05a1e, { g: 0.1 });      // trui
    b.add(piv.romp.geo(24, 2, 0.735, 0.98, 0.014), 0x8a4a28, { g: 0.1 }); b.add(piv.romp.plak(FA - 0.05, 0.66, ovaal(0.018, 0.024), 0.008, 8), 0xc23c58, PL(0));      // broekrand en navel
    return piv;
  },
  (b, c) => {   // Slungel, BANG: lang en dun, mini-hoedje met sprietje, ogen wijd open, lange jas met één gele lap
    const h = hoed(b, c, bolP(0.43, 0.37), { p: [-0.02, 1.345, 0], voor: 0.44, kantel: 0.02, golf: 0.022, fase: 3, na: 34, steel: 0.18, stippen: [[0.05, 0.60, 0.080], [1.0, 0.60, 0.058], [-0.95, 0.62, 0.064], [0.50, 0.28, 0.044]] }), t = h.P(0, 0.0);
    b.add(loft([[t.x, t.y - 0.03, t.z, 0.036, 0.036], [t.x - 0.035, t.y + 0.10, t.z, 0.026, 0.026], [t.x - 0.01, t.y + 0.23, t.z, 0.020, 0.020]], 7, 4), 0x3fb060, { ...LOS, g: 0.1 });
    for (const q of [-1, 1]) { const g = blobGeo((x, y, z) => { const w = Math.sqrt(Math.max(0, 1 - x * x)), k = q > 0 ? 1.15 : 0.88; return [(x + 1) * 0.14 * k, y * 0.024 * w + 0.10 * k * Math.sin((x + 1) * 1.35), z * 0.095 * k * (0.35 + 0.65 * w) * (1 - 0.3 * x)]; }, 22, 8); b.add(g, 0xa6f23a, { ...LOS, p: [t.x - 0.01, t.y + 0.215, t.z], r: [0.75, q < 0 ? PI : 0, 0], ro: 'XYZ', g: 0.1 }); }
    const piv = mens(b, { broek: 0x1f8a80, laars: 0xffcf2e, mouw: 0x7a3cf0, hand: 0xffd9b8, trui: 0x7a3cf0, kraag: 0xb088f0, kraagD: 0.056, kraagY: 0.915, romp: [[0, 0.95], [0.135, 0.93], [0.185, 0.86], [0.205, 0.72], [0.232, 0.55], [0.275, 0.38], [0.250, 0.325], [0, 0.32]], buik: 0.0, schouder: 0.215, arm: 0.86, dik: 0.82, wijd: 0.86, kop: [0.88, 1.06],
      er: [0.182, 0.158], eu: 0.150, ey: 1.185, pr: 0.30, wenk: [[0.075, 0.050, -0.02], [0.080, 0.060, 0.0]], wl: 0.85, slag: 1.31, neus: [0.044, 0.056, 0.080, 1.070], my: 0.945, mond: (tk) => { tk(0, 0, boog(0.080, 0.042, -0.35, 0.05), KEEL); tk(-0.008, 0.014, blok(0.032, 0.028, 5), TAND, 0.016, 12); } });
    for (const [v, u] of [[0.30, 0.02], [0.50, 0.03]]) b.add(piv.romp.plak(FA - 0.15, v, ovaal(0.028), 0.014, 10), 0xffcf2e, { ...PL(0) }); b.add(piv.romp.plak(FA + 0.72, 0.66, blok(0.068, 0.062, 5), 0.010, 14, 0.2), 0xff9226, PL(0)); for (const q of [-1, 0, 1]) b.add(piv.romp.plak(FA + 0.72 + q * 0.14, 0.66 - 0.062 + 0.01 * q, blok(0.007, 0.018, 4), 0.014, 6, 0.2), INKT, PL(0));
    return piv;
  },
  (b, c) => {   // Ukkie, GILT: klein mannetje dat zijn veel te grote hoed met twee handen vasthoudt; tuinbroek met één bandje
    hoed(b, c, bolP(0.82, 0.70), { p: [-0.09, 1.36, 0], voor: 0.38, kantel: -0.07, golf: 0.036, fase: 4, na: 46, nv: 11, glansV: 0.40, glansA: 1.15, steel: 0.24, stippen: [[0.10, 0.64, 0.165], [0.82, 0.76, 0.10], [-0.95, 0.66, 0.13], [0.42, 0.33, 0.090], [-0.55, 0.34, 0.080], [1.9, 0.55, 0.14], [-1.8, 0.55, 0.15]] });
    const piv = mens(b, { broek: 0xd036b8, laars: 0x4a90ff, mouw: 0x25e6d2, hand: 0xffd9b8, trui: 0x25e6d2, kraag: 0x1f8a80, buik: 0.05, kop: [1.06, 0.97], blos: 1, schouder: 0.285, armX: -0.10, poot: 1.1,
      er: [0.180, 0.164], eu: 0.158, ey: 1.20, pr: 0.42, wenk: [[0.085, 0.075, 0.015], [0.085, 0.075, 0.015]], neus: [0.046, 0.040, 0.055, 1.085], my: 0.990, mond: (tk) => { tk(0, 0, boog(0.090, 0.066, 0.0, 0, 0.85), KEEL, 0.008, 22); tk(0, -0.034, ovaal(0.058, 0.028), ROOD, 0.014, 14); tk(0, 0.044, boog(0.050, 0.014, 0, 0, 0.6), TAND, 0.014, 12); } });
    const br = 0xd036b8; b.add(piv.romp.geo(24, 4, 0.52, 0.97, 0.016), br, { g: 0.1 }); b.add(piv.romp.plak(FA - 0.05, 0.40, blok(0.125, 0.105, 6), 0.020, 20), br, { g: 0.1 }); b.add(piv.romp.plak(FA - 0.05, 0.42, blok(0.060, 0.045, 5), 0.028, 14), 0xff86ba, PL(0));
    { const p = [0.50, 0.32, 0.16, 0.08].map((v, i) => { const q = piv.romp.P(FA + 0.42 + i * 0.06, v), n = piv.romp.N(FA + 0.42 + i * 0.06, v); return [q.x + n.x * 0.022, q.y, q.z + n.z * 0.022, 0.030, 0.014]; }); b.add(loft(p.slice(1), 7, 3), br, { g: 0.1 }); } b.add(piv.romp.plak(FA + 0.40, 0.31, ovaal(0.030), 0.036, 10), 0xffcf2e, { ...PL(0), gl: 0.3 });
    return piv;
  },
  (b, c) => {   // Stoer, ZELFINGENOMEN: hoed zwierig scheef met een bloem, zonnebril, scheve grijns met gouden tand, open hesje
    const h = hoed(b, c, bolP(0.61, 0.48), { p: [-0.04, 1.345, 0], voor: 0.36, kantel: -0.24, golf: 0.026, fase: 5, glansA: 1.15, glansV: 0.46, stippen: [[0.22, 0.62, 0.115], [0.85, 0.78, 0.075], [0.10, 0.28, 0.065], [-1.35, 0.70, 0.085], [2.2, 0.5, 0.1]] });
    { const p = h.P(FA + 0.42, 0.40), n = h.N(FA + 0.42, 0.40), t = V3(0, 1, 0).cross(n).normalize(), u = V3(0, 0, 0).crossVectors(n, t), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), n)), q0 = h.P(FA - 0.62, 0.34), n0 = h.N(FA - 0.62, 0.34); p.copy(q0); n.copy(n0); t.set(0, 1, 0).cross(n).normalize(); u.crossVectors(n, t); e.setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), n));
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3, q = p.clone().addScaledVector(n, 0.03).addScaledVector(t, Math.cos(a) * 0.088).addScaledVector(u, Math.sin(a) * 0.088); b.ell(0xffffff, [q.x, q.y, q.z], [0.068, 0.068, 0.03], { ...LOS, r: [e.x, e.y, e.z], gl: 0.4, g: 0, seg: [11, 5] }); } p.addScaledVector(n, 0.055); b.ell(0xffc23a, [p.x, p.y, p.z], [0.052, 0.052, 0.035], { ...LOS, r: [e.x, e.y, e.z], gl: 0.4, g: 0, seg: [10, 5] }); }
    const vest = 0x4a2a6e, piv = mens(b, { broek: 0x4a2a6e, laars: 0xffffff, zool: 0xff4b4b, boord: 0xff4b4b, mouw: 0xffffff, hand: 0xffd9b8, manchet: 0xff4b4b, trui: 0xffffff, strepen: 0xff4b4b, kraag: 0xff4b4b, kraagD: 0.036, romp: [[0, 0.95], [0.17, 0.93], [0.255, 0.86], [0.285, 0.73], [0.268, 0.56], [0.272, 0.44], [0.24, 0.375], [0, 0.36]], schouder: 0.275, arm: 1.05, geenOog: 1, kop: [1.02, 1.0],
      wenk: [[-0.055, -0.020, -0.055], [0.0, 0.050, 0.010]], neus: [0.068, 0.054, 0.075, 1.045], mu: 0.045, mond: (tk) => { tk(0, 0, boog(0.118, 0.042, 0.16, 0.24, 0.6), KEEL); tanden(tk, 0.115, 0, 0.044, 0.16, 0.24, 5, 3); } });
    b.add(piv.romp.geo(22, 6, 0.06, 0.74, 0.024, FA + 0.55, FA + TAU - 0.55), vest, { g: 0.1 }); for (const q of [-1, 1]) b.add(loft([0.10, 0.22, 0.36, 0.50].map((v, i) => { const a = FA + q * (0.40 + i * 0.05), P = piv.romp.P(a, v), n = piv.romp.N(a, v); return [P.x + n.x * 0.026, P.y, P.z + n.z * 0.026, [0.040, 0.066, 0.040, 0.008][i], 0.020]; }), 8, 2), 0x7a3cf0, { g: 0.1 });      // hesje met revers
    // zonnebril: twee gladde glazen met één strakke glans, een brug en pootjes
    const gl = new THREE.Shape(); gl.moveTo(-0.130, 0.072); gl.quadraticCurveTo(0, 0.090, 0.130, 0.072); gl.quadraticCurveTo(0.146, 0.0, 0.108, -0.056); gl.quadraticCurveTo(0.06, -0.092, -0.02, -0.088); gl.quadraticCurveTo(-0.13, -0.078, -0.130, 0.072);
    for (const q of [-1, 1]) { const a = FA - q * 0.43, y = 1.150, p = [Math.cos(a) * 0.330, y, Math.sin(a) * 0.330], g = new THREE.ExtrudeGeometry(gl, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.010, bevelSegments: 1, curveSegments: 6 }); if (q > 0) g.scale(-1, 1, 1); b.add(g, INKT, { p, r: [0, PI / 2 - a, 0], g: 0 }); const s = new THREE.Shape(); s.moveTo(-0.080, 0.052); s.lineTo(-0.018, 0.056); s.lineTo(-0.058, -0.045); s.lineTo(-0.098, -0.015); s.closePath(); b.add(new THREE.ShapeGeometry(s), 0xa8dcff, { ...PL(0), p: [p[0] + Math.cos(a) * 0.050, y, p[2] + Math.sin(a) * 0.050], r: [0, PI / 2 - a, 0], gl: 0.8 }); }
    b.add(loft([-1.35, -0.95, -0.5].map((d) => { const a = FA - d; return [Math.cos(a) * 0.318, 1.20, Math.sin(a) * 0.318, 0.012, 0.022]; }), 6, 3), INKT, { g: 0 }); b.ell(INKT, face(0, 1.195, 0.350), [0.055, 0.020, 0.02], { r: [0, ry0, 0], seg: [8, 5], g: 0, j: GEENLIJN });
    return piv;
  },
];
const BOUW = [[1, 1], [1.08, 0.98], [1.02, 1.13], [0.82, 0.80], [1.03, 1.03]];      // breed, hoog
for (const k of VOLK) { MAKE[k] = (b) => TYPE[k[5]](b, BLUB_COLORS[k]); MAKE[k].bouw = BOUW[k[5]]; }
const ster4 = (r) => { const s = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, k = i % 2 ? r * 0.30 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); } return new THREE.ShapeGeometry(s); };
MAKE.goud = (b) => {   // Gouden Zwam, OPGETOGEN: glimmende gouden hoed met witte schitteringen, trotse borst en een grote strik
  hoed(b, 0xffcf2e, bolP(0.65, 0.52), { p: [-0.05, 1.345, 0], voor: 0.38, kantel: -0.12, golf: 0.026, fase: 6, na: 42, stip: 0xffffff, stippen: [[0.05, 0.62, 0.115], [0.80, 0.78, 0.080], [-0.85, 0.64, 0.10], [0.20, 0.28, 0.065], [2.1, 0.55, 0.1]] });
  for (const [u, y, r] of [[-0.62, 1.98, 0.13], [0.52, 2.06, 0.17]]) b.add(ster4(r), 0xffffff, { b: B.sp, j: GEENLIJN, p: [u, y, 0.5], gl: 0.9, g: 0 });
  const piv = mens(b, { broek: 0x8a4a28, laars: 0xff9226, zool: 0x8a4a28, boord: 0xffcf2e, mouw: 0xffcf2e, hand: 0xfff0d8, manchet: 0xfff0d8, trui: 0xffcf2e, strepen: 0xff9226, banen: [[0.60, 0.70]], kraag: 0xfff0d8, blos: 1, romp: [[0, 0.95], [0.17, 0.93], [0.25, 0.86], [0.290, 0.72], [0.300, 0.56], [0.318, 0.43], [0.28, 0.375], [0, 0.36]],
    er: [0.168, 0.152], pr: 0.60, wenk: [[0.045, 0.080, 0.03], [0.05, 0.085, 0.03]], my: 0.970, mond: (tk) => { tk(0, 0, boog(0.118, 0.056, 0.34, 0.03), KEEL); tanden(tk, 0.115, 0, 0.056, 0.34, 0.03, 1); tk(0.0, -0.030, ovaal(0.050, 0.020), ROOD, 0.012, 12); } });
  for (const q of [-1, 1]) b.add(loft([[...face(0, 0.835, 0.285), 0.022, 0.026], [...face(q * 0.075, 0.845, 0.290), 0.030, 0.060], [...face(q * 0.145, 0.840, 0.250), 0.022, 0.072]], 8, 2), 0xd036b8, { g: 0.1 }); b.ell(0xff5cae, face(0, 0.835, 0.305), [0.036, 0.040, 0.030], { g: 0.2, seg: [9, 6], r: [0, ry0, 0] });
  for (const v of [0.36, 0.50]) b.add(piv.romp.plak(FA - 0.08, v, ovaal(0.026), 0.012, 10), 0xfff0d8, PL(0));
  return piv;
};
// ---- vliegers: zelfde volkje in de lucht; benen bungelen, handen houden zich vast ----
const LUCHT = { b: B.sp };
const lijf = (b, i, o) => { if (i !== 2) hoed(b, VKL[i], bolP(0.57, 0.44), { bot: 0, p: [-0.03, 1.335, 0], voor: 0.40, kantel: -0.05, golf: 0.024, fase: i * 1.7, stippen: [[0.05, 0.62, 0.105], [0.95, 0.62, 0.078], [-0.85, 0.66, 0.09], [0.45, 0.30, 0.055]] });
  return mens(b, { broek: 0x3a2f8a, laars: 0xe05a3a, hand: 0xffd9b8, er: [0.170, 0.152], sp: [0, 1.7, 0], ...o }); };
const touw = (b, p) => b.add(loft(p.map(([x, y, z]) => [x, y, z, 0.018, 0.018]), 5, 3), 0xfff0d8, { ...LUCHT, g: 0 });
const bol = (b, c, x, y, r, s = 0) => {      // ballon: peervorm met knoop en één getekende glans
  const cs = Math.cos(s), sn = Math.sin(s), zet = (q) => V3(x + q.x * cs - q.y * sn, y + q.x * sn + q.y * cs, q.z), o = opp([[0, r * 1.14], [r * 0.55, r * 1.00], [r * 0.95, r * 0.48], [r * 0.985, -r * 0.06], [r * 0.72, -r * 0.72], [r * 0.30, -r * 1.16], [r * 0.09, -r * 1.30], [0, -r * 1.32]], zet);
  b.add(o.geo(r > 0.5 ? 32 : 26, r > 0.5 ? 18 : 12), c, { ...LUCHT, g: 0.2, j: 0.4 }); const k = zet(V3(0, -r * 1.36, 0)); b.add(new THREE.ConeGeometry(0.075, 0.11, 7), donker(c, 0.7), { ...LUCHT, p: [k.x, k.y, 0], g: 0 });
  b.add(o.plak(PI / 2 + 0.72, 0.30, ovaal(r * 0.13, r * 0.25), 0.012, 14, 0.45), 0xffffff, { ...PL(B.sp), gl: 0.7 }); b.add(o.plak(PI / 2 + 0.98, 0.47, ovaal(r * 0.06, r * 0.07), 0.012, 9), 0xffffff, { ...PL(B.sp), gl: 0.7 }); return k;
};
MAKE.ballon0 = (b) => { const k = bol(b, 0xff4b4b, 0.02, 2.98, 0.62, 0.05); touw(b, [[k.x, k.y, 0], [0.12, 2.0, 0.30], [0.50, 1.62, 0.52], [0.53, 1.02, 0.40]]); sjaal(b, 0x25e6d2, 0.9);
  return lijf(b, 0, { mouw: 0xfff0d8, trui: 0xfff0d8, strepen: 0xff9226, geenKraag: 1, blos: 1, pr: 0.58, wenk: [[0.05, 0.075, 0.03], [0.05, 0.080, 0.03]], mond: (tk) => { tk(0, 0, boog(0.105, 0.050, 0.30, 0.04), KEEL); tanden(tk, 0.102, 0, 0.050, 0.30, 0.04, 1); } }); };      // blij
MAKE.ballon1 = (b) => {      // hangt aan een veel te grote paraplu
  const T = V3(0.10, 3.28, 0.05), as = V3(0.55, 0.98, 0.40).sub(T).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), as), n = 8, zet = (v) => { const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z), k = r / 1.05, d = Math.abs(((a - PI / 8) / (TAU / n) % 1 + 1) % 1 - 0.5) * 2; v.y += 0.10 * k * k * (1 - d * d); v.x *= 1 - 0.05 * k * (1 - d * d); v.z *= 1 - 0.05 * k * (1 - d * d); return v.applyQuaternion(q).add(V3(T.x + as.x * 0.70, T.y + as.y * 0.70, T.z + as.z * 0.70)); };
  const doek = opp([[0, 0.60], [0.36, 0.555], [0.72, 0.385], [0.97, 0.12], [1.05, -0.06]], zet), baan = (i) => { const a = PI / 8 + i / n * TAU; return doek.geo(5, 7, 0, 1, 0, a, a + TAU / n); }; for (let i = 0; i < n; i++) b.add(baan(i), i % 2 ? 0xffffff : 0xff5cae, { ...LUCHT, g: 0.2 });
  { const g = doek.geo(40, 3, 0.25, 0.985, -0.02); b.add(inSchaduw(g), 0xff5cae, { ...LUCHT, j: GEENLIJN, g: 0 }); }
  b.tube(0x8a4a28, [[T.x, T.y + 0.02, T.z, 0.034], [T.x + as.x * 2.30, T.y + as.y * 2.30, T.z + as.z * 2.30, 0.034]], { ...LUCHT, seg: 7, div: 1 }); b.ell(0xffcf2e, [T.x, T.y + 0.05, T.z], 0.080, { ...LUCHT, seg: [9, 6] });
  { const h = (k) => [T.x + as.x * k, T.y + as.y * k, T.z + as.z * k]; const e = h(2.42); b.add(loft([[...h(2.20), 0.044, 0.044], [...e, 0.046, 0.046], [e[0] - 0.05, e[1] - 0.10, e[2], 0.044, 0.044], [e[0] - 0.15, e[1] - 0.06, e[2], 0.036, 0.036]], 8, 3), 0xffcf2e, { ...LUCHT, g: 0.2 }); }
  return lijf(b, 1, { mouw: 0xffcf2e, trui: 0xffcf2e, kraag: 0xff9226, riem: 0x8a4a28, er: [0.180, 0.160], pr: 0.34, wenk: [[0.080, 0.065, 0.0], [0.085, 0.070, 0.01]], my: 0.955, mond: (tk) => { tk(0, 0, boog(0.075, 0.044, -0.25, 0.03), KEEL); tk(0, -0.018, ovaal(0.044, 0.018), ROOD, 0.012, 12); } }); };      // benauwd
MAKE.ballon2 = (b) => {      // propellerpet op volle kracht
  const pet = hoed(b, 0xa6f23a, bolP(0.43, 0.37), { bot: 0, p: [-0.02, 1.315, 0], voor: 0.20, kantel: 0.0, golf: 0, na: 34, steel: 0.2 }); { const n = 3; for (let i = 0; i < n; i++) { const a = FA + 0.3 + (i - 1.5) * 0.62; b.add(loft([0.05, 0.25, 0.45, 0.58].map((v) => { const p = pet.P(a, v), m = pet.N(a, v); return [p.x + m.x * 0.004, p.y + m.y * 0.004, p.z + m.z * 0.004, 0.010, 0.010]; }), 4, 2), 0x3fb060, { ...PL(0), gl: 0 }); } }
  b.add(loft([[0.12, 1.36, 0.22, 0.24, 0.028], [0.26, 1.375, 0.34, 0.25, 0.030], [0.42, 1.36, 0.46, 0.17, 0.024], [0.50, 1.335, 0.52, 0.06, 0.014]], 12, 3), 0xff4b4b, { g: 0.2, j: GEENLIJN });      // klep
  b.add(loft([[-0.09, 1.66, -0.02, 0.055, 0.055], [-0.09, 1.76, -0.02, 0.034, 0.034], [-0.09, 1.96, -0.02, 0.030, 0.030]], 8, 1), 0x5a6480, { g: 0.3 });
  for (const q of [-1, 1]) b.add(loft([[-0.09 + q * 0.05, 2.0, -0.02, 0.05, 0.020], [-0.09 + q * 0.30, 2.015, -0.02, 0.105, 0.030], [-0.09 + q * 0.60, 2.02, -0.02, 0.150, 0.034], [-0.09 + q * 0.80, 2.0, -0.02, 0.07, 0.022]], 9, 3), q < 0 ? 0xff4b4b : 0xffcf2e, { b: B.pr, g: 0.2 }); b.ell(0xffffff, [-0.09, 2.02, -0.02], [0.085, 0.075, 0.085], { b: B.pr, seg: [10, 7] });
  return lijf(b, 2, { mouw: 0xff4b4b, trui: 0xff4b4b, strepen: 0xffcf2e, kraag: 0xffcf2e, pp: [-0.09, 2.0, -0.02], pr: 0.50, slag: 1.27, mu: 0.04, mond: (tk) => { tk(0, 0, boog(0.100, 0.040, 0.20, 0.16), KEEL); tk(-0.005, 0.014, blok(0.042, 0.028, 5), TAND, 0.016, 12); } }); };      // trotse piloot
MAKE.ballon3 = (b) => { const h = [0.53, 1.02, 0.40]; for (const [c, x, y, r, s, m] of [[0x4a90ff, -0.46, 2.66, 0.40, 0.22, 0.05], [0xffcf2e, 0.42, 2.72, 0.40, -0.20, 0.22], [0xff5cae, -0.02, 3.18, 0.44, 0.02, 0.10]]) { const k = bol(b, c, x, y, r, s); touw(b, [[k.x, k.y, 0], [lerp(k.x, 0.24, 0.55), 1.95, 0.34], [0.44 + m * 0.3, 1.55, 0.52], h]); }
  return lijf(b, 3, { mouw: 0x7a3cf0, trui: 0x7a3cf0, kraag: 0xffcf2e, riem: 0xffcf2e, lid: [0.40, 0.34], pr: 0.52, wenk: [[0.075, 0.055, 0.0], [0.075, 0.055, 0.0]], mond: (tk, plek) => { tk(0, 0, boog(0.090, 0.032, 0.18, 0.05), KEEL); tong(b, plek, -0.03, -0.004); } }); };      // droomt weg
// ---- gangen: acht getekende standen per been (contact, doorzak, passeren, afzet, los, hak op, doorhalen, uitreiken) → vloeiende kromme (Fourier, 3 tonen) ----
const G0 = { heup: [0.75, 0.52, 0.05, -0.45, -0.82, -0.55, 0.32, 0.95], knie: [0.22, 0.78, 0.55, 0.28, 0.45, 1.50, 1.75, 1.05], voet: [-0.12, 0.26, 0.50, 0.50, 0.20, -0.25, 0.0, 0.25], arm: [0.95, 0.75, 0.10, -0.60, -0.95, -0.75, -0.10, 0.60], elb: [1.75, 1.60, 1.35, 1.15, 1.10, 1.20, 1.40, 1.70] };
const maal = (g, k, o = {}) => ({ ...Object.fromEntries(Object.entries(G0).map(([n, a]) => [n, a.map((v) => v * (k[n] ?? 1))])), ...o, ...g });
const GANG = {   // lucht = zweefmoment, tempo, hoed = naijlen van de hoed, zwiep = naijlen van een lange punt, draai = schouders, leun
  gewoon: maal({}, {}, { lucht: 0.10, tempo: 1, hoed: 0.09, zwiep: 0, draai: 0.10, leun: 0 }),
  puntje: maal({}, { arm: 1.1 }, { lucht: 0.12, tempo: 1.05, hoed: 0.09, zwiep: 0.42, draai: 0.14, leun: -0.05 }),
  bolle: maal({ elb: [0.5, 0.45, 0.35, 0.3, 0.3, 0.35, 0.4, 0.5] }, { heup: 0.62, knie: 0.60, voet: 0.55, arm: 0.55 }, { lucht: 0.035, tempo: 0.86, hoed: 0.13, zwiep: 0, draai: 0.24, leun: 0.05 }),
  slungel: maal({ heup: [1.05, 0.70, 0.08, -0.55, -1.02, -0.70, 0.55, 1.30], elb: [1.2, 0.9, 0.55, 0.35, 0.4, 0.7, 1.1, 1.3] }, { knie: 1.05, arm: 1.45 }, { lucht: 0.20, tempo: 0.78, hoed: 0.08, zwiep: 0.55, draai: 0.10, leun: -0.03 }),
  ukkie: maal({ arm: [3.62, 3.60, 3.55, 3.50, 3.48, 3.50, 3.55, 3.60], elb: [0.10, 0.12, 0.15, 0.18, 0.2, 0.18, 0.15, 0.12] }, { heup: 0.72, knie: 1.15 }, { lucht: 0.07, tempo: 1.24, hoed: 0.10, zwiep: 0, draai: 0.06, leun: -0.02 }),
  stoer: maal({ elb: [2.0, 1.95, 1.85, 1.8, 1.75, 1.8, 1.85, 1.95] }, { heup: 0.88, knie: 1.12, arm: 0.62 }, { lucht: 0.13, tempo: 0.92, hoed: 0.06, zwiep: 0, draai: 0.18, leun: 0.12 }),
  goud: maal({}, { heup: 1.08, arm: 1.15 }, { lucht: 0.22, tempo: 0.90, hoed: 0.09, zwiep: 0, draai: 0.10, leun: 0.03 }),
  helm: maal({ elb: [1.3, 1.25, 1.15, 1.1, 1.05, 1.1, 1.2, 1.3] }, { heup: 0.78, knie: 0.95, arm: 0.8 }, { lucht: 0.05, tempo: 0.88, hoed: 0, zwiep: 0, draai: 0.20, leun: -0.04 }),
};
const FOUR = (a) => { const c = [0, 0, 0, 0], s = [0, 0, 0]; for (let i = 0; i < 8; i++) { const t = i / 8 * TAU; c[0] += a[i] / 8; for (let k = 1; k < 4; k++) { c[k] += a[i] * Math.cos(k * t) / 4; s[k - 1] += a[i] * Math.sin(k * t) / 4; } } return { c, s, op: (t) => { let v = c[0]; for (let k = 1; k < 4; k++) v += c[k] * Math.cos(k * t) + s[k - 1] * Math.sin(k * t); return v; } }; };
for (const g of Object.values(GANG)) {      // hoogte van het lijf volgt uit de benen: de laagste zool staat altijd op de grond, met een echt zweefmoment na de afzet
  g.f = ['heup', 'knie', 'voet', 'arm', 'elb'].map((k) => FOUR(g[k])); const n = 32, laag = []; g.bob = new Float32Array(n);
  const zool = (t) => { const [h, k, v] = g.f.map((q) => q.op(t)); let m = 9; for (const x of [-0.10, 0.05, 0.27]) { let X = x, Y = 0.01 - ENKEL; const r = (a) => { const c = Math.cos(a), s = Math.sin(a), o = X; X = c * o - s * Y; Y = s * o + c * Y; }; r(v); Y += ENKEL - KNIE; r(-k); Y += KNIE - HEUP; r(h); m = Math.min(m, Y); } return m + HEUP; };
  for (let i = 0; i < n; i++) { const t = i / n * TAU; laag.push(-Math.min(zool(t), zool(t + PI))); } for (let i = 0; i < n; i++) { const l = laag[(i + n - 1) % n] * 0.25 + laag[i] * 0.5 + laag[(i + 1) % n] * 0.25, z = Math.cos(2 * (i / n * TAU + 0.45)); g.bob[i] = l + g.lucht * Math.pow(Math.max(0, z), 1.5); }
}
const GVAN = (k) => GANG[k.startsWith('zwam') ? ['puntje', 'bolle', 'slungel', 'ukkie', 'stoer'][k[5]] : GANG[k] ? k : 'gewoon'];
// armen in de lucht (schouder l, elleboog l, schouder r, elleboog r): vastgeklemd aan touw of steel, of als vleugeltjes
const HANG = { ballon0: [1.28, 0.75, 1.40, 0.65], ballon1: [1.18, 0.70, 1.30, 0.65], ballon2: [1.35, 0.35, 1.75, 0.2], ballon3: [1.28, 0.75, 1.40, 0.65] };
export { opp };
const _geo = new Map();
export function blubGeo(kind) {
  if (!_geo.has(kind)) { const b = builder(); let g; const piv = detail(MENS[kind] ? 0.76 : 0.66, () => { const q = MAKE[kind](b); g = b.build(); return q; }); { const m = g.attributes.aMat.array, a = g.attributes.aO?.array; if (a) for (let i = 0; i < m.length; i += 3) if (Math.abs(m[i + 2] - GEENLIJN) < 1e-3) { a[i] = a[i + 1] = a[i + 2] = 0; m[i + 2] = 0; } else if (Math.abs(m[i + 2] - HOEDLIJN) < 1e-3) { a[i] *= 0.74; a[i + 1] *= 0.74; a[i + 2] *= 0.74; } else if (Math.abs(m[i + 2] - STEKELLIJN) < 1e-3) { const L = 0.8 / (Math.hypot(a[i], a[i + 1], a[i + 2]) || 1); a[i] *= L; a[i + 1] *= L; a[i + 2] *= L; m[i + 2] = 0; } if (a && MENS[kind]) { const q = g.attributes.aB.array, N = g.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getZ(i) < 0.02 && N.getZ(i) > -0.6 && N.getY(i) > 0) N.setZ(i, 0.02);      // de camera kijkt iets van boven: wat net achter de horizon ligt vangt gewoon het licht van boven
    for (let i = 0; i < q.length; i++) if (q[i] >= 1 && q[i] <= 4) { const j = i * 3, l = Math.hypot(a[j], a[j + 1], a[j + 2]); if (l > 0.13 && l < 0.36) { const k = 0.36 / l; a[j] *= k; a[j + 1] *= k; a[j + 2] *= k; } } } } const w = MAKE[kind].bouw || [1, 1]; if (MAKE[kind].bouw) g.scale(w[0], w[1], w[0]); g.userData.piv = piv.map((p) => new THREE.Vector3(p[0] * w[0], p[1] * w[1], p[2] * w[0])); _geo.set(kind, g); }
  return _geo.get(kind);
}

// iA: x,y,z,schaal · iB: richting, plat (1 = normaal), dril, fase · iC: ren, paniek, kijk-x, kijk-y · iD: knipper, kantel, flits, mond
const VS = `
attribute vec3 color; attribute vec3 aMat; attribute float aB; attribute vec4 iA, iB, iC, iD;
#if STIJL > 0
attribute vec2 iE; varying float vFl;
#endif
uniform vec3 uPv[14]; uniform vec4 uGc[5], uGl, uHang; uniform vec3 uGs[5]; uniform float uTime, uMens, uLift, uVlieg; varying vec3 vC, vN, vW, vM; varying float vF;
${V2D}
vec3 rod(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
float gang(int k, float t) { vec3 h = vec3(1.0, 2.0, 3.0) * t; return uGc[k].x + dot(uGc[k].yzw, cos(h)) + dot(uGs[k], sin(h)); }
void main() {
  int id = int(aB + 0.5); vec3 pv = uPv[id], p = position - pv, n = NRM; float ph = iB.w, run = iC.x, pan = iC.y, sq = iB.y;
  vec3 R = vec3(${FR.map((x) => x.toFixed(4)).join(',')}), D = vec3(${FD.map((x) => x.toFixed(4)).join(',')}); float flat01 = smoothstep(0.75, 0.25, sq);
  float bob = abs(sin(ph)) * 0.15 * run, sa = sin(ph), zz = 0.0; const vec3 Z = vec3(0.0, 0.0, 1.0); bool leg = id == 1 || id == 2;
  if (uMens > 0.5) bob = 0.0;      // het volk: de hoogte volgt uit de benen (CPU, GANG.bob)
  if (leg && uMens > 0.5) {   // heup, knie en enkel volgen de getekende standen; zonder rennen: spartelen of bungelen
    float sd = id == 1 ? 1.0 : -1.0, a = ph + (id == 1 ? 0.0 : 3.14159), los = max(uVlieg, pan * (1.0 - run)), w = uTime * mix(17.0, 2.6, uVlieg) + ph + sd * 1.3;
    float hi = gang(0, a) * run + los * (mix(0.62, 0.20, uVlieg) * sin(w) + 0.16 * sd * uVlieg), kn = -(max(0.0, gang(1, a)) * run + los * (0.55 + 0.40 * sin(w - 1.1))), vo = gang(2, a) * run - los * 0.35;
    float KN = ${(KNIE - HEUP).toFixed(3)}, EN = ${(ENKEL - HEUP).toFixed(3)}, s = pv.y / ${HEUP.toFixed(2)}; KN *= s; EN *= s; float lo = smoothstep(KN + 0.06, KN - 0.06, p.y), la = smoothstep(EN + 0.035, EN - 0.025, p.y);
    vec3 e = vec3(0.0, EN, 0.0), q = vec3(0.0, KN, 0.0); p = rod(p - e, Z, vo * la) + e; p = rod(p - q, Z, kn * lo) + q; p = rod(p, Z, hi); n = rod(n, Z, vo * la + kn * lo + hi); }
  else if (leg) {   // heup zwaait, knie buigt in de zwaai naar voren, voet klapt na
    float a = ph + (id == 1 ? 0.0 : 3.14159), hi = sin(a) * 1.02 * run + 0.10 * run, kn = -(0.18 + 1.55 * max(0.0, cos(a))) * run, H = pv.y, K = -H * 0.5; float lo = smoothstep(K + 0.05, K - 0.05, p.y);
    vec3 q = p - vec3(0.0, K, 0.0); q = rod(q, Z, kn * lo); p = q + vec3(0.0, K, 0.0); n = rod(n, Z, kn * lo + hi); p = rod(p, Z, hi); if (uMens < 0.5) p.y += 0.0; }
  else if (id == 3 || id == 4) { float sd = id == 3 ? 1.0 : -1.0;
    if (uMens > 0.5) { float t = ph + (id == 3 ? 3.14159 : 0.0), el = gang(4, t) * run + 0.35 * (1.0 - run), a = gang(3, t) * run, w = uTime * 20.0 + ph + sd * 1.4;      // tegengesteld aan het been aan dezelfde kant
      a = mix(a, 3.45 + 0.42 * sin(w), pan); el = mix(el, 0.35 + 0.55 * sin(w - 1.2), pan); if (uVlieg > 0.5) { w = uTime * 2.6 + ph + sd; a = (id == 3 ? uHang.x : uHang.z) + 0.05 * sin(w); el = (id == 3 ? uHang.y : uHang.w) + 0.06 * sin(w - 0.9); }
      vec3 q = vec3(0.0, ${(ELB - 0.845).toFixed(3)} * pv.y / 0.845, 0.0); float lo = smoothstep(q.y + 0.085, q.y - 0.085, p.y); p = rod(p - q, Z, el * lo) + q; p = rod(p, Z, a); n = rod(n, Z, a + el * lo); }
    else { vec3 o = normalize(vec3(pv.x, 0.0, pv.z)), k = cross(o, vec3(0.0, 1.0, 0.0)); float a = mix(-0.75, 0.95 + 0.5 * sin(uTime * 24.0 + ph + sd), pan); p = rod(p, k, a); n = rod(n, k, a); float w = -sd * sa * 1.1 * run * (1.0 - pan); p = rod(p, Z, w); n = rod(n, Z, w); } }
  else if (uMens > 0.5 && id >= 5 && id <= 8) {      // oog: bol; de pupil draait eroverheen en blijft er dus altijd mooi op liggen
    if (id >= 7) { p = rod(p, vec3(0.0, 1.0, 0.0), iC.z * 0.42); p = rod(p, R, iC.w * 0.42); }
    p *= 1.0 + 0.12 * pan; p.y *= 1.08 * max(0.07, 1.0 - iD.x); p *= 1.0 + 0.25 * flat01; p.y *= 1.0 + 1.1 * flat01; pv.y += 0.55 * flat01; }
  else if (id >= 5 && id <= 8) { p *= 1.0 + 0.16 * pan; float bl = max(0.08, 1.0 - iD.x);
    if (id >= 7) { p = mix(p, p - D * 0.0, 0.0); p = D * dot(p, D) + (p - D * dot(p, D)) * (1.0 - 0.28 * pan); p += (R * iC.z + vec3(0.0, iC.w, 0.0)) * 0.085 - D * dot(iC.zw, iC.zw) * 0.022; }
    p.y *= bl; p *= 1.0 + 0.25 * flat01; p.y *= 1.0 + 1.1 * flat01; pv.y += 0.55 * flat01; p.x += flat01 * 0.0; }
  else if (id == 9) { p.y *= mix(0.62, 1.5, iD.w); p.xz *= mix(1.15, 0.92, iD.w); }
  else if (id == 10 && uMens > 0.5) {      // hoed: loopt achter op het lijf (twee keer per pas), een lange punt nog later
    float a = -iB.z * 1.3 - run * uGl.x * sin(ph * 2.0 - 0.5) + uVlieg * 0.05 * sin(uTime * 2.1 + ph), d = max(0.0, length(p.xy) - 0.45); a += uGl.y * d * (run * sin(ph * 2.0 - 1.5 - d * 1.6) * 0.6 - iB.z * 1.4 + 0.10 * sin(uTime * 3.0 + ph));
    p = rod(p, Z, a); n = rod(n, Z, a); p.y += run * uGl.x * 0.42 * max(0.0, sin(ph * 2.0 - 0.9)); }
  else if (id == 12) { float d = max(0.0, -p.x), g = 0.35 + 0.65 * max(run, uVlieg * 0.5); p.y += d * (0.30 * g * sin(uTime * (7.0 + 9.0 * run) + ph - d * 7.0) - 1.1 * (1.0 - g)); p.x += d * 0.35 * (1.0 - g); p.z += d * 0.10 * sin(uTime * 8.0 - d * 5.0); }
  else if (id == 13) { float w = uTime * 21.0 + ph; p = rod(p, vec3(0.0, 1.0, 0.0), w); n = rod(n, vec3(0.0, 1.0, 0.0), w); }
  else if (id == 10) { float a = -iB.z * 1.3 - run * 0.16 * sin(ph * 2.0); p = rod(p, vec3(0.0, 0.0, 1.0), a); n = rod(n, vec3(0.0, 0.0, 1.0), a); }
  else if (id == 11) { p.y += 0.10 * pan - 0.015 * run; }
  p += pv; if (uMens > 0.5 && !leg) {      // schouders draaien tegen de heupen in; het hoofd zakt en veert net na het lijf
    float t = uGl.z * run * sin(ph + 0.4) * smoothstep(0.40, 0.75, p.y), ct = cos(t), st = sin(t); p.xz = vec2(ct * p.x + st * p.z, ct * p.z - st * p.x); p.y -= run * 0.030 * sin(ph * 2.0 + 0.3) * smoothstep(0.80, 1.0, p.y); }
  if (!leg) p.y += uLift; p.y += bob * (leg ? 0.8 : 1.0);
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
  if (uMens > 0.5) gl_Position.z += id == 1 || id == 2 ? 0.00055 : id == 3 || id == 4 ? 0.00018 : id == 5 || id == 6 ? -0.0004 : 0.0;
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
class Batch {
  constructor(kind, cap) {
    const G = this.gang = GVAN(kind), g0 = blubGeo(kind), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    this.mens = !!MENS[kind]; this.cap = cap; this.n = 0; this.a = []; for (const k of ['iA', 'iB', 'iC', 'iD']) { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); this.a.push(at); }
    this.mat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uPv: { value: g0.userData.piv }, uMens: { value: MENS[kind] ? 1 : 0 }, uLift: { value: MENS[kind] ? 0 : LIFT }, uGc: { value: G.f.map((q) => new THREE.Vector4(...q.c)) }, uGs: { value: G.f.map((q) => new THREE.Vector3(...q.s)) }, uGl: { value: new THREE.Vector4(G.hoed, G.zwiep, G.draai, 0) }, uVlieg: { value: HANG[kind] ? 1 : 0 }, uHang: { value: new THREE.Vector4(...(HANG[kind] || [0, 0, 0, 0])) } }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide }); reg(this.mat); this.aE = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); this.aE.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iE', this.aE);
    g.instanceCount = 0; this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.name = 'blub_' + kind; this.hull = regHull(new THREE.Mesh(schilGeo(g, 0.2), hullMat(this.mat, HULL_FS.replace('varying vec3 vC;', 'varying vec3 vC; varying float vFl;').replace('void main() {', 'void main() { if (gl_FrontFacing == (vFl > 0.0)) discard;'), THREE.DoubleSide))); this.mesh.add(this.hull);
  }
  put(b) {
    const i = this.n; if (i >= this.cap || b.hid) return; this.n++; const j = i * 4, [A, Bb, C, D] = this.a;
    let lift = 0, rek = 1; if (this.mens && b.run > 0.001) { const f = (((b.ph / TAU) % 1) + 1) % 1 * 32, i0 = Math.floor(f) % 32, t = f - Math.floor(f), B2 = this.gang.bob; lift = (B2[i0] * (1 - t) + B2[(i0 + 1) % 32] * t) * b.run * b.scale * b.vis; rek = 1 + 0.035 * b.run * Math.cos(2 * (b.ph + 0.45)); }      // doorzak en zweefmoment
    let a = A.array; a[j] = b.x; a[j + 1] = b.y + b.hy + lift; a[j + 2] = b.z; a[j + 3] = b.scale * b.vis;
    a = Bb.array; a[j] = b.tol ? 10 + b.tol % TAU : b.d; a[j + 1] = b.sq * rek; a[j + 2] = b.wob; a[j + 3] = b.ph;
    a = C.array; a[j] = b.run; a[j + 1] = b.pan; a[j + 2] = b.lx; a[j + 3] = b.ly;
    a = D.array; a[j] = b.bl; a[j + 1] = b.rot; a[j + 2] = b.fl; a[j + 3] = b.mo;
    if (ST.n) { const e = this.aE.array, w = b.state === 'weg', k = w ? Math.max(0, 1 - b.st * 7) * 0.03 : 0; e[i * 2] = clamp(-b.vx * k, -0.6, 0.6); e[i * 2 + 1] = w ? clamp(-b.vy * k, -0.6, 0) : 0; }
  }
  flush() { this.geo.instanceCount = this.hull.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { for (const a of this.a) a.needsUpdate = true; if (ST.n) this.aE.needsUpdate = true; } this.n = 0; }
  dispose() { this.mesh.parent?.remove(this.mesh); dropHull(this.hull); this.hull.material.dispose(); this.geo.dispose(); this.mat.dispose(); }
}

let _seed = 1;
class Blub {
  constructor() { this.x = this.y = this.z = 0; this.reset('drup', 0, {}); }
  reset(kind, x, o) {
    const s = this.seed = hash(_seed++);
    this.kind = kind; this.x = x; this.y = o.y || 0; this.z = o.z ?? (s - 0.5) * 1.3; this.vx = o.vx ?? 0; this.vy = 0; this.scale = (o.scale || 1) * (0.95 + 0.10 * hash(s * 91)) * (KS[kind] || 1);
    this.dir = o.dir || (this.vx < 0 ? -1 : 1); this.d = this.dir; this.state = o.state || (this.vx ? 'loop' : 'stil'); this.st = 0; this.alive = true; this.used = true; this.hid = false; this.opPlof = null; this.userData = o.data ?? null;
    this.sq = 1; this.sqV = 0; this.wob = 0; this.wobV = 0; this.ph = s * TAU; this.run = 0; this.pan = 0; this.lx = 0; this.ly = 0; this.bl = 0; this.blT = s * 4; this.rot = 0; this.rotV = 0; this.fl = 0; this.mo = 0.1; this.vis = 1; this.pvx = this.vx; this.hy = 0; this.hv = 0; this.nb = 0; this.tol = 0; this.wie = kind.startsWith('zwam') ? +kind[5] : -1; this.gang = GVAN(kind); this.kT = s * 2; this.kA = 0;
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
      this.rot = damp(this.rot, (this.gang.leun + (w === 1 ? Math.sin(this.ph + 0.4) * 0.11 : w === 2 ? Math.sin(this.ph) * 0.03 : 0)) - Math.min(0.17, 0.05 + v0 * 0.003), 14, dt);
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
    this.ph += dt * (this.run > 0.05 ? TAU * (hum ? clamp(2.05 + v * 0.13 + (jui ? 0 : this.pan * 0.6), 2.05, 4.0) * this.gang.tempo : clamp(2.7 + v * 0.17 + this.pan * 0.9, 2.7, 5.2)) : 2); if (this.ph > 628.3) this.ph -= 628.3185;   // 2–4 volle passen per seconde, elk typetje zijn eigen tempo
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
  const bat = {}; for (const k of BLUB_KINDS) { bat[k] = new Batch(k, /^(gulle|plak|juicher|goud|rover|drup|bolle|sliert|knob)$/.test(k) ? 8 : cap); root.add(bat[k].mesh); }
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
  const bt = new Batch(kind, 1), root = new THREE.Group(), b = new Blub().reset(kind, 0, { z: 0 }); b.vis = 1; b.scale = 1; root.add(bt.mesh); let vx = 0;
  return { root, kind, blub: b, setAction(n) { if (n === 'plat') b.fl = 0.6; b.set(n); vx = n === 'loop' ? 5 : n === 'paniek' ? 7 : 0; if (n === 'weg') { b.vy = 14; b.rotV = -14; } }, bump: (v) => b.bump(v), get action() { return b.state; },
    update(dt, t, o) { b.vx = b.pvx = o?.vx ?? vx; let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; b.step(h, t - q, o?.hero || null); } while (q > 1e-4); b.x = 0; if (b.state !== 'weg' && b.state !== 'juich') b.y = 0; b.used = true; bt.put(b); bt.flush(); }, dispose() { root.parent?.remove(root); bt.dispose(); } };
}
