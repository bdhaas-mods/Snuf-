// village.js — "Zwammendorp": het grote, levendige paddenstoelendorp rond het startplein.
// API (CONTRACT.md, addendum): buildVillage(scene, env, { createCharacter }) -> Village
//   { contains, groundHeight, colliders, npcs, interiors, update(dt,t,playerPos), dispose }
//
// Opbouw / prestaties (telefoons!):
// - Alle statische dorpsgeometrie (huizen, interieurs, hekjes, lantaarns, putten, kraampje…) wordt per
//   materiaal + ruimtelijke cel (28 m) samengevoegd tot een handvol meshes (vertex-kleuren + per-vertex 'glow').
// - Herhaalde planten/bomen/rotsen: InstancedMesh per variant.
// - Alle gloed-halo's, kampvuur-vonken, haardvuurtjes en sparkles: ÉÉN additieve Points; rook, zaagsel, stof:
//   ÉÉN Points met normale blending. Was aan de lijn: één mesh met wapper-vertex-shader.
// - Wazige reuzenbomen met boomhutten in de verte: 3 lagen camera-gerichte billboards (canvas, voorgeblurd,
//   "bokeh" lichtjes) — geen post-processing.
// - Licht: 2 PointLights (kampvuur + één warm binnenlicht dat met de speler mee naar het dichtstbijzijnde huis gaat).
// - Activiteits-dorpelingen (12) worden ver weg verborgen en op afstand op halve framerate geanimeerd.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as CharMod from './character.js';

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const V2 = (x, y) => new THREE.Vector2(x, y);
const C = (h) => new THREE.Color(h);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
function mulberry(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash2(x, z) { const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const _E = new THREE.Euler();
function quat(ry = 0, rx = 0, rz = 0) { return new THREE.Quaternion().setFromEuler(_E.set(rx, ry, rz, 'YXZ')); }
function mat4(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(V(x, y, z), quat(ry, rx, rz), typeof s === 'number' ? V(s, s, s) : s);
}
function angDiff(a, b) { return ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; }
function damp(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }

// ---------------------------------------------------------------------------
// Dorpsgebied + grond
// ---------------------------------------------------------------------------
const REGION = { x0: -60, x1: 60, z0: -6, z1: 95 };
// achterdorp (veel groter, ruimte voor later) + De Zwammenkroeg
const BACK = { x0: -80, x1: 80, z0: 88, z1: 170 };
const KROEG = { x: 0, z: 136 }, KR = { cap: 20, stem: 3.3, capY: 13.5, counterR: 5.3 };
const BACK_PLAZAS = [[KROEG.x, KROEG.z, KR.cap + 2.5], [-40, 146, 9], [42, 124, 9], [0, 104, 6]];
const BACK_PATHS = [
  [[8, 80], [9, 89], [4, 97], [0, 104]], [[-8, 80], [-9, 89], [-4, 97], [0, 104]], [[0, 104], [0, KROEG.z - KR.cap - 1]],
  [[-4, 104], [-22, 106], [-40, 110]], [[4, 104], [24, 108], [42, 114], [42, 124]],
  [[-KR.cap - 1, KROEG.z], [-32, 140], [-40, 146]], [[KR.cap + 1, KROEG.z - 4], [34, 128], [42, 124]],
  [[-40, 146], [-54, 140], [-62, 132]], [[KR.cap + 1, KROEG.z + 6], [40, 148], [54, 150]],
  [[-12, KROEG.z + KR.cap], [-26, 160], [-36, 160]], [[12, KROEG.z + KR.cap], [26, 160], [38, 160]],
];
const SQ = V(0, 0, 13);              // midden van het dorpsplein (kampvuur); zuidrand ≈ introSpot (0,0,0)
function groundH(x, z) {
  let k = Math.max(smooth((Math.abs(x) - 40) / 12), smooth((z - 74) / 12));
  if (k <= 0) return 0;
  if (z > 86) for (const [px, pz, pr] of BACK_PLAZAS) k *= smooth((Math.hypot(x - px, z - pz) - pr) / 6);   // pleinen + kroeg vlak
  if (k <= 0) return 0;
  return k * (0.34 * Math.sin(x * 0.21 + z * 0.13) + 0.24 * Math.sin(x * 0.11 - z * 0.27));
}

// ---------------------------------------------------------------------------
// Materialen (zelfde opzet als env.js: vertexColors + per-vertex 'glow' → emissive)
// ---------------------------------------------------------------------------
function makeVMat(ds) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: ds ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  m.customProgramCacheKey = () => 'village_v_' + (ds ? 'ds' : 'fs');
  return m;
}

const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
/** Maak geometrie klaar om samen te voegen: niet-geïndexeerd, alleen position/normal/color/glow. */
function paint(geo, color, glow = 0) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count, ca = new Float32Array(n * 3), ga = new Float32Array(n);
  const P = g.attributes.position, N = g.attributes.normal;
  const fn = typeof color === 'function' ? color : null;
  if (!fn) _c.set(color);
  for (let i = 0; i < n; i++) {
    let gv = glow;
    if (fn) { _p.fromBufferAttribute(P, i); _n.fromBufferAttribute(N, i); _c.setRGB(1, 1, 1); const r = fn(_p, _n, _c); if (r != null) gv = r; }
    ca[i * 3] = _c.r; ca[i * 3 + 1] = _c.g; ca[i * 3 + 2] = _c.b; ga[i] = gv;
  }
  g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
  g.setAttribute('glow', new THREE.BufferAttribute(ga, 1));
  return g;
}
/** env-prop geometrie normaliseren naar dezelfde attributen. */
function normalizeEnvGeo(src, matrix) {
  let g = src.clone();
  if (g.index) { const ng = g.toNonIndexed(); g.dispose(); g = ng; }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'glow'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  if (!g.attributes.glow) g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n), 1));
  if (g.attributes.color.itemSize !== 3) {
    const a = g.attributes.color, o = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); }
    g.setAttribute('color', new THREE.BufferAttribute(o, 3));
  }
  if (matrix) g.applyMatrix4(matrix);
  return g;
}

// ---------------------------------------------------------------------------
// Statische geometrie: emmers per (categorie, zijde, cel)
// ---------------------------------------------------------------------------
class StaticSet {
  constructor() { this.buckets = new Map(); this.verts = 0; }
  push(g, cat, ds) {
    g.computeBoundingSphere();
    // alles in één categorie (minder draw calls); cellen van 40 m zodat frustum-culling nog werkt
    const c = g.boundingSphere.center, cs = 40;
    cat = 'house';
    const key = cat + '|' + (ds ? 1 : 0) + '|' + Math.floor((c.x + 60) / cs) + '|' + Math.max(0, Math.floor((c.z + 6) / cs));
    let b = this.buckets.get(key);
    if (!b) { b = { cat, ds, list: [] }; this.buckets.set(key, b); }
    b.list.push(g); this.verts += g.attributes.position.count;
  }
  add(geo, color, glow = 0, o = {}) {
    const g = paint(geo, color, glow);
    if (o.m) g.applyMatrix4(o.m);
    this.push(g, o.cat || 'house', !!o.ds);
    return g;
  }
  build(parent, mats) {
    const out = [];
    for (const b of this.buckets.values()) {
      const g = mergeGeometries(b.list, false);
      b.list.forEach((x) => x.dispose());
      if (!g) continue;
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, b.ds ? mats.ds : mats.fs);
      m.castShadow = b.cat === 'house' || b.cat === 'deco';
      m.receiveShadow = true; m.matrixAutoUpdate = false;
      m.name = 'village_' + b.cat;
      parent.add(m); out.push(m);
    }
    this.buckets.clear();
    return out;
  }
}

// ---------------------------------------------------------------------------
// Puntdeeltjes (één systeem voor statische halo's + dynamische deeltjes)
// ---------------------------------------------------------------------------
const PT_V = `
uniform float uTime; uniform float uScale; uniform float uFogD;
attribute vec4 aColor; attribute float aSize; attribute float aPhase;
varying vec4 vC; varying float vF;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float fl = aPhase > 0.0 ? 0.74 + 0.26 * sin(uTime * (1.2 + aPhase * 2.6) + aPhase * 37.0) : 1.0;
  float d = max(0.2, -mv.z);
  vC = vec4(aColor.rgb, aColor.a * fl * smoothstep(0.5, 3.0, d));
  gl_PointSize = min(aSize * uScale / d, 320.0);
  vF = exp(-uFogD * uFogD * d * d);
}`;
const PT_F_ADD = `
uniform sampler2D map; varying vec4 vC; varying float vF;
void main() {
  vec4 t = texture2D(map, gl_PointCoord);
  gl_FragColor = vec4(vC.rgb * t.rgb * t.a * vC.a * vF, 1.0);
  #include <colorspace_fragment>
}`;
const PT_F_NORM = `
uniform sampler2D map; uniform vec3 uFogC; varying vec4 vC; varying float vF;
void main() {
  vec4 t = texture2D(map, gl_PointCoord);
  float a = t.a * vC.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uFogC, vC.rgb * t.rgb, vF), a);
  #include <colorspace_fragment>
}`;
const _v2 = new THREE.Vector2();
class Particles {
  constructor(statics, nDyn, tex, additive) {
    const ns = statics.length, N = ns + nDyn;
    this.ns = ns; this.N = N; this.next = ns;
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 4); this.size = new Float32Array(N); this.phase = new Float32Array(N);
    this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.maxL = new Float32Array(N); this.a0 = new Float32Array(N);
    this.s0 = new Float32Array(N); this.grow = new Float32Array(N); this.grav = new Float32Array(N); this.drag = new Float32Array(N);
    statics.forEach((h, i) => {
      this.pos.set([h.p.x, h.p.y, h.p.z], i * 3);
      const c = C(h.color); this.col.set([c.r, c.g, c.b, h.a], i * 4);
      this.size[i] = h.size; this.phase[i] = h.flicker === false ? 0 : 0.2 + hash2(i, 3.3) * 0.8;
    });
    const g = new THREE.BufferGeometry();
    const mk = (arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', mk(this.pos, 3)); g.setAttribute('aColor', mk(this.col, 4));
    g.setAttribute('aSize', mk(this.size, 1)); g.setAttribute('aPhase', new THREE.BufferAttribute(this.phase, 1));
    this.geo = g;
    const U = this.U = { map: { value: tex }, uTime: { value: 0 }, uScale: { value: 400 }, uFogD: { value: 0 }, uFogC: { value: new THREE.Color() } };
    this.mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: PT_V, fragmentShader: additive ? PT_F_ADD : PT_F_NORM,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    this.points.onBeforeRender = (r, s, cam) => {
      r.getDrawingBufferSize(_v2);
      U.uScale.value = _v2.y * 0.5 * cam.projectionMatrix.elements[5];
      const f = s.fog; U.uFogD.value = f && f.isFogExp2 ? f.density : 0; if (f) U.uFogC.value.copy(f.color);
    };
    this.dirty = true;
  }
  spawn(x, y, z, vx, vy, vz, life, size, color, alpha = 1, grow = 0, grav = 0, drag = 0) {
    const i = this.next; this.next++; if (this.next >= this.N) this.next = this.ns;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = color.r; this.col[i * 4 + 1] = color.g; this.col[i * 4 + 2] = color.b; this.col[i * 4 + 3] = 0;
    this.life[i] = life; this.maxL[i] = life; this.a0[i] = alpha; this.s0[i] = size; this.size[i] = size;
    this.grow[i] = grow; this.grav[i] = grav; this.drag[i] = drag; this.dirty = true;
  }
  update(dt, t) {
    this.U.uTime.value = t;
    let any = false;
    for (let i = this.ns; i < this.N; i++) {
      let L = this.life[i]; if (L <= 0) continue;
      any = true; L -= dt; this.life[i] = L;
      if (L <= 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; }
      const k = 1 - L / this.maxL[i];
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 2] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.grav[i] > 0 && this.pos[i * 3 + 1] < 0.02) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3] *= 0.5; this.vel[i * 3 + 2] *= 0.5; this.vel[i * 3 + 1] = 0; }
      this.col[i * 4 + 3] = this.a0[i] * Math.min(1, k * 8) * Math.min(1, (1 - k) * 2.5);
      this.size[i] = this.s0[i] * (1 + this.grow[i] * k);
    }
    if (any || this.dirty) {
      const a = this.geo.attributes; a.position.needsUpdate = true; a.aColor.needsUpdate = true; a.aSize.needsUpdate = true;
      this.dirty = any;
    }
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

function makePuffTexture() {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = mulberry(77);
  for (let i = 0; i < 9; i++) {
    const x = S / 2 + (rnd() - 0.5) * S * 0.3, y = S / 2 + (rnd() - 0.5) * S * 0.3, r = S * (0.18 + rnd() * 0.16);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeSoftDot() {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------------------
// Wazige reuzenbomen met boomhutten (canvas, voorgeblurd)
// ---------------------------------------------------------------------------
let _filterOK = null;
function canvasFilterOK() {
  if (_filterOK !== null) return _filterOK;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d');
    _filterOK = ('filter' in x) && ((x.filter = 'blur(1px)'), x.filter === 'blur(1px)');
  } catch { _filterOK = false; }
  return _filterOK;
}
function blurInto(dst, src, px) {
  const ctx = dst.getContext('2d');
  if (canvasFilterOK()) { ctx.filter = `blur(${px}px)`; ctx.drawImage(src, 0, 0); ctx.filter = 'none'; return; }
  // terugval (bv. oudere Safari): stapsgewijs verkleinen en weer vergroten
  let cur = src, w = src.width, h = src.height;
  const steps = Math.max(1, Math.round(Math.log2(px * 1.5)));
  for (let i = 0; i < steps; i++) {
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(cur, 0, 0, w, h); cur = c;
  }
  ctx.imageSmoothingEnabled = true; ctx.drawImage(cur, 0, 0, dst.width, dst.height);
}
/** Teken één reuzenboom met boomhutten in cel (ox, 0, w, h). Lichtjes worden verzameld voor bokeh. */
function paintGiantTree(g, ox, w, h, rnd, lights, haze) {
  const cx = ox + w * (0.48 + (rnd() - 0.5) * 0.06);
  const canopyY = h * (0.15 + rnd() * 0.04), trunkTop = h * 0.26, base = h * 0.99;
  const tw = w * (0.075 + rnd() * 0.015), bw = w * (0.24 + rnd() * 0.04);
  // stam met wortels (maanlicht van links)
  const tg = g.createLinearGradient(cx - bw * 0.6, 0, cx + bw * 0.6, 0);
  tg.addColorStop(0, '#1a1444'); tg.addColorStop(0.3, '#4a3e98'); tg.addColorStop(0.55, '#33297a'); tg.addColorStop(1, '#130f36');
  g.fillStyle = tg;
  g.beginPath();
  g.moveTo(cx - tw, trunkTop);
  g.bezierCurveTo(cx - tw * 1.05, h * 0.62, cx - tw * 1.5, h * 0.88, cx - bw, base);
  g.quadraticCurveTo(cx - bw * 0.6, base - h * 0.03, cx - bw * 0.35, base);
  g.quadraticCurveTo(cx, base - h * 0.04, cx + bw * 0.35, base);
  g.quadraticCurveTo(cx + bw * 0.6, base - h * 0.03, cx + bw, base);
  g.bezierCurveTo(cx + tw * 1.5, h * 0.88, cx + tw * 1.05, h * 0.62, cx + tw, trunkTop);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(150,130,255,0.22)'; g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const x = cx + (rnd() - 0.5) * tw * 1.5;
    g.beginPath(); g.moveTo(x, trunkTop + h * 0.04); g.bezierCurveTo(x, h * 0.55, x + (rnd() - 0.5) * 8, h * 0.8, x + (x - cx) * 2.5, base); g.stroke();
  }
  // gloeiende mosplekken / lianen op de stam
  for (let i = 0; i < 5; i++) {
    const y = trunkTop + rnd() * (base - trunkTop) * 0.9, x = cx + (rnd() - 0.5) * tw * 1.4, col = rnd() < 0.5 ? '#5ff0d0' : '#c9a8ff';
    g.fillStyle = col; g.globalAlpha = 0.6; g.beginPath(); g.ellipse(x, y, 2.4, 4, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
  }
  // takken naar de kruin
  g.strokeStyle = '#2a2266'; g.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const s = i % 2 ? 1 : -1, y0 = trunkTop + h * (0.0 + rnd() * 0.06);
    g.lineWidth = tw * (0.45 + rnd() * 0.3);
    g.beginPath(); g.moveTo(cx, y0); g.quadraticCurveTo(cx + s * w * 0.12, y0 - h * 0.02, cx + s * w * (0.18 + rnd() * 0.16), canopyY + h * (0.02 + rnd() * 0.05)); g.stroke();
  }
  // kruin: compacte wolk van bollen, maanlicht-rand bovenop
  const blobs = [];
  for (let i = 0; i < 18; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd());
    blobs.push({ x: cx + Math.cos(a) * d * w * 0.3, y: canopyY + Math.sin(a) * d * h * 0.08, r: w * (0.1 + rnd() * 0.09) });
  }
  blobs.sort((a, b) => b.y - a.y);
  const canopy = ['#26357a', '#30287e', '#283f7a', '#3a2c88'];
  for (const b of blobs) {
    const gr = g.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.45, b.r * 0.1, b.x, b.y, b.r);
    gr.addColorStop(0, '#6a78d8'); gr.addColorStop(0.5, canopy[(rnd() * canopy.length) | 0]); gr.addColorStop(1, '#16123e');
    g.fillStyle = gr; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill();
  }
  for (let i = 0; i < 22; i++) {
    const b = blobs[(rnd() * blobs.length) | 0], a = rnd() * TAU, d = rnd() * b.r * 0.9;
    const col = rnd() < 0.45 ? '#7ff0e0' : rnd() < 0.5 ? '#ff9ae6' : '#e0c8ff';
    lights.push({ x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d, r: 2.5 + rnd() * 2, c: col, a: 0.4 });
  }
  // boomhutten
  const caps = ['#ff3a4a', '#ff5fb8', '#ff8a2e', '#9a5cff', '#3a8aff', '#ffb030'];
  const nH = 3 + ((rnd() * 2) | 0);
  const hutYs = [];
  for (let k = 0; k < nH; k++) {
    const y = h * (0.33 + k * (0.5 / nH) + rnd() * 0.04), s = k % 2 ? 1 : -1;
    const pw = w * (0.5 + rnd() * 0.15);
    hutYs.push(y);
    g.fillStyle = '#6a4048'; g.fillRect(cx - pw / 2, y, pw, h * 0.011);
    g.fillStyle = '#3a2230'; g.fillRect(cx - pw / 2, y + h * 0.011, pw, h * 0.006);
    g.strokeStyle = '#4a2c3a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - pw * 0.42, y + h * 0.015); g.lineTo(cx - tw, y + h * 0.055); g.moveTo(cx + pw * 0.42, y + h * 0.015); g.lineTo(cx + tw, y + h * 0.055); g.stroke();
    g.strokeStyle = 'rgba(200,160,150,0.85)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx - pw / 2, y - h * 0.012); g.lineTo(cx + pw / 2, y - h * 0.012); g.stroke();
    for (let i = 0; i <= 10; i++) { const x = cx - pw / 2 + pw * i / 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h * 0.012); g.stroke(); }
    const hx = cx + s * pw * 0.2, hw = w * (0.2 + rnd() * 0.06), hh = h * 0.05;
    g.fillStyle = '#d8c8f0';
    g.beginPath(); g.moveTo(hx - hw / 2, y); g.lineTo(hx - hw * 0.45, y - hh); g.lineTo(hx + hw * 0.45, y - hh); g.lineTo(hx + hw / 2, y); g.fill();
    g.fillStyle = 'rgba(40,20,80,0.4)'; g.fillRect(hx - hw / 2, y - hh * 0.3, hw, hh * 0.3);
    const cr = hw * 0.78, capC = caps[(rnd() * caps.length) | 0];
    g.fillStyle = capC;
    g.beginPath(); g.ellipse(hx, y - hh, cr, hh * 1.15, 0, Math.PI, TAU); g.fill();
    g.fillStyle = 'rgba(255,245,255,0.9)';
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(hx + (rnd() - 0.5) * cr * 1.3, y - hh - rnd() * hh * 0.8, 2 + rnd() * 2, 0, TAU); g.fill(); }
    const wy = y - hh * 0.55;
    for (const dx of [-0.26, 0.24]) {
      g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(hx + dx * hw, wy, 3.2, 0, TAU); g.fill();
      lights.push({ x: hx + dx * hw, y: wy, r: 7 + rnd() * 3, c: '#ffc860', a: 0.85 });
    }
    g.fillStyle = '#ffb04a'; g.fillRect(hx - 2.5, y - hh * 0.5, 5, hh * 0.5);
    lights.push({ x: hx, y: y - hh * 0.25, r: 6, c: '#ffa040', a: 0.6 });
    if (k === 0) {
      g.strokeStyle = 'rgba(180,140,130,0.9)'; g.lineWidth = 1.1;
      const lx = cx - s * tw * 1.3;
      g.beginPath(); g.moveTo(lx - 2.5, y); g.lineTo(lx - 2.5, base - h * 0.03); g.moveTo(lx + 2.5, y); g.lineTo(lx + 2.5, base - h * 0.03); g.stroke();
      for (let yy = y + 5; yy < base - h * 0.03; yy += 6) { g.beginPath(); g.moveTo(lx - 2.5, yy); g.lineTo(lx + 2.5, yy); g.stroke(); }
    }
    const x0 = hx - s * hw * 0.5, x1 = cx - s * pw * 0.5;
    for (let i = 0; i <= 5; i++) {
      const u = i / 5, lx = x0 + (x1 - x0) * u, ly = y - hh * 1.0 + Math.sin(u * Math.PI) * h * 0.012;
      const col = ['#fff3a0', '#ff9ae6', '#7ff0e0'][i % 3];
      lights.push({ x: lx, y: ly, r: 3.5, c: col, a: 0.7 });
    }
  }
  // touwbruggen naar de buurbomen (beide kanten)
  for (const side of [-1, 1]) {
    const by = hutYs[side < 0 ? 0 : Math.min(1, hutYs.length - 1)] + h * 0.004;
    const bx0 = cx + side * w * 0.25, bx1 = ox + (side > 0 ? w + 8 : -8);
    g.strokeStyle = 'rgba(190,150,140,0.9)'; g.lineWidth = 1.2;
    for (const dy of [0, -h * 0.013]) { g.beginPath(); g.moveTo(bx0, by + dy); g.quadraticCurveTo((bx0 + bx1) / 2, by + dy + h * 0.03, bx1, by + dy + h * 0.004); g.stroke(); }
    for (let i = 1; i < 8; i++) {
      const u = i / 8, x = bx0 + (bx1 - bx0) * u, yb = by + 2 * u * (1 - u) * h * 0.03 + u * h * 0.004;
      g.beginPath(); g.moveTo(x, yb); g.lineTo(x, yb - h * 0.013); g.stroke();
      if (i % 3 === 1) lights.push({ x, y: yb - h * 0.015, r: 4.5, c: '#ffd890', a: 0.7 });
    }
  }
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = haze; g.fillRect(ox - 10, 0, w + 20, h);
  g.globalCompositeOperation = 'source-over';
}
function makeTreeAtlas(layer) {
  const W = 1024, H = 512, cw = 256;
  const sharp = document.createElement('canvas'); sharp.width = W; sharp.height = H;
  const g = sharp.getContext('2d');
  const rnd = mulberry(900 + layer * 31);
  const lights = [];
  const haze = ['rgba(46,40,120,0.36)', 'rgba(42,36,112,0.5)', 'rgba(38,32,102,0.64)'][layer];
  for (let i = 0; i < 4; i++) {
    g.save(); g.beginPath(); g.rect(i * cw + 4, 0, cw - 8, H); g.clip();
    paintGiantTree(g, i * cw + 14, cw - 28, H, rnd, lights, haze);
    g.restore();
  }
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  blurInto(out, sharp, [3.6, 5.2, 7][layer]);
  // bokeh-lichtjes (onscherpte-schijfjes)
  const o = out.getContext('2d');
  o.globalCompositeOperation = 'lighter';
  const bk = [1.3, 1.7, 2.1][layer];
  for (const L of lights) {
    const r = L.r * bk;
    const gr = o.createRadialGradient(L.x, L.y, 0, L.x, L.y, r);
    gr.addColorStop(0, L.c); gr.addColorStop(0.55, L.c); gr.addColorStop(1, 'rgba(0,0,0,0)');
    o.globalAlpha = L.a * [0.85, 0.7, 0.55][layer]; o.fillStyle = gr; o.beginPath(); o.arc(L.x, L.y, r, 0, TAU); o.fill();
  }
  o.globalAlpha = 1; o.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(out); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}
const BB_V = `
attribute vec3 aCenter; attribute vec2 aCorner;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 toCam = cameraPosition - aCenter; toCam.y = 0.0;
  float d = max(1.0, length(toCam));
  vec3 dir = toCam / d;
  vec3 right = vec3(dir.z, 0.0, -dir.x);
  vec3 wp = aCenter + right * aCorner.x + vec3(0.0, aCorner.y, 0.0);
  // nooit voorbij het verre clipvlak (main: far 190): schaal rond de camera, hoekgrootte blijft gelijk
  float k = min(1.0, 172.0 / d);
  wp = cameraPosition + (wp - cameraPosition) * k;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const BB_F = `
uniform sampler2D map; uniform float uOpacity; varying vec2 vUv;
void main() {
  vec4 t = texture2D(map, vUv);
  if (t.a < 0.01) discard;
  gl_FragColor = vec4(t.rgb, t.a * uOpacity);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------------------
// Bordjes (tekst-atlas)
// ---------------------------------------------------------------------------
function makeSignAtlas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const board = (x, y, w, h, text, size, arrow) => {
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, '#9a6a44'); gr.addColorStop(1, '#6a4428');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(40,20,10,0.55)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x, y + h * i / 4); g.lineTo(x + w, y + h * i / 4 + 1); g.stroke(); }
    g.strokeStyle = '#3a2214'; g.lineWidth = 5; g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
    g.fillStyle = '#fff3d6'; g.font = `800 ${size}px "Baloo 2", "Trebuchet MS", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255,190,90,0.9)'; g.shadowBlur = 6;
    g.fillText(text, x + w / 2 + (arrow ? -8 : 0), y + h / 2 + 2);
    g.shadowBlur = 0;
    if (arrow) {
      g.fillStyle = '#fff3d6'; const ax = x + w - 22, ay = y + h / 2;
      g.beginPath(); g.moveTo(ax + 12, ay); g.lineTo(ax - 4, ay - 11); g.lineTo(ax - 4, ay + 11); g.fill();
    }
    // gloeiende paddenstoeltjes in de hoek
    g.fillStyle = '#ff6ad5'; g.beginPath(); g.arc(x + 14, y + 12, 5, Math.PI, TAU); g.fill();
  };
  board(0, 0, 512, 128, 'Zwammendorp', 74, false);
  board(0, 128, 256, 64, 'Reuzenboom', 36, true);
  board(256, 128, 256, 64, 'Plein', 38, true);
  board(0, 192, 256, 64, 'Vijver', 38, true);
  board(256, 192, 256, 64, 'Bakkerij', 38, true);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const SIGN_UV = { welcome: [0, 0, 1, 0.5], boom: [0, 0.5, 0.5, 0.75], plein: [0.5, 0.5, 1, 0.75], vijver: [0, 0.75, 0.5, 1], bakkerij: [0.5, 0.75, 1, 1] };

// ---------------------------------------------------------------------------
// Grondtextuur (detail, vermenigvuldigd met vertex-kleuren)
// ---------------------------------------------------------------------------
function makeGroundTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#c4c0d8'; g.fillRect(0, 0, S, S);
  const rnd = mulberry(31);
  for (let i = 0; i < 2200; i++) {
    const x = rnd() * S, y = rnd() * S, l = 2 + rnd() * 5, a = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
    const v = 150 + rnd() * 105;
    g.strokeStyle = `rgba(${v | 0},${(v + 6) | 0},${Math.min(255, v + 30) | 0},0.55)`; g.lineWidth = 1;
    for (const ox of [0, S, -S]) for (const oy of [0, S, -S]) {
      if (ox && (x + ox < -8 || x + ox > S + 8)) continue; if (oy && (y + oy < -8 || y + oy > S + 8)) continue;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 2.5, v = 120 + rnd() * 60;
    g.fillStyle = `rgba(${v | 0},${v | 0},${(v + 25) | 0},0.5)`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}


function makeCobbleTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#1e1a40'; g.fillRect(0, 0, S, S);
  const rnd = mulberry(5), N = 8, cell = S / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = (i + 0.5 + (rnd() - 0.5) * 0.35) * cell + (j % 2) * cell * 0.5, y = (j + 0.5 + (rnd() - 0.5) * 0.3) * cell;
    const rx = cell * (0.36 + rnd() * 0.1), ry = cell * (0.3 + rnd() * 0.1), rot = (rnd() - 0.5) * 1.2;
    const v = 0.65 + rnd() * 0.45;
    for (const ox of [0, S, -S]) for (const oy of [0, S, -S]) {
      const px = x + ox, py = y + oy;
      if (px < -cell || px > S + cell || py < -cell || py > S + cell) continue;
      const gr = g.createRadialGradient(px - rx * 0.3, py - ry * 0.35, 1, px, py, rx * 1.1);
      gr.addColorStop(0, `rgb(${(200 * v) | 0},${(194 * v) | 0},${(236 * v) | 0})`); gr.addColorStop(1, `rgb(${(120 * v) | 0},${(112 * v) | 0},${(170 * v) | 0})`);
      g.fillStyle = gr; g.beginPath(); g.ellipse(px, py, rx, ry, rot, 0, TAU); g.fill();
    }
  }
  // mos in de voegen
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(60,170,150,${0.15 + rnd() * 0.25})`; g.beginPath(); g.arc(rnd() * S, rnd() * S, 1 + rnd() * 2, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------------------
// Dorpspoort → Fluisterwoud
// ---------------------------------------------------------------------------
// padlijn van world.js (pathX) — het laantje buigt ten zuiden van z -2 mee met het bospad
function laneX(z) { const k = smooth((-2 - z) / 14); return (6 * Math.sin(z * 0.02) + 2.5 * Math.sin(z * 0.05)) * k; }
const GATE = { z: -6.15, stemX: 6.0 };   // poortpalen van de dorpsuitgang
/** buis langs een kromme met verlopende straal r(t) (geïndexeerd; paint() maakt hem los) */
function taperTube(pts, rFn, seg = 20, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const P = g.attributes.position, cp = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, cp); const r = rFn(i / seg);
    for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; P.setXYZ(k, cp.x + (P.getX(k) - cp.x) * r, cp.y + (P.getY(k) - cp.y) * r, cp.z + (P.getZ(k) - cp.z) * r); }
  }
  g.computeVertexNormals();
  return { g, curve };
}
/** kasseien-textuur met alfa = 'kassei-waarde' (per steen willekeurig, 0 in de voegen):
 *  het laantje laat stenen één voor één weg (alfa < 1 - keep → discard) waar het overgaat in grind. */
