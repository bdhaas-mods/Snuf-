// held.js — de speelbare helden (Snuf en Pip), getekend voor telefoonformaat.  (ART)
// ---------------------------------------------------------------------------------------------------------------------
// Zelfde figuur als het basismodel van de maker (rode hoed met veer-antenne, één groen en één blauw oog, grote neus, groene trui met ster,
// gele sjaal, oranje en roze want, blauwe en gele laars), maar opnieuw opgezet voor klein beeld: grote rustige vormen, een gezicht dat leest,
// en armen en benen die aan het lijf vastzitten.
// Het model staat al in 3/4 naar de camera: x = vooruit in beeld, y = omhoog, z = naar de kijker. Een houding is dus een tekening in het platte vlak.
//   n = de want/laars aan de kant van de kijker (oranje, blauw) · v = de verre (roze, geel)
// Eén mesh (Rig, 17 botten). Ledematen, mond en oogleden worden in de vertex-shader getekend (aB >= 20), zonder extra tekenrondes.
// ---------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { ST, V2D, regHull, dropHull, randMat } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, fr, sph, tubeGeo, builder, Rig } from './artkit.js';

const C0 = 0.9;                                            // draaipunt in de lucht (actors.CENTER)
const FA = 0.60, SI = Math.sin(FA), CO = Math.cos(FA);     // kijkrichting van het gezicht t.o.v. de camera
const NEK = [0.02, 0.90, 0], KOP = [0.03, 0, 0];
const gz = (u, y, d) => [KOP[0] + SI * d + CO * u, y, CO * d - SI * u];   // punt op het gezicht: u opzij, y hoogte, d naar voren
const EN = { p: gz(-0.135, 1.335, 0.225), r: [0.150, 0.178, 0.12] }, EV = { p: gz(0.150, 1.330, 0.225), r: [0.130, 0.160, 0.12] };   // verre oog iets kleiner
const HN = [-0.30, 0.55, 0.26], HV = [0.34, 0.55, -0.20], VN = [-0.10, 0.21, 0.12], VV = [0.13, 0.21, -0.12];
const NODES = {
  lijf: [null, 0, 0.45, 0], sj1: ['lijf', 0.10, 0.88, 0.25], sj2: ['sj1', 0.12, 0.70, 0.30], sj3: ['sj2', 0.12, 0.54, 0.32],
  hoofd: ['lijf', ...NEK], hoed: ['hoofd', 0.02, 1.50, 0], ant: ['hoed', -0.02, 1.97, 0], ogen: ['hoofd', ...gz(0, 1.33, 0.2)], pup: ['ogen', ...gz(0, 1.33, 0.3)],
  brN: ['hoofd', ...gz(-0.14, 1.53, 0.28)], brV: ['hoofd', ...gz(0.15, 1.53, 0.27)], neus: ['hoofd', ...gz(0, 1.20, 0.28)],
  hN: [null, ...HN], hV: [null, ...HV], vN: [null, ...VN], vV: [null, ...VV],
};
const B = Rig.bones(NODES), ARM_N = 20, ARM_V = 21, BEEN_N = 22, BEEN_V = 23, MOND = 24, LID_N = 25, LID_V = 26, OND_N = 27, OND_V = 28;

// ---- vormen ----
function glad(g) {   // vloeiende normalen, ook over de naad
  g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, m = new Map(); const key = (i) => Math.round(P.getX(i) * 4e3) + ',' + Math.round(P.getY(i) * 4e3) + ',' + Math.round(P.getZ(i) * 4e3);
  for (let i = 0; i < P.count; i++) { const k = key(i), q = m.get(k) || [0, 0, 0]; q[0] += N.getX(i); q[1] += N.getY(i); q[2] += N.getZ(i); m.set(k, q); }
  for (let i = 0; i < P.count; i++) { const q = m.get(key(i)), l = Math.hypot(...q) || 1; N.setXYZ(i, q[0] / l, q[1] / l, q[2] / l); } return g;
}
// draaivorm langs een vloeiende lijn; f(x,y,z) → [x,y,z] maakt hem scheef, hangend of golvend
function draai(pts, seg, rij, f, om) {      // om = de lijn loopt van boven naar beneden
  const c = new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(p[0], p[1]))), a = []; for (let i = 0; i <= rij; i++) { const p = c.getPoint(i / rij); a.push(new THREE.Vector2(Math.max(0.0005, p.x), p.y)); } if (om) a.reverse();
  const g = new THREE.LatheGeometry(a, seg); g.deleteAttribute('uv'); return vorm(g, f);
}
function vorm(g, f) { const N0 = g.attributes.normal && g.attributes.normal.array.slice(); if (f) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setXYZ(i, ...f(P.getX(i), P.getY(i), P.getZ(i))); } glad(g); if (N0) { const N = g.attributes.normal.array; let d = 0; for (let i = 0; i < N.length; i++) d += N[i] * N0[i]; if (d < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } glad(g); } } return g; }   // gespiegeld: buitenkant blijft buiten
const buis = (pts, seg, div, f) => { const g = tubeGeo(pts, seg, div); return f ? vorm(g, f) : g; };
const bol = (p, s, seg, f) => { const g = sph(...seg).clone(); g.deleteAttribute('uv'); return vorm(g, (x, y, z) => { const q = [p[0] + x * s[0], p[1] + y * s[1], p[2] + z * s[2]]; return f ? f(...q, x, y, z) : q; }); };
function ster(r, d) {   // ronde, licht scheve ster
  const s = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = PI / 2 + i * PI / 5 + 0.12, q = i % 2 ? r * 0.52 : r; i ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.deleteAttribute('uv'); const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); return g;
}
// hoed: brede klokvorm, rand golft een beetje en staat voor hoger (je kijkt eronder: het gezicht blijft vrij)
const HOED = [[0, 1.985], [0.17, 1.970], [0.36, 1.895], [0.52, 1.765], [0.622, 1.612], [0.666, 1.470], [0.655, 1.412], [0.560, 1.420], [0.40, 1.462], [0.20, 1.485]];
const hoedVorm = (x, y, z) => { const a = Math.atan2(z, x), r = Math.hypot(x, z), k = sst(0.15, 0.66, r); return [x * 1.02 + 0.012 * k, y + 0.045 + 0.36 * z * lerp(0.55, 1, k) + k * (0.030 * Math.sin(2 * a + 0.7) + 0.016 * Math.sin(3 * a + 2) + 0.045 * x), z * 0.92]; };

