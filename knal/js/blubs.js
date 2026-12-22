// blubs.js — alles wat beneden rent: Blubs (gelei-gespuis), Rovertjes (gemaskerde paddenstoelboefjes), helm-Rovers en juichende dorpelingen.
// Soorten: drup, bolle, sliert, knob, gulle, plak, rover, helm, juicher.  Een schok (fx.burst('duikklap'|'knal'|'schok')) laat wie dichtbij is vanzelf opspringen.
// Oorspronkelijk: glibberige gelei-sporenwezentjes. Per soort één instanced mesh; alle beweging (rennen, paniek, omhoog
// kijken, pannenkoek, drillen) zit in de vertex-shader, de CPU houdt per Blub alleen een paar veren bij.
import * as THREE from 'three';
import { ST, V2D, F2D, HULL_FS, reg, hullMat, regHull, dropHull, schilGeo } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, hash, U, SHADE, builder, blobGeo, lathe, sph, eye, detail, IMPACT } from './artkit.js';

// het volk: drie gebieden met elk vijf typetjes (Puntje, Bolle, Slungel, Ukkie, Stoer)
const HOED = [[0x25e6d2, 0x9be83a, 0x4a9bff, 0xb06bff, 0xff7ac0], [0xff8a2e, 0x35c8f0, 0x9be83a, 0xe05cff, 0x3fe0a0], [0xff5cae, 0x8a7bff, 0x3fe0a0, 0xffa060, 0x4ab8ff]];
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
// ---- paddenstoelvolk: romp, hoed, armen met gebogen elleboog, echte benen ----
function mens(b, o) {
  const piv = [[0, 0, 0]], hip = 0.44, skin = o.skin || 0xffd9b8;
  for (const [k, sd] of [[B.fL, 1], [B.fR, -1]]) { const z = 0.13 * sd; piv[k] = [0, hip, z]; b.tube(o.broek, [[0, hip + 0.04, z, 0.115], [0.01, hip * 0.55, z, 0.09], [0, 0.14, z, 0.08]], { b: k, seg: 7, div: 2, g: 0.3 }); b.ell(o.laars, [0.07, 0.085, z], [0.20, 0.10, 0.115], { b: k, g: 0.8, seg: [10, 7] }); b.add(new THREE.CylinderGeometry(0.105, 0.1, 0.11, 9), o.laars, { b: k, p: [0, 0.17, z], g: 0.7 }); }
  for (const [k, sd] of [[B.aL, 1], [B.aR, -1]]) { const z = 0.27 * sd; piv[k] = [0, 0.84, z]; if (o.lief) { b.tube(o.mouw, [[0, 0.85, z, 0.085], [0, 0.58, z + 0.06 * sd, 0.07], [0, 0.32, z + 0.10 * sd, 0.06]], { b: k, seg: 7, div: 2, g: 0.3 }); b.ell(o.hand, [0, 0.27, z + 0.11 * sd], [0.10, 0.10, 0.10], { b: k, g: 0.6, seg: [9, 7] }); continue; } b.tube(o.mouw, [[0, 0.85, z, 0.085], [-0.05, 0.66, z + 0.04 * sd, 0.075], [0.12, 0.60, z + 0.03 * sd, 0.065], [0.2, 0.64, z, 0.06]], { b: k, seg: 7, div: 2, g: 0.3 }); b.ell(o.hand, [0.27, 0.67, z], [0.105, 0.10, 0.095], { b: k, g: 0.6, seg: [9, 7] }); }
  b.add(lathe([[0, 0.38], [0.24, 0.40], [0.29, 0.56], [0.26, 0.78], [0.18, 0.92], [0, 0.95]], 16), o.trui, { g: 0.35, paint: o.strepen ? (x, y) => [new THREE.Color(o.strepen), Math.sin(y * 42) > 0 ? 1 : 0] : null });
  b.add(new THREE.TorusGeometry(0.272, 0.04, 5, 16), o.riem, { p: [0, 0.54, 0], r: [PI / 2, 0, 0], g: 0.5 }); { const p = face(0, 0.54, 0.3); b.add(new THREE.BoxGeometry(0.12, 0.1, 0.05), 0xffc93a, { p, r: [0, PI / 2 - FA, 0], g: 1, gl: 0.2 }); }
  b.add(lathe([[0.20, 0.86], [0.27, 0.98], [0.28, 1.12], [0.24, 1.30], [0, 1.34]], 16), skin, { g: 0.4, c2: 0xc88a78, gy: [0.85, 1.1] });
  const er = o.er || 0.145, eu = o.eu || 0.14, ey = o.ey || 1.135, ed = 0.19;
  for (const [w, q, sd] of [[B.eL, B.pL, -1], [B.eR, B.pR, 1]]) { const p = face(eu * sd, ey, ed); piv[w] = p; piv[q] = p; eye(b, { p, r: er * (sd < 0 ? 1 : o.eq || 1), dir: [FD[0] + FR[0] * sd * 0.1, 0, FD[2] + FR[2] * sd * 0.1], bw: w, bp: q, pr: o.pr || 0.46, white: o.oog || 0xffffff }); }
  { const p = face(0, 0.955, 0.262), ry = PI / 2 - FA; piv[B.mo] = p; const mw = o.mw || 1; b.ell(0x3a0a2a, p, [0.125 * mw, 0.06 * mw, 0.04], { b: B.mo, r: [0, ry, 0.0], g: 0.3, seg: [10, 6] }); if (o.tong) b.ell(0xff5f86, face(0.03, 0.90, 0.30), [0.06, 0.085, 0.035], { b: B.mo, r: [0, ry, 0], gl: 0.15, seg: [9, 6] }); if (o.tand) b.add(new THREE.BoxGeometry(0.10, 0.10, 0.04), 0xfffbe8, { b: B.mo, p: face(0.02, 0.965, 0.29), r: [0, ry, 0], gl: 0.3 }); else for (let i = -2; i <= 2; i++) b.add(new THREE.BoxGeometry(0.044, 0.045, 0.03), i === 1 && !o.lief ? 0xffc93a : 0xfffbe8, { b: B.mo, p: face(i * 0.046 * mw, 0.980 + 0.012 * (mw - 1), 0.285), r: [0, ry, 0], gl: 0.3 }); }
  piv[B.br] = face(0, ey + 0.1, ed + 0.1); for (const q of [-1, 1]) b.tube(o.wenk, [[...face(q * 0.03, ey + (o.lief ? 0.15 : 0.045), ed + 0.14), 0.028], [...face(q * 0.13, ey + (o.lief ? 0.165 : 0.095), ed + 0.13), 0.036], [...face(q * 0.25, ey + 0.14, ed + 0.05), 0.018]], { b: B.br, seg: 5, div: 2 });
  b.ell(o.neus || 0xff9a7a, face(0, 1.03, 0.31), [0.05, 0.045, 0.05], { g: 0.6, seg: [8, 6] });
  if (o.blos) for (const q of [-1, 1]) b.ell(0xff8fa0, face(q * 0.25, 1.0, 0.17), [0.065, 0.045, 0.05], { gl: 0.2, seg: [8, 5] });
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
MAKE.helm = (b) => {   // helm-Rover: ijzeren stekelhelm met vizier, borstplaat en schild — alleen een dash helpt
  const st = 0xb4c0d8, dk = 0x5a6480; dome(b, st, [-0.03, 1.27, 0], [0.50, 0.46, 0.49], { c2: 0x707c9c, gy: [1.2, 1.6], g: 1 }); b.add(new THREE.TorusGeometry(0.49, 0.06, 6, 20), 0xffa52e, { p: [-0.03, 1.285, 0], r: [PI / 2, 0.08, 0], g: 1, gl: 0.1 });
  for (const [x, y, z, rz, rx, h] of [[-0.03, 1.82, 0, 0, 0, 0.34], [0.27, 1.68, 0.06, -0.65, 0, 0.26], [-0.33, 1.68, 0.06, 0.65, 0, 0.26], [-0.03, 1.66, 0.33, 0, 0.8, 0.26]]) b.add(new THREE.ConeGeometry(0.075, h, 7), 0xf4f0e0, { p: [x, y, z], r: [rx, 0, rz], g: 1, c2: 0xb8903a, gy: [y - 0.12, y + 0.05] });
  { const ry = PI / 2 - FA; b.add(new THREE.BoxGeometry(0.075, 0.30, 0.05), dk, { p: face(0, 1.08, 0.335), r: [0, ry, 0], g: 1 }); for (const q of [-1, 1]) b.add(new THREE.BoxGeometry(0.16, 0.30, 0.05), st, { p: face(q * 0.285, 1.0, 0.16), r: [0, ry + q * 0.9, 0], g: 1 }); }
  b.add(blobGeo((x, y, z) => [x * 0.315, 0.71 + y * 0.215, z * 0.315], 16, 10), dk, { g: 1 }); { const p = face(0, 0.73, 0.32); b.ell(0xffa52e, p, [0.1, 0.1, 0.04], { r: [0, PI / 2 - FA, 0], gl: 0.3, g: 1 }); }
  { const q = [0.40, 0.70, -0.24]; b.add(new THREE.CylinderGeometry(0.31, 0.31, 0.07, 18), 0x8a4a26, { b: B.aR, p: q, r: [PI / 2, 0, -0.9], ro: 'YXZ', g: 0.4 }); b.add(new THREE.TorusGeometry(0.31, 0.045, 6, 20), st, { b: B.aR, p: q, r: [0, 0.9, 0], g: 1 }); b.ell(st, [q[0] + 0.05, q[1], q[2] + 0.04], [0.1, 0.1, 0.1], { b: B.aR, g: 1 }); b.tube(0x9aa6c0, [[0.27, 0.66, 0.27, 0.045], [0.62, 0.86, 0.27, 0.055], [0.80, 0.97, 0.27, 0.10]], { b: B.aL, seg: 6, div: 1, g: 1 }); }   // schild vooruit, knuppel in de andere hand
  return mens(b, { broek: 0x3a2f55, laars: 0x4a5270, mouw: 0x8a3a22, hand: 0x4a5270, trui: 0x8a3a22, riem: 0x2a1610, wenk: 0x1a0b18, oog: 0xffe04a, pr: 0.34, neus: 0xb4c0d8 });
};
MAKE.juicher = (b) => {   // dorpeling die meerent en juicht met een vaantje
  dome(b, 0x18b0c4, [-0.04, 1.31, 0], [0.54, 0.44, 0.53], { c2: 0x0c5a8a, gy: [1.28, 1.6] }); b.add(new THREE.CylinderGeometry(0.525, 0.22, 0.09, 18, 1, true), 0xffe4cc, { p: [-0.04, 1.285, 0] }); stip(b, 0xfff4e0, [[1.1, 0.4, 0.11], [0.3, 0.6, 0.08], [2.0, 0.6, 0.09], [1.5, 0.88, 0.08], [2.9, 0.4, 0.08]], 0.535, 0.44, 1.31);
  b.tube(0x8a5a30, [[0, 0.40, -0.40, 0.025], [0, -0.42, -0.40, 0.022]], { b: B.aR, seg: 5, div: 1 }); { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(-0.5, 0.13); f.lineTo(0, 0.28); b.add(new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }), 0xff5a3a, { b: B.aR, p: [0, -0.42, -0.41], r: [0, PI, 0], gl: 0.2 }); }
  return mens(b, { broek: 0x3a4a8a, laars: 0xb8602a, mouw: 0xffb52e, hand: 0xfff0d8, trui: 0xffb52e, riem: 0x7a3a1a, wenk: 0x5a2a1a, lief: 1 });
};
// het volk: overal hetzelfde paddenstoeltje, alleen de kleur van de hoed hoort bij het gebied
const zwam = (hoed, rand, trui, o = {}) => (b) => {
  dome(b, hoed, [-0.04, 1.30, 0], [0.62, 0.50, 0.60], { c2: rand, gy: [1.26, 1.62] }); b.add(new THREE.CylinderGeometry(0.60, 0.22, 0.10, 18, 1, true), 0xffe4cc, { p: [-0.04, 1.27, 0] }); stip(b, 0xfffaf0, [[1.1, 0.42, 0.13], [0.3, 0.6, 0.095], [2.0, 0.6, 0.105], [1.5, 0.9, 0.09], [2.9, 0.4, 0.09]], 0.615, 0.50, 1.30);
  if (o.ballon) { b.add(blobGeo((x, y, z) => [x * 0.62, 2.95 + y * (y < 0 ? 0.86 : 0.74), z * 0.62], 16, 12), 0xff4f5e, { b: B.sp, g: 1, j: 0.4, gl: 0.08 }); b.tube(0xfff0d0, [[0, 2.1, 0, 0.03], [0, 1.75, 0, 0.03]], { b: B.sp, seg: 5, div: 1 }); }
  if (o.goud) for (const [u, y, d, r] of [[-0.5, 1.95, 0, 0.1], [0.45, 2.02, 0.1, 0.13], [0, 2.18, 0, 0.09]]) b.add(new THREE.OctahedronGeometry(r, 0), 0xfff6b0, { b: B.sp, p: face(u, y, d), gl: 0.9 });
  return mens(b, { broek: o.broek || 0x3a2f6a, laars: 0x6a3a1e, mouw: trui, hand: 0xfff0d8, trui, riem: 0x2a1610, wenk: 0x1a0b18, sp: [0, 1.7, 0] });
};
// vijf typetjes, elk met een eigen hoed, gezicht en bouw. De hoed zit los op het hoofd en flappert mee met het rennen.
const HP = [0, 1.24, 0], LOS = { b: B.sp }, donker = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex(), rand = (b, r, y, x = -0.03) => b.add(new THREE.CylinderGeometry(r, 0.22, 0.10, 18, 1, true), 0xffe4cc, { ...LOS, p: [x, y, 0] });
const TYPE = [
  (b, c) => {   // Puntje: lange slappe punthoed met een pompon; huppelt
    const g = lathe([[0.56, 0], [0.50, 0.10], [0.40, 0.30], [0.29, 0.56], [0.18, 0.86], [0.08, 1.12], [0, 1.2]], 18), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const k = Math.max(0, P.getY(i) - 0.35); P.setX(i, P.getX(i) - k * k * 0.85); P.setY(i, P.getY(i) - k * k * 0.42); } g.computeVertexNormals();
    b.add(g, c, { ...LOS, p: [0, 1.24, 0], g: 0.8, c2: donker(c, 0.62), gy: [1.24, 1.9] }); rand(b, 0.55, 1.23); b.ell(0xffffff, [-0.66, 2.05, 0], 0.15, { ...LOS, gl: 0.2, seg: [10, 8] }); for (const [u, y, d] of [[-0.22, 1.42, 0.40], [0.20, 1.50, 0.36], [0.0, 1.72, 0.20]]) b.ell(0xfffaf0, face(u, y, d), [0.075, 0.075, 0.05], { ...LOS, seg: [8, 5] });
    return mens(b, { broek: 0x3a2f8a, laars: 0xe05a3a, mouw: 0xfff0d0, hand: 0xfff0d8, trui: 0xfff0d0, strepen: donker(c, 0.8), riem: 0x2a1610, wenk: 0x1a0b18, er: 0.175, eq: 0.82, mw: 1.35, blos: 1, sp: HP });
  },
  (b, c) => {   // Bolle: rond en breed, platte pet van een hoed, tong uit zijn mond; waggelt
    dome(b, c, [-0.16, 1.39, 0], [0.66, 0.38, 0.64], { ...LOS, c2: donker(c, 0.62), gy: [1.36, 1.66] }); rand(b, 0.64, 1.38, -0.16); stip(b, 0xfffaf0, [[1.1, 0.45, 0.13], [0.2, 0.55, 0.10], [2.1, 0.5, 0.12], [1.5, 0.92, 0.10]].map(([a, h, q]) => [a + 0.25, h, q]), 0.62, 0.38, 1.39, LOS); b.ell(donker(c, 0.62), [-0.16, 1.78, 0], [0.09, 0.07, 0.09], { ...LOS, seg: [8, 6] });
    return mens(b, { broek: 0x7a4a2a, laars: 0x3a2f55, mouw: 0xff9a4a, hand: 0xfff0d8, trui: 0xff9a4a, strepen: 0xffe0a0, riem: 0x5a2a10, wenk: 0x1a0b18, er: 0.15, mw: 1.5, tong: 1, blos: 1, sp: HP });
  },
  (b, c) => {   // Slungel: lang en dun, mini-hoedje met een sprietje, wijd open ogen; grote stappen
    dome(b, c, [-0.02, 1.29, 0], [0.38, 0.34, 0.38], { ...LOS, c2: donker(c, 0.62), gy: [1.26, 1.5] }); rand(b, 0.37, 1.28); stip(b, 0xfffaf0, [[1.1, 0.4, 0.09], [0.1, 0.6, 0.07], [2.1, 0.6, 0.08]], 0.38, 0.34, 1.29, LOS); b.tube(0x3fae4a, [[0, 1.60, 0, 0.03], [-0.05, 1.76, 0, 0.025], [-0.02, 1.86, 0, 0.02]], { ...LOS, seg: 5, div: 2 }); for (const q of [-1, 1]) b.ell(0x7af05a, [-0.02 + q * 0.13, 1.90, 0], [0.15, 0.05, 0.08], { ...LOS, r: [0, 0, q * 0.5], gl: 0.15, seg: [8, 5] });
    return mens(b, { broek: 0x2f6a8a, laars: 0xffc23a, mouw: 0x9a5cff, hand: 0xfff0d8, trui: 0x9a5cff, riem: 0x2a1610, wenk: 0x1a0b18, er: 0.19, eq: 0.72, pr: 0.34, mw: 1.1, tand: 1, sp: HP });
  },
  (b, c) => {   // Ukkie: klein mannetje onder een veel te grote hoed; rent gillend met zijn armen omhoog
    dome(b, c, [-0.22, 1.37, 0], [0.80, 0.76, 0.78], { ...LOS, w: 22, h: 9, c2: donker(c, 0.62), gy: [1.35, 1.95] }); rand(b, 0.78, 1.36, -0.22); stip(b, 0xfffaf0, [[1.1, 0.35, 0.19], [0.25, 0.5, 0.15], [2.0, 0.5, 0.16], [1.4, 0.8, 0.16], [2.9, 0.4, 0.14], [-0.4, 0.3, 0.12]].map(([a, h, q]) => [a + 0.3, h, q]), 0.72, 0.76, 1.37, LOS);
    return mens(b, { broek: 0xe0527a, laars: 0x2f6a8a, mouw: 0x3fd0c0, hand: 0xfff0d8, trui: 0x3fd0c0, riem: 0x2a1610, wenk: 0x1a0b18, lief: 1, er: 0.21, eu: 0.17, ey: 1.12, mw: 1.7, tong: 1, blos: 1, sp: [0, 1.18, 0] });
  },
  (b, c) => {   // Stoer: hoed scheef met een bloem, zonnebril op en brede grijns
    dome(b, c, [-0.05, 1.31, 0], [0.60, 0.50, 0.58], { ...LOS, c2: donker(c, 0.62), gy: [1.26, 1.62], r: [0, 0, 0.20] }); rand(b, 0.57, 1.28); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; const p = face(0.30 + Math.cos(a) * 0.12, 1.60 + Math.sin(a) * 0.12, 0.30); b.ell(0xffffff, p, 0.075, { ...LOS, seg: [8, 6] }); } b.ell(0xffc23a, face(0.30, 1.60, 0.37), 0.07, { ...LOS, gl: 0.3, seg: [8, 6] });
    const piv = mens(b, { broek: 0x2a2148, laars: 0xffffff, mouw: 0x2a2148, hand: 0xfff0d8, trui: 0xff4f6e, strepen: 0xffffff, riem: 0xffc23a, wenk: 0x1a0b18, er: 0.13, mw: 1.55, sp: HP });
    const ry = PI / 2 - FA; for (const q of [-1, 1]) { b.add(new THREE.BoxGeometry(0.25, 0.17, 0.06), 0x120a22, { p: face(q * 0.145, 1.13, 0.345), r: [0, ry + q * 0.22, 0], g: 1 }); b.add(new THREE.BoxGeometry(0.09, 0.035, 0.02), 0xbfe8ff, { p: face(q * 0.145 - 0.04, 1.165, 0.385), r: [0, ry + q * 0.22, 0.5], gl: 0.6 }); } b.add(new THREE.BoxGeometry(0.64, 0.045, 0.05), 0x120a22, { p: face(0, 1.205, 0.33), r: [0, ry, 0] });
    return piv;
  },
];
const BOUW = [[1, 1], [1.10, 0.97], [1.04, 1.12], [0.82, 0.80], [1.03, 1.02]];      // breed, hoog
for (const k of VOLK) { MAKE[k] = (b) => TYPE[k[5]](b, BLUB_COLORS[k]); MAKE[k].bouw = BOUW[k[5]]; }
MAKE.goud = zwam(0xffd23a, 0xf08a1a, 0xffc23a, { goud: 1, broek: 0xc8701a });
const LUCHT = { b: B.sp }, lijf = (b, i, o) => { if (i !== 2) dome(b, VKL[i], [-0.04, 1.30, 0], [0.56, 0.44, 0.54], { c2: new THREE.Color(VKL[i]).multiplyScalar(0.6).getHex(), gy: [1.26, 1.62] }); if (i !== 2) { b.add(new THREE.CylinderGeometry(0.54, 0.22, 0.10, 18, 1, true), 0xffe4cc, { p: [-0.04, 1.27, 0] }); stip(b, 0xfffaf0, [[1.1, 0.42, 0.12], [0.3, 0.6, 0.09], [2.0, 0.6, 0.1]], 0.555, 0.44, 1.30); } return mens(b, { broek: 0x3a2f8a, laars: 0xe05a3a, hand: 0xfff0d8, riem: 0x2a1610, wenk: 0x1a0b18, er: 0.18, eq: 0.85, mw: 1.4, blos: 1, sp: [0, 1.7, 0], ...o }); };
const bol = (b, c, x, y, r) => { b.add(blobGeo((X, Y, Z) => [x + X * r, y + Y * r * (Y < 0 ? 1.36 : 1.18), Z * r], 16, 12), c, { ...LUCHT, g: 1, j: 0.4, gl: 0.08 }); b.tube(0xfff0d0, [[x, y - r * 1.36, 0, 0.026], [x * 0.3, 1.72, 0, 0.026]], { ...LUCHT, seg: 5, div: 1 }); };
MAKE.ballon0 = (b) => { bol(b, 0xff4f5e, 0, 2.95, 0.62); return lijf(b, 0, { mouw: 0xfff0d0, trui: 0xfff0d0, strepen: 0xff9a2e }); };
MAKE.ballon1 = (b) => {      // hangt aan een veel te grote paraplu
  for (let i = 0; i < 8; i++) b.add(new THREE.SphereGeometry(1, 4, 7, i / 8 * TAU, TAU / 8, 0, PI * 0.5), i % 2 ? 0xffffff : 0xff5a8a, { ...LUCHT, p: [0, 2.55, 0], s: [1.05, 0.62, 1.05], g: 0.7 }); b.tube(0x5a3520, [[0, 3.3, 0, 0.035], [0, 1.7, 0, 0.035]], { ...LUCHT, seg: 6, div: 1 }); b.ell(0xffd23a, [0, 3.3, 0], 0.08, { ...LUCHT, seg: [8, 6] });
  return lijf(b, 1, { mouw: 0xffc23a, trui: 0xffc23a, tong: 1 }); };
