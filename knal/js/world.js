// world.js — de wereld van SNUF KNALT!  (ART)
// ---------------------------------------------------------------------------------------------------------------------
// const world = createWorld(scene, { gates: [{ x, dik }, …] })   de Reuzenzwammen: x = voorkant van de huid, dik = meters; na zwam i begint gebied i + 1, na de laatste staat het bord "To be continued"
// world.update(dt, camX, camY, speed, hero?)    hero = {x, y}: de zwam kijkt naar hem
// world.zoneAt(x) → 0 … ZONES.length − 1, wisselt halverwege de zwam · world.groundY(x) → 0 · ZONES[i].naam
// world.setGates([{x, dik}, …]) · world.gateX(i) · world.gateDik(i)
// world.setGang(i, Uint32Array)  hele gang: element = kolom van 2 m, bit r = rij van 1 m hoog (24 rijen) · world.eet(i, kolom, bits)  hapjes erbij (goedkoop; verse rand licht even op)
// world.setHuid(i, null)         huid weer heel · world.setHuid(i, y, achter = false)   scheurt open op hoogte y (gat, flappen, daarna trekt de huid weg en zie je de doorsnede)
// world.shakeGate(i, kracht = 1) de zwam trilt
// world.setQuality(0 | 1 | 2)    0 = duidelijk zuinig (alleen vlakke kleuren per pixel)
// world.frame(camera, x, y, zoom = 1)  zet de aanbevolen camera: VIEW (fov 36, 17,8 m afstand; ± 11,6 m hoog beeld). y = midden van het beeld; laagste nette stand VIEW.minY
// Laat in [x − 7, x + dik + 7] geen grondfiguren verschijnen.
// K.O.-kaart: start met fx.ko(x, y); world.update tekent hem 1,2 s in plaats van de wereld (Snuf en portier blijven zichtbaar)
// LAUNCH: paddoX (Knalpaddo), portierX
// Lampen voor Snuf/vuurvogel (MeshStandard) zitten erbij. Renderer: geen tone mapping, outputColorSpace sRGB.
// ---------------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { TEK, vel, platMat, teken, donker, lichter } from './p2.js';
import { ST, SU, V2D, F2D, HULL_FS, LAND, INK, reg, hullMat, regHull, onStyle, setZone, setStyle, tikStijl, platteCamera, rawCol, schilGeo } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, fr, hash, U, builder, blobGeo, lathe, tubeGeo, eye, detail, KO } from './artkit.js';
import { VERDIEP, ZAKKEN, ZWAM_HX, diamanten, diaWeg } from './balance.js';
import { maakVleesEdel } from './mijn.js';
import { LAVA, ROOD, isWeg } from './stand.js';
import { schollen, trekNet, ruis } from './scheur.js';
let maanNet = null;

export const VIEW = { fov: 36, z: 17.8, minY: 4.3 };   // vaste zoom: ± 25 × 11,6 m
export const LAUNCH = { paddoX: 0, portierX: 9 };
const C = (h) => new THREE.Color(h);
export const ZONES = [
  { naam: 'Shroomville Outskirts', top: C(0x24126a), mid: C(0x5b2cae), hor: C(0xff7f62), hil: C(0x43259a), g0: '#1d6a68', g1: '#165553', path: '#9079d6', glow: '#ffb24a', spark: C(0xffb868) },
  { naam: 'Whisperwood', top: C(0x0a1a60), mid: C(0x1a56b4), hor: C(0x54e4e4), hil: C(0x174a9c), g0: '#137476', g1: '#0e5c62', path: '#7f9fe2', glow: '#5ef0ff', spark: C(0x7af4ff) },
  { naam: 'Glowing Swamp', top: C(0x220a4c), mid: C(0x56208c), hor: C(0xbcf050), hil: C(0x4a2282), g0: '#47752c', g1: '#375f28', path: '#a582c8', glow: '#c8ff4a', spark: C(0xc8ff50) },
  { naam: 'Frostcap Peaks', top: C(0x0e1648), mid: C(0x3a4aa8), hor: C(0xff9ac0), hil: C(0x33408e), g0: '#6f8cc8', g1: '#5a76b4', path: '#7f86cc', glow: '#d6f2ff', spark: C(0xe0f4ff) },
  { naam: 'Ember Hollow', top: C(0x240a30), mid: C(0x6c1e3e), hor: C(0xff8a3a), hil: C(0x3a183e), g0: '#54304c', g1: '#452640', path: '#8c6c90', glow: '#ffb03a', spark: C(0xffb04a) },
];
const NZ = ZONES.length;
// lucht- en landkleuren van gebied 4 en 5 per tekenstijl (volgorde: zie LAND in stijl.js); de inktkaart is voor elk gebied gelijk, dus die herhaalt
{ const L = [['0c1448', '34489e', 'ff94bc', '2a3880', '4c6cae', '2c4480', '7f88d0', '4a529c', 'dcf4ff'], ['280a34', '702244', 'ff8a3a', '421c44', '5e3452', '3a1c3e', '9676a0', '5c4068', 'ffb43c']], I = ['08102c', '180818'];
  for (const n of [1, 2, 3]) if (LAND[n].length < NZ) { LAND[n].push(...L.map((r) => r.slice())); INK[n].push(...I); } SU.uLut.value.wrapT = THREE.RepeatWrapping; }
// uTop/uMid/uHor lineair; uHz = nevelkleur (sRGB), al voorbereid op de CPU
const G = { uTime: U.uTime, uTop: { value: C(0) }, uMid: { value: C(0) }, uHor: { value: C(0) }, uHz: { value: C(0) }, uCamY: { value: 5 }, uK: { value: 0.0115 }, uL: { value: Array.from({ length: 9 }, () => new THREE.Color()) } };
// 2D-stijlen: laag-projectie voor losse kaartjes (wolken, vonkjes)
const LAAG = 'vec4 laag(vec3 w) {\n#if STIJL > 0\n  float s = 17.8 / (17.8 - w.z); vec4 q = viewMatrix * vec4(w, 1.0); q.xy *= s; q.y += 0.24 * w.z; return projectionMatrix * q;\n#else\n  return projectionMatrix * viewMatrix * vec4(w, 1.0);\n#endif\n}\n';