// ---- shader: ledematen, mond en oogleden ----
const v3 = (p) => `vec3(${p.map((q) => q.toFixed(4)).join(',')})`, RZ = v3([CO, 0, -SI]), VO = v3([SI, 0, CO]);
const lidF = (e) => `vec3 ec = ${v3(e.p)}, er = ${v3(e.r)};`;
const VS = /* glsl */`
attribute vec3 color; attribute vec3 aMat; attribute float aB;
uniform mat4 uB[18]; uniform float uLw; uniform vec2 uSm; uniform vec3 uLd[12]; uniform vec4 uMd, uLid[2]; varying vec3 vC, vN, vW, vM;
${V2D}
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = NRM; int bi = int(aB + 0.5);
  if (bi < 20) { mat4 M = uB[bi]; p = M * p; n = mat3(M) * n; }
  else if (bi < 24) {      // arm of been: kromme a → b → c, y = plek op de lijn
    int i = (bi - 20) * 3; float s = position.y, q = 1.0 - s; vec3 a = uLd[i], b = uLd[i + 1], c = uLd[i + 2]; vec3 T = normalize(q * (b - a) + s * (c - b) + vec3(0.0, 1e-4, 0.0));
    vec3 A = normalize(cross(T, vec3(0.0, 0.0, 1.0)) + vec3(1e-4, 0.0, 0.0)), D = cross(A, T); p.xyz = q * q * a + 2.0 * q * s * b + s * s * c + A * position.x + D * position.z; n = A * n.x + T * n.y + D * n.z;
  } else if (bi == 24) {      // mond: u = opzij, v = boven → onder, z = laag (0 donker, 1 tanden, 2 tong).  uMd = (lach, open, breedte, tanden)
    float u = position.x, v = position.y, k = sqrt(max(0.0, 1.0 - u * u)), o = uMd.y, L = position.z, rnd = 0.55 * o * (1.0 - smoothstep(0.0, 0.05, uMd.x)), e = 0.0125 * (0.55 + 0.45 * k);
    float bo = uMd.x * u * u + rnd * k, on = bo - o * k * (1.0 + 0.25 * rnd / max(o, 0.01)), y, x = u * uMd.z;
    if (L < 0.5) { y = mix(bo + e, on - e, v); x *= 1.0 + 0.03 / uMd.z; } else if (L < 1.5) { y = mix(bo, mix(bo, on, uMd.w), v); x *= 0.93; } else { y = mix(on, on + o * k * 0.40, v); x = x * 0.62 + 0.012; }
    float f = ${(FA - 0.30).toFixed(3)} + x / 0.315, R = 0.356 + 0.008 * L; p.xyz = vec3(${KOP[0].toFixed(3)} + R * sin(f), 1.052 + y, R * cos(f)); n = vec3(0.0, 0.0, 1.0); p = uB[${B.hoofd}] * p;
  } else {      // ooglid: van de rand van het oog tot de lidlijn, met wimperlijn (z = 1).  uLid = (boven, scheef, onder, -)
    bool ver = bi == 26 || bi == 28, on = bi > 26; vec3 ec = ver ? ${v3(EV.p)} : ${v3(EN.p)}, er = ver ? ${v3(EV.r)} : ${v3(EN.r)}; vec4 l = ver ? uLid[1] : uLid[0];
    float u = position.x, v = position.y, k = sqrt(max(0.0, 1.0 - u * u)), y, h = on ? -1.0 + 2.0 * l.z + 0.30 * (1.0 - u * u) * l.z * 2.0 : 1.0 - 2.0 * l.x + l.y * (ver ? -u : u) + 0.16 * (1.0 - u * u);
    h = clamp(h, -k, k); y = on ? mix(-k, h, v) : mix(k, h, v); if (position.z > 0.5) y = h + (v - 0.5) * 0.15 * (0.35 + 0.65 * k); u *= 1.045; y *= 1.045;
    float z = 0.42 + 0.95 * sqrt(max(0.0, 1.0 - 0.8 * (u * u + y * y))) + 0.05 * position.z; vec3 q = vec3(u, y, z);
    p.xyz = ec + ${RZ} * u * er.x + vec3(0.0, y * er.y, 0.0) + ${VO} * z * er.z; n = normalize(${RZ} * u * 0.5 + vec3(0.0, 0.25 + y * 0.5, 0.0) + ${VO}); p = uB[${B.ogen}] * p; n = mat3(uB[${B.ogen}]) * n;
#ifdef HULL
    n = vec3(0.0);
#endif
  }
#ifdef HULL
  if (bi == 24) n = vec3(0.0);
#endif
  vec4 w = modelMatrix * p; vN = mat3(modelMatrix) * n; vC = color; vM = aMat;
#if STIJL > 0
  w.xyz = smeer(w.xyz, vN, (modelMatrix * vec4(0.0, 0.9, 0.0, 1.0)).xy, uSm * aMat.z); vW = w.xyz; vC = NAAR_INKT(vC); gl_Position = knalPos(w.xyz, vN, modelMatrix[3].xy, 0.0, uLw);
#else
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`;