MAKE.ballon2 = (b) => {      // propellerpet op volle kracht
  dome(b, 0xb0f03a, [-0.02, 1.26, 0], [0.42, 0.38, 0.42], { c2: 0x3fae4a, gy: [1.22, 1.5] }); b.ell(0xff5a3a, face(0, 1.27, 0.40), [0.24, 0.05, 0.22], { g: 0.7 }); b.tube(0x5a6480, [[0, 1.6, 0, 0.045], [0, 1.95, 0, 0.045]], { ...LUCHT, seg: 6, div: 1 }); for (const q of [-1, 1]) b.ell(q < 0 ? 0xff5a3a : 0xffd23a, [q * 0.52, 1.98, 0], [0.54, 0.07, 0.17], { ...LUCHT, g: 0.8, seg: [12, 6] }); b.ell(0xffffff, [0, 2.0, 0], 0.1, { ...LUCHT, seg: [8, 6] });
  return lijf(b, 2, { mouw: 0xff5a3a, trui: 0xff5a3a, strepen: 0xffe0a0, tand: 1, er: 0.21, pr: 0.32 }); };
MAKE.ballon3 = (b) => { bol(b, 0x5ad0ff, -0.42, 2.62, 0.40); bol(b, 0xffd23a, 0.42, 2.66, 0.40); bol(b, 0xff7ac0, 0, 3.12, 0.44); return lijf(b, 3, { mouw: 0x9a5cff, trui: 0x9a5cff, tong: 1 }); };
const _geo = new Map();
export function blubGeo(kind) {
  if (!_geo.has(kind)) { const b = builder(); let g; const piv = detail(MENS[kind] ? 0.78 : 0.72, () => { const q = MAKE[kind](b); g = b.build(); return q; }); const w = MAKE[kind].bouw || [1, 1]; if (MAKE[kind].bouw) g.scale(w[0], w[1], w[0]); g.userData.piv = piv.map((p) => new THREE.Vector3(p[0] * w[0], p[1] * w[1], p[2] * w[0])); _geo.set(kind, g); }
  return _geo.get(kind);
}