// ---------------------------------------------------------------------------
// Decor-materiaal (instanced). Twee varianten: licht per pixel (dichtbij, hoge kwaliteit) en licht per hoekpunt (ver weg en
// lage kwaliteit; de pixel-shader doet dan niets meer dan een kleur doorgeven).
// ---------------------------------------------------------------------------
const LICHT = `uniform vec3 uHor, uHz; uniform float uK;
vec3 licht(vec3 b, vec3 n, vec3 v, vec3 m, float depth) {   // vlak: twee tonen, inktrand dichtbij, verre lagen bijna één kleur
  if (dot(n, v) < 0.0) n = -n; float w = dot(n, vec3(-0.446, 0.793, 0.416)) * 0.5 + 0.5, e = dot(n, v), far = clamp((depth - 27.0) / 16.0, 0.0, 1.0);
  vec3 c = b * mix(vec3(0.50, 0.42, 0.80), vec3(1.0, 0.97, 1.0), smoothstep(0.50, 0.57, w)) + b * m.y * 1.1; c = mix(c, b * 0.10 + vec3(0.016, 0.006, 0.04), smoothstep(0.32, 0.22, e) * (1.0 - far) * (1.0 - min(m.y, 0.8)) * INKT);
  return mix(pow(clamp(c, 0.0, 1.0), vec3(0.4545)), uHz * (1.0 + 0.22 * clamp((depth - 60.0) / 80.0, 0.0, 1.0)), far * 0.80 * (1.0 - 0.8 * min(m.y, 1.0)));
}`;
const DVS = (vx) => `#define INKT 0.0
attribute vec3 color, aMat; attribute vec4 iT; uniform float uTime; varying vec3 vC; ${vx ? LICHT : 'varying vec3 vN, vV, vM; varying float vD; varying float vFl;'}
${V2D}
void main() { vec4 p = instanceMatrix * vec4(position, 1.0); float h = max(0.0, position.y) * aMat.z; p.x += sin(uTime * 2.2 + iT.w * 6.28 + p.y * 0.35) * h * 0.10; p.z += cos(uTime * 1.7 + iT.w * 9.0) * h * 0.05;
  vec4 w = modelMatrix * p, q = viewMatrix * w; vec3 n = normalize(mat3(instanceMatrix) * NRM), v = normalize(cameraPosition - w.xyz); ${vx ? 'vC = licht(color * iT.rgb, n, v, aMat, -q.z);' : 'vN = n; vV = v; vC = color * iT.rgb; vM = aMat; vD = -q.z; vFl = determinant(mat3(instanceMatrix));'}
#if STIJL > 0
  { vec4 o = modelMatrix * instanceMatrix[3]; vC = NAAR_INKT(color * iT.rgb); float f = clamp((-o.z - 9.0) / 16.0, 0.0, 1.0); ${vx ? 'vC = mix(vC, uHz * (1.0 + 0.16 * clamp((-o.z - 45.0) / 80.0, 0.0, 1.0)), (STIJL == 2 ? 1.0 : 0.86) * f * (1.0 - 0.75 * min(aMat.y, 1.0)));' : 'vD = f;'} gl_Position = knalPos(w.xyz, n, o.xy, o.z, 1.15); if (-o.z > 60.0) gl_Position.y -= max(0.0, cameraPosition.y - 11.0) * 0.55 * projectionMatrix[1][1]; }      // de verste heuvels zakken uit beeld als je hoog vliegt
#else
  gl_Position = projectionMatrix * q;
#endif
}`;
let _dm = null;
const decorMats = () => _dm || (_dm = [reg(new THREE.ShaderMaterial({ uniforms: G, side: THREE.DoubleSide, vertexShader: DVS(true), fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' })),
  reg(new THREE.ShaderMaterial({ uniforms: G, side: THREE.DoubleSide, vertexShader: DVS(false), fragmentShader: `#define INKT 1.0
varying vec3 vC, vN, vV, vM; varying float vD; ${LICHT} ${F2D}
void main() {
#if STIJL > 0
  // decor stil, speellaag fel: minder verzadigd en een tikje naar de avondlucht toe
  vec3 kk = toon(vC, normalize(vN), vec3(vM.x * 0.55, vM.yz)); kk = mix(vec3(dot(kk, vec3(0.3, 0.59, 0.11))), kk, STIJL == 4 ? 0.80 : 0.66); kk = mix(kk, STIJL == 4 ? vec3(1.0, 0.97, 0.90) : vec3(0.42, 0.34, 0.66), 0.26);
  gl_FragColor = vec4(mix(kk, uHz, vD * (STIJL == 2 ? 0.55 : 0.62)), 1.0);
#else
  gl_FragColor = vec4(licht(vC, normalize(vN), normalize(vV), vM, vD), 1.0);
#endif
}` }))]);
let _dh = null; const decorHull = () => _dh || (_dh = hullMat(decorMats()[1], HULL_FS.replace('gl_FragColor = vec4(uInk, 1.0);', 'gl_FragColor = vec4(mix(uInk, vec3(0.42, 0.34, 0.66), 0.36), 1.0);').replace('varying vec3 vC;', 'varying vec3 vC; varying float vFl;').replace('void main() {', 'void main() { if (gl_FrontFacing == (vFl > 0.0)) discard;'), THREE.DoubleSide));
const decorSchil = (m) => { const h = regHull(new THREE.InstancedMesh(schilGeo(m.geometry, 0.3), decorHull(), 1)); h.instanceMatrix = m.instanceMatrix; h.count = m.count; h.renderOrder = m.renderOrder + 0.4; m.add(h); return h; };

// ---------------------------------------------------------------------------
// Decor-vormen. aMat hier: g = randlicht (0.35 standaard), gl = gloed, j = wapperen
// ---------------------------------------------------------------------------
let LQ = 1;
const cap = (b, c, p, s, o = {}) => b.add(new THREE.SphereGeometry(1, Math.max(8, Math.round((o.w || 18) * LQ)), Math.max(3, Math.round((o.h || 8) * LQ)), 0, TAU, 0, PI * 0.56), c, { p, s, ...o });
const vlek = (b, c, x, y, z, rx, ry, rz, L) => { for (const [a, h, r] of L) { const k = Math.sqrt(1 - h * h), p = [x + Math.cos(a) * k * rx, y + h * ry, z + Math.sin(a) * k * rz], n = new THREE.Vector3(Math.cos(a) * k / rx, h / ry, Math.sin(a) * k / rz).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)); b.ell(c, p, [r, r, 0.15], { r: [e.x, e.y, e.z], seg: [12, 22] }); } };
const deur = (b, x, y, z, r, c) => { b.add(new THREE.CapsuleGeometry(r * 1.22, r * 1.1, 4, 18), 0x2a1450, { p: [x, y + r * 1.15, z], s: [1, 1, 0.25] }); b.add(new THREE.CapsuleGeometry(r, r * 1.05, 4, 16), c, { p: [x, y + r * 1.02, z + 0.14], s: [1, 1, 0.25] }); b.ell(0xffe27a, [x + r * 0.55, y + r * 1.0, z + 0.14 + r * 0.24], r * 0.13, { gl: 0.5, seg: [7, 5] }); b.add(new THREE.BoxGeometry(r * 3, 0.22, 0.7), 0xb88a9a, { p: [x, y + 0.1, z + 0.4] }); };
const raam = (b, x, y, z, r) => { b.add(new THREE.CylinderGeometry(r * 1.28, r * 1.28, 0.22, 18), 0x2a1450, { p: [x, y, z], r: [PI / 2, 0, 0] }); b.add(new THREE.CylinderGeometry(r, r, 0.12, 18), 0xffcf5a, { p: [x, y, z + 0.12], r: [PI / 2, 0, 0], gl: 0.75 }); b.add(new THREE.BoxGeometry(r * 0.22, r * 2, 0.1), 0x2a1450, { p: [x, y, z + 0.2] }); b.add(new THREE.BoxGeometry(r * 2, r * 0.22, 0.1), 0x2a1450, { p: [x, y, z + 0.2] }); };
// sneeuwlaag boven op een koepel (golvende onderrand), ijspegels en zeskantige basaltzuilen
const sneeuw = (b, x, y, z, rx, ry, rz, o = {}) => { const g = new THREE.SphereGeometry(1, Math.max(12, Math.round((o.w || 28) * LQ)), 5, 0, TAU, 0, 1), P = g.attributes.position, N = g.attributes.normal, w = P.count / 6; for (let j = 0; j < 6; j++) for (let i = 0; i < w; i++) { const a = i / (w - 1) * TAU, t = j / 5 * PI * ((o.r || 0.33) + 0.036 * Math.sin(a * 4 + x) + 0.02 * Math.sin(a * 7 + 1)), k = j * w + i, v = [-Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)]; P.setXYZ(k, ...v); N.setXYZ(k, ...v); } b.add(g, o.c || 0xffffff, { p: [x, y, z], s: [rx * 1.035, ry * 1.06, rz * 1.035], gl: o.gl || 0 }); };
const pegels = (b, L, c = 0x9ec8ff) => { for (const [x, y, z, l, r] of L) b.add(new THREE.ConeGeometry(r || 0.16, l, 5, 1), c, { p: [x, y - l / 2, z], r: [PI, 0, 0], gl: 0.12 }); };
const zuil = (b, x, z, h, r, c, top) => { const g = new THREE.CylinderGeometry(r, r * 1.06, h, 6).toNonIndexed(); g.computeVertexNormals(); b.add(g, c, { p: [x, h / 2, z], r: [0, 0.32, 0] }); if (top) b.add(new THREE.CylinderGeometry(r * 0.99, r * 1.01, 0.22, 6), top, { p: [x, h + 0.02, z], r: [0, 0.32, 0] }); };
const lampje = (b, x, y, z, r, c, L = 0.6) => { b.tube(0x2a1450, [[x, y + r * 0.9 + L, z, 0.05], [x, y + r * 0.8, z, 0.05]], { seg: 4, div: 1 }); b.ell(c, [x, y, z], [r, r * 0.86, r], { gl: 0.55, seg: [12, 8] }); for (const q of [-1, 1]) b.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.22, 10), 0x4a2a6e, { p: [x, y + q * r * 0.86, z] }); };
const GEO = {
  huis(b) {   // paddenstoelhuisje met deur, ramen, schoorsteen, balkonnetje
    b.add(lathe([[1.75, 0], [1.6, 0.4], [1.42, 1.6], [1.35, 2.6], [1.5, 3.1]], 20), 0xe8d6ff, { c2: 0xa27ad8, gy: [0, 2.2] });
    cap(b, 0xb088ff, [0, 2.75, 0], [2.95, 2.1, 2.95], { w: 24, h: 10, c2: 0x6a3ce0, gy: [2.6, 4.2], g: 0.5 }); b.add(new THREE.CylinderGeometry(2.85, 1.45, 0.42, 24, 1, true), 0xffd2e6, { p: [0, 2.55, 0], c2: 0xb87ad0, gy: [2.3, 2.8] });
    for (const [a, h, r] of [[1.3, 3.9, 0.42], [2.2, 3.5, 0.3], [0.5, 3.55, 0.34], [1.75, 4.55, 0.3], [0.85, 4.45, 0.24], [2.75, 4.1, 0.3], [0.1, 4.2, 0.26]]) { const k = Math.sqrt(Math.max(0, 1 - ((h - 2.75) / 2.1) ** 2)) * 2.95, n = new THREE.Vector3(Math.cos(a) * k / 8.7, (h - 2.75) / 4.41, Math.sin(a) * k / 8.7).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)); b.ell(0xfff0fa, [Math.cos(a) * k, h, Math.sin(a) * k], [r, r, 0.07], { r: [e.x, e.y, e.z], seg: [10, 6], gl: 0.12 }); }
    // deur en ramen (warm licht)
    b.add(new THREE.CapsuleGeometry(0.46, 0.7, 4, 14), 0x7a3f2a, { p: [0.25, 0.72, 1.42], s: [1, 1, 0.3], r: [0, 0.15, 0] }); b.add(new THREE.TorusGeometry(0.52, 0.08, 6, 18, PI), 0xffc45a, { p: [0.25, 1.06, 1.5], r: [0, 0.15, 0], gl: 0.3 }); b.ell(0xffe27a, [0.52, 0.75, 1.62], 0.06, { gl: 0.8, seg: [6, 5] });
    for (const [x, y, z, r, ry] of [[-0.75, 1.55, 1.18, 0.3, -0.55], [1.05, 1.75, 0.95, 0.26, 0.8]]) { b.ell(0xffd86a, [x, y, z], [r, r, 0.12], { r: [0, ry, 0], gl: 1.1 }); b.add(new THREE.TorusGeometry(r, 0.06, 6, 16), 0x9a5a3a, { p: [x + Math.sin(ry) * 0.06, y, z + 0.06], r: [0, ry, 0] }); b.add(new THREE.BoxGeometry(0.05, r * 2, 0.05), 0x9a5a3a, { p: [x + Math.sin(ry) * 0.12, y, z + 0.11], r: [0, ry, 0] }); b.add(new THREE.BoxGeometry(r * 2, 0.05, 0.05), 0x9a5a3a, { p: [x + Math.sin(ry) * 0.12, y, z + 0.11], r: [0, ry, 0] }); }
    b.tube(0x8a5fc0, [[-1.25, 4.0, 0.2, 0.26], [-1.45, 4.8, 0.2, 0.24], [-1.4, 5.2, 0.2, 0.3]], { seg: 8 }); b.ell(0xffb05a, [-1.4, 5.32, 0.2], [0.2, 0.08, 0.2], { gl: 0.9, seg: [8, 5] });
    for (let i = 0; i < 6; i++) { const a = 0.2 + i * 0.5; if (i === 2) continue; b.ell([0x3fbf8a, 0x57d08a][i % 2], [Math.cos(a) * 1.95, 0.2, Math.sin(a) * 1.85], [0.42, 0.38, 0.35], { seg: [8, 6] }); b.ell([0xff7ac8, 0xffe06a, 0x7af0ff][i % 3], [Math.cos(a) * 1.95, 0.55, Math.sin(a) * 2.0], 0.13, { gl: 0.4, seg: [6, 5] }); }
  },
  paddoboom(b) {   // hoge paddenstoelboom, dubbele hoed
    b.tube(0xe6d4ff, [[0, -0.1, 0, 0.75], [0.12, 1.4, 0, 0.5], [-0.1, 3.6, 0, 0.4], [0.15, 5.6, 0, 0.44]], { seg: 12, c2: 0x9a78d8, gy: [0, 4] }); b.add(new THREE.TorusGeometry(0.62, 0.14, 7, 18), 0xffc8ea, { p: [0, 4.2, 0], r: [PI / 2, 0, 0] });
    cap(b, 0xffffff, [0.15, 5.35, 0], [2.7, 1.75, 2.7], { w: 24, h: 9, c2: 0x9a86d8, gy: [5, 6.6], g: 0.6 }); b.add(new THREE.CylinderGeometry(2.62, 0.45, 0.55, 26, 1, true), 0xf4e4ff, { p: [0.15, 5.08, 0], gl: 0.28 });
    for (let i = 0; i < 9; i++) { const a = i * 2.4, h = 0.35 + 0.55 * hash(i), k = Math.sqrt(1 - h * h), n = new THREE.Vector3(Math.cos(a) * k, h * 1.5, Math.sin(a) * k).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)), r = 0.2 + 0.25 * hash(i + 5); b.ell(0xffffff, [0.15 + Math.cos(a) * k * 2.7, 5.35 + h * 1.75, Math.sin(a) * k * 2.7], [r, r, 0.06], { r: [e.x, e.y, e.z], seg: [9, 5], gl: 0.45 }); }
    b.tube(0xe6d4ff, [[0.2, 1.5, 0.2, 0.24], [0.9, 2.1, 0.5, 0.18], [1.1, 2.9, 0.6, 0.17]], { seg: 8 }); cap(b, 0xffffff, [1.1, 2.8, 0.6], [0.95, 0.65, 0.95], { w: 16, h: 6, g: 0.6, gl: 0.1 });
  },
  lantaarn(b) { b.tube(0x4a2f80, [[0, 0, 0, 0.13], [0, 2.2, 0, 0.09], [0.2, 2.85, 0, 0.08], [0.75, 2.95, 0, 0.06]], { seg: 7 }); b.ell(0xffd070, [0.78, 2.5, 0], [0.25, 0.32, 0.25], { gl: 1.5, seg: [10, 8] }); cap(b, 0xff5f9a, [0.78, 2.66, 0], [0.42, 0.26, 0.42], { w: 12, h: 5 }); b.add(new THREE.BoxGeometry(1, 0.24, 0.12), 0xffc45a, { p: [-0.35, 1.7, 0.08], r: [0, 0, 0.1] }); b.ell(0x57d08a, [0, 0.15, 0], [0.45, 0.25, 0.4], { seg: [8, 5] }); },
  hek(b) { for (let i = 0; i < 5; i++) { const x = i * 0.95 - 1.9; b.tube(0xb07ad8, [[x, 0, 0, 0.13], [x + 0.04 * (i % 2 ? 1 : -1), 1.05 + 0.12 * (i % 2), 0, 0.11]], { seg: 6 }); cap(b, [0xff5f9a, 0x36dcd2, 0xffc23a][i % 3], [x, 1.02 + 0.12 * (i % 2), 0], [0.26, 0.2, 0.26], { w: 10, h: 5, gl: 0.15 }); } for (const y of [0.4, 0.78]) b.tube(0x9a66cc, [[-2.3, y, 0, 0.06], [0, y + 0.06, 0, 0.06], [2.3, y - 0.03, 0, 0.06]], { seg: 5 }); },
  kronkelboom(b) {   // gedraaide fluisterboom met slapend gezicht en wolken-bladerdak
    const c = 0x4a5fc0; b.tube(c, [[0, -0.1, 0, 0.95], [0.35, 1.6, 0, 0.62], [-0.25, 3.4, 0.1, 0.5], [0.45, 5.2, 0, 0.42], [0.1, 6.6, 0, 0.3]], { seg: 11, c2: 0x2f3a90, gy: [0, 4], g: 0.6 });
    for (const [x, z] of [[1.3, 0.4], [-1.2, 0.5], [0.4, 1.1]]) b.tube(c, [[x * 0.3, 0.7, z * 0.3, 0.36], [x * 0.75, 0.25, z * 0.8, 0.26], [x * 1.25, 0, z * 1.3, 0.1]], { seg: 7, c2: 0x2f3a90, gy: [0, 1] });
    b.tube(c, [[-0.2, 3.4, 0, 0.3], [-1.3, 4.3, 0.2, 0.2], [-2.0, 5.3, 0.1, 0.12]], { seg: 7 }); b.tube(c, [[0.3, 4.8, 0, 0.28], [1.4, 5.5, 0.2, 0.2], [2.2, 6.4, 0, 0.12]], { seg: 7 });
    for (const [x, y, z, r, q] of [[-2.1, 6.0, 0, 1.3, 0], [-0.7, 7.3, -0.2, 1.65, 1], [1.0, 7.7, 0, 1.6, 0], [2.4, 6.8, 0.1, 1.35, 1], [0.2, 6.5, 0.8, 1.35, 0], [-1.3, 6.4, 0.9, 1.0, 1]]) b.add(new THREE.IcosahedronGeometry(1, 2), q ? 0x38d8c8 : 0x2ab0d0, { p: [x, y, z], s: [r, r * 0.8, r], c2: 0x2360b0, gy: [y - r, y + r * 0.5], g: 0.7, j: 0.12 });
    for (let i = 0; i < 9; i++) { const x = -2.7 + i * 0.68, y = 5.2 + 0.5 * hash(i), L = 0.6 + 1.1 * hash(i + 3), z = 0.7 * hash(i + 8); b.tube(0x7af0e8, [[x, y, z, 0.025], [x, y - L, z, 0.02]], { seg: 3, div: 1, j: 0.05 }); b.ell(0xc8fff8, [x, y - L, z], 0.13, { gl: 1.3, seg: [7, 5], j: 0.05 }); }
    for (const s of [-1, 1]) b.tube(0x1d1f5a, [[0.12 + s * 0.2 - 0.12, 2.12, 0.5, 0.03], [0.12 + s * 0.2, 2.03, 0.55, 0.035], [0.12 + s * 0.2 + 0.12, 2.12, 0.5, 0.03]], { seg: 5 }); b.ell(0x5a72d8, [0.12, 1.85, 0.6], [0.13, 0.22, 0.16], { seg: [8, 6] }); b.ell(0x1d1f5a, [0.13, 1.5, 0.6], [0.13, 0.07, 0.05], { seg: [8, 5] });
  },
  spar(b) {   // slanke krulspar
    b.tube(0x3a4ab0, [[0, -0.1, 0, 0.4], [0.1, 3, 0, 0.25], [0, 8, 0, 0.1]], { seg: 8 }); for (let i = 0; i < 5; i++) { const y = 2.2 + i * 1.45, r = 2.0 - i * 0.33; b.add(new THREE.ConeGeometry(r, 2.1, 11, 1), i % 2 ? 0x2aa0c0 : 0x2f8ad0, { p: [0.06 * i, y + 0.6, 0], c2: 0x1f4aa0, gy: [y - 0.5, y + 1.2], g: 0.7, j: 0.06 }); } b.ell(0xb0fff4, [0.2, 9.0, 0], 0.18, { gl: 1.3, seg: [7, 5] });
  },
  steen(b) { b.add(blobGeo((x, y, z) => [x * 0.85, 0.9 + y * 1.15, z * 0.55], 12, 9), 0x7f9ae8, { c2: 0x3a4aa8, gy: [0, 1.8], g: 0.7 }); b.ell(0x3fd0a0, [-0.1, 1.9, 0], [0.7, 0.26, 0.5], { seg: [9, 5] }); for (const s of [-1, 1]) b.ell(0x9afcff, [0.05 + s * 0.27, 1.12, 0.5], [0.1, 0.16, 0.07], { gl: 1.0, seg: [8, 6] }); b.ell(0x9afcff, [0.05, 0.72, 0.53], [0.18, 0.05, 0.05], { gl: 0.7, seg: [8, 5] }); },
  varen(b) { for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.3, L = 1.5 + 0.4 * hash(i), x = Math.sin(a) * L, y = Math.cos(a) * L; b.tube(0x34d0a8, [[0, 0, 0, 0.06], [x * 0.5, y * 0.75, 0.15 * (i % 3 - 1), 0.09], [x * 1.15, y * 0.85, 0.3 * (i % 3 - 1), 0.02]], { seg: 4, div: 2, j: 0.2 }); for (let j = 1; j < 5; j++) { const k = j / 5; b.ell(0x45e0a8, [x * (0.35 + k * 0.7), y * (0.55 + 0.32 * k), 0.15 * (i % 3 - 1)], [0.2 * (1.1 - k * 0.6), 0.07, 0.12], { r: [0, 0, -a + 0.7], seg: [6, 4], j: 0.2 }); } } },
  mangrove(b) {   // moerasboom op steltwortels met gloeipeulen
    const c = 0x8a4fb8; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3, x = Math.cos(a), z = Math.sin(a); b.tube(c, [[x * 0.15, 2.6, z * 0.15, 0.28], [x * 1.1, 1.9, z * 0.9, 0.2], [x * 1.7, -0.1, z * 1.4, 0.13]], { seg: 7, c2: 0x4a2a80, gy: [0, 2.2], g: 0.6 }); }
    b.tube(c, [[0, 2.3, 0, 0.42], [-0.35, 3.8, 0, 0.36], [0.3, 5.4, 0, 0.28], [0.1, 6.4, 0, 0.2]], { seg: 9, g: 0.6 });
    for (const [x, y, r, k] of [[-1.8, 6.4, 1.5, 0], [0.2, 7.2, 1.9, 1], [2.0, 6.5, 1.5, 0]]) { b.add(new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, PI * 0.6), k ? 0x86d84a : 0x5fbf5a, { p: [x, y - 0.3, 0], s: [r, r * 0.75, r], c2: 0x3a7a5a, gy: [y - 0.8, y + 0.6], g: 0.7 }); b.tube(c, [[0.1, 5.6, 0, 0.2], [x * 0.6, 6.0, 0, 0.14], [x, y, 0, 0.1]], { seg: 6 }); }
    for (let i = 0; i < 8; i++) { const x = -2.9 + i * 0.82, y = 6.0 - 0.1 * i % 2, L = 0.9 + 1.5 * hash(i + 2), z = hash(i) - 0.3; b.tube(0x4a9a4a, [[x, y, z, 0.03], [x + 0.08, y - L, z, 0.03]], { seg: 3, div: 1, j: 0.06 }); b.ell(i % 2 ? 0xd8ff6a : 0xff9ae0, [x + 0.08, y - L - 0.2, z], [0.17, 0.3, 0.17], { gl: 1.2, seg: [8, 6], j: 0.06 }); }
  },
  peulsteel(b) {   // gekrulde stengel met lantaarnpeul
    b.tube(0x5fae5a, [[0, -0.1, 0, 0.2], [-0.3, 1.8, 0, 0.14], [0.2, 3.5, 0, 0.12], [1.3, 3.9, 0, 0.1], [1.7, 3.2, 0, 0.08]], { seg: 7, div: 4, c2: 0x3a5a7a, gy: [0, 2], j: 0.05 }); b.ell(0xe2ff6a, [1.72, 2.55, 0], [0.5, 0.72, 0.5], { gl: 0.95, g: 0.8, seg: [14, 10], j: 0.05 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.ell(0x57b04a, [1.72 + Math.cos(a) * 0.3, 3.12, Math.sin(a) * 0.3], [0.3, 0.07, 0.16], { r: [0, -a, -0.5], ro: 'YXZ', seg: [7, 4], j: 0.05 }); }
    for (const [x, y, s] of [[-0.35, 1.2, -1], [-0.1, 2.3, 1]]) b.ell(0x6fd05a, [x + s * 0.5, y + 0.15, 0], [0.6, 0.08, 0.26], { r: [0, 0, s * 0.45], seg: [9, 5], j: 0.06 });
  },
  moerasplant(b) { for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.24, h = 1.0 + 0.8 * hash(i); b.tube(0x4fae6a, [[x, 0, 0, 0.05], [x * 1.4, h, 0, 0.035]], { seg: 4, div: 1, j: 0.12 }); if (i % 2) b.tube(0xc86aff, [[x * 1.4, h, 0, 0.09], [x * 1.45, h + 0.42, 0, 0.08]], { seg: 6, div: 1, gl: 0.5, j: 0.12 }); } b.ell(0x57c05a, [0.7, 0.08, 0.3], [0.5, 0.05, 0.4], { seg: [9, 4] }); b.ell(0xff9ae0, [0.75, 0.2, 0.3], [0.16, 0.14, 0.16], { gl: 0.7, seg: [7, 5] }); },
  polletje(b) { for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 1.9, h = 0.42 + 0.3 * hash(i + 1); b.add(new THREE.ConeGeometry(0.075, h, 4), i % 2 ? 0x5fe0a8 : 0x3fbf9a, { p: [Math.sin(a) * 0.32, h * 0.45, 0.1 * (i % 3 - 1)], r: [0, 0, -a * 0.6], j: 0.35 }); } },
  bloemen(b) { for (const [x, h, c, z] of [[-0.35, 0.55, 0xff7ac8, 0], [0.05, 0.75, 0xffe06a, 0.12], [0.4, 0.48, 0x7af0ff, -0.05]]) { b.tube(0x3fbf8a, [[x, 0, z, 0.03], [x + 0.03, h, z, 0.025]], { seg: 4, div: 1, j: 0.25 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.ell(c, [x + 0.03 + Math.cos(a) * 0.11, h + Math.sin(a) * 0.11, z], [0.085, 0.085, 0.04], { gl: 0.35, seg: [6, 4], j: 0.25 }); } b.ell(0xffffff, [x + 0.03, h, z + 0.04], 0.06, { gl: 0.6, seg: [6, 4], j: 0.25 }); } for (const s of [-1, 1]) b.ell(0x3fbf8a, [s * 0.2, 0.08, 0.05], [0.28, 0.05, 0.12], { r: [0, 0, s * 0.4], seg: [7, 4] }); },
  minipaddo(b) { for (const [x, h, r, z] of [[0, 0.6, 0.34, 0], [0.42, 0.36, 0.22, 0.14], [-0.36, 0.28, 0.18, 0.1]]) { b.tube(0xfff0e4, [[x, 0, z, r * 0.36], [x + 0.03, h, z, r * 0.3]], { seg: 7, div: 1 }); cap(b, 0xffffff, [x + 0.03, h - 0.03, z], [r, r * 0.75, r], { w: 14, h: 6, gl: 0.55, g: 0.6 }); } },
  voorgrond(b) {   // donker bladerpak vlak voor de camera
    for (let i = 0; i < 8; i++) { const a = (i / 7 - 0.5) * 2.5, L = 1.0 + 0.55 * hash(i), x = Math.sin(a) * L, y = Math.cos(a) * L * 0.85; b.ell(0x8a6ae0, [x * 0.55 + (i - 3.5) * 0.18, y * 0.5 - 0.1, 0.05 * i], [0.2, L * 0.62, 0.05], { r: [0, 0, -a], seg: [9, 7], g: 0.9, j: 0.12 }); } cap(b, 0xb06ae0, [1.5, 0.45, 0.1], [0.62, 0.5, 0.6], { w: 16, h: 6, g: 0.9 }); b.tube(0x8a6ae0, [[1.5, -0.3, 0.1, 0.18], [1.5, 0.5, 0.1, 0.15]], { seg: 7 });
  },
  eiland(b) {   // zwevend eilandje hoog in de lucht
    b.add(blobGeo((x, y, z) => { const r = 1 + 0.14 * Math.sin(x * 7 + z * 4); return y > 0 ? [x * 2.6 * r, y * 0.45, z * 1.8 * r] : [x * 2.6 * r * (1 - Math.pow(-y, 1.4) * 0.8), y * 2.6 * (1 + 0.2 * Math.sin(x * 9)), z * 1.8 * r * (1 - Math.pow(-y, 1.4) * 0.8)]; }, 22, 14), 0x46d0a0, { c2: 0x7a4fc0, gy: [-0.5, 0.15], g: 0.8 });
    b.tube(0xf0e0ff, [[-0.6, 0.2, 0, 0.26], [-0.5, 1.9, 0, 0.2]], { seg: 8 }); cap(b, 0xff6aa8, [-0.5, 1.75, 0], [1.25, 0.85, 1.25], { w: 18, h: 7, g: 0.6 }); b.tube(0xf0e0ff, [[0.9, 0.2, 0.4, 0.15], [1.0, 1.0, 0.4, 0.12]], { seg: 7 }); cap(b, 0x5ae8ff, [1.0, 0.92, 0.4], [0.7, 0.48, 0.7], { w: 14, h: 6, gl: 0.35 }); for (let i = 0; i < 5; i++) { const x = -1.6 + i * 0.8; b.tube(0x8ad8b0, [[x, -0.5, 0.9, 0.05], [x + 0.1, -1.6 - hash(i) * 1.3, 0.8, 0.03]], { seg: 4, div: 1, j: 0.05 }); b.ell(0xfff0a0, [x + 0.1, -1.7 - hash(i) * 1.3, 0.8], 0.11, { gl: 1.1, seg: [6, 5], j: 0.05 }); }
  },
  // ---------------- GROTE GEBOUWEN vlak achter de weg (10–14 m breed, 7–9 m hoog) ----------------
  dubbelhuis(b) {   // paddenstoelwoning met aanbouw
    b.add(lathe([[3.3, 0], [3.0, 0.6], [2.75, 2.2], [2.9, 3.8]], 26), 0xffe6c4, { p: [-1.3, 0, 0], s: [1, 1, 0.75] }); b.add(new THREE.CylinderGeometry(5.0, 2.9, 0.9, 30, 1, true), 0xf0b8a0, { p: [-1.3, 3.85, 0], s: [1, 1, 0.75] }); cap(b, 0xff9a2e, [-1.3, 4.1, 0], [5.1, 3.5, 3.9], { w: 30, h: 10 });
    b.add(lathe([[1.9, 0], [1.7, 0.5], [1.6, 2.4]], 18), 0xffd8b0, { p: [4.1, 0, 0.6] }); b.add(new THREE.CylinderGeometry(2.8, 1.6, 0.6, 22, 1, true), 0xe0a8c0, { p: [4.1, 2.5, 0.6] }); cap(b, 0x2ec4c8, [4.1, 2.7, 0.6], [2.85, 2.2, 2.5], { w: 22, h: 8 });
    vlek(b, 0xfff4dc, -1.3, 4.1, 0, 5.1, 3.5, 3.9, [[1.75, 0.45, 0.75], [1.05, 0.30, 0.55], [2.4, 0.35, 0.6], [1.35, 0.80, 0.5], [2.1, 0.78, 0.55], [0.5, 0.5, 0.45]]); vlek(b, 0xf0fff8, 4.1, 2.7, 0.6, 2.85, 2.2, 2.5, [[1.7, 0.5, 0.4], [1.0, 0.35, 0.32], [2.3, 0.6, 0.35]]);
    deur(b, -1.5, 0, 2.55, 1.0, 0x7a3a8a); raam(b, -3.2, 2.2, 1.85, 0.52); raam(b, 0.55, 2.3, 1.95, 0.52); raam(b, 4.1, 1.5, 2.2, 0.48); b.tube(0x7a4ac0, [[1.7, 5.6, -0.6, 0.5], [2.1, 7.6, -0.6, 0.45], [2.0, 8.4, -0.6, 0.62]], { seg: 9 }); b.ell(0xffd070, [2.0, 8.7, -0.6], [0.45, 0.16, 0.45], { gl: 0.8 });
    for (let i = 0; i < 6; i++) b.ell([0x2f9a6a, 0x3fb87a][i % 2], [-5.4 + i * 2.1, 0.35, 2.4 + (i % 2) * 0.4], [0.95, 0.75, 0.6]);
  },
  werkplaats(b) {   // timmerhal van liggende stammen onder een reuzenhoed
    for (let i = 0; i < 6; i++) { const y = 0.45 + i * 0.78, w = 5.3 - Math.abs(i - 2) * 0.12; b.tube([0xb06a50, 0x9a5a48][i % 2], [[-w, y, 0.9, 0.46], [w, y, 0.9, 0.46]], { seg: 9, div: 1 }); for (const q of [-1, 1]) b.ell(0xffd2a0, [q * w, y, 0.95], [0.12, 0.38, 0.38], { seg: [8, 8] }); }
    b.add(new THREE.CylinderGeometry(7.0, 4.4, 0.8, 32, 1, true), 0xc890d8, { p: [0, 5.1, 0], s: [1, 1, 0.6] }); cap(b, 0x7a3cf0, [0, 5.35, 0], [7.1, 2.6, 4.3], { w: 32, h: 9 }); vlek(b, 0xffd84a, 0, 5.35, 0, 7.1, 2.6, 4.3, [[1.8, 0.4, 0.7], [1.2, 0.35, 0.55], [2.4, 0.3, 0.6], [1.45, 0.75, 0.6], [0.7, 0.45, 0.5]]);
    b.add(new THREE.CapsuleGeometry(1.55, 1.3, 5, 20), 0x5a2a4a, { p: [-1.2, 1.3, 1.1], s: [1, 1, 0.32] }); b.add(new THREE.CapsuleGeometry(1.25, 1.2, 5, 18), 0xffb43a, { p: [-1.2, 1.2, 1.3], s: [1, 1, 0.3], gl: 0.75 }); b.add(new THREE.BoxGeometry(2.0, 0.3, 0.5), 0x7a4028, { p: [-1.2, 1.0, 1.9] }); for (const q of [-1, 1]) b.tube(0x7a4028, [[-1.2 + q * 0.8, 0, 1.9, 0.12], [-1.2 + q * 0.7, 1.0, 1.9, 0.12]], { seg: 6, div: 1 });
    // houten tandrad en bord
    b.add(new THREE.TorusGeometry(1.0, 0.24, 7, 22), 0xffc24a, { p: [2.9, 3.0, 1.55] }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.add(new THREE.BoxGeometry(0.42, 0.42, 0.4), 0xffc24a, { p: [2.9 + Math.cos(a) * 1.35, 3.0 + Math.sin(a) * 1.35, 1.55], r: [0, 0, a] }); } b.ell(0x7a4028, [2.9, 3.0, 1.6], [0.4, 0.4, 0.25]); raam(b, 3.4, 1.0, 1.35, 0.5);
    b.tube(0x4a3a9a, [[4.3, 5.5, -0.4, 0.55], [4.6, 7.4, -0.4, 0.5], [4.2, 8.3, -0.4, 0.5], [4.5, 9.0, -0.4, 0.66]], { seg: 9 }); for (const [x, y, l] of [[-5.9, 0.4, 0.4], [-5.2, 0.4, 0.4], [-5.55, 1.05, 0.4]]) b.tube(0xc88058, [[x, y, 0.8, l], [x, y, 2.3, l]], { seg: 9, div: 1 });
  },
  stronkwinkel(b) {   // winkeltje in een holle stronk, gestreept bladerluifel
    b.add(blobGeo((x, y, z) => { const a = Math.atan2(z, x), f = Math.max(0, -y); return [x * (3.6 + 1.5 * f * f * (0.7 + 0.5 * Math.cos(a * 5))), 2.9 + y * 2.9, z * (2.4 + 1.0 * f * f)]; }, 34, 16), 0xa85aa0); b.add(new THREE.CylinderGeometry(3.15, 3.4, 0.6, 26), 0xffd8a0, { p: [0, 5.5, 0], s: [1, 1, 0.68] }); b.add(new THREE.TorusGeometry(1.7, 0.12, 5, 24), 0xd89a68, { p: [0, 5.82, 0], r: [PI / 2, 0, 0], s: [1, 0.68, 1] });
    b.add(new THREE.BoxGeometry(4.4, 1.9, 0.6), 0xffbe48, { p: [-0.4, 2.6, 2.35], gl: 0.7 }); b.add(new THREE.BoxGeometry(5.0, 0.4, 1.1), 0x7a4028, { p: [-0.4, 1.55, 2.8] }); for (let i = 0; i < 5; i++) { b.ell([0x3ae0d0, 0xff5fae, 0x9af03a, 0xff8a2e, 0x8a6cff][i], [-2.1 + i * 0.85, 2.05, 2.85], [0.26, 0.34, 0.26], { gl: 0.3, seg: [9, 7] }); }
    for (let i = 0; i < 7; i++) b.ell(i % 2 ? 0xfff0dc : 0xff4f86, [-3.0 + i * 0.87, 3.75, 2.75], [0.47, 0.55, 0.75], { r: [0.5, 0, 0], seg: [10, 7] }); deur(b, 2.95, 0, 2.05, 0.72, 0x3a7a9a);
    b.tube(0xa85aa0, [[-2.4, 5.2, 0, 0.7], [-3.8, 6.6, 0, 0.45], [-4.6, 8.0, 0, 0.25]], { seg: 9 }); b.tube(0x5a3a80, [[-4.0, 6.9, 0.2, 0.06], [-4.9, 6.2, 0.6, 0.05]], { seg: 4, div: 1 }); b.ell(0xffd84a, [-4.95, 5.8, 0.6], [0.4, 0.5, 0.4], { gl: 0.9 }); cap(b, 0x35c8d8, [1.6, 6.6, 0], [1.8, 1.2, 1.6], { w: 20, h: 7 }); b.tube(0xfff0dc, [[1.5, 5.6, 0, 0.45], [1.6, 6.8, 0, 0.36]], { seg: 9, div: 1 }); cap(b, 0xff9a2e, [-0.6, 6.25, 0.6], [0.95, 0.65, 0.95], { w: 16, h: 6 }); b.tube(0xfff0dc, [[-0.6, 5.6, 0.6, 0.24], [-0.6, 6.4, 0.6, 0.2]], { seg: 7, div: 1 });
  },
  holleboom(b) {   // reuzenboom met verlichte holte, trap en lantaarns
    const c = 0x5a6ad8, d = 0x3a48a8; b.add(blobGeo((x, y, z) => { const a = Math.atan2(z, x), f = Math.max(0, -y); return [x * (2.7 + 2.4 * f * f * (0.7 + 0.5 * Math.cos(a * 5 + 1))) + 0.4 * Math.sin(y * 3), 3.4 + y * 3.6, z * (2.2 + 1.3 * f * f)]; }, 34, 18), c); b.tube(c, [[-1.0, 5.6, 0, 1.0], [-3.4, 7.0, 0, 0.7], [-5.0, 8.4, 0, 0.4]], { seg: 10 }); b.tube(c, [[1.0, 5.8, 0, 1.0], [3.2, 7.4, 0, 0.7], [4.8, 8.6, 0, 0.4]], { seg: 10 });
    for (const [x, y, r, q] of [[-4.6, 9.0, 2.5, 0], [-1.4, 9.6, 2.9, 1], [2.2, 9.8, 2.9, 0], [5.0, 8.9, 2.4, 1]]) b.add(new THREE.IcosahedronGeometry(1, 2), q ? 0x1fb8a8 : 0x2a98c8, { p: [x, y, -0.4], s: [r, r * 0.72, r * 0.8] });
    b.ell(d, [0.1, 1.95, 2.25], [1.55, 2.0, 0.5]); b.ell(0xffc850, [0.1, 1.75, 2.45], [1.15, 1.6, 0.45], { gl: 0.8 }); raam(b, -0.9, 4.9, 1.95, 0.45); raam(b, 1.05, 5.1, 1.9, 0.4); for (let i = 0; i < 7; i++) b.add(new THREE.BoxGeometry(1.0, 0.16, 0.7), 0xb07a5a, { p: [2.2 + i * 0.42, 0.35 + i * 0.5, 2.3 - i * 0.08] });
    for (const [x, y] of [[-3.9, 5.6], [4.0, 5.9], [-5.3, 6.4]]) { b.tube(0x2a3478, [[x, y + 1.6, 0.5, 0.05], [x, y, 0.5, 0.05]], { seg: 4, div: 1 }); b.ell(0x8affff, [x, y - 0.35, 0.5], [0.36, 0.46, 0.36], { gl: 0.9 }); }
  },
  runenpoort(b) {   // oude steenpoort, door wortels vastgehouden
    for (const q of [-1, 1]) { b.add(blobGeo((x, y, z) => [q * 3.7 + Math.sign(x) * Math.pow(Math.abs(x), 0.55) * 1.35, 2.7 + Math.sign(y) * Math.pow(Math.abs(y), 0.6) * 2.8, Math.sign(z) * Math.pow(Math.abs(z), 0.6) * 1.1], 20, 14), 0x8a9ae8); for (const [y, r] of [[1.4, 0.4], [2.9, 0.5], [4.3, 0.4]]) { b.add(new THREE.TorusGeometry(r, 0.11, 6, 5 + (y > 2 ? 1 : 0)), 0x7affff, { p: [q * 3.7, y, 1.15], gl: 0.9 }); b.add(new THREE.OctahedronGeometry(r * 0.35, 0), 0x7affff, { p: [q * 3.7, y, 1.2], gl: 0.9 }); } }
    b.add(blobGeo((x, y, z) => [Math.sign(x) * Math.pow(Math.abs(x), 0.5) * 6.0, 6.3 + Math.sign(y) * Math.pow(Math.abs(y), 0.6) * 0.95 + 0.25 * Math.sin(x * 3), Math.sign(z) * Math.pow(Math.abs(z), 0.6) * 1.3], 28, 12), 0x9aaaf4); for (const [x, y, r] of [[-3.8, 7.3, 1.5], [0.6, 7.5, 1.9], [4.2, 7.2, 1.4]]) b.ell(0x1fae98, [x, y, 0], [r, 0.55, 1.2]);
    b.tube(0x3a48a8, [[-6.4, 0, 0.8, 0.6], [-5.4, 2.8, 1.2, 0.42], [-3.0, 5.0, 1.5, 0.36], [0.4, 6.6, 1.5, 0.3], [2.4, 7.9, 0.9, 0.14]], { seg: 9 }); b.tube(0x3a48a8, [[6.2, 0, 0.6, 0.5], [5.4, 3.6, 1.2, 0.34], [4.6, 6.2, 1.5, 0.22]], { seg: 9 }); for (let i = 0; i < 6; i++) { const x = -2.4 + i * 0.95, L = 0.9 + 1.4 * hash(i); b.tube(0x1fae98, [[x, 5.6, 0.9, 0.12], [x, 5.5 - L, 0.9, 0.05]], { seg: 5, div: 1, j: 0.03 }); }
    b.ell(0x2a3a90, [0, 0.55, 0.4], [1.8, 0.6, 1.1]); b.ell(0xbffcff, [0, 1.75, 0.4], [0.62, 0.78, 0.62], { gl: 0.9 });
  },
  hangnesten(b) {   // drie nesthuisjes aan een gebogen reuzentak
    const c = 0x4a58c8; b.tube(c, [[-6.2, -0.2, 0, 1.15], [-5.6, 3.4, 0, 0.85], [-3.6, 7.0, 0, 0.75], [0.6, 8.7, 0, 0.62], [4.6, 7.9, 0, 0.42], [6.4, 6.2, 0, 0.2]], { seg: 11, div: 4 }); for (const [x, z] of [[-7.6, 0.6], [-4.8, 1.3]]) b.tube(c, [[-6, 1.0, 0, 0.6], [x, 0.1, z, 0.25]], { seg: 8 });
    for (const [x, y, r, k] of [[-2.7, 3.9, 1.5, 0xff8ac0], [0.9, 4.9, 1.7, 0xffc04a], [4.5, 3.9, 1.45, 0x5ae0c8]]) { b.tube(0x2a3478, [[x, y + r * 1.2, 0, 0.16], [x * 0.97, 8.2, 0, 0.12]], { seg: 6, div: 1 }); b.add(blobGeo((u, v, w) => [x + u * r * (1 - 0.18 * v), y + v * r * 1.35, w * r * 0.95 * (1 - 0.18 * v)], 24, 16), k); for (const v of [-0.55, 0.62]) { const h = r * 1.35 * v, q = r * Math.sqrt(1 - v * v) * (1 - 0.18 * v) + 0.03; b.add(new THREE.TorusGeometry(q, 0.11, 6, 24), 0x7a4ac0, { p: [x, y + h, 0], r: [PI / 2, 0, 0], s: [1, 0.95, 1] }); } raam(b, x + 0.05, y - 0.05, r * 0.93, r * 0.40); b.add(new THREE.BoxGeometry(r * 1.1, 0.18, 0.8), 0x7a4a6a, { p: [x, y - r * 0.68, r * 0.85] }); }
    for (const [x, y, r] of [[-4.6, 8.0, 1.6], [-1.6, 9.3, 2.0], [2.2, 9.4, 1.9], [5.2, 8.2, 1.3]]) b.add(new THREE.IcosahedronGeometry(1, 2), 0x22b0a8, { p: [x, y, -0.8], s: [r, r * 0.62, r * 0.7] });
  },
  paalhuis(b) {   // moerashut op palen onder gestapelde lelieblad-daken
    for (const [x, z] of [[-4, 1], [-1.4, 1.5], [1.4, 1.5], [4, 1], [-3.2, -1], [3.2, -1]]) b.tube(0x8a4a8a, [[x * 1.12, -0.2, z, 0.3], [x, 2.5, z, 0.24]], { seg: 7, div: 1 }); b.add(new THREE.BoxGeometry(10.4, 0.45, 3.8), 0xc88a5a, { p: [0, 2.6, 0.3] }); for (let i = 0; i < 9; i++) b.add(new THREE.BoxGeometry(0.1, 0.47, 3.82), 0x7a4a3a, { p: [-4.6 + i * 1.15, 2.6, 0.31] });
    b.add(lathe([[3.1, 2.8], [2.9, 3.4], [2.8, 4.8], [2.9, 5.4]], 22), 0xffb0d0, { p: [-0.6, 0, 0], s: [1, 1, 0.62] }); for (const [y, r, k, x] of [[5.4, 4.9, 0x4fae3a, -0.6], [6.4, 3.7, 0x6cd04a, -0.4], [7.3, 2.4, 0x8ae85a, -0.7]]) { b.ell(k, [x, y, 0], [r, 0.62, r * 0.62], { seg: [26, 8] }); b.add(new THREE.CylinderGeometry(r * 0.97, r * 0.90, 0.14, 26, 1, true), 0x2f7a3a, { p: [x, y - 0.14, 0], s: [1, 1, 0.62] }); } b.ell(0xff8ae0, [-0.7, 8.15, 0], [0.7, 0.6, 0.6], { gl: 0.35 }); b.ell(0xffe26a, [-0.7, 8.6, 0], [0.3, 0.3, 0.3], { gl: 0.8 });
    deur(b, -0.6, 2.82, 1.75, 0.7, 0x5a3a9a); raam(b, -2.35, 4.2, 1.35, 0.42); raam(b, 1.2, 4.2, 1.4, 0.42); for (let i = 0; i < 5; i++) b.add(new THREE.BoxGeometry(1.2, 0.14, 0.2), 0xc88a5a, { p: [3.7, 0.4 + i * 0.48, 2.45] }); for (const q of [-1, 1]) b.tube(0x7a4a3a, [[3.7 + q * 0.6, 0, 2.5, 0.09], [3.7 + q * 0.6, 2.9, 2.35, 0.09]], { seg: 5, div: 1 });
    b.tube(0x8a4a8a, [[4.6, 2.8, 1.2, 0.14], [4.8, 4.8, 1.2, 0.11], [5.5, 5.1, 1.2, 0.08]], { seg: 6 }); b.ell(0xe4ff6a, [5.55, 4.5, 1.2], [0.42, 0.55, 0.42], { gl: 0.95 });
  },
  slakkenhuis(b) {   // bewoond reuzen-slakkenhuis
    const pts = []; for (let i = 0; i <= 30; i++) { const u = i / 30, a = -0.35 + u * TAU * 2.1, r = 3.35 * Math.pow(1 - u, 0.9) + 0.12; pts.push([Math.cos(a) * r * 1.12 - 0.6, 4.0 + Math.sin(a) * r, u * 1.3, 0.35 + 1.65 * Math.pow(1 - u, 1.1)]); } b.tube(0xff8a6a, pts, { seg: 14, div: 4, paint: (x, y, z) => [new THREE.Color(0xffd88a), Math.sin(Math.atan2(y - 4, x + 0.6) * 9) > 0.35 ? 0.9 : 0] });
    b.add(blobGeo((x, y, z) => [2.4 + x * 4.4, Math.max(0, 0.9 + y * 1.5 - 0.10 * Math.max(0, x) * x), 0.5 + z * 1.6], 24, 12), 0xb88af0); deur(b, 3.0, 0.2, 1.95, 0.8, 0x2f8a6a); raam(b, 5.0, 1.15, 1.55, 0.4); raam(b, -1.9, 5.6, 2.0, 0.5); raam(b, -3.6, 2.6, 1.95, 0.45); b.tube(0x7a3ca0, [[4.6, 2.0, 0.4, 0.28], [4.9, 3.5, 0.4, 0.22], [5.6, 4.0, 0.4, 0.3]], { seg: 8 }); for (const [x, y, r] of [[-3.0, 7.0, 0.9], [-0.4, 7.9, 1.2], [1.8, 6.9, 0.8]]) b.ell(0x5cc83a, [x, y, -0.2], [r, r * 0.4, 1.1]);
  },
  peulkas(b) {   // drie reuzenpeulen als lantaarns op krullende stelen
    b.add(blobGeo((x, y, z) => { const a = Math.atan2(z, x); return [x * 4.2 * (1 + 0.12 * Math.cos(a * 6)), Math.max(0, y * 1.7), z * 2.0]; }, 26, 12), 0x7a3c9a);
    for (const [x0, x1, h, r, k] of [[-1.4, -4.1, 5.4, 1.45, 0xf0ff6a], [0.2, 0.6, 7.4, 1.8, 0xffa0e0], [1.6, 4.6, 5.0, 1.35, 0xf0ff6a]]) { const s = Math.sign(x1 - x0) || 1; b.tube(0x4fae3a, [[x0, 0.8, 0, 0.62], [x0 * 0.7 - s * 0.6, h * 0.55, 0, 0.42], [(x0 + x1) / 2, h + 1.0, 0, 0.34], [x1, h + 0.9, 0.2, 0.26]], { seg: 9, div: 4 }); b.add(blobGeo((u, v, w) => { const a = Math.atan2(w, u), l = 1 + 0.07 * Math.cos(a * 8); return [x1 + u * r * l * (1 + 0.12 * v), h - r * 0.75 + v * r * 1.35, 0.2 + w * r * 0.9 * l * (1 + 0.12 * v)]; }, 30, 16), k, { gl: 0.35 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.ell(0x3a8a3a, [x1 + Math.cos(a) * r * 0.55, h + r * 0.52, 0.2 + Math.sin(a) * r * 0.5], [r * 0.6, 0.16, r * 0.3], { r: [0, -a, -0.55], ro: 'YXZ', seg: [9, 5] }); } }
    for (const [x, q] of [[-3.6, -1], [3.4, 1], [-1.0, -1]]) b.ell(0x5fc84a, [x + q * 1.2, 1.7, 1.2], [1.9, 0.18, 0.75], { r: [0.3, 0, q * 0.5], seg: [14, 6] }); deur(b, 0.1, 0, 1.85, 0.72, 0xffb43a);
  },
  // ---------------- gebied 4: Frostcap Peaks ----------------
  sneeuwden(b) {   // hoge den met een dik pak sneeuw op elke tak-krans
    b.tube(0x5a4a90, [[0, -0.1, 0, 0.45], [0.05, 4, 0, 0.3], [0, 8, 0, 0.12]], { seg: 8 }); for (let i = 0; i < 4; i++) { const y = 1.7 + i * 1.75, r = 2.5 - i * 0.48; b.add(new THREE.ConeGeometry(r, 2.6, 12, 1), i % 2 ? 0x1f8a80 : 0x3a78cc, { p: [0.05 * i, y + 0.8, 0] }); sneeuw(b, 0.05 * i, y + 0.75, 0, r * 0.72, 1.35, r * 0.72, { r: 0.42, w: 20 }); }
  },
  sneeuwspar(b) {   // slanke spar met witte punten
    b.tube(0x5a4a90, [[0, -0.1, 0, 0.32], [0, 7, 0, 0.1]], { seg: 7, div: 1 }); for (let i = 0; i < 5; i++) { const y = 1.2 + i * 1.3, r = 1.65 - i * 0.27; b.add(new THREE.ConeGeometry(r, 1.9, 10, 1), 0x3a78cc, { p: [0, y + 0.6, 0] }); b.add(new THREE.ConeGeometry(r * 0.62, 1.2, 10, 1), 0xffffff, { p: [0, y + 1.02, 0] }); }
  },
  sneeuwhoop(b) { b.add(blobGeo((x, y, z) => [x * 1.25 * (1 + 0.1 * Math.sin(z * 5)), Math.max(0, y * 0.62), z * 0.7], 16, 9), 0xffffff); b.ell(0xffffff, [0.95, 0.1, 0.2], [0.62, 0.34, 0.5], { seg: [10, 6] }); b.tube(0x5a4a90, [[-0.35, 0.4, 0, 0.06], [-0.55, 1.15, 0, 0.045], [-0.9, 1.5, 0, 0.03]], { seg: 5, div: 2 }); b.tube(0x5a4a90, [[-0.52, 1.0, 0, 0.04], [-0.2, 1.4, 0, 0.03]], { seg: 4, div: 1 }); },
  ijslicht(b) {   // lantaarntje van ijs op een sneeuwpaal
    b.tube(0x5a4a90, [[0, 0, 0, 0.13], [0, 1.9, 0, 0.1]], { seg: 7, div: 1 }); b.ell(0xffffff, [0, 0.1, 0], [0.55, 0.26, 0.45], { seg: [9, 5] }); b.add(new THREE.CylinderGeometry(0.34, 0.24, 0.7, 6), 0x9ec8ff, { p: [0, 2.25, 0] }); b.ell(0xffcf5a, [0, 2.22, 0.2], [0.17, 0.24, 0.16], { gl: 0.8, seg: [8, 6] }); cap(b, 0xffffff, [0, 2.55, 0], [0.5, 0.34, 0.5], { w: 12, h: 5 }); pegels(b, [[-0.4, 2.6, 0.1, 0.3, 0.06], [0.42, 2.6, 0.1, 0.24, 0.06]]);
  },
  ijspol(b) { for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 1.7, h = 0.4 + 0.28 * hash(i + 1); b.add(new THREE.ConeGeometry(0.07, h, 4), i % 2 ? 0xd8e8ff : 0x9ec8ff, { p: [Math.sin(a) * 0.3, h * 0.45, 0.1 * (i % 3 - 1)], r: [0, 0, -a * 0.6], j: 0.2 }); } b.ell(0xffffff, [0, 0.03, 0.05], [0.42, 0.13, 0.25], { seg: [8, 4] }); },
  skihut(b) {   // houten berghut: puntdak tot bijna op de grond, dik onder de sneeuw
    for (let i = 0; i < 8; i++) { const y = 0.42 + i * 0.72, w = 4.5 - i * 0.55; b.tube([0xb06a50, 0x9a5a48][i % 2], [[-w, y, 0.9, 0.42], [w, y, 0.9, 0.42]], { seg: 8, div: 1 }); }
    for (const q of [-1, 1]) { b.add(new THREE.BoxGeometry(8.3, 0.55, 4.6), 0x7a3cf0, { p: [q * 2.75, 3.75, 0.3], r: [0, 0, -q * 0.93] }); b.add(blobGeo((x, y, z) => [Math.sign(x) * Math.pow(Math.abs(x), 0.6) * 3.95, y * (0.62 + 0.10 * Math.sin(x * 7)) + (y < 0 ? 0.1 : 0), Math.sign(z) * Math.pow(Math.abs(z), 0.5) * 2.5], 22, 10), 0xffffff, { p: [q * 2.72, 4.28, 0.3], r: [0, 0, -q * 0.93] }); }
    b.add(blobGeo((x, y, z) => [x * 1.25, 6.75 - 0.5 * x * x + y * 0.55, 0.3 + Math.sign(z) * Math.pow(Math.abs(z), 0.5) * 2.6], 16, 9), 0xffffff);
    pegels(b, [[-4.6, 1.75, 2.6, 0.8, 0.14], [-3.9, 2.65, 2.6, 0.6, 0.12], [-3.2, 3.6, 2.6, 0.9, 0.15], [3.1, 3.7, 2.6, 0.7, 0.14], [3.8, 2.8, 2.6, 1.0, 0.16], [4.6, 1.75, 2.6, 0.6, 0.12]]); deur(b, -0.9, 0, 1.45, 0.85, 0x2f6a9a); raam(b, 1.5, 1.6, 1.4, 0.6); b.add(new THREE.BoxGeometry(2.6, 0.22, 0.8), 0x7a4028, { p: [0, 3.35, 1.7] }); raam(b, 0, 4.35, 1.35, 0.48);
    b.tube(0x5a6480, [[3.0, 4.2, -0.8, 0.5], [3.0, 7.0, -0.8, 0.46]], { seg: 8, div: 1 }); cap(b, 0xffffff, [3.0, 6.95, -0.8], [0.72, 0.45, 0.72], { w: 12, h: 5 }); for (const q of [0, 1]) b.tube([0xff9226, 0x25c8d2][q], [[-3.0 + q * 0.45, 0, 1.9, 0.10], [-3.25 + q * 0.45, 2.9, 1.6, 0.10], [-3.1 + q * 0.45, 3.3, 1.75, 0.08]], { seg: 5, div: 2 });
    for (const [x, r] of [[-5.6, 1.2], [5.4, 1.4], [3.4, 0.8]]) b.ell(0xffffff, [x, 0.1, 1.4], [r, r * 0.5, 0.9]);
  },
  iglo(b) {   // iglodorpje: grote koepel van ijsblokken met een gang, een kleine ernaast
    const koepel = (x, r, z) => { b.add(new THREE.SphereGeometry(1, 26, 9, 0, TAU, 0, PI * 0.5), 0xb4c8ec, { p: [x, 0, z], s: [r, r * 0.98, r * 0.7] }); for (let k = 1; k < 5; k++) { const t = k / 5, h = Math.sin(t * PI / 2) * r * 0.98, q = Math.cos(t * PI / 2) * r + 0.02; b.add(new THREE.TorusGeometry(q, 0.055, 4, 30), 0x5a7ad0, { p: [x, h, z], r: [PI / 2, 0, 0], s: [1, 0.7, 1] }); } for (let k = 0; k < 5; k++) for (let j = 0; j < 8 - k; j++) { const a = (j + 0.5 * (k % 2) + 0.3) / (8 - k) * PI, u = [(k + 0.04) / 5, (k + 0.96) / 5].map((t) => [x + Math.cos(a) * Math.cos(t * PI / 2) * (r + 0.02), Math.sin(t * PI / 2) * r * 0.98, z + Math.sin(a) * Math.cos(t * PI / 2) * (r + 0.02) * 0.7, 0.05]); b.tube(0x5a7ad0, u, { seg: 4, div: 1 }); } sneeuw(b, x, 0, z, r, r * 0.98, r * 0.7, { r: 0.24 }); };
    koepel(-1.4, 5.0, 0); koepel(4.9, 2.7, -0.4); b.add(blobGeo((x, y, z) => [x * 1.95, Math.max(0, y * 2.55), z * 1.3], 20, 12), 0xb4c8ec, { p: [-2.0, 0, 2.9] }); b.add(new THREE.CapsuleGeometry(1.1, 0.9, 5, 18), 0x2a1450, { p: [-2.0, 1.0, 4.0], s: [1, 1, 0.3] }); b.ell(0xffc850, [-2.0, 0.85, 4.15], [0.78, 1.05, 0.3], { gl: 0.7 }); sneeuw(b, -2.0, 0, 2.9, 1.95, 2.55, 1.3, { r: 0.28, w: 16 });
    raam(b, 1.4, 2.0, 2.65, 0.48); b.tube(0x5a6480, [[0.6, 4.4, -0.3, 0.42], [0.7, 6.2, -0.3, 0.38]], { seg: 8, div: 1 }); cap(b, 0x7a3cf0, [0.7, 6.05, -0.3], [1.1, 0.75, 1.0], { w: 16, h: 6 }); sneeuw(b, 0.7, 6.05, -0.3, 1.1, 0.75, 1.0, { w: 14 });
    b.tube(0x7a4a3a, [[-6.5, 0, 1.6, 0.13], [-6.4, 4.4, 1.6, 0.1]], { seg: 6, div: 1 }); b.add(new THREE.ConeGeometry(0.62, 1.7, 3, 1), 0xff7a66, { p: [-5.6, 3.95, 1.6], r: [0, 0, -PI / 2], s: [1, 1, 0.25], j: 0.03 }); for (const [x, r] of [[-5.6, 1.0], [2.6, 1.2], [6.8, 1.0]]) b.ell(0xffffff, [x, 0.1, 1.7], [r, r * 0.5, 0.8]);
  },
  ijstoren(b) {   // hoge paddenstoeltoren onder een zware sneeuwmuts vol ijspegels, met trap eromheen
    b.add(lathe([[2.7, 0], [2.2, 0.8], [1.75, 2.8], [1.7, 5.0], [2.0, 6.3]], 24), 0xd8dcff); b.add(new THREE.CylinderGeometry(5.1, 1.95, 0.9, 30, 1, true), 0xb088f0, { p: [0, 6.5, 0], s: [1, 1, 0.75] }); cap(b, 0x4a90ff, [0, 6.8, 0], [5.2, 3.0, 3.9], { w: 30, h: 9 }); sneeuw(b, 0, 6.8, 0, 5.2, 3.0, 3.9, { r: 0.37, w: 34 });
    { const L = []; for (let i = 0; i < 11; i++) { const a = 0.12 + i / 10 * (PI - 0.24); L.push([Math.cos(a) * 4.85, 6.6, Math.sin(a) * 3.65, 0.7 + 1.2 * hash(i + 4), 0.17]); } pegels(b, L); }
    for (let i = 0; i < 9; i++) { const a = 2.75 - i * 0.3, y = 0.7 + i * 0.5; b.add(new THREE.BoxGeometry(1.1, 0.2, 0.75), 0x8a5a78, { p: [Math.cos(a) * 2.25, y, Math.sin(a) * 2.1], r: [0, -a, 0] }); b.ell(0xffffff, [Math.cos(a) * 2.3, y + 0.14, Math.sin(a) * 2.15], [0.5, 0.09, 0.36], { seg: [8, 4], r: [0, -a, 0] }); }
    deur(b, -0.9, 0, 2.15, 0.78, 0x7a3a8a); raam(b, 0.75, 5.2, 1.65, 0.42); b.add(lathe([[1.5, 0], [1.3, 0.5], [1.25, 2.2]], 16), 0xd8dcff, { p: [4.4, 0, 0.5] }); cap(b, 0xff7ac0, [4.4, 2.2, 0.5], [2.3, 1.7, 2.0], { w: 20, h: 7 }); sneeuw(b, 4.4, 2.2, 0.5, 2.3, 1.7, 2.0, { r: 0.34, w: 22 }); raam(b, 4.4, 1.2, 1.75, 0.42); pegels(b, [[3.0, 2.15, 1.9, 0.6, 0.12], [3.6, 2.1, 2.3, 0.4, 0.1], [5.6, 2.15, 2.0, 0.7, 0.13]]);
    for (const [x, r] of [[-3.6, 1.5], [2.4, 0.9], [6.3, 1.0]]) b.ell(0xffffff, [x, 0.1, 1.6], [r, r * 0.5, 0.9]);
  },
  // ---------------- gebied 5: Ember Hollow ----------------
  basaltrots(b) {   // bos van zeskantige zuilen met een paar hoedjes en een gloeiende naad
    [[-2.6, -0.4, 3.6, 0.95], [-1.3, 0.2, 6.2, 1.0], [0.3, -0.2, 8.4, 1.1], [1.7, 0.3, 5.6, 0.95], [2.9, -0.2, 3.0, 0.9], [-0.4, 1.1, 3.4, 0.9]].forEach(([x, z, h, r], i) => zuil(b, x, z, h, r, i % 2 ? 0x5a6480 : 0x4a2a6e, 0x8a7a9a)); b.tube(0xff9226, [[0.75, 0.2, 1.05, 0.10], [0.95, 1.8, 0.95, 0.08], [0.8, 3.1, 0.95, 0.09], [1.0, 4.6, 0.85, 0.04]], { seg: 5, div: 2, gl: 0.9 }); cap(b, 0xc22a3a, [0.3, 8.3, -0.2], [2.3, 1.4, 2.0], { w: 20, h: 7 }); cap(b, 0xff8a6a, [-1.35, 6.1, 0.3], [1.5, 0.95, 1.4], { w: 16, h: 6 });
  },
  gloeipaddo(b) {   // slanke paddenstoel met gloeiende lamellen
    b.tube(0xc89060, [[0, -0.1, 0, 0.42], [0.15, 1.6, 0, 0.28], [-0.05, 3.7, 0, 0.26]], { seg: 9 }); b.add(new THREE.CylinderGeometry(1.75, 0.35, 0.5, 20, 1, true), 0xffb43a, { p: [-0.05, 3.62, 0], gl: 0.6 }); cap(b, 0x8a2f52, [-0.05, 3.85, 0], [1.85, 1.35, 1.8], { w: 20, h: 8 }); vlek(b, 0xff9226, -0.05, 3.85, 0, 1.85, 1.35, 1.8, [[1.6, 0.42, 0.28], [1.0, 0.35, 0.2], [2.2, 0.55, 0.22]]); b.tube(0xc89060, [[0.2, 1.0, 0.2, 0.18], [0.95, 1.6, 0.4, 0.14], [1.05, 2.3, 0.4, 0.13]], { seg: 7 }); cap(b, 0xc22a3a, [1.05, 2.2, 0.4], [0.8, 0.6, 0.8], { w: 14, h: 6 });
  },
  lampion(b) {   // paal met twee papieren lampions
    b.tube(0x4a2a6e, [[0, 0, 0, 0.14], [0, 3.0, 0, 0.1]], { seg: 7, div: 1 }); b.tube(0x4a2a6e, [[-1.15, 2.95, 0, 0.06], [0, 3.15, 0, 0.09], [1.15, 2.95, 0, 0.06]], { seg: 6, div: 2 }); lampje(b, -0.95, 2.2, 0, 0.36, 0xff8a4a, 0.3); lampje(b, 0.95, 2.05, 0, 0.42, 0xffcf5a, 0.4); zuil(b, 0.1, 0.1, 0.5, 0.42, 0x5a6480, 0x8a7a9a);
  },
  kolen(b) {   // hoopje basaltkeien met gloed ertussen
    b.ell(0xff9226, [0.05, 0.22, 0], [0.75, 0.24, 0.42], { gl: 0.8, seg: [12, 6] }); for (const [x, y, z, r] of [[-0.75, 0.25, 0.1, 0.42], [-0.1, 0.35, 0.3, 0.38], [0.7, 0.28, 0.12, 0.46], [0.2, 0.62, -0.1, 0.34], [-0.45, 0.6, -0.15, 0.26]]) { const g = new THREE.DodecahedronGeometry(r, 0); b.add(g, x < 0 ? 0x5a6480 : 0x4a2a6e, { p: [x, y, z], r: [r * 9, r * 5, 0], s: [1.15, 0.9, 1] }); }
  },
  asgras(b) { for (let i = 0; i < 8; i++) { const a = (i / 7 - 0.5) * 1.9, h = 0.42 + 0.3 * hash(i + 1); b.add(new THREE.ConeGeometry(0.07, h, 4), i % 2 ? 0xc89060 : 0xff8a6a, { p: [Math.sin(a) * 0.32, h * 0.45, 0.1 * (i % 3 - 1)], r: [0, 0, -a * 0.6], j: 0.35 }); } },
  smidse(b) {   // ovenhuis van basaltblokken onder een grote hoed, met een gloeiende stookmond
    for (let k = 0; k < 5; k++) for (let j = 0; j < 7; j++) { const x = -4.5 + j * 1.5 + (k % 2 ? 0.75 : 0) - 0.38; b.add(blobGeo((u, v, w) => [x + Math.sign(u) * Math.pow(Math.abs(u), 0.45) * 0.76, 0.5 + k * 0.92 + Math.sign(v) * Math.pow(Math.abs(v), 0.45) * 0.47, 0.6 + Math.sign(w) * Math.pow(Math.abs(w), 0.5) * 0.8], 10, 7), (j + k) % 3 ? 0x5a6480 : 0x7a6a8a); } b.add(new THREE.BoxGeometry(9.6, 4.6, 1.2), 0x4a2a6e, { p: [0, 2.3, 0.2] });
    b.add(new THREE.CylinderGeometry(6.8, 4.6, 0.9, 32, 1, true), 0xc89060, { p: [0, 4.95, 0], s: [1, 1, 0.62] }); cap(b, 0xc22a3a, [0, 5.25, 0], [6.9, 2.9, 4.3], { w: 32, h: 9 }); vlek(b, 0xffcf5a, 0, 5.25, 0, 6.9, 2.9, 4.3, [[1.8, 0.4, 0.7], [1.15, 0.35, 0.55], [2.4, 0.32, 0.6], [1.5, 0.76, 0.6], [0.7, 0.5, 0.5]]);
    b.add(new THREE.CapsuleGeometry(1.7, 0.9, 5, 20), 0x2a1450, { p: [-1.4, 1.35, 1.35], s: [1, 1, 0.3] }); b.add(new THREE.CapsuleGeometry(1.3, 0.8, 5, 18), 0xff9226, { p: [-1.4, 1.2, 1.6], s: [1, 1, 0.26], gl: 0.6 }); b.ell(0xffdc6a, [-1.4, 0.75, 1.85], [0.8, 0.65, 0.2], { gl: 0.8 }); for (const x of [-2.2, -1.4, -0.6]) b.tube(0x2a1450, [[x, 0, 2.05, 0.09], [x, 0.95, 2.05, 0.09]], { seg: 5, div: 1 });
    raam(b, 2.9, 2.6, 1.5, 0.55); b.add(new THREE.BoxGeometry(1.5, 0.35, 0.7), 0xb4c0d8, { p: [2.6, 1.15, 2.2] }); b.add(new THREE.CylinderGeometry(0.35, 0.6, 1.0, 8), 0x7a4028, { p: [2.6, 0.5, 2.2] });
    b.tube(0x5a6480, [[3.4, 6.2, -0.6, 0.72], [3.5, 8.6, -0.6, 0.6]], { seg: 9, div: 1 }); b.add(new THREE.TorusGeometry(0.66, 0.16, 6, 16), 0x4a2a6e, { p: [3.5, 8.6, -0.6], r: [PI / 2, 0, 0] }); b.ell(0xff9226, [3.5, 8.66, -0.6], [0.5, 0.2, 0.5], { gl: 0.8 });
  },
  theehuis(b) {   // rond theehuis op een basaltvoet: twee platte daken met lampions langs de rand
    for (let i = 0; i < 9; i++) zuil(b, -4.6 + i * 1.15, 0.5 + 0.5 * (i % 2), 0.9 + 0.35 * (i % 3 === 1), 0.72, i % 2 ? 0x5a6480 : 0x7a6a8a, 0x9a8aaa);
    b.add(lathe([[3.4, 1.1], [3.2, 1.6], [3.15, 3.6], [3.3, 4.1]], 24), 0xffd0a8, { s: [1, 1, 0.62] }); for (const x of [-2.6, 2.6]) b.tube(0x8a2f52, [[x, 1.1, 1.35, 0.2], [x, 4.2, 1.35, 0.2]], { seg: 7, div: 1 });
    b.add(new THREE.ConeGeometry(5.9, 1.9, 34, 1), 0x8a2f52, { p: [0, 5.0, 0], s: [1, 1, 0.64] }); b.add(new THREE.TorusGeometry(5.8, 0.17, 6, 36), 0xff9226, { p: [0, 4.1, 0], r: [PI / 2, 0, 0], s: [1, 0.64, 1] }); b.add(lathe([[1.9, 5.0], [1.8, 5.4], [1.85, 6.6]], 18), 0xffd0a8, { s: [1, 1, 0.7] }); cap(b, 0xc22a3a, [0, 6.6, 0], [3.4, 1.8, 2.4], { w: 26, h: 8 }); vlek(b, 0xffd0a8, 0, 6.6, 0, 3.4, 1.8, 2.4, [[1.65, 0.42, 0.42], [1.05, 0.36, 0.32], [2.25, 0.4, 0.34], [1.3, 0.8, 0.32]]); b.ell(0xffcf5a, [0, 8.6, 0], [0.3, 0.42, 0.3], { gl: 0.5 });
    deur(b, 0, 1.12, 1.95, 0.85, 0x7a4028); raam(b, 1.75, 2.75, 1.75, 0.42); raam(b, 0.1, 5.9, 1.3, 0.34); for (const [x, z, c, r] of [[-5.3, 0.9, 0xffcf5a, 0.5], [-3.7, 2.7, 0xff8a4a, 0.44], [3.7, 2.7, 0xff8a4a, 0.44], [5.3, 0.9, 0xffcf5a, 0.5]]) lampje(b, x, 3.05, z, r, c, 0.55);
  },
  zuilenhuis(b) {   // woning uitgehakt in een groep basaltzuilen, hoedjes op de toppen
    [[-5.0, -0.2, 2.6, 1.0], [-3.7, 0.3, 4.6, 1.05], [-2.1, 0, 6.6, 1.15], [-0.4, 0.5, 5.4, 1.15], [1.3, 0, 7.9, 1.2], [3.0, 0.3, 5.0, 1.1], [4.5, -0.1, 3.4, 1.0], [5.6, 0.4, 1.8, 0.9], [-4.4, 1.3, 1.5, 0.85], [2.3, 1.4, 2.0, 0.9]].forEach(([x, z, h, r], i) => zuil(b, x, z, h, r, [0x5a6480, 0x7a6a8a, 0x4a2a6e][i % 3], 0x9a8aaa));
    cap(b, 0xff8a6a, [1.3, 7.8, 0], [2.7, 1.7, 2.2], { w: 24, h: 8 }); vlek(b, 0xffe6c4, 1.3, 7.8, 0, 2.7, 1.7, 2.2, [[1.6, 0.42, 0.36], [1.0, 0.36, 0.28], [2.2, 0.45, 0.3]]); cap(b, 0xc22a3a, [-2.1, 6.5, 0], [2.2, 1.4, 1.9], { w: 20, h: 7 }); cap(b, 0xff9226, [-5.0, 2.5, -0.2], [1.5, 0.95, 1.3], { w: 16, h: 6 }); cap(b, 0xc22a3a, [4.5, 3.3, -0.1], [1.6, 1.05, 1.4], { w: 16, h: 6 });
    deur(b, -0.5, 0, 1.7, 0.85, 0xc86a3a); raam(b, 1.35, 4.9, 1.2, 0.46); raam(b, -3.6, 3.0, 1.35, 0.4); for (const L of [[[0.45, 2.6, 1.3], [0.35, 3.6, 1.15], [0.5, 4.6, 1.05]], [[3.85, 0.3, 1.1], [3.75, 1.5, 1.05], [3.9, 2.8, 0.95]]]) b.tube(0xff9226, L.map((p, i) => [...p, 0.10 - i * 0.03]), { seg: 5, div: 2, gl: 0.9 });
b.tube(0x4a2a6e, [[4.0, 4.3, 0.9, 0.11], [5.2, 4.75, 1.3, 0.09], [6.3, 4.6, 1.4, 0.07]], { seg: 6, div: 2 }); lampje(b, 6.2, 3.65, 1.4, 0.46, 0xffcf5a, 0.55); lampje(b, 5.1, 3.85, 1.3, 0.34, 0xff8a4a, 0.55);
  },
  // verre ruggen: 120 m brede tegels (herhaalbaar) met silhouet-details
  rug0(b) { ridge(b, 0x8a5fd8, 0.6, 9, 1); for (let i = 0; i < 13; i++) { const x = -56 + i * 9.1 + 3 * hash(i), y = ry(x, 9, 1) - 0.6, s = 1.6 + 1.5 * hash(i + 3); b.tube(0xd8c0ff, [[x, y - 1, 1, 0.5 * s], [x, y + 1.3 * s, 1, 0.42 * s]], { seg: 6, div: 1 }); cap(b, [0xff6a9a, 0xffa04a, 0x46d0d8, 0xc86aff][i % 4], [x, y + 1.15 * s, 1], [1.5 * s, 1.0 * s, 1.2 * s], { w: 12, h: 5 }); b.ell(0xffd86a, [x + 0.1 * s, y + 0.55 * s, 1.5 * s * 0.4 + 1], [0.17 * s, 0.2 * s, 0.1], { gl: 1.6, seg: [6, 4] }); } },
  rug1(b) { ridge(b, 0x3a70d0, 0.6, 7, 2); for (let i = 0; i < 17; i++) { const x = -59 + i * 7 + 1.5 * hash(i), y = ry(x, 7, 2) - 0.8, h = 5 + 7 * hash(i + 7), w = 1.3 + 1.0 * hash(i + 1); b.add(new THREE.ConeGeometry(w, h, 6), i % 2 ? 0x3f8ad8 : 0x3a78cc, { p: [x, y + h / 2, 1 + (i % 3)] }); } },
  rug2(b) { ridge(b, 0x8a4ab8, 0.6, 6, 3); for (let i = 0; i < 10; i++) { const x = -56 + i * 12 + 4 * hash(i + 2), y = ry(x, 6, 3) - 1, h = 6 + 8 * hash(i + 4), r = 3 + 3 * hash(i + 6); b.tube(0xa86ad0, [[x, y, 1, 0.9], [x + 0.8, y + h * 0.5, 1, 0.55], [x, y + h, 1, 0.6]], { seg: 6 }); cap(b, 0x8acb5a, [x, y + h - 0.3, 1], [r, r * 0.42, r * 0.7], { w: 14, h: 5 }); for (let j = 0; j < 4; j++) { const px = x + (j - 1.5) * r * 0.45; b.ell(0xe8ff8a, [px, y + h - 1.4 - 1.5 * hash(i * 7 + j), 1.5], [0.26, 0.5, 0.26], { gl: 1.4, seg: [6, 4] }); } } },
  rug3(b) { ridge(b, 0x4a62b8, 0.6, 7, 4); for (let i = 0; i < 4; i++) { const x = -44 + i * 30 + 5 * hash(i + 1), y = ry(x, 7, 4) - 3, h = 5 + 5 * hash(i + 5), r = 5.5 + 2 * hash(i + 3); b.add(lathe([[r * 1.2, 0], [r * 0.7, h * 0.45], [r * 0.5, h]], 14), 0x4a62b8, { p: [x, y, 0], s: [1, 1, 0.3] }); cap(b, 0x5a74c8, [x, y + h - 0.6, 0.5], [r * 1.12, r * 0.8, r * 0.5], { w: 18, h: 7 }); sneeuw(b, x, y + h - 0.6, 0.8, r * 1.12, r * 0.8, r * 0.5, { r: 0.36, w: 20, c: 0xb4c8f0, gl: 0.5 }); }
    for (let i = 0; i < 4; i++) { const x = -58 + i * 30 + 5 * hash(i + 11), y = ry(x, 7, 4) - 4, h = 13 + 5 * hash(i + 15), r = 8 + 2 * hash(i + 13), g = (t, k, z, c, o) => { const p = new THREE.Shape(); p.moveTo(0, h); p.lineTo(r * t * 0.55, h - h * t * 0.42); if (k) { p.lineTo(r * t * 0.9, h - h * t); p.lineTo(r * t * 0.45, h - h * t * 0.76); p.lineTo(r * t * 0.08, h - h * t * 1.05); p.lineTo(-r * t * 0.35, h - h * t * 0.74); p.lineTo(-r * t, h - h * t * 0.98); } else { p.lineTo(r, 0); p.lineTo(-r, 0); } p.lineTo(-r * t * 0.42, h - h * t * 0.5); b.add(new THREE.ShapeGeometry(p), c, { p: [x, y, z], ...o }); }; g(1, 0, -1.5, 0x4a62b8, {}); g(0.4, 1, -1.2, 0xb4c8f0, { gl: 0.5 }); }
    for (let i = 0; i < 9; i++) { const x = -56 + i * 13 + 4 * hash(i + 20), y = ry(x, 7, 4) - 1; b.add(new THREE.ConeGeometry(1.1, 3.5 + 2 * hash(i), 6), 0x3a56a8, { p: [x, y + 1.6, 3] }); } },
  rug4(b) { ridge(b, 0x6a3058, 0.6, 7, 5); for (let i = 0; i < 5; i++) { const x = -50 + i * 24 + 6 * hash(i + 2), y = ry(x, 7, 5) - 3, h = 10 + 8 * hash(i + 6), r = 8 + 3 * hash(i + 1); b.add(lathe([[r, 0], [r * 0.52, h * 0.45], [r * 0.22, h]], 14), 0x6a3058, { p: [x, y, -1], s: [1, 1, 0.3] }); b.ell(0xff9226, [x, y + h, -0.6], [r * 0.23, 0.38, 0.5], { gl: 1.2, seg: [10, 5] }); b.tube(0xff9226, [[x + r * 0.05, y + h, 0.9, 0.28], [x + r * 0.16, y + h * 0.78, 1.6, 0.24], [x + r * 0.12, y + h * 0.6, 2.2, 0.10]], { seg: 5, div: 2, gl: 1.1 }); } for (let i = 0; i < 12; i++) { const x = -57 + i * 10 + 3 * hash(i + 9), y = ry(x, 7, 5) - 1, h = 3 + 5 * hash(i + 3); for (const [d, k] of [[-1, 0.7], [0.1, 1], [1.1, 0.55]]) b.add(new THREE.CylinderGeometry(0.6, 0.62, h * k, 6), 0x7a3a62, { p: [x + d, y + h * k / 2, 2.5] }); } for (let i = 0; i < 16; i++) { const x = -58 + i * 7.6 + 3 * hash(i + 30); b.ell(i % 3 ? 0xff9226 : 0xffcf5a, [x, ry(x, 7, 5) - 0.6 - 1.6 * hash(i + 12), 3.4], [0.36, 0.26, 0.1], { gl: 1.4, seg: [6, 4] }); } },
};
const ry = (x, a, s) => a * (0.55 + 0.25 * Math.sin(x / 120 * TAU * 2 + s) + 0.2 * Math.sin(x / 120 * TAU * 5 + s * 2.3));
function ridge(b, col, k, a, s) { const g = new THREE.PlaneGeometry(120, 1, 40, 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), v = P.getY(i) + 0.5; P.setXYZ(i, x, v > 0.99 ? ry(x, a, s) : v < 0.01 ? -6 : ry(x, a, s) * v, (1 - v) * 3); } g.computeVertexNormals(); b.add(g, col, { g: 0.5 }); }