function makeLaneTexture() {
  const S = 256, N = 8, cell = S / N;
  const cr = document.createElement('canvas'); cr.width = cr.height = S; const g = cr.getContext('2d');
  const ca = document.createElement('canvas'); ca.width = ca.height = S; const a = ca.getContext('2d');
  g.fillStyle = '#2a2450'; g.fillRect(0, 0, S, S); a.fillStyle = '#000'; a.fillRect(0, 0, S, S);
  const rnd = mulberry(5);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = (i + 0.5 + (rnd() - 0.5) * 0.35) * cell + (j % 2) * cell * 0.5, y = (j + 0.5 + (rnd() - 0.5) * 0.3) * cell;
    const rx = cell * (0.36 + rnd() * 0.1), ry = cell * (0.3 + rnd() * 0.1), rot = (rnd() - 0.5) * 1.2;
    const v = 0.65 + rnd() * 0.45, keepV = 0.3 + 0.68 * rnd();
    for (const ox of [0, S, -S]) for (const oy of [0, S, -S]) {
      const px = x + ox, py = y + oy;
      if (px < -cell || px > S + cell || py < -cell || py > S + cell) continue;
      const gr = g.createRadialGradient(px - rx * 0.3, py - ry * 0.35, 1, px, py, rx * 1.1);
      gr.addColorStop(0, `rgb(${(200 * v) | 0},${(194 * v) | 0},${(236 * v) | 0})`); gr.addColorStop(1, `rgb(${(120 * v) | 0},${(112 * v) | 0},${(170 * v) | 0})`);
      g.fillStyle = gr; g.beginPath(); g.ellipse(px, py, rx, ry, rot, 0, TAU); g.fill();
      const ag = a.createRadialGradient(px, py, 1, px, py, rx);
      const k = Math.round(255 * keepV), k2 = Math.round(255 * keepV * 0.7);
      ag.addColorStop(0, `rgb(${k},${k},${k})`); ag.addColorStop(0.85, `rgb(${k2},${k2},${k2})`); ag.addColorStop(1, `rgb(${k2},${k2},${k2})`);
      a.fillStyle = ag; a.beginPath(); a.ellipse(px, py, rx * 0.97, ry * 0.97, rot, 0, TAU); a.fill();
    }
  }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(60,170,150,${0.15 + rnd() * 0.25})`; g.beginPath(); g.arc(rnd() * S, rnd() * S, 1 + rnd() * 2, 0, TAU); g.fill(); }
  const dc = g.getImageData(0, 0, S, S).data, da = a.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { out[i * 4] = dc[i * 4]; out[i * 4 + 1] = dc[i * 4 + 1]; out[i * 4 + 2] = dc[i * 4 + 2]; out[i * 4 + 3] = da[i * 4]; }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------
// Afstand tot polylijn
// ---------------------------------------------------------------------------
function distSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function distPoly(px, pz, pts) {
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distSeg(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return d;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
const CAPS = { red: 0xe0323f, violet: 0x8a4cff, pink: 0xff5fb8, orange: 0xff8a2e, blue: 0x3a7aff, magenta: 0xd04cff, gold: 0xffb030, teal: 0x2fc0b0 };
const WALLS = [0xeee2ff, 0xf6e8d0, 0xdcefe6, 0xf6dbe8, 0xe6e0f8];
// door = richting waarin de deur kijkt (yaw); enter = binnen te lopen; side = spiegeling van de inrichting
const towards = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const HOUSES = [
  { id: 'H1', x: -18, z: 6, r: 3.6, h: 3.3, cap: CAPS.red, wall: WALLS[0], door: towards(-18, 6, 0, 10), enter: true, side: 1 },
  { id: 'H2', x: 18.5, z: 7, r: 3.6, h: 3.3, cap: CAPS.blue, wall: WALLS[1], door: towards(18.5, 7, 0, 10), enter: true, side: -1 },
  { id: 'H3', x: -15, z: 30, r: 3.4, h: 3.2, cap: CAPS.pink, wall: WALLS[2], door: towards(-15, 30, -2, 20), enter: true, side: -1 },
  { id: 'H4', x: 16, z: 31, r: 3.9, h: 3.4, cap: CAPS.orange, wall: WALLS[1], door: towards(16, 31, 2, 22), enter: true, side: 1, bakery: true },
  { id: 'H5', x: -10, z: 50, r: 3.5, h: 3.3, cap: CAPS.violet, wall: WALLS[3], door: Math.PI / 2, enter: true, side: 1 },
  { id: 'H6', x: 11, z: 49, r: 3.0, h: 3.0, cap: CAPS.gold, wall: WALLS[4], door: -Math.PI / 2, open: true },
  { id: 'H7', x: -11, z: 68, r: 2.8, h: 2.9, cap: CAPS.teal, wall: WALLS[0], door: Math.PI / 2 },
  { id: 'H8', x: 12.5, z: 69, r: 4.4, h: 3.8, cap: CAPS.red, wall: WALLS[1], door: -Math.PI / 2 - 0.15 },
  { id: 'H9', x: 0, z: 82.5, r: 5.0, h: 5.2, cap: CAPS.magenta, wall: WALLS[2], door: Math.PI, tower: true },
  { id: 'H10', x: -33, z: 12, r: 3.0, h: 3.0, cap: CAPS.orange, wall: WALLS[3], door: towards(-33, 12, -20, 15) },
  { id: 'H11', x: -41, z: 33, r: 3.2, h: 3.1, cap: CAPS.blue, wall: WALLS[0], door: towards(-41, 33, -30, 30) },
  { id: 'H12', x: -33, z: 62, r: 2.6, h: 2.8, cap: CAPS.red, wall: WALLS[4], door: towards(-33, 62, -20, 55) },
  { id: 'H13', x: 34, z: 13, r: 3.0, h: 3.0, cap: CAPS.violet, wall: WALLS[2], door: towards(34, 13, 20, 16) },
  { id: 'H14', x: 40, z: 39, r: 3.6, h: 3.3, cap: CAPS.pink, wall: WALLS[1], door: towards(40, 39, 28, 34) },
  { id: 'H15', x: 31, z: 61, r: 2.8, h: 2.9, cap: CAPS.gold, wall: WALLS[3], door: towards(31, 61, 15, 58) },
  { id: 'H16', x: -46, z: 76, r: 2.4, h: 2.7, cap: CAPS.magenta, wall: WALLS[0], door: towards(-46, 76, -30, 70) },
  { id: 'H17', x: 45, z: 78, r: 2.6, h: 2.8, cap: CAPS.red, wall: WALLS[2], door: towards(45, 78, 30, 72) },
  { id: 'H18', x: -25, z: 81, r: 2.3, h: 2.7, cap: CAPS.orange, wall: WALLS[4], door: towards(-25, 81, -10, 78) },
  { id: 'H19', x: 25, z: 84, r: 2.4, h: 2.7, cap: CAPS.blue, wall: WALLS[1], door: towards(25, 84, 10, 80) },
  { id: 'H20', x: -31, z: 1.8, r: 2.4, h: 2.7, cap: CAPS.pink, wall: WALLS[3], door: towards(-31, 1.8, -15, 3) },
  { id: 'H21', x: 31, z: 1.8, r: 2.6, h: 2.8, cap: CAPS.teal, wall: WALLS[0], door: towards(31, 1.8, 15, 3) },
];
// huisjes in het achterdorp (dicht, alleen buitenkant)
const BACK_HOUSES = [
  { id: 'B1', x: -42, z: 101, r: 3.4, h: 3.2, cap: CAPS.teal, wall: WALLS[0], door: towards(-42, 101, -30, 108) },
  { id: 'B2', x: 46, z: 104, r: 3.6, h: 3.3, cap: CAPS.violet, wall: WALLS[2], door: towards(46, 104, 30, 108) },
  { id: 'B3', x: -62, z: 122, r: 3.0, h: 3.0, cap: CAPS.gold, wall: WALLS[3], door: towards(-62, 122, -56, 136) },
  { id: 'B4', x: 62, z: 138, r: 3.2, h: 3.1, cap: CAPS.red, wall: WALLS[1], door: towards(62, 138, 52, 150) },
  { id: 'B5', x: -50, z: 159, r: 2.8, h: 2.9, cap: CAPS.pink, wall: WALLS[4], door: towards(-50, 159, -36, 160) },
  { id: 'B6', x: 52, z: 160, r: 3.0, h: 3.0, cap: CAPS.blue, wall: WALLS[0], door: towards(52, 160, 38, 160) },
  { id: 'B7', x: -20, z: 115, r: 2.6, h: 2.8, cap: CAPS.orange, wall: WALLS[2], door: towards(-20, 115, -22, 106) },
];
// paden (polylijnen) — grondkleur, stapstenen, keep-out
const PATHS = [
  [[0, -6], [0, 2]],
  [[0, 24], [0, 40], [0.5, 55], [0, 70], [0, 76]],
  [[-11, 15], [-20, 18], [-28, 19.5], [-34, 23], [-38, 29]],
  [[11, 15], [20, 19], [26, 22.5], [33, 28], [36, 34]],
  [[-3, 43], [-12, 44.5], [-18, 45]],
  [[-8, 4], [-20, 1.5], [-28, 1]],
  [[8, 4], [20, 1.5], [28, 1]],
  [[3, 60], [14, 59], [27, 60]],
  [[-3, 63], [-14, 61], [-29, 62]],
  [[-3, 76], [-22, 79]], [[3, 77], [22, 82]],
];
const SAW = V(27, 0, 27);           // houthakkers: paddenstoel omzagen
const LAUNDRY = { x0: -31.5, x1: -20.5, z: 22, z2: 25.2, y: 1.08 };
const TABLE = V(-7.2, 0, 27.2);     // buiten eten
const POND = V(-24, 0, 45), POND_R = 4.4;
const WELL = V(-8.5, 0, 19);
const STALL = { x0: 9.0, x1: 10.4, z0: 8.4, z1: 11.6 };   // marktkraam (AABB)
const BERRY_ROUTE = [[8, 4.5], [7.5, 10], [8.5, 17], [8, 26], [5, 36], [4, 46], [4.2, 58], [3.2, 69], [-2.5, 74], [-4.2, 62],
  [-4.5, 46], [-4.5, 36], [-4.5, 24], [-12.5, 21.2], [-12.6, 12], [-9.5, 4.5], [0, 2.6]];
const CAT_PTS = [[12.5, 3.5], [13.5, 14], [12, 20.5], [6.5, 21.5], [-2, 21.6], [-11.5, 25.5], [-12.5, 9], [-6, 2.5], [5.5, 2.8]];

const NPCS = [
  { name: 'Burgemeester Bolhoed', position: V(3.5, 0, 23.5), yaw: towards(3.5, 23.5, 0, 12), hoodie: 0x2f6a4a, scarf: 0xffc23a, hair: 0xd8283a,
    lines: ['Welkom in Zwammendorp, Snuf! Het grootste paddenstoelendorp van het hele Fluisterwoud.',
      'Pip wacht op je bij de Reuzenboom, diep in het bos naar het zuiden. En kijk eens omhoog: onze reuzenvogels!',
      'Volg het pad langs het welkomstbord. En wees voorzichtig, hoor!'] },
  { name: 'Bakker Brosje', position: V(9.9, 0, 12.7), yaw: -Math.PI / 2 + 0.3, hoodie: 0xf2e6d0, scarf: 0xff8a3a, hair: 0xb8642a,
    lines: ['Verse bessenbroodjes! Nog warm uit de gloeisteen-oven.',
      'Wist je dat je in de lucht nóg een keer kunt springen? Dan maak je een salto!',
      'Met een salto rol je nare beestjes zo omver. Handig hè?'] },
  { name: 'Was-Wanda', position: V(-19.0, 0, 20.4), yaw: towards(-19, 20.4, -8, 14), hoodie: 0xff6ad5, scarf: 0x5fd8ff, hair: 0x7a4cff,
    lines: ['Ach, die wind! Mijn sokken waaien nog naar de Wolkenbrug.',
      'Heb jij een sok met sterretjes gezien? Nee? Dan ligt hij vast in een vogelnest op De Vogelweide.',
      'Kijk gerust even binnen in de huisjes. Hier laat iedereen de deur open.'] },
  { name: 'Houthakker Hanno', position: V(23.0, 0, 24.0), yaw: towards(23, 24, 12, 18), hoodie: 0xb83a2a, scarf: 0x2f8a6a, hair: 0x8a5a2a,
    lines: ['Eén, twee, zagen maar! Van deze paddenstoel maken we een nieuwe tafel.',
      'Pas op, hij valt bijna om! ...Grapje. Of toch niet?',
      'Langs het pad staan kleine spiraalpoortjes. Loop erin, dan brengen ze je een heel eind verder!'] },
  { name: 'Kleine Fien', position: V(-6.0, 0, 8.6), yaw: Math.PI - 0.5, hoodie: 0x5fd8ff, scarf: 0xfff3a0, hair: 0xff4fb8, scale: 0.42,
    lines: ['Tikkertje! Jij bent hem! ...Hé, je doet niet eens mee.',
      'Heb je de grote vogels gezien? Ze hebben wel honderd kleuren! Achter in het dorp mag je ze voeren en aaien!',
      'Kun jij een salto? Spring, en spring dan nóg een keer in de lucht!'] },
  { name: 'Oude Morrel', position: V(-6.6, 0, 20.4), yaw: towards(-6.6, 20.4, 0, 12), hoodie: 0x4a3a7a, scarf: 0xc9a8ff, hair: 0xe6dcff,
    lines: ['Hm hm... Ik ben al driehonderd regenseizoenen oud, jongen.',
      'De kleine spiraalpoortjes zijn oud paddenstoelen-toverwerk. Stap erin en ze dragen je verder.',
      'De Reuzenboom staat waar het bos het donkerst is. Daar staat Pip op je te wachten.',
      'Kijk eens naar de reuzenbomen in de verte... daar wonen de boomhut-zwammen.'] },
];

// ===========================================================================
export function buildVillage(scene, env, { createCharacter, kids = false } = {}) {
  const root = new THREE.Group(); root.name = 'Zwammendorp'; scene.add(root);
  const mats = { fs: makeVMat(false), ds: makeVMat(true) };
  const S = new StaticSet();
  const colliders = [], solids = [], interiors = [], halos = [];
  const disposables = [mats.fs, mats.ds];
  const smokeSrc = [], hearths = [], lampSpots = [];
  const rnd = mulberry(2024);
  const R = (a, b) => a + (b - a) * rnd();

  // ---- botsing-helpers + 'massieve props'-register (voor de audit in tests/) ----
  const ccyl = (x, z, r, y0, y1, tag = '') => { const c = { type: 'cyl', x, z, r, y0, y1, tag }; colliders.push(c); return c; };
  const cbox = (x0, y0, z0, x1, y1, z1, tag = '') => { const c = { type: 'box', min: V(Math.min(x0, x1), y0, Math.min(z0, z1)), max: V(Math.max(x0, x1), y1, Math.max(z0, z1)), tag }; colliders.push(c); return c; };
  const solid = (name, x, z, r) => solids.push({ name, x, z, r });
  const solidCyl = (name, x, z, r, h, y0 = 0) => { solid(name, x, z, r); return ccyl(x, z, r, y0, y0 + h, name); };
  const halo = (p, color, size, a, flicker = true) => halos.push({ p: p.clone(), color, size, a, flicker });
  const wpos = (m, x, y, z) => V(x, y, z).applyMatrix4(m);
  /** rechthoekige footprint (lokaal w×d, gedraaid met yaw) → box als as-gericht, anders keten van cilinders */
  function rectCollider(name, x, z, w, d, yaw, h, y0 = 0) {
    solid(name, x, z, Math.min(w, d) / 2);
    const a = ((yaw % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    if (a < 0.09 || a > Math.PI / 2 - 0.09) {
      const swap = Math.abs(Math.sin(yaw)) > 0.7;
      const sw = swap ? d : w, sd = swap ? w : d;
      return cbox(x - sw / 2, y0, z - sd / 2, x + sw / 2, y0 + h, z + sd / 2, name);
    }
    const long = Math.max(w, d), short = Math.min(w, d);
    const along = w >= d ? V(Math.cos(yaw), 0, -Math.sin(yaw)) : V(Math.sin(yaw), 0, Math.cos(yaw));
    const n = Math.max(1, Math.ceil(long / short));
    for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : (i / (n - 1) - 0.5) * (long - short); ccyl(x + along.x * u, z + along.z * u, short / 2, y0, y0 + h, name); }
  }

  // ---- instancing van env-props (bomen, paddenstoelen, varens, rotsen…) ----
  const variants = new Map();
  function variant(key, maker) {
    let e = variants.get(key); if (e) return e;
    const grp = maker(); grp.updateMatrixWorld(true);
    const fs = [], ds = [], sprites = [];
    grp.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && o.geometry) (o.material && o.material.side === THREE.DoubleSide ? ds : fs).push(normalizeEnvGeo(o.geometry, o.matrixWorld));
      else if (o.isSprite) sprites.push({ p: o.getWorldPosition(V()), color: o.material.color.getHex(), size: o.scale.x, a: o.material.opacity });
    });
    grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    const mg = (l) => { if (!l.length) return null; const g = l.length === 1 ? l[0] : mergeGeometries(l, false); if (l.length > 1) l.forEach((x) => x.dispose()); g.computeBoundingSphere(); return g; };
    e = { fs: mg(fs), ds: mg(ds), sprites, ud: grp.userData || {}, list: [], cast: true };
    variants.set(key, e); return e;
  }
  function place(key, maker, m, cast = true, haloK = 1) {
    const e = variant(key, maker); e.list.push(m); if (!cast) e.cast = false;
    const sc = m.getMaxScaleOnAxis();
    if (haloK > 0) for (const s of e.sprites) halo(s.p.clone().applyMatrix4(m), s.color, s.size * sc * 0.8, s.a * haloK);
    return e;
  }
  /** env-prop samenvoegen met de statische dorpsgeometrie (sprites → halo's) */
  function envToStatic(grp, m, haloK = 1) {
    grp.updateMatrixWorld(true);
    grp.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh && o.geometry) S.push(normalizeEnvGeo(o.geometry, new THREE.Matrix4().multiplyMatrices(m, o.matrixWorld)), 'house', o.material && o.material.side === THREE.DoubleSide);
      else if (o.isSprite && haloK > 0) halo(o.getWorldPosition(V()).applyMatrix4(m), o.material.color.getHex(), o.scale.x * 0.8 * m.getMaxScaleOnAxis(), o.material.opacity * haloK);
    });
    grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  const safeEnv = (fn) => { try { return fn(); } catch (err) { console.warn('village env', err); return new THREE.Group(); } };

  // ---- paden incl. stoepjes naar de deuren ----
  const allPaths = PATHS.map((p) => p.slice());
  for (const H of HOUSES) {
    const dx = Math.sin(H.door), dz = Math.cos(H.door);
    allPaths.push([[H.x + dx * (H.r + 0.6), H.z + dz * (H.r + 0.6)], [H.x + dx * (H.r + 3.4), H.z + dz * (H.r + 3.4)]]);
  }

  // =========================================================================
  // Grond — hoofdvlak (dekkend) + zuidrand (z -6 … +6) die met vertex-alpha onregelmatig vervaagt
  // in de bosgrond van world.js (geen harde rand, geen naad). De wereldgrond ligt daar op y 0, wij op +1.2 cm.
  // =========================================================================
  const FRINGE_Z = 6;
  /** 0 = onzichtbaar (bosgrond zichtbaar) … 1 = dorpsgrond. Altijd 0 op de dorpsrand z = -6. */
  const groundAlpha = (x, z) => {
    const base = (z + 5.4 - 1.6 * vnoise(x * 0.21 + 3, 1.7)) / 6.2 + 0.4 * (vnoise(x * 0.45 - 2, z * 0.45 + 5) - 0.5);
    return smooth(base) * smooth((z + 6) / 0.9);
  };
  {
    const gtex = makeGroundTexture();
    const cA = C(0x252e6a), cB = C(0x30266c), cMoss = C(0x245a6c), cPath = C(0x5e4e90), cGrav = C(0x6a6290), cPl = C(0x4c4482), cPl2 = C(0x3a336a), cDark = C(0x18163c), cc = new THREE.Color(), c2 = new THREE.Color();
    const mkGround = (GZ0, GZ1, fringe) => {
      const GX0 = -63, GX1 = 63, gw = GX1 - GX0, gd = GZ1 - GZ0;
      const gg = new THREE.PlaneGeometry(gw, gd, gw, gd);
      gg.rotateX(-Math.PI / 2); gg.translate((GX0 + GX1) / 2, 0, (GZ0 + GZ1) / 2);
      const P = gg.attributes.position, UV = gg.attributes.uv, n = P.count;
      const col = new Float32Array(n * (fringe ? 4 : 3)), cs = fringe ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const x = P.getX(i), z = P.getZ(i);
        P.setY(i, groundH(x, z) + 0.012);
        UV.setXY(i, x / 3, z / 3);
        const nn = vnoise(x * 0.13, z * 0.13), n2 = vnoise(x * 0.5 + 7, z * 0.5 - 3);
        cc.copy(cA).lerp(cB, nn); if (n2 > 0.55) cc.lerp(cMoss, (n2 - 0.55) * 1.7);
        const ds = Math.hypot(x - SQ.x, z - SQ.z);
        if (ds < 13.2) { c2.copy(cPl).lerp(cPl2, hash2(Math.floor(x * 1.2), Math.floor(z * 1.2)) * 0.8); cc.lerp(c2, smooth((13.2 - ds) / 1.4) * 0.92); }
        let dp = 1e9; for (const p of allPaths) dp = Math.min(dp, distPoly(x, z, p));
        c2.copy(cPath).lerp(cGrav, smooth(-z / 4));                      // dorpslaantje → grind richting de poort
        cc.lerp(c2, smooth((1.9 - dp) / 0.9) * (0.55 + 0.4 * n2));
        for (const H of HOUSES) { const d = Math.hypot(x - H.x, z - H.z); if (d < H.r * 1.75) cc.lerp(cDark, smooth((H.r * 1.75 - d) / (H.r * 0.75)) * 0.5); }
        cc.multiplyScalar(1.3);
        col[i * cs] = cc.r; col[i * cs + 1] = cc.g; col[i * cs + 2] = cc.b;
        if (fringe) col[i * cs + 3] = groundAlpha(x, z);
      }
      gg.setAttribute('color', new THREE.BufferAttribute(col, cs));
      gg.computeVertexNormals();
      const gm = new THREE.MeshStandardMaterial({ vertexColors: true, map: gtex, roughness: 0.96, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
        transparent: fringe, depthWrite: true });
      const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; ground.name = fringe ? 'village_ground_edge' : 'village_ground'; ground.matrixAutoUpdate = false;
      if (fringe) ground.renderOrder = -1000;     // als eerste van de doorzichtige dingen (schrijft diepte)
      root.add(ground); disposables.push(gg, gm);
    };
    mkGround(FRINGE_Z, BACK.z0, false);
    mkGround(REGION.z0, FRINGE_Z, true);
    disposables.push(gtex);
  }
  // stapstenen langs de paden (niet op het plein)
  for (const p of allPaths) {
    if (p === allPaths[0]) continue;                       // poortlaantje: kasseien (zie 'Dorpspoort')
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1], L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let s = 0.4; s < L; s += 0.9) {
        const k = Math.round(s / 0.9) % 2 ? 1 : -1, x = ax + dx * s - dz * k * 0.38, z = az + dz * s + dx * k * 0.38;
        if (Math.hypot(x - SQ.x, z - SQ.z) < 12.4) continue;
        const sc = R(0.8, 1.15), h = hash2(x, z);
        S.add(new THREE.CylinderGeometry(0.3, 0.34, 0.07, 7).scale(sc, 1, sc * 0.78), (pp, nn, c) => { c.set(0x6c64a0).multiplyScalar(0.85 + 0.3 * h); return nn.y > 0.5 ? 0.03 : 0.0; }, 0,
          { m: mat4(x, groundH(x, z) + 0.02, z, R(0, TAU)), cat: 'flat' });
      }
    }
  }

  // =========================================================================
  // Huizen: paddenstoelhoed-dak op ronde stengelmuren, ronde deuren, gloeiende ramen
  // =========================================================================
  const DOOR_W = 0.78;                                    // halve breedte deuropening (buitenkant)
  const archY = (x) => 1.35 + 0.62 * Math.sqrt(Math.max(0, 1 - (x / DOOR_W) ** 2));
  function doorPanelGeo(open) {
    const sh = new THREE.Shape(), hw = 0.7, hy = 1.32;
    sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, hy); sh.absarc(0, hy, hw, 0, Math.PI, false); sh.lineTo(-hw, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false, curveSegments: 7 });
    g.translate(open ? hw : 0, 0, -0.035);
    return g;
  }
  const woodA = C(0x8a5a36), woodB = C(0x6e4428), iron = C(0x2a2236);
  const doorColor = (open) => (p, n, c) => {
    const x = open ? p.x - 0.7 : p.x;
    c.copy(Math.floor((x + 0.7) / 0.2) % 2 ? woodA : woodB);
    if (Math.abs(p.y - 0.42) < 0.05 || Math.abs(p.y - 1.3) < 0.05) c.copy(iron);
    return 0.02;
  };

  function buildHouse(H, idx) {
    const hr = mulberry(100 + idx * 17);
    const gy = H.enter || H.open ? 0 : groundH(H.x, H.z);
    const HM = mat4(H.x, gy, H.z, H.door);
    const ro = H.r, ri = ro - 0.3, wh = H.h, CR = H.r * (H.tower ? 1.35 : 1.55), CH = CR * (H.tower ? 0.8 : 0.62);
    const hasGap = !!(H.enter || H.open);
    const hg = Math.asin(DOOR_W / ro);
    const L = (geo, color, glow, lm, o = {}) => S.add(geo, color, glow, { m: lm ? HM.clone().multiply(lm) : HM, ...o });
    const wallC = C(H.wall), wallLo = wallC.clone().lerp(C(0x4a7a8a), 0.5), inC = C(0xd9a878), inLo = C(0x8a5a3a);
    const wallFn = (p, n, c) => {
      const rr = Math.hypot(p.x, p.z), a = Math.atan2(p.x, p.z);
      const nz = vnoise(a * 5 + idx * 3, p.y * 1.4);
      if (hasGap && rr < ri + 0.04 && (p.x * n.x + p.z * n.z) < -0.1) { c.copy(inLo).lerp(inC, clamp(p.y / wh, 0, 1) * 0.7 + 0.3 * nz); return 0.05; }
      c.copy(wallLo).lerp(wallC, smooth((p.y + 0.2) / 1.1)).multiplyScalar(0.86 + 0.22 * nz);
      return 0.045 + 0.04 * smooth((p.y - wh * 0.6) / wh);
    };
    // --- muur ---
    const seg = Math.max(22, Math.round(ro * 8));
    if (hasGap) {
      const prof = [[ri, 0.0], [ro * 1.08, -0.3], [ro * 1.06, 0.22], [ro * 1.0, 0.85], [ro * 0.985, wh * 0.55], [ro * 0.965, wh], [ri, wh], [ri, wh * 0.5], [ri, 0.0]];
      L(new THREE.LatheGeometry(prof.map(([x, y]) => V2(x, y)), seg, hg, TAU - 2 * hg), wallFn, 0);
      // boog boven de deur (bovenlijn volgt de muur, onderkant = ronde deurboog)
      const lp = [[ri, 0], [ro * 0.99, 0], [ro * 0.99, 1], [ri, 1], [ri, 0]];
      const lin = new THREE.LatheGeometry(lp.map(([x, y]) => V2(x, y)), 12, -hg, 2 * hg);
      const P = lin.attributes.position;
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), b = archY(clamp(x, -DOOR_W, DOOR_W)); P.setY(i, b + y * (wh - b)); }
      lin.computeVertexNormals();
      L(lin, wallFn, 0);
      // deurposten (dekken de muur-uiteinden af)
      for (const s of [-1, 1]) {
        const a = s * hg, rm = (ro + ri) / 2;
        L(new THREE.BoxGeometry(0.16, 1.4, ro - ri + 0.1).translate(0, 0.7, 0), woodB, 0.02, mat4(Math.sin(a) * rm, 0, Math.cos(a) * rm, a));
      }
      // houten boogrand rond de opening
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const u = i / 16, x = -DOOR_W + 2 * DOOR_W * u, a = Math.asin(x / ro);
        pts.push(V(Math.sin(a) * (ro * 0.99 + 0.03), i === 0 || i === 16 ? 1.35 : archY(x), Math.cos(a) * (ro * 0.99 + 0.03)));
      }
      pts.unshift(V(pts[0].x, 0.02, pts[0].z)); pts.push(V(pts[pts.length - 1].x, 0.02, pts[pts.length - 1].z));
      L(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 36, 0.08, 5, false), woodB, 0.03);
      // open deur (scharnier links)
      const hx = -DOOR_W - 0.02, hz = ro * 0.99 + 0.02, ang = -1.75;
      L(doorPanelGeo(true), doorColor(true), 0, mat4(hx, 0, hz, ang));
      L(new THREE.SphereGeometry(0.05, 6, 4), 0xffd36a, 1.2, mat4(hx, 0, hz, ang).multiply(mat4(1.15, 0.82, 0.07, 0)));
      // deur is massief: dunne keten langs het paneel
      for (let k = 0; k < 3; k++) { const u = 0.25 + k * 0.45; const pw = wpos(HM, hx + Math.cos(ang) * u, 0, hz - Math.sin(ang) * u); ccyl(pw.x, pw.z, 0.13, 0, 2.0, H.id + '_door'); }
      solid(H.id + '_door', wpos(HM, hx + Math.cos(ang) * 0.7, 0, hz - Math.sin(ang) * 0.7).x, wpos(HM, hx + Math.cos(ang) * 0.7, 0, hz - Math.sin(ang) * 0.7).z, 0.12);
      // muur-colliders: ketting van cilinders met een deuropening
      const rc = (ro * 0.985 + ri) / 2, cr = 0.25;
      const a0 = Math.asin(Math.min(0.95, (DOOR_W * rc / ro + cr + 0.02) / rc));
      const nC = Math.ceil((TAU - 2 * a0) * rc / 0.4);
      for (let k = 0; k <= nC; k++) {
        const a = a0 + (TAU - 2 * a0) * k / nC, p = wpos(HM, Math.sin(a) * rc, 0, Math.cos(a) * rc);
        ccyl(p.x, p.z, cr, -0.5, wh, H.id + '_wall');
      }
    } else {
      const prof = [[ro * 1.08, -0.5], [ro * 1.06, 0.22], [ro, 0.85], [ro * 0.985, wh * 0.55], [ro * 0.965, wh], [0.01, wh]];
      L(new THREE.LatheGeometry(prof.map(([x, y]) => V2(x, y)), seg), wallFn, 0);
      L(doorPanelGeo(false), doorColor(false), 0, mat4(0, 0, ro * 0.985, 0));
      L(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.74, 0.02, ro + 0.03), V(-0.74, 1.32, ro + 0.03), V(-0.52, 1.82, ro + 0.04), V(0, 2.04, ro + 0.04), V(0.52, 1.82, ro + 0.04), V(0.74, 1.32, ro + 0.03), V(0.74, 0.02, ro + 0.03)]), 30, 0.07, 5, false), woodB, 0.03);
      L(new THREE.SphereGeometry(0.05, 6, 4), 0xffd36a, 1.2, mat4(0.48, 0.82, ro + 0.06));
      const p = wpos(HM, 0, 0, 0);
      solid(H.id, p.x, p.z, ro);
      ccyl(p.x, p.z, ro * 1.03, -0.5, wh + CH, H.id);
    }
    if (H.open) {
      // half open deur met warm licht erachter (zwaaiende bewoner staat in de deur)
      const dw = 2 * Math.sqrt(Math.max(0.1, ri * ri - (ri - 0.7) ** 2));
      L(new THREE.PlaneGeometry(dw, 2.4).translate(0, 1.2, 0), (p, n, c) => { const k = smooth(1 - Math.abs(p.x) / (dw * 0.5)) * smooth(1 - p.y / 2.6); c.set(0x6a3a2a).lerp(C(0xffb35a), k); return 0.2 + 1.1 * k; }, 0, mat4(0, 0, ri - 0.7, 0));
      L(new THREE.CircleGeometry(ri, 16).rotateX(-Math.PI / 2), 0x6a4428, 0.12, mat4(0, 0.03, 0, 0));
      L(new THREE.CircleGeometry(ri + 0.05, 16).rotateX(Math.PI / 2), 0x4a3020, 0.05, mat4(0, wh - 0.02, 0, 0));
      const p = wpos(HM, 0, 0, ro - 0.2); ccyl(p.x, p.z, 0.8, 0, wh, H.id + '_doorway'); solid(H.id + '_doorway', p.x, p.z, 0.6);
      halo(wpos(HM, 0, 1.2, ro - 0.3), 0xffa64a, 2.6, 0.35);
    }
    // --- funderingsmos + stoep ---
    L(new THREE.TorusGeometry(ro * 1.07, 0.2, 4, 26, hasGap ? TAU - 2 * hg - 0.2 : TAU).rotateX(Math.PI / 2).rotateY(hasGap ? -Math.PI / 2 + hg + 0.1 : 0),
      (p, n, c) => { const h = hash2(Math.round(p.x * 4), Math.round(p.z * 4)); c.set(0x2f8a6a).lerp(C(0x3ff0d0), h > 0.85 ? 0.6 : 0); return h > 0.85 ? 0.8 : 0.08; }, 0, mat4(0, 0.03, 0, 0, V(1, 0.6, 1)));
    L(new THREE.CylinderGeometry(0.75, 0.82, 0.09, 10).scale(1, 1, 0.62), 0x7a72a8, 0.03, mat4(0, 0.045, ro + 0.55));
    // --- ramen ---
    const winA = H.tower ? [Math.PI * 0.5, -Math.PI * 0.5, Math.PI, Math.PI * 0.25, -Math.PI * 0.25] : ro < 2.9 ? [Math.PI * 0.55, -Math.PI * 0.55] : [Math.PI * 0.5, -Math.PI * 0.5, Math.PI * 0.95];
    const winRows = H.tower ? [1.25, 3.4] : [1.25];
    for (const wy of winRows) for (const a of winA) {
      if (H.tower && wy > 2 && Math.abs(a) < 1) continue;
      const rw = ro * 0.99 + 0.025, wm = mat4(Math.sin(a) * rw, wy, Math.cos(a) * rw, a);
      L(new THREE.CircleGeometry(0.36, 14), (p, n, c) => { const k = Math.hypot(p.x, p.y) / 0.36; c.set(0xffe2a0).lerp(C(0xff9a3a), k); return 1.5 - 0.6 * k; }, 0, wm);
      L(new THREE.TorusGeometry(0.38, 0.065, 5, 16), woodB, 0.03, wm);
      L(new THREE.BoxGeometry(0.74, 0.045, 0.05).translate(0, 0, 0.02), 0x4a2e1e, 0.02, wm);
      L(new THREE.BoxGeometry(0.045, 0.74, 0.05).translate(0, 0, 0.02), 0x4a2e1e, 0.02, wm);
      halo(wpos(HM, Math.sin(a) * (rw + 0.35), wy, Math.cos(a) * (rw + 0.35)), 0xffb24a, 2.0, 0.24);
      if (wy < 2) {
        // bloembak
        const bm = mat4(Math.sin(a) * (rw + 0.12), wy - 0.5, Math.cos(a) * (rw + 0.12), a);
        L(new THREE.BoxGeometry(0.78, 0.16, 0.22), woodA, 0.02, bm);
        for (let k = 0; k < 5; k++) {
          const fx = -0.3 + k * 0.15, fc = [0xff6ad5, 0xfff3a0, 0x5fd8ff, 0xc9a8ff, 0xff8a3a][(k + idx) % 5];
          L(new THREE.SphereGeometry(0.07, 5, 3).scale(1, 0.7, 1), 0x2f8a6a, 0.12, bm.clone().multiply(mat4(fx, 0.1, 0.02)));
          L(new THREE.OctahedronGeometry(0.05, 0), fc, 1.4, bm.clone().multiply(mat4(fx + 0.03, 0.17 + (k % 2) * 0.04, 0.04)));
        }
      }
      if (hasGap) {
        // binnenkant: nachtblauw raam
        const im = mat4(Math.sin(a) * (ri - 0.02), wy, Math.cos(a) * (ri - 0.02), a + Math.PI);
        L(new THREE.CircleGeometry(0.36, 14), (p, n, c) => { c.set(0x3a4aa8).lerp(C(0x8fa8ff), Math.max(0, p.y) / 0.36); return 0.55; }, 0, im, { cat: 'int' });
        L(new THREE.TorusGeometry(0.38, 0.06, 5, 16), woodB, 0.03, im, { cat: 'int' });
        L(new THREE.BoxGeometry(0.74, 0.045, 0.05), 0x4a2e1e, 0.02, im, { cat: 'int' });
      }
    }
    // --- paddenstoelhoed (dak) ---
    const tilt = mat4(0, wh - 0.18, 0, 0, 1, (hr() - 0.5) * 0.12, (hr() - 0.5) * 0.12);
    const capC = C(H.cap), capLight = capC.clone().lerp(C(0xffffff), 0.32), capDark = capC.clone().multiplyScalar(0.7);
    const cseg = Math.max(22, Math.round(CR * 5));
    const capPts = [[CR * 0.95, -0.32], [CR, -0.1], [CR * 0.96, CH * 0.25], [CR * 0.82, CH * 0.6], [CR * 0.58, CH * 0.86], [CR * 0.3, CH * 0.98], [0.0, CH]];
    L(new THREE.LatheGeometry(capPts.map(([x, y]) => V2(x, y)), cseg), (p, n, c) => {
      const k = clamp((p.y + 0.32) / (CH + 0.32), 0, 1), nz = vnoise(Math.atan2(p.x, p.z) * 3 + idx, k * 4);
      c.copy(capLight).lerp(capC, smooth(k * 2.2)).lerp(capDark, smooth((k - 0.7) * 3) * 0.5).multiplyScalar(0.9 + 0.2 * nz);
      return 0.1 + 0.28 * (1 - smooth(k * 3));
    }, 0, tilt);
    // onderkant met gloeiende lamellen
    L(new THREE.LatheGeometry([V2(ro * 0.96, 0.12), V2(CR * 0.62, -0.06), V2(CR * 0.955, -0.31)], cseg),
      (p, n, c) => { const a = Math.atan2(p.x, p.z), st = Math.round(a / (TAU / cseg)) % 2; c.set(st ? 0xf6d8ff : 0xd8b0ff); return st ? 0.55 : 0.32; }, 0, tilt);
    // stippen
    const nSp = Math.round(CR * 2.4);
    for (let i = 0; i < nSp; i++) {
      const th = 0.25 + hr() * 1.0, a = hr() * TAU;
      const nx = Math.sin(th) * Math.cos(a), nzz = Math.sin(th) * Math.sin(a), ny = Math.cos(th);
      const pnt = V(CR * 0.97 * nx, CH * ny * 0.97, CR * 0.97 * nzz);
      const nrm = V(nx / CR, ny / CH, nzz / CR).normalize();
      const rs = CR * (0.06 + hr() * 0.07);
      const dome = new THREE.SphereGeometry(rs, 7, 2, 0, TAU, 0, Math.PI / 2).scale(1, 0.35, 1);
      dome.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), nrm)); dome.translate(pnt.x, pnt.y, pnt.z);
      L(dome, 0xfff6ff, 0.42, tilt);
    }
    // schoorsteen + rook
    if (!H.open || true) {
      const ca = hr() * TAU, d = CR * 0.42, cx = Math.sin(ca) * d, cz = Math.cos(ca) * d, y0 = CH * 0.72, y1 = CH * 0.95 + 0.85;
      const cm = tilt.clone().multiply(mat4(cx, 0, cz, 0, 1, 0.08, -0.06));
      L(new THREE.CylinderGeometry(0.24, 0.28, y1 - y0, 7).translate(0, (y0 + y1) / 2, 0), (p, n, c) => { c.set(0x6a5a8a).multiplyScalar(0.8 + 0.4 * hash2(Math.round(p.y * 5), Math.round(Math.atan2(p.x, p.z) * 2))); return 0.02; }, 0, cm);
      L(new THREE.TorusGeometry(0.27, 0.06, 4, 10).rotateX(Math.PI / 2).translate(0, y1, 0), 0x4a3e6a, 0.02, cm);
      L(new THREE.CircleGeometry(0.22, 8).rotateX(-Math.PI / 2).translate(0, y1 - 0.02, 0), 0xff7a3a, 1.2, cm);
      smokeSrc.push({ p: wpos(cm, 0, y1 + 0.1, 0), acc: hr() });
    }
    // lantaarn bij de deur
    {
      const lx = DOOR_W + 0.55, lz = ro + 0.35, lm = mat4(lx, 0, lz, 0);
      L(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 5).translate(0, 0.75, 0), 0x3a2a4a, 0.02, lm);
      L(new THREE.BoxGeometry(0.06, 0.05, 0.32).translate(0, 1.48, -0.13), 0x3a2a4a, 0.02, lm);
      L(new THREE.CylinderGeometry(0.09, 0.07, 0.2, 6).translate(0, 1.32, -0.26), 0xffd36a, 1.8, lm);
      L(new THREE.ConeGeometry(0.13, 0.1, 6).translate(0, 1.47, -0.26), 0x2a2036, 0.02, lm);
      const p = wpos(HM, lx, 0, lz); solidCyl(H.id + '_lamp', p.x, p.z, 0.12, 1.55);
      halo(wpos(HM, lx, 1.32, lz - 0.26), 0xffc060, 1.5, 0.5);
    }
    // houtstapeltje / tonnetje naast het huis
    if (hr() < 0.7) {
      const a = (hr() < 0.5 ? 1 : -1) * (Math.PI * (0.28 + hr() * 0.1)), rr = ro + 0.5;
      const bm = mat4(Math.sin(a) * rr, 0, Math.cos(a) * rr, hr() * TAU);
      L(new THREE.CylinderGeometry(0.3, 0.26, 0.62, 9).translate(0, 0.31, 0), (p, n, c) => { c.copy(Math.abs(p.y - 0.15) < 0.03 || Math.abs(p.y - 0.47) < 0.03 ? iron : woodA); return 0.02; }, 0, bm);
      L(new THREE.CircleGeometry(0.29, 9).rotateX(-Math.PI / 2).translate(0, 0.625, 0), woodB, 0.02, bm);
      const p = wpos(HM, Math.sin(a) * rr, 0, Math.cos(a) * rr); solidCyl(H.id + '_barrel', p.x, p.z, 0.3, 0.62);
    }

    // --- interieur ---
    if (H.enter) buildInterior(H, HM, ri, wh, idx);
    return { HM, CR };
  }

  function buildInterior(H, HM, ri, wh, idx) {
    const sd = H.side || 1;
    const I = (geo, color, glow, lm, ds = false) => S.add(geo, color, glow, { m: lm ? HM.clone().multiply(lm) : HM, cat: 'int', ds });
    const W = (x, z) => wpos(HM, x * sd, 0, z);
    const plank = C(0xa8784e), plank2 = C(0x8a5e3a);
    // vloer + plafond + balken
    I(new THREE.CircleGeometry(ri + 0.02, 28).rotateX(-Math.PI / 2), (p, n, c) => { c.copy(Math.floor(p.x / 0.32 + 50) % 2 ? plank : plank2).multiplyScalar(0.85 + 0.25 * hash2(Math.floor(p.x / 0.32), Math.floor(p.z / 1.3))); return 0.03; }, 0, mat4(0, 0.03, 0));
    I(new THREE.CircleGeometry(ri + 0.06, 28).rotateX(Math.PI / 2), 0x6a4430, 0.05, mat4(0, wh - 0.02, 0));
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; I(new THREE.BoxGeometry(0.12, 0.12, ri).translate(0, 0, ri / 2), 0x4a2e1e, 0.02, mat4(0, wh - 0.1, 0, a)); }
    // vloerkleed
    I(new THREE.CircleGeometry(1.25, 24).rotateX(-Math.PI / 2), (p, n, c) => { const r = Math.hypot(p.x, p.z); c.set([0xc04a8a, 0xf0c060, 0x5a3aa8, 0x3ac0b0][Math.floor(r / 0.31) % 4]); return 0.06; }, 0, mat4(0, 0.045, 0.35));
    // haard achterin
    {
      const fz = -(ri - 0.38), fm = mat4(0, 0, fz, 0);
      const stone = (p, n, c) => { c.set(0x7a6e98).multiplyScalar(0.7 + 0.45 * hash2(Math.round(p.x * 5 + p.z * 3), Math.round(p.y * 6))); return 0.02; };
      I(new THREE.BoxGeometry(1.5, 0.1, 0.8).translate(0, 0.05, 0.1), stone, 0, fm);
      I(new THREE.BoxGeometry(0.3, 0.95, 0.6).translate(-0.6, 0.55, 0), stone, 0, fm);
      I(new THREE.BoxGeometry(0.3, 0.95, 0.6).translate(0.6, 0.55, 0), stone, 0, fm);
      I(new THREE.BoxGeometry(1.5, 0.3, 0.66).translate(0, 1.17, 0), stone, 0, fm);
      I(new THREE.BoxGeometry(1.0, wh - 1.3, 0.45).translate(0, 1.32 + (wh - 1.3) / 2, -0.05), stone, 0, fm);
      I(new THREE.BoxGeometry(0.95, 0.9, 0.1).translate(0, 0.55, -0.25), 0x2a1a20, 0.15, fm);
      I(new THREE.BoxGeometry(0.75, 0.1, 0.32).translate(0, 0.14, 0), (p, n, c) => { c.set(0xff6a1a).lerp(C(0xffd060), hash2(Math.round(p.x * 20), 1)); return 2.2; }, 0, fm);
      for (const s of [-1, 1]) I(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5).rotateZ(Math.PI / 2 + s * 0.25).translate(0, 0.24, 0.02 * s), 0x5a3a22, 0.25, fm);
      I(new THREE.BoxGeometry(1.7, 0.08, 0.3).translate(0, 1.36, 0.12), woodB, 0.02, fm);   // schoorsteenmantel
      for (let k = 0; k < 3; k++) I(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 6).translate(-0.55 + k * 0.5, 1.47, 0.14), [0x5fd8ff, 0xff6ad5, 0xfff3a0][k], 1.2, fm);
      const p = W(0, fz + 0.05); solidCyl(H.id + '_hearth', p.x, p.z, 0.72, wh);
      hearths.push({ p: wpos(HM, 0, 0.22, fz + 0.06), house: H.id, acc: 0 });
    }
    // bed
    {
      const bx = -(ri - 0.75) * sd, bz = -0.35, bm = mat4(bx, 0, bz, 0);
      I(new THREE.BoxGeometry(0.95, 0.22, 1.6).translate(0, 0.19, 0), woodA, 0.02, bm);
      for (const lx of [-0.42, 0.42]) for (const lz of [-0.74, 0.74]) I(new THREE.BoxGeometry(0.09, 0.1, 0.09).translate(lx, 0.05, lz), woodB, 0.02, bm);
      I(new THREE.BoxGeometry(0.88, 0.1, 1.5).translate(0, 0.34, 0.02), (p, n, c) => { c.set((Math.floor(p.x * 3.4 + 9) + Math.floor(p.z * 3.4 + 9)) % 2 ? 0xd85a9a : 0x6a5ad8); if (p.z < -0.45) c.set(0xf0e8ff); return 0.05; }, 0, bm);
      I(new THREE.SphereGeometry(0.3, 8, 5).scale(1.1, 0.35, 0.6), 0xfaf4ff, 0.08, mat4(bx, 0.44, bz - 0.55));
      I(new THREE.BoxGeometry(1.02, 0.75, 0.08).translate(0, 0.375, -0.82), woodB, 0.02, bm);
      I(new THREE.CylinderGeometry(0.51, 0.51, 0.08, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 0.75, -0.82), woodB, 0.02, bm);
      I(new THREE.BoxGeometry(1.0, 0.45, 0.07).translate(0, 0.225, 0.8), woodB, 0.02, bm);
      const p0 = W(-(ri - 0.75), bz - 0.4), p1 = W(-(ri - 0.75), bz + 0.4);
      solid(H.id + '_bed', (p0.x + p1.x) / 2, (p0.z + p1.z) / 2, 0.45);
      ccyl(p0.x, p0.z, 0.5, 0, 0.42, H.id + '_bed'); ccyl(p1.x, p1.z, 0.5, 0, 0.42, H.id + '_bed');
    }
    // tafel + krukjes
    {
      const tx = 0.95 * sd, tz = 0.15;
      I(new THREE.CylinderGeometry(0.15, 0.22, 0.56, 8).translate(0, 0.28, 0), 0xe6dcff, 0.06, mat4(tx, 0, tz));
      I(new THREE.CylinderGeometry(0.55, 0.5, 0.08, 14).translate(0, 0.6, 0), woodA, 0.03, mat4(tx, 0, tz));
      I(new THREE.CylinderGeometry(0.05, 0.04, 0.09, 7).translate(0.2, 0.685, 0.1), 0xf0e0c8, 0.05, mat4(tx, 0, tz));
      I(new THREE.CylinderGeometry(0.12, 0.07, 0.07, 9).translate(-0.12, 0.675, -0.08), woodB, 0.02, mat4(tx, 0, tz));
      for (let k = 0; k < 6; k++) I(new THREE.OctahedronGeometry(0.035, 0), [0xff6ad5, 0xc9a8ff, 0x5fd8ff][k % 3], 1.6, mat4(tx - 0.12 + Math.cos(k) * 0.05, 0.72, tz - 0.08 + Math.sin(k) * 0.05));
      I(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 6).translate(0, 0.71, 0.25), 0xfff8e8, 0.4, mat4(tx, 0, tz));
      I(new THREE.OctahedronGeometry(0.04, 0).scale(1, 1.6, 1).translate(0, 0.82, 0.25), 0xffd060, 2.5, mat4(tx, 0, tz));
      halo(wpos(HM, tx, 0.82, tz + 0.25), 0xffb050, 0.9, 0.6);
      const p = W(0.95, tz); solidCyl(H.id + '_table', p.x, p.z, 0.56, 0.64);
      for (const [ox, oz] of [[0.78, 0.15], [-0.25, 0.78]]) {
        const sx = tx + ox * sd, sz = tz + oz;
        I(new THREE.CylinderGeometry(0.09, 0.12, 0.26, 7).translate(0, 0.13, 0), 0xe6dcff, 0.05, mat4(sx, 0, sz));
        I(new THREE.SphereGeometry(0.22, 9, 3, 0, TAU, 0, Math.PI / 2).scale(1, 0.4, 1).translate(0, 0.25, 0), H.cap, 0.15, mat4(sx, 0, sz));
        const ps = wpos(HM, sx, 0, sz); solidCyl(H.id + '_stool', ps.x, ps.z, 0.22, 0.33);
      }
    }
    // kast met potjes
    {
      const a = sd > 0 ? -2.15 : 2.15, rr = ri - 0.32, kx = Math.sin(a) * rr, kz = Math.cos(a) * rr, km = mat4(kx, 0, kz, a + Math.PI);
      I(new THREE.BoxGeometry(0.06, 1.5, 0.32).translate(-0.52, 0.75, 0), woodB, 0.02, km);
      I(new THREE.BoxGeometry(0.06, 1.5, 0.32).translate(0.52, 0.75, 0), woodB, 0.02, km);
      I(new THREE.BoxGeometry(1.1, 1.5, 0.04).translate(0, 0.75, -0.15), woodB, 0.02, km);
      for (let k = 0; k < 4; k++) I(new THREE.BoxGeometry(1.04, 0.05, 0.3).translate(0, 0.08 + k * 0.45, 0), woodA, 0.02, km);
      for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) {
        const jc = [0x3ff0d0, 0xff6ad5, 0xfff3a0, 0xb07aff][(j + k + idx) % 4];
        const jy = 0.1 + k * 0.45, jx = -0.36 + j * 0.24;
        if ((j + k) % 3 === 2) { I(new THREE.BoxGeometry(0.07, 0.26, 0.2).translate(jx, jy + 0.13, 0), [0xc04a4a, 0x4a7ac0, 0x4ac07a][j % 3], 0.05, km); continue; }
        I(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 7).translate(jx, jy + 0.1, 0), jc, 0.9, km);
        I(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 7).translate(jx, jy + 0.22, 0), 0x8a5a36, 0.02, km);
      }
      const p = W(Math.sin(a) * rr, kz); const pp = wpos(HM, kx, 0, kz); solidCyl(H.id + '_shelf', pp.x, pp.z, 0.5, 1.55);
      void p;
    }
    // kist bij de deur + plantje
    {
      const a = sd > 0 ? -0.75 : 0.75, rr = ri - 0.45, cx = Math.sin(a) * rr, cz = Math.cos(a) * rr;
      I(new THREE.BoxGeometry(0.7, 0.4, 0.42).translate(0, 0.2, 0), (p, n, c) => { c.copy(Math.abs(p.x) > 0.3 || Math.abs(p.y - 0.36) < 0.03 ? iron : woodA); return 0.02; }, 0, mat4(cx, 0, cz, a + Math.PI));
      const p = wpos(HM, cx, 0, cz); solidCyl(H.id + '_chest', p.x, p.z, 0.36, 0.42);
      const b = -a * 1.0, r2 = ri - 0.4, px = Math.sin(b) * r2, pz = Math.cos(b) * r2;
      I(new THREE.CylinderGeometry(0.18, 0.13, 0.3, 8).translate(0, 0.15, 0), 0xb85a3a, 0.03, mat4(px, 0, pz));
      for (let k = 0; k < 6; k++) I(new THREE.ConeGeometry(0.06, 0.55, 4).translate(0, 0.27, 0).rotateX(0.35).rotateY(k * 1.05), (pp, n, c) => { c.set(0x2f8a6a).lerp(C(0x7ff0c0), pp.y / 0.55); return 0.15 + pp.y * 0.9; }, 0, mat4(px, 0.28, pz));
      const q = wpos(HM, px, 0, pz); solidCyl(H.id + '_plant', q.x, q.z, 0.2, 0.7);
    }
    // hanglamp
    {
      const ly = wh - 0.95;
      I(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4).translate(0, ly + 0.55, 0), 0x2a2030, 0.02, mat4(0, 0, 0.1));
      I(new THREE.SphereGeometry(0.17, 10, 7), 0xffb060, 0.95, mat4(0, ly, 0.1));
      I(new THREE.TorusGeometry(0.18, 0.015, 4, 12), 0x3a2a3a, 0.02, mat4(0, ly, 0.1));
      I(new THREE.ConeGeometry(0.22, 0.14, 8, 1, false).translate(0, ly + 0.2, 0), 0x4a3050, 0.05, mat4(0, 0, 0.1));
      const lp = wpos(HM, 0, ly, 0.1);
      halo(lp, 0xffc070, 2.4, 0.55);
      lampSpots.push({ p: lp, house: H.id });
    }
    // schilderijtje: Snuf en Pip (kleurvlakjes)
    {
      const a = sd > 0 ? -1.2 : 1.2, rr = ri - 0.04, pm = mat4(Math.sin(a) * rr, 1.55, Math.cos(a) * rr, a + Math.PI);
      I(new THREE.BoxGeometry(0.62, 0.48, 0.04), woodB, 0.02, pm);
      I(new THREE.PlaneGeometry(0.52, 0.38).translate(0, 0, 0.025), (p, n, c) => { const d1 = Math.hypot(p.x + 0.1, p.y + 0.02), d2 = Math.hypot(p.x - 0.12, p.y + 0.04); c.set(0x2a3a8a); if (p.y > 0.06) c.set(0x3a2a7a); if (d1 < 0.09) c.set(0x7a4cff); if (d2 < 0.08) c.set(0xf08a1c); return 0.25; }, 0, pm);
    }
    // interieur-AABB voor de camera
    const ctr = wpos(HM, 0, 0, 0);
    interiors.push({ min: V(ctr.x - ri, 0, ctr.z - ri), max: V(ctr.x + ri, wh, ctr.z + ri), id: H.id, center: ctr.clone(), radius: ri,
      door: wpos(HM, 0, 0, H.r + 0.4) });
  }

  const houseInfo = HOUSES.map((H, i) => buildHouse(H, i));

  // =========================================================================
  // Dorpsplein: kristal-kampvuur, boomstambankjes, put, marktkraam, lantaarns, bordjes
  // =========================================================================
  const stoneFn = (base = 0x6a6298) => (p, n, c) => { c.set(base).multiplyScalar(0.72 + 0.4 * hash2(Math.round(p.x * 6 + p.z * 2), Math.round(p.y * 7 + p.z * 5))); return n.y > 0.6 ? 0.04 : 0.015; };
  // plein: kasseien-schijf met stoeprand
  {
    const pr = 12.9, pg = new THREE.CircleGeometry(pr, 56).rotateX(-Math.PI / 2);
    const uv = pg.attributes.uv, P = pg.attributes.position;
    const col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i); uv.setXY(i, x / 1.5, z / 1.5);
      const r = Math.hypot(x, z) / pr, k = 0.36 + 0.2 * vnoise(x * 0.35 + 3, z * 0.35) + 0.12 * smooth((0.45 - r) / 0.45);
      col[i * 3] = k * 0.92; col[i * 3 + 1] = k * 0.86; col[i * 3 + 2] = k;
    }
    pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ptex = makeCobbleTexture();
    const pm = new THREE.MeshStandardMaterial({ map: ptex, vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const plaza = new THREE.Mesh(pg, pm); plaza.position.set(SQ.x, 0.018, SQ.z); plaza.receiveShadow = true; plaza.name = 'village_plaza';
    root.add(plaza); disposables.push(pg, pm, ptex);
    for (let k = 0; k < 64; k++) {
      const a = k / 64 * TAU, x = SQ.x + Math.sin(a) * (pr + 0.15), z = SQ.z + Math.cos(a) * (pr + 0.15);
      S.add(new THREE.BoxGeometry(1.15, 0.06, 0.26), (p, n, c) => { c.set(0x524a80).multiplyScalar(0.8 + 0.3 * hash2(k, 2)); return 0.015; }, 0, { m: mat4(x, 0.03, z, a) });
    }
  }
  // gloeiende tegelring rond het vuur
  for (let k = 0; k < 28; k++) {
    const a = k / 28 * TAU, r = 4.6, x = SQ.x + Math.sin(a) * r, z = SQ.z + Math.cos(a) * r;
    S.add(new THREE.CylinderGeometry(0.42, 0.45, 0.05, 6), (p, n, c) => { c.set(k % 2 ? 0x6a5ab8 : 0x5a4aa0); return n.y > 0.5 ? 0.12 : 0.02; }, 0, { m: mat4(x, 0.03, z, a), cat: 'flat' });
    if (k % 2 === 0) S.add(new THREE.CircleGeometry(0.16, 6).rotateX(-Math.PI / 2), 0x3ff0d0, 1.4, { m: mat4(x, 0.06, z, a), cat: 'flat' });
  }
  // kampvuur: stenenkring + kristallen
  {
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU, x = SQ.x + Math.sin(a) * 1.55, z = SQ.z + Math.cos(a) * 1.55;
      S.add(new THREE.DodecahedronGeometry(0.34, 0).scale(1, 0.62, 0.9), stoneFn(0x5a5290), 0, { m: mat4(x, 0.15, z, a + R(-0.3, 0.3)) });
    }
    S.add(new THREE.CylinderGeometry(1.35, 1.4, 0.06, 16), (p, n, c) => { c.set(0x2a1a3a).lerp(C(0xff7a3a), smooth(1 - Math.hypot(p.x, p.z) / 1.2) * 0.6); return 0.4; }, 0, { m: mat4(SQ.x, 0.03, SQ.z) });
    envToStatic(safeEnv(() => env.createCrystal({ size: 2.2, color: 0x5fd8ff, seed: 11 })), mat4(SQ.x, 0.05, SQ.z, 0.3), 0.5);
    envToStatic(safeEnv(() => env.createCrystal({ size: 1.2, color: 0xff6ad5, seed: 12 })), mat4(SQ.x + 0.55, 0.05, SQ.z - 0.35, 1.4), 0.5);
    envToStatic(safeEnv(() => env.createCrystal({ size: 1.0, color: 0xc9a8ff, seed: 13 })), mat4(SQ.x - 0.6, 0.05, SQ.z + 0.25, 3.0), 0.5);
    solidCyl('campfire', SQ.x, SQ.z, 1.85, 1.1);
    halo(V(SQ.x, 1.4, SQ.z), 0x7fe8ff, 7, 0.35);
    halo(V(SQ.x, 0.6, SQ.z), 0xffb070, 4, 0.4);
  }
  // boomstambankjes rond het vuur (open naar het zuiden, waar het intro-gesprek is)
  for (const a of [0.75, 2.0, -0.75, -2.0]) {
    const r = 3.35, x = SQ.x + Math.sin(a) * r, z = SQ.z + Math.cos(a) * r, yaw = a + Math.PI / 2;
    S.add(new THREE.CylinderGeometry(0.24, 0.26, 2.2, 9).rotateZ(Math.PI / 2), (p, n, c) => { c.set(0x6a4a3a).multiplyScalar(0.8 + 0.3 * hash2(Math.round(p.x * 4), Math.round(Math.atan2(p.y, p.z) * 3))); if (n.y > 0.75) c.lerp(C(0x2f8a6a), 0.6); return 0.03; }, 0, { m: mat4(x, 0.25, z, yaw) });
    for (const s of [-1, 1]) S.add(new THREE.CircleGeometry(0.24, 9).rotateY(s * Math.PI / 2).translate(s * 1.1, 0, 0), (p, n, c) => { const r = Math.hypot(p.y, p.z); c.set(0xd8b088).lerp(C(0x8a5a3a), Math.floor(r * 18) % 2 ? 0.5 : 0); return 0.15; }, 0, { m: mat4(x, 0.25, z, yaw) });
    rectCollider('bench', x, z, 2.2, 0.5, yaw, 0.45);
  }
  // put met dakje
  {
    const wm = mat4(WELL.x, 0, WELL.z, 0.4);
    S.add(new THREE.CylinderGeometry(1.0, 1.08, 0.75, 16, 1, true).translate(0, 0.375, 0), stoneFn(0x7a70a8), 0, { m: wm });
    S.add(new THREE.CylinderGeometry(0.9, 0.9, 0.7, 16, 1, true).scale(-1, 1, 1).translate(0, 0.4, 0), stoneFn(0x4a4278), 0, { m: wm });
    S.add(new THREE.TorusGeometry(1.0, 0.13, 5, 18).rotateX(Math.PI / 2).translate(0, 0.76, 0), stoneFn(0x8a80b8), 0, { m: wm });
    S.add(new THREE.CircleGeometry(0.95, 16).rotateX(-Math.PI / 2).translate(0, 0.45, 0), (p, n, c) => { c.set(0x1a6a8a).lerp(C(0x5ff0ff), smooth(1 - Math.hypot(p.x, p.z))); return 1.1; }, 0, { m: wm });
    for (const s of [-1, 1]) S.add(new THREE.CylinderGeometry(0.07, 0.08, 1.9, 6).translate(s * 0.95, 0.95, 0), woodB, 0.02, { m: wm });
    S.add(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 6).rotateZ(Math.PI / 2).translate(0, 1.6, 0), woodA, 0.02, { m: wm });
    S.add(new THREE.LatheGeometry([V2(1.6, -0.12), V2(1.55, 0.12), V2(1.1, 0.5), V2(0.5, 0.72), V2(0, 0.76)], 18).translate(0, 1.85, 0), (p, n, c) => { c.set(0xff5fb8).lerp(C(0xffd0ee), smooth(1 - (p.y - 1.75) * 1.5)); return 0.18; }, 0, { m: wm });
    S.add(new THREE.LatheGeometry([V2(0.2, 1.93), V2(1.5, 1.74)], 18), 0xffd8f0, 0.5, { m: wm });
    S.add(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 3).translate(0.2, 1.22, 0), 0xd8c8a8, 0.02, { m: wm });
    S.add(new THREE.CylinderGeometry(0.15, 0.12, 0.2, 8).translate(0.2, 0.78, 0), woodA, 0.02, { m: wm });
    solidCyl('well', WELL.x, WELL.z, 1.15, 2.6);
    halo(V(WELL.x, 0.6, WELL.z), 0x5ff0ff, 2.4, 0.4);
  }
  // marktkraam (bakker): toonbank, gestreepte luifel, kratjes met gloeibessen, broodjes
  {
    const cx = (STALL.x0 + STALL.x1) / 2, cz = (STALL.z0 + STALL.z1) / 2, sm = mat4(cx, 0, cz, -Math.PI / 2);   // voorkant kijkt naar −X (plein)
    S.add(new THREE.BoxGeometry(3.0, 0.8, 0.9).translate(0, 0.4, 0), (p, n, c) => { c.copy(Math.floor((p.x + 3) / 0.3) % 2 ? woodA : woodB); if (p.y > 0.74) c.set(0xc89a6a); return 0.02; }, 0, { m: sm });
    for (const sx of [-1.45, 1.45]) for (const sz of [-0.4, 0.4]) S.add(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 5).translate(sx, 1.0, sz), woodB, 0.02, { m: sm });
    S.add(new THREE.CylinderGeometry(0.75, 0.75, 3.2, 12, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0, 2.0, 0),
      (p, n, c) => { c.set(Math.floor((p.z + 2) / 0.25) % 2 ? 0xff5fb8 : 0xfff0f6); return 0.2; }, 0, { m: sm, ds: true });
    for (let k = 0; k < 9; k++) S.add(new THREE.ConeGeometry(0.1, 0.18, 4).rotateX(Math.PI).translate(-1.5 + k * 0.37, 1.95, 0.78), k % 2 ? 0xff5fb8 : 0xfff0f6, 0.15, { m: sm });
    for (let k = 0; k < 5; k++) S.add(new THREE.SphereGeometry(0.13, 8, 5).scale(1.4, 0.75, 1), 0xd89a50, 0.08, { m: sm.clone().multiply(mat4(-1.1 + k * 0.32, 0.86, 0.12 + (k % 2) * 0.12, k)) });
    for (const [bx, col] of [[0.55, 0xff6ad5], [1.05, 0x5fd8ff]]) {
      S.add(new THREE.BoxGeometry(0.42, 0.2, 0.34).translate(bx, 0.9, 0.05), woodA, 0.02, { m: sm });
      for (let k = 0; k < 10; k++) S.add(new THREE.OctahedronGeometry(0.045, 0), col, 1.8, { m: sm.clone().multiply(mat4(bx - 0.14 + (k % 4) * 0.09, 1.02, -0.06 + Math.floor(k / 4) * 0.1)) });
    }
    for (const [ox, oz] of [[-1.9, 0.6], [-1.7, -0.2], [1.95, 0.4]]) {
      S.add(new THREE.BoxGeometry(0.55, 0.45, 0.55).translate(0, 0.225, 0), (p, n, c) => { c.copy(Math.abs(p.y - 0.225) < 0.03 ? woodB : woodA); return 0.02; }, 0, { m: sm.clone().multiply(mat4(ox, 0, oz, 0.3)) });
      for (let k = 0; k < 6; k++) S.add(new THREE.OctahedronGeometry(0.05, 0), [0xfff3a0, 0xc9a8ff, 0xff6ad5][k % 3], 1.6, { m: sm.clone().multiply(mat4(ox - 0.15 + (k % 3) * 0.15, 0.48, oz - 0.1 + Math.floor(k / 3) * 0.2)) });
      const p = wpos(sm, ox, 0, oz); solidCyl('crate', p.x, p.z, 0.36, 0.46);
    }
    for (const sx of [-1.4, 1.4]) { S.add(new THREE.SphereGeometry(0.1, 7, 5), 0xffd070, 2.2, { m: sm.clone().multiply(mat4(sx, 1.62, 0.62)) }); halo(wpos(sm, sx, 1.62, 0.62), 0xffc060, 1.4, 0.55); }
    solid('stall', cx, cz, 0.5);
    cbox(STALL.x0, 0, STALL.z0, STALL.x1, 2.6, STALL.z1, 'stall');
  }
  // lantaarnpalen
  const LANTERNS = [[SQ.x + 9.9, SQ.z + 3.6], [SQ.x - 9.9, SQ.z + 3.6], [0, 23.4]];
  for (let z = 30; z <= 66; z += 9) { LANTERNS.push([-2.4, z]); if (z + 4.5 < 68) LANTERNS.push([2.0, z + 4.5]); }
  LANTERNS.push([-14, 17.6], [14.5, 17.5], [-24, 19.2], [22, 18.8], [-12, 42.2], [20, 58.2], [-20, 59.8], [-14, 78.2], [12, 79.6], [-14, 0.8], [14, 0.8]);
  LANTERNS.forEach(([x, z], i) => {
    const y = groundH(x, z), lm = mat4(x, y, z, hash2(i, 9) * TAU), cyan = i % 3 === 2;
    S.add(new THREE.CylinderGeometry(0.06, 0.09, 1.95, 6).translate(0, 0.975, 0), 0x3a2a4a, 0.02, { m: lm });
    S.add(new THREE.TorusGeometry(0.22, 0.03, 4, 10, Math.PI).translate(0.22, 1.95, 0), 0x3a2a4a, 0.02, { m: lm });
    S.add(new THREE.CylinderGeometry(0.12, 0.09, 0.26, 6).translate(0.44, 1.78, 0), cyan ? 0x9ff6ff : 0xffd06a, 2.0, { m: lm });
    S.add(new THREE.ConeGeometry(0.17, 0.12, 6).translate(0.44, 1.97, 0), 0x2a2036, 0.02, { m: lm });
    S.add(new THREE.DodecahedronGeometry(0.2, 0).scale(1, 0.5, 1).translate(0, 0.06, 0), stoneFn(), 0, { m: lm });
    solidCyl('lantern', x, z, 0.14, 2.0);
    halo(wpos(lm, 0.44, 1.78, 0), cyan ? 0x7fe8ff : 0xffc060, 1.3, 0.45);
  });
  // wegwijzer + welkomstbord (tekst-atlas)
  const signGeos = [];
  const signTex = makeSignAtlas();
  function signBoard(kind, w, h, m, backKind = kind === 'welcome' ? 'welcome' : null, pointer = kind !== 'welcome') {
    for (const back of backKind ? [false, true] : [false]) {
      const [u0, v0, u1, v1] = SIGN_UV[back ? backKind : kind];
      const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv;
      // (achterkant: het vlak is 180° gedraaid, dus u hoeft niet gespiegeld te worden — tekst leest van beide kanten goed)
      for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, u * (u1 - u0) + u0, 1 - ((1 - v) * (v1 - v0) + v0)); }
      g.translate(0, 0, 0.045); if (back) g.rotateY(Math.PI);
      g.applyMatrix4(m); signGeos.push(g);
    }
    S.add(new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.08), woodB, 0.02, { m });
    if (pointer) S.add(new THREE.ConeGeometry(h * 0.62, 0.3, 3).rotateZ(-Math.PI / 2).scale(1, 1, 0.25).translate(w / 2 + 0.14, 0, 0), woodB, 0.02, { m });
  }
  {
    // welkomstbord aan de zuidrand
    const wx = 10.5, wz = -3.2, wm = mat4(wx, 0, wz, Math.PI - 0.35);
    for (const s of [-1, 1]) S.add(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 6).translate(s * 1.35, 1.3, 0), woodB, 0.02, { m: wm });
    signBoard('welcome', 2.6, 0.65, wm.clone().multiply(mat4(0, 2.05, 0)));
    S.add(new THREE.SphereGeometry(0.7, 12, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, 2.42, 0), (p, n, c) => { c.set(0xe0323f).lerp(C(0xffffff), hash2(Math.round(p.x * 6), Math.round(p.z * 6)) > 0.8 ? 0.9 : 0); return 0.2; }, 0, { m: wm.clone().multiply(mat4(-1.35, 0, 0)) });
    S.add(new THREE.SphereGeometry(0.55, 12, 4, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, 2.42, 0), 0x8a4cff, 0.25, { m: wm.clone().multiply(mat4(1.35, 0, 0)) });
    rectCollider('welcomeSign', wx, wz, 3.0, 0.3, Math.PI - 0.35, 2.6);
    // wegwijzer
    const sx = -9.6, sz = -2.4, sm = mat4(sx, 0, sz, 0);
    S.add(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 6).translate(0, 1.25, 0), woodB, 0.02, { m: sm });
    signBoard('boom', 1.25, 0.32, mat4(sx, 2.1, sz, -Math.PI / 2).multiply(mat4(0.55, 0, 0)));   // wijst naar −Z (de route)
    signBoard('plein', 1.25, 0.32, mat4(sx, 1.72, sz, -1.01).multiply(mat4(0.55, 0, 0)));
    signBoard('vijver', 1.25, 0.32, mat4(sx, 1.34, sz, -1.865).multiply(mat4(0.55, 0, 0)));
    solidCyl('signpost', sx, sz, 0.15, 2.5);
    // bakkerij-bordje bij H4
    const H4 = HOUSES[3], bx = H4.x + Math.sin(H4.door + 0.5) * (H4.r + 1.0), bz = H4.z + Math.cos(H4.door + 0.5) * (H4.r + 1.0);
    S.add(new THREE.CylinderGeometry(0.07, 0.09, 1.9, 6).translate(0, 0.95, 0), woodB, 0.02, { m: mat4(bx, 0, bz, 0) });
    signBoard('bakkerij', 1.1, 0.3, mat4(bx, 1.6, bz, H4.door));
    solidCyl('bakerySign', bx, bz, 0.12, 1.9);
  }
  // =========================================================================
  // Dorpsuitgang: twee stevige paddenstoel-poortpalen met een warm lantaarntje, vlaggetjes-slingers met
  // lampjes langs het hekje, en een gekasseid laantje met stoeprandjes dat bij de uitgang uiteenvalt in grind.
  // (De grote bospoort-boog staat verderop in world.js, waar de reuzenvogels er hoog overheen
  // vliegt; hier blijft alles < 3.1 m.) Botsvormen ≥ 8 m van het intro-punt.
  // =========================================================================
  {
    const GZ = GATE.z, SX = GATE.stemX;
    const stemFn = (p, n, c) => {
      const a = Math.atan2(n.x, n.z), fib = 0.5 + 0.5 * Math.sin(a * 11 + p.y * 1.3);
      c.set(0xf4ecff).lerp(C(0xcfc0ea), 0.25 * fib + 0.2 * vnoise(p.x * 2.2 + p.y * 0.6, p.z * 2.2 + p.y * 1.4));
      c.lerp(C(0x3a9aa0), 0.55 * smooth((0.5 - p.y) / 0.5) * (0.6 + 0.4 * vnoise(p.x * 3, p.z * 3)));
      return 0.05 + 0.05 * smooth((p.y - 1.2) / 1.2);
    };
    const capCol = [0xe0323f, 0x8a4cff];
    [-1, 1].forEach((sd, i) => {
      const x0 = sd * SX, top = V(x0 - sd * 0.12, 2.3, GZ);
      const { g } = taperTube([V(x0, -0.15, GZ), V(x0 + sd * 0.05, 1.0, GZ + 0.03), top], (t) => 0.32 + 0.12 * (1 - t) + 0.12 * smooth((0.15 - t) / 0.15), 10, 12);
      S.add(g, stemFn);
      for (let k = 0; k < 4; k++) S.add(new THREE.ConeGeometry(0.15, 0.75, 6).rotateZ(Math.PI / 2 + 0.4).translate(-0.38, 0.06, 0), stemFn, 0, { m: mat4(x0, 0, GZ, k / 4 * TAU + i + Math.PI) });
      S.add(new THREE.CylinderGeometry(0.4, 0.5, 0.2, 12, 1, true).translate(0, 1.55, 0), (p, n, c) => { c.set(0xfff3fa); return 0.1; }, 0, { m: mat4(x0 - sd * 0.06, 0, GZ), ds: true });
      // hoedje met stippen (rood links, violet rechts — net als het welkomstbord)
      const R0 = 1.05, cm = mat4(top.x, 2.36, GZ, i * 0.9, 1, 0, sd * 0.1), col = C(capCol[i]), colLo = col.clone().multiplyScalar(0.6);
      S.add(new THREE.SphereGeometry(R0, 16, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.58, 1), (p, n, c) => { c.copy(colLo).lerp(col, smooth(p.y / 0.2)); return 0.2; }, 0, { m: cm });
      S.add(new THREE.CircleGeometry(R0 * 0.98, 16).rotateX(Math.PI / 2), (p, n, c) => { const a = Math.atan2(p.x, p.z); c.set(0xffd6ec).lerp(C(0xc07ab0), (Math.sin(a * 24) * 0.5 + 0.5) * 0.5); return 0.4; }, 0, { m: cm });
      const sr = mulberry(77 + i);
      for (let k = 0; k < 7; k++) {
        const th = sr() * TAU, ph = 0.2 + sr() * 1.1, sz = 0.11 + sr() * 0.08;
        const nrm = V(Math.sin(ph) * Math.cos(th) / R0, Math.cos(ph) / (0.58 * R0), Math.sin(ph) * Math.sin(th) / R0).normalize();
        S.add(new THREE.SphereGeometry(1, 7, 3), (p, n, c) => { c.set(0xfff6fb); return 0.3; }, 0,
          { m: cm.clone().multiply(new THREE.Matrix4().compose(V(R0 * Math.sin(ph) * Math.cos(th), 0.58 * R0 * Math.cos(ph), R0 * Math.sin(ph) * Math.sin(th)), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), nrm), V(sz, sz * 0.3, sz))) });
      }
      // warm lantaarntje aan een haakje, naar het laantje toe
      const lx = x0 - sd * 0.62, ly = 1.62;
      S.add(new THREE.CylinderGeometry(0.012, 0.012, 0.58, 3).translate(0, 2.08, 0), 0x2a2036, 0.02, { m: mat4(lx, 0, GZ) });
      S.add(new THREE.CylinderGeometry(0.12, 0.09, 0.27, 6).translate(0, ly, 0), 0xffd06a, 2.0, { m: mat4(lx, 0, GZ) });
      S.add(new THREE.ConeGeometry(0.17, 0.12, 6).translate(0, ly + 0.19, 0), 0x2a2036, 0.02, { m: mat4(lx, 0, GZ) });
      S.add(new THREE.ConeGeometry(0.09, 0.07, 6).rotateX(Math.PI).translate(0, ly - 0.17, 0), 0x2a2036, 0.02, { m: mat4(lx, 0, GZ) });
      halo(V(lx, ly, GZ), 0xffc060, 2.0, 0.6);
      halo(V(x0, 0.4, GZ), 0xffb070, 3.2, 0.12, false);
      // gloeiende baby-paddenstoeltjes aan de voet
      for (let k = 0; k < 3; k++) {
        const a = sd * Math.PI / 2 + (k - 1) * 0.9, rr = 0.75 + (k % 2) * 0.25, x = x0 + Math.sin(a) * rr, z = GZ + Math.cos(a) * rr;
        const h = 0.14 + (k % 3) * 0.07, cc = [0xffb060, 0xff8ad0, 0xffd06a][k];
        S.add(new THREE.CylinderGeometry(0.03, 0.045, h, 5).translate(0, h / 2, 0), 0xf2e8ff, 0.2, { m: mat4(x, 0, z) });
        S.add(new THREE.SphereGeometry(0.08 + k * 0.02, 8, 3, 0, TAU, 0, Math.PI / 2).scale(1, 0.65, 1).translate(0, h, 0), cc, 1.4, { m: mat4(x, 0, z) });
        halo(V(x, h + 0.06, z), cc, 0.8, 0.5);
      }
      solidCyl('gatePost', x0, GZ, 0.5, 2.6);
    });
    // vlaggetjes-slingers met lampjes: van de poortpalen langs het hekje
    const FLAG = [0xff4fb8, 0x3ff0d0, 0xffc23a, 0x8a5cff, 0xff7a3a, 0x5fd8ff];
    const garland = (a, b, sag, nFlags, phase = 0) => {
      const pts = []; for (let k = 0; k <= 16; k++) { const t = k / 16; pts.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0))); }
      const cv = new THREE.CatmullRomCurve3(pts);
      S.add(new THREE.TubeGeometry(cv, 20, 0.013, 3, false), 0xe8dcc8, 0.05);
      for (let k = 0; k < nFlags; k++) {
        const t = (k + 0.5) / nFlags, p = cv.getPointAt(t), tg = cv.getTangentAt(t), yaw = Math.atan2(tg.x, tg.z) + Math.PI / 2;
        const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.13, 0, 0, 0.13, 0, -0.3, 0], 3)); fg.computeVertexNormals();
        S.add(fg, FLAG[(k + phase) % FLAG.length], 0.28, { m: mat4(p.x, p.y - 0.01, p.z, yaw, 1, 0, 0.06 * Math.sin(k * 1.7)), ds: true });
        if (k % 2 === 1) {
          const bc = [0xfff0b0, 0xffc8f0, 0xffd890][(k >> 1) % 3];
          S.add(new THREE.SphereGeometry(0.045, 6, 4), bc, 2.4, { m: mat4(p.x, p.y - 0.05, p.z) });
          halo(V(p.x, p.y - 0.05, p.z), bc, 0.7, 0.7);
        }
      }
    };
    for (const sd of [-1, 1]) {
      garland(V(sd * (SX + 0.55), 2.15, GZ), V(sd * 8.85, 1.02, -5.78), 0.3, 6, 1);
      garland(V(sd * 8.85, 1.02, -5.78), V(sd * 11.05, 1.02, -5.4), 0.25, 6, 4);
    }
    // gekasseid laantje: van het plein tot net voorbij de poort; stenen laten één voor één los richting het bos
    {
      const Z0 = -9.2, Z1 = 0.9, HWL = 2.25, nu = 18, nz = 44;
      const lg = new THREE.PlaneGeometry(1, 1, nu, nz); lg.rotateX(-Math.PI / 2);
      const P = lg.attributes.position, UV = lg.attributes.uv, n = P.count;
      const col = new Float32Array(n * 3), keep = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const u = P.getX(i) * 2 * (HWL + 0.25), z = Z0 + (P.getZ(i) + 0.5) * (Z1 - Z0), x = laneX(z) + u;
        P.setXYZ(i, x, 0.015, z); UV.setXY(i, x / 1.5, z / 1.5);
        const along = smooth((z + 8.6 + 2.2 * (vnoise(u * 0.9 + 4, z * 0.7) - 0.5)) / 6.2);
        const side = smooth((HWL - Math.abs(u) - (1 - along) * 0.9 * vnoise(u * 1.3, z * 1.1 + 9)) / 0.45);
        keep[i] = clamp(along * side * 1.04, 0, 1);
        const k = (0.4 + 0.18 * vnoise(x * 0.35 + 3, z * 0.35)) * (0.85 + 0.15 * along);
        col[i * 3] = k * 0.92; col[i * 3 + 1] = k * (0.86 + 0.06 * (1 - along)); col[i * 3 + 2] = k;
      }
      lg.setAttribute('color', new THREE.BufferAttribute(col, 3)); lg.setAttribute('aKeep', new THREE.BufferAttribute(keep, 1));
      lg.computeVertexNormals();
      const ltex = makeLaneTexture();
      const lm = new THREE.MeshStandardMaterial({ map: ltex, vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });
      lm.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKeep;\nvarying float vKeep;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKeep = aKeep;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKeep;')
          .replace('#include <map_fragment>', '#include <map_fragment>\nif (diffuseColor.a < 1.0 - vKeep) discard;\ndiffuseColor.a = 1.0;');
      };
      lm.customProgramCacheKey = () => 'village_lane';
      const lane = new THREE.Mesh(lg, lm); lane.receiveShadow = true; lane.name = 'village_lane'; lane.matrixAutoUpdate = false;
      root.add(lane); disposables.push(lg, lm, ltex);
      // stoeprandjes langs het laantje (laag, overstapbaar)
      for (const sd of [-1, 1]) for (let z = 0.2; z > -6.9; z -= 0.5) {
        if (z < -5.6 && hash2(z * 7, sd) < 0.35) continue;
        const x = laneX(z) + sd * (HWL + 0.12);
        S.add(new THREE.DodecahedronGeometry(0.2, 0).scale(1.25, 0.5, 0.95), stoneFn(0x7a72a8), 0, { m: mat4(x, 0.035, z, hash2(z, sd) * 0.6 - 0.3 + Math.PI / 2), cat: 'flat' });
      }
    }
  }
  {
    const sg = mergeGeometries(signGeos, false); signGeos.forEach((g) => g.dispose());
    const smat = new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0x6a5a7a, roughness: 0.8 });
    const sMesh = new THREE.Mesh(sg, smat); sMesh.matrixAutoUpdate = false; sMesh.receiveShadow = true; root.add(sMesh);
    disposables.push(sg, smat, signTex);
  }

  // =========================================================================
  // Statische delen van de activiteiten
  // =========================================================================
  // --- houthakkers-erf ---
  const SAW_CUT = 0.27;
  const SAW_A = V(SAW.x - 1.05, 0, SAW.z - 0.12), SAW_B = V(SAW.x + 1.15, 0, SAW.z - 0.12);   // zaagster (met zaag) + maatje
  {
    const sm = mat4(SAW.x, 0, SAW.z, 0);
    S.add(new THREE.LatheGeometry([V2(0.66, -0.05), V2(0.6, 0.06), V2(0.55, SAW_CUT - 0.02), V2(0.53, SAW_CUT)], 14), 0xe6dcff, 0.1, { m: sm });
    S.add(new THREE.CircleGeometry(0.53, 14).rotateX(-Math.PI / 2).translate(0, SAW_CUT + 0.002, 0), (p, n, c) => { const r = Math.hypot(p.x, p.z); c.set(0xfff0d8).lerp(C(0xd8a870), Math.floor(r * 16) % 2 ? 0.6 : 0); return 0.35; }, 0, { m: sm });
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + 0.4; S.add(new THREE.ConeGeometry(0.14, 0.7, 5).rotateZ(Math.PI / 2 + 0.25).translate(0.55, 0.06, 0), 0xd8ccf0, 0.08, { m: mat4(SAW.x, 0, SAW.z, a) }); }
    S.add(new THREE.CircleGeometry(1.5, 16).rotateX(-Math.PI / 2), (p, n, c) => { c.set(0xd8b080).multiplyScalar(0.6 + 0.5 * hash2(Math.round(p.x * 8), Math.round(p.z * 8))); return 0.06; }, 0, { m: mat4(SAW.x, 0.025, SAW.z, 0, V(1, 1, 0.8)), cat: 'flat' });
    // houtstapel
    const lp = mat4(31.6, 0, 23.8, 0);
    [[-0.45, 0.22], [0, 0.22], [0.45, 0.22], [-0.22, 0.6], [0.22, 0.6], [0, 0.98]].forEach(([z, y]) => {
      S.add(new THREE.CylinderGeometry(0.21, 0.21, 1.8, 9).rotateZ(Math.PI / 2).translate(0, y, z), 0xe6dcff, 0.06, { m: lp });
      for (const s of [-1, 1]) S.add(new THREE.CircleGeometry(0.2, 9).rotateY(s * Math.PI / 2).translate(s * 0.905, y, z), (p, n, c) => { c.set(0xfff0d8).lerp(C(0xc89a70), Math.floor(Math.hypot(p.y - y, p.z - z) * 25) % 2 ? 0.5 : 0); return 0.3; }, 0, { m: lp });
    });
    rectCollider('woodpile', 31.6, 23.8, 1.9, 1.35, 0, 1.2);
    // hakblok met bijl
    S.add(new THREE.CylinderGeometry(0.34, 0.38, 0.45, 10).translate(0, 0.225, 0), 0x8a5a3a, 0.03, { m: mat4(23.4, 0, 30.4) });
    S.add(new THREE.CircleGeometry(0.34, 10).rotateX(-Math.PI / 2).translate(0, 0.452, 0), 0xd8b088, 0.15, { m: mat4(23.4, 0, 30.4) });
    S.add(new THREE.CylinderGeometry(0.03, 0.035, 0.6, 5).translate(0, 0.3, 0).rotateZ(0.5).translate(0.05, 0.42, 0), woodA, 0.02, { m: mat4(23.4, 0, 30.4, 0.6) });
    S.add(new THREE.BoxGeometry(0.22, 0.12, 0.03).translate(-0.06, 0.47, 0), 0xb8c0d8, 0.15, { m: mat4(23.4, 0, 30.4, 0.6) });
    solidCyl('chopblock', 23.4, 30.4, 0.38, 0.46);
    // gezaagde hoedschijven tegen een krat
    for (const [ox, a, col] of [[0, 0.3, 0xff3355], [0.7, -0.2, 0xa24cff]]) S.add(new THREE.CylinderGeometry(0.7, 0.7, 0.16, 16).rotateX(Math.PI / 2 - 0.35), (p, n, c) => { c.set(col).lerp(C(0xffffff), Math.abs(p.z) < 0.05 ? 0 : 0.0); if (n.z < -0.5) c.set(0xf6d8ff); return 0.3; }, 0, { m: mat4(30.6 + ox, 0.68, 30.4, a) });
    solidCyl('capslices', 30.95, 30.3, 0.85, 1.3);
    // hekje om het erf (noord + oost)
    fenceLine(24.0, 33.6, 30.2, 33.6);
    fenceLine(32.0, 26.2, 32.0, 33.6);
  }
  function fenceLine(x0, z0, x1, z1) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.1)), yaw = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
      S.add(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 5).translate(0, 0.42, 0), woodB, 0.02, { m: mat4(x, groundH(x, z), z, 0) });
      S.add(new THREE.ConeGeometry(0.075, 0.12, 5).translate(0, 0.9, 0), woodB, 0.02, { m: mat4(x, groundH(x, z), z, 0) });
    }
    for (const y of [0.32, 0.66]) S.add(new THREE.BoxGeometry(0.05, 0.08, L).translate(0, y, L / 2), woodA, 0.02, { m: mat4(x0, groundH(x0, z0), z0, yaw) });
    solid('fence', (x0 + x1) / 2, (z0 + z1) / 2, 0.08);
    if (Math.abs(x1 - x0) < 0.01 || Math.abs(z1 - z0) < 0.01) cbox(x0 - 0.1, 0, z0 - 0.1, x1 + 0.1, 0.9, z1 + 0.1, 'fence');
    else for (let i = 0; i <= n * 2; i++) ccyl(x0 + (x1 - x0) * i / (2 * n), z0 + (z1 - z0) * i / (2 * n), 0.15, 0, 0.9, 'fence');
  }

  // --- waslijnen ---
  const LAUNDRY_SLOTS = [];
  for (let x = LAUNDRY.x0 + 0.7; x <= LAUNDRY.x1 - 0.65; x += 0.8) LAUNDRY_SLOTS.push(x);
  const sag = (x) => { const u = (x - LAUNDRY.x0) / (LAUNDRY.x1 - LAUNDRY.x0); return 0.07 * 4 * u * (1 - u); };
  for (const lz of [LAUNDRY.z, LAUNDRY.z2]) {
    for (const x of [LAUNDRY.x0, LAUNDRY.x1]) {
      S.add(new THREE.CylinderGeometry(0.06, 0.08, LAUNDRY.y + 0.2, 6).translate(0, (LAUNDRY.y + 0.2) / 2, 0), woodB, 0.02, { m: mat4(x, 0, lz) });
      S.add(new THREE.SphereGeometry(0.09, 6, 4), 0xff6ad5, 0.8, { m: mat4(x, LAUNDRY.y + 0.24, lz) });
      solidCyl('laundryPost', x, lz, 0.12, LAUNDRY.y + 0.25);
    }
    const pts = []; for (let i = 0; i <= 16; i++) { const x = LAUNDRY.x0 + (LAUNDRY.x1 - LAUNDRY.x0) * i / 16; pts.push(V(x, LAUNDRY.y - sag(x), lz)); }
    S.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 3, false), 0xf0e8d8, 0.1);
  }
  S.add(new THREE.CylinderGeometry(0.34, 0.27, 0.28, 10, 1, true).translate(0, 0.14, 0), (p, n, c) => { c.set(0xc89a5a).multiplyScalar(Math.floor(p.y * 30) % 2 ? 0.8 : 1.0); return 0.03; }, 0, { m: mat4(-25.8, 0, 20.9) });
  S.add(new THREE.CircleGeometry(0.27, 10).rotateX(-Math.PI / 2).translate(0, 0.02, 0), 0x8a6a3a, 0.02, { m: mat4(-25.8, 0, 20.9) });
  for (let k = 0; k < 5; k++) S.add(new THREE.SphereGeometry(0.13, 6, 4).scale(1.2, 0.45, 1), [0xff6ad5, 0x5fd8ff, 0xfff3a0, 0xc9a8ff, 0x7a4cff][k], 0.12, { m: mat4(-25.8 + Math.cos(k * 1.3) * 0.12, 0.24 + k * 0.025, 20.9 + Math.sin(k * 1.3) * 0.12, k) });
  solidCyl('laundryBasket', -25.8, 20.9, 0.34, 0.3);
  // hekje langs het waserf
  fenceLine(-31.5, 17.0, -27.5, 17.0);

  // --- tafel buiten (bessen eten) ---
  const EAT_Y = 0.38, TABLE_TOP = EAT_Y + 0.26;
  const EATERS = [{ p: V(TABLE.x - 0.76, EAT_Y, TABLE.z), yaw: Math.PI / 2 }, { p: V(TABLE.x + 0.76, EAT_Y, TABLE.z), yaw: -Math.PI / 2 }];
  {
    const tm = mat4(TABLE.x, 0, TABLE.z, 0.2);
    S.add(new THREE.CylinderGeometry(0.16, 0.24, TABLE_TOP - 0.06, 8).translate(0, (TABLE_TOP - 0.06) / 2, 0), 0xe6dcff, 0.07, { m: tm });
    S.add(new THREE.CylinderGeometry(0.58, 0.55, 0.07, 16).translate(0, TABLE_TOP - 0.035, 0), (p, n, c) => { c.copy(woodA).lerp(woodB, Math.floor(Math.hypot(p.x, p.z) * 9) % 2 ? 0.35 : 0); return 0.03; }, 0, { m: tm });
    S.add(new THREE.CylinderGeometry(0.05, 0.04, 0.09, 7).translate(0.12, TABLE_TOP + 0.045, 0.3), 0xf0e0c8, 0.06, { m: tm });
    S.add(new THREE.CylinderGeometry(0.05, 0.04, 0.09, 7).translate(-0.1, TABLE_TOP + 0.045, -0.32), 0xc8e0f0, 0.06, { m: tm });
    // lantaarntje
    S.add(new THREE.CylinderGeometry(0.07, 0.08, 0.18, 6).translate(0, TABLE_TOP + 0.09, 0.02), 0xffd06a, 2.2, { m: tm });
    S.add(new THREE.ConeGeometry(0.11, 0.09, 6).translate(0, TABLE_TOP + 0.22, 0.02), 0x2a2036, 0.02, { m: tm });
    S.add(new THREE.TorusGeometry(0.05, 0.01, 3, 8).translate(0, TABLE_TOP + 0.29, 0.02), 0x2a2036, 0.02, { m: tm });
    halo(V(TABLE.x, TABLE_TOP + 0.1, TABLE.z), 0xffc060, 1.6, 0.6);
    solidCyl('table', TABLE.x, TABLE.z, 0.6, TABLE_TOP + 0.05);
    const stools = [[TABLE.x - 0.8, TABLE.z], [TABLE.x + 0.8, TABLE.z], [TABLE.x + 0.1, TABLE.z + 0.82]];
    stools.forEach(([x, z], i) => {
      S.add(new THREE.CylinderGeometry(0.1, 0.14, EAT_Y - 0.17, 7).translate(0, (EAT_Y - 0.17) / 2, 0), 0xe6dcff, 0.06, { m: mat4(x, 0, z) });
      S.add(new THREE.SphereGeometry(0.24, 10, 3, 0, TAU, 0, Math.PI / 2).scale(1, 0.3, 1).translate(0, EAT_Y - 0.17, 0), [CAPS.red, CAPS.blue, CAPS.gold][i], 0.16, { m: mat4(x, 0, z) });
      solidCyl('stool', x, z, 0.25, EAT_Y - 0.1);
    });
  }

  // --- vijver ---
  const pondU = { uTime: { value: 0 }, uBob: { value: V2(3, 0) }, uFogD: { value: 0.014 }, uFogC: { value: new THREE.Color(0x1a1450) } };
  {
    const pg = new THREE.CircleGeometry(POND_R, 40).rotateX(-Math.PI / 2);
    const pm = new THREE.ShaderMaterial({
      uniforms: pondU,
      vertexShader: `varying vec2 vP; varying float vD; void main(){ vP = position.xz; vec4 mv = modelViewMatrix * vec4(position,1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec2 uBob; uniform float uFogD; uniform vec3 uFogC; varying vec2 vP; varying float vD;
        void main(){
          float r = length(vP) / ${POND_R.toFixed(2)};
          float edge = smoothstep(0.7, 1.0, r);
          float w = sin(vP.x * 2.1 + uTime * 0.9) * sin(vP.y * 1.7 - uTime * 0.7);
          float b = length(vP - uBob);
          float rip = (0.5 + 0.5 * sin(b * 10.0 - uTime * 4.0)) * exp(-b * 1.1);
          vec3 deep = vec3(0.02, 0.06, 0.2), shal = vec3(0.1, 0.55, 0.7);
          vec3 c = mix(deep, shal, 0.18 + 0.5 * edge + 0.06 * w);
          c += vec3(0.35, 0.9, 1.0) * rip * 0.35;
          float spk = step(0.985, fract(sin(dot(floor(vP * 6.0), vec2(12.9898, 78.233))) * 43758.5453) ) * (0.5 + 0.5 * sin(uTime * 3.0 + vP.x * 9.0));
          c += vec3(0.7, 0.9, 1.0) * spk * 0.6 * (1.0 - edge);
          // maanstreep
          c += vec3(0.5, 0.45, 0.9) * exp(-abs(vP.x + vP.y * 0.3 - 0.6) * 2.5) * (0.25 + 0.1 * w) * (1.0 - edge);
          float f = exp(-uFogD * uFogD * vD * vD);
          gl_FragColor = vec4(mix(uFogC, c, f), 1.0);
          #include <colorspace_fragment>
        }`,
      // de dorpsgrond heeft zelf polygonOffset (−1/−2) om z-fighting met de bosgrond te voorkomen; zonder een
      // sterkere offset 'won' die grond het van het water zodra je verder dan ~10 m stond → vijver weg
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
    });
    const pond = new THREE.Mesh(pg, pm); pond.position.set(POND.x, 0.05, POND.z); pond.name = 'village_pond'; pond.receiveShadow = false; root.add(pond);
    pond.onBeforeRender = (r, s) => { const f = s.fog; if (f) { pondU.uFogC.value.copy(f.color); pondU.uFogD.value = f.isFogExp2 ? f.density : 0; } };
    disposables.push(pg, pm);
    // oeverstenen, riet, waterlelies
    for (let k = 0; k < 18; k++) {
      const a = k / 18 * TAU + R(-0.1, 0.1), r = POND_R + R(0.05, 0.35), x = POND.x + Math.sin(a) * r, z = POND.z + Math.cos(a) * r;
      if (Math.abs(angDiff(a, Math.PI / 2)) < 0.3) continue;           // plek van de visser
      const s = R(0.22, 0.38);
      S.add(new THREE.DodecahedronGeometry(s, 0).scale(1.2, 0.6, 1), stoneFn(0x5a5a90), 0, { m: mat4(x, s * 0.25, z, R(0, TAU)) });
      solidCyl('pondStone', x, z, s * 1.05, s * 0.6);
    }
    for (let k = 0; k < 7; k++) {
      const a = R(0, TAU), r = POND_R * R(0.25, 0.85), x = POND.x + Math.sin(a) * r, z = POND.z + Math.cos(a) * r, s = R(0.35, 0.6);
      S.add(new THREE.CircleGeometry(s, 10, 0.4, TAU - 0.4).rotateX(-Math.PI / 2), 0x2f9a6a, 0.12, { m: mat4(x, 0.085, z, R(0, TAU)), cat: 'flat' });   // net boven het (opgetilde) water
      if (k % 2 === 0) { S.add(new THREE.ConeGeometry(0.12, 0.14, 6, 1, false).rotateX(Math.PI).translate(0, 0.12, 0), 0xff9ae6, 1.3, { m: mat4(x + 0.1, 0.085, z, 0) }); halo(V(x + 0.1, 0.2, z), 0xff8ae0, 0.8, 0.45); }
    }
    for (let k = 0; k < 10; k++) {
      const a = Math.PI * R(0.9, 2.1), r = POND_R + R(-0.2, 0.3), x = POND.x + Math.sin(a) * r, z = POND.z + Math.cos(a) * r;
      for (let j = 0; j < 4; j++) {
        const h = R(0.8, 1.4), lean = R(-0.25, 0.25);
        S.add(new THREE.CylinderGeometry(0.012, 0.02, h, 3).translate(0, h / 2, 0).rotateZ(lean), 0x2f7a6a, 0.08, { m: mat4(x + R(-0.2, 0.2), 0, z + R(-0.2, 0.2), R(0, TAU)) });
        if (j === 0) S.add(new THREE.CapsuleGeometry(0.035, 0.16, 2, 5).translate(0, h, 0).rotateZ(lean), 0x9a6a4a, 0.15, { m: mat4(x, 0, z, 0) });
      }
    }
    // zitsteen van de visser
    S.add(new THREE.DodecahedronGeometry(0.42, 0).scale(1, 0.55, 1).translate(0, 0.12, 0), stoneFn(0x6a6aa0), 0, { m: mat4(POND.x + POND_R + 0.55, 0, POND.z, 0.4) });
    solidCyl('fisherRock', POND.x + POND_R + 0.55, POND.z, 0.42, 0.28);
  }

  // --- moestuintje met gloeiende pompoenen ---
  {
    const gx0 = -20.5, gx1 = -15.5, gz0 = 53.2, gz1 = 57.4;
    fenceLine(gx0, gz0, gx1, gz0); fenceLine(gx0, gz1, gx1, gz1); fenceLine(gx0, gz0, gx0, gz1); fenceLine(gx1, gz0, gx1, gz0 + 1.3); fenceLine(gx1, gz0 + 2.8, gx1, gz1);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
      const x = gx0 + 0.9 + j * 1.1, z = gz0 + 0.9 + i * 1.2;
      S.add(new THREE.SphereGeometry(0.22, 9, 6).scale(1.2, 0.85, 1.2), (p, n, c) => { const a = Math.atan2(p.x, p.z); c.set(0xff8a2e).multiplyScalar(0.75 + 0.25 * Math.abs(Math.cos(a * 4))); return 0.55; }, 0, { m: mat4(x, 0.17, z, i + j) });
      S.add(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 4).translate(0, 0.38, 0), 0x2f8a6a, 0.2, { m: mat4(x, 0, z) });
      solidCyl('pumpkin', x, z, 0.27, 0.36);
    }
    S.add(new THREE.PlaneGeometry(gx1 - gx0 - 0.3, gz1 - gz0 - 0.3).rotateX(-Math.PI / 2), 0x3a2a3a, 0.02, { m: mat4((gx0 + gx1) / 2, 0.025, (gz0 + gz1) / 2), cat: 'flat' });
    halo(V((gx0 + gx1) / 2, 0.5, (gz0 + gz1) / 2), 0xff8a3a, 4, 0.18);
  }

  // =========================================================================
  // Decoratie: reuzenpaddenstoelen, bloemen, varens, struiken, rotsen, kristallen (instanced)
  // =========================================================================
  const KEEP = [
    [SAW.x, SAW.z + 2, 5.5], [-26, 23.5, 6.8], [TABLE.x, TABLE.z, 2.6], [POND.x, POND.z, POND_R + 2.2], [WELL.x, WELL.z, 2.4],
    [9.7, 10, 3.6], [-18, 55.3, 3.6], [31.6, 23.8, 2], [23.4, 30.4, 1.4], [30.9, 30.3, 1.6], [10.5, -3.2, 2.6], [-9.6, -2.4, 1.6],
    [-5.8, 50, 3.8], [7.7, 49, 2.5],
  ];
  for (const n of NPCS) KEEP.push([n.position.x, n.position.z, 2.0]);
  for (const [x, z] of LANTERNS) KEEP.push([x, z, 1.0]);
  const placed = [];
  function isFree(x, z, rad, opts = {}) {
    if (Math.abs(x) > (opts.border ? 59 : 53) || z < -4.5 || z > (opts.border ? 94 : 89)) return false;
    if (Math.hypot(x, z) < 10 + rad) return false;
    if (z < 5 && Math.abs(x) < 13) return false;
    if (Math.hypot(x - SQ.x, z - SQ.z) < 13.2 + rad) return false;
    for (const H of HOUSES) if (Math.hypot(x - H.x, z - H.z) < H.r * (opts.under ? 1.1 : 1.65) + rad + 0.3) return false;
    for (const p of allPaths) if (distPoly(x, z, p) < 1.7 + rad) return false;
    if (distPoly(x, z, BERRY_ROUTE.concat([BERRY_ROUTE[0]])) < 1.4 + rad) return false;
    for (const [kx, kz, kr] of KEEP) if (Math.hypot(x - kx, z - kz) < kr + rad) return false;
    for (const q of placed) if (Math.hypot(x - q.x, z - q.z) < q.r + rad + (opts.gap ?? 0.4)) return false;
    return true;
  }
  function scatter(n, rad, fn, opts = {}) {
    let tries = 0, ok = 0;
    while (ok < n && tries++ < n * 60) {
      const x = R(-53, 53), z = R(-3, 88);
      const r = rad * (opts.minS ?? 0.8);
      if (!isFree(x, z, r, opts)) continue;
      placed.push({ x, z, r: r * (opts.solidR ?? 1) });
      fn(x, z, ok++); 
    }
  }
  const MUSH = [0xa24cff, 0xff4fb8, 0xff7a2e, 0xff3355, 0x6a5cff, 0xd05cff];
  const mushV = [0, 1, 2, 3, 4, 5].map((i) => () => env.createMushroom({ height: 4, capRadius: 2.0 + (i % 3) * 0.3, color: MUSH[i], seed: 50 + i }));
  scatter(26, 2.2, (x, z, i) => {
    const s = R(0.6, 2.0), v = i % 4;
    const e = place('mush' + v, () => safeEnv(mushV[v]), mat4(x, groundH(x, z), z, R(0, TAU), s), true, 0.8);
    const sr = Math.max(0.06, (e.ud.capRadius ?? 2.2) * 0.22) * 1.3 * s;
    solidCyl('giantMushroom', x, z, sr + 0.08, (e.ud.height ?? 4) * s);
  }, { minS: 1 });
  const flowerC = [0xff6ad5, 0x7a4cff, 0x5fd8ff, 0xffb030];
  scatter(30, 1.1, (x, z, i) => {
    const v = i % 3, s = R(0.7, 1.5);
    place('flower' + v, () => safeEnv(() => env.createFlower({ size: 2.6, color: flowerC[v], seed: 70 + v })), mat4(x, groundH(x, z), z, R(0, TAU), s), true, 0.8);
    solidCyl('giantFlower', x, z, 0.12 * s + 0.05, 2.4 * s);
  });
  scatter(44, 0.9, (x, z, i) => {
    const v = i % 2, s = R(0.7, 1.4);
    place('fern' + v, () => safeEnv(() => env.createFern({ size: 1.7, color: [0x2a1f7a, 0x1f4a6a, 0x3a1f6a][v], seed: 80 + v })), mat4(x, groundH(x, z), z, R(0, TAU), s), false, 0.6);
  }, { gap: 0.1 });
  scatter(30, 0.9, (x, z, i) => {
    const v = i % 2, s = R(0.7, 1.3);
    place('bush' + v, () => safeEnv(() => env.createBush({ size: 1.4, color: [0x3aff7a, 0x3ad8ff, 0xb07aff][v], seed: 90 + v })), mat4(x, groundH(x, z), z, R(0, TAU), s), true, 0.6);
    solidCyl('bush', x, z, 0.45 * s, 1.0 * s);
  });
  scatter(14, 1.0, (x, z, i) => {
    const v = i % 2, s = R(0.6, 1.6);
    place('rock' + v, () => safeEnv(() => env.createRock({ size: 1.0, seed: 100 + v })), mat4(x, groundH(x, z) - 0.1, z, R(0, TAU), s), true);
    solidCyl('rock', x, z, 0.55 * s, 0.9 * s);
  });
  scatter(9, 0.8, (x, z, i) => {
    const v = i % 2, s = R(0.6, 1.3);
    place('crystal' + v, () => safeEnv(() => env.createCrystal({ size: 1.4, color: [0xb07aff, 0x5fd8ff][v], seed: 110 + v })), mat4(x, groundH(x, z), z, R(0, TAU), s), false, 0.7);
    solidCyl('crystal', x, z, 0.4 * s, 1.4 * s);
  });

  // =========================================================================
  // Zuidrand bij de poort: rustiek hekje vanaf de paddenstoelstelen, haag van struiken, bloemen en
  // paddenstoelen die naar buiten toe dichter en wilder wordt en overgaat in de bosrand (geen harde lijn).
  // Alles met botsvorm blijft ≥ 8 m van het intro-punt; doorlopen kan alleen door de poort (hekje is laag:
  // overspringen mag).
  // =========================================================================
  {
    const GZ = GATE.z, hr = mulberry(4711);
    for (const sd of [-1, 1]) {
      fenceLine(sd * 6.72, -6.12, sd * 8.85, -5.78);
      fenceLine(sd * 8.85, -5.78, sd * 11.05, -5.4);
      // haag: struiken net binnen (noord) en buiten (zuid) het hekje, naar buiten toe groter
      const HEDGE = [[7.4, -5.05, 1.0, 0], [8.7, -5.05, 1.15, 1], [10.0, -4.75, 1.25, 0], [11.2, -4.65, 1.45, 1], [12.25, -5.25, 1.7, 0], [13.2, -4.6, 1.6, 1],
        [9.6, -6.55, 1.1, 1], [11.9, -6.25, 1.5, 0], [7.6, -6.75, 0.9, 0]];
      HEDGE.forEach(([hx, hz, bs, v], k) => {
        const x = sd * hx + (sd < 0 ? 0.15 : 0), z = hz + (sd < 0 ? -0.1 : 0.05);
        place('bush' + v, () => safeEnv(() => env.createBush({ size: 1.4, color: [0x3aff7a, 0x3ad8ff, 0xb07aff][v], seed: 90 + v })), mat4(x, groundH(x, z), z, k * 1.9 + sd, bs), true, 0.6);
        solidCyl('hedgeBush', x, z, 0.45 * bs, 1.0 * bs);
      });
      // bloemen en paddenstoelen in de haag (naar buiten toe groter)
      const FL = [[7.7, -4.35, 0.85, 0], [12.7, -3.6, 1.25, 1], [10.6, -6.9, 1.1, 2]];
      FL.forEach(([fx, fz, fs, v]) => {
        const x = sd * fx, z = fz;
        place('flower' + v, () => safeEnv(() => env.createFlower({ size: 2.6, color: flowerC[v], seed: 70 + v })), mat4(x, groundH(x, z), z, fx + sd, fs), true, 0.8);
        solidCyl('hedgeFlower', x, z, 0.12 * fs + 0.05, 2.4 * fs);
      });
      for (const [mx, mz, ms, v] of [[11.6, -3.4, 0.62, sd > 0 ? 1 : 3], [13.9, -6.2, 0.95, sd > 0 ? 2 : 0]]) {
        const x = sd * mx, z = mz;
        const e = place('mush' + v, () => safeEnv(mushV[v]), mat4(x, groundH(x, z), z, mx * sd, ms), true, 0.8);
        solidCyl('hedgeMushroom', x, z, Math.max(0.06, (e.ud.capRadius ?? 2.2) * 0.22) * 1.3 * ms + 0.08, (e.ud.height ?? 4) * ms);
      }
      // varens (doorloopbaar): dun bij het laantje, dicht bij de haag
      for (let k = 0; k < 16; k++) {
        const x = sd * (3.9 + hr() * 9.2), z = -5.9 + hr() * 7.5;
        const dens = smooth((-z + 2.5) / 7) * smooth((Math.abs(x) - 3.6) / 2.5);
        if (hr() > dens || Math.hypot(x, z) < 5.2) continue;
        place('fern' + (k % 2), () => safeEnv(() => env.createFern({ size: 1.7, color: [0x2a1f7a, 0x1f4a6a][k % 2], seed: 80 + (k % 2) })), mat4(x, groundH(x, z), z, hr() * TAU, 0.55 + hr() * 0.6 * dens), false, 0.5);
      }
    }
    KEEP.push([0, GZ, 7]);
  }

  // =========================================================================
  // Rand: dicht oerwoud van reuzenbomen, paddenstoelen, varens en rotsen + onzichtbare muren
  // =========================================================================
  {
    const ring = [];
    for (let z = -4; z <= 92; z += 4.2) { const a = [-56.5 + R(-1, 1), z + R(-1, 1)], b = [56.5 + R(-1, 1), z + R(-1, 1)]; if (z <= 84) ring.push(a, b); }
    for (let x = -54; x <= 54; x += 4.2) { R(-1, 1); R(-1, 1); }   // (vroeger: achterrij bij z 91,5 — nu loopt het dorp daar door; R() blijft gelijk zodat de rest niet verschuift)
    for (let x = 15.5; x <= 54; x += 4.2) { ring.push([x + R(-1, 1), -4.3 + R(-0.9, 0.9)]); ring.push([-x + R(-1, 1), -4.3 + R(-0.9, 0.9)]); }
    ring.forEach(([x, z], i) => {
      const y = groundH(x, z), k = i % 5;
      if (k === 0 || k === 3) {
        const v = i % 2, s = R(0.9, 1.35);
        place('tree' + v, () => safeEnv(() => env.createTree({ height: 18, trunkRadius: 1.4, canopyColor: [0x4a2f9e, 0x2f4a9e, 0x5a2f8e][v], seed: 120 + v })), mat4(x, y - 0.2, z, R(0, TAU), s), false, 0.5);
        solidCyl('borderTree', x, z, 1.5 * s, 20 * s);
      } else if (k === 1) {
        const v = i % 4, s = R(1.6, 2.6);
        const e = place('mush' + v, () => safeEnv(mushV[v]), mat4(x, y, z, R(0, TAU), s), false, 0.6);
        solidCyl('borderMushroom', x, z, Math.max(0.06, (e.ud.capRadius ?? 2.2) * 0.22) * 1.3 * s + 0.08, (e.ud.height ?? 4) * s);
      } else {
        const v = i % 2;
        place('fern' + v, () => safeEnv(() => env.createFern({ size: 1.7, color: [0x2a1f7a, 0x1f4a6a, 0x3a1f6a][v], seed: 80 + v })), mat4(x, y, z, R(0, TAU), R(1.6, 2.6)), false, 0.5);
        const rx = x + R(-1, 1), rz = z + R(-1, 1), rs = R(1.2, 2.2);
        place('rock' + (i % 2), () => safeEnv(() => env.createRock({ size: 1.0, seed: 100 + (i % 2) })), mat4(rx, y - 0.2, rz, R(0, TAU), rs), false, 0);
        solidCyl('borderRock', rx, rz, 0.55 * rs, 0.9 * rs);
      }
      // binnenste rij struiken/varens
      const ix = x * 0.92, iz = z < 0 ? z + 2.4 : z > 88 ? z - 2.6 : z;
      const jx = Math.abs(x) > 50 ? (x > 0 ? x - 3.6 : x + 3.6) : ix;
      if (i % 2 === 0) { const bs = R(1.2, 1.8); place('bush' + (i % 4 ? 0 : 1), () => safeEnv(() => env.createBush({ size: 1.4, color: [0x3aff7a, 0x3ad8ff][i % 4 ? 0 : 1], seed: 90 + (i % 4 ? 0 : 1) })), mat4(jx, groundH(jx, iz), iz, R(0, TAU), bs), false, 0.5); solidCyl('borderBush', jx, iz, 0.45 * bs, 1.0 * bs); }
    });
    // onzichtbare randmuren (zuidkant open rond de route: |x| < 13)
    cbox(-63, -2, -7, -55.5, 40, 86, 'border'); cbox(55.5, -2, -7, 63, 40, 86, 'border');
    cbox(-63, -2, -7, -13, 40, -4.6, 'border'); cbox(13, -2, -7, 63, 40, -4.6, 'border');
  }


  // =========================================================================
  // ACHTERDORP (z 88 … 170, x ±80): extra ruimte achter het dorp — paden, lantaarns, een paar huisjes,
  // open pleintjes voor later, en De Zwammenkroeg (reuzenpaddenstoel-kroeg / kinderversie: IJssalon).
  // Eigen random-bron (rb) zodat de indeling van het voorste dorp niet verschuift.
  // =========================================================================
  const rb = mulberry(777), RB = (a, b) => a + (b - a) * rb();
  const backHouseInfo = BACK_HOUSES.map((H, i) => buildHouse(H, 40 + i));
  {
    // grond achterdorp (sluit naadloos aan op de voorste grond bij z = 88)
    const gtex = makeGroundTexture();
    const GX0 = -83, GX1 = 83, GZ0 = BACK.z0, GZ1 = BACK.z1 + 3, gw = GX1 - GX0, gd = GZ1 - GZ0;
    const gg = new THREE.PlaneGeometry(gw, gd, gw, gd);
    gg.rotateX(-Math.PI / 2); gg.translate((GX0 + GX1) / 2, 0, (GZ0 + GZ1) / 2);
    const P = gg.attributes.position, UV = gg.attributes.uv, n = P.count, col = new Float32Array(n * 3);
    const cA = C(0x252e6a), cB = C(0x30266c), cMoss = C(0x245a6c), cPath = C(0x5e4e90), cPl = C(0x6a5290), cPl2 = C(0x4c3a72), cDark = C(0x18163c), cc = new THREE.Color(), c2 = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = P.getX(i), z = P.getZ(i);
      P.setY(i, groundH(x, z) + 0.012); UV.setXY(i, x / 3, z / 3);
      const nn = vnoise(x * 0.13, z * 0.13), n2 = vnoise(x * 0.5 + 7, z * 0.5 - 3);
      cc.copy(cA).lerp(cB, nn); if (n2 > 0.55) cc.lerp(cMoss, (n2 - 0.55) * 1.7);
      let dp = 1e9; for (const p of BACK_PATHS) dp = Math.min(dp, distPoly(x, z, p));
      cc.lerp(cPath, smooth((1.9 - dp) / 0.9) * (0.55 + 0.4 * n2));
      for (const [px, pz, pr] of BACK_PLAZAS) { const d = Math.hypot(x - px, z - pz); if (d < pr) { c2.copy(cPl).lerp(cPl2, hash2(Math.floor(x * 1.2), Math.floor(z * 1.2)) * 0.8); cc.lerp(c2, smooth((pr - d) / 1.4) * 0.9); } }
      for (const H of BACK_HOUSES) { const d = Math.hypot(x - H.x, z - H.z); if (d < H.r * 1.75) cc.lerp(cDark, smooth((H.r * 1.75 - d) / (H.r * 0.75)) * 0.5); }
      cc.multiplyScalar(1.3); col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(col, 3)); gg.computeVertexNormals();
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, map: gtex, roughness: 0.96, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; ground.name = 'village_ground_back'; ground.matrixAutoUpdate = false;
    root.add(ground); disposables.push(gg, gm, gtex);
    // stoepjes naar de deuren van de achterhuisjes
    for (const H of BACK_HOUSES) { const dx = Math.sin(H.door), dz = Math.cos(H.door); BACK_PATHS.push([[H.x + dx * (H.r + 0.6), H.z + dz * (H.r + 0.6)], [H.x + dx * (H.r + 3.4), H.z + dz * (H.r + 3.4)]]); }
    // lantaarns langs de achterpaden (om de ~11 m)
    const BL = [];
    for (const p of BACK_PATHS.slice(0, BACK_PATHS.length - BACK_HOUSES.length)) {
      let acc = 6;
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], L = Math.hypot(bx - ax, bz - az);
        for (let s = acc; s < L; s += 11) { const u = s / L, side = (BL.length % 2 ? 1 : -1) * 2.2, nx = -(bz - az) / L, nz = (bx - ax) / L; BL.push([ax + (bx - ax) * u + nx * side, az + (bz - az) * u + nz * side]); }
        acc = Math.max(0, acc - L) || 4;
      }
    }
    BL.forEach(([x, z], i) => {
      if (Math.hypot(x - KROEG.x, z - KROEG.z) < KR.cap - 1.5) return;   // onder de kroeg hangen eigen lampjes
      const y = groundH(x, z), lm = mat4(x, y, z, hash2(i, 19) * TAU), cyan = i % 3 === 2;
      S.add(new THREE.CylinderGeometry(0.06, 0.09, 1.95, 6).translate(0, 0.975, 0), 0x3a2a4a, 0.02, { m: lm });
      S.add(new THREE.TorusGeometry(0.22, 0.03, 4, 10, Math.PI).translate(0.22, 1.95, 0), 0x3a2a4a, 0.02, { m: lm });
      S.add(new THREE.CylinderGeometry(0.12, 0.09, 0.26, 6).translate(0.44, 1.78, 0), cyan ? 0x9ff6ff : 0xffd06a, 2.0, { m: lm });
      S.add(new THREE.ConeGeometry(0.17, 0.12, 6).translate(0.44, 1.97, 0), 0x2a2036, 0.02, { m: lm });
      solidCyl('lantern', x, z, 0.14, 2.0);
      halo(wpos(lm, 0.44, 1.78, 0), cyan ? 0x7fe8ff : 0xffc060, 1.3, 0.45);
    });
    // rand van het achterdorp: reuzenbomen, paddenstoelen, varens en rotsen + onzichtbare muren
    const ring = [];
    for (let z = BACK.z0 + 2; z <= BACK.z1 - 2; z += 4.4) { ring.push([-76.5 + RB(-1, 1), z + RB(-1, 1)]); ring.push([76.5 + RB(-1, 1), z + RB(-1, 1)]); }
    for (let x = -74; x <= 74; x += 4.4) ring.push([x + RB(-1, 1), BACK.z1 - 1.5 + RB(-1, 1)]);
    for (let x = 59; x <= 74; x += 4.4) { ring.push([x + RB(-1, 1), 86.4 + RB(-0.6, 0.6)]); ring.push([-x + RB(-1, 1), 86.4 + RB(-0.6, 0.6)]); }
    ring.forEach(([x, z], i) => {
      const y = groundH(x, z), k = i % 5;
      if (k === 0 || k === 3) {
        const v = i % 2, s = RB(0.9, 1.35);
        place('tree' + v, () => safeEnv(() => env.createTree({ height: 18, trunkRadius: 1.4, canopyColor: [0x4a2f9e, 0x2f4a9e, 0x5a2f8e][v], seed: 120 + v })), mat4(x, y - 0.2, z, RB(0, TAU), s), false, 0.5);
        solidCyl('borderTree', x, z, 1.5 * s, 20 * s);
      } else if (k === 1) {
        const v = i % 4, s = RB(1.6, 2.6);
        const e = place('mush' + v, () => safeEnv(mushV[v]), mat4(x, y, z, RB(0, TAU), s), false, 0.6);
        solidCyl('borderMushroom', x, z, Math.max(0.06, (e.ud.capRadius ?? 2.2) * 0.22) * 1.3 * s + 0.08, (e.ud.height ?? 4) * s);
      } else {
        const v = i % 2;
        place('fern' + v, () => safeEnv(() => env.createFern({ size: 1.7, color: [0x2a1f7a, 0x1f4a6a, 0x3a1f6a][v], seed: 80 + v })), mat4(x, y, z, RB(0, TAU), RB(1.6, 2.6)), false, 0.5);
        const rx = x + RB(-1, 1), rz = z + RB(-1, 1), rs = RB(1.2, 2.2);
        place('rock' + (i % 2), () => safeEnv(() => env.createRock({ size: 1.0, seed: 100 + (i % 2) })), mat4(rx, y - 0.2, rz, RB(0, TAU), rs), false, 0);
        solidCyl('borderRock', rx, rz, 0.55 * rs, 0.9 * rs);
      }
    });
    cbox(-83, -2, 84.6, -55.5, 40, 88, 'border'); cbox(55.5, -2, 84.6, 83, 40, 88, 'border');   // schouders
    cbox(-83, -2, 84.6, -75.5, 40, BACK.z1 + 5, 'border'); cbox(75.5, -2, 84.6, 83, 40, BACK.z1 + 5, 'border');
    cbox(-83, -2, BACK.z1 - 3.5, 83, 40, BACK.z1 + 5, 'border');
    // aankleding: reuzenpaddenstoelen, bloemen, varens, struiken, kristallen (niet op paden/pleinen/huizen/kroeg)
    const bFree = (x, z, rad) => {
      if (Math.abs(x) > 72 || z < 91 || z > BACK.z1 - 6) return false;
      if (Math.hypot(x - KROEG.x, z - KROEG.z) < KR.cap + 3 + rad) return false;
      for (const [px, pz, pr] of BACK_PLAZAS) if (Math.hypot(x - px, z - pz) < pr + 1 + rad) return false;
      for (const H of BACK_HOUSES) if (Math.hypot(x - H.x, z - H.z) < H.r * 1.65 + rad + 0.3) return false;
      for (const H of HOUSES) if (Math.hypot(x - H.x, z - H.z) < H.r * 1.65 + rad + 0.3) return false;
      for (const p of BACK_PATHS) if (distPoly(x, z, p) < 1.9 + rad) return false;
      for (const [lx, lz] of BL) if (Math.hypot(x - lx, z - lz) < 1 + rad) return false;
      for (const q of placed) if (Math.hypot(x - q.x, z - q.z) < q.r + rad + 0.4) return false;
      return true;
    };
    const bScatter = (nn, rad, fn) => { let ok = 0, tries = 0; while (ok < nn && tries++ < nn * 60) { const x = RB(-72, 72), z = RB(91, BACK.z1 - 6); if (!bFree(x, z, rad)) continue; placed.push({ x, z, r: rad }); fn(x, z, ok++); } };
    bScatter(26, 2.2, (x, z, i) => { const s = RB(0.7, 2.2), v = i % 4; const e = place('mush' + v, () => safeEnv(mushV[v]), mat4(x, groundH(x, z), z, RB(0, TAU), s), true, 0.8); solidCyl('giantMushroom', x, z, Math.max(0.06, (e.ud.capRadius ?? 2.2) * 0.22) * 1.3 * s + 0.08, (e.ud.height ?? 4) * s); });
    bScatter(30, 1.1, (x, z, i) => { const v = i % 3, s = RB(0.7, 1.5); place('flower' + v, () => safeEnv(() => env.createFlower({ size: 2.6, color: flowerC[v], seed: 70 + v })), mat4(x, groundH(x, z), z, RB(0, TAU), s), true, 0.8); solidCyl('giantFlower', x, z, 0.12 * s + 0.05, 2.4 * s); });
    bScatter(40, 0.9, (x, z, i) => { const v = i % 2; place('fern' + v, () => safeEnv(() => env.createFern({ size: 1.7, color: [0x2a1f7a, 0x1f4a6a][v], seed: 80 + v })), mat4(x, groundH(x, z), z, RB(0, TAU), RB(0.7, 1.4)), false, 0.6); });
    bScatter(24, 0.9, (x, z, i) => { const v = i % 2, s = RB(0.7, 1.3); place('bush' + v, () => safeEnv(() => env.createBush({ size: 1.4, color: [0x3aff7a, 0x3ad8ff][v], seed: 90 + v })), mat4(x, groundH(x, z), z, RB(0, TAU), s), true, 0.6); solidCyl('bush', x, z, 0.45 * s, 1.0 * s); });
    bScatter(12, 0.8, (x, z, i) => { const v = i % 2, s = RB(0.6, 1.3); place('crystal' + v, () => safeEnv(() => env.createCrystal({ size: 1.4, color: [0xb07aff, 0x5fd8ff][v], seed: 110 + v })), mat4(x, groundH(x, z), z, RB(0, TAU), s), false, 0.7); solidCyl('crystal', x, z, 0.4 * s, 1.4 * s); });
  }

  // =========================================================================
  // DE ZWAMMENKROEG — reuzenpaddenstoel met open terras onder de hoed (kinderversie: IJssalon)
  // =========================================================================
  const kroeg = { tables: [], stools: [], counterStools: [], dartBoard: null, shuffle: null, jukebox: null, barman: null, light: null };
  {
    const K = KROEG, km = (x, y, z, ry = 0, s = 1) => mat4(K.x + x, y, K.z + z, ry, s);
    const wood = 0x8a5a36, woodD = 0x5a3a22, stemC = 0xf1e4cf;
    // steel (licht taps, warme ring-lampjes) + hoed (draaiend profiel, onderkant met lamellen)
    S.add(new THREE.CylinderGeometry(KR.stem, KR.stem + 0.2, KR.capY + 0.5, 28, 4), (p, nn, c) => { c.set(stemC).lerp(C(0xd8c4a6), vnoise(Math.atan2(p.x, p.z) * 4, p.y * 0.4) * 0.5); return 0.04; }, 0, { m: km(0, (KR.capY + 0.5) / 2, 0) });
    const capPts = [[0.2, KR.capY - 0.6], [KR.cap * 0.55, KR.capY - 0.3], [KR.cap * 0.92, KR.capY + 0.4], [KR.cap, KR.capY + 1.6], [KR.cap * 0.97, KR.capY + 4.0], [KR.cap * 0.8, KR.capY + 7.6], [KR.cap * 0.5, KR.capY + 10.6], [KR.cap * 0.18, KR.capY + 12.0], [0.0, KR.capY + 12.2]];
    S.add(new THREE.LatheGeometry(capPts.map(([r, y]) => V2(r, y)), 48), (p, nn, c) => {
      const under = nn.y < -0.2;
      if (under) { c.set(0xb89ab0).lerp(C(0xffd8a0), Math.abs(Math.sin(Math.atan2(p.x, p.z) * 36)) * 0.35); return 0.12; }
      c.set(0xd0284a).lerp(C(0xff5a6a), vnoise(p.x * 0.2, p.z * 0.2) * 0.5); return 0.03;
    }, 0, { m: km(0, 0, 0), ds: true });
    for (let i = 0; i < 26; i++) {   // witte stippen op de hoed
      const a = rb() * TAU, u = RB(0.15, 0.85), r = KR.cap * (0.95 - 0.8 * u), y = KR.capY + 2 + 10 * u;
      S.add(new THREE.SphereGeometry(RB(0.9, 1.8), 10, 6).scale(1, 0.25, 1), 0xfff4ea, 0.15, { m: mat4(K.x + Math.sin(a) * r, y, K.z + Math.cos(a) * r, a, 1, -(1 - u) * 1.0) });
    }
    ccyl(K.x, K.z, KR.stem + 0.75, 0, KR.capY, 'kroegStem'); solid('kroegStem', K.x, K.z, KR.stem + 0.75);
    // ronde bar rond de steel (opening aan de achterkant voor de barman)
    const CR = KR.counterR, gap = 0.5;
    for (let i = 0; i < 40; i++) {
      const a0 = i / 40 * TAU, a1 = (i + 1) / 40 * TAU; if (Math.abs(angDiff(a0, 0)) < gap) continue;   // opening aan de achterkant
      const am = (a0 + a1) / 2, seg = CR * (a1 - a0) + 0.02;
      S.add(new THREE.BoxGeometry(seg, 1.0, 0.5).translate(0, 0.5, 0), woodD, 0.03, { m: mat4(K.x + Math.sin(am) * CR, 0, K.z + Math.cos(am) * CR, am) });
      S.add(new THREE.BoxGeometry(seg + 0.02, 0.08, 0.75).translate(0, 1.04, 0.08), wood, 0.05, { m: mat4(K.x + Math.sin(am) * CR, 0, K.z + Math.cos(am) * CR, am) });
      if (i % 2 === 0) ccyl(K.x + Math.sin(am) * CR, K.z + Math.cos(am) * CR, 0.45, 0, 1.1, 'kroegBar');
    }
    // planken met gloeiende flessen (kinderversie: potten met snoep + milkshakeglazen)
    const bottleC = kids ? [0xffb0e0, 0x9af0ff, 0xfff07a, 0xb0ffb0, 0xffc080] : [0x5fff8a, 0xffb030, 0x7ad8ff, 0xff5a8a, 0xd0a0ff, 0xfff0a0];
    for (const y of [1.45, 2.15, 2.85]) {
      S.add(new THREE.CylinderGeometry(KR.stem + 0.68, KR.stem + 0.68, 0.06, 28), woodD, 0.02, { m: km(0, y, 0) });
      for (let i = 0; i < 30; i++) {
        const a = i / 30 * TAU + y, r = KR.stem + 0.48, h = RB(0.22, 0.38), c = bottleC[(i + (y * 10 | 0)) % bottleC.length];
        const g = kids ? new THREE.CylinderGeometry(0.08, 0.08, h * 0.8, 8) : new THREE.CylinderGeometry(0.03, 0.07, h, 7);
        S.add(g.translate(0, y + 0.04 + h / 2, 0), c, 1.1, { m: mat4(K.x + Math.sin(a) * r, 0, K.z + Math.cos(a) * r, a) });
      }
      halo(V(K.x + KR.stem + 0.5, y + 0.3, K.z), 0xffc080, 1.6, 0.3); halo(V(K.x - KR.stem - 0.5, y + 0.3, K.z), 0xffc080, 1.6, 0.3); halo(V(K.x, y + 0.3, K.z - KR.stem - 0.5), 0xffc080, 1.6, 0.3);
    }
    // barkrukken rond de bar
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU + 0.11; if (Math.abs(angDiff(a, 0)) < 0.6 || Math.abs(angDiff(a, Math.PI)) < 0.3) continue;
      const r = CR + 1.0, x = K.x + Math.sin(a) * r, z = K.z + Math.cos(a) * r;
      S.add(new THREE.CylinderGeometry(0.05, 0.08, 0.62, 6).translate(0, 0.31, 0), woodD, 0.02, { m: mat4(x, 0, z, a) });
      S.add(new THREE.CylinderGeometry(0.24, 0.22, 0.1, 10).translate(0, 0.66, 0), 0xd2382a, 0.05, { m: mat4(x, 0, z, a) });
      kroeg.counterStools.push({ x, z, yaw: a + Math.PI });
    }
    // ronde tafels met krukjes
    const TBL = [[9.5, 0.4], [10.5, 1.3], [9.8, 2.2], [11.2, -0.5], [10.2, -1.5], [13.6, 2.9], [14.2, -2.5]];
    TBL.forEach(([r, a], ti) => {
      const x = K.x + Math.sin(a) * r, z = K.z + Math.cos(a) * r, big = ti >= 5;
      S.add(new THREE.CylinderGeometry(0.12, 0.2, 0.72, 8).translate(0, 0.36, 0), woodD, 0.02, { m: mat4(x, 0, z) });
      S.add(new THREE.CylinderGeometry(big ? 1.05 : 0.8, big ? 1.05 : 0.8, 0.08, 18).translate(0, 0.76, 0), wood, 0.06, { m: mat4(x, 0, z) });
      S.add(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.86, 0), 0xffc060, 1.6, { m: mat4(x, 0, z) }); halo(V(x, 0.95, z), 0xffb060, 0.9, 0.5);
      ccyl(x, z, big ? 1.0 : 0.75, 0, 0.8, 'kroegTable'); solid('kroegTable', x, z, big ? 1.0 : 0.75);
      const seats = [];
      for (let k = 0; k < (big ? 4 : 3); k++) {
        const sa = a + k / (big ? 4 : 3) * TAU + 0.4, sr = big ? 1.65 : 1.35, sx = x + Math.sin(sa) * sr, sz = z + Math.cos(sa) * sr;
        S.add(new THREE.CylinderGeometry(0.26, 0.22, 0.32, 10).translate(0, 0.16, 0), 0xa06a3a, 0.02, { m: mat4(sx, 0, sz) });
        seats.push({ x: sx, z: sz, yaw: Math.atan2(x - sx, z - sz) });
      }
      kroeg.tables.push({ x, z, seats, big });
    });
    // dartbord (paddenstoel-schijf op een paal) + werplijn, sjoelbak, jukebox
    { const a = -2.0, r = 17.2, x = K.x + Math.sin(a) * r, z = K.z + Math.cos(a) * r, face = a + Math.PI;
      S.add(new THREE.CylinderGeometry(0.1, 0.12, 2.0, 6).translate(0, 1.0, 0), woodD, 0.02, { m: mat4(x, 0, z, face) });
      const bm = mat4(x, 1.7, z, face).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      for (let k = 0; k < 5; k++) S.add(new THREE.CylinderGeometry(0.5 - k * 0.1, 0.5 - k * 0.1, 0.05 + k * 0.008, 20).translate(0, 0.08, 0), k % 2 ? 0xfff0d0 : 0xd2382a, k === 4 ? 1.2 : 0.15, { m: bm });
      ccyl(x, z, 0.3, 0, 2.2, 'dartboard');
      kroeg.dartBoard = { p: V(x + Math.sin(face) * 0.14, 1.7, z + Math.cos(face) * 0.14), face, thrower: { x: K.x + Math.sin(a) * (r - 4.2), z: K.z + Math.cos(a) * (r - 4.2), yaw: face + Math.PI } };
    }
    { const a = 2.1, r = 16.5, x = K.x + Math.sin(a) * r, z = K.z + Math.cos(a) * r, yaw = a + Math.PI / 2;
      S.add(new THREE.BoxGeometry(0.8, 0.7, 4.6).translate(0, 0.35, 0), woodD, 0.03, { m: mat4(x, 0, z, yaw) });
      S.add(new THREE.BoxGeometry(0.66, 0.04, 4.5).translate(0, 0.72, 0), 0xe8c890, 0.1, { m: mat4(x, 0, z, yaw) });
      for (let k = 0; k < 3; k++) S.add(new THREE.BoxGeometry(0.62, 0.012, 0.04).translate(0, 0.745, 1.4 + k * 0.32), 0xd2382a, 0.4, { m: mat4(x, 0, z, yaw) });
      cbox(x - 1.4, 0, z - 1.4, x + 1.4, 0.75, z + 1.4, 'shuffleboard');
      kroeg.shuffle = { x, z, yaw };
    }
    { const a = -0.55, r = KR.cap - 3.2, x = K.x + Math.sin(a) * r, z = K.z + Math.cos(a) * r, yaw = a + Math.PI;
      S.add(new THREE.BoxGeometry(1.1, 1.5, 0.7).translate(0, 0.75, 0), 0x6a3a8a, 0.1, { m: mat4(x, 0, z, yaw) });
      S.add(new THREE.CylinderGeometry(0.55, 0.55, 0.72, 16, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 1.5, 0), 0xffd84a, 1.4, { m: mat4(x, 0, z, yaw) });
      for (let k = 0; k < 5; k++) S.add(new THREE.BoxGeometry(0.9, 0.06, 0.02).translate(0, 0.35 + k * 0.18, 0.36), [0xff5a8a, 0x5fd8ff, 0xb0ff6a, 0xffb030, 0xd0a0ff][k], 1.6, { m: mat4(x, 0, z, yaw) });
      halo(V(x, 1.6, z), 0xffc060, 2.2, 0.5); cbox(x - 0.7, 0, z - 0.7, x + 0.7, 1.9, z + 0.7, 'jukebox');
      kroeg.jukebox = V(x, 0, z);
    }
    // hangende lantaarns onder de hoed
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, r = i % 2 ? 9 : 14.5, x = K.x + Math.sin(a) * r, z = K.z + Math.cos(a) * r, y = KR.capY - (i % 2 ? 2.4 : 1.2);
      S.add(new THREE.CylinderGeometry(0.015, 0.015, KR.capY + 0.5 - y, 3).translate(0, (KR.capY + 0.5 - y) / 2 + y, 0), 0x2a2036, 0, { m: mat4(x, 0, z) });
      S.add(new THREE.SphereGeometry(0.32, 10, 8).translate(0, y, 0), i % 3 ? 0xffc060 : 0xff8ad8, 2.2, { m: mat4(x, 0, z) });
      halo(V(x, y, z), i % 3 ? 0xffb050 : 0xff8ad8, 2.6, 0.55);
    }
    // naambord bij de ingang (canvas-tekst, eigen mesh)
    {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160; const x = cv.getContext('2d');
      x.fillStyle = '#3a2418'; x.fillRect(0, 0, 512, 160); x.strokeStyle = '#ffd84a'; x.lineWidth = 8; x.strokeRect(6, 6, 500, 148);
      x.fillStyle = '#ffd84a'; x.font = 'bold 54px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(kids ? 'IJssalon De Zwam' : 'De Zwammenkroeg', 256, 64); x.font = 'italic 28px serif'; x.fillStyle = '#ffe8c0';
      x.fillText(kids ? 'ijs · limonade · spelletjes' : 'bier · spelletjes · gezelligheid', 256, 118);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sm = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0x8a6a4a, roughness: 0.8 });
      const sg = new THREE.PlaneGeometry(4.2, 1.3), sign = new THREE.Mesh(sg, sm);
      const sz = K.z - KR.cap - 1.5; sign.position.set(K.x, 3.2, sz); sign.rotation.y = Math.PI; root.add(sign);
      for (const e of [-1, 1]) { S.add(new THREE.CylinderGeometry(0.1, 0.13, 3.9, 6).translate(0, 1.95, 0), woodD, 0.02, { m: mat4(K.x + e * 2.2, 0, sz + 0.05) }); ccyl(K.x + e * 2.2, sz, 0.16, 0, 3.9, 'kroegSign'); }
      disposables.push(sg, sm, tex);
      const sb = new THREE.Mesh(sg, sm); sb.position.set(K.x, 3.2, sz + 0.02); root.add(sb);   // achterkant ook leesbaar
    }
    // één warm licht onder de hoed
    kroeg.light = new THREE.PointLight(0xffb070, 10, 26, 1.4); kroeg.light.position.set(K.x, KR.capY - 3, K.z); root.add(kroeg.light);
    kroeg.barman = { x: K.x, z: K.z - (KR.stem + 1.3), yaw: Math.PI };   // achter de bar, kijkt naar de ingang (dorpskant)
  }

  // =========================================================================
  // Gras en mini-paddenstoeltjes (instanced, niet massief)
  // =========================================================================
  const extraInst = [];
  {
    const gb = [];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI + 0.3, h = 0.25 + (k % 3) * 0.08, w = 0.05;
      const g = new THREE.BufferGeometry();
      const lean = 0.08 * (k % 2 ? 1 : -1);
      g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, lean, h, 0.02], 3));
      g.rotateY(a); g.translate(Math.cos(a * 3) * 0.07, 0, Math.sin(a * 3) * 0.07); g.computeVertexNormals();
      gb.push(paint(g, (p, n, c) => { const u = p.y / 0.42; c.set(0x24506a).lerp(C(0x5fe8d0), u); return u * u * 0.9; }, 0));
    }
    const geo = mergeGeometries(gb, false); gb.forEach((g) => g.dispose());
    const N = 1080, im = new THREE.InstancedMesh(geo, mats.ds, N);
    let c = 0; const tint = new THREE.Color();
    for (let tries = 0; c < 900 && tries < 900 * 20; tries++) {
      const x = R(-54, 54), z = R(-3, 90);
      if (Math.hypot(x - SQ.x, z - SQ.z) < 12.6) continue;
      let ok = true; for (const H of HOUSES) if (Math.hypot(x - H.x, z - H.z) < H.r * 1.1) { ok = false; break; }
      if (!ok) continue;
      let dp = 1e9; for (const p of allPaths) dp = Math.min(dp, distPoly(x, z, p)); if (dp < 1.2) continue;
      if (Math.hypot(x - POND.x, z - POND.z) < POND_R + 0.3) continue;
      im.setMatrixAt(c, mat4(x, groundH(x, z), z, R(0, TAU), R(0.7, 1.6)));
      im.setColorAt(c, tint.setHSL(0.5 + R(-0.12, 0.15), 0.6, R(0.45, 0.75)));
      c++;
    }
    // extra gras richting de poort: wordt naar het zuiden (bos) toe dichter; laantje blijft vrij
    const gr2 = mulberry(5150);
    for (let tries = 0; c < N && tries < 2400; tries++) {
      const x = (gr2() * 2 - 1) * 14, z = -6 + gr2() * 10;
      const dens = smooth((-z + 3) / 8) * smooth((Math.abs(x - laneX(z)) - 2.6) / 1.5);
      if (gr2() > dens * 0.9) continue;
      im.setMatrixAt(c, mat4(x, groundH(x, z), z, gr2() * TAU, 0.7 + gr2() * 0.8));
      im.setColorAt(c, tint.setHSL(0.55 + (gr2() - 0.5) * 0.25, 0.6, 0.45 + gr2() * 0.3));
      c++;
    }
    im.count = c; im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'village_grass';
    root.add(im); extraInst.push(im); disposables.push(geo);
    // mini-paddenstoeltjes langs de muren en paden
    const mb = [];
    for (let k = 0; k < 3; k++) {
      const ox = (k - 1) * 0.09, oz = (k % 2) * 0.07, h = 0.08 + k * 0.04;
      mb.push(paint(new THREE.CylinderGeometry(0.012, 0.018, h, 4).translate(ox, h / 2, oz), 0xe6dcff, 0.3));
      mb.push(paint(new THREE.SphereGeometry(0.045 + k * 0.01, 6, 2, 0, TAU, 0, Math.PI / 2).scale(1, 0.7, 1).translate(ox, h, oz), 0xffffff, 1.1));
    }
    const mg = mergeGeometries(mb, false); mb.forEach((g) => g.dispose());
    const M = 260, mm = new THREE.InstancedMesh(mg, mats.fs, M + 70);
    let m = 0;
    for (const H of HOUSES) for (let k = 0; k < 7 && m < M; k++) {
      const a = R(0, TAU); if (H.enter && Math.abs(angDiff(a, H.door)) < 0.6) continue;
      const r = H.r * 1.12 + R(0, 0.3), x = H.x + Math.sin(a) * r, z = H.z + Math.cos(a) * r;
      mm.setMatrixAt(m, mat4(x, groundH(x, z), z, R(0, TAU), R(0.8, 1.6))); mm.setColorAt(m++, tint.set(MUSH[(k + H.x * 7) & 3 % 6]));
    }
    for (let tries = 0; m < M && tries < 3000; tries++) {
      const p = allPaths[(R(0, allPaths.length)) | 0], i = (R(0, p.length - 1)) | 0, u = R(0, 1);
      const x0 = p[i][0] + (p[i + 1][0] - p[i][0]) * u, z0 = p[i][1] + (p[i + 1][1] - p[i][1]) * u, sd = R(0, 1) < 0.5 ? -1 : 1;
      const L = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) || 1, nx = -(p[i + 1][1] - p[i][1]) / L, nz = (p[i + 1][0] - p[i][0]) / L;
      const x = x0 + nx * sd * R(1.5, 2.2), z = z0 + nz * sd * R(1.5, 2.2);
      if (Math.hypot(x - SQ.x, z - SQ.z) < 12 || Math.abs(x) > 54) continue;
      mm.setMatrixAt(m, mat4(x, groundH(x, z), z, R(0, TAU), R(0.8, 1.8))); mm.setColorAt(m++, tint.set(MUSH[m % 6]).lerp(C(0xffffff), 0.2));
    }
    // mini-paddenstoeltjes langs de stoeprandjes en het hekje bij de poort (meer naar het bos toe)
    const mr2 = mulberry(808);
    for (let k = 0; k < 70 && m < M + 70; k++) {
      const sd = mr2() < 0.5 ? -1 : 1, z = -6.4 + Math.pow(mr2(), 1.6) * 6.5, along = mr2() < 0.55;
      const x = along ? laneX(z) + sd * (2.65 + mr2() * 0.6) : sd * (6.8 + mr2() * 5.5), zz = along ? z : -5.2 - mr2() * 1.5;
      mm.setMatrixAt(m, mat4(x, groundH(x, zz), zz, mr2() * TAU, 0.7 + mr2() * 0.9)); mm.setColorAt(m++, tint.set(MUSH[k % 6]).lerp(C(0xffffff), 0.25));
    }
    mm.count = m; mm.castShadow = false; mm.receiveShadow = true; mm.computeBoundingSphere(); mm.name = 'village_minimush';
    root.add(mm); extraInst.push(mm); disposables.push(mg);
  }

  // =========================================================================
  // Wazige reuzenbomen met boomhutten in de verte (3 dieptelagen)
  // =========================================================================
  const bbMeshes = [];
  {
    const layers = [
      { n: 6, dist: [44, 58], H: [62, 74], op: 0.95 },
      { n: 7, dist: [76, 92], H: [86, 102], op: 0.85 },
      { n: 9, dist: [108, 124], H: [108, 128], op: 0.72 },
    ];
    layers.forEach((Lr, li) => {
      const tex = makeTreeAtlas(li);
      const pos = [], cen = [], cor = [], uv = [], idx = [];
      for (let i = 0; i < Lr.n; i++) {
        // hoek rond het dorpscentrum, niet richting −Z (de route)
        const t = (i + 0.5) / Lr.n, a = -2.2 + t * 4.4 + R(-0.12, 0.12);
        const dir = V(Math.sin(a), 0, Math.cos(a));
        // afstand gemeten vanaf de dorpsrand (rechthoek), plus de laag-afstand
        const cx = 0, cz = 82;   // dorp loopt nu tot z 170 (x ±80 achterin)
        const tx = dir.x !== 0 ? Math.abs(80 / dir.x) : 1e9, tz = dir.z > 0 ? 88 / dir.z : dir.z < 0 ? 88 / -dir.z : 1e9;
        const edge = Math.min(tx, tz), d = edge + R(Lr.dist[0], Lr.dist[1]);
        const x = cx + dir.x * d, z = cz + dir.z * d;
        const H = R(Lr.H[0], Lr.H[1]), W = H * 0.5, v = (i + li) % 4;
        const b = pos.length / 3;
        const corners = [[-W / 2, -4], [W / 2, -4], [W / 2, H - 4], [-W / 2, H - 4]];
        const uvs = [[v / 4, 0], [(v + 1) / 4, 0], [(v + 1) / 4, 1], [v / 4, 1]];
        for (let k = 0; k < 4; k++) { pos.push(x, corners[k][1], z); cen.push(x, 0, z); cor.push(corners[k][0], corners[k][1]); uv.push(uvs[k][0], uvs[k][1]); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aCenter', new THREE.Float32BufferAttribute(cen, 3));
      g.setAttribute('aCorner', new THREE.Float32BufferAttribute(cor, 2));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const m = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uOpacity: { value: Lr.op } }, vertexShader: BB_V, fragmentShader: BB_F,
        transparent: true, depthWrite: false, fog: false });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -900 + (2 - li); mesh.name = 'village_farTrees' + li;
      root.add(mesh); bbMeshes.push(mesh); disposables.push(g, m, tex);
    });
  }

  // =========================================================================
  // Bouw statische meshes
  // =========================================================================
  const staticMeshes = S.build(root, mats);
  const instMeshes = [];
  for (const [key, e] of variants) {
    for (const [geo, mat] of [[e.fs, mats.fs], [e.ds, mats.ds]]) {
      if (!geo || !e.list.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, e.list.length);
      e.list.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = false; im.receiveShadow = true;   // deco werpt geen schaduw (bespaart een schaduw-pass per variant)
      im.computeBoundingSphere(); im.name = 'village_inst_' + key;   // stond per ongeluk in het commentaar → deco verdween bij draaien
      root.add(im); instMeshes.push(im); disposables.push(geo);
    }
  }

  // =========================================================================
  // Deeltjes, licht, vuurvliegjes
  // =========================================================================
  const glowTex = makeSoftDot(), puffTex = makePuffTexture();
  const addP = new Particles(halos, 460, glowTex, true);
  const normP = new Particles([], 560, puffTex, false);
  root.add(addP.points, normP.points);
  disposables.push(glowTex, puffTex);
  const fireLight = new THREE.PointLight(0xffa878, 16, 17, 1.5); fireLight.position.set(SQ.x, 1.7, SQ.z); root.add(fireLight);
  const inLight = new THREE.PointLight(0xffb060, 0, 7.5, 1.3); inLight.position.set(0, -50, 0); root.add(inLight);
  let fireflies = null;
  try { fireflies = env.createFireflies(root, { count: 170, center: V(0, 1.5, 42), radius: 48, height: 5, size: 0.16 }); } catch (err) { console.warn(err); }

  const sound = (name, pos) => { try { api.onSound?.(name, pos); } catch { /* optioneel */ } };
  const cTmp = new THREE.Color();
  const COL = {
    dust: C(0xe8c898), smoke: C(0xa498d0), flameC: C(0x5ff0ff), flameP: C(0xff6ad5), flameG: C(0xffc060), ember: C(0xffb070),
    hearth: C(0xff8a2a), spark: C(0xfff3a0), drop: C(0x7fe8ff), poof: C(0x8a80b8),
  };

  // =========================================================================
  // Dorpelingen (activiteiten)
  // =========================================================================
  const villagers = [], acts = [];
  let catGraph = null;
  const makeProp = (name) => { try { return typeof CharMod.makeProp === 'function' ? CharMod.makeProp(name) : null; } catch { return null; } };
  const canAttach = (v) => v && typeof v.ch.attach === 'function';
  function mkV(o, x, y, z, yaw, colR = 0.28) {
    if (typeof createCharacter !== 'function') return null;
    let ch;
    try { ch = createCharacter({ hoodie: o.hoodie, scarf: o.scarf, hair: o.hair, skin: o.skin, scale: o.scale ?? 0.6, name: o.name || 'dorpeling' }); }
    catch (err) { console.warn('village: createCharacter', err); return null; }
    ch.root.position.set(x, y, z); ch.root.rotation.y = yaw;
    root.add(ch.root);
    const meshes = []; ch.root.traverse((m) => { if (m.isMesh && m.castShadow) meshes.push(m); });
    const v = { ch, meshes, shadow: true, yaw, baseYaw: yaw, scale: o.scale ?? 0.6,
      s: { speed: 0, grounded: true, vy: 0, flip: -1, talking: false, wave: false, celebrate: false, action: null, actionT: 0, sit: false, hurt: 0 },
      col: colR > 0 ? ccyl(x, z, colR, y, y + (o.scale ?? 0.6) * 1.8, 'villager') : null };
    villagers.push(v);
    return v;
  }
  function moveV(v, x, z, y = groundH(x, z)) { v.ch.root.position.set(x, y, z); if (v.col) { v.col.x = x; v.col.z = z; v.col.y0 = y; v.col.y1 = y + v.scale * 1.8; } }
  function faceV(v, yaw, dt, k = 6) { v.yaw += angDiff(v.yaw, yaw) * Math.min(1, dt * k); v.ch.root.rotation.y = v.yaw; }
  function resetS(s) { s.speed = 0; s.talking = false; s.wave = false; s.celebrate = false; s.action = null; s.actionT = 0; s.grounded = true; s.vy = 0; }
  function act(name, cx, cz, vill, objs, tick) {
    const A = { name, c: V(cx, 0, cz), vill: vill.filter(Boolean), objs: objs.filter(Boolean), tick, vis: true, acc: 0, frame: 0 };
    for (const v of A.vill) A.objs.push(v.ch.root);
    acts.push(A); return A;
  }
  const pdist = (pp, x, z) => Math.hypot(pp.x - x, pp.z - z);
  const _w = new THREE.Vector3(), _w2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s1 = new THREE.Vector3();
  /** zet een (aan een hand gehangen) object in wereld-oriëntatie q */
  function setWorldQuat(obj, q) {
    if (!obj.parent) return;
    obj.parent.updateWorldMatrix(true, false);
    obj.parent.matrixWorld.decompose(_w, _q1, _s1);
    obj.quaternion.copy(_q1).invert().multiply(q);
  }

  // ---- 1. Twee houthakkers zagen een reuzenpaddenstoel om ----
  {
    const a = mkV({ hoodie: 0xc0392b, scarf: 0xf2c14e, hair: 0x8a5a2a, name: 'Zaag-Zep' }, SAW_A.x, 0, SAW_A.z, Math.PI / 2);
    const b = mkV({ hoodie: 0x2e7d5b, scarf: 0xe8e0c8, hair: 0xd04020, name: 'Zaag-Zus' }, SAW_B.x, 0, SAW_B.z, -Math.PI / 2);
    let sawProp = null;
    if (canAttach(a)) { sawProp = makeProp('saw'); if (sawProp) a.ch.attach('handR', sawProp); }
    const pivot = new THREE.Group(); pivot.position.set(SAW.x, SAW_CUT, SAW.z + 0.5); root.add(pivot);
    const mush = safeEnv(() => env.createMushroom({ height: 4.4, capRadius: 1.75, color: 0xff3355, seed: 7, babies: false }));
    mush.position.set(0, 0, -0.5); pivot.add(mush);
    mush.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const upCol = ccyl(SAW.x, SAW.z, 0.6, 0, 4.6, 'sawMushroom'); solid('sawMushroom', SAW.x, SAW.z, 0.55);
    // liggende paddenstoel: botsing pas actief als hij ligt
    const TH = 1.36;
    pivot.rotation.x = TH; pivot.updateMatrixWorld(true);
    const capW = mush.localToWorld(V(0, 3.7, 0)), stemW = mush.localToWorld(V(0, 1.6, 0));
    pivot.rotation.x = 0;
    const downCols = [ccyl(capW.x, capW.z, 1.5, -60, -59, 'sawMushroomDown'), ccyl(stemW.x, stemW.z, 0.5, -60, -59, 'sawMushroomDown')];
    const st = { ph: 'saw', t: 0, ph0: Math.random() * 3 };
    const PH = { saw: 9, creak: 1.5, fall: 1.25, down: 4.5, shrink: 0.9, grow: 2.4, rest: 2.2 };
    const NEXT = { saw: 'creak', creak: 'fall', fall: 'down', down: 'shrink', shrink: 'grow', grow: 'rest', rest: 'saw' };
    let dustAcc = 0;
    act('saw', SAW.x, SAW.z, [a, b], [pivot], (dt, t, pp) => {
      st.t += dt;
      if (st.t > PH[st.ph]) {
        st.t = 0; st.ph = NEXT[st.ph];
        if (st.ph === 'creak') sound('creak', pivot.position);
        if (st.ph === 'down') {
          sound('thud', capW);
          for (let i = 0; i < 34; i++) { const an = Math.random() * TAU, r = Math.random() * 1.6; normP.spawn(capW.x + Math.cos(an) * r, 0.2, capW.z + Math.sin(an) * r, Math.cos(an) * 1.6, 0.6 + Math.random(), Math.sin(an) * 1.6, 1.6, 0.6, COL.poof, 0.45, 2.2, 0, 1.6); }
          downCols.forEach((c) => { c.y0 = 0; c.y1 = c === downCols[0] ? 1.5 : 0.9; }); upCol.y1 = SAW_CUT + 0.05;
        }
        if (st.ph === 'shrink') sound('pop', capW);
        if (st.ph === 'grow') { downCols.forEach((c) => { c.y0 = -60; c.y1 = -59; }); upCol.y1 = 4.6; sound('grow', pivot.position); }
      }
      const u = st.t / PH[st.ph];
      let rot = 0, sc = 1;
      if (st.ph === 'creak') rot = 0.025 * u + 0.018 * Math.sin(st.t * 22) * u;
      else if (st.ph === 'fall') rot = 0.04 + (TH - 0.04) * u * u;
      else if (st.ph === 'down') { const k = st.t; rot = TH - 0.1 * Math.exp(-k * 5) * Math.abs(Math.sin(k * 13)); }
      else if (st.ph === 'shrink') { rot = TH; sc = Math.max(0.001, 1 - u * u); }
      else if (st.ph === 'grow') { const k = u - 1; sc = Math.max(0.001, 1 + 2.4 * k * k * k + 1.4 * k * k); }
      pivot.rotation.x = rot; mush.scale.setScalar(sc);
      if (st.ph === 'shrink' || st.ph === 'grow') {
        dustAcc += dt;
        while (dustAcc > 0.03) { dustAcc -= 0.03; const src = st.ph === 'shrink' ? capW : V(SAW.x, SAW_CUT + Math.random() * 4 * sc, SAW.z);
          addP.spawn(src.x + (Math.random() - 0.5) * 2, src.y + Math.random() * 0.8, src.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 0.6, 0.6 + Math.random(), (Math.random() - 0.5) * 0.6, 1.1, 0.22, Math.random() < 0.5 ? COL.spark : COL.flameP, 0.9); }
      }
      // zagers
      const sawing = st.ph === 'saw' || st.ph === 'creak';
      const cyc = (t + st.ph0) * 0.85;
      for (const [v, off] of [[a, 0], [b, 0.5]]) {
        if (!v) continue;
        resetS(v.s);
        if (sawing) { v.s.action = 'saw'; v.s.actionT = cyc + off; }
        else if (st.ph === 'down' && st.t < 2.2) v.s.celebrate = true;
        else if (st.ph === 'fall') v.s.talking = true;
        else if (st.ph === 'rest' && pdist(pp, v.ch.root.position.x, v.ch.root.position.z) < 4) v.s.wave = true;
        v.ch.update(dt, v.s);
      }
      if (sawProp) sawProp.visible = true;
      if (sawing) {
        dustAcc += dt;
        while (dustAcc > 0.045) {
          dustAcc -= 0.045;
          const sd = Math.random() < 0.5 ? -1 : 1;
          normP.spawn(SAW.x + sd * 0.55, SAW_CUT + 0.02, SAW.z - 0.1 + Math.random() * 0.2, sd * (0.3 + Math.random() * 0.5), 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 0.9, 0.06, COL.dust, 0.9, 0.3, 4.5, 0.3);
        }
      }
    });
  }

  // ---- 2. Was ophangen ----
  const laundryU = { uTime: { value: 0 } };
  const laundryMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92, emissive: 0x241a40 });
  laundryMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = laundryU.uTime;
    sh.vertexShader = 'attribute vec2 aSway;\nuniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float w = aSway.x;
      transformed.z += w * (0.09 * sin(uTime * 2.2 + aSway.y) + 0.05 * sin(uTime * 3.9 + aSway.y * 1.7) + 0.07);
      transformed.x += w * 0.03 * sin(uTime * 1.4 + aSway.y);
      transformed.y += w * w * 0.03 * sin(uTime * 2.2 + aSway.y);`);
  };
  laundryMat.customProgramCacheKey = () => 'village_laundry';
  disposables.push(laundryMat);
  function clothGeo(type, colA, colB, phase) {
    const shapes = {
      hoodie: [[-0.12, 0], [0.12, 0], [0.27, -0.06], [0.3, -0.2], [0.2, -0.22], [0.17, -0.14], [0.17, -0.38], [-0.17, -0.38], [-0.17, -0.14], [-0.2, -0.22], [-0.3, -0.2], [-0.27, -0.06]],
      sock: [[-0.05, 0], [0.05, 0], [0.05, -0.24], [0.15, -0.27], [0.15, -0.34], [-0.05, -0.34]],
      scarf: [[-0.055, 0], [0.055, 0], [0.055, -0.56], [-0.055, -0.56]],
      pants: [[-0.15, 0], [0.15, 0], [0.17, -0.38], [0.04, -0.38], [0, -0.14], [-0.04, -0.38], [-0.17, -0.38]],
      mitten: [[-0.07, 0], [0.07, 0], [0.09, -0.15], [0.07, -0.22], [-0.03, -0.22], [-0.08, -0.16], [-0.12, -0.1], [-0.08, -0.07]],
    };
    const sh = new THREE.Shape(shapes[type].map(([x, y]) => V2(x, y)));
    let g = new THREE.ShapeGeometry(sh);
    const parts = [g];
    if (type === 'hoodie') parts.push(new THREE.RingGeometry(0.035, 0.055, 10).translate(0, -0.15, 0.004), new THREE.RingGeometry(0.035, 0.055, 10).rotateY(Math.PI).translate(0, -0.15, -0.004));
    parts.push(new THREE.BoxGeometry(0.03, 0.06, 0.03).translate(type === 'scarf' || type === 'sock' ? 0 : -0.08, 0.0, 0));
    if (type !== 'scarf' && type !== 'sock') parts.push(new THREE.BoxGeometry(0.03, 0.06, 0.03).translate(0.08, 0.0, 0));
    const out = [];
    parts.forEach((pg, pi) => {
      const ng = pg.index ? pg.toNonIndexed() : pg; if (ng !== pg) pg.dispose();
      for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
      const n = ng.attributes.position.count, P = ng.attributes.position, col = new Float32Array(n * 3), sw = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const y = P.getY(i);
        if (pi === 0) cTmp.set((type === 'sock' || type === 'scarf') && Math.floor(-y / 0.07) % 2 ? colB : colA);
        else if (pi === parts.length - 1 || (type !== 'scarf' && type !== 'sock' && pi === parts.length - 2)) cTmp.set(0xc89a5a);
        else cTmp.set(0xffffff);
        col[i * 3] = cTmp.r; col[i * 3 + 1] = cTmp.g; col[i * 3 + 2] = cTmp.b;
        sw[i * 2] = clamp(-y / 0.45, 0, 1.2); sw[i * 2 + 1] = phase;
      }
      ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
      ng.setAttribute('aSway', new THREE.BufferAttribute(sw, 2));
      out.push(ng);
    });
    const m = mergeGeometries(out, false); out.forEach((x) => x.dispose());
    return m;
  }
  const CLOTHES = [['hoodie', 0x7a4cff, 0], ['sock', 0xff6ad5, 0xffffff], ['scarf', 0x3ff0d0, 0x2a6a8a], ['pants', 0x3a7aff, 0], ['mitten', 0xffffff, 0],
    ['hoodie', 0xf08a1c, 0], ['sock', 0xfff3a0, 0xff6ad5], ['scarf', 0xff3a5a, 0xffffff], ['hoodie', 0x2f8a6a, 0], ['sock', 0x5fd8ff, 0x7a4cff],
    ['pants', 0xd04cff, 0], ['mitten', 0xffffff, 0], ['hoodie', 0xff5fb8, 0]];
  const N_DYN = 4, dynItems = [];
  {
    const stat = [];
    const addItem = (k, x, z, list) => {
      const [ty, a, b] = CLOTHES[k % CLOTHES.length];
      const g = clothGeo(ty, a, b, x * 1.7 + z);
      if (list) { g.translate(x, LAUNDRY.y - sag(x), z); list.push(g); return null; }
      const m = new THREE.Mesh(g, laundryMat); m.castShadow = false; disposables.push(g); return m;
    };
    LAUNDRY_SLOTS.forEach((x, i) => {
      if (i < LAUNDRY_SLOTS.length - N_DYN) addItem(i, x, LAUNDRY.z, stat);
      else { const m = addItem(i, x, LAUNDRY.z, null); m.userData.slot = x; m.visible = false; root.add(m); dynItems.push(m); }
      if (i % 4 !== 3) addItem(i + 5, x + 0.1, LAUNDRY.z2, stat);
    });
    const sg = mergeGeometries(stat, false); stat.forEach((g) => g.dispose());
    const lm = new THREE.Mesh(sg, laundryMat); lm.castShadow = false; lm.receiveShadow = true; root.add(lm); disposables.push(sg);
  }
  {
    const LZ = LAUNDRY.z - 0.45, BX = -25.8;
    const v = mkV({ hoodie: 0x5fb0ff, scarf: 0xffffff, hair: 0xff4f9a, name: 'Wasknijper-Wieke' }, BX, 0, LZ, 0);
    if (canAttach(v)) { const peg = makeProp('peg'); if (peg) v.ch.attach('handL', peg); }
    const steps = [];
    for (let k = 0; k < N_DYN; k++) steps.push(['walk', BX], ['pick', k], ['walk', dynItems[k]?.userData.slot ?? BX], ['hang', k]);
    steps.push(['idle', 4.5]);
    for (let k = N_DYN - 1; k >= 0; k--) steps.push(['walk', dynItems[k]?.userData.slot ?? BX], ['take', k], ['walk', BX], ['drop', k]);
    steps.push(['idle', 3]);
    const st = { i: 0, t: 0, x: BX, held: null, done: false };
    const DUR = { pick: 0.9, hang: 1.9, take: 1.5, drop: 0.9 };
    const toHand = (item) => {
      if (!item) return;
      if (canAttach(v)) { v.ch.attach('handR', item); item.position.set(0, 0.02, 0.04); item.rotation.set(0, 0, 0); item.scale.setScalar(1); }
      else { v.ch.root.add(item); item.position.set(0.15, 0.75, 0.25); item.scale.setScalar(1 / v.scale * 0.6 / 0.6); }
      item.visible = true; st.held = item;
    };
    const fromHand = () => { const it = st.held; if (!it) return null; if (canAttach(v)) v.ch.detach('handR'); else v.ch.root.remove(it); st.held = null; return it; };
    act('laundry', -26, 23, [v], dynItems, (dt, t, pp) => {
      if (!v) return;
      resetS(v.s);
      const [kind, arg] = steps[st.i];
      let next = false;
      const near = pdist(pp, st.x, LZ) < 3.2;
      if (kind === 'walk') {
        const d = arg - st.x, sp = 0.9;
        if (Math.abs(d) < 0.03) next = true;
        else { st.x += Math.sign(d) * Math.min(Math.abs(d), sp * dt); v.s.speed = sp; faceV(v, d > 0 ? Math.PI / 2 : -Math.PI / 2, dt, 8); }
      } else {
        st.t += dt;
        const dur = kind === 'idle' ? arg : DUR[kind];
        const u = st.t / dur;
        if (kind === 'pick' || kind === 'drop') { faceV(v, Math.PI, dt, 8); v.s.action = 'carry'; }
        else if (kind === 'hang' || kind === 'take') { faceV(v, 0, dt, 8); v.s.action = 'reach'; v.s.actionT = st.t * 0.9; }
        else { faceV(v, near ? Math.atan2(pp.x - st.x, pp.z - LZ) : 0, dt, 4); v.s.talking = Math.sin(t * 1.3) > 0.4; v.s.wave = near && st.t < 1.5; }
        if (!st.done && u > (kind === 'hang' ? 0.72 : kind === 'take' ? 0.45 : 0.9)) {
          st.done = true;
          const item = dynItems[arg];
          if (kind === 'pick') toHand(item);
          else if (kind === 'hang') { const it = fromHand(); if (it) { root.add(it); it.position.set(it.userData.slot, LAUNDRY.y - sag(it.userData.slot), LAUNDRY.z); it.rotation.set(0, 0, 0); it.scale.setScalar(1); it.visible = true; } }
          else if (kind === 'take') toHand(item);
          else if (kind === 'drop') { const it = fromHand(); if (it) { root.add(it); it.visible = false; } }
        }
        if (u >= 1) next = true;
      }
      if (next) { st.i = (st.i + 1) % steps.length; st.t = 0; st.done = false; }
      moveV(v, st.x, LZ);
      v.ch.update(dt, v.s);
    });
  }

  // ---- 3. Bessendrager met mandje loopt een rondje door het dorp ----
  {
    const curve = new THREE.CatmullRomCurve3(BERRY_ROUTE.map(([x, z]) => V(x, 0, z)), true, 'centripetal');
    const len = curve.getLength();
    const findU = (x, z) => { let best = 0, bd = 1e9; for (let i = 0; i < 400; i++) { const p = curve.getPointAt(i / 400); const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = i / 400; } } return best; };
    const stops = [{ u: findU(7.5, 10), yaw: Math.PI / 2, dur: 3.2 }, { u: findU(-4.5, 27.2), yaw: -Math.PI / 2, dur: 3.0 }, { u: findU(3.2, 46), yaw: Math.PI / 2, dur: 2.2 }];
    const v = mkV({ hoodie: 0xff8a3a, scarf: 0x5a3aff, hair: 0xffd23a, name: 'Bessen-Bram' }, 8, 0, 4.5, 0);
    if (canAttach(v)) { const bk = makeProp('basket'); if (bk) v.ch.attach('handR', bk); }
    const st = { u: 0.02, pause: 0, stopI: -1 }, pos = V(), tan = V();
    act('berries', 0, 30, [v], [], (dt, t, pp) => {
      if (!v) return;
      resetS(v.s); v.s.action = 'carry';
      if (st.pause > 0) {
        st.pause -= dt; const s = stops[st.stopI];
        faceV(v, s.yaw, dt, 5); v.s.talking = st.pause > 0.6;
      } else {
        const sp = 1.15, du = sp * dt / len, u0 = st.u;
        st.u = (st.u + du) % 1;
        stops.forEach((s, i) => { if ((u0 < s.u && st.u >= s.u) || (u0 > st.u && s.u >= u0)) { st.pause = s.dur; st.stopI = i; } });
        v.s.speed = sp;
        curve.getPointAt(st.u, pos); curve.getTangentAt(st.u, tan);
        faceV(v, Math.atan2(tan.x, tan.z), dt, 7);
        moveV(v, pos.x, pos.z);
      }
      v.ch.update(dt, v.s);
    });
  }

  // ---- 4. Kinderen spelen tikkertje rond het kampvuur ----
  {
    const KS = 0.38, kidCols = [[0x5fd8ff, 0xffffff, 0xe0323f], [0xff6ad5, 0xfff3a0, 0x8a4cff], [0xc8ff7a, 0xff8a3a, 0xff8a2e]];
    const kids = kidCols.map(([h, s, c], i) => mkV({ hoodie: h, scarf: s, hair: c, scale: KS, name: 'kind' + i }, SQ.x, 0, SQ.z + 5.5, 0, 0));
    const ks = kids.map((k, i) => ({ phi: i * 0.75, hopT: 1 + Math.random() * 3, hop: -1, px: 0, pz: 0, init: false }));
    const st = { dir: 1, switchT: 7, pause: 0 };
    const rr = (phi) => 5.5 + 0.45 * Math.sin(2 * phi + 0.5);
    act('kids', SQ.x, SQ.z, kids, [], (dt, t) => {
      st.switchT -= dt;
      if (st.pause > 0) { st.pause -= dt; if (st.pause <= 0) st.dir *= -1; }
      else if (st.switchT <= 0) { st.pause = 0.8; st.switchT = 6 + Math.random() * 6; }
      kids.forEach((v, i) => {
        if (!v) return;
        const k = ks[i]; resetS(v.s);
        const vel = st.pause > 0 ? 0 : 2.4 * (1 + 0.12 * Math.sin(t * 1.1 + i * 2.1));
        k.phi += st.dir * vel * dt / rr(k.phi);
        const r = rr(k.phi), x = SQ.x + Math.sin(k.phi) * r, z = SQ.z + Math.cos(k.phi) * r;
        const dx = x - k.px, dz = z - k.pz; k.px = x; k.pz = z;
        if (k.init && (dx * dx + dz * dz) > 1e-6) faceV(v, Math.atan2(dx, dz), dt, 12);
        else if (st.pause > 0) faceV(v, Math.atan2(SQ.x - x, SQ.z - z) + st.dir * 0.8, dt, 6);
        k.init = true;
        // giechel-huppeltjes
        let y = 0;
        k.hopT -= dt;
        if (k.hop < 0 && (k.hopT <= 0 || (st.pause > 0 && st.pause < 0.7 && k.hop < 0 && i === 0))) { k.hop = 0; k.hopT = 1.5 + Math.random() * 3.5; }
        if (k.hop >= 0) {
          k.hop += dt / 0.42; const u = k.hop;
          if (u >= 1) { k.hop = -1; } else { y = 4 * 0.26 * u * (1 - u); v.s.grounded = false; v.s.vy = 0.26 * 4 * (1 - 2 * u) / 0.42; }
        }
        v.s.speed = vel * (0.6 / KS) * 0.75;
        v.s.celebrate = st.pause > 0;
        v.s.talking = Math.sin(t * 2.3 + i * 1.7) > 0.55;
        moveV(v, x, z, y);
        v.ch.update(dt, v.s);
      });
    });
  }

  // ---- 5. Buiten aan tafel bessen eten ----
  {
    const cols = [{ hoodie: 0x7a4cff, scarf: 0xfff3a0, hair: 0xff3355, name: 'Smul-Saar' }, { hoodie: 0xf2e6d0, scarf: 0x3a8aff, hair: 0x3a8aff, name: 'Smikkel-Sem' }];
    const eaters = EATERS.map((E, i) => {
      const v = mkV(cols[i], E.p.x, E.p.y, E.p.z, E.yaw);
      if (v && canAttach(v)) { const b = makeProp('berry'); if (b) v.ch.attach('handR', b); }
      const bowl = makeProp('bowl');
      if (bowl) {
        const fx = Math.sin(E.yaw), fz = Math.cos(E.yaw), rx = Math.cos(E.yaw), rz = -Math.sin(E.yaw);
        bowl.position.set(E.p.x + fx * 0.3 + rx * 0.05, TABLE_TOP, E.p.z + fz * 0.3 + rz * 0.05); root.add(bowl);
      }
      return v;
    });
    const st = eaters.map((_, i) => ({ t: i * 4.5, waveT: 0 }));
    act('table', TABLE.x, TABLE.z, eaters, [], (dt, t, pp) => {
      const near = pdist(pp, TABLE.x, TABLE.z) < 5;
      eaters.forEach((v, i) => {
        if (!v) return;
        const s = st[i]; s.t += dt; resetS(v.s); v.s.sit = true;
        const cyc = s.t % 11;
        if (cyc < 7) { v.s.action = 'eat'; v.s.actionT = s.t * 0.55; }
        else v.s.talking = true;
        if (near) { s.waveT -= dt; if (s.waveT < -6) s.waveT = 1.6; v.s.wave = s.waveT > 0 && i === 0; }
        faceV(v, EATERS[i].yaw + (near && cyc >= 7 ? clamp(angDiff(EATERS[i].yaw, Math.atan2(pp.x - v.ch.root.position.x, pp.z - v.ch.root.position.z)), -0.7, 0.7) : 0), dt, 3);
        v.ch.update(dt, v.s);
      });
    });
  }

  // ---- 6. Veger voor huis H5 ----
  {
    const X = -5.35, Z0 = 46.6, Z1 = 50.0;
    const v = mkV({ hoodie: 0x6a5a8a, scarf: 0xff6a3a, hair: 0xb07aff, name: 'Veeg-Vera' }, X, 0, Z0, 0);
    if (canAttach(v)) { const br = makeProp('broom'); if (br) v.ch.attach('handR', br); }
    const st = { z: Z0, dir: 1, pause: 0, dust: 0 };
    act('sweep', X, 50, [v], [], (dt, t, pp) => {
      if (!v) return;
      resetS(v.s);
      const near = pdist(pp, X, st.z) < 3.5;
      if (near) { faceV(v, Math.atan2(pp.x - X, pp.z - st.z), dt, 5); v.s.wave = pdist(pp, X, st.z) < 3; v.s.talking = true; }
      else if (st.pause > 0) { st.pause -= dt; v.s.action = 'sweep'; v.s.actionT = t * 0.8; faceV(v, st.dir > 0 ? 0 : Math.PI, dt, 4); }
      else {
        const sp = 0.45; st.z += st.dir * sp * dt;
        if (st.z > Z1 || st.z < Z0) { st.z = clamp(st.z, Z0, Z1); st.dir *= -1; st.pause = 1.6; }
        v.s.speed = sp; v.s.action = 'sweep'; v.s.actionT = t * 0.8;
        faceV(v, st.dir > 0 ? 0 : Math.PI, dt, 5);
        st.dust += dt;
        if (st.dust > 0.35) { st.dust = 0; const fz = st.z + st.dir * 0.55; for (let i = 0; i < 3; i++) normP.spawn(X + (Math.random() - 0.5) * 0.3, 0.06, fz, (Math.random() - 0.5) * 0.5, 0.25, st.dir * 0.4, 1.3, 0.22, COL.poof, 0.3, 2.2, 0, 1.5); }
      }
      moveV(v, X, st.z);
      v.ch.update(dt, v.s);
    });
  }

  // ---- 7. Zwaaier in de deuropening van H6 ----
  {
    const H6 = HOUSES[5], dx = Math.sin(H6.door), dz = Math.cos(H6.door);
    const X = H6.x + dx * (H6.r + 0.42), Z = H6.z + dz * (H6.r + 0.42);
    const v = mkV({ hoodie: 0xff5fb8, scarf: 0x3ff0d0, hair: 0xffb030, name: 'Zwaai-Zoë' }, X, 0, Z, H6.door);
    act('waver', X, Z, [v], [], (dt, t, pp) => {
      if (!v) return;
      resetS(v.s);
      const d = pdist(pp, X, Z);
      if (d < 16) { const a = clamp(angDiff(H6.door, Math.atan2(pp.x - X, pp.z - Z)), -1.0, 1.0); faceV(v, H6.door + a, dt, 4); v.s.wave = d > 2.2 || Math.sin(t * 0.8) > 0; v.s.talking = d < 6; }
      else { faceV(v, H6.door, dt, 3); v.s.talking = Math.sin(t * 0.7) > 0.6; }
      v.ch.update(dt, v.s);
    });
  }

  // ---- 8. Visser bij de vijver ----
  const fishGeo = mergeGeometries([
    paint(new THREE.SphereGeometry(0.12, 8, 6).scale(1, 0.6, 2.0), (p, n, c) => { c.set(0xff8a3a).lerp(C(0xfff3a0), smooth(p.y / 0.07 + 0.5)); return 0.8; }, 0),
    paint(new THREE.ConeGeometry(0.1, 0.18, 4).rotateX(-Math.PI / 2).scale(0.3, 1, 1).translate(0, 0, -0.3), 0xff5fb8, 1.0, 0),
  ], false);
  disposables.push(fishGeo);
  {
    const SX = POND.x + POND_R + 0.55, SY = 0.28 + 0.12, SZ = POND.z;
    const v = mkV({ hoodie: 0x2f6a8a, scarf: 0xffe066, hair: 0x6a3cff, name: 'Vis-Vincent' }, SX, SY, SZ, -Math.PI / 2);
    const rodGeo = mergeGeometries([
      paint(new THREE.CylinderGeometry(0.008, 0.016, 1.9, 4).translate(0, 0.95, 0), 0x8a5a36, 0.03),
      paint(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 6).rotateZ(Math.PI / 2).translate(0, 0.25, 0.03), 0x4a4a5a, 0.05),
      paint(new THREE.OctahedronGeometry(0.018, 0).translate(0, 1.9, 0), 0x9ff6ff, 1.5),
    ], false);
    const rod = new THREE.Mesh(rodGeo, mats.fs); rod.castShadow = true; disposables.push(rodGeo);
    if (canAttach(v)) v.ch.attach('handR', rod); else if (v) { v.ch.root.add(rod); rod.position.set(0.1, 0.45, 0.2); }
    else { root.add(rod); rod.position.set(SX - 0.3, 0.5, SZ); }
    const bob = new THREE.Mesh(paint(new THREE.SphereGeometry(0.05, 8, 6), (p, n, c) => { c.set(p.y > 0 ? 0xff3a5a : 0xffffff); return 0.6; }, 0), mats.fs);
    root.add(bob); disposables.push(bob.geometry);
    const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0xe8e0ff, transparent: true, opacity: 0.7 });
    const line = new THREE.Line(lineGeo, lineMat); line.frustumCulled = false; root.add(line); disposables.push(lineGeo, lineMat);
    const fish = new THREE.Mesh(fishGeo, mats.fs); fish.visible = false; root.add(fish);
    const BOB = V(POND.x + 2.0, 0.05, POND.z + 0.35);
    const tip = V(), rodQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, -Math.PI / 2, 0, 'YXZ'));
    const st = { t: 0, next: 8 + Math.random() * 5, ph: 'wait', drop: 0 };
    act('fish', POND.x + 2, POND.z, [v], [rod, bob, line, fish], (dt, t, pp) => {
      st.t += dt;
      let bobY = 0.05 + 0.015 * Math.sin(t * 2.3), jerk = false;
      if (st.ph === 'wait' && st.t > st.next) { st.ph = 'bite'; st.t = 0; }
      if (st.ph === 'bite') { bobY -= 0.07 * Math.max(0, Math.sin(st.t * 9)) * (st.t < 1.6 ? 1 : 0); if (st.t > 1.7) { st.ph = 'jump'; st.t = 0; sound('splash', BOB); for (let i = 0; i < 14; i++) addP.spawn(BOB.x, 0.1, BOB.z, (Math.random() - 0.5) * 1.6, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.6, 0.9, 0.12, COL.drop, 0.9, 0, 6); } }
      if (st.ph === 'jump') {
        jerk = st.t < 0.8;
        const u = st.t / 1.3; fish.visible = u < 1;
        if (u < 1) { fish.position.set(BOB.x + 0.8 * u, 0.05 + 1.6 * 4 * u * (1 - u) * 0.5 + 0.2 * Math.sin(u * Math.PI), BOB.z - 0.6 * u + 0.3 * Math.sin(u * 6)); fish.rotation.set(-(1 - 2 * u) * 1.1, Math.PI / 2 + 0.6, Math.sin(st.t * 30) * 0.3); }
        else { fish.visible = false; st.ph = 'wait'; st.t = 0; st.next = 9 + Math.random() * 7; for (let i = 0; i < 12; i++) addP.spawn(BOB.x + 0.8, 0.1, BOB.z - 0.6, (Math.random() - 0.5) * 1.4, 1 + Math.random() * 1.4, (Math.random() - 0.5) * 1.4, 0.8, 0.1, COL.drop, 0.9, 0, 6); }
      }
      bob.position.set(BOB.x, bobY, BOB.z);
      pondU.uBob.value.set(BOB.x - POND.x, BOB.z - POND.z);
      if (v) {
        resetS(v.s); v.s.sit = true;
        if (jerk) { v.s.action = 'reach'; v.s.actionT = st.t; }
        v.s.celebrate = st.ph === 'jump' && st.t > 0.5;
        v.s.talking = st.ph === 'bite';
        const near = pdist(pp, SX, SZ) < 4;
        faceV(v, -Math.PI / 2 + (near && st.ph === 'wait' ? clamp(angDiff(-Math.PI / 2, Math.atan2(pp.x - SX, pp.z - SZ)), -0.8, 0.8) : 0), dt, 3);
        v.ch.update(dt, v.s);
      }
      // hengel in wereld-oriëntatie houden (wijst naar de vijver, omhoog)
      _q2.copy(rodQ); if (jerk) _q2.multiply(_q1.setFromAxisAngle(V(1, 0, 0), -0.35 * Math.sin(Math.min(1, st.t / 0.8) * Math.PI)));
      setWorldQuat(rod, _q2);
      rod.updateWorldMatrix(true, false);
      tip.set(0, 1.9, 0).applyMatrix4(rod.matrixWorld);
      const lp = lineGeo.attributes.position; lp.setXYZ(0, tip.x, tip.y, tip.z); lp.setXYZ(1, bob.position.x, bob.position.y + 0.04, bob.position.z); lp.needsUpdate = true;
    });
  }

  // ---- 9. Een poesachtig nachtbeestje dat over het plein scharrelt ----
  {
    const fur = 0x6a5ab8, furL = 0xb8a8ff;
    const bodyG = mergeGeometries([
      paint(new THREE.SphereGeometry(0.13, 9, 7).scale(1, 0.9, 1.7).translate(0, 0.2, 0), (p, n, c) => { c.set(fur).lerp(C(furL), Math.max(0, -n.y) * 0.8); return 0.05; }, 0),
      paint(new THREE.SphereGeometry(0.11, 9, 7).translate(0, 0.33, 0.22), fur, 0.05),
      paint(new THREE.ConeGeometry(0.045, 0.09, 4).translate(-0.06, 0.45, 0.22), fur, 0.05),
      paint(new THREE.ConeGeometry(0.045, 0.09, 4).translate(0.06, 0.45, 0.22), fur, 0.05),
      paint(new THREE.SphereGeometry(0.026, 6, 4).translate(-0.045, 0.35, 0.315), 0x9fff7a, 2.2),
      paint(new THREE.SphereGeometry(0.026, 6, 4).translate(0.045, 0.35, 0.315), 0x9fff7a, 2.2),
      paint(new THREE.SphereGeometry(0.018, 5, 3).translate(0, 0.31, 0.33), 0xff6ad5, 0.6),
      ...[[-0.07, 0.12], [0.07, 0.12], [-0.07, -0.12], [0.07, -0.12]].map(([x, z]) => paint(new THREE.CylinderGeometry(0.028, 0.03, 0.12, 5).translate(x, 0.06, z), fur, 0.05)),
    ], false);
    const tailG = paint(new THREE.CylinderGeometry(0.018, 0.03, 0.32, 5).translate(0, 0.16, 0).rotateX(-0.6), (p, n, c) => { c.set(fur).lerp(C(0x3ff0d0), smooth((p.y - 0.18) / 0.1)); return p.y > 0.2 ? 1.2 : 0.05; }, 0);
    disposables.push(bodyG, tailG);
    const cat = new THREE.Group(); const body = new THREE.Mesh(bodyG, mats.fs); body.castShadow = true; cat.add(body);
    const tail = new THREE.Mesh(tailG, mats.fs); tail.position.set(0, 0.24, -0.2); cat.add(tail);
    root.add(cat);
    // alleen rechte stukken tussen punten die vrij zijn van colliders
    const segClear = (a, b) => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
      for (let k = 0; k <= n; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
        for (const c of colliders) {
          if (c.tag === 'villager') continue;
          if (c.type === 'cyl') { if (c.y1 > 0.05 && Math.hypot(x - c.x, z - c.z) < c.r + 0.18) return false; }
          else if (c.max.y > 0.05 && x > c.min.x - 0.18 && x < c.max.x + 0.18 && z > c.min.z - 0.18 && z < c.max.z + 0.18) return false;
        }
      }
      return true;
    };
    const nbr = CAT_PTS.map((a, i) => CAT_PTS.map((b, j) => j).filter((j) => j !== i && segClear(a, CAT_PTS[j])));
    catGraph = nbr;
    const pickNext = (i) => { const l = nbr[i]; return l.length ? l[(Math.random() * l.length) | 0] : i; };
    const st = { i: 0, j: pickNext(0), u: 0, wait: 2, x: CAT_PTS[0][0], z: CAT_PTS[0][1], yaw: 0, flee: false, sit: 0 };
    cat.position.set(st.x, 0, st.z);
    act('cat', 4, 12, [], [cat], (dt, t, pp) => {
      const dp = pdist(pp, st.x, st.z);
      if (dp < 1.7 && !st.flee) {
        // vlucht naar het punt dat het verst van de speler ligt
        // vlucht naar het buurpunt (vanaf het doel) dat het verst van de speler ligt; de kat loopt altijd langs vrije stukken
        const from = st.wait > 0 ? st.i : st.j;
        let best = from, bd = -1; for (const k of nbr[from]) { const d = Math.hypot(CAT_PTS[k][0] - pp.x, CAT_PTS[k][1] - pp.z); if (d > bd) { bd = d; best = k; } }
        if (st.wait > 0) { st.j = best; } else { st.next = best; }
        st.flee = true; st.wait = 0; sound('meow', cat.position);
      }
      let sp = 0;
      if (st.wait > 0) { st.wait -= dt; st.sit = Math.min(1, st.sit + dt * 2); }
      else {
        const [tx, tz] = CAT_PTS[st.j], dx = tx - st.x, dz = tz - st.z, d = Math.hypot(dx, dz);
        sp = st.flee ? 2.6 : 0.75;
        st.sit = Math.max(0, st.sit - dt * 4);
        if (d < 0.1) {
          st.i = st.j;
          if (st.next !== undefined) { st.j = st.next; st.next = undefined; st.wait = 0; }
          else { st.j = pickNext(st.i); st.wait = st.flee ? 0.8 : 2 + Math.random() * 4; st.flee = false; }
        }
        else { const k = Math.min(d, sp * dt) / d; st.x += dx * k; st.z += dz * k; st.yaw += angDiff(st.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8); }
      }
      const step = sp > 0 ? Math.abs(Math.sin(t * sp * 9)) * 0.025 : 0;
      cat.position.set(st.x, groundH(st.x, st.z) + step - st.sit * 0.05, st.z); cat.rotation.y = st.yaw;
      body.rotation.x = -st.sit * 0.35;
      tail.rotation.set(st.sit * 0.9, Math.sin(t * (sp > 0 ? 6 : 1.8)) * 0.6, 0);
    });
  }
  // ---- 10. Gloeiende slakjes op de put en langs een muur ----
  {
    const sg = mergeGeometries([
      paint(new THREE.CapsuleGeometry(0.03, 0.12, 2, 6).rotateX(Math.PI / 2).translate(0, 0.03, 0), 0xd8c0a0, 0.15),
      paint(new THREE.SphereGeometry(0.06, 8, 6).scale(0.7, 1, 1).translate(0, 0.08, -0.02), (p, n, c) => { const a = Math.atan2(p.y - 0.08, p.z + 0.02); c.set(0xff6ad5).lerp(C(0x3ff0d0), 0.5 + 0.5 * Math.sin(a * 3)); return 0.9; }, 0),
      paint(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 3).rotateX(-0.4).translate(-0.015, 0.07, 0.07), 0xd8c0a0, 0.2),
      paint(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 3).rotateX(-0.4).translate(0.015, 0.07, 0.07), 0xd8c0a0, 0.2),
    ], false);
    const NS = 6, im = new THREE.InstancedMesh(sg, mats.fs, NS); im.castShadow = false; im.frustumCulled = false; root.add(im); disposables.push(sg);
    const H1 = HOUSES[0];
    const snails = [];
    for (let i = 0; i < 4; i++) snails.push({ kind: 'well', a: i * 1.7, sp: 0.06 + i * 0.01 });
    for (let i = 0; i < 2; i++) snails.push({ kind: 'wall', a: H1.door + Math.PI + i * 0.5, sp: 0.03 });
    const m = new THREE.Matrix4();
    act('snails', WELL.x, WELL.z, [], [im], (dt) => {
      snails.forEach((s, i) => {
        s.a += s.sp * dt;
        if (s.kind === 'well') { const r = 1.0, x = WELL.x + Math.sin(s.a) * r, z = WELL.z + Math.cos(s.a) * r; m.compose(_w.set(x, 0.88, z), _q1.setFromEuler(_E.set(0, s.a + Math.PI / 2, 0)), _s1.set(1.3, 1.3, 1.3)); }
        else { const r = H1.r * 1.04, x = H1.x + Math.sin(s.a) * r, z = H1.z + Math.cos(s.a) * r; m.compose(_w.set(x, 0.45 + 0.25 * Math.sin(s.a * 3), z), _q1.setFromEuler(_E.set(0, s.a + Math.PI / 2, -Math.PI / 2 + 0.2, 'YXZ')), _s1.set(1.4, 1.4, 1.4)); }
        im.setMatrixAt(i, m);
      });
      im.instanceMatrix.needsUpdate = true;
    });
  }


  // ---- 9. De Zwammenkroeg: gasten aan tafels (drinken, proosten, kaarten, dobbelen, armworstelen),
  //         darts en sjoelen. Alles in één activiteit (verborgen als je ver weg bent). ----
  {
    const K = KROEG, guests = [], props = [];
    const LOOKS = [[0xc8402a, 0xf2c21a, 0x2a1a10], [0x2a8a5a, 0xd2382a, 0xe8b060], [0x6a4acf, 0x3ad8a0, 0x1a1a22], [0xe07a2a, 0x5fd8ff, 0x8a5a2a],
      [0x3a7aff, 0xfff3a0, 0xd8283a], [0xff6ad5, 0x5fd8ff, 0x7a4cff], [0x4a3a7a, 0xc9a8ff, 0xe6dcff], [0x2f6a4a, 0xffc23a, 0xb8642a]];
    let li = 0;
    const guest = (x, z, yaw, role, extra = {}) => {
      const L = LOOKS[li++ % LOOKS.length];
      const v = mkV({ hoodie: L[0], scarf: L[1], hair: L[2], name: 'kroeggast' }, x, groundH(x, z), z, yaw, role === 'stand' ? 0.28 : 0);
      if (!v) return null;
      const P = { w: 1, gL: [-0.2, 0.37, 0.36, -0.55, 0, 0.75], gR: [0.2, 0.37, 0.36, -0.55, 0, -0.75], wR: V(), wRw: 0, wL: V(), wLw: 0, mo: 0, eye: 1, eyeS: 1, hrx: 0, hry: 0, hrz: 0, lx: 0, lz: 0, tw: 0, udy: 0, brow: 0, sy: 0 };
      const g = { v, P, role, ph: rb() * 6, next: 2 + rb() * 6, t: -1, cheer: 0, ...extra };
      v.s.sit = role !== 'stand'; v.s.pose = P;
      guests.push(g); return g;
    };
    // mok (18+) of milkshake/ijsje (kinderversie) in de rechterwant
    const mugGeo = kids
      ? mergeGeometries([paint(new THREE.CylinderGeometry(0.05, 0.035, 0.13, 8).translate(0, 0.065, 0), 0xffb0e0, 0.4), paint(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4).rotateZ(0.3).translate(0.02, 0.16, 0), 0xffffff, 0.2)])
      : mergeGeometries([paint(new THREE.CylinderGeometry(0.055, 0.05, 0.14, 8).translate(0, 0.07, 0), 0xe8c070, 0.35), paint(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 8).translate(0, 0.15, 0), 0xfff8f0, 0.3), paint(new THREE.TorusGeometry(0.035, 0.01, 4, 8, Math.PI).rotateZ(-Math.PI / 2).translate(0.06, 0.07, 0), 0xd8b060, 0.2)]);
    disposables.push(mugGeo);
    const giveMug = (g) => { const m = new THREE.Mesh(mugGeo, mats.fs); if (canAttach(g.v)) { g.v.ch.attach('handR', m); g.mug = m; } };
    const mouthOf = (v, out) => { const m = v._mouth || (v._mouth = v.ch.root.getObjectByName('mouth')?.parent); if (m) { m.updateWorldMatrix(true, false); return out.setFromMatrixPosition(m.matrixWorld); } return out.copy(v.ch.root.position).setY(v.ch.root.position.y + 0.6); };
    const set6 = (a, x, y, z, rx, ry, rz) => { a[0] = x; a[1] = y; a[2] = z; a[3] = rx; a[4] = ry; a[5] = rz; };
    const mix6 = (a, k, x, y, z, rx, ry, rz) => { a[0] += (x - a[0]) * k; a[1] += (y - a[1]) * k; a[2] += (z - a[2]) * k; a[3] += (rx - a[3]) * k; a[4] += (ry - a[4]) * k; a[5] += (rz - a[5]) * k; };
    const sst = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    const baseSit = (g, t) => { const P = g.P; P.wRw = P.wLw = 0; P.mo = 0; P.eye = 1; P.hrx = 0.02; P.hry = Math.sin(t * 0.4 + g.ph) * 0.15; P.hrz = Math.sin(t * 0.7 + g.ph) * 0.05; P.lx = 0; P.udy = 0;
      set6(P.gL, -0.2, 0.42 + Math.sin(t * 2 + g.ph) * 0.01, 0.4, -0.55, 0, 0.75); set6(P.gR, 0.22, 0.5, 0.42, -0.7, 0, -0.5); };
    const _m = V(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
    // drinken: mok naar de mond, hoofd achterover; mok blijft rechtop behalve tijdens de slok
    function drink(g, t, dt) {
      const P = g.P; g.next -= dt;
      if (g.t < 0 && g.next <= 0) { g.t = 0; g.next = 5 + rb() * 6; }
      let k = 0;
      if (g.t >= 0) { g.t += dt; const u = g.t; k = sst(0, 0.5, u) * (1 - sst(1.6, 2.1, u)); if (u > 2.2) g.t = -1; }
      if (k > 0) { mix6(P.gR, k, 0.1, 0.85, 0.5, -1.3, 0, 0.4); mouthOf(g.v, P.wR); P.wR.y -= 0.03; P.wR.addScaledVector(_m.set(Math.sin(g.v.yaw), 0, Math.cos(g.v.yaw)), 0.05); P.wRw = k; P.hrx -= 0.3 * k; P.eye = 1 - 0.6 * k; }
      if (g.mug) { _e.set(-1.2 * k, g.v.yaw, 0, 'YXZ'); _q.setFromEuler(_e); setWorldQuat(g.mug, _q); }
    }
    function cheer(g, t) { const c = g.cheer; if (c <= 0) return; const P = g.P, j = Math.abs(Math.sin(t * 9)); mix6(P.gR, c, 0.3, 1.1 + 0.05 * j, 0.35, -1.6, 0, -0.4); mix6(P.gL, c * 0.7, -0.4, 0.9 + 0.05 * j, 0.3, -1.2, 0, 0.6); P.mo = 0.7 * c; P.hrx -= 0.2 * c; P.udy += 0.02 * j * c; if (g.mug) { _q.setFromEuler(_e.set(0, g.v.yaw, 0, 'YXZ')); setWorldQuat(g.mug, _q); } }

    // gasten: drinkers aan de tafels + aan de bar
    const T = kroeg.tables;
    const drinkers = [];
    [[0, 0], [1, 2], [5, 0], [6, 1]].forEach(([ti, si]) => { const st = T[ti]?.seats[si]; if (!st) return; const g = guest(st.x, st.z, st.yaw, 'drink'); if (g) { giveMug(g); drinkers.push(g); } });
    [2, 7].forEach((i) => { const st = kroeg.counterStools[i]; if (!st) return; const g = guest(st.x, st.z, st.yaw, 'drink'); if (g) { giveMug(g); g.v.ch.root.position.y += 0.33; drinkers.push(g); } });
    // kaarten (tafel 2): kaartwaaier in de linkerwant, om beurten een kaart op tafel slaan
    const cardGeo = paint(new THREE.BoxGeometry(0.07, 0.1, 0.004), 0xfff8f0, 0.25); disposables.push(cardGeo);
    const cardT = T[2], cardPlayers = cardT ? cardT.seats.map((st) => guest(st.x, st.z, st.yaw, 'cards')).filter(Boolean) : [];
    const pile = [];
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(cardGeo, mats.fs); c.visible = false; c.rotation.set(-Math.PI / 2, 0, rb() * TAU); if (cardT) c.position.set(cardT.x + RB(-0.15, 0.15), 0.81 + i * 0.004, cardT.z + RB(-0.15, 0.15)); root.add(c); pile.push(c); props.push(c); }
    for (const g of cardPlayers) { if (!canAttach(g.v)) continue; const fan = new THREE.Group(); for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(cardGeo, mats.fs); c.position.set(-0.03 + k * 0.02, 0.04, 0); c.rotation.z = -0.4 + k * 0.25; fan.add(c); } g.v.ch.attach('handL', fan); g.fan = fan; }
    let cardTurn = 0, cardT0 = 2, pileN = 0;
    // dobbelen (tafel 3): schudden, gooien, juichen of balen
    const dieGeo = paint(new THREE.BoxGeometry(0.07, 0.07, 0.07), 0xfff8f0, 0.5); disposables.push(dieGeo);
    const diceT = T[3], dicers = diceT ? diceT.seats.slice(0, 2).map((st) => guest(st.x, st.z, st.yaw, 'dice')).filter(Boolean) : [];
    const dice = [0, 1].map(() => { const d = new THREE.Mesh(dieGeo, mats.fs); if (diceT) d.position.set(diceT.x, 0.84, diceT.z); root.add(d); props.push(d); return d; });
    const diceSt = { t: 0, who: 0, from: V(), to: [V(), V()] };
    // armworstelen (tafel 4): twee gasten tegenover elkaar, handen samen, heen en weer tot iemand wint
    const armT = T[4], arm = [];
    if (armT) { const a0 = Math.atan2(armT.seats[0].x - armT.x, armT.seats[0].z - armT.z); for (const sd of [0, Math.PI]) { const x = armT.x + Math.sin(a0 + sd) * 1.15, z = armT.z + Math.cos(a0 + sd) * 1.15; const g = guest(x, z, Math.atan2(armT.x - x, armT.z - z), 'arm'); if (g) arm.push(g); } }
    const armSt = { t: 0, win: 0 };
    // darts: staande speler gooit pijltjes in de paddenstoel-schijf
    const dartGeo = paint(new THREE.ConeGeometry(0.02, 0.16, 5).rotateX(Math.PI / 2), 0xd2382a, 0.4); disposables.push(dartGeo);
    const DB = kroeg.dartBoard, darter = DB ? guest(DB.thrower.x, DB.thrower.z, DB.thrower.yaw, 'stand') : null;
    const darts = [0, 1, 2].map(() => { const d = new THREE.Mesh(dartGeo, mats.fs); d.visible = false; root.add(d); props.push(d); return d; });
    const dartSt = { t: 0, n: 0, fly: null };
    // sjoelen: staande speler duwt een schijf over de lange bak
    const SB = kroeg.shuffle, puck = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12), 0x3a7aff, 0.6), mats.fs); disposables.push(puck.geometry);
    const sDir = SB ? V(Math.sin(SB.yaw + Math.PI / 2), 0, Math.cos(SB.yaw + Math.PI / 2)) : V();
    const slider = SB ? guest(SB.x - sDir.x * 2.9, SB.z - sDir.z * 2.9, Math.atan2(sDir.x, sDir.z), 'stand') : null;
    if (SB) { root.add(puck); props.push(puck); }
    const shufSt = { t: 0, d: 0 };

    act('kroeg', K.x, K.z, guests.map((g) => g.v), props, (dt, t, pp) => {
      for (const g of guests) baseSit(g, t);
      // drinken + af en toe samen proosten
      for (const g of drinkers) drink(g, t, dt);
      if (rb() < dt * 0.12 && drinkers.length > 1) { const a = drinkers[(rb() * drinkers.length) | 0]; for (const g of drinkers) if (Math.hypot(g.v.ch.root.position.x - a.v.ch.root.position.x, g.v.ch.root.position.z - a.v.ch.root.position.z) < 3) g.cheer = 1; sound('clink', a.v.ch.root.position); }
      for (const g of guests) { if (g.cheer > 0) { cheer(g, t); g.cheer = Math.max(0, g.cheer - dt * 0.6); } }
      // kaarten
      if (cardT && cardPlayers.length) {
        cardT0 -= dt;
        for (let i = 0; i < cardPlayers.length; i++) { const g = cardPlayers[i], P = g.P; set6(P.gL, -0.12, 0.7, 0.42, -1.0, 0, 0.9); P.hrx += 0.12; if (g.fan) { _q.setFromEuler(_e.set(0.4, g.v.yaw + Math.PI, 0, 'YXZ')); setWorldQuat(g.fan, _q); } }
        const g = cardPlayers[cardTurn % cardPlayers.length], u = 2 - cardT0;
        if (cardT0 < 0.6) { const k = sst(0.6, 0.3, cardT0) * sst(-0.2, 0.05, cardT0 + 0.2); mix6(g.P.gR, Math.min(1, k), 0.05, 0.9, 0.6, -1.4, 0, 0); g.P.wR.set(cardT.x, 0.88, cardT.z); g.P.wRw = Math.min(1, k); }
        if (cardT0 <= 0) { cardT0 = 1.6 + rb() * 1.5; cardTurn++; const c = pile[pileN % pile.length]; c.visible = true; c.rotation.z = rb() * TAU; pileN++; sound('pop', c.position); if (pileN % 7 === 0) { for (const q of pile) q.visible = false; for (const p2 of cardPlayers) p2.cheer = 0.8; } }
        void u;
      }
      // dobbelen
      if (diceT && dicers.length) {
        diceSt.t += dt; const g = dicers[diceSt.who % dicers.length], u = diceSt.t;
        if (u < 1.2) { const sh = Math.sin(t * 28) * 0.06; mix6(g.P.gR, sst(0, 0.3, u), 0.05 + sh, 0.95, 0.55, -1.0, 0, 0); for (const d of dice) d.visible = false; }
        else if (u < 1.9) { const k = (u - 1.2) / 0.7; dice.forEach((d, i) => { d.visible = true; d.position.set(diceT.x + (i - 0.5) * 0.2 * k + Math.sin(g.v.yaw) * 0.4 * (1 - k), 0.84 + Math.sin(k * Math.PI) * 0.35, diceT.z + Math.cos(g.v.yaw) * 0.4 * (1 - k) + (i - 0.5) * 0.1); d.rotation.set(k * 9 + i, k * 7, k * 5); }); if (u - dt < 1.9 && u >= 1.9 - dt) sound('thud', dice[0].position); }
        else if (u < 1.95) { /* geland */ }
        else if (u > 4.2) { diceSt.t = 0; diceSt.who++; if (rb() < 0.5) g.cheer = 1; else { g.P.hrx += 0.4; } }
      }
      // armworstelen
      if (arm.length === 2) {
        armSt.t += dt; const u = armSt.t, sw = u < 6 ? Math.sin(u * 2.3) * 0.12 * (1 - u / 7) + Math.sin(u * 7) * 0.02 : (armSt.win ? 1 : -1) * Math.min(0.35, (u - 6) * 1.2);
        const ax = arm[1].v.ch.root.position.x - arm[0].v.ch.root.position.x, az = arm[1].v.ch.root.position.z - arm[0].v.ch.root.position.z, al = Math.hypot(ax, az) || 1;
        const px = -az / al, pz = ax / al;
        for (const g of arm) { mix6(g.P.gR, 1, 0.1, 0.75, 0.55, -0.9, 0, 0); g.P.wR.set(armT.x + px * sw, 0.95, armT.z + pz * sw); g.P.wRw = 1; g.P.lx += 0.12; g.P.mo = 0.2 + 0.15 * Math.abs(Math.sin(t * 6)); g.P.eye = 0.6; }
        if (u > 6 && u - dt <= 6) armSt.win = rb() < 0.5 ? 1 : 0;
        if (u > 6.5 && u - dt <= 6.5) { arm[armSt.win].cheer = 1; sound('thud', arm[0].v.ch.root.position); }
        if (u > 9) armSt.t = 0;
      }
      // darts
      if (darter && DB) {
        dartSt.t += dt; const u = dartSt.t, P = darter.P;
        set6(P.gL, -0.35, 0.55, 0.2, 0, 0, 0.4); set6(P.gR, 0.3, 0.6, 0.15, 0, 0, -0.4);
        const wind = sst(0.2, 0.7, u) * (1 - sst(0.75, 0.85, u)), thr = sst(0.75, 0.85, u) * (1 - sst(1.2, 1.6, u));
        mix6(P.gR, wind, 0.25, 1.15, -0.05, -0.6, 0, -0.3); mix6(P.gR, thr, 0.2, 1.05, 0.55, -1.4, 0, -0.2);
        if (u > 0.8 && !dartSt.fly) { const d = darts[dartSt.n % 3]; d.visible = true; dartSt.fly = { d, t: 0, a: darter.v.ch.getAnchor ? darter.v.ch.getAnchor('handR', V()) : darter.v.ch.root.position.clone().setY(1.1), b: DB.p.clone().add(V(RB(-0.25, 0.25), RB(-0.25, 0.25), 0)) }; }
        if (dartSt.fly) { const f = dartSt.fly; f.t = Math.min(1, f.t + dt / 0.45); f.d.position.copy(f.a).lerp(f.b, f.t); f.d.position.y += Math.sin(f.t * Math.PI) * 0.35; f.d.lookAt(f.b); if (f.t >= 1 && !f.done) { f.done = true; sound('pop', f.b); } }
        if (u > 2.6) { dartSt.t = 0; dartSt.fly = null; dartSt.n++; if (dartSt.n % 3 === 0) { for (const d of darts) d.visible = false; darter.cheer = 0.8; } }
      }
      // sjoelen
      if (slider && SB) {
        shufSt.t += dt; const u = shufSt.t, P = slider.P;
        set6(P.gL, -0.35, 0.55, 0.2, 0, 0, 0.4); P.lx += 0.25 * sst(0.2, 0.6, u) * (1 - sst(1.0, 1.4, u));
        mix6(P.gR, sst(0.2, 0.6, u) * (1 - sst(1.0, 1.4, u)), 0.15, 0.62, 0.7, -0.5, 0, 0);
        if (u < 0.9) shufSt.d = 0.4 * sst(0.3, 0.9, u);
        else { if (!shufSt.go) { shufSt.go = 2.2 + rb() * 1.6; } shufSt.d = Math.min(shufSt.go, shufSt.d + dt * Math.max(0.2, (shufSt.go - shufSt.d) * 2.5)); }
        puck.position.set(SB.x + sDir.x * (shufSt.d - 2.1), 0.76, SB.z + sDir.z * (shufSt.d - 2.1));
        if (u > 5) { shufSt.t = 0; shufSt.go = 0; if (shufSt.d > 3.1) slider.cheer = 1; }
      }
      for (const g of guests) g.v.ch.update(dt, g.v.s);
    });
  }

  // =========================================================================
  // Update
  // =========================================================================
  const _pp = V();
  let shadowCheckT = 0;
  function update(dt, t, playerPos) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const pp = playerPos ? _pp.copy(playerPos) : _pp.copy(SQ);
    for (const A of acts) {
      const d = pdist(pp, A.c.x, A.c.z);
      const vis = A.vis ? d < 62 : d < 56;      // ver weg: niet tekenen — pas waar de mist ze al grotendeels verbergt (was 40 m: zichtbaar 'ploppen')
      if (vis !== A.vis) { A.vis = vis; for (const o of A.objs) o.visible = vis; }
      if (!vis) continue;
      A.acc += dt;
      const every = d > 44 ? 4 : d > 32 ? 3 : d > 18 ? 2 : 1;
      A.frame = (A.frame + 1) % every;
      if (A.frame !== 0) continue;
      const step = Math.min(A.acc, 0.12); A.acc = 0;
      try { A.tick(step, t, pp); } catch (err) { console.warn('village activity ' + A.name, err); A.tick = () => {}; }
    }
    // schaduwen van dorpelingen alleen dichtbij
    shadowCheckT -= dt;
    if (shadowCheckT <= 0) {
      shadowCheckT = 0.25;
      for (const v of villagers) {
        const on = pdist(pp, v.ch.root.position.x, v.ch.root.position.z) < 8;
        if (on !== v.shadow) { v.shadow = on; for (const m of v.meshes) m.castShadow = on; }
      }
    }
    // rook uit de schoorstenen
    for (const s of smokeSrc) {
      if (pdist(pp, s.p.x, s.p.z) > 70) continue;
      s.acc += dt;
      while (s.acc > 0.34) {
        s.acc -= 0.34;
        normP.spawn(s.p.x + (Math.random() - 0.5) * 0.15, s.p.y, s.p.z + (Math.random() - 0.5) * 0.15, 0.18 + Math.random() * 0.1, 0.5 + Math.random() * 0.2, 0.06, 5.5, 0.5, COL.smoke, 0.2, 3.8, -0.02, 0.15);
      }
    }
    // kampvuur: magische vlammen + vonken
    const dF = pdist(pp, SQ.x, SQ.z);
    if (dF < 55) {
      fireAcc += dt;
      while (fireAcc > 0.05) {
        fireAcc -= 0.05;
        const a = Math.random() * TAU, r = Math.random() * 0.6;
        const c = Math.random(); cTmp.copy(c < 0.45 ? COL.flameC : c < 0.75 ? COL.flameP : COL.flameG);
        addP.spawn(SQ.x + Math.cos(a) * r, 0.5 + Math.random() * 0.6, SQ.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.3, 1.0 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3, 0.75 + Math.random() * 0.4, 0.7 + Math.random() * 0.5, cTmp, 0.55, -0.6, -0.3, 0.6);
        if (Math.random() < 0.3) addP.spawn(SQ.x + Math.cos(a) * r, 1.0, SQ.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.8, 1.6 + Math.random() * 1.4, (Math.random() - 0.5) * 0.8, 2.0 + Math.random(), 0.09, COL.ember, 1.0, -0.5, 0.15, 0.5);
      }
    }
    fireLight.intensity = 16 * (0.86 + 0.08 * Math.sin(t * 11.3) + 0.06 * Math.sin(t * 23.7 + 1.3));
    // binnenlicht: naar het dichtstbijzijnde huis (één PointLight voor alle interieurs)
    let best = null, bd = 13;
    for (const I of interiors) { const d = pdist(pp, I.center.x, I.center.z); if (d < bd) { bd = d; best = I; } }
    if (best) {
      const L = lampSpots.find((l) => l.house === best.id), h = hearths.find((l) => l.house === best.id);
      if (L) inLight.position.copy(L.p);
      inLight.intensity = 7 * smooth((13 - bd) / 4) * (0.92 + 0.08 * Math.sin(t * 9.1));
      if (h) {
        h.acc += dt;
        while (h.acc > 0.08) { h.acc -= 0.08; addP.spawn(h.p.x + (Math.random() - 0.5) * 0.5, h.p.y, h.p.z + (Math.random() - 0.5) * 0.15, 0, 0.5 + Math.random() * 0.4, 0, 0.55, 0.3 + Math.random() * 0.2, Math.random() < 0.6 ? COL.hearth : COL.flameG, 0.8, -0.6); }
      }
    } else inLight.intensity = 0;
    laundryU.uTime.value = t; pondU.uTime.value = t;
    if (fireflies) try { fireflies.update(dt, t); } catch { /* */ }
    addP.update(dt, t); normP.update(dt, t);
  }
  let fireAcc = 0;

  function dispose() {
    for (const v of villagers) try { v.ch.dispose?.(); } catch { /* */ }
    root.traverse((o) => { if ((o.isMesh || o.isPoints) && !disposables.includes(o.geometry) && o.geometry && !String(o.name).startsWith('prop_')) { if (staticMeshes.includes(o) || instMeshes.includes(o) || extraInst.includes(o)) o.geometry.dispose(); } });
    for (const d of disposables) try { d.dispose(); } catch { /* */ }
    addP.dispose(); normP.dispose();
    for (const b of bbMeshes) { b.geometry.dispose(); }
    scene.remove(root);
  }

  const contains = (x, z) => (x >= REGION.x0 && x <= REGION.x1 && z >= REGION.z0 && z <= REGION.z1) || (x >= BACK.x0 && x <= BACK.x1 && z >= BACK.z0 && z <= BACK.z1);
  const npcs = NPCS.map((n) => ({ ...n, position: V(n.position.x, groundH(n.position.x, n.position.z), n.position.z), lines: n.lines.slice() }));
  const api = {
    name: 'Zwammendorp',
    root,
    contains,
    groundHeight: (x, z) => groundH(x, z),
    colliders, npcs, interiors, update, dispose,
    onSound: null,              // optioneel: main kan (name, pos) koppelen: 'creak','thud','pop','grow','splash','meow'
    spots: { square: SQ.clone(), campfire: SQ.clone(), saw: SAW.clone(), laundry: V(-26, 0, LAUNDRY.z), table: TABLE.clone(), pond: POND.clone(), well: WELL.clone(),
      stall: V(9.7, 0, 10), sweeper: V(-5.35, 0, 50), waver: V(7.6, 0, 49), welcomeSign: V(10.5, 0, -3.2), signpost: V(-9.6, 0, -2.4),
      portalSuggest: [V(14, 0, 14), V(-16, 0, 13)],
      kroeg: { center: V(KROEG.x, 0, KROEG.z), barman: V(kroeg.barman.x, 0, kroeg.barman.z), barmanYaw: kroeg.barman.yaw, jukebox: kroeg.jukebox?.clone() || V(KROEG.x, 0, KROEG.z), radius: KR.cap,
        tables: kroeg.tables.map((t) => V(t.x, 0, t.z)), dart: kroeg.dartBoard?.p.clone(), dartThrower: kroeg.dartBoard ? V(kroeg.dartBoard.thrower.x, 0, kroeg.dartBoard.thrower.z) : null, shuffle: kroeg.shuffle ? V(kroeg.shuffle.x, 0, kroeg.shuffle.z) : null },   // vrije plekken (≥2.6 m) voor het dorps-spiraalpoortje van world.js
      doors: HOUSES.filter((H) => H.enter).map((H) => ({ id: H.id, door: V(H.x + Math.sin(H.door) * (H.r + 0.5), 0, H.z + Math.cos(H.door) * (H.r + 0.5)), center: V(H.x, 0, H.z) })) },
    debug: { solids, houses: HOUSES, berryRoute: BERRY_ROUTE, catPts: CAT_PTS, get catGraph() { return catGraph; }, sawA: SAW_A, sawB: SAW_B, villagers, acts, staticMeshes, instMeshes, halos: halos.length,
      laundryLane: { x0: LAUNDRY.x0 + 0.5, x1: LAUNDRY.x1 - 0.5, z: LAUNDRY.z - 0.45 }, sweepLane: { x: -5.35, z0: 46.6, z1: 50.0 }, kidsLoop: { c: SQ.clone(), r0: 5.05, r1: 5.95 } },
  };
  return api;
}
