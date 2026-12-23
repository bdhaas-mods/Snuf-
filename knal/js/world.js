// world.js — de wereld van SNUF KNALT!  (ART)
// ---------------------------------------------------------------------------------------------------------------------
// const world = createWorld(scene, { gates: [{ x, dik }, …] })   de Reuzenzwammen: x = voorkant van de huid, dik = meters (90/130/180); [2] = einde van deel 1 (bord "Wordt vervolgd")
// world.update(dt, camX, camY, speed, hero?)    hero = {x, y}: de zwam kijkt naar hem
// world.zoneAt(x) → 0 | 1 | 2, wisselt halverwege de zwam · world.groundY(x) → 0 · ZONES[i].naam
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
import { ST, SU, V2D, F2D, HULL_FS, LAND, reg, hullMat, regHull, onStyle, setZone, setStyle, tikStijl, platteCamera, rawCol, schilGeo } from './stijl.js';
import { TAU, PI, clamp, lerp, damp, sst, fr, hash, U, builder, blobGeo, lathe, tubeGeo, eye, detail, KO } from './artkit.js';
import { ZAKKEN } from './balance.js';
import { PLATEN, VEL, schilderVel, schilderVerte, glad, kwast } from './decor.js';

export const VIEW = { fov: 36, z: 17.8, minY: 4.3 };   // vaste zoom: ± 25 × 11,6 m
export const LAUNCH = { paddoX: 0, portierX: 9 };
const C = (h) => new THREE.Color(h);
export const ZONES = [
  { naam: 'Shroomville Outskirts', top: C(0x24126a), mid: C(0x5b2cae), hor: C(0xff7f62), hil: C(0x43259a), g0: '#1d6a68', g1: '#165553', path: '#9079d6', glow: '#ffb24a', spark: C(0xffb868) },
  { naam: 'Whisperwood', top: C(0x0a1a60), mid: C(0x1a56b4), hor: C(0x54e4e4), hil: C(0x174a9c), g0: '#137476', g1: '#0e5c62', path: '#7f9fe2', glow: '#5ef0ff', spark: C(0x7af4ff) },
  { naam: 'Glowing Swamp', top: C(0x220a4c), mid: C(0x56208c), hor: C(0xbcf050), hil: C(0x4a2282), g0: '#47752c', g1: '#375f28', path: '#a582c8', glow: '#c8ff4a', spark: C(0xc8ff50) },
];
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
  { vec4 o = modelMatrix * instanceMatrix[3]; vC = NAAR_INKT(color * iT.rgb); float f = clamp((-o.z - 9.0) / 16.0, 0.0, 1.0); ${vx ? 'vC = mix(vC, uHz * (1.0 + 0.16 * clamp((-o.z - 45.0) / 80.0, 0.0, 1.0)), (STIJL == 2 ? 1.0 : 0.86) * f * (1.0 - 0.75 * min(aMat.y, 1.0)));' : 'vD = f;'} gl_Position = knalPos(w.xyz, n, o.xy, o.z, 1.15); }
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
  vec3 kk = toon(vC, normalize(vN), vec3(vM.x * 0.55, vM.yz)); kk = mix(vec3(dot(kk, vec3(0.3, 0.59, 0.11))), kk, 0.66); kk = mix(kk, vec3(0.42, 0.34, 0.66), 0.26);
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