// ---------------------------------------------------------------------------
// Strook: vaste set instanties die rond de camera doorschuift
// ---------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color();
const TINT = { wit: [0xffffff], hoed: [0x8a6cff, 0xff9a4a, 0x35d0d8, 0xffb84e, 0xe86ad8, 0x5a9cff, 0xb468ff, 0xff86b8], zacht: [0xffffff, 0xdfe6ff, 0xffe2f2], voor: [0x30206a], voor1: [0x18305f], voor2: [0x3a1f5a], blauw: [0x58c8ff, 0x7a8aff, 0x46f0d0], moeras: [0xb8ff5a, 0xff8ae0, 0x9a7aff], ijs: [0xffffff, 0x9ec8ff, 0xb088f0], gloed: [0xff9226, 0xff8a6a, 0xffcf2e], huis: [0xffffff, 0xffb884, 0x8ae8f0, 0xffb0dc] };
const ONZ = new THREE.MeshBasicMaterial({ visible: false }), DECOR_VS = `attribute vec4 iT; uniform float uTime; varying vec2 vU; varying vec3 vT; varying float vD, vZ;
void main(){ vU = uv; vT = pow(max(iT.rgb, 0.0), vec3(0.4545)); vec4 o = modelMatrix * instanceMatrix[3], w = modelMatrix * instanceMatrix * vec4(position, 1.0); w.z = o.z; vZ = -o.z; vD = clamp((-o.z - 9.0) / 16.0, 0.0, 1.0); float s = o.z < -5.0 ? 17.8 / (17.8 - o.z) : 1.0; vec4 q = viewMatrix * w; q.xy *= s; q.y += 0.24 * w.z * step(5.0, -o.z); if (-o.z > 60.0) q.y -= max(0.0, cameraPosition.y - 11.0) * 0.55; gl_Position = projectionMatrix * q; }`, DECOR_FS = `varying vec2 vU; varying vec3 vT; varying float vD, vZ; uniform sampler2D map; uniform vec3 uHz, uL[9]; void main(){ vec4 c = texture2D(map, vU, -0.8); if (c.a < 0.004) discard; vec3 k = c.rgb * vT; k = mix(vec3(dot(k, vec3(0.3, 0.59, 0.11))), k, 0.80); k = mix(k, uL[3] * c.a, vZ < 5.0 ? 0.10 : 0.22); k = mix(k, uHz * c.a, vD * (vZ > 60.0 ? 0.80 : 0.52)); gl_FragColor = vec4(k, c.a); }`;
let _sid = 1;
class Strip {
  constructor(W, root, geo, o) {
    const n = this.n = o.n; this.o = o; this.world = W; this.id = _sid++; this.W = o.W; this.mesh = new THREE.InstancedMesh(geo, decorMats()[o.z[0] > -16 ? 1 : 0], n); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.name = o.name;
    this.it = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); const g2 = new THREE.BufferGeometry(); g2.index = geo.index; for (const k in geo.attributes) g2.setAttribute(k, geo.attributes[k]); this.mesh.geometry = g2; g2.setAttribute('iT', this.it); this.M = new Float32Array(n * 16); this.C = new Float32Array(n * 4); this.k = new Int32Array(n).fill(-99999); this.on = new Uint8Array(n); this.act = 0; this.near = o.z[0] > -16; this.mesh.renderOrder = -200 - (o.z[0] + o.z[1]) / 2;   // van voor naar achter tekenen: verre lagen betalen alleen de pixels die je ziet
    if (this.near) this.hull = decorSchil(this.mesh); root.add(this.mesh);
    onStyle((s) => { const t = 'd_' + o.name; if (s === 5 && !this.pm && TEK[t]) { const v = vel(t), g = new THREE.BufferGeometry(); g.index = v.geo.index; for (const k in v.geo.attributes) g.setAttribute(k, v.geo.attributes[k]); g.setAttribute('iT', this.it); this.pm = new THREE.InstancedMesh(g, platMat(DECOR_VS, v.tex, { ...G }, DECOR_FS), n); this.pm.instanceMatrix = this.mesh.instanceMatrix; this.pm.count = this.mesh.count; this.pm.frustumCulled = false; const z = (o.z[0] + o.z[1]) / 2; this.pm.renderOrder = z > 0 ? 2.3 : -180 + z * 0.1; this.mesh.add(this.pm); } if (this.pm) { this.vlak = s === 5; this.pm.visible = this.vlak; this.mat3 = this.mat3 || this.mesh.material; this.mesh.material = this.vlak ? ONZ : this.mat3; if (this.hull) this.hull.visible = s > 0 && !this.vlak; } });
  }
  update(cx, cy) {
    const { n, W, o } = this; let dirty = false; const step = W / n;
    for (let i = 0; i < n; i++) {
      const bx = (i + 0.5) * step + (o.ph || 0), k = Math.round((cx - bx) / W); if (k === this.k[i]) continue; this.k[i] = k; dirty = true;
      const h = hash(this.id * 17.3 + i * 3.7 + k * 9.1), h2 = hash(h * 311 + i), h3 = hash(h2 * 177 + k), x = bx + k * W + (o.jit === 0 ? 0 : (h - 0.5) * step * (o.jit ?? 0.7)), z = lerp(o.z[0], o.z[1], h2);
      let ok = (o.zone === undefined ? !(o.tot < this.world.zoneAt(x)) : this.world.zoneAt(x) === o.zone) && h3 < (o.p ?? 1); if (z > -22) { const m = o.y ? 26 : (o.rad || 0) * 1.05 + 3; for (const g of this.world.gates) if (x > g.x - m && x < g.x + g.dik + m) ok = false; } if (o.zone !== undefined && z > -12 && Math.abs(x - this.world.bordX()) < 6 + (o.rad || 0)) ok = false; if (o.keep) for (const [a, c] of o.keep) if (x > a && x < c) ok = false;
      this.on[i] = ok ? 1 : 0;
      if (ok) { const s = lerp(o.s[0], o.s[1], h3), y = o.y ? lerp(o.y[0], o.y[1], hash(h3 * 97)) : (o.y0 || 0); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, o.ry === undefined ? (h - 0.5) * 2 * (o.yaw ?? 0.5) : o.ry, (h2 - 0.5) * (o.lean ?? 0.08))), _s.set(o.flip !== false && h > 0.5 ? -s : s, s * (o.jit === 0 ? 1 : 0.92 + 0.16 * h2), s)); _m.toArray(this.M, i * 16); }
      const T = TINT[o.tint || 'wit']; _c.set(T[Math.floor(h2 * 0.999 * T.length)]); this.C[i * 4] = _c.r; this.C[i * 4 + 1] = _c.g; this.C[i * 4 + 2] = _c.b; this.C[i * 4 + 3] = h;
    }
    if (dirty) {   // alleen zichtbare zone-instanties naar de GPU
      const A = this.mesh.instanceMatrix.array, B = this.it.array; let a = 0; for (let i = 0; i < n; i++) if (this.on[i]) { for (let j = 0; j < 16; j++) A[a * 16 + j] = this.M[i * 16 + j]; for (let j = 0; j < 4; j++) B[a * 4 + j] = this.C[i * 4 + j]; a++; }
      this.act = this.mesh.count = a; if (this.hull) this.hull.count = a; if (this.pm) this.pm.count = a; this.mesh.instanceMatrix.needsUpdate = true; this.it.needsUpdate = true;
    }
    this.mesh.visible = this.act > 0 && this.vis !== false && (o.top === undefined || cy < o.top) && (o.bot === undefined || cy > o.bot);
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