// ---- het figuur ----  j = lijndikte (0..1); wordt na het bouwen in de schil gezet
const INKT = 0x1a0b38, WIT = 0xffffff, ROOM = 0xfff0d8, HUID = 0xffd0a8;
const _geo = new Map();
function bouw(k) {
  const id = JSON.stringify(k); if (_geo.has(id)) return _geo.get(id); const b = builder();
  // trui: peer met een hangende buik en een capuchon op de rug
  b.add(draai([[0.0, 0.215], [0.17, 0.225], [0.290, 0.315], [0.332, 0.455], [0.308, 0.60], [0.252, 0.745], [0.205, 0.88], [0.15, 0.95]], 26, 12, (x, y, z) => [x + 0.045 * Math.exp(-(((y - 0.42) / 0.2) ** 2)) - 0.01, y - 0.03 * sst(0, 0.3, x), z]), k.trui, { b: B.lijf, j: 1, g: 0.3 });
  b.add(bol([-0.235, 0.86, -0.06], [0.135, 0.115, 0.17], [14, 10], (x, y, z) => [x, y - 0.25 * (x + 0.235), z]), k.trui, { b: B.lijf, j: 0.8, g: 0.3 });
  b.add(ster(0.105, 0.05), k.ster, { b: B.lijf, p: [0.155, 0.555, 0.265], r: [-0.05, 0.42, 0], ro: 'YXZ', j: 0.32, g: 0.3, gl: 0.35 });
  // sjaal: dikke rol, en een staart van drie stukken met één streep
  b.add(vorm(new THREE.TorusGeometry(0.222, 0.082, 8, 22).rotateX(PI / 2), (x, y, z) => [x * 1.02 + 0.01, y * 0.92 + 0.900 + 0.05 * x + 0.05 * z + 0.012 * Math.sin(3 * Math.atan2(z, x)), z]), k.sjaal, { b: B.lijf, j: 0.8, g: 0.25 });
  b.add(bol([0.115, 0.862, 0.275], [0.075, 0.068, 0.06], [10, 8]), k.sjaal, { b: B.lijf, j: 0.6, g: 0.25 });
  const plat = (cz, d) => (x, y, z) => [x, y, cz + (z - cz) * d];
  b.add(buis([[0.105, 0.90, 0.27, 0.050], [0.118, 0.80, 0.29, 0.068], [0.12, 0.69, 0.30, 0.074]], 9, 3, plat(0.29, 0.5)), k.sjaal, { b: B.sj1, j: 0.75, g: 0.25 });
  b.add(buis([[0.12, 0.72, 0.30, 0.074], [0.12, 0.62, 0.31, 0.079], [0.12, 0.53, 0.32, 0.080]], 9, 3, plat(0.31, 0.5)), k.sjaal, { b: B.sj2, j: 0.75, g: 0.25 });
  b.add(buis([[0.12, 0.56, 0.318, 0.081], [0.12, 0.515, 0.32, 0.084], [0.12, 0.47, 0.322, 0.084]], 9, 2, plat(0.32, 0.55)), k.streep, { b: B.sj3, j: 0.75, g: 0.2 });
  b.add(buis([[0.12, 0.478, 0.32, 0.083], [0.12, 0.42, 0.322, 0.090], [0.12, 0.372, 0.325, 0.078], [0.12, 0.350, 0.325, 0.040]], 9, 2, plat(0.32, 0.5)), k.sjaal, { b: B.sj3, j: 0.75, g: 0.25 });
  // hoofd: boon met een volle wang, geen losse sproetjes of lijntjes
  b.add(draai([[0.0, 0.85], [0.17, 0.865], [0.285, 0.94], [0.328, 1.055], [0.312, 1.18], [0.272, 1.32], [0.250, 1.46], [0.235, 1.68]], 28, 12, (x, y, z) => { const w = Math.exp(-(((y - 1.04) / 0.12) ** 2)); return [KOP[0] + x * (1 + 0.05 * w) + 0.012 * w, y, z * (1 + 0.04 * w)]; }), k.huid, { b: B.hoofd, j: 0.95, g: 0.25 });
  { const p = gz(-0.255, 1.120, 0.215); b.add(bol([0, 0, 0], [0.058, 0.040, 0.018], [12, 8]), 0xff8a6a, { b: B.hoofd, p, r: [0, FA - 0.85, 0.1], j: 0, gl: 0.7 }); }   // blos, alleen de kant die je ziet
  // neus: grote peer, hangt een beetje
  { const n = k.neus; b.add(bol([0, 0, 0], [1, 1, 1], [16, 11], (x, y, z) => { const v = z; return [x * 0.118 * n * (1 + 0.10 * v), (y * 0.106 - 0.018 * v * v) * n, 0.02 + z * 0.140 * n]; }), k.huid2, { b: B.neus, p: gz(0, 1.225, 0.385), r: [0, FA, 0], j: 0.36, g: 0.9 });
    for (const [u, y] of [[-0.052, 0.035], [-0.012, 0.062], [0.02, 0.022]]) b.add(bol([0, 0, 0], [0.013, 0.011, 0.006], [6, 4]), 0xc89060, { b: B.neus, p: gz(u * n, 1.225 + y * n, 0.385 + (0.155 - Math.abs(u) * 0.55 - y * 0.42) * n + 0.012), r: [-0.3, FA + u * 4, 0], j: 0, gl: 0.6 }); }
  // ogen: groot, met gekleurde iris (links groen, rechts blauw: zo heeft de maker hem gemaakt)
  for (const [e, iris] of [[EN, k.irisN], [EV, k.irisV]]) {
    b.add(bol([0, 0, 0], e.r, [18, 10]), WIT, { b: B.ogen, p: e.p, r: [0, FA, 0], j: 0.52, gl: 0.42, g: 0 });
    const sc = e === EV ? 0.9 : 1, op = (u, y, d) => [e.p[0] + SI * d + CO * u, e.p[1] + y, e.p[2] + CO * d - SI * u], ui = e === EV ? -0.016 : 0.022;
    b.add(sph(14, 7), iris, { b: B.pup, p: op(ui, -0.005, 0.082), r: [0, FA, 0], s: [0.092 * sc, 0.108 * sc, 0.055], j: 0, gl: 0.7, g: 0 });
    b.add(sph(12, 7), INKT, { b: B.pup, p: op(ui + 0.004, -0.005, 0.098), r: [0, FA, 0], s: [0.060 * sc, 0.076 * sc, 0.050], j: 0, gl: 0.7, g: 0 });
    b.add(sph(8, 6), WIT, { b: B.pup, p: op(ui - 0.022 * sc, 0.040 * sc, 0.142), r: [0, FA, 0], s: [0.025 * sc, 0.028 * sc, 0.014], j: 0, gl: 1, g: 0 });
  }
  // wenkbrauwen: één dikke penseelstreek elk, de verre iets hoger
  const br = (u0, u1, y, h, d) => [[...gz(u0, y - 0.030, d - 0.02), 0.016], [...gz(lerp(u0, u1, 0.35), y + h, d + 0.02), 0.036], [...gz(lerp(u0, u1, 0.72), y + h * 0.9, d + 0.02), 0.034], [...gz(u1, y - 0.004, d), 0.014]];
  b.add(buis(br(-0.285, -0.035, 1.535, 0.030, 0.29), 7, 3), k.brauw, { b: B.brN, j: 0.42, g: 0.2 }); b.add(buis(br(0.270, 0.055, 1.532, 0.032, 0.27), 7, 3), k.brauw, { b: B.brV, j: 0.42, g: 0.2 });
  // hoed: rood boven, crème onder (losse schaal met een scherpe kleurgrens), zes stippen
  const boven = HOED.slice(0, 7), onder = HOED.slice(6);
  b.add(draai(boven, 38, 12, hoedVorm, true), k.hoed, { b: B.hoed, j: 1, g: 0.75 }); b.add(draai(onder, 38, 3, hoedVorm, true), ROOM, { b: B.hoed, j: 0, g: 0 });
  { const L = new THREE.SplineCurve(boven.map((p) => new THREE.Vector2(...p))), n = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), Z = new THREE.Vector3(0, 0, 1);
    for (const [a, u, r, s] of [[1.62, 0.46, 0.118, 1.15], [2.62, 0.55, 0.092, 1.2], [0.72, 0.56, 0.088, 1.1], [2.35, 0.23, 0.066, 1.2], [0.55, 0.28, 0.058, 1.3], [1.12, 0.755, 0.050, 1.4], [2.02, 0.77, 0.056, 1.4]]) {
      const at = (da, du) => { const c = L.getPoint(u + du); return new THREE.Vector3(...hoedVorm(Math.cos(a + da) * c.x, c.y, Math.sin(a + da) * c.x)); }, p = at(0, 0); n.subVectors(at(0.05, 0), at(-0.05, 0)); t.subVectors(at(0, 0.02), at(0, -0.02)); n.cross(t).normalize(); if (n.dot(p.clone().sub(new THREE.Vector3(0, 1.5, 0))) < 0) n.negate();
      e.setFromQuaternion(q.setFromUnitVectors(Z, n)); b.add(bol([0, 0, 0], [r * s, r, 0.022], [14, 5], (x, y, z, ux, uy) => [x * (1 + 0.10 * Math.sin(3 * Math.atan2(uy, ux) + a * 5)), y, z]), WIT, { b: B.hoed, p: [p.x, p.y, p.z], r: [e.x, e.y, e.z], j: 0.16, gl: 0.12, g: 0 });
    } }
  { const s = []; for (let i = 0; i <= 14; i++) { const u = i / 14, a = u * TAU * 2.1; s.push([-0.02 + Math.cos(a) * 0.040 * (1 - u * 0.4) + 0.03 * u, 1.950 + u * 0.20, Math.sin(a) * 0.040 + 0.0, 0.021]); } b.add(buis(s, 6, 1), k.veer, { b: B.ant, j: 0.56, g: 0.2 }); b.add(bol([0.012, 2.215, 0], [0.072, 0.080, 0.072], [14, 10]), k.lamp, { b: B.ant, j: 0.6, gl: 0.5, g: 0.9 }); }
  // wanten: manchet als één zachte ring, wijzend naar +x vanaf de pols
  for (const [q, kl, c, ver] of [[B.hN, k.wantN, HN, 0], [B.hV, k.wantV, HV, 1]]) {
    const g = 1.12; b.add(bol([0, 0, 0], [1, 1, 1], [16, 11], (x, y, z) => { const p = 0.80 + 0.20 * sst(-0.9, 0.1, x) - 0.05 * x; return [0.150 * g + x * 0.165 * g + c[0], (0.004 - 0.018 * x + y * 0.130 * p) * g + c[1], z * 0.108 * p * g + c[2]]; }), kl, { b: q, j: 0.9, g: 0.5 });
    b.add(buis([[0.055, 0.05, 0.02, 0.042], [0.085, 0.125, 0.03, 0.050], [0.135, 0.158, 0.03, 0.040]].map((p) => p.map((w) => w * g)), 9, 3, (x, y, z) => [x + c[0], y + c[1], (ver ? -z : z) + c[2]]), kl, { b: q, j: 0.7, g: 0.4 });
    b.add(vorm(new THREE.TorusGeometry(0.072, 0.050, 7, 14).rotateY(PI / 2), (x, y, z) => [x * 0.95 + c[0] + 0.012, y * (1 + 0.05 * Math.sin(z * 40)) + c[1], z + c[2]]), ROOM, { b: q, j: 0.75, g: 0.1 });
  }
  // laarzen: schacht, ronde neus, hak en dikke crème zool
  for (const [q, kl, c] of [[B.vN, k.laarsN, VN], [B.vV, k.laarsV, VV]]) {
    b.add(buis([[-0.012, 0.03, 0, 0.088], [-0.018, -0.045, 0, 0.100], [0.030, -0.088, 0, 0.108], [0.120, -0.094, 0, 0.112], [0.200, -0.094, 0, 0.100], [0.255, -0.104, 0, 0.066], [0.272, -0.110, 0, 0.022]], 12, 2, (x, y, z) => [x + c[0], Math.max(y, -0.165) + c[1], z * 0.98 + c[2]]), kl, { b: q, j: 0.95, g: 0.8 });
    b.add(bol([0, 0, 0], [1, 1, 1], [16, 7], (x, y, z) => { const hol = Math.exp(-(((x + 0.18) / 0.22) ** 2)) * 0.022 * (y < 0 ? 1 : 0); return [0.085 + x * 0.205 + c[0], -0.178 + clamp(y * 1.6, -1, 1) * 0.033 + hol + c[1], z * 0.118 * (1 - 0.12 * hol * 40) + c[2]]; }), ROOM, { b: q, j: 0.75, g: 0.1 });
    b.add(vorm(new THREE.TorusGeometry(0.082, 0.050, 7, 14).rotateX(PI / 2), (x, y, z) => [x + c[0] - 0.012, y * 0.95 + c[1] + 0.035 + 0.02 * x, z + c[2]]), ROOM, { b: q, j: 0.75, g: 0.1 });
  }
  // armen en benen (rechte kokers; de shader legt ze op hun plek)
  const lid = (r0, rm, r1) => vorm(new THREE.CylinderGeometry(1, 1, 1, 10, 8, true), (x, y, z) => { const s = y + 0.5, r = s < 0.5 ? lerp(r0, rm, s * 2) : lerp(rm, r1, s * 2 - 1); return [x * r, s, z * r]; });
  for (const q of [ARM_N, ARM_V]) b.add(lid(0.104, 0.092, 0.078), k.trui, { b: q, j: 0.85, g: 0.2 }); for (const q of [BEEN_N, BEEN_V]) b.add(lid(0.125, 0.104, 0.090), k.broek, { b: q, j: 0.85, g: 0.2 });
  // mond en oogleden (platte vlakjes met u, v)
  const vlak = (nu, nv, z) => { const p = [], n = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(-Math.cos(i / nu * PI), j / nv, z); n.push(0, 0, 1); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; ix.push(a, a + 1, c, c, a + 1, c + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); return g; };
  b.add(vlak(18, 1, 0), INKT, { b: MOND, j: 0, gl: 1, g: 0 }); b.add(vlak(14, 1, 1), WIT, { b: MOND, j: 0, gl: 1, g: 0 }); b.add(vlak(12, 1, 2), 0xff4b4b, { b: MOND, j: 0, gl: 1, g: 0 });
  for (const q of [LID_N, LID_V, OND_N, OND_V]) { b.add(vlak(14, 3, 0), k.huid, { b: q, j: 0, gl: 0, g: 0 }); b.add(vlak(14, 1, 1), INKT, { b: q, j: 0, gl: 1, g: 0 }); }
  const g = b.build(), M = g.attributes.aMat.array, A = g.attributes.aO.array;
  for (let i = 0; i < M.length; i += 3) { const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1, d = Math.max(0.001, M[i + 2]); A[i] *= d / l; A[i + 1] *= d / l; A[i + 2] *= d / l; M[i + 2] = d >= 0.8 ? 1 : 0; }
  g.userData.n = g.index.count / 3; _geo.set(id, g); return g;
}
const SNUF = { huid: HUID, huid2: HUID, hoed: 0xff4b4b, trui: 0x1f8a80, sjaal: 0xffcf2e, streep: 0x7a3cf0, ster: 0xffcf2e, broek: 0x4a2a6e, brauw: 0x8a4a28, irisN: 0x3fb060, irisV: 0x4a90ff, wantN: 0xff9226, wantV: 0xff5cae, laarsN: 0x4a90ff, laarsV: 0xffcf2e, veer: 0x3fb060, lamp: 0xffcf2e, neus: 1 };
const PIP = { ...SNUF, hoed: 0x7a3cf0, trui: 0xff9226, sjaal: 0x25e6d2, streep: 0xffffff, brauw: 0x7a3cf0, broek: 0x5a6480, wantN: 0xff5cae, wantV: 0x25e6d2, neus: 0.74 };