// iA: x,y,z,schaal · iB: richting, plat (1 = normaal), dril, fase · iC: ren, paniek, kijk-x, kijk-y · iD: knipper, kantel, flits, mond
const VS = `
attribute vec3 color; attribute vec3 aMat; attribute float aB; attribute vec4 iA, iB, iC, iD;
#if STIJL > 0
attribute vec2 iE; varying float vFl;
#endif
uniform vec3 uPv[12]; uniform float uTime, uMens, uLift; varying vec3 vC, vN, vW, vM; varying float vF;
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
  p += pv; if (!leg) p.y += uLift; p.y += bob * (leg ? 0.8 : 1.0);
  float yy = max(0.0, p.y); if (uMens < 0.5) { p.x += yy * 0.20 * run; p.x += (sin(yy * 4.2 - uTime * 17.0 + ph) * 0.35 + 0.65) * iB.z * yy * 0.42; }      // alleen gelei trekt scheef; het volk leunt als geheel (iD.y)
  float br = 1.0 + 0.025 * sin(uTime * 5.0 + iB.w * 0.1); float sy = sq * br, sx = min(2.1, 1.0 / sqrt(max(sy, 0.05)));
  p.y *= sy; p.xz *= sx; n = normalize(vec3(n.x / sx, n.y / sy, n.z / sx));
  float c = cos(iD.y), s = sin(iD.y); vec2 q = vec2(p.x, p.y - 0.5 * sq); p.x = c * q.x - s * q.y; p.y = s * q.x + c * q.y + 0.5 * sq; n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
  p.x *= iB.x; n.x *= iB.x;
  vec4 w = modelMatrix * vec4(p * iA.w + iA.xyz, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * n; vC = color; vM = aMat; vF = iD.z;
#if STIJL > 0
  { vec2 o = (modelMatrix * vec4(iA.xyz, 1.0)).xy; vC = NAAR_INKT(vC); vFl = iB.x; w.xyz = smeer(w.xyz, vN, o + vec2(0.0, 0.6), iE); gl_Position = knalPos(w.xyz, vN, o, 0.0, 1.0); }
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
    const g0 = blubGeo(kind), g = this.geo = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
    this.cap = cap; this.n = 0; this.a = []; for (const k of ['iA', 'iB', 'iC', 'iD']) { const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); this.a.push(at); }
    this.mat = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uPv: { value: g0.userData.piv }, uMens: { value: MENS[kind] ? 1 : 0 }, uLift: { value: MENS[kind] ? 0 : LIFT } }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide }); reg(this.mat); this.aE = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); this.aE.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iE', this.aE);
    g.instanceCount = 0; this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.name = 'blub_' + kind; this.hull = regHull(new THREE.Mesh(schilGeo(g, 0.2), hullMat(this.mat, HULL_FS.replace('varying vec3 vC;', 'varying vec3 vC; varying float vFl;').replace('void main() {', 'void main() { if (gl_FrontFacing == (vFl > 0.0)) discard;'), THREE.DoubleSide))); this.mesh.add(this.hull);
  }
  put(b) {
    const i = this.n; if (i >= this.cap || b.hid) return; this.n++; const j = i * 4, [A, Bb, C, D] = this.a;
    let a = A.array; a[j] = b.x; a[j + 1] = b.y + b.hy; a[j + 2] = b.z; a[j + 3] = b.scale * b.vis;
    a = Bb.array; a[j] = b.d; a[j + 1] = b.sq; a[j + 2] = b.wob; a[j + 3] = b.ph;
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
    this.sq = 1; this.sqV = 0; this.wob = 0; this.wobV = 0; this.ph = s * TAU; this.run = 0; this.pan = 0; this.lx = 0; this.ly = 0; this.bl = 0; this.blT = s * 4; this.rot = 0; this.rotV = 0; this.fl = 0; this.mo = 0.1; this.vis = 1; this.pvx = this.vx; this.hy = 0; this.hv = 0; this.nb = 0; this.wie = kind.startsWith('zwam') ? +kind[5] : -1; this.kT = s * 2; this.kA = 0;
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
      if (w === 3) { pan = 0.85; mo = 0.95; } else if (w === 1) mo = 0.6; else if (this.kA > 0) { mo = 0.9; if (w === 0) pan = 0.8; }
      if (w === 2 && this.kA > 0) lx = -0.9;      // kijkt om
    }
    if (S === 'paniek') { run = 1; pan = 1; mo = 0.9; }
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