// ---------------------------------------------------------------------------
// Texturen: één keer op de CPU geschilderd (geen ruis-berekeningen per pixel meer)
// ---------------------------------------------------------------------------
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, rx = true, ry = false) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = rx ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.wrapT = ry ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; return t; };
let _rs = 7; const rr = (a = 1, b) => { _rs = (_rs * 16807) % 2147483647; const u = _rs / 2147483647; return b === undefined ? u * a : a + (b - a) * u; };
const hexMix = (a, b, k) => '#' + new THREE.Color().setStyle(a, THREE.LinearSRGBColorSpace).lerp(new THREE.Color().setStyle(b, THREE.LinearSRGBColorSpace), k).getHexString(THREE.LinearSRGBColorSpace);
function fieldTex(z, i) {   // 22 × 22 m begroeiing, herhaalbaar
  const N = 512, [c, x] = canvas(N, N); _rs = 11 + i; x.fillStyle = z.g0; x.fillRect(0, 0, N, N); const W = (px, py, r, f) => { for (const a of [-N, 0, N]) for (const b of [-N, 0, N]) if (px + a > -r && px + a < N + r && py + b > -r && py + b < N + r) f(px + a, py + b); };
  for (let k = 0; k < 16; k++) { const r = rr(26, 64); W(rr(N), rr(N), r, (a, b) => { x.fillStyle = z.g1; x.beginPath(); x.ellipse(a, b, r, r * 0.42, 0, 0, 7); x.fill(); }); }
  if (i === 2) for (let k = 0; k < 6; k++) { const r = rr(28, 62), px = rr(N), py = rr(N); W(px, py, r * 1.3, (a, b) => { x.globalAlpha = 0.35; x.fillStyle = z.glow; x.beginPath(); x.ellipse(a, b, r * 1.12, r * 0.55, 0, 0, 7); x.fill(); x.globalAlpha = 1; x.fillStyle = '#0c3a34'; x.beginPath(); x.ellipse(a, b, r, r * 0.45, 0, 0, 7); x.fill(); x.globalAlpha = 0.8; x.strokeStyle = z.glow; x.lineWidth = 3; x.beginPath(); x.ellipse(a - r * 0.1, b - r * 0.05, r * 0.6, r * 0.2, 0, 3.3, 5.6); x.stroke(); }); }
  for (let k = 0; k < 46; k++) { const px = rr(N), py = rr(N), h = rr(7, 14), col = hexMix(z.g0, '#ffffff', 0.28); W(px, py, 16, (a, b) => { x.globalAlpha = 1; x.strokeStyle = col; x.lineWidth = 2.5; x.beginPath(); x.moveTo(a - 3, b); x.lineTo(a - 5, b - h * 0.7); x.moveTo(a, b); x.lineTo(a, b - h); x.moveTo(a + 3, b); x.lineTo(a + 6, b - h * 0.7); x.stroke(); }); }
  for (let k = 0; k < 14; k++) W(rr(N), rr(N), 6, (a, b) => { x.globalAlpha = 0.9; x.fillStyle = z.glow; x.beginPath(); x.arc(a, b, k % 3 ? 1.6 : 2.6, 0, 7); x.fill(); }); return tex(c, true, true);
}
function pathTex(z, i) {   // 24 × 5,6 m: vlakke weg, brede platen, harde donkere randen
  const w = 1024, h = 256, [c, x] = canvas(w, h); _rs = 71 + i; const ink = hexMix(z.path, '#0a0420', 0.80), lo = hexMix(z.path, '#1a0a50', 0.30), hi = hexMix(z.path, '#ffffff', 0.22); x.fillStyle = z.path; x.fillRect(0, 0, w, h);
  for (const [y, rh] of [[30, 54], [84, 68], [152, 82]]) { let px = 0; while (px < w - 10) { let bw = rr(120, 230); if (w - px - bw < 90) bw = w - px; if (rr() < 0.4) { x.fillStyle = rr() < 0.5 ? lo : hi; x.globalAlpha = 0.45; x.fillRect(px, y, bw, rh); x.globalAlpha = 1; } x.fillStyle = ink; x.globalAlpha = 0.55; x.beginPath(); x.moveTo(px, y); x.lineTo(px + 5, y); x.lineTo(px - 4 + rh * 0.12, y + rh); x.lineTo(px - 10 + rh * 0.12, y + rh); x.fill(); x.globalAlpha = 1; px += bw; } x.globalAlpha = 0.55; x.fillStyle = ink; x.fillRect(0, y + rh - 3, w, 4); x.globalAlpha = 1; }
  x.fillStyle = z.g0; x.fillRect(0, 0, w, 14); x.fillStyle = ink; x.fillRect(0, 14, w, 7); x.fillStyle = hi; x.fillRect(0, 21, w, 9); x.fillStyle = hexMix(z.path, '#1a0a50', 0.55); x.fillRect(0, 232, w, 16); x.fillStyle = ink; x.fillRect(0, 248, w, 8); return tex(c);
}
const k3 = () => rr() < 0.6;
// ---- getekende texturen voor de 2D-stijlen ----
const hx = (c) => '#' + c;
function weg2D(n, i) {   // pad als vlakke strook: 24 m × 5,6 m (in beeld ± 45 px hoog)
  const w = 1024, h = 256, [c, x] = canvas(w, h), L = LAND[n][i].map(hx), ink = n === 3 ? L[7] : '#' + INK[n][i]; _rs = 31 + i; x.fillStyle = L[6]; x.fillRect(0, 0, w, h); const wrap = (px, r, f) => { for (const a of [-w, 0, w]) if (px + a > -r && px + a < w + r) f(px + a); };
  if (n === 3) for (let k = 0; k < 60; k++) { const px = rr(w), y = rr(30, 200), l = rr(60, 200); x.globalAlpha = 0.16; x.strokeStyle = k % 2 ? '#ffffff' : L[7]; x.lineWidth = rr(8, 26); x.lineCap = 'round'; wrap(px, 220, (a) => { x.beginPath(); x.moveTo(a, y); x.lineTo(a + l, y + rr(-6, 6)); x.stroke(); }); } x.globalAlpha = 1;
  // losse stenen, half getekend
  for (let k = 0; k < 15; k++) { const px = (k + rr(0.1, 0.8)) * w / 15, y = [66, 112, 156][k % 3] + rr(-8, 8), bw = rr(34, 62), bh = rr(15, 21); wrap(px, 90, (a) => { x.fillStyle = i === 4 ? '#ff8a2e' : L[7]; x.globalAlpha = i === 4 ? (k % 3 ? 0.35 : 0.85) : n === 1 ? 0.55 : n === 2 ? 1 : 0.45; x.beginPath();   /* gebied 5: gloed onder de stenen */ x.ellipse(a, y + 6, bw * 0.5, bh, 0, 0, 7); x.fill(); x.globalAlpha = 1; x.fillStyle = n === 2 ? L[6] : hexMix(L[6], '#ffffff', 0.22); x.beginPath(); x.ellipse(a - 2, y - 2, bw * 0.46, bh * 0.82, 0, 0, 7); x.fill(); if (n === 1) { x.strokeStyle = ink; x.lineWidth = 3; x.save(); x.beginPath(); x.ellipse(a, y + 2, bw * 0.5, bh, 0, 0.2, 2.9); x.stroke(); x.restore(); } }); }
  if (n === 1) { x.fillStyle = L[7]; for (let r = 0; r < 3; r++) for (let a = 0; a < w / 8; a++) { x.beginPath(); x.ellipse(a * 8 + (r % 2) * 4, 176 + r * 17, 2.2 + r * 0.7, 6 + r * 2.6, 0, 0, 7); x.fill(); } }
  x.fillStyle = hexMix(L[6], '#ffffff', n === 2 ? 0 : 0.35); x.fillRect(0, 12, w, n === 1 ? 14 : 18); x.fillStyle = ink; x.fillRect(0, 0, w, n === 1 ? 15 : n === 2 ? 12 : 9); x.fillStyle = L[7]; x.fillRect(0, 218, w, 38); x.fillStyle = ink; x.fillRect(0, 212, w, n === 1 ? 13 : 8);
  if (i === 3) {   // sneeuwranden: een golvende richel achter de weg en een laagje op de voorste rand
    const golf = (y, a) => { x.beginPath(); x.moveTo(0, y); for (let k = 0; k <= 128; k++) { const t = k / 128 * TAU; x.lineTo(k * 8, y + a * (0.55 * Math.sin(t * 7) + 0.45 * Math.sin(t * 16 + 1) + 0.4 * Math.sin(t * 3 + 2))); } };
    const rand = (y, a, d, col) => { golf(y, a); for (let k = 128; k >= 0; k--) { const t = k / 128 * TAU; x.lineTo(k * 8, d(t)); } x.closePath(); x.fillStyle = col; x.fill(); };
    rand(38, 9, () => 9, ink); rand(31, 9, () => 9, '#a9bdec'); rand(22, 7, () => 9, '#e6eefc'); const v = (t) => 197 + 5 * Math.sin(t * 11) + 4 * Math.sin(t * 5 + 1); rand(238, 9, (t) => v(t) - 6, ink); rand(232, 9, v, '#a9bdec'); rand(220, 6, v, '#e6eefc');
  }
  return tex(c);
}
function gras2D(n) {   // alleen lijntjes, doorzichtig: 15 × 15 m
  const N = 512, [c, x] = canvas(N, N); _rs = 23; x.lineCap = 'round'; const T = (px, py, f) => { for (const a of [-N, 0, N]) for (const b of [-N, 0, N]) f(px + a, py + b); };
  for (let k = 0; k < 26; k++) { const px = rr(N), py = rr(N), h = rr(12, 22), d = k % 3 === 0; T(px, py, (a, b) => { x.strokeStyle = d ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.95)'; x.lineWidth = n === 1 ? 4.5 : 3.5; for (const [o, t] of [[-7, -10], [0, 0], [7, 11]]) { x.beginPath(); x.moveTo(a + o * 0.6, b); x.quadraticCurveTo(a + o, b - h * 0.6, a + t, b - h * (o ? 0.8 : 1.1)); x.stroke(); } }); }
  for (let k = 0; k < 9; k++) { const px = rr(N), py = rr(N), r = rr(26, 54); T(px, py, (a, b) => { x.fillStyle = 'rgba(0,0,0,.6)'; x.beginPath(); x.ellipse(a, b, r, r * 0.24, 0, 0, 7); x.fill(); }); } return tex(c, true, true);
}
/** de maan op de achtergrond: gaaf · vanaf tien klappen barsten met lava · na twintig vuurrood met een gloed eromheen */
function maanTeken(t, n, R, inkt) {
  const c = t.image, x = c.getContext('2d'), s = c.width / 384, m = 192; if (!t.gaaf) { t.gaaf = document.createElement('canvas'); t.gaaf.width = t.gaaf.height = c.width; t.gaaf.getContext('2d').drawImage(c, 0, 0); }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'copy'; x.drawImage(t.gaaf, 0, 0); x.setTransform(s, 0, 0, s, 0, 0); x.globalCompositeOperation = 'source-over'; const rood = n >= ROOD, k = Math.min(10, n - LAVA + 1);
  if (n >= LAVA) {
    if (rood) { x.globalCompositeOperation = 'copy'; x.fillStyle = 'rgba(255,60,20,.16)'; x.beginPath(); x.arc(m, m, 188, 0, 7); x.fill(); x.globalCompositeOperation = 'source-over'; for (const [r, q] of [[166, 'rgba(255,70,20,.24)'], [142, 'rgba(255,96,24,.42)'], [122, 'rgba(255,150,40,.60)']]) { x.fillStyle = q; x.beginPath(); for (let i = 0; i <= 90; i++) { const a = i / 90 * 6.2832, w = r + 5 * Math.sin(a * 9 + r) + 3 * Math.sin(a * 17); x.lineTo(m + Math.cos(a) * w, m + Math.sin(a) * w); } x.fill(); } x.fillStyle = inkt; x.beginPath(); x.arc(m, m, R + 6, 0, 7); x.fill(); x.fillStyle = '#d8261a'; x.beginPath(); x.arc(m, m, R, 0, 7); x.fill(); }
    x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip();
    if (rood) { x.fillStyle = '#8f1220'; x.beginPath(); x.arc(m, m, R, 0, 7); x.arc(m - 18, m - 16, R, 0, 7, true); x.fill('evenodd'); x.fillStyle = '#ff5a22'; x.beginPath(); x.arc(m, m, R * 0.58, 0, 7); x.fill(); for (const [a, b, r] of [[30, -34, 18], [-44, -14, 14], [6, 46, 22], [-14, -66, 10], [62, 22, 10]]) { x.fillStyle = '#a5141c'; x.beginPath(); x.arc(m + a, m + b, r, 0, 7); x.fill(); } }
    // de barsten lopen vanuit één punt naar buiten; elke klap een nieuwe en de oude worden breder
    const cx = m - 8, cy = m + 6, ver = rood ? R * 3 : R * (0.42 + 0.135 * k); maanNet ||= schollen(240, 240, 40, 5).map((p) => p.map(([a, b]) => [a + 72, b + 72]));
    trekNet(x, maanNet, (a, b) => { const l = Math.hypot(a - cx, b - cy), h = Math.atan2(b - cy, a - cx), r = ver * (0.72 + 0.28 * Math.sin(h * 3 + 1) + 0.16 * Math.sin(h * 5)); return rood ? Math.max(0.5, 1 - l / (R * 1.5)) : Math.pow(Math.max(0, 1 - l / r), 0.55); }, rood ? 11 : 10 + 0.3 * k, 1, rood ? '#5a0812' : '#9c2410');
    if (rood) { for (const [r, q] of [[27, inkt], [23, '#ff7a1e'], [16, '#ffd23a'], [9, '#fffbe0']]) { x.fillStyle = q; x.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, w = r * (i % 2 ? 1 : 0.78); x.lineTo(cx + Math.cos(a) * w, cy + Math.sin(a) * w); } x.fill(); } } x.restore();
    for (let i = 0; i < Math.max(0, n - 13); i++) { const h = i * 2.39996 + 0.4, d = R + 17 + (i * 7 % 5) * 6, r = 4 + (i * 5 % 4) * 2, a = m + Math.cos(h) * d, b = m + Math.sin(h) * d, V = (e) => { x.beginPath(); for (let j = 0; j < 7; j++) { const q = j / 7 * 6.2832 + i, w = (r + e) * (0.78 + 0.22 * Math.sin(j * 2.3 + i)); x.lineTo(a + Math.cos(q) * w, b + Math.sin(q) * w); } x.closePath(); }; V(3); x.fillStyle = '#1a0b38'; x.fill(); V(0); x.fillStyle = rood ? '#e8401c' : '#e9d6d2'; x.fill(); x.fillStyle = rood ? '#ffc23a' : '#ff7a1e'; x.beginPath(); x.arc(a - r * 0.2, b - r * 0.2, r * 0.36, 0, 7); x.fill(); }
  } t.needsUpdate = true;
}
function maan2D(n) {
  const N = 384, [c, x] = canvas(N * 3, N * 3), m = N / 2, R = 104, O = (a, b, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(m + a, m + b, r, 0, 7); x.fill(); }, K = [[30, -30, 20], [-38, -12, 15], [8, 40, 27], [-14, -64, 11], [-50, 40, 12], [66, 16, 9], [52, 56, 12]];
  x.scale(3, 3);      // scherp, ook als de maan het halve beeld vult
  if (n === 1) { x.strokeStyle = 'rgba(255,226,170,.55)'; x.lineCap = 'round'; for (const [r, k] of [[128, 30], [150, 36], [172, 42]]) for (let i = 0; i < k; i++) { const a = i / k * TAU; x.lineWidth = 9 - (r - 128) * 0.13; x.beginPath(); x.moveTo(m + Math.cos(a) * r, m + Math.sin(a) * r); x.lineTo(m + Math.cos(a) * r + 0.1, m + Math.sin(a) * r); x.stroke(); } O(0, 0, R + 7, '#160826'); O(0, 0, R, '#c49be6'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); O(-20, -18, R, '#fff0c4'); for (const [a, b, r] of K) { O(a, b, r, '#e2b8c8'); x.strokeStyle = '#160826'; x.lineWidth = 4; x.beginPath(); x.arc(m + a, m + b, r, 2.6, 5.6); x.stroke(); } x.restore(); }
  else if (n === 2) { O(13, 11, R, '#ff5a3c'); O(0, 0, R, '#fbe9cf'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); for (const [a, b, r] of K) O(a, b, r, '#ff8fa8'); x.globalAlpha = 1; for (let i = 0; i < 260; i++) { x.fillStyle = '#6a34a0'; x.fillRect(m + 20 + rr(100), m - 40 + rr(150), 2, 2); } x.restore(); }
  else if (n === 4) {      // potloodzon met losse stralen
    x.lineCap = 'round'; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + rr(-0.06, 0.06), r1 = 122, r2 = i % 2 ? 150 : 176; for (const o of [0, 0.03]) { x.strokeStyle = o ? '#ffcf3a' : '#e8982a'; x.lineWidth = o ? 7 : 9; x.beginPath(); x.moveTo(m + Math.cos(a + o) * r1, m + Math.sin(a + o) * r1); x.lineTo(m + Math.cos(a - o) * r2, m + Math.sin(a - o) * r2); x.stroke(); } }
    O(0, 0, R, '#ffd84a'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); x.globalAlpha = 0.5; for (let i = 0; i < 46; i++) { x.strokeStyle = i % 3 ? '#ffee9a' : '#f7ab2e'; x.lineWidth = rr(4, 9); const a = rr(-110, 60), b = rr(-90, 110); x.beginPath(); x.moveTo(m + a, m + b); x.lineTo(m + a + 60, m + b - 42); x.stroke(); } x.restore(); x.strokeStyle = '#2b2430'; x.lineWidth = 6; for (const [o, e] of [[0, 0], [3, 0.4]]) { x.beginPath(); x.ellipse(m + o, m - o * 0.6, R + o * 0.6, R - o, 0, e, e + 6.1); x.stroke(); }
  }
  else { O(0, 0, 176, 'rgba(255,236,214,.10)'); O(0, 0, 140, 'rgba(255,236,214,.14)'); O(0, 0, R + 5, '#8a62b0'); O(0, 0, R, '#e2c4e2'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); O(-16, -14, R, '#fff3dc'); for (const [a, b, r] of K) { O(a, b, r, '#edd0d6'); O(a + 2, b + 3, r * 0.8, '#f6dfdc'); } x.globalAlpha = 0.10; x.strokeStyle = '#a06ab0'; for (let i = 0; i < 40; i++) { x.lineWidth = rr(4, 10); const a = rr(-100, 80), b = rr(-90, 100); x.beginPath(); x.moveTo(m + a, m + b); x.lineTo(m + a + 34, m + b - 14); x.stroke(); } x.restore(); } return tex(c, false);
}
function wolk2D(n) {   // rood: 0 = lijn, 128 = schaduw, 255 = licht
  const [cv, x] = canvas(512, 256), P = [[120, 165, 50], [190, 125, 66], [275, 105, 76], [350, 135, 60], [412, 168, 42], [240, 170, 60], [320, 172, 50], [160, 178, 40]], lw = n === 1 ? 9 : n === 2 ? 0 : 6; const D = (e, col, ox = 0, oy = 0) => { x.fillStyle = col; for (const [a, b, r] of P) { x.beginPath(); x.arc(a + ox, b + oy, r + e, 0, 7); x.fill(); } };
  x.save(); x.beginPath(); x.rect(0, 0, 512, 208); x.clip(); if (lw) D(lw, 'rgb(0,0,0)'); D(0, 'rgb(128,0,0)'); x.globalCompositeOperation = 'source-atop'; x.beginPath(); for (const [a, b, r] of P) { x.fillStyle = 'rgb(255,0,0)'; x.beginPath(); x.arc(a - 7, b - 13, r - 7, 0, 7); x.fill(); } x.restore(); if (lw) { x.fillStyle = '#000'; x.fillRect(74, 204, 378, lw); } return tex(cv, false);
}
const starTex = () => { const N = 512, [c, x] = canvas(N, N); _rs = 5; x.fillStyle = '#000'; x.fillRect(0, 0, N, N); for (let i = 0; i < 230; i++) { const a = rr(6, N - 6), b = rr(6, N - 6), q = rr(); x.globalAlpha = 0.25 + 0.75 * q * q; x.fillStyle = ['#ffffff', '#ffe2c0', '#c8e4ff'][i % 3]; const r = q > 0.93 ? 2.1 : q > 0.6 ? 1.3 : 0.8; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); if (q > 0.95) { x.globalAlpha = 0.6; x.fillRect(a - 6, b - 0.5, 12, 1); x.fillRect(a - 0.5, b - 6, 1, 12); } } return tex(c, true, true); };
const moonTex = () => { const N = 384, [c, x] = canvas(N * 3, N * 3), m = N / 2, R = 92; x.scale(3, 3); let g = x.createRadialGradient(m, m, R * 0.9, m, m, N / 2); g.addColorStop(0, 'rgba(255,226,214,.50)'); g.addColorStop(0.35, 'rgba(210,150,255,.17)'); g.addColorStop(1, 'rgba(150,90,255,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N); g = x.createLinearGradient(m - R, m - R, m + R, m + R); g.addColorStop(0, '#fff6e2'); g.addColorStop(0.55, '#e6d2ee'); g.addColorStop(1, '#8f74c4'); x.fillStyle = g; x.beginPath(); x.arc(m, m, R, 0, 7); x.fill(); x.save(); x.clip(); for (const [a, b, r] of [[30, -28, 20], [-36, -12, 14], [10, 38, 26], [-12, -58, 10], [-46, 38, 11], [62, 14, 8], [48, 50, 12], [-4, 2, 7]]) { x.fillStyle = 'rgba(86,54,130,.34)'; x.beginPath(); x.arc(m + a, m + b, r, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,250,240,.35)'; x.lineWidth = 2; x.beginPath(); x.arc(m + a, m + b, r, 0.2, 2.2); x.stroke(); } x.restore(); return tex(c, false); };
const noiseTex = () => { const N = 64, d = new Uint8Array(N * N * 4); _rs = 3; for (let i = 0; i < d.length; i++) d[i] = rr(256); const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

// ---------------------------------------------------------------------------
// Lucht: verloop per hoekpunt + 1 sterren-textuur, als LAATSTE van alles wat dicht is getekend (alleen zichtbare pixels)
// ---------------------------------------------------------------------------
function makeSky() {
  const uCam = { value: new THREE.Vector2() }, uRood = { value: 0 }, uWeg = { value: 0 }, uSt = { value: 0 }, root = new THREE.Group(), g = new THREE.PlaneGeometry(2, 2, 1, 26), CL = 'float asp = projectionMatrix[1][1] / projectionMatrix[0][0];';
  const m = reg(new THREE.ShaderMaterial({ depthWrite: false, uniforms: { ...G, uCam, uRood, uWeg, map: { value: starTex() } }, vertexShader: `varying vec3 vY; varying vec2 vO; uniform vec3 uTop, uMid, uHor; uniform float uCamY; uniform vec2 uCam; varying vec3 vC; varying vec3 u; varying float vB; void main(){ vB = (1.2 + viewMatrix[3][1]) * projectionMatrix[1][1] * 0.1682; ${CL} float alt = clamp(uCamY / 110.0, 0.0, 1.6), y = position.y * 0.5 + alt * 1.55 + max(0.0, uCamY - 5.0) * 0.004;
  vec3 c = mix(uHor * 1.1, uMid, smoothstep(-0.02, 0.34, y)); c = mix(c, uTop, smoothstep(0.16, 0.72, y)); c = mix(c, vec3(0.008, 0.005, 0.04), smoothstep(0.8, 1.9, y)); vC = pow(c, vec3(0.4545)); vY = vec3(position.x * asp, position.y, y); vO = vY.xy; u = vec3((position.x * asp + uCam.x * 0.0016) * 0.75, (position.y + uCam.y * 0.006) * 0.75, smoothstep(0.16, 0.9, y)); gl_Position = vec4(position.xy, 1.0, 1.0); }`, fragmentShader: `varying float vB; varying vec3 vC, u, vY; uniform sampler2D map; uniform vec3 uL[9]; uniform vec2 uCam; uniform float uRood, uWeg;
${F2D}
// de ruimte: diep donkerblauw met nevelslierten, dubbel zoveel sterren, en heel in de verte een paar kleine planeten
vec3 bol(vec3 c, vec2 q, float R, vec3 a, vec3 b, float band) { float r = length(q); if (r > R + 0.012) return c; if (r > R - 0.004) return vec3(0.05, 0.02, 0.12); vec3 k = mix(a, b, step(0.0, sin(q.y / R * band + 0.6 * sin(q.x / R * 3.0)))); if (length(q - vec2(-0.22, 0.24) * R) > R * 0.93) k *= 0.62; return k; }
vec3 ruimte(vec3 c, vec2 p) { float r = smoothstep(105.0, 165.0, uCam.y); if (r <= 0.0) return c; vec2 d = vec2(uCam.x * 0.0006, uCam.y * 0.0030);
  vec3 z = vec3(0.030, 0.018, 0.095); vec2 n = p + d; float w = sin(n.x * 1.7 + 1.3 * sin(n.y * 2.1)) + sin(n.y * 2.6 - n.x * 1.1 + 2.0); z = mix(z, vec3(0.115, 0.045, 0.235), step(0.55, w)); z = mix(z, vec3(0.215, 0.070, 0.340), step(1.25, w));
  z = mix(z, vec3(1.0, 0.96, 0.86), step(0.30, texture2D(map, (n * 0.75) * 0.8).g)); z = mix(z, vec3(0.62, 0.86, 1.0), step(0.34, texture2D(map, (n * 0.75).yx * 1.3 + 0.37).g));
  vec2 q = p - vec2(-1.22, 0.50 - (uCam.y - 200.0) * 0.0004), e = vec2(q.x * 0.94 + q.y * 0.34, (-q.x * 0.34 + q.y * 0.94) * 3.6); float g = length(e); bool ring = g > 0.105 && g < 0.155; bool rand = abs(g - 0.105) < 0.007 || abs(g - 0.155) < 0.007; vec3 rc = rand ? vec3(0.05, 0.02, 0.12) : vec3(0.36, 0.90, 0.86);
  if (uWeg < 0.5) { if ((ring || rand) && e.y > 0.0) z = rc; z = bol(z, q, 0.070, vec3(1.0, 0.56, 0.30), vec3(0.96, 0.36, 0.42), 6.0); if ((ring || rand) && e.y <= 0.0) z = rc; }
  z = bol(z, p - vec2(-0.62, -0.30 - (uCam.y - 200.0) * 0.0003), 0.042, vec3(0.36, 0.62, 1.0), vec3(0.28, 0.46, 0.92), 4.0); z = bol(z, p - vec2(-1.62, -0.52 - (uCam.y - 200.0) * 0.0002), 0.030, vec3(0.46, 0.90, 0.62), vec3(0.30, 0.74, 0.56), 3.0); z = bol(z, p - vec2(-0.30, 0.72 - (uCam.y - 200.0) * 0.0002), 0.024, vec3(0.92, 0.62, 1.0), vec3(0.74, 0.42, 0.90), 3.0); return mix(c, z, r); }
// is de maan weg, dan hangt daar de planeet met de ring: de nieuwe grens. Hoe hoger je komt, hoe groter hij wordt
vec3 planeet(vec3 c, vec2 p) { if (uWeg < 0.5) return c; float h = uCam.y, b = smoothstep(420.0, 1080.0, h), S = 1.35 + 7.5 * b * b, d = 0.0065 / pow(S, 0.55); vec2 q = (p - vec2(0.62 + 0.25 * b, 0.48 + 0.18 * b + 4.2 * smoothstep(1020.0, 1190.0, h))) / S; if (length(q) > 0.19) return c;
  vec2 e = vec2(q.x * 0.94 + q.y * 0.34, (-q.x * 0.34 + q.y * 0.94) * 3.4); float g = length(e), r = length(q), R = 0.082; vec3 K = vec3(0.05, 0.02, 0.12), z = c; bool ring = g > 0.108 && g < 0.172, rand = abs(g - 0.108) < d * 1.5 || abs(g - 0.172) < d * 1.5; vec3 rc = rand ? K : g > 0.134 && g < 0.141 ? vec3(0.16, 0.50, 0.58) : g < 0.137 ? vec3(0.42, 0.94, 0.88) : vec3(0.72, 1.0, 0.92);
  if ((ring || rand) && e.y > 0.0) z = rc; if (r < R + d) { if (r > R - d) z = K; else { float w = sin(e.y * 26.0 + 0.7 * sin(q.x * 42.0)); z = w > 0.55 ? vec3(1.0, 0.78, 0.42) : w > -0.25 ? vec3(1.0, 0.54, 0.32) : vec3(0.93, 0.34, 0.44); if (length(q - vec2(-0.020, 0.022)) > R * 0.96) z *= 0.66; if (length((q - vec2(0.022, -0.020)) * vec2(1.0, 1.9)) < 0.017) z = vec3(0.78, 0.18, 0.36); } } if ((ring || rand) && e.y <= 0.0) z = rc;
  return mix(c, z, 0.80 + 0.20 * smoothstep(90.0, 180.0, h)); }
vec3 roodlucht(vec3 c) { float l = dot(c, vec3(0.30, 0.55, 0.15)); return mix(c, vec3(0.16 + 1.25 * l, 0.015 + 0.42 * l * l, 0.03 + 0.16 * l * l), uRood * 0.86); }
void main(){
#if STIJL > 0
  float y = vY.z; vec2 p = vY.xy; vec3 c = uL[2]; float st = step(0.30, texture2D(map, u.xy * 0.8).g) * step(0.24, y);   // vlakke luchtbanen
#if STIJL == 1
  y += 0.010 * sin(p.x * 4.0 + 1.0); c = mix(c, mix(uL[2], uL[1], 0.55), raster(p * 5.8, (y - 0.08) / 0.10)); c = mix(c, uL[1], raster(p * 5.8, (y - 0.20) / 0.12)); c = mix(c, uL[0], raster(p * 5.8, (y - 0.42) / 0.20));
#elif STIJL == 2
  c = mix(c, uL[1], step(0.13, y)); c = mix(c, uL[0], step(0.42 + 0.02 * sin(p.x * 3.0), y));
#else
  y += (texture2D(uTx, p * 0.35 + uCam * 0.0004).r - 0.5) * 0.10 + 0.012 * sin(p.x * 3.0); float a = 0.006; c = mix(c, mix(uL[2], uL[1], 0.42), smoothstep(-a, a, y - 0.12)); c = mix(c, mix(uL[2], uL[1], 0.78), smoothstep(-a, a, y - 0.19)); c = mix(c, uL[1], smoothstep(-a, a, y - 0.27)); c = mix(c, mix(uL[1], uL[0], 0.55), smoothstep(-a, a, y - 0.36)); c = mix(c, uL[0], smoothstep(-a, a, y - 0.55));
#endif
  c = mix(c, vec3(1.0, 0.95, 0.82), st * (STIJL == 4 ? 0.0 : 0.9)); float dal = vB - vY.y;   // onder de verste heuvelrij: dal in nevel, geen kale lucht
  if (dal > 0.0) c = mix(uL[3], uL[4], clamp(floor(dal * 9.0 + 0.25 * sin(vY.x * 2.3 + uCam.x * 0.004)) * 0.22, 0.0, 0.8));
  gl_FragColor = vec4(papier(planeet(roodlucht(ruimte(c, p)), p)), 1.0);
#else
  gl_FragColor = vec4(planeet(roodlucht(ruimte(vC + texture2D(map, u.xy).rgb * u.z, vY.xy)), vY.xy), 1.0);
#endif
}` }));
  const sky = new THREE.Mesh(g, m); sky.renderOrder = 900; root.add(sky);
  const mt0 = moonTex(), mt = {}; const moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...G, map: { value: mt0 }, uDof: { value: 0.34 }, uZicht: { value: 1 }, uLava: { value: 0 } }, vertexShader: `varying vec2 u; uniform float uCamY; void main(){ ${CL} u = uv; float a = min(uCamY / 110.0, 1.0), b = smoothstep(110.0, 400.0, uCamY), k = smoothstep(350.0, 480.0, uCamY), R = 0.42 + 0.22 * a + 2.1 * b * b; vec2 c = vec2(0.26 * asp + 0.10 * b, 0.50 - a * 0.05 + 0.25 * b + 3.6 * k);      // hoe dichter je bij hem komt, hoe groter de maan
 gl_Position = vec4((c.x + position.x * R) / asp, c.y + position.y * R, 0.9999, 1.0); }`, fragmentShader: 'varying vec2 u; uniform sampler2D map; uniform float uDof, uZicht, uTime, uLava; void main(){ vec4 q = texture2D(map, u); vec2 p = (u - 0.5) * 384.0; float r = length(p), hoek = atan(p.y, p.x), lv = step(0.6, q.r) * step(q.b, 0.32) * step(0.9, q.a); if (uLava > 0.5) { q.rgb *= 1.0 + lv * 0.26 * sin(uTime * 2.2 - r * 0.09); if (r < 104.0) { float s = dot(p / 104.0, vec2(-0.55, 0.62)); q.rgb = mix(q.rgb, q.rgb * vec3(0.52, 0.34, 0.62), (1.0 - lv) * 0.75 * smoothstep(0.10, 0.12, -s - 0.42 + 0.03 * sin(hoek * 9.0))); } else if (uLava > 1.5) q.a *= clamp(1.15 + 0.32 * sin(hoek * 11.0 + uTime * 1.3) * sin(hoek * 5.0 - uTime * 0.9) + 0.12 * sin(uTime * 5.0), 0.0, 1.6); } gl_FragColor = vec4(mix(q.rgb, vec3(0.45, 0.32, 0.72), uDof), q.a * uZicht); }' })); moon.renderOrder = -60; root.add(moon); let stand = 0; const zetStand = (k = stand) => { stand = k; const w = moon.material.uniforms.map.value, q = k < LAVA ? 0 : Math.min(ROOD, k); moon.material.uniforms.uDof.value = w.st === 4 || q ? 0 : 0.34; uWeg.value = isWeg(k) ? 1 : 0; moon.material.uniforms.uLava.value = k >= ROOD ? 2 : k >= LAVA ? 1 : 0; if ((w.hap || 0) === q) return; w.hap = q; maanTeken(w, q, w.st ? 104 : 92, ['#3a1650', '#160826', '#5a1020', '#4a1a50', '#2b2430', '#160826'][w.st || 0]); }; onStyle((n) => { moon.material.uniforms.uDof.value = n === 4 ? 0 : 0.34; const w = n ? mt[n] || (mt[n] = maan2D(n)) : mt0; w.st = n; moon.material.uniforms.map.value = w; zetStand(); });
  const aur = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 60, 5), reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...G, uCam }, vertexShader: `varying vec3 c; uniform float uCamY, uTime; uniform vec2 uCam; void main(){ float k = position.y + 0.5, x = position.x * 2.2 + uCam.x * 0.004, w = 0.28 * sin(x * 1.6 + uTime * 0.25) + 0.13 * sin(x * 3.7 - uTime * 0.4); float a = smoothstep(32.0, 62.0, uCamY) * (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.12, k + 0.02) * (0.6 + 0.4 * sin(x * 21.0 + uTime)); c = mix(vec3(0.15, 0.95, 0.70), vec3(0.75, 0.20, 1.0), k) * a * 0.62; gl_Position = vec4(position.x, 0.05 + w + k * 0.95, 0.9998, 1.0); }`, fragmentShader: 'varying vec3 c; void main(){\n#if STIJL > 0\n float l = max(c.g, c.b); gl_FragColor = vec4(c / max(l, 0.01) * floor(l * 7.0) / 7.0, 1.0);\n#else\n gl_FragColor = vec4(c, 1.0);\n#endif\n}' }))); aur.renderOrder = -59; root.add(aur);
  for (const o of root.children) o.frustumCulled = false; return { root, sky, moon, aur, uCam, zetStand, uRood, isWeg: () => uWeg.value > 0 };
}