// =====================================================================================================================
// HOUDINGEN — elke functie zet een tekening neer; wat niet genoemd wordt staat in rust
// =====================================================================================================================
let n_ = 0; const I = {}; for (const k of ['hnx', 'hny', 'hnr', 'hvx', 'hvy', 'hvr', 'vnx', 'vny', 'vnr', 'vvx', 'vvy', 'vvr', 'lijf', 'dx', 'dy', 'kop', 'kopx', 'kopy', 'hoed', 'hoedy', 'lid', 'scheef', 'onder', 'knip', 'brauw', 'brhoek', 'oog', 'px', 'py', 'lach', 'open', 'breed', 'tand', 'tilt', 'sq', 'laars', 'want', 'hnz', 'knie', 'elb']) I[k] = n_++;
const NP = n_;
const hand = (o, nx, ny, nr, vx, vy, vr) => { o[I.hnx] = nx; o[I.hny] = ny; o[I.hnr] = nr; o[I.hvx] = vx; o[I.hvy] = vy; o[I.hvr] = vr; };
const voet = (o, nx, ny, nr, vx, vy, vr) => { o[I.vnx] = nx; o[I.vny] = ny; o[I.vnr] = nr; o[I.vvx] = vx; o[I.vvy] = vy; o[I.vvr] = vr; };
const lijf = (o, l, dx, dy, kop, kx = 0, ky = 0) => { o[I.lijf] = l; o[I.dx] = dx; o[I.dy] = dy; o[I.kop] = kop; o[I.kopx] = kx; o[I.kopy] = ky; };
const oog = (o, lid, scheef, onder, brauw, hoek, px = 0, py = 0, maat = 1) => { o[I.lid] = lid; o[I.scheef] = scheef; o[I.onder] = onder; o[I.brauw] = brauw; o[I.brhoek] = hoek; o[I.px] = px; o[I.py] = py; o[I.oog] = maat; };
const mond = (o, lach, open, breed, tand) => { o[I.lach] = lach; o[I.open] = open; o[I.breed] = breed; o[I.tand] = tand; };
const PLEZIER = (o) => { oog(o, 0.10, 0.05, 0.10, 0.030, -0.05, 0.02, 0.01); mond(o, 0.075, 0.115, 0.165, 0.38); };
const KRACHT = (o) => { oog(o, 0.17, -0.10, 0.18, -0.004, 0.16, 0.03, 0); mond(o, 0.045, 0.062, 0.150, 1); };
const SCHRIK = (o) => { oog(o, 0, 0, 0, 0.070, -0.32, 0.02, 0.01, 1.16); mond(o, 0, 0.100, 0.066, 0); };
const TROTS = (o) => { oog(o, 0.13, -0.02, 0.14, 0.022, -0.04, 0.025, 0.01); mond(o, 0.080, 0.045, 0.155, 1); };
export const POSES = {
  klaar(o, k, t) {      // trots en ongeduldig: hand in de zij, vuist vooruit, om de zoveel tellen een veerkrachtig sprongetje
    const c = fr(t / 2.6), a = sst(0.60, 0.70, c) * (1 - sst(0.70, 0.76, c)), j = c > 0.72 && c < 0.88 ? Math.sin((c - 0.72) / 0.16 * PI) : 0, w = Math.sin(t * 3.4);
    hand(o, -0.34, 0.50 + 0.01 * w + 0.05 * j, -0.75, 0.55, 0.88 + 0.02 * w + 0.16 * j, 1.05); voet(o, -0.17, 0.21 + 0.10 * j, -0.25 * j, 0.19, 0.21 + 0.12 * j, -0.3 * j);
    lijf(o, -0.06 + 0.05 * j, 0, 0.012 * w - 0.05 * a + 0.13 * j, 0.05 + 0.03 * w); if (c < 0.55) TROTS(o); else PLEZIER(o); o[I.sq] = 1 - 0.07 * a + 0.05 * j; o[I.elb] = 0.6;
  },
  gespannen(o, k, t, c) {      // diep in de kelk: armen ver naar achteren, blik vast op het doel, tanden op elkaar
    const p = c.pull, tr = Math.sin(t * 95) * 0.012 * p; hand(o, lerp(-0.30, -0.56, p), lerp(0.55, 0.66, p) + tr, 2.85, lerp(-0.10, -0.42, p), lerp(0.60, 0.86, p) - tr, 2.6); voet(o, -0.20, 0.21, 0, 0.23, 0.21, 0);
    lijf(o, -0.36 * p, -0.05 * p + tr, -0.04 * p, 0.34 * p, 0.03 * p, -0.03 * p); KRACHT(o); o[I.py] = 0.02 * p; o[I.sq] = 1 - 0.20 * p + tr; o[I.hoed] = 0.10 * p;
  },
  vlieg(o, k, t, c) {      // één lijn van vuist tot laars: vuist vooruit, borst open, benen lang erachteraan
    const a = Math.atan2(c.vy, Math.max(8, c.vx)), f = Math.sin(t * 21), v = clamp(c.speed / 75, 0, 1), val = clamp(-c.vy / 26, 0, 1);
    hand(o, -0.44, 0.50 + 0.02 * f, 3.75, 0.40, 1.46 + 0.012 * f, 1.30); voet(o, -0.24, 0.06 + 0.035 * f, -1.15, 0.02, -0.02 - 0.035 * f, -1.35);
    lijf(o, 0.10, 0, 0, 0.74 - 0.12 * val, 0.03, 0); if (val > 0.55) { oog(o, 0.12, -0.06, 0.12, 0.012, 0.08, 0.03, -0.02); mond(o, 0.06, 0.05, 0.150, 1); } else PLEZIER(o);
    o[I.tilt] = clamp(a * 0.9, -0.95, 0.95) - 1.10; o[I.sq] = 1 + v * 0.14; o[I.hoed] = 0.10 + 0.05 * f * v; o[I.elb] = 0.5; o[I.want] = 1.10;
  },
  stuiter(o, k, t) {      // strak opgetrokken salto, dan meteen weer lang
    const e = 1 - (1 - clamp(k / 0.30, 0, 1)) ** 2, h = 1 - sst(0.20, 0.31, k); hand(o, 0.26, 0.50, 0.3, 0.42, 0.66, 0.6); voet(o, 0.16, 0.34, 0.5, 0.30, 0.38, 0.6);
    lijf(o, -0.26 * h, 0, 0, 0.10, 0, -0.05); PLEZIER(o); o[I.lid] = 0; o[I.oog] = 1.05; o[I.tilt] = -(TAU + 1.10) * e; o[I.sq] = 1 + 0.26 * Math.exp(-k * 16);
  },
  duik(o, k, t) {      // DASH: laarzen samen vooruit naar beneden, één vuist hoog, andere hand houdt de hoed vast
    const f = Math.sin(t * 70) * 0.012; hand(o, -0.56, 1.24 + f, 2.05, 0.62, 1.16, 1.60); voet(o, 0.02, 0.02 + f, -0.35, 0.16, -0.02 - f, -0.30);
    lijf(o, 0.08, 0, 0, -0.16, 0.01, 0); KRACHT(o); o[I.oog] = 1.04; o[I.px] = 0.03; o[I.py] = -0.035; o[I.hoedy] = 0.07; o[I.hoed] = -0.05; o[I.tilt] = 0.42; o[I.laars] = 0.32; o[I.elb] = -0.7;
  },
  inslag(o, k, t) {      // heldenlanding: even helemaal plat, dan lage hurk met vuist op de grond, arm hoog achter zich
    const s = k < 0.04 ? 0.50 : 0.84 + 0.28 * Math.exp(-(k - 0.04) * 26) * Math.sin((k - 0.04) * 42), op = sst(0.10, 0.26, k); hand(o, 0.36, 0.26, -1.35, -0.50, 1.02, 2.35); voet(o, -0.36, 0.21, -0.10, 0.30, 0.21, 0);
    lijf(o, -0.34, -0.03, -0.10, lerp(-0.12, 0.34, op), 0.02, -0.05); if (op < 0.4) { oog(o, 0.88, 0, 0.12, -0.05, 0.12); mond(o, 0.02, 0.055, 0.150, 1); } else KRACHT(o); o[I.sq] = s; o[I.laars] = 0.15; o[I.hoed] = -0.12 * (1 - op);
  },
  vuurvogelhang(o, k, t) {      // bungelt aan twee handen, benen slingeren na
    const s = Math.sin(t * 4), f = Math.sin(t * 4 - 0.9); hand(o, -0.52, 1.80, 1.20, 0.30, 1.98, 1.70); voet(o, -0.24 - 0.12 * f, 0.20 + 0.04 * s, -0.75, 0.00 - 0.16 * f, 0.13 - 0.03 * s, -0.55);
    lijf(o, 0.05 * f, 0, 0.14, 0.24, 0.02, 0); PLEZIER(o); o[I.tilt] = -0.34 - 0.10 * s; o[I.py] = 0.02; o[I.sq] = 1.06; o[I.elb] = 0.3; o[I.hoed] = 0.12;
  },
  slak(o, k, t) {      // cowboy: benen om het rijdier, één hand aan de teugel, andere hoog in de lucht, hoofd in de nek
    const f = Math.sin(t * 9), g = Math.sin(t * 9 - 0.8); hand(o, 0.36, 0.56 + 0.02 * f, -0.15, -0.82, 1.02 + 0.08 * g, 2.45 + 0.22 * g); voet(o, 0.30, 0.17, 0.12, 0.40, 0.24, 0.15);
    lijf(o, 0.12 + 0.03 * f, -0.04, -0.05 + 0.022 * f, 0.12 - 0.05 * g, 0, 0.01 * f); PLEZIER(o); mond(o, 0.085, 0.145 + 0.02 * f, 0.170, 0.32); o[I.onder] = 0.20; o[I.tilt] = -0.10; o[I.hoed] = 0.06 * g + 0.05;
  },
  bubbel(o, k, t) {      // sprint op de plaats
    const f = Math.sin(t * 24), g = Math.cos(t * 24); hand(o, -0.10 - 0.34 * f, 0.62 + 0.10 * Math.abs(f), 0.4, 0.12 + 0.34 * f, 0.66 + 0.10 * Math.abs(f), 0.6); voet(o, 0.32 * f, 0.21 + 0.20 * Math.max(0, g), -0.6 * Math.max(0, g), -0.32 * f, 0.21 + 0.20 * Math.max(0, -g), -0.6 * Math.max(0, -g)); lijf(o, -0.20, 0, 0.05 * Math.abs(f), 0.14); PLEZIER(o);
  },
  moe(o, k, t) {      // op één knie, vuist op de grond, hijgen met de tong bijna buiten; toch tevreden
    const b = Math.sin(t * 7), w = sst(0, 0.12, k); hand(o, 0.35, 0.27, -1.35, 0.22, 0.50, -0.5); voet(o, -0.38, 0.23, -0.55, 0.26, 0.21, 0); lijf(o, (-0.36 + 0.035 * b) * w, 0, -0.11 * w, 0.24 + 0.05 * b, 0.01, -0.02);
    oog(o, 0.40, 0.20, 0.05, 0.045, -0.34, 0.01, -0.03); mond(o, 0.045, 0.085 + 0.045 * b, 0.115, 0.22); o[I.sq] = 1 + 0.025 * b; o[I.hoed] = -0.10;
  },
  geprikt(o, k, t) {      // au! alles wijd, ogen als schoteltjes, ronde mond
    const f = Math.sin(t * 31), g = Math.cos(t * 27); hand(o, -0.56, 1.10 + 0.13 * f, 2.35 + 0.2 * g, 0.62, 1.16 - 0.13 * g, 0.80 - 0.2 * f); voet(o, 0.34, 0.36 + 0.06 * g, 0.65, 0.50, 0.44 - 0.06 * g, 0.75);
    lijf(o, 0.14, -0.03, 0.02, 0.08 + 0.05 * f, 0, 0.03); SCHRIK(o); o[I.hoedy] = 0.06 + 0.025 * f; o[I.hoed] = 0.10 * g; o[I.sq] = 1.02 + 0.03 * f; o[I.elb] = 0.7; o[I.want] = 1.08;
  },
  bal(o, k, t, c) {      // opgerold: knieën hoog, armen eromheen, hoed over de oren, ogen dicht
    hand(o, 0.20, 0.42, -0.05, 0.34, 0.54, -0.2); voet(o, 0.14, 0.36, 0.45, 0.30, 0.42, 0.5); lijf(o, -0.42, -0.10, 0.04, -0.16, -0.02, -0.17); oog(o, 0.95, 0, 0.20, -0.055, 0.16); mond(o, 0.05, 0.02, 0.120, 1); o[I.hoedy] = -0.10; o[I.sq] = 0.90; o[I.tilt] = c.rol || 0;
  },
  juich(o, k, t) {      // aanloop in de knieën, dan hoog met de vuist; ogen lachen dicht
    const c = fr(t * 1.45), a = c < 0.30 ? Math.sin(c / 0.30 * PI) : 0, h = c >= 0.30 ? Math.sin((c - 0.30) / 0.70 * PI) : 0; hand(o, -0.54 - 0.06 * h, 0.74 + 0.62 * h - 0.12 * a, 2.5 - 0.5 * h, 0.70, 1.06 + 0.26 * h - 0.22 * a, 0.95 + 0.12 * h);
    voet(o, -0.20 - 0.05 * h, 0.21 + 0.14 * h, -0.75 * h, 0.20, 0.21 + 0.22 * h, -0.30 * h); lijf(o, 0.10 * h - 0.10 * a, 0, 0.19 * h - 0.10 * a, 0.14 * h - 0.05 * a, 0, 0.02 * h);
    oog(o, 0.16, 0, 0.30 + 0.08 * h, 0.045, -0.12); mond(o, 0.090, 0.12 + 0.05 * h, 0.175, 0.30); o[I.sq] = 1 - 0.13 * a + 0.05 * h; o[I.elb] = 0.6; o[I.want] = 1.06;
  },
};
const FAST = { duik: 75, inslag: 90, stuiter: 60, vlieg: 30, gespannen: 40, klaar: 22, juich: 30 };
const wikkel = (a) => { a %= TAU; return a > PI ? a - TAU : a < -PI ? a + TAU : a; };
const cl = (v, a) => (v < -a ? -a : v > a ? a : v);