// ---------------------------------------------------------------------------
// Platen: geschilderde uitgeknipte lagen. Eén vel per gebied (decor.js); een strook is één tekenronde met een vaste set exemplaren die
// rond de camera doorschuift. Vooraf vermenigvuldigde alfa, dus zachte randen zonder rafels of donkere zoom.
// ---------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color();
const plaatTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2; return t; };
const kaartMat = (map, rek = 0) => reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uHz: G.uHz, map: { value: map } }, vertexShader: `attribute vec4 iP, iU, iS; uniform float uTime; varying vec2 u; varying float vF;
void main() { float k = position.y * ${(1 + rek).toFixed(1)} - ${rek.toFixed(1)}, s = abs(iP.w); vec3 w = vec3(iP.x + (position.x - 0.5) * iS.x * iP.w + sin(uTime * 1.7 + iP.x * 1.3) * iS.w * k * k, iP.y + (k * iS.y - iS.z) * s, iP.z);
  u = iU.xy + iU.zw * vec2(position.x, max(k, 0.004)); vF = ${rek ? '0.0' : '0.62 * clamp((-iP.z - 9.0) / 16.0, 0.0, 1.0)'};
#if STIJL > 0
  float d = iP.z < -5.0 ? 17.8 / (17.8 - iP.z) : 1.0; vec4 q = viewMatrix * vec4(w, 1.0); q.xy *= d; if (d < 1.0) q.y += 0.24 * iP.z; gl_Position = projectionMatrix * q;
#else
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
#endif
}`, fragmentShader: 'varying vec2 u; varying float vF; uniform sampler2D map; uniform vec3 uHz; void main() { vec4 t = texture2D(map, u, -0.6); gl_FragColor = vec4(mix(t.rgb, uHz * t.a, vF), t.a); }' }));
const plek = (z, n) => { const [x, y, d] = VEL[z].k[n], [w, h, o] = PLATEN[n], H = VEL[z].h; return { u: [(x + 1) / 2048, 1 - (y + h * d - 1) / H, (w * d - 2) / 2048, (h * d - 2) / H], w, h, o }; };
let _sid = 1;
class Strook {   // o: n, W (lengte), z, s, namen (platen), p (kans), rad, wind, cam (zichtbaar naar het gebied van de camera)
  constructor(W, root, mat, o) {
    const n = this.n = o.n, g = this.g = new THREE.InstancedBufferGeometry(); this.o = o; this.world = W; this.id = _sid++; this.W = o.W; this.k = new Int32Array(n).fill(-99999); this.on = new Uint8Array(n); this.act = 0; this.D = new Float32Array(n * 12);
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.A = ['iP', 'iU', 'iS'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    this.P = o.platen; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.name = o.name; this.mesh.renderOrder = o.ro; root.add(this.mesh);
  }
  /** welke plaat hoort bij vak j: per drietal een andere volgorde, nooit twee keer dezelfde naast elkaar */
  soort(j) { const L = this.P.length; if (L < 2) return 0; const vol = (b) => { const h = Math.floor(hash(b * 5.7 + this.id) * 6), a = h % 3; return h > 2 ? [a, (a + 2) % 3, (a + 1) % 3] : [a, (a + 1) % 3, (a + 2) % 3]; }, b = Math.floor(j / 3), q = vol(b), v = vol(b - 1); return (q[0] === v[2] ? [q[1], q[0], q[2]] : q)[j - b * 3]; }
  update(cx, cy) {
    const { n, W, o, D } = this; let dirty = false; const step = W / n;
    for (let i = 0; i < n; i++) {
      const bx = (i + 0.5) * step + (o.ph || 0), k = Math.round((cx - bx) / W); if (k === this.k[i]) continue; this.k[i] = k; dirty = true;
      const h = hash(this.id * 17.3 + i * 3.7 + k * 9.1), h2 = hash(h * 311 + i), h3 = hash(h2 * 177 + k), x = bx + k * W + (h - 0.5) * step * (o.jit ?? 0.7), z = lerp(o.z[0], o.z[1], h2);
      let ok = o.cam || (o.zone === undefined || this.world.zoneAt(x) === o.zone) && h3 < (o.p ?? 1); if (!o.cam && z > -22) { const m = o.y ? 26 : (o.rad || 0) * 1.05 + 3; for (const g of this.world.gates) if (x > g.x - m && x < g.x + g.dik + m) ok = false; } if (o.zone === 2 && z > -12 && Math.abs(x - this.world.gates[2].x - this.world.gates[2].dik - 14) < 6 + (o.rad || 0)) ok = false; if (o.keep) for (const [a, c] of o.keep) if (x > a && x < c) ok = false;
      this.on[i] = ok ? 1 : 0; if (!ok) continue; const s = lerp(o.s[0], o.s[1], h3), y = o.y ? lerp(o.y[0], o.y[1], hash(h3 * 97)) : (o.y0 || 0), q = this.P[this.soort(k * n + i)];
      D.set([x, y, z, o.flip && h > 0.5 ? -s : s, ...q.u, q.w, q.h, q.o, (o.wind || 0) * s], i * 12);
    }
    if (dirty) { let a = 0; for (let i = 0; i < n; i++) if (this.on[i]) { for (let j = 0; j < 12; j++) this.A[j >> 2].array[a * 4 + j % 4] = D[i * 12 + j]; a++; } this.act = a; this.tel(a); for (const q of this.A) q.needsUpdate = true; }
    this.mesh.visible = this.act > 0 && this.vis !== false && (!o.cam || this.world.zoneAt(cx) === o.zone) && (o.top === undefined || cy < o.top) && (o.bot === undefined || cy > o.bot);
  }
  tel(a) { this.g.instanceCount = a; }
  dispose() { this.g.dispose(); }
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
function weg2D(n, i) {   // pad als vlakke strook: 48 m × 5,6 m (in beeld ± 45 px hoog), met de kwast: twee karrensporen, een paar ingelopen stenen
  const w = 2048, h = 256, [c, x] = canvas(w, h), L = LAND[n][i].map(hx), ink = n === 3 ? L[7] : '#' + { 1: ['160826', '08102c', '160724'], 2: ['1b0f3b', '0b1538', '1d0a2e'] }[n][i], nr = (q) => parseInt(q.slice(1), 16); _rs = 31 + i; const K = kwast(x, 5 + i, nr(ink)); x.fillStyle = L[6]; x.fillRect(0, 0, w, h);
  const st = (px, y, l, d, col, a, b = 0) => { for (const o of [-w, 0, w]) if (px + o + l > 0 && px + o < w) K.streek([[px + o, y], [px + o + l * 0.35, y + b], [px + o + l * 0.7, y - b * 0.6], [px + o + l, y + b * 0.3]], d, nr(col), a, { rauw: 1 }); }, hi = hexMix(L[6], '#ffffff', 0.22), lo = hexMix(L[6], L[7], 0.45), G2 = (y0, a, f) => { x.beginPath(); x.moveTo(0, h); for (let q = 0; q <= w; q += 8) x.lineTo(q, y0 + a * Math.sin(q / w * TAU * 5 + f) + a * 0.6 * Math.sin(q / w * TAU * 13 + f * 2)); x.lineTo(w, h); x.fill(); };
  for (let k = 0; k < 20; k++) st(rr(w), rr(44, 160), rr(160, 420), rr(12, 26), k % 2 ? hi : lo, 0.13, rr(-4, 4));
  for (const y of [82, 146]) for (let k = 0; k < 7; k++) { const px = (k + rr(0, 0.35)) * w / 7, l = rr(170, 270); st(px, y + rr(-3, 3), l, 11, lo, 0.42, rr(-3, 3)); }
  x.fillStyle = lo; x.globalAlpha = 0.55; G2(182, 5, 1 + i); x.fillStyle = L[7]; x.globalAlpha = 0.6; G2(200, 4, 3 + i); x.globalAlpha = 1;
  // stenen in groepjes van twee of drie, half in de grond
  for (const [px0, y0] of [[210, 112], [700, 60], [1020, 124], [1490, 108], [1830, 62]]) for (let k = 0, m = 2 + Math.floor(rr(2)); k < m; k++) { const px = px0 + k * rr(62, 84), y = y0 + rr(-9, 9), bw = rr(22, 36) * (k ? 0.75 : 1), bh = bw * 0.40; K.vlek(px, y + 4, bw * 1.05, bh, nr(L[7]), { dof: 0 }); K.vlek(px - 1, y - 1, bw * 0.94, bh * 0.82, nr(hexMix(L[6], '#ffffff', 0.16)), { dof: 0 }); st(px - bw * 0.55, y - bh * 0.35, bw * 0.7, 5, hexMix(L[6], '#ffffff', 0.5), 0.6, 1); }
  x.fillStyle = hi; x.beginPath(); x.moveTo(0, 0); for (let q = 0; q <= w; q += 8) x.lineTo(q, 25 + 2.5 * Math.sin(q / w * TAU * 9) + 1.6 * Math.sin(q / w * TAU * 21 + 1)); x.lineTo(w, 0); x.fill(); x.fillStyle = ink; x.beginPath(); x.moveTo(0, 0); for (let q = 0; q <= w; q += 8) x.lineTo(q, 14 + 2 * Math.sin(q / w * TAU * 7 + 2)); x.lineTo(w, 0); x.fill();
  x.fillStyle = ink; G2(213, 1.5, 2); x.fillStyle = L[7]; G2(224, 1.5, 2.2); for (let k = 0; k < 16; k++) st(rr(w), rr(234, 250), rr(50, 170), 7, hexMix(L[7], '#0a0420', 0.35), 0.55, 1); const t = tex(c); return t;
}
function gras2D() {   // losse plukken in kwaststreken, doorzichtig: 30 × 15 m; wit = lichter dan de weide, zwart = donkerder
  const W = 1024, H = 512, [c, x] = canvas(W, H), K = kwast(x, 23, 0); _rs = 23; const T = (px, py, f) => { for (const a of [-W, 0, W]) for (const b of [-H, 0, H]) f(px + a, py + b); };
  for (let k = 0; k < 11; k++) { const px = rr(W), py = rr(H), l = rr(90, 210), d = rr(7, 13); T(px, py, (a, b) => K.streek([[a - l / 2, b], [a, b + 5], [a + l / 2, b - 2]], d, 0, 0.6, { rauw: 1 })); }
  for (let k = 0; k < 24; k++) { const px = rr(W), py = rr(H), h = rr(15, 27), d = k % 3 === 0, m = 3 + Math.floor(rr(3)), S = Array.from({ length: m }, (_, i) => [(i / (m - 1) - 0.5) * 1.3, rr(0.75, 1.1)]); T(px, py, (a, b) => { for (const [q, e] of S) K.streek([[a + q * 8, b], [a + q * 13, b - h * 0.55 * e], [a + q * (14 + h * 0.6), b - h * e]], 6.5, d ? 0xffffff : 0, 1, { rauw: 1, bot: 1 }); }); }
  return tex(c, true, true);
}
function maan2D(n) {
  const N = 384, [c, x] = canvas(N, N), m = N / 2, R = 104, O = (a, b, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(m + a, m + b, r, 0, 7); x.fill(); }, K = [[30, -30, 20], [-38, -12, 15], [8, 40, 27], [-14, -64, 11], [-50, 40, 12], [66, 16, 9], [52, 56, 12]];
  if (n === 1) { const Q = kwast(x, 3, 0x2f1c49), kr = (r, a, f) => { x.fillStyle = `rgba(255,226,196,${a})`; Q.pad(glad(Array.from({ length: 14 }, (_, i) => { const t = i / 14 * TAU, q = r * (1 + 0.022 * Math.sin(i * 2.4 + f)); return [m + Math.cos(t) * q, m + Math.sin(t) * q]; }))); x.fill(); }; kr(172, 0.07, 1); kr(142, 0.10, 2);
    O(0, 0, R + 5, '#4a3470'); O(0, 0, R, '#c9a4e0'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); O(-19, -17, R, '#fff0cc'); for (const [a, b, l, d, k] of [[-62, -52, 70, 13, -0.5], [-78, 6, 46, 10, -0.2], [-8, 78, 62, 11, -0.12]]) Q.streek([[m + a, m + b], [m + a + l * 0.5, m + b + l * k * 0.7], [m + a + l, m + b + l * k]], d, 0xffffff, 0.45, { rauw: 1 });
    for (const [a, b, r, f] of [[-26, -8, 30, 0.88], [20, -58, 13, 0.7], [44, 36, 18, 0.95], [-6, 64, 9, 0.8], [58, -14, 7, 1.1], [-66, 34, 8, 1.1]]) { x.save(); x.translate(m + a, m + b); x.scale(1, f); x.fillStyle = '#e4c2ce'; Q.pad(glad(Array.from({ length: 9 }, (_, i) => { const t = i / 9 * TAU, q = r * (1 + 0.05 * Math.sin(i * 3.1 + a)); return [Math.cos(t) * q, Math.sin(t) * q]; }))); x.fill(); x.restore(); Q.streek([[m + a - r * 0.95, m + b + r * 0.25 * f], [m + a - r * 0.75, m + b - r * 0.72 * f], [m + a + r * 0.1, m + b - r * 1.02 * f], [m + a + r * 0.7, m + b - r * 0.7 * f]], r * 0.20 + 1.5, 0xa27cb8, 1, { rauw: 1 }); } x.restore(); }
  else if (n === 2) { O(13, 11, R, '#ff5a3c'); O(0, 0, R, '#fbe9cf'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); for (const [a, b, r] of K) O(a, b, r, '#ff8fa8'); x.globalAlpha = 1; for (let i = 0; i < 260; i++) { x.fillStyle = '#6a34a0'; x.fillRect(m + 20 + rr(100), m - 40 + rr(150), 2, 2); } x.restore(); }
  else { O(0, 0, 176, 'rgba(255,236,214,.10)'); O(0, 0, 140, 'rgba(255,236,214,.14)'); O(0, 0, R + 5, '#8a62b0'); O(0, 0, R, '#e2c4e2'); x.save(); x.beginPath(); x.arc(m, m, R, 0, 7); x.clip(); O(-16, -14, R, '#fff3dc'); for (const [a, b, r] of K) { O(a, b, r, '#edd0d6'); O(a + 2, b + 3, r * 0.8, '#f6dfdc'); } x.globalAlpha = 0.10; x.strokeStyle = '#a06ab0'; for (let i = 0; i < 40; i++) { x.lineWidth = rr(4, 10); const a = rr(-100, 80), b = rr(-90, 100); x.beginPath(); x.moveTo(m + a, m + b); x.lineTo(m + a + 34, m + b - 14); x.stroke(); } x.restore(); } return tex(c, false);
}
function wolk2D() {   // rood: 128 = schaduw, 255 = licht; uitgeveegde wolk met een vlakke onderkant en losse slierten
  const [cv, x] = canvas(512, 256), K = kwast(x, 11, 0), D = (P, col) => { x.fillStyle = col; K.pad(glad(P)); x.fill(); }, B = [[22, 190], [70, 172], [104, 146], [150, 140], [186, 112], [236, 100], [280, 112], [306, 134], [348, 126], [392, 146], [418, 168], [462, 176], [496, 190], [420, 202], [260, 206], [110, 202]];
  D(B, 'rgb(128,0,0)'); x.save(); K.pad(glad(B)); x.clip(); D([[10, 184], [64, 164], [98, 138], [146, 131], [182, 103], [232, 91], [272, 103], [282, 124], [250, 134], [214, 130], [196, 146], [150, 156], [124, 168], [60, 182]], 'rgb(255,0,0)'); D([[300, 128], [346, 117], [384, 136], [396, 156], [350, 146], [318, 150]], 'rgb(255,0,0)'); x.restore();
  for (const [a, b, l, d, q] of [[8, 220, 230, 11, 128], [290, 224, 190, 9, 128], [380, 104, 100, 8, 255], [40, 128, 60, 7, 128]]) K.streek([[a, b], [a + l * 0.5, b - 5], [a + l, b + 2]], d, q << 16, 1, { rauw: 1 }); return tex(cv, false);
}
/** lucht: rood = penseelstreken (verschuift de kleurbanden), groen = wolkslierten; naadloos in beide richtingen */
function penseelTex() {
  const W = 1024, H = 512, [c, x] = canvas(W, H), K = kwast(x, 17, 0); _rs = 61; x.fillStyle = 'rgb(128,0,0)'; x.fillRect(0, 0, W, H); const T = (px, py, l, d, b, col, a) => { for (const o of [-W, 0, W]) for (const p of [-H, 0, H]) if (px + o + l > 0 && px + o < W && py + p > -60 && py + p < H + 60) K.streek([[px + o, py + p], [px + o + l * 0.3, py + p + b], [px + o + l * 0.7, py + p - b * 0.6], [px + o + l, py + p + b * 0.4]], d, col, a, { rauw: 1 }); };
  for (let k = 0; k < 150; k++) T(rr(W), rr(H), rr(180, 520), rr(10, 34), rr(-9, 9), k % 2 ? 0xff0000 : 0, 0.20); x.globalCompositeOperation = 'lighter';
  for (const [px, py] of [[60, 300], [420, 210], [760, 330], [240, 90], [880, 120]]) for (let k = 0; k < 7; k++) { const u = k / 6; T(px + rr(-30, 90) + u * 40, py + k * 9 + rr(-3, 3), rr(150, 330) * (1 - Math.abs(u - 0.45)), rr(6, 17), rr(-10, 4), 0x00ff00, 0.42); }
  return tex(c, true, true);
}
const starTex = () => { const W = 1024, H = 512, [c, x] = canvas(W, H), K = kwast(x, 9, 0), G2 = []; _rs = 5; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);   // sterren in vier maten, een paar met vier getekende punten
  for (let i = 0; i < 170; i++) { const a = rr(14, W - 14), b = rr(14, H - 14), q = rr(), col = [0xffffff, 0xffe2c0, 0xd4e8ff][i % 3], groot = i < 9 ? 11 : i < 24 ? 6.5 : 0; if (groot && G2.some((p) => Math.hypot(p[0] - a, p[1] - b) < 95)) continue; if (groot) { G2.push([a, b]); const t = rr(-0.2, 0.2), P = []; for (let k = 0; k < 8; k++) { const h = k / 8 * TAU + t, r = groot * (k % 2 ? 0.26 : k % 4 ? 0.72 : 1); P.push([a + Math.cos(h) * r, b + Math.sin(h) * r]); } K.pad(P); x.globalAlpha = 1; } else { x.globalAlpha = 0.45 + 0.55 * q; x.beginPath(); x.arc(a, b, q > 0.86 ? 2.3 : q > 0.5 ? 1.5 : 1.0, 0, 7); } x.fillStyle = '#' + col.toString(16).padStart(6, '0'); x.fill(); } return tex(c, true, true); };
const moonTex = () => { const N = 384, [c, x] = canvas(N, N), m = N / 2, R = 92; let g = x.createRadialGradient(m, m, R * 0.9, m, m, N / 2); g.addColorStop(0, 'rgba(255,226,214,.50)'); g.addColorStop(0.35, 'rgba(210,150,255,.17)'); g.addColorStop(1, 'rgba(150,90,255,0)'); x.fillStyle = g; x.fillRect(0, 0, N, N); g = x.createLinearGradient(m - R, m - R, m + R, m + R); g.addColorStop(0, '#fff6e2'); g.addColorStop(0.55, '#e6d2ee'); g.addColorStop(1, '#8f74c4'); x.fillStyle = g; x.beginPath(); x.arc(m, m, R, 0, 7); x.fill(); x.save(); x.clip(); for (const [a, b, r] of [[30, -28, 20], [-36, -12, 14], [10, 38, 26], [-12, -58, 10], [-46, 38, 11], [62, 14, 8], [48, 50, 12], [-4, 2, 7]]) { x.fillStyle = 'rgba(86,54,130,.34)'; x.beginPath(); x.arc(m + a, m + b, r, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,250,240,.35)'; x.lineWidth = 2; x.beginPath(); x.arc(m + a, m + b, r, 0.2, 2.2); x.stroke(); } x.restore(); return tex(c, false); };
const noiseTex = () => { const N = 64, d = new Uint8Array(N * N * 4); _rs = 3; for (let i = 0; i < d.length; i++) d[i] = rr(256); const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

// ---------------------------------------------------------------------------
// Lucht: verloop per hoekpunt + 1 sterren-textuur, als LAATSTE van alles wat dicht is getekend (alleen zichtbare pixels)
// ---------------------------------------------------------------------------
function makeSky() {
  const uCam = { value: new THREE.Vector2() }, uSt = { value: 0 }, root = new THREE.Group(), g = new THREE.PlaneGeometry(2, 2, 1, 26), CL = 'float asp = projectionMatrix[1][1] / projectionMatrix[0][0];';
  const m = reg(new THREE.ShaderMaterial({ depthWrite: false, uniforms: { ...G, uCam, map: { value: starTex() }, uPs: { value: penseelTex() } }, vertexShader: `varying vec3 vY; varying vec2 vO; uniform vec3 uTop, uMid, uHor; uniform float uCamY; uniform vec2 uCam; varying vec3 vC; varying vec3 u; varying float vB; void main(){ vB = (1.2 + viewMatrix[3][1]) * projectionMatrix[1][1] * 0.1682; ${CL} float alt = clamp(uCamY / 110.0, 0.0, 1.6), y = position.y * 0.5 + alt * 1.55 + max(0.0, uCamY - 5.0) * 0.004;
  vec3 c = mix(uHor * 1.1, uMid, smoothstep(-0.02, 0.34, y)); c = mix(c, uTop, smoothstep(0.16, 0.72, y)); c = mix(c, vec3(0.008, 0.005, 0.04), smoothstep(0.8, 1.9, y)); vC = pow(c, vec3(0.4545)); vY = vec3(position.x * asp, position.y, y); vO = vY.xy; u = vec3((position.x * asp + uCam.x * 0.0016) * 0.75, (position.y + uCam.y * 0.006) * 0.75, smoothstep(0.16, 0.9, y)); gl_Position = vec4(position.xy, 1.0, 1.0); }`, fragmentShader: `varying float vB; varying vec3 vC, u, vY; uniform sampler2D map, uPs; uniform vec3 uL[9]; uniform vec2 uCam;
${F2D}
void main(){
#if STIJL > 0
  float y = vY.z; vec2 p = vY.xy; vec3 c = uL[2]; float st = smoothstep(0.12, 0.55, texture2D(map, u.xy * vec2(0.42, 0.84)).g) * smoothstep(0.20, 0.36, y);
#if STIJL == 1
  // vloeiende penseelbanden: de streken in uPs verschuiven de grens tussen acht mengkleuren; groen zijn wolkslierten
  vec2 b = texture2D(uPs, vec2(p.x * 0.17 + uCam.x * 0.00022, y * 0.62)).rg; float h = y + (b.r - 0.5) * 0.17 + 0.012 * sin(p.x * 2.3 + 1.0), g = 8.0 * clamp(h < 0.27 ? (h - 0.035) * 2.128 : 0.5 + (h - 0.27) * 1.25, 0.0, 1.0); g = (floor(g) + smoothstep(0.30, 0.70, fract(g))) / 8.0;
  c = g < 0.5 ? mix(uL[2], uL[1], g * 2.0) : mix(uL[1], uL[0], g * 2.0 - 1.0); float sl = smoothstep(0.10, 0.75, b.g) * smoothstep(0.10, 0.2, y) * smoothstep(0.85, 0.45, y); c = mix(c, mix(uL[1], uL[2], 0.30) + 0.05, sl * 0.34); st *= 1.0 - sl;
#elif STIJL == 2
  c = mix(c, uL[1], step(0.13, y)); c = mix(c, uL[0], step(0.42 + 0.02 * sin(p.x * 3.0), y));
#else
  y += (texture2D(uTx, p * 0.35 + uCam * 0.0004).r - 0.5) * 0.10 + 0.012 * sin(p.x * 3.0); float a = 0.006; c = mix(c, mix(uL[2], uL[1], 0.42), smoothstep(-a, a, y - 0.12)); c = mix(c, mix(uL[2], uL[1], 0.78), smoothstep(-a, a, y - 0.19)); c = mix(c, uL[1], smoothstep(-a, a, y - 0.27)); c = mix(c, mix(uL[1], uL[0], 0.55), smoothstep(-a, a, y - 0.36)); c = mix(c, uL[0], smoothstep(-a, a, y - 0.55));
#endif
  c = mix(c, vec3(1.0, 0.95, 0.82), st * 0.9); float dal = vB - vY.y;   // onder de verste heuvelrij: dal in nevel, geen kale lucht
  c = mix(c, mix(uL[3], uL[4], clamp(dal * 2.0, 0.0, 0.8)), smoothstep(0.0, 0.16, dal));
  gl_FragColor = vec4(papier(c), 1.0);
#else
  gl_FragColor = vec4(vC + texture2D(map, u.xy).rgb * u.z, 1.0);
#endif
}` }));
  const sky = new THREE.Mesh(g, m); sky.renderOrder = 900; root.add(sky);
  const mt0 = moonTex(), mt = {}; const moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...G, map: { value: mt0 } }, vertexShader: `varying vec2 u; uniform float uCamY; void main(){ ${CL} u = uv; float a = min(uCamY / 110.0, 1.0), R = 0.42 + 0.22 * a; vec2 c = vec2(0.26 * asp, 0.50 - a * 0.05); gl_Position = vec4((c.x + position.x * R) / asp, c.y + position.y * R, 0.9999, 1.0); }`, fragmentShader: 'varying vec2 u; uniform sampler2D map; void main(){ vec4 q = texture2D(map, u); gl_FragColor = vec4(mix(q.rgb, vec3(0.45, 0.32, 0.72), 0.34), q.a); }' })); moon.renderOrder = -60; root.add(moon); onStyle((n) => { moon.material.uniforms.map.value = n ? mt[n] || (mt[n] = maan2D(n)) : mt0; });
  const aur = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 60, 5), reg(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...G, uCam }, vertexShader: `varying vec3 c; uniform float uCamY, uTime; uniform vec2 uCam; void main(){ float k = position.y + 0.5, x = position.x * 2.2 + uCam.x * 0.004, w = 0.28 * sin(x * 1.6 + uTime * 0.25) + 0.13 * sin(x * 3.7 - uTime * 0.4); float a = smoothstep(32.0, 62.0, uCamY) * (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.12, k + 0.02) * (0.6 + 0.4 * sin(x * 21.0 + uTime)); c = mix(vec3(0.15, 0.95, 0.70), vec3(0.75, 0.20, 1.0), k) * a * 0.62; gl_Position = vec4(position.x, 0.05 + w + k * 0.95, 0.9998, 1.0); }`, fragmentShader: 'varying vec3 c; void main(){\n#if STIJL > 0\n float l = max(c.g, c.b); gl_FragColor = vec4(c / max(l, 0.01) * floor(l * 7.0) / 7.0, 1.0);\n#else\n gl_FragColor = vec4(c, 1.0);\n#endif\n}' }))); aur.renderOrder = -59; root.add(aur);
  for (const o of root.children) o.frustumCulled = false; return { root, sky, moon, aur, uCam };
}