// ---------------------------------------------------------------------------
// Grond: per zone één geschilderd veld en één pad (elk 1 textuur, nevel per hoekpunt). Naden vallen onder de vloer van de Reuzenzwam.
// ---------------------------------------------------------------------------
const UBL = { value: 0 }, USN = { value: 0 };   // USN: sneeuw op de weiden (gebied 4)
function makeGround() {
  const root = new THREE.Group(), strip = (rows) => { const p = [], I = []; rows.forEach((z, i) => { p.push(0, 0, z, 1, 0, z); if (i) { const a = i * 2 - 2; if (rows[i - 1] > z) I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); return g; };
  const back = [-2.75, -4.5, -8, -13, -20, -30, -44, -64, -95, -140, -200], gf = strip(back), g2 = strip([10, 6.5, 4.4, 2.85]); { const a = Array.from(gf.attributes.position.array), n = a.length / 3; a.push(...g2.attributes.position.array); const I = [...gf.index.array, ...Array.from(g2.index.array, (i) => i + n)]; gf.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); gf.setIndex(I); }
  const gp = strip([2.85, 0, -2.75]), segs = [];
  const mk = (map, tile, path) => reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, map: { value: map }, uX: { value: new THREE.Vector3() }, uBl: UBL }, vertexShader: `uniform vec3 uX, uHz; uniform float uK; varying vec2 u; varying vec4 f; void main(){ float x = mix(uX.x, uX.y, position.x), z = position.z; vec4 q = viewMatrix * vec4(x, 0.0, z, 1.0); ${path ? 'u = vec2((x - uX.z) / 24.0, 1.0 - (z + 2.75) / 5.6);' : 'u = vec2((x - uX.z) / 22.0, -z / 15.0);'} float k = 0.80 * clamp((-q.z - 30.0) / 34.0, 0.0, 1.0); f = vec4(uHz * k, (1.0 - k) * ${path ? '1.0' : '(1.0 - 0.30 * step(2.9, z))'}); gl_Position = projectionMatrix * q; }`, fragmentShader: 'uniform sampler2D map; uniform float uBl; varying vec2 u; varying vec4 f; void main(){\n#if STIJL > 0\n gl_FragColor = vec4(texture2D(map, u).rgb, 1.0);\n#else\n vec2 dx = dFdx(u), dy = dFdy(u); dx.x += uBl; gl_FragColor = vec4(textureGrad(map, u, dx, dy).rgb * f.a + f.rgb, 1.0);\n#endif\n}' /* bewegingsonscherpte langs de weg */ }));
  ZONES.forEach((z, i) => { const a = new THREE.Mesh(gf, mk(null, 22, false)), b = new THREE.Mesh(gp, mk(null, 24, true)); a.renderOrder = 100; b.renderOrder = 99; for (const m of [a, b]) { m.frustumCulled = false; root.add(m); } segs.push([a, b]); });
  // 2D-stijlen: weiden als vier uitgeknipte lagen met een getekende bovenrand (geen perspectief)
  const NC = 200, bp = [], bi = []; for (const l of [0, 1, 2, 3]) for (let i = 0; i <= NC; i++) { bp.push(i, 0, l, i, 1, l); if (i) { const a = (l * (NC + 1) + i - 1) * 2; bi.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setIndex(bi);
  const bm = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, map: { value: null }, uSn: USN }, vertexShader: `varying vec3 u; varying float vL; varying vec2 vO; void main(){ vO = vec2(0.0);
#if STIJL > 0
  float l = position.z, z0 = l < 0.5 ? 2.85 : l < 1.5 ? -7.1 : l < 2.5 ? -15.0 : -27.0, s = l < 0.5 ? 1.0 : 17.8 / (17.8 - z0), sp = 116.0 / (s * ${NC}.0), x = (floor(cameraPosition.x / sp) + position.x - ${NC / 2}.0) * sp;
  float top = l < 0.5 ? 0.05 + 0.05 * sin(x * 2.3) : (l < 1.5 ? 0.50 : l < 2.5 ? 0.75 : 1.2) + (0.10 + 0.10 * l) * sin(x * (0.50 - 0.09 * l) + l * 2.0) + 0.06 * l * sin(x * 0.93 + l), y = position.y < 0.5 ? top : cameraPosition.y - 24.0 / s;
  u = vec3(x, y, (top - y) * s); vL = l; vec4 q = vec4((x - cameraPosition.x) * s, (y - cameraPosition.y) * s, z0 - cameraPosition.z, 1.0); if (l > 0.5) q.y += 0.24 * z0; gl_Position = projectionMatrix * q;
#else
  gl_Position = vec4(2.0);
#endif
}`, fragmentShader: `varying vec3 u; varying float vL; uniform vec3 uL[9]; uniform sampler2D map; uniform float uSn;\n${F2D}\nvoid main(){
#if STIJL > 0
  vec3 c = vL < 0.5 ? uL[5] : vL < 1.5 ? uL[4] : vL < 2.5 ? mix(uL[4], uL[3], 0.42) : mix(uL[4], uL[3], 0.72); vec4 g = texture2D(map, u.xy / 15.0 + vL * 0.31); g.a *= vL < 1.5 ? 1.0 : 0.0;
#if STIJL == 1
  vec3 lijn = uInk; float lw = 0.085; if (vL > 0.5) c = mix(c, uL[5], 0.75 * raster(u.xy, clamp((u.z - 0.45) * 0.35, 0.0, 0.62)));
#elif STIJL == 2
  vec3 lijn = uL[8]; float lw = vL < 0.5 ? 0.0 : 0.05;
#else
  c *= 1.0 + (texture2D(uTx, u.xy * vec2(0.10, 0.22)).r - 0.5) * 0.22; vec3 lijn = c * 0.55; float lw = 0.055;
#endif
  c = mix(c, g.r > 0.5 || vL < 0.5 ? mix(c, uL[4] + 0.10, 0.75) : c * 0.62, step(0.5, g.a)); if (u.z < lw + 0.10 && u.z >= lw) c = mix(c, vec3(1.0), STIJL == 2 ? 0.0 : 0.16); if (uSn > 0.0 && u.z < uSn * (vL < 0.5 ? 0.24 : 0.50 + 0.16 * sin(u.x * 1.3 + vL) + 0.09 * sin(u.x * 3.1))) c = mix(vec3(0.72, 0.80, 0.96), uL[3], vL < 1.5 ? 0.16 : vL < 2.5 ? 0.42 : 0.66); if (u.z < lw) c = lijn; gl_FragColor = vec4(papier(c), 1.0);
#endif
}` })); const banden = new THREE.Mesh(bg, bm); banden.frustumCulled = false; banden.renderOrder = 101; root.add(banden); const P2 = {}; let P0 = null;   // schilder alleen wat de gekozen stijl nodig heeft
  onStyle((n) => { banden.visible = n > 0; if (n && !P2[n]) P2[n] = [...ZONES.map((_, i) => weg2D(n, i)), gras2D(n)]; if (!n && !P0) P0 = ZONES.map((z, i) => [fieldTex(z, i), pathTex(z, i)]); segs.forEach((q, i) => { if (!n) q[0].material.uniforms.map.value = P0[i][0]; q[1].material.uniforms.map.value = n ? P2[n][i] : P0[i][1]; }); if (n) bm.uniforms.map.value = P2[n][NZ]; });
  return { root, banden, update(cx, gates) { const nw = Math.min(NZ - 1, gates.length); for (let i = 0; i < NZ; i++) { if (i > nw) { segs[i][0].visible = segs[i][1].visible = false; continue; } const x0 = Math.max(cx - 270, i ? gates[i - 1].x + gates[i - 1].dik / 2 : -1e6), x1 = Math.min(cx + 270, i < nw ? gates[i].x + gates[i].dik / 2 : 1e6), on = x1 > x0; for (let j = 0; j < 2; j++) { const m = segs[i][j]; m.visible = on && !(ST.n && !j); if (on) { const t = j ? 24 : 22; m.material.uniforms.uX.value.set(x0, x1, Math.floor(cx / t) * t); } } } } };
}

// ---------------------------------------------------------------------------
// Wolken (1 textuur, kleur per hoekpunt) en vonkjes in de lucht
// ---------------------------------------------------------------------------
function cloudTex() {
  const [cv, x] = canvas(256, 128); x.scale(0.5, 0.5); const puffs = [[120, 165, 58], [190, 125, 74], [275, 105, 84], [350, 135, 68], [412, 172, 48], [240, 175, 66], [320, 180, 56], [160, 185, 46]];
  for (const [a, b, r] of puffs) { x.fillStyle = 'rgb(40,0,0)'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } for (const [a, b, r] of puffs) { const g = x.createRadialGradient(a - r * 0.25, b - r * 0.35, r * 0.2, a, b, r); g.addColorStop(0, 'rgba(120,0,0,.9)'); g.addColorStop(0.75, 'rgba(70,0,0,.6)'); g.addColorStop(1, 'rgba(40,0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,0,0,.75)'; x.lineWidth = 7; x.globalCompositeOperation = 'source-atop'; x.beginPath(); x.arc(a, b, r - 2, 3.5, 5.3); x.stroke(); x.globalCompositeOperation = 'source-over'; }
  x.globalCompositeOperation = 'destination-out'; const f = x.createLinearGradient(0, 185, 0, 238); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = f; x.fillRect(0, 180, 512, 80); return tex(cv, false);
}
function makeClouds(N) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, -1, 0.5, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(N * 4), z = new Float32Array(N); for (let i = 0; i < N; i++) { z[i] = -lerp(12, 80, fr(i * 0.618)); a[i * 4] = hash(i + 0.3); a[i * 4 + 1] = hash(i + 5.1); a[i * 4 + 2] = 0.7 + 0.8 * hash(i + 9.4); a[i * 4 + 3] = hash(i + 2.2); }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iZ', new THREE.InstancedBufferAttribute(z, 1)); g.instanceCount = N; const map = cloudTex(), uCam = { value: new THREE.Vector2() };
  const m = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...G, map: { value: map }, uCam }, vertexShader: `attribute vec4 iA; attribute float iZ; uniform vec2 uCam; uniform float uTime; uniform vec3 uTop, uMid, uHor; varying vec2 u; varying vec3 lo, hi; varying float vA; uniform vec3 uL[9];
${LAAG}
void main(){ float D = 21.0 - iZ, W = D * 1.75 + 26.0, H = 74.0; float x = iA.x * W + uTime * (0.4 + iA.w * 0.8); x = mod(x - uCam.x + W * 0.5, W) - W * 0.5 + uCam.x; float y = iA.y * H; y = mod(y - uCam.y + H * 0.5, H) - H * 0.5 + uCam.y; float S = (3.4 + 0.08 * -iZ) * iA.z * 1.3; u = uv; vA = smoothstep(14.0, 23.0, y) * 0.95 * (1.0 - 0.45 * smoothstep(85.0, 130.0, y));
 lo = pow(mix(uMid, uTop, 0.45) * 1.1, vec3(0.4545)); hi = pow(mix(uHor, vec3(0.8, 0.75, 1.0), 0.35), vec3(0.4545)); gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : laag(vec3(x + position.x * S * (iA.w > 0.5 ? 1.0 : -1.0), y + position.y * S, iZ));
#if STIJL > 0
 lo = mix(uL[1], uL[0], 0.25); hi = mix(uL[1], uL[2], STIJL == 2 ? 1.0 : 0.45); vA = step(0.4, vA);
#endif
}`,
    fragmentShader: 'varying vec2 u; varying vec3 lo, hi; varying float vA; uniform sampler2D map; uniform vec3 uInk; void main(){ vec4 t = texture2D(map, u);\n#if STIJL > 0\n gl_FragColor = vec4(t.r < 0.25 ? (STIJL == 3 ? lo * 0.6 : uInk) : t.r < 0.75 ? lo : hi, smoothstep(0.4, 0.6, t.a) * vA);\n#else\n gl_FragColor = vec4(mix(lo, hi, t.r), t.a * vA);\n#endif\n}' })); const W2 = {}; onStyle((n) => { m.uniforms.map.value = n ? W2[n] || (W2[n] = wolk2D(n)) : map; });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -3; return { mesh, uCam, tex: map, N };
}
function makeFlies(N) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = hash(i * 1.37 + 0.2); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
  const u = { uCam: { value: new THREE.Vector2() }, uSp: { value: 0 }, uCol: { value: new THREE.Color() } };
  const m = reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, ...u }, vertexShader: `attribute vec4 iA; uniform vec2 uCam; uniform float uTime, uSp; varying vec2 q; varying float a;
${LAAG}
void main(){ float z = mix(3.0, -30.0, iA.z), W = (21.0 - z) * 1.6 + 6.0, H = (21.0 - z) * 0.8 + 3.0; vec2 b = iA.xy * vec2(W, H) + vec2(sin(uTime * (0.8 + iA.w) + iA.x * 40.0), cos(uTime * (0.9 + iA.y) + iA.w * 30.0)) * 0.7; b = mod(b - uCam + vec2(W, H) * 0.5, vec2(W, H)) - vec2(W, H) * 0.5 + uCam;
 a = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (2.5 + 3.0 * iA.w) + iA.x * 50.0), 2.0)) * smoothstep(0.1, 0.7, b.y); q = position.xy; float s = 0.055 + 0.075 * iA.w; gl_Position = laag(vec3(b.x + position.x * s * (1.0 + uSp * 5.0), b.y + position.y * s / (1.0 + 0.5 * uSp), z)); }`, fragmentShader: 'varying vec2 q; varying float a; uniform vec3 uCol; void main(){ float k = max(0.0, 1.0 - dot(q, q)); \n#if STIJL > 0\n gl_FragColor = vec4(uCol * step(abs(q.x) + abs(q.y), 0.8) * step(0.45, a), 1.0);\n#else\n gl_FragColor = vec4((uCol + k * 0.4) * k * a, 1.0);\n#endif\n }' }));
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; return { mesh, u, N };
}