// knipselrand: alleen delen die aan de omtrek kunnen liggen (geen ogen, ster of wenkbrauwen)
function randGeo(g) {
  if (g.userData.rand) return g.userData.rand; const A = g.attributes.aO.array, J = g.index.array, out = []; for (let i = 0; i < J.length; i += 3) { const a = J[i] * 3, l = Math.hypot(A[a], A[a + 1], A[a + 2]); if (l > 0.545 || Math.abs(l - 0.36) < 0.01) out.push(J[i], J[i + 1], J[i + 2]); }
  const h = new THREE.BufferGeometry(); for (const k in g.attributes) if (k !== 'normal') h.setAttribute(k, g.attributes[k]); h.setIndex(out); return (g.userData.rand = h);
}
export function makeHero(naam, kleur, scale) {
  const geo = bouw(kleur), uSm = { value: new THREE.Vector2() }, LD = Array.from({ length: 12 }, () => new THREE.Vector3()), MD = new THREE.Vector4(), LID = [new THREE.Vector4(), new THREE.Vector4()];
  const rig = new Rig(geo, NODES, { lw: 0.92, vs: VS, uniforms: { uSm, uLd: { value: LD }, uMd: { value: MD }, uLid: { value: LID } } }), N = rig.n;
  const rand = regHull(new THREE.Mesh(randGeo(geo), randMat(rig.mat))); rand.renderOrder = 2; rig.mesh.add(rand);      // papieren knipselrand
  const root = new THREE.Group(), dirG = new THREE.Group(), strG = new THREE.Group(), tilt = new THREE.Group(), inner = new THREE.Group(), C = C0 * scale;
  root.name = naam; root.add(dirG); dirG.add(strG); strG.add(tilt); tilt.add(inner); inner.add(rig.root); rig.root.scale.setScalar(scale); dirG.position.y = C; inner.position.y = -C;
  const cur = new Float32Array(NP), tgt = new Float32Array(NP), ctx = { vx: 0, vy: 0, pull: 0, speed: 0, rol: 0 };
  let action = 'klaar', k = 0, spr = 0, sprV = 0, first = true, blinkT = 2, blink = 0, fi0 = 0, px = 0, py = 0, pvx = 0, pvy = 0, los = 2, wr = 0;
  const ve = { hoed: [0, 0], hy: [0, 0], ant: [0, 0], neus: [0, 0], s1: [0, 0], s2: [0, 0], s3: [0, 0] };      // naijlen: [stand, snelheid]
  const veer = (q, doel, kr, d, f, dt) => { q[1] += ((doel - q[0]) * kr - q[1] * d + f) * dt; q[0] += q[1] * dt; return q[0]; };
  const _v = new THREE.Vector3(), Lx = (x, y, a, hx, hy) => hx + (x - hx) * Math.cos(a) - (y - hy) * Math.sin(a), Ly = (x, y, a, hx, hy) => hy + (x - hx) * Math.sin(a) + (y - hy) * Math.cos(a);
  function ledemaat(i, ax, ay, az, cx, cy, cz, L, zij, zb) { const dx = cx - ax, dy = cy - ay, d = Math.hypot(dx, dy) || 1e-3, b = Math.sqrt(Math.max(0, L * L - d * d)) * 0.62 * zij; LD[i].set(ax, ay, az); LD[i + 1].set((ax + cx) / 2 - dy / d * b, (ay + cy) / 2 + dx / d * b, (az + cz) / 2 + zb); LD[i + 2].set(cx, cy, cz); }
  const self = {
    root, rig, scale, center: C0, get action() { return action; }, get time() { return k; },
    setAction(n, extra) { if (!POSES[n]) n = 'vlieg'; if (n === action && n !== 'stuiter' && n !== 'inslag') return; if (action === 'stuiter' || n === 'stuiter' || action === 'bal') cur[I.tilt] = cur[I.tilt] % TAU; if (cur[I.tilt] < -PI * 1.2) cur[I.tilt] += TAU; action = n; k = 0; if (n === 'moe') sprV -= 6; if (n === 'duik') sprV += 9; if (n === 'vlieg' && extra?.launch) sprV += 16; if (n === 'inslag' || n === 'geprikt') ve.hoed[1] += n === 'inslag' ? -7 : 8; },
    bump(v) { sprV += v; }, flash: (v) => rig.flash(v),
    anchor(n, out) { const q = N[{ nose: 'neus', handL: 'hN', handR: 'hV', head: 'hoofd' }[n] || 'lijf']; return rig.mesh.localToWorld(out.set(...q.piv).applyMatrix4(q.out)); },
    update(dt, t, o) { let q = Math.min(dt, 0.5); do { const h = Math.min(q, 0.034); q -= h; self.step(h, t - q, o); } while (q > 1e-4); },
    step(dt, t, o) {
      const stil = dt < 1e-4; dt = Math.max(dt, 1e-4); k += dt; if (o) { if (o.vx !== undefined) ctx.vx = o.vx; if (o.vy !== undefined) ctx.vy = o.vy; if (o.pull !== undefined) ctx.pull = o.pull; ctx.rol = o.rol || 0; } ctx.speed = Math.hypot(ctx.vx, ctx.vy);
      if (action === 'stuiter' && k > 0.31) { cur[I.tilt] += TAU; action = 'vlieg'; }
      tgt.fill(0); tgt[I.sq] = tgt[I.oog] = tgt[I.elb] = tgt[I.want] = 1; POSES[action](tgt, k, t, ctx);
      const r = first ? 1 : 1 - Math.exp(-(FAST[action] || 28) * dt); first = false; for (let i = 0; i < NP; i++) cur[i] += (tgt[i] - cur[i]) * r;
      if (action === 'inslag' || action === 'stuiter') cur[I.sq] = tgt[I.sq]; if (action === 'stuiter' || action === 'bal') cur[I.tilt] = tgt[I.tilt];
      const c = cur;
      sprV += (-spr * 900 - sprV * 38) * dt; spr = clamp(spr + sprV * dt, -0.45, 0.6);
      // rek langs de vliegrichting (in de lucht) of recht omhoog (op de grond)
      const air = action === 'vlieg' || action === 'duik', a = action === 'duik' ? -PI / 2 + 0.2 : air && ctx.speed > 3 ? Math.atan2(ctx.vy, ctx.vx) : PI / 2, s = clamp((air ? (action === 'duik' ? 1.14 : 1) + (c[I.sq] - 1) : c[I.sq]) + spr, 0.3, 1.8), q = 1 / Math.sqrt(s);
      dirG.rotation.z = a; strG.scale.set(s, Math.min(q, 1.7), Math.min(q, 1.7)); tilt.rotation.z = -a + c[I.tilt];
      dirG.position.y = C * (air || action === 'stuiter' || action === 'bal' || action === 'vuurvogelhang' || action === 'bubbel' ? 1 / scale : s);      // op de grond: voeten blijven staan
      if (ST.n) { const sp2 = ctx.speed; let x = 0, y = 0; if (action === 'duik') y = k < 0.03 ? 0.2 : 0.24; else if (action === 'inslag' && k < 0.05) y = 0.6; else if ((action === 'vlieg' || action === 'stuiter') && sp2 > 26) { const q = clamp((sp2 - 40) / 60, 0, 1) * 0.28 + (k < 0.08 ? 1.3 : 0); x = -ctx.vx / sp2 * q; y = -ctx.vy / sp2 * q; } uSm.value.set(x, y); }      // uitgerekte tekening bij snelheid

      // --- naijlen: hoed, antenne, neus en sjaal reageren op de beweging van het hoofd ---
      const fi = root.rotation.z + c[I.tilt] + c[I.lijf], hx = root.position.x - Math.sin(fi) * 1.3 * scale, hy = root.position.y + Math.cos(fi) * 1.3 * scale + c[I.dy];
      let nvx = stil ? pvx : (hx - px) / dt, nvy = stil ? pvy : (hy - py) / dt, wv = stil ? 0 : wikkel(fi - fi0) / dt; px = hx; py = hy; fi0 = fi; if (Math.abs(nvx) + Math.abs(nvy) > 160 || nvx !== nvx) { nvx = nvy = 0; los = 2; } if (los > 0) { los--; pvx = nvx; pvy = nvy; wv = 0; }
      const awx = cl((nvx - pvx) / dt, 260), awy = cl((nvy - pvy) / dt, 260), cf = Math.cos(fi), sf = Math.sin(fi), ax = awx * cf + awy * sf, ay = -awx * sf + awy * cf; pvx = nvx; pvy = nvy; wr = damp(wr, cl(wv, 16), 18, dt);
      const hd = veer(ve.hoed, 0, 190, 13, ax * 0.10 - wr * 3.0, dt), hyv = veer(ve.hy, 0, 260, 15, -ay * 0.045, dt), an = veer(ve.ant, -hd * 0.6, 95, 5.5, ax * 0.35 - wr * 9, dt), ne = veer(ve.neus, 0, 300, 13, -ay * 0.12, dt);
      // sjaal: waait tegen de vliegrichting in, hangt anders gewoon naar beneden
      const lucht = action !== 'klaar' && action !== 'moe' && action !== 'juich' && action !== 'gespannen' && action !== 'inslag', wind = lucht ? sst(5, 22, ctx.speed) : 0, wh = wind > 0.02 ? Math.atan2(-ctx.vy * wind - 10 * (1 - wind), -ctx.vx * wind) : -PI / 2, gl = Math.sin(t * 15) * 0.16 * wind + Math.sin(t * 2.3) * 0.04;
      const sd = clamp(wikkel(wh + PI / 2 - fi), -2.5, 1.5), s1 = veer(ve.s1, sd * 0.88 + gl, 130, 12, 0, dt), s2 = veer(ve.s2, sd * 0.16 + Math.sin(t * 15 - 1.1) * 0.24 * wind, 100, 9, (ve.s1[1]) * -4, dt), s3 = veer(ve.s3, sd * 0.06 + Math.sin(t * 15 - 2.2) * 0.32 * wind, 90, 8, (ve.s2[1]) * -4, dt);

      // --- lijf en hoofd ---
      const l = c[I.lijf], adem = 1 + 0.014 * Math.sin(t * 3.4); N.lijf.x = c[I.dx]; N.lijf.y = c[I.dy]; N.lijf.rz = l; N.lijf.sx = N.lijf.sz = adem; N.sj1.x = -0.27 * wind; N.sj1.y = -0.02 * wind; N.sj1.sy = 1 + 0.22 * wind; N.sj1.rz = cl(s1, 2.6); N.sj2.rz = cl(s2, 1.1); N.sj3.rz = cl(s3, 1.1);
      N.hoofd.x = c[I.kopx]; N.hoofd.y = c[I.kopy]; N.hoofd.rz = c[I.kop]; const hs = 1 + cl(hyv, 0.16) * 0.7; N.hoed.y = c[I.hoedy] + cl(hyv, 0.16) * 0.35; N.hoed.rz = c[I.hoed] + cl(hd, 0.30); N.hoed.sy = hs; N.hoed.sx = N.hoed.sz = 1 / Math.sqrt(hs);
      N.ant.rz = cl(an, 1.0) - 0.10; N.neus.y = cl(ne, 0.05); N.neus.sy = 1 + cl(ne, 0.05) * 2.2; N.neus.sx = 1 - cl(ne, 0.05) * 1.4;
      // --- gezicht ---
      blinkT -= dt; if (blinkT <= 0) { blink = 0.15; blinkT = 1.8 + Math.random() * 2.8; } blink = Math.max(0, blink - dt); const kn = blink > 0 ? Math.sin(blink / 0.15 * PI) : 0;
      for (let i = 0; i < 2; i++) LID[i].set(Math.max(c[I.lid] + (i ? -0.02 : 0.02), kn * (1 - c[I.onder] * 0.6)), c[I.scheef] * (1 - kn), c[I.onder], 0);
      const og = c[I.oog]; N.ogen.sx = N.ogen.sz = lerp(1, og, 0.6); N.ogen.sy = og; const psc = og > 1.08 ? 0.80 : 1; N.pup.sx = N.pup.sy = damp(N.pup.sx || 1, psc, 20, dt); N.pup.x = c[I.px]; N.pup.y = c[I.py];
      N.brN.y = c[I.brauw]; N.brV.y = c[I.brauw] + 0.018; N.brN.rz = -c[I.brhoek]; N.brV.rz = c[I.brhoek] * 0.9; MD.set(c[I.lach], Math.max(0, c[I.open]), Math.max(0.03, c[I.breed]), c[I.tand]);
      // --- wanten, laarzen, armen, benen ---
      const w = c[I.want], hN = N.hN, hV = N.hV, vN = N.vN, vV = N.vV; hN.x = c[I.hnx] - HN[0]; hN.y = c[I.hny] - HN[1]; hN.rz = c[I.hnr]; hV.x = c[I.hvx] - HV[0]; hV.y = c[I.hvy] - HV[1]; hV.rz = c[I.hvr]; hN.sx = hN.sy = hN.sz = hV.sx = hV.sy = hV.sz = w; hN.z = 0.06;
      const lb = 1 + c[I.laars]; vN.x = c[I.vnx] - VN[0]; vN.y = c[I.vny] - VN[1]; vN.rz = c[I.vnr]; vV.x = c[I.vvx] - VV[0]; vV.y = c[I.vvy] - VV[1]; vV.rz = c[I.vvr]; vN.sx = vN.sy = vN.sz = vV.sx = vV.sy = vV.sz = lb;
      const X = c[I.dx], Y = c[I.dy], el = -c[I.elb]; ledemaat(0, X + Lx(-0.09, 0.755, l, 0, 0.45), Y + Ly(-0.09, 0.755, l, 0, 0.45), 0.17, c[I.hnx], c[I.hny], HN[2] + 0.06, 0.50, el, 0.05); ledemaat(3, X + Lx(0.10, 0.755, l, 0, 0.45), Y + Ly(0.10, 0.755, l, 0, 0.45), -0.12, c[I.hvx], c[I.hvy], HV[2], 0.50, el, 0);
      ledemaat(6, X + Lx(-0.08, 0.33, l, 0, 0.45), Y + Ly(-0.08, 0.33, l, 0, 0.45), 0.10, c[I.vnx] - 0.01, c[I.vny] + 0.03, VN[2], 0.30, 1, 0); ledemaat(9, X + Lx(0.10, 0.33, l, 0, 0.45), Y + Ly(0.10, 0.33, l, 0, 0.45), -0.10, c[I.vvx] - 0.01, c[I.vvy] + 0.03, VV[2], 0.30, 1, 0);
      rig.apply();
    },
    dispose() { root.parent?.remove(root); dropHull(rand); rand.material.dispose(); rig.dispose(); },
  };
  self.update(0.016, 0, null); return self;
}
export const createSnuf = () => makeHero('Snuf', SNUF, 1.22);
export const createPip = () => makeHero('Pip', PIP, 0.98);