// ---------------------------------------------------------------------------
// Grond: per zone één geschilderd veld en één pad (elk 1 textuur, nevel per hoekpunt). Naden vallen onder de vloer van de Reuzenzwam.
// ---------------------------------------------------------------------------
const UBL = { value: 0 };
function makeGround() {
  const root = new THREE.Group(), strip = (rows) => { const p = [], I = []; rows.forEach((z, i) => { p.push(0, 0, z, 1, 0, z); if (i) { const a = i * 2 - 2; if (rows[i - 1] > z) I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); return g; };
  const back = [-2.75, -4.5, -8, -13, -20, -30, -44, -64, -95, -140, -200], gf = strip(back), g2 = strip([10, 6.5, 4.4, 2.85]); { const a = Array.from(gf.attributes.position.array), n = a.length / 3; a.push(...g2.attributes.position.array); const I = [...gf.index.array, ...Array.from(g2.index.array, (i) => i + n)]; gf.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); gf.setIndex(I); }
  const gp = strip([2.85, 0, -2.75]), segs = [];
  const mk = (map, tile, path) => reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, map: { value: map }, uX: { value: new THREE.Vector3() }, uBl: UBL }, vertexShader: `uniform vec3 uX, uHz; uniform float uK; varying vec2 u; varying vec4 f; void main(){ float x = mix(uX.x, uX.y, position.x), z = position.z; vec4 q = viewMatrix * vec4(x, 0.0, z, 1.0); ${path ? 'u = vec2((x - uX.z) / 48.0, 1.0 - (z + 2.75) / 5.6);' : 'u = vec2((x - uX.z) / 22.0, -z / 15.0);'} float k = 0.80 * clamp((-q.z - 30.0) / 34.0, 0.0, 1.0); f = vec4(uHz * k, (1.0 - k) * ${path ? '1.0' : '(1.0 - 0.30 * step(2.9, z))'}); gl_Position = projectionMatrix * q; }`, fragmentShader: 'uniform sampler2D map; uniform float uBl; varying vec2 u; varying vec4 f; void main(){\n#if STIJL > 0\n gl_FragColor = vec4(texture2D(map, u).rgb, 1.0);\n#else\n vec2 dx = dFdx(u), dy = dFdy(u); dx.x += uBl; gl_FragColor = vec4(textureGrad(map, u, dx, dy).rgb * f.a + f.rgb, 1.0);\n#endif\n}' /* bewegingsonscherpte langs de weg */ }));
  ZONES.forEach((z, i) => { const a = new THREE.Mesh(gf, mk(fieldTex(z, i), 22, false)), b = new THREE.Mesh(gp, mk(pathTex(z, i), 24, true)); a.renderOrder = 100; b.renderOrder = 99; for (const m of [a, b]) { m.frustumCulled = false; root.add(m); } segs.push([a, b]); });
  // 2D-stijlen: weiden als vier uitgeknipte lagen met een getekende bovenrand (geen perspectief)
  const NC = 74, bp = [], bi = []; for (const l of [0, 1, 2, 3]) for (let i = 0; i <= NC; i++) { bp.push(i, 0, l, i, 1, l); if (i) { const a = (l * (NC + 1) + i - 1) * 2; bi.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setIndex(bi);
  const bm = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...G, map: { value: null } }, vertexShader: `varying vec3 u; varying float vL; varying vec2 vO; void main(){ vO = vec2(0.0);
#if STIJL > 0
  float l = position.z, z0 = l < 0.5 ? 2.85 : l < 1.5 ? -7.1 : l < 2.5 ? -15.0 : -27.0, s = l < 0.5 ? 1.0 : 17.8 / (17.8 - z0), sp = 42.0 / (s * ${NC}.0), x = (floor(cameraPosition.x / sp) + position.x - ${NC / 2}.0) * sp;
  float top = l < 0.5 ? 0.05 + 0.05 * sin(x * 2.3) : (l < 1.5 ? 0.50 : l < 2.5 ? 0.75 : 1.2) + (0.10 + 0.10 * l) * sin(x * (0.50 - 0.09 * l) + l * 2.0) + 0.06 * l * sin(x * 0.93 + l), y = position.y < 0.5 ? top : cameraPosition.y - 13.0 / s;
  u = vec3(x, y, (top - y) * s); vL = l; vec4 q = vec4((x - cameraPosition.x) * s, (y - cameraPosition.y) * s, z0 - cameraPosition.z, 1.0); if (l > 0.5) q.y += 0.24 * z0; gl_Position = projectionMatrix * q;
#else
  gl_Position = vec4(2.0);
#endif
}`, fragmentShader: `varying vec3 u; varying float vL; uniform vec3 uL[9]; uniform sampler2D map;\n${F2D}\nvoid main(){
#if STIJL > 0
  vec3 c = vL < 0.5 ? uL[5] : vL < 1.5 ? uL[4] : vL < 2.5 ? mix(uL[4], uL[3], 0.42) : mix(uL[4], uL[3], 0.72); vec4 g = texture2D(map, u.xy / vec2(30.0, 15.0) + vL * 0.31); g.a *= vL < 1.5 ? 1.0 : 0.0;
#if STIJL == 1
  // twee geschilderde schaduwbanen onder de rand, mist tussen de verre lagen, lijn dunner naarmate het verder is
  vec3 lijn = mix(uInk, c, vL < 0.5 ? 0.0 : 0.12 + 0.20 * vL); float lw = vL < 1.5 ? 0.085 : 0.055; if (vL > 0.5) { float e = u.z - 0.55 - 0.16 * sin(u.x * 0.63 + vL * 3.0) - 0.08 * sin(u.x * 1.7 + 1.0); c = mix(c, uL[5], 0.26 * smoothstep(-0.05, 0.05, e) + 0.24 * smoothstep(-0.05, 0.05, e - 0.75 - 0.10 * sin(u.x * 0.9))); if (vL > 1.5) c = mix(c, mix(uL[1], uL[2], 0.18), 0.26 * smoothstep(0.1, 1.3, u.z)); }
#elif STIJL == 2
  vec3 lijn = uL[8]; float lw = vL < 0.5 ? 0.0 : 0.05;
#else
  c *= 1.0 + (texture2D(uTx, u.xy * vec2(0.10, 0.22)).r - 0.5) * 0.22; vec3 lijn = c * 0.55; float lw = 0.055;
#endif
  c = mix(c, g.r > 0.5 || vL < 0.5 ? mix(c, uL[4] + 0.10, 0.62) : c * 0.72, smoothstep(0.3, 0.7, g.a)); if (u.z < lw + 0.10 && u.z >= lw) c = mix(c, vec3(1.0), STIJL == 2 ? 0.0 : 0.16); c = mix(lijn, c, smoothstep(lw - 0.02, lw + 0.02, u.z)); gl_FragColor = vec4(papier(c), 1.0);
#endif
}` })); const banden = new THREE.Mesh(bg, bm); banden.frustumCulled = false; banden.renderOrder = 101; root.add(banden); const pt0 = segs.map((q) => q[1].material.uniforms.map.value), P2 = {};
  onStyle((n) => { banden.visible = n > 0; if (n && !P2[n]) P2[n] = [weg2D(n, 0), weg2D(n, 1), weg2D(n, 2), gras2D(n)]; segs.forEach((q, i) => { q[1].material.uniforms.map.value = n ? P2[n][i] : pt0[i]; }); if (n) bm.uniforms.map.value = P2[n][3]; });
  return { root, banden, update(cx, gates) { for (let i = 0; i < 3; i++) { const x0 = Math.max(cx - 270, i ? gates[i - 1].x + gates[i - 1].dik / 2 : -1e6), x1 = Math.min(cx + 270, i < 2 ? gates[i].x + gates[i].dik / 2 : 1e6), on = x1 > x0; for (let j = 0; j < 2; j++) { const m = segs[i][j]; m.visible = on && !(ST.n && !j); if (on) { const t = j ? 48 : 22; m.material.uniforms.uX.value.set(x0, x1, Math.floor(cx / t) * t); } } } } };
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
 lo = mix(uL[1], uL[0], 0.25); hi = mix(uL[1], uL[2], STIJL == 2 ? 1.0 : 0.26); vA = step(0.4, vA);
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
const KOL = 2, RIJ = 1, RIJEN = 24, HOED = 11, HB = 24;   // meters per kolom / rij, aantal rijen, overstek van de hoed, breedte van het huidstuk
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
];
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
float stip(vec2 p, float k) { float q = k + (vn(vec2(p.x * 1.3 + p.y * 0.35, p.y * 2.1)) - 0.5) * 0.20; return 0.5 * smoothstep(0.27, 0.33, q) + 0.5 * smoothstep(0.62, 0.68, q); }   // twee lagen verf met een kwastrand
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
  quad(1, -3.2, 0, 2.87, 2.87); quad(2, 0, 0, 2.86, -2.76); quad(0, 0, 27, Z_VL, Z_VL);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.filter((_, i) => i % 4 < 3), 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(p.filter((_, i) => i % 4 === 3), 1)); g.setIndex(I);
  const V = () => Array.from({ length: 6 }, () => new THREE.Vector3()), u = { uV: { value: V() }, uGk: { value: V().slice(3) }, uVl: { value: V().slice(4) }, uGat: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const m = reg(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...ZU, ...u }, vertexShader: `attribute float aK; uniform float uX, uDik, uSh, uTime; varying vec2 vP; varying float vK; ${PLAT}
void main() { vK = aK; float x = aK < 0.5 ? mix(-0.35, uDik + 0.35, position.x) : mix(-1.0, uDik + 1.0, position.x); vP = vec2(x, aK < 0.5 ? position.y : aK < 1.5 ? position.y - 3.0 : position.z);
  if (aK < 0.5) { gl_Position = plat(vec2(uX + x + uSh * 0.05 * sin(uTime * 90.0), position.y), position.z); } else { gl_Position = projectionMatrix * viewMatrix * vec4(uX + x, position.yz, 1.0); gl_Position.z -= 0.0016 * gl_Position.w; vO = vP; } }`,
  fragmentShader: `varying vec2 vP; varying float vK; ${ZFS} ${F2D} ${INKT}
uniform sampler2D uSdf; uniform vec3 uV[6], uGk[3], uVl[2], uVers; uniform vec4 uGat;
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
  float n1 = 0.5 * vn(p * 1.15) + 0.5 * sn(p * 1.3), n2 = vn(p * vec2(3.0, 0.42) + 17.0), rf = (n1 - 0.5) * 0.36 + 0.035 * sin(p.x * 9.0 + n2 * 5.0) * sin(p.y * 8.0);
  float d = min(gang(p), min(gat(p, uGat.xy, 0.9), gat(p, uGat.zw, uDik - 0.9))) + rf, aa = fwidth(p.y);
  { float rx = min(p.x, uDik - p.x) + 0.22 * sin(p.y * 2.3) + 0.12 * sin(p.y * 5.1); if (rx < -0.05) discard; if (rx < 0.10) { gl_FragColor = vec4(ink, 1.0); return; } }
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
    c = mix(c, uV[4] * 0.8, stip(p, clamp((p.y - 21.0) * 0.45, 0.0, 0.9)));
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
  vP = vec2(x, y); gl_Position = plat(vec2(uX + uDik * 0.5 + x, y), position.z < 0.5 ? -0.95 : -0.92); }`,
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
  const b = builder(), H = 25, w = (y, a, p) => a * (Math.sin(y * 0.36 + p) + 0.5 * Math.sin(y * 0.83 + p * 2.3));
  // lijf: één geplooide wand; de linkerrand rolt rond naar achteren. color.r = 0 midden op een plooi, 1 in de groef (de shader zet daar de inktlijn)
  const GR = [-0.6]; for (let i = 0; GR[GR.length - 1] < HB + 1; i++) GR.push(GR[GR.length - 1] + 1.5 + 1.7 * hash(i * 3 + 2)); const groef = (i, y) => GR[i] + (i ? w(y, 0.20 + 0.10 * hash(i), i * 1.9) : 0);
  { const T = [-1, -0.93, -0.72, -0.4, 0, 0.4, 0.72, 0.93], M = 24, P = [], C = [], X = []; let W = 0; for (let j = 0; j <= M; j++) { const y = -0.8 + j / M * (H + 0.6); W = 0; for (let i = 0; i + 1 < GR.length; i++) for (const t of T) { const a = groef(i, y), c = groef(i + 1, y), x0 = lerp(a, c, t * 0.5 + 0.5), u = Math.max(0, x0 + 0.6), voet = Math.exp(-Math.max(0, y) / 2.0), rr0 = 2.4, k = Math.min(1, u / rr0), z = -1.35 + 0.55 * Math.sqrt(1 - t * t) * (0.45 + 0.55 * k) + Math.min(0.35, x0 * 0.03) - 1.5 * (1 - Math.sqrt(1 - (1 - k) ** 2)); P.push(x0 + 0.25 - voet * 2.2 * Math.max(0, 1 - x0 / 11) ** 2 + (1 - k) * 0.10 * Math.sin(y * 1.1), y, z + voet * 0.35); C.push(Math.abs(t)); W++; } }
    for (let j = 0; j < M; j++) for (let i = 0; i + 1 < W; i++) { const a = j * W + i, c = a + W; X.push(a, a + 1, c, c, a + 1, c + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(X); g.computeVertexNormals(); let q = 0; b.add(g, 0xffffff, { b: 0, paint: () => [{ r: C[q++], g: 0, b: 0 }, 1] }); }
  // schubbenkransen en wortels rond de bolle voet
  for (let k = 0; k < 4; k++) for (let j = 0; j < 13; j++) { const xx = -1.35 + k * 0.32 + j * 1.95 + (k % 2) * 0.95 + 0.4 * (hash(j * 7 + k) - 0.5), y = 0.62 + k * 0.84 + 0.16 * Math.sin(xx * 0.9 + k), r = (0.78 - k * 0.11) * (0.85 + 0.3 * hash(j + k * 31)); if (xx < 24 && hash(j * 3 + k * 17) > 0.12) b.add(new THREE.SphereGeometry(1, 16, 5, 0, TAU, 0, PI * 0.54), 0xffffff, { b: 2, p: [xx, y - r * 0.2, -0.62 - k * 0.07], s: [r, r * 0.74, 0.24], r: [-0.2, 0, 0.16 * Math.sin(j * 2.1 + k)] }); }
  for (const [a, l, r] of [[-1.5, 1.7, 0.40], [0.9, 1.3, 0.36], [5.6, 1.5, 0.40], [11.3, 1.5, 0.40], [16.4, 1.4, 0.38], [21.4, 1.4, 0.38]]) b.tube(0xffffff, [[a + 1.1, 0.95, -0.75, r * 0.9], [a + 0.35, 0.5, -0.5, r], [a - l * 0.45, 0.08, -0.4, r * 0.7], [a - l, -0.10, -0.4, r * 0.2]], { b: 6, seg: 11, div: 4 });
  // platen/schubben hogerop
  for (let k = 0; k < 20; k++) { const xx = 0.4 + 23 * fr(k * 0.618 + 0.1), y = 4.6 + 19 * hash(k * 9.7 + 2), r = 0.22 + 0.42 * hash(k * 3.1 + 7) ** 2; if (y > 9 && y < 14.6) continue; b.add(new THREE.SphereGeometry(1, 14, 5, 0, TAU, 0, PI * 0.54), 0xffffff, { b: 2, p: [xx, y, -0.72], s: [r * 1.2, r * 1.0, 0.2], r: [0, 0, (hash(k) - 0.5) * 0.5] }); }
  // tonderzwammen op de rand en trosjes onderaan
  const plank = (px, y, r, z = -0.7) => { b.add(new THREE.SphereGeometry(1, 18, 6, 0, TAU, 0, PI * 0.52), 0xffffff, { b: 3, p: [px, y, z], s: [r, r * 0.62, r * 0.6] }); b.add(new THREE.CylinderGeometry(r * 0.99, r * 0.45, r * 0.26, 18, 1), 0xffffff, { b: 4, p: [px, y - r * 0.11, z], s: [1, 1, 0.6] }); for (const [q, h, s] of [[-0.66, 0.16, 0.11], [-0.30, 0.42, 0.16], [0.10, 0.28, 0.10], [0.42, 0.45, 0.12], [0.72, 0.13, 0.12]]) b.ell(0xffffff, [px + q * r, y + h * r, z + 0.6 * r * Math.sqrt(Math.max(0, 1 - q * q - (h / 0.62) ** 2))], [r * s, r * s * 0.8, 0.07], { b: 4, seg: [8, 5] }); };
  plank(-0.35, 6.6, 1.15); plank(0.35, 5.35, 0.8, -0.55); plank(-0.2, 17.2, 1.3); plank(0.7, 18.7, 0.85); plank(15.6, 5.6, 1.0); plank(16.9, 6.5, 0.7); plank(10.5, 18.2, 1.2); plank(20.5, 16.8, 1.0);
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
void main() { vec2 p = vP.xy; if (p.y > 22.55) discard; float n = sn(p * 1.5), rf = (n - 0.5) * 1.1 + 0.09 * sin(p.x * 6.0 + p.y * 4.0), e = 9.0, h = 9.0;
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
  if (vB < 0.2) {   // brede verfstreken omlaag, groeflijnen en korte vezels
    float b1 = vn(vec2(p.x * 2.1 + 0.3 * sin(p.y * 0.5), p.y * 0.20)), b2 = vn(vec2(p.x * 1.5 + 21.0, p.y * 0.16 + 7.0)); c = mix(c, c * 1.03 + 0.045, smoothstep(0.56, 0.60, b1) * step(vG, 0.8)); c = mix(c, uPal[1], 0.24 * smoothstep(0.62, 0.66, b2));
    float gl = 0.5 + 0.5 * sin(p.y * 0.55 + floor(p.x * 0.4) * 2.0); c = mix(c, uPal[1], step(0.74 + 0.20 * gl, vG)); c = mix(c, ink, step(0.945 + 0.075 * gl, vG)); c = mix(c, uPal[1], stip(p, clamp((p.y - 18.6) * 0.30, 0.0, 0.95)));
    float fv = p.x * 1.9 + 0.5 * sin(p.y * 0.7 + p.x), id = floor(fv); c = mix(c, uPal[1], step(abs(fract(fv) - 0.5), 0.055) * step(0.62, sin(p.y * 0.9 + id * 2.4)) * step(vG, 0.6));
  }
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
const VTINT = [[[0xffffff, 0xffffff], [0x25e6d2, 0xff5cae], [0xff9226, 0xff5cae]], [[0xffffff, 0xffffff], [0xb088f0, 0xff5cae], [0x25e6d2, 0xffcf2e]], [[0xffffff, 0xffffff], [0x25e6d2, 0xff5cae], [0xa6f23a, 0xff9226]]].map((z) => z.map((t) => t.map((h) => new THREE.Color(h))));
// ---------------- verte ----------------
function verteGeo(i) {
  const b = builder(), z = ZWAM[i], c = (h) => VERTIN(h), gl = 0.7; b.add(lathe([[3.3, -0.4], [3.0, 0.5], [2.45, 1.6], [2.3, 3.0], [2.45, 4.3]], 26), c(z.huid[0]), { gl }); b.add(new THREE.CylinderGeometry(5.9, 2.3, 0.75, 34, 1, true), c(z.hoed[4]), { p: [0, 4.35, 0], gl }); b.add(new THREE.SphereGeometry(1, 34, 9, 0, TAU, 0, PI * 0.53), c(z.hoed[0]), { p: [0, 4.75, 0], s: [6.0, 4.0, 6.0], gl }); b.add(new THREE.CylinderGeometry(2.45, 3.05, 0.7, 24, 1, true), c(z.huid[9]), { p: [0, 2.75, 0], gl });
  vlek(b, c(z.hoed[2]), 0, 4.75, 0, 6.0, 4.0, 6.0, [[1.6, 0.42, 0.95], [0.95, 0.28, 0.7], [2.3, 0.30, 0.75], [1.2, 0.72, 0.7], [2.05, 0.70, 0.8], [0.55, 0.5, 0.6], [2.75, 0.52, 0.55], [1.62, 0.9, 0.6]].map(([a, h, r]) => [a, h, r])); for (let k = 0; k < 7; k++) b.ell(c(z.huid[2]), [-2.7 + k * 0.9, 0.35 + 0.25 * (k % 2), 3.1 - Math.abs(k - 3) * 0.35], [0.42, 0.24, 0.2], { gl });
  const g = b.build(); g.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1, 0]), 4)); const m = new THREE.InstancedMesh(g, decorMats()[1], 1); m.frustumCulled = false; m.name = 'zwamverte'; m.renderOrder = -172; decorSchil(m); m.visible = false; return m;
}