// ---------------------------------------------------------------------------
// REUZENZWAM: één gigantische paddenstoel (90–180 m) over de weg.
//   huid    gemodelleerde steelwand (24 m breed) aan voor- en achterkant; scheurt open (gat + omgekrulde flappen) en laat dan de doorsnede vrij
//   vlees   platte doorsnede + vloer; de gegeten gang komt uit een kleine afstands-textuur (0,5 m per punt), de rest is lijnwerk in de shader
//   hoed    lamellen en koepel boven 23 m, vorm in de vertex-shader (past zich aan de dikte aan)
//   vondsten munten, kristallen en gloeibollen in het vlees; weg zodra hun plek gegeten is
//   verte   dezelfde zwam klein aan de horizon, groeit als je nadert
// Er is één set meshes; die hoort steeds bij de dichtstbijzijnde zwam.
// ---------------------------------------------------------------------------
const KOL = 2, RIJ = 1, RIJEN = 24, HOED = 11, HB = 24, HX = ZWAM_HX;   // meters per kolom / rij, aantal rijen, overstek van de hoed, breedte van het huidstuk
const TP = 0.5, TX0 = -2, TY0 = -2, TH = 58, TK = 40;     // gang-textuur: m per punt, oorsprong, hoogte, waarde per meter
const STUK = 2.5;                                         // zo breed blijft de huid na het openscheuren aan de rand staan
const Z_VL = -2.8, VZ = 20;
// rollen van de huid (aB): 0 ribbel, 1 groef, 2 schub, 3 hoedje, 4 steeltje, 5 mos, 6 plooi, 7 donker, 8 oog, 9 kraag, 10 kraagrand
const ZWAM = [
  { huid: ['ffd0a8', 'e8987a', 'fff0d8', 'ff4b4b', 'fff0d8', '3fb060', 'ff8a6a', '4a2a6e', 'ffcf2e', 'fff0d8', 'ff8a6a'],
    vlees: ['ffc793', 'fff0d2', 'ffd9b0', 'ffb08c', 'dc9c78', 'ffb51e'], gang: ['5c1c40', '7a2a4c', '3c0f34'], hoed: ['f03c40', 'a81c4c', 'fff2d4', 'dba9a4', 'ffd9b4', 'c87a78'], vloer: ['e8a878', 'c07c66'] },
  { huid: ['4a90ff', '4452ff', '25e6d2', '25e6d2', 'fff0d8', '1f8a80', '4a90ff', '1f0f4a', 'ffcf2e', 'b4c0d8', '25e6d2'],
    vlees: ['86b8f4', 'e2f3f4', 'b4ecea', '7ccdf0', '6fa3d8', '18e8d4'], gang: ['1a2468', '27388c', '0f1548'], hoed: ['2458e0', '1a2f98', '3af0dc', '1797a8', 'c4e6f4', '5a86c8'], vloer: ['7aa4e4', '4a68b8'] },
  { huid: ['b088f0', '7a3cf0', 'a6f23a', 'a6f23a', 'fff0d8', '3fb060', 'b088f0', '2a1048', 'ffcf2e', 'fff0d8', 'a6f23a'],
    vlees: ['c49cf0', 'f3ecd6', 'dff2a0', 'b8e45c', 'b89cc8', 'b8ff2a'], gang: ['3a1458', '55207c', '260a40'], hoed: ['7e30d8', '4a1c98', 'b4f63a', '5a9c34', 'f0e2f4', 'a07cc8'], vloer: ['b08ad4', '7a549c'] },
  { huid: ['b4c0d8', '7c98e4', 'ffffff', '4a90ff', '4a90ff', 'ffffff', 'b4c0d8', '14224a', 'ffffff', '4a90ff', 'ffffff'],
    vlees: ['cfe0fb', 'f2f6ff', 'dce8fc', 'bccff4', '93a8da', 'ff8fc4'], gang: ['2a2c68', '3e4290', '181c48'], hoed: ['a4c4f4', '5c7cd0', 'ffffff', 'b4c8f0', 'e2ecfc', '8aa2d6'], vloer: ['bcd0f4', '7f98d4'] },
  { huid: ['8a2f52', 'ff8a2e', '4a2a6e', 'ff9226', 'ff9226', '4a2a6e', '8a2f52', '240818', 'ff9226', '4a2a6e', 'ff9226'],
    vlees: ['c04a3c', 'f0a070', 'e28860', 'cc6048', '94343a', 'ffd84a'], gang: ['3c1228', '581c30', '260a1c'], hoed: ['8a2438', '4a1030', 'ff9a3a', 'c8502c', 'f0b488', '8c4a50'], vloer: ['a85044', '6c2c3a'] },
];
// plat: de Reuzenzwam in de verte
teken(Object.fromEntries(ZWAM.map((z, i) => ['d_verte' + i, { ppu: 44, delen: [[0, (P0) => {
  const op = (y) => y > 2.9 ? y + 2.6 : y, pt = (L) => L.map((q) => [q[0], op(q[1]), ...q.slice(2)]), P = { vorm: (L, ...r) => P0.vorm(pt(L), ...r), lijn: (L, ...r) => P0.lijn(pt(L), ...r), rand: (L, ...r) => P0.rand(pt(L), ...r), glans: (x, y, ...r) => P0.glans(x, op(y), ...r), binnen: (L, f) => P0.binnen(pt(L), (Q) => f({ stip: (x, y, ...r) => Q.stip(x, op(y), ...r) })) };      // lange steel: alles boven de kraag schuift omhoog
  const h = (a, k) => '#' + z[a][k], lijn = donker(h('hoed', 1), 0.75), steel = [[-3.4, -0.5, 1], [-2.75, 0.8], [-2.35, 2.4], [-2.5, 4.9, 1], [2.5, 4.9, 1], [2.35, 2.4], [2.75, 0.8], [3.4, -0.5, 1]], kap = [[-6.2, 4.7], [-5.9, 6.5], [-4.2, 8.3], [-1.6, 9.2], [1.6, 9.2], [4.2, 8.3], [5.9, 6.5], [6.2, 4.7], [4.6, 4.15], [2.2, 4.62], [0, 4.4], [-2.3, 4.66], [-4.6, 4.15]];
  P.vorm(steel, h('huid', 0), { ink: 0.10, lijn, diep: 0.2 }); for (const x of [-1.5, -0.6, 0.35, 1.2]) P.lijn([[x * 1.15, 0.3 + Math.abs(x) * 0.3], [x, 1.8], [x * 1.05, 3.5]], 0.08, donker(h('huid', 0), 0.5), { punt: 1 });
  P.vorm([[-2.9, 3.35], [-1.6, 3.1], [-0.5, 3.32], [0.6, 3.06], [1.7, 3.3], [2.9, 3.1], [2.6, 3.9], [0, 4.1], [-2.6, 4.0]], h('hoed', 4), { ink: 0.08, lijn });
  P.vorm([[-5.2, 4.7], [-2.4, 3.95], [0, 3.8], [2.4, 3.95], [5.2, 4.7], [0, 5.1]], h('hoed', 3), { ink: 0.08, lijn, schaduw: false }); for (let k = -6; k < 7; k++) P.lijn([[k * 0.38, 4.0], [k * 0.72, 4.6]], 0.06, donker(h('hoed', 3), 0.55));
  P.vorm(kap, h('hoed', 0), { ink: 0.12, lijn, diep: 0.15, licht: lichter(h('hoed', 0), 0.25) });
  P.binnen(kap, (Q) => { for (const [x, y, a, b, r] of [[-1.0, 7.3, 1.15, 0.8, 0.1], [2.4, 7.7, 0.85, 0.55, -0.4], [-3.7, 7.0, 0.7, 0.65, 0.6], [4.4, 6.0, 0.7, 0.9, 0.3], [1.2, 5.75, 0.6, 0.42, 0], [-2.7, 5.5, 0.62, 0.45, 0], [-5.4, 5.4, 0.42, 0.62, 0.2], [0.4, 8.75, 0.6, 0.26, 0], [2.95, 5.05, 0.4, 0.26, 0]]) { Q.stip(x + 0.09, y - 0.1, a, b, donker(h('hoed', 2), 0.4), r); Q.stip(x, y, a * 0.95, b * 0.93, h('hoed', 2), r); } }); P.rand(kap, 0.12, lijn); P.glans(-4.1, 7.7, 1.7, 0.75, 0.24, 0.6);
  for (let k = 0; k < 7; k++) P.vorm([[-3.4 + k * 1.05, -0.5], [-3.3 + k * 1.05, 0.25 + 0.2 * (k % 2)], [-2.8 + k * 1.05, 0.45 + 0.2 * (k % 2)], [-2.3 + k * 1.05, 0.2 + 0.2 * (k % 2)], [-2.2 + k * 1.05, -0.5]], h('huid', 5), { ink: 0.07, lijn });
}]] }])));
const srgb = (h) => new THREE.Vector3(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
const ZK = ZWAM.map((z) => ({ huid: z.huid.map(srgb), vlees: z.vlees.map(srgb), gang: z.gang.map(srgb), hoed: z.hoed.map(srgb), vloer: z.vloer.map(srgb) }));
const VERTIN = (g) => new THREE.Color().setRGB(...srgb(g).toArray(), THREE.LinearSRGBColorSpace).convertSRGBToLinear();
// gedeeld door alle zwam-shaders
const ZU = { ...G, uNo: { value: null }, uSdf: { value: null }, uX: { value: 0 }, uDik: { value: 100 }, uTW: { value: 100 }, uSh: { value: 0 }, uVers: { value: new THREE.Vector3() } };
const PLAT = `varying vec2 vO; vec4 plat(vec2 q, float z) { vec4 a = projectionMatrix * viewMatrix * vec4(q, 0.0, 1.0), b = projectionMatrix * viewMatrix * vec4(q, z, 1.0); a.z = b.z / b.w * a.w; vO = q; return a; }`;   // beeldplek van z = 0, diepte van z
const ZFS = `uniform float uTime, uX, uDik, uTW; uniform sampler2D uNo;
float sn(vec2 p) { return 0.5 + 0.25 * (sin(p.x * 1.3 + 1.7 * sin(p.y * 0.9 + 0.6)) + sin(p.y * 1.15 + 1.4 * sin(p.x * 0.75 + 2.0))); }
#define vn(p) texture2D(uNo, (p) * 0.015625).r
float h21(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y); }
float stip(vec2 p, float k) { vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p * 6.4; float r = length(fract(g) - 0.5), a = fwidth(g.x) * 0.9; return smoothstep(-a, a, k * 0.76 - r); }
`;
const INKT = `#if STIJL > 0
#define LIJNK uInk
#else
#define LIJNK vec3(0.086, 0.031, 0.149)
#endif
`;

// ---------------- vlees ----------------
function maakVlees() {
  const p = [], I = [], quad = (k, y0, y1, z0, z1) => { const n = p.length / 4; for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) p.push(u, v ? y1 : y0, v ? z1 : z0, k); I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); };
  quad(1, -3.2, 0, 2.87, 2.87); quad(2, 0, 0, 2.86, -2.76); quad(0, 0, 27 + HX, Z_VL, Z_VL);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.filter((_, i) => i % 4 < 3), 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(p.filter((_, i) => i % 4 === 3), 1)); g.setIndex(I);
  const V = () => Array.from({ length: 6 }, () => new THREE.Vector3()), u = { uV: { value: V() }, uGk: { value: V().slice(3) }, uVl: { value: V().slice(4) }, uGat: { value: new THREE.Vector4(0, 0, 0, 0) }, uBast: { value: V().slice(3) }, uDicht: { value: 1 }, uBas: { value: 0 } };
  const m = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...ZU, ...u }, vertexShader: `attribute float aK; uniform float uX, uDik, uSh, uTime; varying vec2 vP; varying float vK; ${PLAT}
void main() { vK = aK; float x = aK < 0.5 ? mix(-0.35, uDik + 0.35, position.x) : mix(-1.0, uDik + 1.0, position.x); vP = vec2(x, aK < 0.5 ? position.y : aK < 1.5 ? position.y - 3.0 : position.z);
  if (aK < 0.5) { gl_Position = plat(vec2(uX + x + uSh * 0.05 * sin(uTime * 90.0), position.y), position.z); } else { gl_Position = projectionMatrix * viewMatrix * vec4(uX + x, position.yz, 1.0); gl_Position.z -= 0.0016 * gl_Position.w; vO = vP; } }`,
  fragmentShader: `varying vec2 vP; varying float vK; ${ZFS} ${F2D} ${INKT}
uniform sampler2D uSdf; uniform vec3 uV[6], uGk[3], uVl[2], uVers, uBast[3]; uniform vec4 uGat; uniform float uDicht, uBas;
float gang(vec2 p) { return (texture2D(uSdf, vec2((p.x - ${TX0.toFixed(1)}) / ${TP} / uTW, (p.y - ${TY0.toFixed(1)}) / ${(TP * TH).toFixed(1)})).r - 0.50196) * ${(255 / TK).toFixed(3)}; }
float gat(vec2 p, vec2 g, float x) { return g.y <= 0.0 ? 9.0 : length(vec2(max(abs(p.x - x) - 1.6, 0.0), p.y - g.x)) - 1.9 * g.y; }
void main() {
  vec2 p = vP; vec3 ink = LIJNK, c;
  if (vK > 0.5) {   // zwamvloer
    float rx = min(p.x + 0.5, uDik + 0.5 - p.x), n = vn(vec2(p.x * 0.8, p.y * 0.8)), e = rx - 0.7 * vn(vec2(p.y * 1.7, 3.0)); if (e < 0.0) discard;
    if (vK > 1.5) { c = mix(uVl[0], mix(uVl[0], uV[1], 0.32), step(0.60, n)); c = mix(c, uVl[1], step(n, 0.30)); vec2 q = vec2(p.x / 2.6 + floor(p.y / 1.2) * 0.37, p.y / 1.2), k = floor(q), f = (fract(q) - 0.5) * vec2(2.6, 1.2); float h = h21(k + 3.0), r = length((f - vec2((h - 0.5) * 1.2, 0.0)) * vec2(1.0, 2.2)) - 0.16 - 0.40 * fract(h * 7.0); if (h > 0.45) c = mix(c, r < -0.07 ? uVl[1] : ink, step(r, 0.0)); c = mix(c, ink, step(p.y, -2.62) + step(2.72, p.y)); c = mix(c, mix(uVl[0], vec3(1.0), 0.45), step(2.52, p.y) * step(p.y, 2.72)); }
    else { float y = p.y + 3.0; c = mix(uVl[1], uVl[1] * 0.72, stip(p, clamp(-y * 0.9 - 0.1, 0.0, 1.0))); c = mix(c, uVl[0], step(0.0, y + 0.42 + 0.35 * n)); float h = abs(y + 0.42 + 0.35 * n); c = mix(c, ink, step(h, 0.045)); }
    c = mix(c, ink, step(e, 0.10)); gl_FragColor = vec4(c, 1.0); return;
  }
  { float rx = min(p.x, uDik - p.x) + 0.22 * sin(p.y * 2.3) + 0.12 * sin(p.y * 5.1); if (rx < -0.05) discard; if (rx < 0.10) { gl_FragColor = vec4(ink, 1.0); return; } }
  {   // de buitenkant: overal waar hij nog dicht is, en altijd hoog boven je gang, zie je bast met plooien en schubben
    float rw = 0.8 * sin(p.x * 0.7) + 0.5 * sin(p.x * 1.9 + 1.0), rl = 27.5 + rw, ro = uBas > 0.5 ? -2.6 + rw * 0.7 : -99.0, py = p.y - uBas; if (uDicht > 0.5 || py > rl || py < ro) {
      float a = p.x / 2.55 + 0.17 * sin(p.y * 0.30 + p.x * 0.13) + 0.08 * sin(p.y * 0.77 + p.x * 0.5), f = fract(a), i = floor(a), h = h21(vec2(i, 3.0)), lijn = 0.035 + 0.030 * sin(p.y * 0.45 + h * 20.0); c = mix(uBast[0], uBast[1], stip(p, clamp((f - 0.55) * 1.9, 0.0, 0.85))); c = mix(c, uBast[1], step(f, 0.13)); c = mix(c, ink, step(f, lijn));
      float g2 = fract(a * 3.0 + 0.2); c = mix(c, uBast[1], step(abs(g2 - 0.5), 0.05) * step(0.55, sin(p.y * 0.9 + i * 2.4 + h * 9.0)));
      vec2 q = p / vec2(5.4, 4.6); q.x += floor(q.y) * 0.43; vec2 k = floor(q), w = (fract(q) - 0.5) * vec2(5.4, 4.6); float h2 = h21(k + 51.0); w -= (vec2(fract(h2 * 13.0), fract(h2 * 31.0)) - 0.5) * vec2(3.0, 2.6); float R = 0.25 + 0.42 * fract(h2 * 7.0), r = length(w * vec2(0.8, 1.35)) - R; if (h2 > 0.45) { c = mix(c, ink, step(r, 0.075)); c = mix(c, mix(uBast[2], uBast[1], 0.35 * step(w.y, -0.12 * R)), step(r, 0.0)); }
      c = mix(c, uBast[1], stip(p, clamp((p.y - ${(18+HX).toFixed(1)}) * 0.16, 0.0, 0.9))); if (uDicht < 0.5) c = mix(c, ink, max(step(abs(py - rl), 0.16), step(abs(py - ro), 0.16))); gl_FragColor = vec4(c, 1.0); return; } p.y -= uBas; }
  float n1 = 0.5 * vn(p * 1.15) + 0.5 * sn(p * 1.3), n2 = vn(p * vec2(3.0, 0.42) + 17.0), rf = (n1 - 0.5) * 0.36 + 0.035 * sin(p.x * 9.0 + n2 * 5.0) * sin(p.y * 8.0);
  float d = min(gang(p), min(gat(p, uGat.xy, 0.9), gat(p, uGat.zw, uDik - 0.9))) + rf, aa = fwidth(p.y);
  float vers = uVers.z * smoothstep(4.5, 0.5, distance(p, uVers.xy));
  if (d < 0.0) {   // gegeten: donkere achterwand, dikke snijrand onderaan, slagschaduw bovenaan
    float o = gang(p + vec2(0.16, -0.55)) + rf, b = gang(p + vec2(-0.25, 0.9)) + rf; if (uGat.y > 0.0 && p.x < 3.4 && abs(p.y - uGat.x) < 2.2 || uGat.w > 0.0 && p.x > uDik - 3.4 && abs(p.y - uGat.z) < 2.2) { o = -1.0; b = -1.0; }
    c = mix(uGk[0], uGk[1], smoothstep(0.62, 0.62 + aa, n2) * step(0.35, n1)); float sch = clamp((b + 0.55) * 1.1, 0.0, 1.0); c = mix(c, uGk[2], stip(p, sch));
    float l = step(0.0, o) * step(-0.62, d); vec3 lip = mix(uV[4], uV[4] * 0.80, stip(p, clamp(1.0 - o * 2.2, 0.0, 1.0))); lip = mix(lip, uV[5], vers * 0.8); c = mix(c, lip, l); c = mix(c, ink, step(abs(o), 0.05) * step(d, -0.05) * step(-0.60, d));
    vec2 q = p * 2.6, k = floor(q); float h = h21(k); vec2 f = fract(q) - 0.5 - 0.25 * vec2(h - 0.5, fract(h * 9.0) - 0.5); float r = length(f) - 0.10 - 0.22 * fract(h * 5.0); if (h > 0.80 && o > -0.42 && d < -0.22) c = mix(c, r < -0.09 ? uV[1] : ink, step(r, 0.02));
    c = mix(c, ink, step(-0.10, d));
  } else {
    float dx = min(p.x, uDik - p.x), w = dx + 2.4 * sin(p.y * 0.33 + p.x * 0.05) + 1.3 * sin(p.y * 0.83 + 2.0) + n1 * 0.7, g; vec3 v = uV[1];
    float L1 = 5.5, L2 = 23.0, L3 = 41.0; v = w < L1 ? uV[0] : w < L2 ? uV[1] : w < L3 ? uV[2] : uV[3];
    g = min(min(abs(w - L1), abs(w - L2)), abs(w - L3)); float sg = w < L1 ? L1 - w : w < L2 ? L2 - w : w < L3 ? L3 - w : 9.0; vec3 s = mix(v, uV[4], 0.62);
    v = mix(v, s, stip(p, clamp(0.85 - sg * 0.55, 0.0, 0.8)));                                  // gelaagd vlees met rasterovergang
    float fv = p.x * 0.62 + 0.55 * sin(p.y * 0.42 + p.x * 0.21) + 0.25 * sin(p.y * 1.3), fk = abs(fract(fv) - 0.5); v = mix(v, s, step(fk, 0.030 + 0.05 * (n2 - 0.5)) * step(0.36, n2));   // vezels
    v = mix(v, mix(v, vec3(1.0), 0.55), step(abs(fract(fv + 0.13) - 0.5), 0.022) * step(0.55, n2)); v = mix(v, s, step(g, 0.07));
    { vec2 q = p / vec2(3.3, 2.7); q.x += floor(q.y) * 0.41; vec2 k = floor(q), f = (fract(q) - 0.5) * vec2(3.3, 2.7); float h = h21(k + 11.0), h2 = fract(h * 17.0), h3 = fract(h * 41.0); f -= vec2(h2 - 0.5, h3 - 0.5) * 1.2; float R = 0.22 + 0.55 * h2 * h2, r = length(f * vec2(1.0 + 0.5 * h3, 1.0)) - R - 0.12 * (n1 - 0.5);   // luchtgaatjes
      if (h > 0.42) { v = mix(v, mix(v, vec3(1.0), 0.6), step(r, 0.13) * step(f.y, -0.05)); v = mix(v, ink, step(r, 0.0)); v = mix(v, uV[4], step(r, -0.075)); v = mix(v, mix(uV[4], uGk[0], 0.75), step(length((f + vec2(-0.10, 0.12) * R * 1.4)) - R * 0.86, -0.075) * step(r, -0.075)); } }
    { vec2 q = p / 0.9, k = floor(q); float h = h21(k + 71.0); vec2 f = fract(q) - 0.5 - 0.3 * vec2(fract(h * 13.0) - 0.5, fract(h * 29.0) - 0.5); if (h > 0.90) v = mix(v, h > 0.96 ? uV[5] : uV[4], step(length(f), 0.10 + 0.06 * fract(h * 77.0))); }   // sporen
    float ad = abs(p.y - 6.5 - 3.1 * sin(p.x * 0.21 + 1.0) - 1.1 * sin(p.x * 0.57) - 0.25 * sin(p.x * 1.9)), a2 = abs(p.y - 15.5 - 2.7 * sin(p.x * 0.17) - 0.9 * sin(p.x * 0.71 + 2.0)), av = min(ad, a2), puls = 0.05 * smoothstep(0.75, 1.0, sin(p.x * 0.55 - uTime * 3.0));   // gloeiende aders
    float aw = 0.06 + puls + 0.05 * (n1 - 0.3); if (w > L1) { v = mix(v, mix(uV[4], uV[5], 0.35), step(av, aw + 0.09)); v = mix(v, mix(uV[5], vec3(1.0), step(av, aw * 0.45) * 0.6), step(av, aw)); }
    v = mix(v, mix(uV[4], uV[3], 0.3), stip(p, clamp(0.80 - d * 0.72, 0.0, 0.62)));                // schaduw rond de gang
    vec3 hap = mix(vec3(1.0, 0.98, 0.93), uV[5], vers); v = mix(v, hap, step(d, 0.34 + vers * 0.15)); v = mix(v, ink, step(d, 0.11)); c = v;
    c = mix(c, uV[4] * 0.8, stip(p, clamp((p.y - ${(21+HX).toFixed(1)}) * 0.45, 0.0, 0.9)));
  }
#if STIJL == 2
  c = ramp(c, 0.0);
#endif
  gl_FragColor = vec4(c, 1.0); }` }));
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'zwamvlees'; mesh.renderOrder = -210; return { mesh, u };
}

// ---------------- hoed ----------------
function maakHoed() {
  const p = [], I = [], N = 72, rij = (k, rows) => { const n0 = p.length / 3; for (let j = 0; j <= rows; j++) for (let i = 0; i <= N; i++) { p.push(0.5 - 0.5 * Math.cos(i / N * PI), j / rows, k); if (i && j) { const a = n0 + (j - 1) * (N + 1) + i - 1, b = a + N + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } } }; rij(0, 12); rij(1, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); const u = { uH: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }, uHh: { value: 40 } };
  const m = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...ZU, ...u }, vertexShader: `uniform float uX, uDik, uHh; varying vec4 q; varying vec2 vP; ${PLAT}
float zoom(float x) { return 27.0 + 0.30 * sin(x * 0.42) + 0.16 * sin(x * 1.1); }
void main() { float s = position.x * 2.0 - 1.0, v = position.y, A = uDik * 0.5 + ${HOED}.0, x, y;
  if (position.z < 0.5) { x = s * mix(uDik * 0.5 + 0.6, A - 0.5, v); y = mix(22.6, zoom(x) + 0.4, pow(v, 0.62)); q = vec4(s, v, 0.0, 0.0); } else { x = s * A; float z = zoom(x) - 0.6 * s * s, k = sqrt(max(0.0, 1.0 - s * s)); y = z + (uHh * k + 2.2) * v; q = vec4(s, v, 1.0, (uHh * k + 2.2) * v); }
  vP = vec2(x, y); gl_Position = plat(vec2(uX + uDik * 0.5 + x, y + ${HX}.0), position.z < 0.5 ? -0.95 : -0.92); }`,
  fragmentShader: `varying vec4 q; varying vec2 vP; ${ZFS} ${F2D} ${INKT} uniform vec3 uH[6]; uniform float uHh;
void main() { vec3 ink = LIJNK, c; float A = uDik * 0.5 + ${HOED}.0;
  if (q.z < 0.5) {   // lamellen
    float a = q.x * A / 1.6, f0 = abs(fract(a) - 0.5), f = 0.5 - f0, w = 0.045, h = h21(vec2(floor(a), 4.0)), kort = step(q.y, 0.45 + 0.3 * h); c = mix(uH[4], uH[5], stip(vP, clamp(1.0 - q.y * 1.15 + (f - 0.25) * 0.9, 0.0, 1.0))); float l = 0.065 * (0.6 + 0.4 * q.y); c = mix(c, mix(uH[4], vec3(1.0), 0.6), step(l, f) * step(f, l + 0.07) * step(0.3, q.y)); c = mix(c, uH[5] * 0.8, step(f0, 0.03) * (1.0 - kort)); c = mix(c, ink, step(f, l)); c = mix(c, ink, step(q.y, 0.02));
  } else {
    float s = q.x, k = sqrt(max(1e-4, 1.0 - s * s)), slope = uHh * abs(s) / (k * A), top = (uHh * k + 2.2) - q.w, e = min(q.w + 0.04, top / sqrt(1.0 + slope * slope)), hx = A - abs(vP.x); if (hx < 2.0 && q.w < 2.0) { e = min(e, 2.0 - length(vec2(2.0 - hx, 2.0 - q.w))); if (e < 0.0) discard; } float n = vn(vP * 0.55);
    float li = -s * 0.62 + (q.w / uHh) * 0.55 + (n - 0.5) * 0.10; c = mix(uH[0], uH[1], stip(vP, clamp(0.55 - li * 1.5 + 0.5 * (sn(vP * 0.16) - 0.5), 0.0, 0.9) + clamp(1.0 - q.w * 0.6, 0.0, 0.5)));
    c = mix(c, mix(uH[0], vec3(1.0), 0.45), step(0.40, e) * step(e, 0.62) * step(s, 0.15) * step(0.33, vn(vP * vec2(0.6, 0.6) + 9.0)));
    c = mix(c, c * 0.88, step(0.60, sn(vP * 0.30 + 3.0))); { vec2 y2 = vP / 2.3, k2 = floor(y2); float h4 = h21(k2 + 91.0), r2 = length((fract(y2) - 0.5) * 2.3 - 0.9 * (vec2(fract(h4 * 11.0), fract(h4 * 23.0)) - 0.5)) - 0.16 - 0.22 * fract(h4 * 7.0); if (h4 > 0.76 && e > 0.8) { c = mix(c, ink, step(r2, 0.09)); c = mix(c, uH[2], step(r2, 0.0)); } }
    vec2 z = (vP + vec2(3.0, -31.5)) / vec2(7.6, 6.6); z.x += floor(z.y) * 0.46; vec2 kk = floor(z), f = (fract(z) - 0.5) * vec2(7.6, 6.6); float h = h21(kk + 5.0), h2 = fract(h * 19.0); f -= vec2(h2 - 0.5, fract(h * 37.0) - 0.5) * 1.6;
    vec2 m = (vP - f - vec2(0.0, 27.0)) / vec2(A, uHh), md = normalize(m / vec2(A, uHh) + 1e-5); float kn = 1.0 / max(0.30, sqrt(max(0.0, 1.0 - dot(m, m)))); f += md * dot(f, md) * (kn - 1.0);   // vlek plat op de bolling
    float R = 0.95 + 1.45 * h2, a = atan(f.y, f.x), r = length(f) - R * (1.0 + 0.035 * sin(a * 4.0 + h * 30.0) + 0.018 * sin(a * 7.0));
    if (h > 0.14 && dot(m, m) < 1.0) { float sc = length(f - vec2(-0.16, 0.20) * R) - R * 0.84; c = mix(c, uH[1], step(length(f - vec2(0.20, -0.32)) - R, 0.10)); c = mix(c, ink, step(r, 0.14)); c = mix(c, mix(uH[2], uH[3], max(step(0.38, sc), stip(vP, clamp(sc * 1.5 + 0.45, 0.0, 1.0)))), step(r, 0.0)); }
    c = mix(c, ink, step(e, 0.19)); }
#if STIJL == 2
  c = ramp(c, 0.0);
#endif
  gl_FragColor = vec4(c, 1.0); }` }));
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'zwamhoed'; mesh.renderOrder = -215; return { mesh, u };
}