// ---------------- alles bij elkaar ----------------
function makeZwam(W, root) {
  ZU.uNo.value = noiseTex(); const vlees = maakVlees(), hoed = maakHoed(), huid = maakHuid(), flap = maakFlap(), vond = maakVondsten(), verte = [0, 1, 2].map(verteGeo), alles = [vlees.mesh, hoed.mesh, huid.mesh, flap.mesh, ...vond]; for (const m of [...alles, ...verte]) root.add(m); vlees.u.uGat.value.set(0, 0, 0, 0);
  const leeg = (g) => { g.tw = Math.ceil((g.dik + 4) / TP); g.sdf = new Uint8Array(g.tw * TH).fill(255); g.tex?.dispose(); const t = g.tex = new THREE.DataTexture(g.sdf, g.tw, TH, THREE.RedFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.generateMipmaps = false; t.needsUpdate = true; g.gang = new Uint32Array(Math.ceil(g.dik / KOL)); g.vuil = true; };
  const stempel = (g, cx, cy, R) => { const r = R + 3.1, i0 = Math.max(0, Math.ceil((cx - r - TX0) / TP - 0.5)), i1 = Math.min(g.tw - 1, Math.floor((cx + r - TX0) / TP - 0.5)), j0 = Math.max(0, Math.ceil((cy - r - TY0) / TP - 0.5)), j1 = Math.min(TH - 1, Math.floor((cy + r - TY0) / TP - 0.5)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = TX0 + (i + 0.5) * TP - cx, y = TY0 + (j + 0.5) * TP - cy, d = 128 + (Math.sqrt(x * x + y * y) - R) * TK, k = j * g.tw + i; if (d < g.sdf[k]) g.sdf[k] = d < 0 ? 0 : d; } };
  const hap = (g, k, bits) => { for (let r = 0; r < RIJEN; r++) if (bits >>> r & 1) for (let h = 0; h < 2; h++) { const q = hash(k * 2.7 + r * 13.1 + h * 5.3); stempel(g, k * KOL + 0.5 + h, (r + 0.5) * RIJ, 0.78 + 0.42 * q); } g.tex.needsUpdate = true; g.vuil = true; };
  const diep = (g, x, y) => { const i = clamp(Math.round((x - TX0) / TP - 0.5), 0, g.tw - 1), j = clamp(Math.round((y - TY0) / TP - 0.5), 0, TH - 1); return (g.sdf[j * g.tw + i] - 128) / TK; };
  const vul = (g, i) => { g.schat = (ZAKKEN[i] || []).map(([c, r]) => ({ x: c * 2 + 1, y: r + 0.5, soort: 0, s: 2.3, r: 0.12, t: 0 })); const n = Math.round(g.dik * 23 / 15); for (let k = 0; k < n; k++) { const a = hash(k * 1.31 + i * 7.7), b = hash(k * 2.17 + i * 3.1 + 50), c = hash(k * 0.73 + 9 + i), x = 4.5 + (k + 0.8 * a) / n * (g.dik - 9), y = 1.1 + b * 21.3, soort = c < 0.42 ? 0 : c < 0.72 ? 1 : 2; if (g.schat.some((q) => Math.abs(q.x - x) < 0.9 + 0.7 * q.s && Math.abs(q.y - y) < 0.9 + 0.7 * q.s)) continue; g.schat.push({ x, y, soort, s: 0.75 + 0.55 * hash(k + 3), r: (hash(k + 8) - 0.5) * 1.3, t: k & 1 }); } };
  W.gates.forEach((g, i) => { leeg(g); vul(g, i); }); let nu = -1, vk = 0, asp = 2.2;
  const kies = (b) => { nu = b; const g = W.gates[b], K = ZK[b]; vk = -1e9; ZU.uX.value = g.x; ZU.uDik.value = g.dik; ZU.uTW.value = g.tw; ZU.uSdf.value = g.tex; K.vlees.forEach((c, i) => vlees.u.uV.value[i].copy(c)); K.gang.forEach((c, i) => vlees.u.uGk.value[i].copy(c)); K.vloer.forEach((c, i) => vlees.u.uVl.value[i].copy(c)); K.hoed.forEach((c, i) => hoed.u.uH.value[i].copy(c)); hoed.u.uHh.value = 30 + g.dik * 0.14; K.huid.forEach((c, i) => huid.u.uPal.value[i] = c); flap.u.uPal.value = huid.u.uPal.value; };
  const back = (t) => { const q = clamp(t / 0.34, 0, 1) - 1; return 1 + 2.6 * q * q * q + 1.6 * q * q; };
  return { alles, verte, leeg, hap, vul, kies, herzet() { nu = -1; }, binnen: (cx, cy) => { const g = W.gates[Math.max(0, nu)]; return cx - 19 > g.x && cx + 19 < g.x + g.dik && cy < 60; },
    warm(on) { for (const m of [...alles, ...verte]) { m.visible = on; if (m.isInstancedMesh && on) { m.count = Math.max(1, m.count); } } if (!on) nu = -1; },
    update(dt, t, camX, camY, hero) {
      let b = 0, best = 1e9; W.gates.forEach((g, i) => { const d = Math.max(g.x - camX, camX - g.x - g.dik, 0); if (d < best) { best = d; b = i; } g.shake = Math.max(0, g.shake - dt * 5); for (const h of g.huid) if (h) h.t += dt; g.vers.z = Math.max(0, g.vers.z - dt * 2.6); });
      const g = W.gates[b]; if (nu !== b) kies(b); const vis = best < 34, L = camX - g.x, R = g.x + g.dik - camX, kant = L < R ? 0 : 1, h = g.huid[kant], na = kant ? R : L, bin = kant === 1 && !h && !!g.huid[0] && hero.x > g.x + 2;   // bin: van binnenuit zie je de achterhuid alleen als rand
      ZU.uSh.value = g.shake * g.shake; ZU.uVers.value.copy(g.vers);
      vlees.mesh.visible = vis; hoed.mesh.visible = vis && camY > 11; const U4 = vlees.u.uGat.value; [0, 1].forEach((k) => { const q = g.huid[k], o = q ? back(q.t) : 0; if (k) { U4.z = q ? q.y : 0; U4.w = o; } else { U4.x = q ? q.y : 0; U4.y = o; } });
      // huid aan de dichtstbijzijnde kant
      huid.mesh.visible = vis && na < HB + 16 && (na < 20 || !h || h.t < 0.8); flap.mesh.visible = vis && !!h && na < 22; if (huid.mesh.visible) { const u = huid.u, s = kant ? -1 : 1; huid.mesh.position.set(kant ? g.x + g.dik : g.x, 0, 0); huid.mesh.scale.x = s; u.uMir.value = s; if (h) u.uGat.value.set(h.y, back(h.t), Math.max(0, h.t - 0.10) * 85, h.t); else if (bin) u.uGat.value.set(-40, 0.01, 400, 0); else u.uGat.value.set(0, 0, 0, 0);
        const dx = hero.x - (huid.mesh.position.x + s * 8.6), dy = hero.y - 7.2, D = Math.hypot(dx, dy) + 3; u.uLook.value.set(clamp(dx / D, -0.9, 0.9), clamp(dy / D, -0.5, 0.5) * 0.6); u.uLid.value = damp(u.uLid.value, g.shake > 0.25 ? 0.1 : (fr(t / 4.3) > 0.965 ? 0.1 : 0.85), 26, dt); }
      if (h) { flap.u.uO.value.set((kant ? g.x + g.dik - 0.9 : g.x + 0.9), h.y, back(h.t), h.t); flap.u.uMir.value = kant ? -1 : 1; }
      // vondsten: alleen wat in beeld is
      const k = Math.floor(camX / 5); const dicht = !h && !bin && huid.mesh.visible && na < HB - 15; for (const m of vond) m.visible = vis && m.count > 0 && !dicht; if (vis && (k !== vk || g.vuil)) { vk = k; g.vuil = false; const n = [0, 0, 0]; for (const q of g.schat) { const x = g.x + q.x; if (Math.abs(x - camX) > 23 || n[q.soort] >= 40 || diep(g, q.x, q.y) < (q.s > 2 ? 0.8 : 0.62 * q.s + 0.15)) continue; const m = vond[q.soort], j = n[q.soort]++, c = VTINT[b][q.soort][q.t]; m.setMatrixAt(j, _m.compose(_p.set(x, q.y - 0.24 * 2.25, -2.25), _q.setFromEuler(_e.set(0, 0, q.r)), _s.set(q.s, q.s, q.s))); const T = m.geometry.attributes.iT; T.setXYZW(j, c.r, c.g, c.b, 0); T.needsUpdate = true; }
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
  const DIK = [90, 130, 180], poort = (g, i) => (typeof g === 'number' ? { x: g, dik: DIK[i] } : { x: g.x, dik: g.dik >= 20 ? g.dik : DIK[i] }), gx = (opts.gates || [1000, 2400, 4200]).map(poort), root = new THREE.Group(); root.name = 'wereld'; scene.add(root); platteCamera(scene);
  const W = { gates: gx.map((g) => ({ ...g, shake: 0, huid: [null, null], vers: new THREE.Vector3() })), zoneAt: (x) => (x < W.gates[0].x + W.gates[0].dik / 2 ? 0 : x < W.gates[1].x + W.gates[1].dik / 2 ? 1 : 2) };
  const lights = [new THREE.HemisphereLight(0xc8ccff, 0x4a2090, 1.15), new THREE.DirectionalLight(0xfff0de, 3.0), new THREE.DirectionalLight(0x8ad4ff, 2.6)]; lights[1].position.set(-4.2, 7.8, 5.6); lights[2].position.set(5, 4, -8); for (const l of lights) { root.add(l); if (l.target) root.add(l.target); }
  const sky = makeSky(); root.add(sky.root); const ground = makeGround(); root.add(ground.root); const clouds = makeClouds(14); root.add(clouds.mesh); const flies = makeFlies(44); root.add(flies.mesh);
  // --- geschilderde lagen (van achter naar voren) ---
  const strips = [], inkt = 0x2f1c49, S = (name, mat, platen, o) => { const q = new Strook(W, root, mat, { name, platen, ...o }); strips.push(q); return q; }, isl = [], kleur = (h) => parseInt(h, 16);
  for (let z = 0; z < 3; z++) {
    const L = LAND[1][z], verte = kaartMat(plaatTex(schilderVerte(z, [L[2], L[3], L[4]].map(kleur))), 1), M = kaartMat(plaatTex(schilderVel(z, inkt))), P = (...n) => n.map((k) => plek(z, k)), zone = z;
    [[-150, 6.8, 95], [-88, 1.6, 70], [-50, -1.2, 50]].forEach(([d, y0, top], r) => { const s = 17.8 / (17.8 - d), w = 30.4 / s; S('rug' + r, verte, [{ u: [0.0003, 1 - (r + 1) / 3, 0.9994, 1 / 3 - 0.002], w, h: 3.8 / s, o: 0 }], { zone, cam: true, n: 3, W: w * 3, ph: r * 31, z: [d, d], s: [1, 1], jit: 0, y0, top, ro: -58 + r }); });
    S(['paddoboom', 'kronkelboom', 'mangrove'][z], M, P(['paddoboom', 'kronkelboom', 'mangrove'][z]), { zone, n: 5, W: 132, z: [-24, -31], s: [1.0, 1.5], p: 0.8, flip: true, wind: 0.05, top: 40, ro: -42 });
    if (z === 0) S('huis', M, P('huis'), { zone, n: 3, W: 114, ph: 7, z: [-14.5, -16.5], s: [1.1, 1.35], rad: 3, top: 28, ro: -40 }); else S(z === 1 ? 'spar' : 'peulsteel', M, P(z === 1 ? 'spar' : 'peulsteel'), { zone, n: 5, W: 104, z: [-13, -16.5], s: z === 1 ? [0.85, 1.2] : [1.3, 1.9], p: 0.85, flip: true, wind: 0.06, rad: 2, top: 30, ro: -40 });
    // één strook met de drie grote gebouwen, steeds in een andere volgorde en af en toe een open plek
    S('gebouw', M, P(...[['dubbelhuis', 'werkplaats', 'stronkwinkel'], ['holleboom', 'runenpoort', 'hangnesten'], ['paalhuis', 'slakkenhuis', 'peulkas']][z]), { zone, n: 6, W: 108, z: [-7.0, -6.5], s: [0.94, 1.05], jit: 0.10, p: 0.9, rad: 6.5, top: 26, ro: -30, keep: z ? undefined : [[-9, 3]] });
    if (z === 0) { S('hek', M, P('hek'), { zone, n: 4, W: 88, ph: 9, z: [-3.9, -4.2], s: [0.9, 1], p: 0.7, flip: true, top: 18, ro: -24 }); S('lantaarn', M, P('lantaarn'), { zone, n: 3, W: 78, z: [-3.7, -4.0], s: [1.0, 1.1], top: 20, ro: -23 }); }
    if (z === 1) { S('steen', M, P('steen'), { zone, n: 3, W: 78, z: [-3.8, -4.4], s: [0.75, 1.05], flip: true, top: 18, ro: -24 }); S('varen', M, P('varen'), { zone, n: 5, W: 70, z: [-3.7, -4.6], s: [0.75, 1.05], flip: true, wind: 0.05, top: 18, ro: -23 }); }
    if (z === 2) S('riet', M, P('riet'), { zone, n: 5, W: 70, z: [-3.7, -4.6], s: [0.9, 1.25], flip: true, wind: 0.08, top: 18, ro: -23 });
    S('struikje', M, P('struikje'), { zone, n: 4, W: 82, ph: 5, z: [-3.8, -4.5], s: [0.8, 1.15], flip: true, wind: 0.02, top: 18, ro: -22 }); S('paddo', M, P('paddo'), { zone, n: 3, W: 86, ph: 13, z: [-3.4, -4.2], s: [0.7, 1.0], flip: true, top: 18, ro: -21 });
    S('pol', M, P('pol'), { zone, n: 8, W: 60, z: [-3.1, -4.4], s: [0.6, 0.95], flip: true, wind: 0.10, top: 18, ro: -20 }); S('polvoor', M, P('pol'), { zone, n: 6, W: 48, z: [2.9, 3.6], s: [0.6, 0.85], flip: true, wind: 0.10, top: 14, ro: -10 });
    isl.push(S('eiland', M, P('eiland'), { zone, n: 3, W: 130, z: [-14, -30], y: [34, 52], s: [1, 1.7], flip: true, bot: 18, top: 75, p: 0.8, ro: -44 }), S('eiland', M, P('eiland'), { zone, n: 3, W: 150, z: [-16, -40], y: [62, 100], s: [1.2, 2.2], flip: true, bot: 45, top: 125, p: 0.8, ro: -45 }));
  }
  clouds.mesh.renderOrder = -50;
  const zwam = makeZwam(W, root);
  // bord aan het einde van deel 1
  const end = new THREE.Group(); { const b = builder(); for (const s of [-1, 1]) b.tube(0x8a4f9a, [[s * 3.3, -0.2, 0, 0.26], [s * 3.2, 4.9, 0, 0.2]], { seg: 8 }); b.add(new THREE.BoxGeometry(6.6, 3.1, 0.2), 0x6a3a24, { p: [0, 3.4, -0.02] }); for (const s of [-1, 1]) cap(b, 0xff5f9a, [s * 3.2, 4.85, 0], [0.7, 0.5, 0.7], { gl: 0.3 }); const g = b.build(); g.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1, 0]), 4)); const m = new THREE.InstancedMesh(g, decorMats()[1], 1); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; decorSchil(m); end.add(m); const t = sign([['To be', 84, '#ffd84a', 80], ['continued', 72, '#ff9ad8', 172]], 6.2, 2.8); t.position.set(0, 3.4, 0.12); end.add(t); }
  const bordX = () => W.gates[2].x + W.gates[2].dik + 14; end.position.set(bordX(), 0, -4); root.add(end);
  const koK = makeKo(); root.add(koK.root); let koWas = false;
  const over = (i, x) => { const g = W.gates[i], m = g.x + g.dik / 2, b = Math.max(6, g.dik / 2 - 20); return sst(m - b, m + b, x); };
  const hero = { x: 0, y: 5 }; let t = 0, quality = 2, near = -1;
  const mix3 = (out, k, f) => { const i = Math.min(1, Math.floor(f)), u = f - i; out.copy(ZONES[i][k]).lerp(ZONES[i + 1][k], u); };
  const self = {
    root, setStyle, get stijl() { return ST.n; }, VIEW, LAUNCH, zoneAt: W.zoneAt, groundY: () => 0, gateX: (i) => W.gates[i].x, get zoneName() { return ZONES[W.zoneAt(hero.x)].naam; },
    gateDik: (i) => W.gates[i].dik, shakeGate(i, kracht = 1) { const g = W.gates[i]; if (g) g.shake = Math.max(g.shake, Math.sqrt(clamp(kracht || 1, 0, 1.6))); },
    setGates(L) { L.map(poort).forEach((q, i) => { const g = W.gates[i]; if (!g) return; const o = g.dik; g.x = q.x; g.dik = q.dik; if (o !== q.dik) { zwam.leeg(g); zwam.vul(g, i); } }); zwam.herzet(); end.position.x = bordX(); for (const s of strips) s.k.fill(-99999); },
    setGang(i, A) { const g = W.gates[i]; if (!g) return; zwam.leeg(g); zwam.herzet(); for (let k = 0; k < g.gang.length; k++) if (A && A[k]) { g.gang[k] = A[k]; zwam.hap(g, k, A[k]); } },
    eet(i, k, bits) { const g = W.gates[i]; if (!g || k < 0 || k >= g.gang.length) return; const n = (bits & ~g.gang[k]) >>> 0; if (!n) return; g.gang[k] |= n; zwam.hap(g, k, n); let y = 0, c = 0; for (let r = 0; r < RIJEN; r++) if (n >>> r & 1) { y += r + 0.5; c++; } g.vers.set(k * KOL + 1, y / c, 1); },
    setHuid(i, y, achter = false) { const g = W.gates[i]; if (!g) return; if (y === null || y === undefined) { g.huid[0] = g.huid[1] = null; return; } const k = achter ? 1 : 0; if (g.huid[k]) return; g.huid[k] = { y: clamp(y, 1.4, 21), t: 0 }; g.shake = Math.max(g.shake, 1); },
    // 2 = alles · 1 = licht per hoekpunt, minder wolken · 0 = ook zonder verste rug, voorgrond en middelste rij, weinig vonkjes
    setQuality(q) { quality = q; clouds.mesh.geometry.instanceCount = [5, 9, 14][q]; flies.mesh.geometry.instanceCount = [4, 8, 14][q]; for (const s of strips) s.vis = !(q === 0 && ['rug0', 'spar', 'peulsteel', 'huis', 'polvoor'].includes(s.o.name)); },
    // vooraf alles één keer zichtbaar maken (zie prewarm in actors.js)
    warm(on) { if (on) koK.paint(); koK.root.visible = on; for (const s of strips) { s.mesh.visible = on || s.act > 0; s.tel(on ? Math.max(1, s.act) : s.act); } zwam.warm(on); end.visible = on; clouds.mesh.visible = sky.aur.visible = on; for (const m of ground.root.children) m.visible = on && (ST.n > 0 || m !== ground.banden); if (!on) ground.banden.visible = ST.n > 0; },
    frame(cam, x, y, zoom = 1) { if (cam.fov !== VIEW.fov) { cam.fov = VIEW.fov; cam.updateProjectionMatrix(); } cam.position.set(x, y, VIEW.z * zoom); cam.rotation.set(0, 0, 0); },
    update(dt, camX, camY, speed = 0, h = null) {
      t += dt; U.uTime.value = t; if (h) { hero.x = h.x; hero.y = h.y; } else { hero.x = camX; hero.y = camY; }
      if (KO.t > 0 || koWas) {   // K.O.-kaart in plaats van de wereld
        const on = KO.t > 0; if (on !== koWas) { koWas = on; for (const c of root.children) if (!c.isLight && !(c.isObject3D && c.type === 'Object3D')) { if (on) { c.userData.ko = c.visible; c.visible = c === koK.root; } else if (c === koK.root) c.visible = false; else c.visible = c.userData.ko; } }
        if (on) { const k = KO.dur - KO.t; koK.u.uK.value = Math.max(0, 1 - k * 9); const p = k < 0.09 ? 2.3 - k / 0.09 * 1.4 : 0.9 + 0.13 * Math.exp(-(k - 0.09) * 14) * Math.cos((k - 0.09) * 50) + (k - 0.09) * 0.05; koK.w.scale.setScalar(p); koK.w.position.set(camX - 0.6, camY + 1.5, -2.6); koK.w.rotation.z = 0.03; KO.t = Math.max(0, KO.t - dt); return; }
      }
      const f = clamp(over(0, camX) + over(1, camX), 0, 2); mix3(G.uTop.value, 'top', f); mix3(G.uMid.value, 'mid', f); mix3(G.uHor.value, 'hor', f); mix3(flies.u.uCol.value, 'spark', f); mix3(G.uHz.value, 'hil', f); G.uHz.value.convertLinearToSRGB();
      if (ST.n) { const zi = W.zoneAt(camX), L = LAND[ST.n], i = Math.min(1, Math.floor(f)), uu = f - i; if (SU.uZn.value !== zi || koWas) setZone(zi); for (let q = 0; q < 9; q++) G.uL.value[q].copy(rawCol(L[i][q], _c)).lerp(rawCol(L[i + 1][q], _c2), uu); G.uHz.value.copy(G.uL.value[3]); flies.u.uCol.value.copy(G.uL.value[8]); tikStijl(t); } G.uCamY.value = camY; UBL.value = clamp(Math.abs(speed) / 60 * 0.55 / 24, 0, 0.05); sky.uCam.value.set(camX, camY); sky.aur.visible = camY > 30;
      ground.root.visible = camY < 120; if (camY < 120) ground.update(camX, W.gates); clouds.uCam.value.set(camX, camY); clouds.mesh.visible = camY > 6; flies.u.uCam.value.set(camX, camY); flies.u.uSp.value = clamp(speed / 40, 0, 0.5);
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
  const u = { uP: { value: T }, uKop: { value: new THREE.Vector3(0, 0, 0) }, uR: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 99, 0, 0)) }, uInk: SU.uInk };
  const M = new THREE.Mesh(new THREE.PlaneGeometry(64, 30), new THREE.ShaderMaterial({ toneMapped: false, uniforms: u, vertexShader: `varying vec2 w; void main(){ vec4 q = modelMatrix * vec4(position, 1.0); w = vec2(q.x, q.y - 0.24 * q.z); gl_Position = projectionMatrix * viewMatrix * q; }`, fragmentShader: `precision highp float; varying vec2 w; uniform sampler2D uP; uniform vec3 uKop, uInk; uniform vec4 uR[12];
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gol(float x, float f){ return sin(x * f) + 0.5 * sin(x * f * 2.3 + 1.7) + 0.3 * sin(x * f * 4.1 + 0.6); }
float ras(vec2 p, float k){ float q = k + 0.10 * sin(p.x * 1.1 + 2.0 * sin(p.y * 1.7)) + 0.05 * sin(p.x * 3.7 + p.y * 5.0); return 0.5 * smoothstep(0.16, 0.21, q) + 0.5 * smoothstep(0.42, 0.47, q); }
float pad(float x){ float i = floor(x / 0.5), f = fract(x / 0.5); float a = texture2D(uP, vec2((mod(i, 256.0) + 0.5) / 256.0, 0.5)).x, b = texture2D(uP, vec2((mod(i + 1.0, 256.0) + 0.5) / 256.0, 0.5)).x; if (a > 50.0) return b; if (b > 50.0) return a; return mix(a, b, f); }
void main(){
  float top = -0.95 + 0.07 * gol(w.x, 0.9), y = w.y - 0.10 * gol(w.x, 0.35); if (w.y > top) discard; float px = fwidth(w.y);
  vec3 A = vec3(0.47, 0.26, 0.33), B = vec3(0.36, 0.19, 0.33), C = vec3(0.26, 0.14, 0.31), E = vec3(0.18, 0.10, 0.27);
  float l1 = -3.6 + 0.28 * gol(w.x, 0.21), l2 = -7.0 + 0.34 * gol(w.x + 40.0, 0.17), l3 = -10.6 + 0.3 * gol(w.x + 90.0, 0.19);
  vec3 c = w.y > l1 ? mix(A, B, ras(w, clamp((l1 + 1.3 - w.y) * 0.55, 0.0, 0.7))) : w.y > l2 ? mix(B, C, ras(w, clamp((l2 + 1.5 - w.y) * 0.45, 0.0, 0.7))) : w.y > l3 ? mix(C, E, ras(w, clamp((l3 + 1.5 - w.y) * 0.45, 0.0, 0.7))) : E;
  // kiezels en lichte vlekjes, vast in de aarde
  vec2 g = w / vec2(2.6, 1.9), k = floor(g); float q = h2(k); if (q > 0.52) { vec2 m = (fract(g) - 0.5 - 0.42 * (vec2(h2(k + 3.1), h2(k + 7.7)) - 0.5)) * vec2(2.6, 1.9); float a = q * 40.0; m = mat2(cos(a), -sin(a), sin(a), cos(a)) * m * vec2(1.0, 1.5); float r = 0.10 + 0.24 * fract(q * 17.0), d = length(m) - r; if (d < 0.0) c = mix(c * 1.55, c * 1.9, step(0.02, m.y - r * 0.15)); else if (d < 0.05) c *= 0.55; }
  // de gang achter de worm
  float p = pad(w.x); if (p < 50.0 && w.x < uKop.x + 1.7) { float R = 1.42 + 0.13 * sin(w.x * 2.7) + 0.09 * sin(w.x * 6.1 + p), d = abs(w.y - p) - R; if (w.x > uKop.x) d = length(w - uKop.xy) - R; if (d < 0.0) { c = mix(vec3(0.10, 0.05, 0.20), vec3(0.15, 0.08, 0.27), ras(w, clamp((p - w.y) * 0.5, 0.0, 0.6))); if (d > -0.10) c = uInk; } else if (d < 0.22) c *= 1.28; }
  // rotsen
  for (int i = 0; i < 12; i++) { vec4 r = uR[i]; vec2 m = w - r.xy; if (abs(m.x) > 2.6 || abs(m.y) > 2.6 || r.z <= 0.0) continue; float a = atan(m.y, m.x) + r.w, L = length(m), d = L / (0.97 + 0.055 * sin(a * 3.0 + r.w * 2.0) + 0.03 * sin(a * 5.0 + r.w)) - r.z * 0.96; if (d < 0.0) { vec2 o = m / r.z; float wb = 0.05 * sin(o.x * 7.0 + r.w * 3.0) + 0.04 * sin(o.y * 9.0);
      c = length(o - vec2(-0.20, 0.24)) + wb < 0.80 ? vec3(0.50, 0.52, 0.69) : vec3(0.34, 0.34, 0.53); if (length((o - vec2(-0.30, 0.42)) * vec2(0.85, 1.15)) + wb < 0.42) c = vec3(0.66, 0.69, 0.83); float kr = o.x - 0.30 - 0.12 * sin(o.y * 5.0 + r.w); if (abs(kr) < 0.045 * smoothstep(0.55, 0.0, abs(o.y + 0.15))) c = uInk; if (abs(o.y + 0.38 - 0.2 * o.x) < 0.035 * smoothstep(0.34, 0.0, abs(o.x + 0.32))) c = vec3(0.27, 0.27, 0.45); if (d > -0.10) c = uInk; } }
  if (w.y > top - 0.11) c = uInk; else if (w.y > top - 0.32) c = vec3(0.60, 0.36, 0.38);
  gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0);
  #include <colorspace_fragment>
}` })); M.frustumCulled = false; M.visible = false; M.name = 'aarde'; scene.add(M); let vorig = null;
  return { mesh: M, wis() { D.fill(99); T.needsUpdate = true; vorig = null; },
    /** kop van de worm (midden van de gang) en de rotsen van deze rit */
    sync(aan, camX, x, y, graaft, rotsen) { M.visible = aan; if (!aan) return; M.position.set(camX, -15 + 0.24 * AARDE_Z, AARDE_Z); u.uKop.value.set(graaft ? x : u.uKop.value.x, graaft ? y : u.uKop.value.y, 0);
      if (graaft) { const van = vorig || [x, y], a = Math.floor(van[0] / 0.5), b = Math.ceil(x / 0.5) + 5; for (let i = a; i <= b; i++) { const q = x > van[0] ? Math.min(1, Math.max(0, (i * 0.5 - van[0]) / (x - van[0]))) : 1; D[(((i % N) + N) % N) * 4] = van[1] + (y - van[1]) * q; } for (let i = b + 1; i < b + 90; i++) D[(((i % N) + N) % N) * 4] = 99; vorig = [x, y]; T.needsUpdate = true; }
      let n = 0; for (const r of rotsen || []) if (r.heel && Math.abs(r.x - camX) < 24 && n < 12) u.uR.value[n++].set(r.x, r.y, r.r, r.ph); for (; n < 12; n++) u.uR.value[n].z = 0; } };
}