// ---------------- huid ----------------
function huidGeo() {
  const b = builder(), H = 25 + HX, w = (y, a, p) => a * (Math.sin(y * 0.36 + p) + 0.5 * Math.sin(y * 0.83 + p * 2.3));
  // lijf: één geplooide wand; de linkerrand rolt rond naar achteren. color.r = 0 midden op een plooi, 1 in de groef (de shader zet daar de inktlijn)
  const GR = [-0.6]; for (let i = 0; GR[GR.length - 1] < HB + 1; i++) GR.push(GR[GR.length - 1] + 1.5 + 1.7 * hash(i * 3 + 2)); const groef = (i, y) => GR[i] + (i ? w(y, 0.20 + 0.10 * hash(i), i * 1.9) : 0);
  { const T = [-1, -0.93, -0.72, -0.4, 0, 0.4, 0.72, 0.93], M = 24 + Math.round(HX * 0.20), P = [], C = [], X = []; let W = 0; for (let j = 0; j <= M; j++) { const y = -0.8 + j / M * (H + 0.6); W = 0; for (let i = 0; i + 1 < GR.length; i++) for (const t of T) { const a = groef(i, y), c = groef(i + 1, y), x0 = lerp(a, c, t * 0.5 + 0.5), u = Math.max(0, x0 + 0.6), voet = Math.exp(-Math.max(0, y) / 2.0), rr0 = 2.4, k = Math.min(1, u / rr0), z = -1.35 + 0.55 * Math.sqrt(1 - t * t) * (0.45 + 0.55 * k) + Math.min(0.35, x0 * 0.03) - 1.5 * (1 - Math.sqrt(1 - (1 - k) ** 2)); P.push(x0 + 0.25 - voet * 2.2 * Math.max(0, 1 - x0 / 11) ** 2 + (1 - k) * 0.10 * Math.sin(y * 1.1), y, z + voet * 0.35); C.push(Math.abs(t)); W++; } }
    for (let j = 0; j < M; j++) for (let i = 0; i + 1 < W; i++) { const a = j * W + i, c = a + W; X.push(a, a + 1, c, c, a + 1, c + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(X); g.computeVertexNormals(); let q = 0; b.add(g, 0xffffff, { b: 0, paint: () => [{ r: C[q++], g: 0, b: 0 }, 1] }); }
  // schubbenkransen en wortels rond de bolle voet
  for (let k = 0; k < 4; k++) for (let j = 0; j < 13; j++) { const xx = -1.35 + k * 0.32 + j * 1.95 + (k % 2) * 0.95 + 0.4 * (hash(j * 7 + k) - 0.5), y = 0.62 + k * 0.84 + 0.16 * Math.sin(xx * 0.9 + k), r = (0.78 - k * 0.11) * (0.85 + 0.3 * hash(j + k * 31)); if (xx < 24) b.ell(0xffffff, [xx, y, -0.62 - k * 0.07], [r, r * 0.52, 0.24], { b: 2, seg: [12, 8], r: [-0.25, 0, 0.14 * Math.sin(j * 2.1 + k)] }); }
  for (const [a, l, r] of [[-1.5, 1.7, 0.40], [0.9, 1.3, 0.36], [5.6, 1.5, 0.40], [11.3, 1.5, 0.40], [16.4, 1.4, 0.38], [21.4, 1.4, 0.38]]) b.tube(0xffffff, [[a + 1.1, 0.95, -0.75, r * 0.9], [a + 0.35, 0.5, -0.5, r], [a - l * 0.45, 0.08, -0.4, r * 0.7], [a - l, -0.10, -0.4, r * 0.2]], { b: 6, seg: 11, div: 4 });
  // platen/schubben hogerop
  for (let k = 0; k < 150; k++) { const xx = 0.4 + 23 * hash(k * 5.3), y = 4.6 + (19 + HX) * hash(k * 9.7 + 2), r = 0.22 + 0.42 * hash(k * 3.1 + 7) ** 2; if (y > 9 && y < 14.6) continue; b.ell(0xffffff, [xx, y, -0.72], [r * 1.15, r * 0.7, 0.2], { b: 2, seg: [10, 7], r: [0, 0, (hash(k) - 0.5) * 0.8] }); }
  // tonderzwammen op de rand en trosjes onderaan
  const plank = (px, y, r, z = -0.7) => { b.add(new THREE.SphereGeometry(1, 18, 6, 0, TAU, 0, PI * 0.52), 0xffffff, { b: 3, p: [px, y, z], s: [r, r * 0.62, r * 0.6] }); b.add(new THREE.CylinderGeometry(r * 0.99, r * 0.45, r * 0.26, 18, 1), 0xffffff, { b: 4, p: [px, y - r * 0.11, z], s: [1, 1, 0.6] }); for (const [q, h, s] of [[-0.35, 0.34, 0.15], [0.25, 0.40, 0.18], [0.62, 0.2, 0.11]]) b.ell(0xffffff, [px + q * r, y + h * r, z + 0.6 * r * Math.sqrt(Math.max(0, 1 - q * q - (h / 0.62) ** 2))], [r * s, r * s * 0.8, 0.07], { b: 4, seg: [8, 5] }); };
  plank(-0.35, 6.6, 1.15); plank(0.35, 5.35, 0.8, -0.55); plank(-0.2, 17.2, 1.3); plank(0.7, 18.7, 0.85); plank(15.6, 5.6, 1.0); plank(16.9, 6.5, 0.7); plank(10.5, 18.2, 1.2); plank(20.5, 16.8, 1.0); for (const [a, c, r] of [[-0.3, 27, 1.5], [0.6, 28.8, 1.0], [8.2, 24.5, 1.3], [17.5, 30, 1.6], [18.9, 31.4, 1.0], [4.6, 35.5, 1.4], [-0.25, 41, 1.6], [0.7, 42.8, 1.0], [12.8, 43, 1.7], [21.2, 47.5, 1.3], [6.4, 51, 1.5], [-0.3, 55, 1.4], [15.4, 56.5, 1.3]]) plank(a, c, r); for (let k = 0; k * 9 + 62 < 20 + HX; k++) plank(k % 3 ? 2 + 20 * hash(k * 3.7) : -0.3, 62 + k * 9 + 2 * hash(k), 1.0 + 0.8 * hash(k * 1.9));
  const tros = (px, L) => { for (const [dx, h, r] of L) { b.tube(0xffffff, [[px + dx * 0.6, -0.1, -0.4, r * 0.34], [px + dx, h, -0.4, r * 0.28]], { b: 4, seg: 7, div: 1 }); b.add(new THREE.SphereGeometry(1, 14, 6, 0, TAU, 0, PI * 0.56), 0xffffff, { b: 3, p: [px + dx, h - 0.05, -0.4], s: [r, r * 0.8, r * 0.7] }); } }; tros(3.4, [[0, 1.5, 0.62], [0.8, 0.95, 0.45], [-0.62, 0.75, 0.36]]); tros(13.4, [[0, 1.2, 0.55], [-0.7, 0.8, 0.4]]); tros(18.6, [[0, 1.5, 0.6], [0.75, 0.9, 0.42]]);
  for (let k = 0; k < 9; k++) b.ell(0xffffff, [-1.6 + k * 2.9 + hash(k), 0.02, -0.5], [0.75, 0.30, 0.3], { b: 5, seg: [9, 5] });
  // kraag: een zware geplooide rok met dikke zoom
  { const N = 84, M = 7, P = [], X = []; const pt = (u, v) => { const xx = -0.1 + u * (HB + 0.2), pl = Math.sin(xx * 1.75 + 0.7 * Math.sin(xx * 0.6)), uit = Math.pow(1 - u, 14); return [xx - v * 2.3 * uit + 0.1, 14.7 - 4.6 * v - 0.5 * v * v + v * (0.34 * pl + 0.28 * Math.sin(xx * 0.55)), -0.36 + 0.30 * Math.sin(v * 1.5) + 0.22 * pl * v - 0.3 * uit]; };
    for (let j = 0; j <= M; j++) for (let q = 0; q <= N; q++) { P.push(...pt(q / N, j / M)); if (j && q) { const a = (j - 1) * (N + 1) + q - 1, c = a + N + 1; X.push(a, c, a + 1, a + 1, c, c + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(X); g.computeVertexNormals(); b.add(g, 0xffffff, { b: 9 });
    const zoom = []; for (let q = 0; q <= 60; q++) { const a = pt(q / 60, 1); zoom.push([a[0], a[1], a[2] + 0.05, 0.27]); } b.tube(0xffffff, zoom, { b: 10, seg: 7, div: 1 }); b.tube(0xffffff, Array.from({ length: 13 }, (_, q) => [-0.1 + q * 2.05, 14.75 + 0.1 * Math.sin(q * 2), -0.32 - (q ? 0 : 0.3), 0.36]), { b: 10, seg: 7, div: 2 }); }
  return b.build();
}
function maakHuid() {
  const geo = detail(0.85, huidGeo), u = { uPal: { value: ZK[0].huid.slice() }, uMir: { value: 1 }, uGat: { value: new THREE.Vector4(0, 0, 0, 0) }, uLook: { value: new THREE.Vector2() }, uLid: { value: 1 } };   // uGat: y, gat-opening, straal van het wegscheuren, tijd
  const m = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...ZU, ...u }, vertexShader: `attribute vec3 color; attribute float aB; varying float vG; uniform float uTime, uMir, uLid, uSh; uniform vec2 uLook; uniform vec3 uPal[11]; varying vec3 vC, vN, vP; varying float vB;
${V2D}
void main() { vec3 p = position; int b = int(aB + 0.05); vB = aB; vG = color.r; if (aB > 7.5 && aB < 8.9) { p.xy += vec2(uLook.x * uMir, uLook.y) * 0.30; p.y = 7.15 + (p.y - 7.15) * uLid; } if (aB > 8.9) p.y += 0.07 * sin(uTime * 1.4 + p.x * 0.5) * smoothstep(14.7, 10.0, p.y);
  p.x += uSh * sin(uTime * 90.0 + p.y * 1.7) * 0.16; vec4 w = modelMatrix * vec4(p, 1.0); vN = NRM; vN.x *= uMir; vC = aB > 8.2 && aB < 8.9 ? uPal[7] : uPal[b]; vP = vec3(position.x, w.y, position.z);
#if STIJL > 0
  vP.y -= 0.24 * w.z; gl_Position = knalPos(w.xyz, vN, modelMatrix[3].xy, 0.0, aB > 1.5 && aB < 2.5 ? 0.9 : 1.35);
#else
  gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`, fragmentShader: `varying vec3 vC, vN, vP; varying float vB, vG; uniform vec4 uGat; uniform vec3 uPal[11]; ${ZFS} ${F2D} ${INKT}
void main() { vec2 p = vP.xy; if (p.y > ${(22.55+HX).toFixed(2)}) discard; float n = sn(p * 1.5), rf = (n - 0.5) * 1.1 + 0.09 * sin(p.x * 6.0 + p.y * 4.0), e = 9.0, h = 9.0;
  if (uGat.y > 0.0) { h = (length((p - vec2(0.9, uGat.x)) / vec2(3.1, 1.95)) - uGat.y) * 1.95 + rf * 0.6; e = min(h, max(${STUK.toFixed(1)} - p.x, distance(p, vec2(0.9, uGat.x)) - uGat.z) + rf); if (e < 0.0) discard; }
#ifdef HULL
  if (e < 0.62) discard; gl_FragColor = vec4(LIJNK, 1.0); return;
#endif
  vec3 ink = LIJNK, c;
#if STIJL > 0
  c = toon(vC, normalize(vN), vec3(0.0, vB > 7.5 && vB < 8.9 ? 0.6 : 0.0, 0.0));
#else
  c = vC * (0.72 + 0.28 * step(0.1, dot(normalize(vN), vec3(-0.5, 0.7, 0.51))));
#endif
  if (vB < 0.2) {   // groeflijnen, korte vezels en opkrullende vlokken
    float gl = 0.5 + 0.5 * sin(p.y * 0.55 + floor(p.x * 0.4) * 2.0); c = mix(c, uPal[1], step(0.74 + 0.20 * gl, vG)); c = mix(c, ink, step(0.945 + 0.075 * gl, vG)); c = mix(c, uPal[1], stip(p, clamp((p.y - ${(18.6+HX).toFixed(1)}) * 0.30, 0.0, 0.95)));
    float fv = p.x * 1.9 + 0.5 * sin(p.y * 0.7 + p.x), id = floor(fv); c = mix(c, uPal[1], step(abs(fract(fv) - 0.5), 0.055) * step(0.62, sin(p.y * 0.9 + id * 2.4)) * step(vG, 0.6));
    vec2 q2 = p / vec2(2.3, 1.55); q2.x += floor(q2.y) * 0.47; vec2 kk = floor(q2); float hh = h21(kk + 31.0); vec2 f = (fract(q2) - 0.5) * vec2(2.3, 1.55) - vec2(hh - 0.5, fract(hh * 13.0) - 0.5) * vec2(0.8, 0.4); float R = 0.36 + 0.26 * fract(hh * 7.0), r = length(f * vec2(1.0, 1.25)) - R; if (false) { float on = step(f.y, 0.10 * sin(f.x * 9.0)); c = mix(c, mix(vC, vec3(1.0, 0.98, 0.92), 0.55), step(r, 0.0) * on); c = mix(c, uPal[1], step(length((f - vec2(-0.05, 0.09)) * vec2(1.0, 1.25)) - R * 0.80, 0.0) * 0.0 + step(-0.09, r) * step(r, 0.0) * on); c = mix(c, ink, step(abs(r), 0.04) * on); c = mix(c, uPal[1], step(abs(f.y - 0.10 * sin(f.x * 9.0)), 0.028) * step(r, -0.03)); } }
  if (vB > 8.9 && vB < 9.5) { c = mix(c, uPal[1], 0.75 * stip(p, clamp(0.25 + 0.42 * sin(p.x * 1.753 + 0.69 * sin(p.x * 0.6) + 0.4) + 0.55 * smoothstep(13.6, 14.6, p.y), 0.0, 0.85))); float f = abs(fract(p.x * 0.279 + 0.11 * sin(p.x * 0.6) + 0.02 * p.y) - 0.5), f2 = abs(fract(p.x * 1.1) - 0.5); c = mix(c, uPal[1], step(f2, 0.05) * step(0.25, sin(p.x * 3.1) + 0.12 * (12.6 - p.y))); c = mix(c, ink, step(f, 0.012 + 0.010 * (14.0 - p.y))); }
  if (uGat.y > 0.0) { c = mix(c, ink, step(h, 1.7) * step(abs(sn(p * 1.5 + 4.0) - 0.5), 0.035 * (1.7 - h) * min(1.0, uGat.y * 2.0))); c = mix(c, ink, step(e, 0.62)); c = mix(c, vec3(1.0, 0.95, 0.85), step(e, 0.52)); c = mix(c, uPal[1], step(e, 0.24)); c = mix(c, ink, step(e, 0.09)); }
  gl_FragColor = vec4(c, 1.0); }` }));
  const mk = () => { const s = { ...u }; for (const k of ['uGat', 'uLook']) s[k] = { value: u[k].value.clone() }; for (const k of ['uMir', 'uLid']) s[k] = { value: 1 }; const mm = reg(m.clone()); mm.uniforms = { ...ZU, ...SU, ...s }; const mesh = new THREE.Mesh(geo, mm), hull = regHull(new THREE.Mesh(geo, hullMat(mm, m.fragmentShader))); mesh.name = 'zwamhuid'; mesh.frustumCulled = false; mesh.renderOrder = -212; hull.renderOrder = -211.5; mesh.add(hull); return { mesh, u: s }; };
  return mk();
}
// ---------------- omgekrulde flappen rond het gat + wegvliegende schilfers ----------------
function maakFlap() {
  const P = [], K = [], I = [], NF = 11, S = 8; for (let k = 0; k < NF; k++) { const n0 = P.length / 3; for (let s = 0; s <= S; s++) for (const w of [-1, 0, 1]) { P.push(s / S, w, 0); K.push(-2.15 + k / (NF - 1) * 4.3 + 0.22 * (hash(k) - 0.5), hash(k + 40)); } for (let s = 0; s < S; s++) for (let j = 0; j < 2; j++) { const a = n0 + s * 3 + j; I.push(a, a + 1, a + 3, a + 3, a + 1, a + 4); } }
  for (let k = 0; k < 16; k++) { const n0 = P.length / 3; for (const [x, y] of [[-1.3, -0.3], [0.6, -0.9], [1.4, 0.2], [-0.2, 0.7]]) { P.push(x, y, 1); K.push(k / 16 * TAU + hash(k + 9), hash(k + 77)); } I.push(n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 2)); g.setIndex(I); const u = { uPal: { value: ZK[0].huid }, uO: { value: new THREE.Vector4() }, uMir: { value: 1 } };
  const m = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...ZU, ...u }, vertexShader: `attribute vec2 aK; uniform vec4 uO; uniform float uMir; varying vec3 vN, vQ; varying vec2 vO2, vO; varying float vT;
void main() { vO = vec2(0.0); float o = uO.z, a = aK.x, r = aK.y; vec2 d = vec2(cos(a), sin(a)); vec3 p; vT = position.z;
  if (position.z < 0.5) { float s = position.x, w = position.y, L = (1.1 + 1.5 * r) * min(1.0, o * 1.4), t0 = 3.14 - o * 2.05, dt = o * (2.1 + 1.0 * r); vec2 q = vec2(0.0); float ds = s * L / 6.0; for (int i = 0; i < 6; i++) { float t = t0 - dt * (float(i) + 0.5) / 6.0 * s; q += vec2(cos(t), sin(t)) * ds; } float te = t0 - dt * s, W = (0.62 + 0.30 * fract(r * 5.0)) * (1.0 - pow(s, 1.35)) + 0.02;
    vec2 rim = d * vec2(2.75, 1.95) * o; p = vec3(rim + d * q.x + vec2(-d.y, d.x) * (w * W + s * s * (r - 0.5) * 1.1), q.y * 0.55); vN = normalize(vec3(d * -sin(te), cos(te) * 0.8 + 0.2)); vQ = vec3(s, w, W); }
  else { float t = uO.w, v = 7.0 + 9.0 * r, z = 0.16 + 0.22 * fract(r * 7.0), an = t * (6.0 - 12.0 * fract(r * 3.0)); vec2 e = mat2(cos(an), sin(an), -sin(an), cos(an)) * position.xy * z * step(t, 1.3); p = vec3(d * vec2(1.6, 1.2) + vec2(d.x * v * 0.8 - 2.0 * uMir, d.y * v + 5.0) * t + vec2(0.0, -15.0) * t * t + e, 0.5); vN = vec3(0.0, 0.0, 1.0); vQ = vec3(0.5, position.xy); }
  p.x *= uMir; vN.x *= uMir; vO2 = p.xy; vec4 w = vec4(uO.x + p.x, uO.y + p.y, -0.35 + p.z * 0.3, 1.0);
#if STIJL > 0
  w.y += 0.24 * w.z;
#endif
  gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: `varying vec3 vN, vQ; varying vec2 vO2; varying float vT; uniform vec3 uPal[11]; ${ZFS} ${F2D} ${INKT}
void main() { vec3 c, ink = LIJNK; float l = dot(normalize(vN), vec3(-0.5, 0.7, 0.51)); bool buiten = vN.z > 0.0; if (vT > 0.5) { c = vQ.y > 0.1 ? uPal[0] : uPal[1]; gl_FragColor = vec4(c, 1.0); return; }
  c = buiten ? uPal[0] : mix(vec3(1.0, 0.95, 0.85), uPal[1], 0.12); c = mix(c, buiten ? uPal[1] : uPal[1] * 0.5 + 0.35, stip(vO2, clamp(0.35 - l * 0.9, 0.0, 1.0))); float r = (1.0 - abs(vQ.y)) * vQ.z; c = mix(c, ink, step(r, 0.075) + step(0.955, vQ.x)); c = mix(c, ink, step(abs(vQ.y), 0.05) * step(0.45, vQ.x)); gl_FragColor = vec4(c, 1.0); }` }));
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'zwamflap'; mesh.renderOrder = -220; return { mesh, u };
}
// ---------------- vondsten in het vlees ----------------
function maakVondsten() {
  const N = 40, mk = (f, name) => { const b = builder(); f(b); const g = detail(0.8, () => b.build()); g.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array(N * 4).fill(1), 4)); const m = new THREE.InstancedMesh(g, decorMats()[1], N); m.frustumCulled = false; m.name = name; m.renderOrder = -213; m.hull = decorSchil(m); return m; };
  return [mk((b) => { const vl = (x, y, d, c, z = 0) => b.add(new THREE.BoxGeometry(x, y, d), c, { p: [0, 0, z], gl: 0.4 }); vl(1.5, 0.86, 0.26, 0x3fb060); vl(1.26, 0.62, 0.04, 0xa6f23a, 0.15); vl(1.12, 0.48, 0.04, 0x3fb060, 0.18); vl(0.50, 0.92, 0.34, 0xfff0d8); b.add(new THREE.SphereGeometry(1, 12, 5, 0, TAU, 0, PI * 0.5), 0xff4b4b, { p: [0, 0.02, 0.18], s: [0.19, 0.2, 0.08], gl: 0.5 }); vl(0.12, 0.18, 0.06, 0xffd0a8, 0.19); }, 'munt'),
    mk((b) => { for (const [x, y, r, h, a] of [[0, 0.1, 0.34, 0.85, 0.05], [-0.42, -0.12, 0.24, 0.55, 0.55], [0.4, -0.16, 0.26, 0.52, -0.5]]) { b.add(new THREE.CylinderGeometry(r, r * 0.8, h, 5, 1), 0xffffff, { p: [x, y, 0], r: [0, 0.4, a], gl: 0.25 }); b.add(new THREE.ConeGeometry(r, r * 1.1, 5, 1), 0xffffff, { p: [x - Math.sin(a) * (h * 0.5 + r * 0.55), y + Math.cos(a) * (h * 0.5 + r * 0.55), 0], r: [0, 0.4, a], gl: 0.25 }); } }, 'kristal'),
    mk((b) => { b.ell(0xffffff, [0, 0, 0], [0.36, 0.62, 0.3], { gl: 0.25, seg: [16, 12] }); for (const [y, r] of [[0.30, 0.10], [0.03, 0.15], [-0.28, 0.11]]) b.ell(0xfff0d8, [0, y, 0.27], [r, r, 0.07], { gl: 0.9 }); b.tube(0xffffff, [[0, 0.55, 0, 0.09], [0.08, 0.78, 0, 0.07], [0.24, 0.90, 0, 0.05]], { seg: 6 }); }, 'gloeibol')];
}
const VTINT = [[[0xffffff, 0xffffff], [0x25e6d2, 0xff5cae], [0xff9226, 0xff5cae]], [[0xffffff, 0xffffff], [0xb088f0, 0xff5cae], [0x25e6d2, 0xffcf2e]], [[0xffffff, 0xffffff], [0x25e6d2, 0xff5cae], [0xa6f23a, 0xff9226]], [[0xffffff, 0xffffff], [0x4a90ff, 0xff5cae], [0xb088f0, 0xffcf2e]], [[0xffffff, 0xffffff], [0x25e6d2, 0xffcf2e], [0xb088f0, 0xffcf2e]]].map((z) => z.map((t) => t.map((h) => new THREE.Color(h))));
// ---------------- verte ----------------
const VH2 = 2.6;      // zoveel langer is de steel in de verte
function verteGeo(i) {
  const b = builder(), z = ZWAM[i], c = (h) => VERTIN(h), gl = 0.7; b.add(lathe([[3.3, -0.4], [3.0, 0.5], [2.45, 1.6], [2.2, 3.0], [2.1, 3 + VH2], [2.4, 4.3 + VH2]], 26), c(z.huid[0]), { gl }); b.add(new THREE.CylinderGeometry(5.9, 2.3, 0.75, 34, 1, true), c(z.hoed[4]), { p: [0, 4.35 + VH2, 0], gl }); b.add(new THREE.SphereGeometry(1, 34, 9, 0, TAU, 0, PI * 0.53), c(z.hoed[0]), { p: [0, 4.75 + VH2, 0], s: [6.0, 4.0, 6.0], gl }); b.add(new THREE.CylinderGeometry(2.45, 3.05, 0.7, 24, 1, true), c(z.huid[9]), { p: [0, 2.75 + VH2 * 0.6, 0], gl });
  vlek(b, c(z.hoed[2]), 0, 4.75 + VH2, 0, 6.0, 4.0, 6.0, [[1.6, 0.42, 0.95], [0.95, 0.28, 0.7], [2.3, 0.30, 0.75], [1.2, 0.72, 0.7], [2.05, 0.70, 0.8], [0.55, 0.5, 0.6], [2.75, 0.52, 0.55], [1.62, 0.9, 0.6]].map(([a, h, r]) => [a, h, r])); for (let k = 0; k < 7; k++) b.ell(c(z.huid[2]), [-2.7 + k * 0.9, 0.35 + 0.25 * (k % 2), 3.1 - Math.abs(k - 3) * 0.35], [0.42, 0.24, 0.2], { gl });
  const g = b.build(); g.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1, 0]), 4)); const m = new THREE.InstancedMesh(g, decorMats()[1], 1); m.frustumCulled = false; m.name = 'zwamverte'; m.renderOrder = -172; const h3 = decorSchil(m), mat3 = m.material; m.visible = false; let p5 = null; onStyle((s) => { if (s === 5 && !p5) { const v = vel('d_verte' + i), q = new THREE.BufferGeometry(); q.index = v.geo.index; for (const k in v.geo.attributes) q.setAttribute(k, v.geo.attributes[k]); q.setAttribute('iT', g.attributes.iT); p5 = new THREE.InstancedMesh(q, platMat(DECOR_VS, v.tex, { ...G }, DECOR_FS), 1); p5.instanceMatrix = m.instanceMatrix; p5.frustumCulled = false; p5.renderOrder = -184.5; m.add(p5); } if (p5) { p5.visible = s === 5; m.material = s === 5 ? ONZ : mat3; if (h3) h3.visible = s > 0 && s !== 5; } }); return m;
}

// ---------------- alles bij elkaar ----------------
function makeZwam(W, root) {
  ZU.uNo.value = noiseTex(); const vlees = maakVlees(), hoed = maakHoed(), huid = maakHuid(), flap = maakFlap(), vond = maakVondsten(), edel = maakVleesEdel(root), verte = W.gates.map((_, i) => verteGeo(i)), alles = [vlees.mesh, hoed.mesh, huid.mesh, flap.mesh, ...vond]; for (const m of [...alles, ...verte]) root.add(m); vlees.u.uGat.value.set(0, 0, 0, 0);
  const leeg = (g) => { g.tw = Math.ceil((g.dik + 4) / TP); g.sdf = new Uint8Array(g.tw * TH).fill(255); g.tex?.dispose(); const t = g.tex = new THREE.DataTexture(g.sdf, g.tw, TH, THREE.RedFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.generateMipmaps = false; t.needsUpdate = true; g.gang = new Uint32Array(Math.ceil(g.dik / KOL)); g.vuil = true; };
  const stempel = (g, cx, cy, R) => { const r = R + 3.1, i0 = Math.max(0, Math.ceil((cx - r - TX0) / TP - 0.5)), i1 = Math.min(g.tw - 1, Math.floor((cx + r - TX0) / TP - 0.5)), j0 = Math.max(0, Math.ceil((cy - r - TY0) / TP - 0.5)), j1 = Math.min(TH - 1, Math.floor((cy + r - TY0) / TP - 0.5)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = TX0 + (i + 0.5) * TP - cx, y = TY0 + (j + 0.5) * TP - cy, d = 128 + (Math.sqrt(x * x + y * y) - R) * TK, k = j * g.tw + i; if (d < g.sdf[k]) g.sdf[k] = d < 0 ? 0 : d; } };
  const hap = (g, k, bits) => { for (let r = 0; r < RIJEN; r++) if (bits >>> r & 1) for (let h = 0; h < 2; h++) { const q = hash(k * 2.7 + r * 13.1 + h * 5.3); stempel(g, k * KOL + 0.5 + h, (r + 0.5) * RIJ, 0.78 + 0.42 * q); } g.tex.needsUpdate = true; g.vuil = true; };
  const diep = (g, x, y) => { const i = clamp(Math.round((x - TX0) / TP - 0.5), 0, g.tw - 1), j = clamp(Math.round((y - TY0) / TP - 0.5), 0, TH - 1); return (g.sdf[j * g.tw + i] - 128) / TK; };
  const vul = (g, i) => { g.schat = (ZAKKEN[i] || []).map(([c, r]) => ({ x: c * 2 + 1, y: r + 0.5, soort: 0, s: 2.3, r: 0.12, t: 0 })); const n = Math.round(g.dik * 23 / 15); for (let k = 0; k < n; k++) { const a = hash(k * 1.31 + i * 7.7), b = hash(k * 2.17 + i * 3.1 + 50), c = hash(k * 0.73 + 9 + i), x = 4.5 + (k + 0.8 * a) / n * (g.dik - 9), y = 1.1 + b * 21.3, soort = c < 0.42 ? 0 : c < 0.72 ? 1 : 2; if (g.schat.some((q) => Math.abs(q.x - x) < 0.9 + 0.7 * q.s && Math.abs(q.y - y) < 0.9 + 0.7 * q.s)) continue; g.schat.push({ x, y, soort, s: 0.75 + 0.55 * hash(k + 3), r: (hash(k + 8) - 0.5) * 1.3, t: k & 1 }); } };
  W.gates.forEach((g, i) => { leeg(g); vul(g, i); }); let nu = -1, vk = 0, asp = 2.2;
  const kies = (b) => { nu = b; const g = W.gates[b], K = ZK[b]; vk = -1e9; ZU.uX.value = g.x; ZU.uDik.value = g.dik; ZU.uTW.value = g.tw; ZU.uSdf.value = g.tex; K.vlees.forEach((c, i) => vlees.u.uV.value[i].copy(c)); K.gang.forEach((c, i) => vlees.u.uGk.value[i].copy(c)); K.vloer.forEach((c, i) => vlees.u.uVl.value[i].copy(c)); K.hoed.forEach((c, i) => hoed.u.uH.value[i].copy(c)); hoed.u.uHh.value = 30 + g.dik * 0.14; K.huid.forEach((c, i) => huid.u.uPal.value[i] = c); [0, 1, 2].forEach((i) => vlees.u.uBast.value[i].copy(K.huid[i])); flap.u.uPal.value = huid.u.uPal.value; };
  const back = (t) => { const q = clamp(t / 0.34, 0, 1) - 1; return 1 + 2.6 * q * q * q + 1.6 * q * q; };
  return { alles, verte, leeg, hap, vul, kies, herzet() { nu = -1; }, binnen: (cx, cy) => { const g = W.gates[Math.max(0, nu)]; return cx - 46 > g.x && cx + 46 < g.x + g.dik && cy < HX; },
    warm(on) { for (const m of [...alles, ...verte]) { m.visible = on; if (m.isInstancedMesh && on) { m.count = Math.max(1, m.count); } } if (!on) nu = -1; },
    update(dt, t, camX, camY, hero) {
      let b = 0, best = 1e9; W.gates.forEach((g, i) => { const d = Math.max(g.x - camX, camX - g.x - g.dik, 0); if (d < best) { best = d; b = i; } g.shake = Math.max(0, g.shake - dt * 5); for (const h of g.huid) if (h) h.t += dt; g.vers.z = Math.max(0, g.vers.z - dt * 2.6); });
      const g = W.gates[b]; if (nu !== b) kies(b); const vis = best < 62, L = camX - g.x, R = g.x + g.dik - camX, kant = L < R ? 0 : 1, h = g.huid[kant], na = kant ? R : L, bin = kant === 1 && !h && !!g.huid[0] && hero.x > g.x + 2;   // bin: van binnenuit zie je de achterhuid alleen als rand
      ZU.uSh.value = g.shake * g.shake; ZU.uVers.value.copy(g.vers);
      vlees.mesh.visible = vis; vlees.u.uDicht.value = g.huid[0] || g.huid[1] ? 0 : 1; const BA = vlees.u.uBas.value = g.bas || 0; hoed.mesh.visible = vis && camY > 14; const U4 = vlees.u.uGat.value; [0, 1].forEach((k) => { const q = g.huid[k], o = q ? back(q.t) : 0; if (k) { U4.z = q ? q.y - BA : 0; U4.w = o; } else { U4.x = q ? q.y - BA : 0; U4.y = o; } });
      // huid aan de dichtstbijzijnde kant
      huid.mesh.visible = vis && na < HB + 16 && (na < 20 || !h || h.t < 0.8); flap.mesh.visible = vis && !!h && na < 22; if (huid.mesh.visible) { const u = huid.u, s = kant ? -1 : 1; huid.mesh.position.set(kant ? g.x + g.dik : g.x, 0, 0); huid.mesh.scale.x = s; u.uMir.value = s; if (h) u.uGat.value.set(h.y, back(h.t), Math.max(0, h.t - 0.10) * 85, h.t); else if (bin) u.uGat.value.set(-40, 0.01, 400, 0); else u.uGat.value.set(0, 0, 0, 0);
        const dx = hero.x - (huid.mesh.position.x + s * 8.6), dy = hero.y - 7.2, D = Math.hypot(dx, dy) + 3; u.uLook.value.set(clamp(dx / D, -0.9, 0.9), clamp(dy / D, -0.5, 0.5) * 0.6); u.uLid.value = damp(u.uLid.value, g.shake > 0.25 ? 0.1 : (fr(t / 4.3) > 0.965 ? 0.1 : 0.85), 26, dt); }
      if (h) { flap.u.uO.value.set((kant ? g.x + g.dik - 0.9 : g.x + 0.9), h.y, back(h.t), h.t); flap.u.uMir.value = kant ? -1 : 1; }
      // vondsten: alleen wat in beeld is
      const D = diamanten(b, Math.round(BA / VERDIEP)); edel.sync(vis && !(!h && !bin && huid.mesh.visible && na < HB - 15) ? D.filter((d) => Math.abs(g.x + d.x - camX) < 34 && !diaWeg(d, g.gang)).map((d) => ({ x: g.x + d.x, y: BA + d.r, R: d.R, soort: d.soort })) : [], t);
      const k = Math.floor(camX / 5); const dicht = !h && !bin && huid.mesh.visible && na < HB - 15; for (const m of vond) m.visible = vis && m.count > 0 && !dicht; if (vis && (k !== vk || g.vuil)) { vk = k; g.vuil = false; const n = [0, 0, 0]; for (const q of g.schat) { const x = g.x + q.x; if (Math.abs(x - camX) > 23 || n[q.soort] >= 40 || D.some((d) => Math.abs(d.x - q.x) < d.R + q.s && Math.abs(d.r - q.y) < d.R + q.s) || diep(g, q.x, q.y) < (q.s > 2 ? 0.8 : 0.62 * q.s + 0.15)) continue; const m = vond[q.soort], j = n[q.soort]++, c = VTINT[b][q.soort][q.t]; m.setMatrixAt(j, _m.compose(_p.set(x, q.y + BA - 0.24 * 2.25, -2.25), _q.setFromEuler(_e.set(0, 0, q.r)), _s.set(q.s, q.s, q.s))); const T = m.geometry.attributes.iT; T.setXYZW(j, c.r, c.g, c.b, 0); T.needsUpdate = true; }
        vond.forEach((m, i) => { m.count = n[i]; m.hull.count = n[i]; m.instanceMatrix.needsUpdate = true; m.visible = n[i] > 0 && !dicht; }); }
      // klein aan de horizon, groeit bij het naderen
      W.gates.forEach((q, i) => { const d = q.x - camX, v = verte[i], on = d > 40 && d < 420 && camY < 40; v.visible = on; if (!on) return; const n = Math.pow(clamp((100 - d) / 60, 0, 1), 2), gr = 1.15 + 0.9 * clamp(1 - d / 420, 0, 1) + 0.7 * n, sL = 17.8 / (17.8 + VZ), sx = 7.4 + 13 * sst(200, 420, d) + n * (7 + gr * 6 * sL); _m.makeScale(gr, gr, gr); _m.setPosition(camX + sx / sL, -0.6 - 2 * n, -VZ); v.setMatrixAt(0, _m); v.instanceMatrix.needsUpdate = true; });
    } };
}

// K.O.-kaart: effen felle kleur met stralen, een vloer en een reuzenwoord; vervangt 1,2 s lang de hele wereld
function makeKo() {
  const root = new THREE.Group(), u = { uTime: U.uTime, uK: { value: 0 } }, bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), reg(new THREE.ShaderMaterial({ depthWrite: false, uniforms: u, vertexShader: 'varying vec2 q; void main(){ q = vec2(position.x * projectionMatrix[1][1] / projectionMatrix[0][0], position.y); gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: `varying vec2 q; uniform float uTime, uK; void main(){ vec2 p = q - vec2(-0.1, 0.05); float a = atan(p.y, p.x) / 6.2831 + uTime * 0.05, r = step(0.5, fract(a * 13.0)); vec3 c = mix(vec3(0.07, 0.80, 0.72), vec3(0.03, 0.66, 0.68), r); c = mix(c, vec3(0.55, 1.0, 0.86), step(length(p), 0.62 + 0.05 * step(0.5, fract(a * 26.0)))); float f = -0.62 + q.x * 0.05; c = mix(c, vec3(0.13, 0.08, 0.36), step(q.y, f + 0.03)); c = mix(c, vec3(0.36, 0.22, 0.78), step(q.y, f)); 
#if STIJL == 2
 c = q.y < f ? vec3(0.106, 0.059, 0.231) : q.y < f + 0.03 ? vec3(0.98, 0.91, 0.81) : length(p) < 0.62 ? vec3(0.98, 0.91, 0.81) : r > 0.5 ? vec3(1.0, 0.353, 0.235) : vec3(1.0, 0.714, 0.153);
#endif
 gl_FragColor = vec4(mix(c, vec3(1.0), uK), 1.0); }` }))); bg.renderOrder = 900; bg.frustumCulled = false; root.add(bg);
  const [cv, x] = canvas(1024, 512), tx = tex(cv, false), w = new THREE.Mesh(new THREE.PlaneGeometry(13, 6.5), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); w.renderOrder = -50; w.frustumCulled = false; root.add(w); tx.colorSpace = THREE.SRGBColorSpace; root.visible = false;
  const paint = () => { x.clearRect(0, 0, 1024, 512); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; [['KNOCK', 215, 135, -0.05], ['OUT!', 250, 368, -0.05]].forEach(([t, s2, y, r], i) => { x.save(); x.translate(512 + (i ? 70 : -50), y); x.rotate(r); x.transform(1, 0, -0.16, 1, 0, 0); x.font = `900 ${s2}px Knal, "Baloo 2", "Arial Black", sans-serif`; const mw = Math.min(1, 860 / x.measureText(t).width); x.scale(mw, 0.94); x.strokeStyle = '#1d1240'; x.lineWidth = 58; x.strokeText(t, 10, 14); x.strokeStyle = '#fff6dc'; x.lineWidth = 26; x.strokeText(t, 0, 0); const g = x.createLinearGradient(0, -110, 0, 110); g.addColorStop(0, '#ffc02e'); g.addColorStop(0.5, '#ff7a1e'); g.addColorStop(0.51, '#f2442a'); g.addColorStop(1, '#ff6a2a'); x.fillStyle = g; x.fillText(t, 0, 0); x.restore(); }); tx.needsUpdate = true; };
  paint(); return { root, w, u, paint };
}
// tekstbordje
function sign(lines, w, h) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d'); x.fillStyle = '#8a5230'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#6a3a24'; x.lineWidth = 5; for (let y = 62; y < 256; y += 64) { x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(150, y + 8, 350, y - 8, 512, y + 3); x.stroke(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; lines.forEach(([t, s, c, y]) => { x.font = `800 ${s}px "Baloo 2", "Arial Rounded MT Bold", sans-serif`; x.lineWidth = 14; x.lineJoin = 'round'; x.strokeStyle = '#1d1240'; x.strokeText(t, 256, y); x.fillStyle = c; x.fillText(t, 256, y); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); return m;
}

// =====================================================================================================================
export function createWorld(scene, opts = {}) {
  const DIK = [130, 130, 130, 130, 130], poort = (g, i) => (typeof g === 'number' ? { x: g, dik: DIK[i] } : { x: g.x, dik: g.dik >= 20 ? g.dik : DIK[i] }), gx = (opts.gates || [2600, 7600, 13000, 18800, 25000]).slice(0, NZ).map(poort), root = new THREE.Group(); root.name = 'wereld'; scene.add(root); platteCamera(scene);
  const W = { gates: gx.map((g) => ({ ...g, shake: 0, huid: [null, null], vers: new THREE.Vector3() })), zoneAt: (x) => { let z = 0; while (z < NW && x >= W.gates[z].x + W.gates[z].dik / 2) z++; return z; }, bordX: () => { const g = W.gates[W.gates.length - 1]; return g.x + g.dik + 14; } }, NW = Math.min(NZ - 1, gx.length);   // NW: aantal overgangen
  const lights = [new THREE.HemisphereLight(0xc8ccff, 0x4a2090, 1.15), new THREE.DirectionalLight(0xfff0de, 3.0), new THREE.DirectionalLight(0x8ad4ff, 2.6)]; lights[1].position.set(-4.2, 7.8, 5.6); lights[2].position.set(5, 4, -8); for (const l of lights) { root.add(l); if (l.target) root.add(l.target); }
  const sky = makeSky(); root.add(sky.root); onStyle((s) => { sky.root.traverse((m) => { if (m.renderOrder === -60 || m.renderOrder === -205) m.renderOrder = s === 5 ? -205 : -60; }); }); const ground = makeGround(); root.add(ground.root); const clouds = makeClouds(14); root.add(clouds.mesh); onStyle((s) => { clouds.mesh.renderOrder = s === 5 ? -187 : -3; }); const flies = makeFlies(44); root.add(flies.mesh);
  const geos = {}, geo = (k, q) => { const id = k + q; if (!geos[id]) { LQ = Math.min(1, q * 1.15); const b = builder(); detail(q, () => GEO[k](b)); geos[id] = b.build(); LQ = 1; } return geos[id]; }, strips = [];
  const S = (name, o) => { const s = new Strip(W, root, geo(name, o.q ?? (o.z[0] < -16 ? 0.55 : 0.78)), { name, ...o }); s.far = o.far; strips.push(s); return s; };
  // --- lagen (van achter naar voren) ---
  const rug = (z) => { S('rug' + z, { zone: z, n: 3, W: 486, q: 0.8, z: [-150, -150], s: [1.35, 1.35], jit: 0, lean: 0, ry: 0, flip: false, y0: -1, top: 95 }); S('rug' + z, { zone: z, n: 4, W: 345.6, q: 0.8, z: [-88, -88], s: [0.72, 0.72], jit: 0, lean: 0, ry: 0, flip: false, y0: -0.5, top: 70 }); }; for (let z = 0; z < 3; z++) rug(z);
  // één rij verre bomen, dan de GROTE GEBOUWEN vlak achter de weg, dan kleine spulletjes langs het pad
  S('paddoboom', { zone: 0, n: 6, W: 132, z: [-25, -31], s: [1.0, 1.5], tint: 'hoed', top: 40 }); S('kronkelboom', { zone: 1, n: 6, W: 132, z: [-24, -31], s: [1.0, 1.4], tint: 'zacht', top: 40 }); S('mangrove', { zone: 2, n: 6, W: 132, z: [-24, -31], s: [1.0, 1.5], tint: 'zacht', top: 40 });
  [['dubbelhuis', 'werkplaats', 'stronkwinkel'], ['holleboom', 'runenpoort', 'hangnesten'], ['paalhuis', 'slakkenhuis', 'peulkas']].forEach((L, zone) => L.forEach((k, i) => S(k, { zone, n: 2, W: 108, ph: i * 18, z: [-7.6, -6.6], s: [0.92, 1.06], yaw: 0.06, lean: 0.02, jit: 0.08, rad: 6.5, q: 0.74, flip: true, top: 24, keep: zone ? undefined : [[-9, 3]] })));
  S('huis', { zone: 0, n: 3, W: 96, z: [-14.5, -16.5], s: [1.1, 1.35], tint: 'huis', yaw: 0.2, lean: 0.02, flip: false, rad: 3, q: 0.55, top: 28 }); S('peulsteel', { zone: 2, n: 4, W: 96, z: [-13, -16.5], s: [1.3, 1.9], rad: 2, top: 30 }); S('spar', { zone: 1, n: 5, W: 96, z: [-13.5, -16.5], s: [0.9, 1.25], tint: 'zacht', rad: 2, top: 30 });
  S('lantaarn', { zone: 0, n: 4, W: 72, z: [-3.7, -4.0], s: [1.05, 1.15], yaw: 0.2, top: 20 }); S('hek', { zone: 0, n: 4, W: 72, ph: 9, z: [-3.9, -4.2], s: [0.9, 1], yaw: 0.06, p: 0.7, top: 18 }); S('steen', { zone: 1, n: 4, W: 72, z: [-3.8, -4.4], s: [0.8, 1.1], yaw: 0.3, flip: false, top: 18 }); S('varen', { zone: 1, n: 6, W: 66, z: [-3.7, -4.6], s: [0.7, 1.0], tint: 'zacht', top: 18 }); S('moerasplant', { zone: 2, n: 6, W: 66, z: [-3.7, -4.6], s: [0.9, 1.3], top: 18 });
  S('minipaddo', { zone: 0, n: 5, W: 60, z: [-3.4, -4.4], s: [0.9, 1.4], tint: 'hoed', top: 18 }); S('minipaddo', { zone: 1, n: 4, W: 60, z: [-3.4, -4.4], s: [0.9, 1.4], tint: 'blauw', top: 18 }); S('minipaddo', { zone: 2, n: 5, W: 60, z: [-3.4, -4.4], s: [0.9, 1.6], tint: 'moeras', top: 18 });
  S('polletje', { tot: 2, n: 12, W: 60, z: [-3.1, -4.6], s: [0.9, 1.5], top: 18 }); S('polletje', { tot: 2, n: 8, W: 48, z: [2.9, 3.6], s: [0.8, 1.1], top: 14 });
  const isl = [S('eiland', { n: 4, W: 130, z: [-14, -30], y: [34, 52], s: [1, 1.7], tint: 'zacht', bot: 18, top: 75, p: 0.8, clear: false }), S('eiland', { n: 4, W: 150, z: [-16, -40], y: [62, 100], s: [1.2, 2.2], tint: 'zacht', bot: 45, top: 125, p: 0.8 })];
  // gebied 4 en 5 (na de rest, zodat gebied 1–3 precies op hun plek blijven staan)
  rug(3); rug(4); S('sneeuwden', { zone: 3, n: 6, W: 132, z: [-24, -31], s: [1.0, 1.4], top: 40 }); S('basaltrots', { zone: 4, n: 6, W: 132, z: [-24, -31], s: [1.0, 1.5], top: 40 });
  [['skihut', 'iglo', 'ijstoren'], ['smidse', 'theehuis', 'zuilenhuis']].forEach((L, q) => L.forEach((k, i) => S(k, { zone: q + 3, n: 2, W: 108, ph: i * 18, z: [-7.6, -6.6], s: [0.92, 1.06], yaw: 0.06, lean: 0.02, jit: 0.08, rad: 6.5, q: 0.74, top: 24 })));
  S('sneeuwspar', { zone: 3, n: 5, W: 96, z: [-13.5, -16.5], s: [0.9, 1.25], rad: 2, top: 30, midden: 1 }); S('gloeipaddo', { zone: 4, n: 4, W: 96, z: [-13, -16.5], s: [1.1, 1.6], rad: 2, top: 30, midden: 1 });
  S('ijslicht', { zone: 3, n: 4, W: 72, z: [-3.8, -4.2], s: [0.9, 1.1], yaw: 0.2, top: 18 }); S('sneeuwhoop', { zone: 3, n: 6, W: 66, z: [-3.7, -4.6], s: [0.8, 1.2], top: 18 }); S('lampion', { zone: 4, n: 4, W: 72, z: [-3.8, -4.1], s: [0.95, 1.1], yaw: 0.2, top: 20 }); S('kolen', { zone: 4, n: 6, W: 66, z: [-3.7, -4.6], s: [0.8, 1.2], top: 18 });
  S('minipaddo', { zone: 3, n: 4, W: 60, z: [-3.4, -4.4], s: [0.9, 1.4], tint: 'ijs', top: 18 }); S('minipaddo', { zone: 4, n: 4, W: 60, z: [-3.4, -4.4], s: [0.9, 1.5], tint: 'gloed', top: 18 });
  for (const [k, zone] of [['ijspol', 3], ['asgras', 4]]) { S(k, { zone, n: 10, W: 60, z: [-3.1, -4.6], s: [0.9, 1.5], top: 18 }); S(k, { zone, n: 6, W: 48, z: [2.9, 3.6], s: [0.8, 1.1], top: 14 }); }
  const zwam = makeZwam(W, root);
  // bord na de laatste zwam
  const end = new THREE.Group(); { const b = builder(); for (const s of [-1, 1]) b.tube(0x8a4f9a, [[s * 3.3, -0.2, 0, 0.26], [s * 3.2, 4.9, 0, 0.2]], { seg: 8 }); b.add(new THREE.BoxGeometry(6.6, 3.1, 0.2), 0x6a3a24, { p: [0, 3.4, -0.02] }); for (const s of [-1, 1]) cap(b, 0xff5f9a, [s * 3.2, 4.85, 0], [0.7, 0.5, 0.7], { gl: 0.3 }); const g = b.build(); g.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1, 0]), 4)); const m = new THREE.InstancedMesh(g, decorMats()[1], 1); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; decorSchil(m); end.add(m); const t = sign([['To be', 84, '#ffd84a', 80], ['continued', 72, '#ff9ad8', 172]], 6.2, 2.8); t.position.set(0, 3.4, 0.12); end.add(t); }
  end.position.set(W.bordX(), 0, -4); root.add(end);
  const koK = makeKo(); root.add(koK.root); let koWas = false;
  const over = (i, x) => { const g = W.gates[i], m = g.x + g.dik / 2, b = Math.max(6, g.dik / 2 - 20); return sst(m - b, m + b, x); };
  const hero = { x: 0, y: 5 }; let t = 0, quality = 2, near = -1;
  const mix3 = (out, k, f) => { const i = Math.min(NZ - 2, Math.floor(f)), u = f - i; out.copy(ZONES[i][k]).lerp(ZONES[i + 1][k], u); };
  const self = {
    root, setStyle, get stijl() { return ST.n; }, VIEW, LAUNCH, zoneAt: W.zoneAt, groundY: () => 0, gateX: (i) => W.gates[i].x, get zoneName() { return ZONES[W.zoneAt(hero.x)].naam; },
    gateDik: (i) => W.gates[i].dik, shakeGate(i, kracht = 1) { const g = W.gates[i]; if (g) g.shake = Math.max(g.shake, Math.sqrt(clamp(kracht || 1, 0, 1.6))); },
    setGates(L) { L.map(poort).forEach((q, i) => { const g = W.gates[i]; if (!g) return; const o = g.dik; g.x = q.x; g.dik = q.dik; if (o !== q.dik) { zwam.leeg(g); zwam.vul(g, i); } }); zwam.herzet(); end.position.x = W.bordX(); for (const s of strips) s.k.fill(-99999); },
    setGang(i, A, bas = 0) { const g = W.gates[i]; if (!g) return; g.bas = bas; zwam.leeg(g); zwam.herzet(); for (let k = 0; k < g.gang.length; k++) if (A && A[k]) { g.gang[k] = A[k]; zwam.hap(g, k, A[k]); } },
    eet(i, k, bits) { const g = W.gates[i]; if (!g || k < 0 || k >= g.gang.length) return; const n = (bits & ~g.gang[k]) >>> 0; if (!n) return; g.gang[k] |= n; zwam.hap(g, k, n); let y = 0, c = 0; for (let r = 0; r < RIJEN; r++) if (n >>> r & 1) { y += r + 0.5; c++; } g.vers.set(k * KOL + 1, y / c, 1); },
/** n = hoe vaak de maan al geraakt is */
    maanStand(n) { sky.zetStand(n); }, zetRood(k) { sky.uRood.value = k; },
    maanZicht(k) { if (sky.isWeg()) k = 0; sky.moon.material.uniforms.uZicht.value = k; sky.moon.visible = k > 0.002; },
    setHuid(i, y, achter = false) { const g = W.gates[i]; if (!g) return; if (y === null || y === undefined) { g.huid[0] = g.huid[1] = null; return; } const k = achter ? 1 : 0; if (g.huid[k]) return; g.huid[k] = { y: clamp(y, 1.4, HX + 20), t: 0 }; g.shake = Math.max(g.shake, 1); },
    // 2 = alles · 1 = licht per hoekpunt, minder wolken · 0 = ook zonder verste rug, voorgrond en middelste rij, weinig vonkjes
    setQuality(q) { quality = q; clouds.mesh.geometry.instanceCount = [5, 9, 14][q]; flies.mesh.geometry.instanceCount = [4, 8, 14][q]; const D = decorMats(); for (const s of strips) { const o = s.o; s.mat3 = D[s.near && (q === 2 || ST.n) ? 1 : 0]; s.mesh.material = s.vlak ? ONZ : s.mat3; s.vis = !(q === 0 && (o.name === 'voorgrond' || o.z[0] === -150 || o.name === 'spar' || o.name === 'peulsteel' || (o.name === 'huis') || o.midden || (o.name === 'polletje' && o.n === 8) || o.z[1] === 3.6)); } },
    // vooraf alles één keer zichtbaar maken (zie prewarm in actors.js)
    warm(on) { if (on) koK.paint(); koK.root.visible = on; for (const s of strips) { s.mesh.visible = on || s.act > 0; s.mesh.count = on ? Math.max(1, s.act) : s.act; if (s.hull) s.hull.count = s.mesh.count; if (s.pm) s.pm.count = s.mesh.count; } zwam.warm(on); end.visible = on; clouds.mesh.visible = sky.aur.visible = on && !ST.n; for (const m of ground.root.children) m.visible = on && (ST.n > 0 || m !== ground.banden); if (!on) ground.banden.visible = ST.n > 0; },
    frame(cam, x, y, zoom = 1) { if (cam.fov !== VIEW.fov) { cam.fov = VIEW.fov; cam.updateProjectionMatrix(); } cam.position.set(x, y, VIEW.z * zoom); cam.rotation.set(0, 0, 0); },
    update(dt, camX, camY, speed = 0, h = null) {
      t += dt; U.uTime.value = t; if (h) { hero.x = h.x; hero.y = h.y; } else { hero.x = camX; hero.y = camY; }
      if (KO.t > 0 || koWas) {   // K.O.-kaart in plaats van de wereld
        const on = KO.t > 0; if (on !== koWas) { koWas = on; for (const c of root.children) if (!c.isLight && !(c.isObject3D && c.type === 'Object3D')) { if (on) { c.userData.ko = c.visible; c.visible = c === koK.root; } else if (c === koK.root) c.visible = false; else c.visible = c.userData.ko; } }
        if (on) { const k = KO.dur - KO.t; koK.u.uK.value = Math.max(0, 1 - k * 9); const p = k < 0.09 ? 2.3 - k / 0.09 * 1.4 : 0.9 + 0.13 * Math.exp(-(k - 0.09) * 14) * Math.cos((k - 0.09) * 50) + (k - 0.09) * 0.05; koK.w.scale.setScalar(p); koK.w.position.set(camX - 0.6, camY + 1.5, -2.6); koK.w.rotation.z = 0.03; KO.t = Math.max(0, KO.t - dt); return; }
      }
      let f = 0; for (let i = 0; i < NW; i++) f += over(i, camX); USN.value = clamp(f - 2, 0, 1) * clamp(4 - f, 0, 1); mix3(G.uTop.value, 'top', f); mix3(G.uMid.value, 'mid', f); mix3(G.uHor.value, 'hor', f); mix3(flies.u.uCol.value, 'spark', f); mix3(G.uHz.value, 'hil', f); G.uHz.value.convertLinearToSRGB();
      if (ST.n) { const zi = W.zoneAt(camX), L = LAND[ST.n], i = Math.min(NZ - 2, Math.floor(f)), uu = f - i; if (SU.uZn.value !== zi || koWas) setZone(zi); for (let q = 0; q < 9; q++) G.uL.value[q].copy(rawCol(L[i][q], _c)).lerp(rawCol(L[i + 1][q], _c2), uu); G.uHz.value.copy(G.uL.value[3]); flies.u.uCol.value.copy(G.uL.value[8]); tikStijl(t); } G.uCamY.value = camY; UBL.value = clamp(Math.abs(speed) / 60 * 0.55 / 24, 0, 0.05); sky.uCam.value.set(camX, camY); sky.aur.visible = camY > 30 && !ST.n;
      ground.root.visible = camY < 120; if (camY < 120) ground.update(camX, W.gates); clouds.uCam.value.set(camX, camY); clouds.mesh.visible = camY > 6 && camY < 128; flies.u.uCam.value.set(camX, camY); flies.u.uSp.value = clamp(speed / 40, 0, 0.5);
      for (const s of strips) s.update(camX, camY); end.visible = Math.abs(camX - end.position.x) < 60;
      zwam.update(dt, t, camX, camY, hero); const bin = zwam.binnen(camX, camY); sky.root.visible = !bin; if (bin) { for (const s of strips) s.mesh.visible = false; clouds.mesh.visible = ground.banden.visible = false; for (const m of ground.root.children) m.visible = false; } else ground.banden.visible = ST.n > 0;
    },
    dispose() { scene.remove(root); for (const s of strips) s.dispose(); clouds.tex.dispose(); },
  };
  onStyle(() => self.setQuality(quality)); if (opts.quality !== undefined) self.setQuality(opts.quality); self.update(0, 0, VIEW.minY, 0); return self;
}

// ---------- onder de grond ----------
/** doorsnede van de aarde waar de Tunnelworm doorheen graaft: lagen, kiezels, rotsen en de gegraven gang. Staat vóór de weg; Z = diepte van het vlak */
export const AARDE_Z = 4.2;
export function maakAarde(scene) {
  const N = 256, D = new Float32Array(N * 4).fill(99), T = new THREE.DataTexture(D, N, 1, THREE.RGBAFormat, THREE.FloatType); T.minFilter = T.magFilter = THREE.NearestFilter; T.wrapS = THREE.RepeatWrapping; T.needsUpdate = true;
  const u = { uP: { value: T }, uKop: { value: new THREE.Vector3(0, 0, 0) }, uS: { value: 0 }, uR: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 99, 0, 0)) }, uInk: SU.uInk };
  const M = new THREE.Mesh(new THREE.PlaneGeometry(64, 30), new THREE.ShaderMaterial({ toneMapped: false, uniforms: u, vertexShader: `varying vec2 w; uniform float uS; void main(){ vec4 q = modelMatrix * vec4(position, 1.0); w = vec2(q.x - uS, q.y - 0.24 * q.z); gl_Position = projectionMatrix * viewMatrix * q; }`, fragmentShader: `precision highp float; varying vec2 w; uniform sampler2D uP; uniform vec3 uKop, uInk; uniform vec4 uR[12];
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gol(float x, float f){ return sin(x * f) + 0.5 * sin(x * f * 2.3 + 1.7) + 0.3 * sin(x * f * 4.1 + 0.6); }
float ras(vec2 p, float k){ vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p * 5.2; float r = length(fract(g) - 0.5), a = fwidth(g.x) * 0.9; return smoothstep(-a, a, k * 0.76 - r); }
float pad(float x){ float i = floor(x / 0.5), f = fract(x / 0.5); float a = texture2D(uP, vec2((mod(i, 256.0) + 0.5) / 256.0, 0.5)).x, b = texture2D(uP, vec2((mod(i + 1.0, 256.0) + 0.5) / 256.0, 0.5)).x; if (a > 50.0) return b; if (b > 50.0) return a; return mix(a, b, f); }
void main(){
  float top = -0.95 + 0.07 * gol(w.x, 0.9), y = w.y - 0.10 * gol(w.x, 0.35); if (w.y > top) discard; float px = fwidth(w.y);
  vec3 A = vec3(0.47, 0.26, 0.33), B = vec3(0.36, 0.19, 0.33), C = vec3(0.26, 0.14, 0.31), E = vec3(0.18, 0.10, 0.27);
  float l1 = -3.6 + 0.28 * gol(w.x, 0.21), l2 = -7.0 + 0.34 * gol(w.x + 40.0, 0.17), l3 = -10.6 + 0.3 * gol(w.x + 90.0, 0.19);
  vec3 c = w.y > l1 ? mix(A, B, ras(w, clamp((l1 + 1.3 - w.y) * 0.55, 0.0, 0.7))) : w.y > l2 ? mix(B, C, ras(w, clamp((l2 + 1.5 - w.y) * 0.45, 0.0, 0.7))) : w.y > l3 ? mix(C, E, ras(w, clamp((l3 + 1.5 - w.y) * 0.45, 0.0, 0.7))) : E;
  // dieper kom je pas met een betere worm: blauwe grotgrond, een kristallaag die gloeit, en helemaal onderin gloeiend gesteente
  float l4 = -16.5 + 0.5 * gol(w.x + 20.0, 0.16), l5 = -23.5 + 0.5 * gol(w.x + 70.0, 0.14), l6 = -31.0 + 0.5 * gol(w.x + 120.0, 0.15); vec3 F = vec3(0.12, 0.14, 0.33), Kk = vec3(0.07, 0.22, 0.36), H = vec3(0.32, 0.09, 0.20);
  if (w.y < l4 + 1.6) c = mix(c, F, w.y < l4 ? 1.0 : ras(w, clamp((l4 + 1.5 - w.y) * 0.45, 0.0, 0.7))); if (w.y < l5 + 1.6) c = mix(c, Kk, w.y < l5 ? 1.0 : ras(w, clamp((l5 + 1.5 - w.y) * 0.45, 0.0, 0.7))); if (w.y < l6 + 1.6) c = mix(c, H, w.y < l6 ? 1.0 : ras(w, clamp((l6 + 1.5 - w.y) * 0.45, 0.0, 0.7)));
  if (w.y < l4) { vec2 kg = w / vec2(5.2, 4.4), kk = floor(kg); float kq = h2(kk + 17.0); if (kq > 0.45) { vec2 m = (fract(kg) - 0.5 - 0.35 * (vec2(h2(kk + 1.3), h2(kk + 5.9)) - 0.5)) * vec2(5.2, 4.4); vec3 gl = w.y > l5 ? vec3(0.45, 0.42, 0.85) : w.y > l6 ? vec3(0.25, 0.85, 0.85) : vec3(1.0, 0.55, 0.20);
    for (float j = -1.0; j < 1.5; j++) { float a = j * 0.55 + (kq - 0.7) * 1.2, le = (1.15 - 0.35 * abs(j)) * (0.6 + kq * 0.7); vec2 z = mat2(cos(a), -sin(a), sin(a), cos(a)) * (m + vec2(0.0, 0.6)); float d = max(abs(z.x) - 0.24 * min(1.0, (le * 1.0 - z.y) * 2.2), max(-z.y, z.y - le)); if (d < -0.02) c = z.x < -0.04 ? gl * 1.12 : gl * 0.66; else if (d < 0.06) c = uInk; } } }
  if (w.y < l6) { float ad = abs(gol(w.x * 0.5 + w.y * 0.9, 0.8) - gol(w.y * 1.1 - w.x * 0.3, 0.7)); if (ad < 0.16) c = mix(vec3(1.0, 0.62, 0.18), c, step(0.09, ad)); if (ad < 0.16 && ad >= 0.09) c = vec3(0.85, 0.25, 0.14); }
  // kiezels en lichte vlekjes, vast in de aarde
  vec2 g = w / vec2(2.6, 1.9), k = floor(g); float q = h2(k); if (q > 0.52) { vec2 m = (fract(g) - 0.5 - 0.42 * (vec2(h2(k + 3.1), h2(k + 7.7)) - 0.5)) * vec2(2.6, 1.9); float a = q * 40.0; m = mat2(cos(a), -sin(a), sin(a), cos(a)) * m * vec2(1.0, 1.5); float r = 0.10 + 0.24 * fract(q * 17.0), d = length(m) - r; if (d < 0.0) c = mix(c * 1.55, c * 1.9, step(0.02, m.y - r * 0.15)); else if (d < 0.05) c *= 0.55; }
  // de gang achter de worm
  float p = pad(w.x); if (p < 50.0 && w.x < uKop.x + 1.7) { float R = 1.42 + 0.13 * sin(w.x * 2.7) + 0.09 * sin(w.x * 6.1 + p), d = abs(w.y - p) - R; if (w.x > uKop.x) d = length(w - uKop.xy) - R; if (d < 0.0) { c = mix(vec3(0.10, 0.05, 0.20), vec3(0.15, 0.08, 0.27), ras(w, clamp((p - w.y) * 0.5, 0.0, 0.6))); if (d > -0.10) c = uInk; } else if (d < 0.22) c *= 1.28; }
  // rotsen
  for (int i = 0; i < 12; i++) { vec4 r = uR[i]; vec2 m = w - r.xy; if (abs(m.x) > 2.6 || abs(m.y) > 2.6 || r.z <= 0.0) continue; float a = atan(m.y, m.x) + r.w, s = 6.2832 / 7.0, b = (floor(a / s) + 0.5) * s, d = cos(a - b) * length(m) / (0.93 + 0.10 * sin(floor(a / s) * 5.3 + r.w)) - r.z * 0.96; if (d < 0.0) { float li = dot(normalize(vec2(cos(b - r.w), sin(b - r.w))), normalize(vec2(-0.5, 0.86))); c = li > 0.35 ? vec3(0.72, 0.75, 0.88) : li > -0.45 ? vec3(0.47, 0.49, 0.66) : vec3(0.31, 0.31, 0.50); vec2 o = m + r.z * vec2(0.16, -0.20); float a2 = atan(o.y, o.x) - r.w * 1.7, s2 = 6.2832 / 5.0, b2 = (floor(a2 / s2) + 0.5) * s2, d2 = cos(a2 - b2) * length(o) - r.z * 0.44; if (d2 < 0.0) c = vec3(0.60, 0.63, 0.78); vec2 kr = m - r.z * vec2(0.30, -0.25); if (abs(kr.x + 0.35 * abs(fract(kr.y * 2.2 + r.w) - 0.5) - 0.05) < 0.035 && abs(kr.y) < r.z * 0.34) c = uInk; if (length(m + r.z * vec2(0.45, 0.35)) < 0.09 || length(m + r.z * vec2(0.30, 0.52)) < 0.06) c = vec3(0.26, 0.26, 0.44); if (d > -0.10) c = uInk; } }
  if (w.y > top - 0.11) c = uInk; else if (w.y > top - 0.32) c = vec3(0.60, 0.36, 0.38);
  gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}` })); M.frustumCulled = false; M.visible = false; M.name = 'aarde'; scene.add(M); let vorig = null;
  return { mesh: M, wis() { D.fill(99); T.needsUpdate = true; vorig = null; },
    /** kop van de worm (midden van de gang) en de rotsen van deze rit */
    sync(aan, camX, x, y, graaft, rotsen, camY = 0, slip = 0, dr = 0) { M.visible = aan; if (!aan) return; x -= slip; u.uS.value = slip; M.position.set(camX, Math.min(-15, camY) + 0.24 * AARDE_Z, AARDE_Z); u.uKop.value.set(graaft ? x : u.uKop.value.x, graaft ? y : u.uKop.value.y, 0);
      if (graaft) { const van = vorig || [x, y], a = Math.floor(van[0] / 0.5), b = Math.ceil(x / 0.5) + 5; for (let i = a; i <= b; i++) { const q = x > van[0] ? Math.min(1, Math.max(0, (i * 0.5 - van[0]) / (x - van[0]))) : 1; D[(((i % N) + N) % N) * 4] = van[1] + (y - van[1]) * q; } for (let i = b + 1; i < b + 90; i++) D[(((i % N) + N) % N) * 4] = 99; vorig = [x, y]; T.needsUpdate = true; }
      let n = 0; for (const r of rotsen || []) if (r.heel && Math.abs(r.x + dr - camX) < 31 && n < 12) u.uR.value[n++].set(r.x + dr - slip, r.y, r.r, r.ph); for (; n < 12; n++) u.uR.value[n].z = 0; } };
}
/** één decorstuk los, voor tests/p2kijk.html */
export function losDecor(name) {
  const root = new THREE.Group(), b = builder(); LQ = 1; detail(0.9, () => GEO[name](b)); const g = b.build(), it = new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1, 0.5]), 4), I = new THREE.Matrix4(); g.setAttribute('iT', it);
  if (ST.n !== 5) { const m = new THREE.InstancedMesh(g, decorMats()[1], 1); m.setMatrixAt(0, I); m.frustumCulled = false; root.add(m); } else { const v = vel('d_' + name), q = new THREE.BufferGeometry(); q.index = v.geo.index; for (const k in v.geo.attributes) q.setAttribute(k, v.geo.attributes[k]); q.setAttribute('iT', it); const m = new THREE.InstancedMesh(q, platMat(DECOR_VS, v.tex, { ...G }, DECOR_FS), 1); m.setMatrixAt(0, I); m.frustumCulled = false; root.add(m); }
  return { root };
}
