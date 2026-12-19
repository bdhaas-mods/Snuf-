// env.js — herbruikbare magische-jungle props + effecten (nacht, alles reusachtig en gloeiend)
// Art direction: violet/indigo dominant, blauw + roze accenten, neon paddenstoelen, turquoise beek.
// Alle props: oorsprong aan de voet (y=0), 1–3 draw calls per prop (merged geometry, vertex colours,
// gedeeld materiaal met per-vertex 'glow' attribuut voor emissive gloed).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Palet
// ---------------------------------------------------------------------------
const PAL = {
  violet: 0x7a4cff, lilac: 0xc9a8ff, indigo: 0x3a2a8f, pink: 0xff6ad5, blue: 0x5f7dff,
  cyan: 0x5fd8ff, teal: 0x3ff0d0, gold: 0xfff3a0, lime: 0xc8ff7a, orange: 0xff8a3a, red: 0xff3a5a,
  moss: 0x2f8a6a, bark: 0x2e2246, white: 0xffffff,
};

// ---------------------------------------------------------------------------
// Kleine helpers
// ---------------------------------------------------------------------------
function mulberry(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function makeRng(seed) { return mulberry(seed == null ? (Math.random() * 1e9) | 0 : seed); }
function hash3(x, y, z) { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
const _c = new THREE.Color();
const col = (h) => new THREE.Color(h);
const _Y = new THREE.Vector3(0, 1, 0);

/** cilinder/kegel van punt a naar b */
function limbGeo(a, b, r0, r1, seg = 6, hseg = 1, open = false) {
  const dir = new THREE.Vector3().subVectors(b, a); const len = Math.max(1e-4, dir.length());
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, hseg, open);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_Y, dir.normalize()));
  g.translate(a.x, a.y, a.z); return g;
}
function blobGeo(r, sx, sy, sz, x, y, z, w = 8, h = 6) {
  return new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
}
/** plat lintje van a naar b (breedte w), voorkant naar beneden */
function gillStrip(a, b, w) {
  const d = new THREE.Vector3().subVectors(b, a), side = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(w / 2);
  const p = [a.x - side.x, a.y, a.z - side.z, a.x + side.x, a.y, a.z + side.z, b.x + side.x, b.y, b.z + side.z, b.x - side.x, b.y, b.z - side.z];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  // winding zodat de normaal naar -Y wijst
  const n = new THREE.Vector3().crossVectors(new THREE.Vector3(p[3] - p[0], p[4] - p[1], p[5] - p[2]), new THREE.Vector3(p[6] - p[0], p[7] - p[1], p[8] - p[2]));
  g.setIndex(n.y < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]); g.computeVertexNormals(); return g;
}
/** klein gloeiend bolletje: octaëder (8 driehoeken) — op speelafstand niet te onderscheiden van een bol */
function dotGeo(r) { return new THREE.OctahedronGeometry(r, 0); }
/** geometrie draaien zodat lokale +Y naar `normal` wijst, dan verplaatsen */
function orientTo(g, normal, pos) {
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_Y, normal.clone().normalize()));
  g.translate(pos.x, pos.y, pos.z); return g;
}
/** vertices verschuiven met positie-hash (waterdicht omdat gedeelde posities gelijke offset krijgen) */
function jitter(g, amt, sy = 1) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 1000) / 1000, ky = Math.round(y * 1000) / 1000, kz = Math.round(z * 1000) / 1000;
    p.setXYZ(i, x + (hash3(kx, ky, kz) - 0.5) * amt, y + (hash3(ky, kz, kx) - 0.5) * amt * sy, z + (hash3(kz, kx, ky) - 0.5) * amt);
  }
  g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------------------
// Gedeelde prop-materialen: MeshStandard + vertexColors + per-vertex 'glow' → emissive
// ---------------------------------------------------------------------------
const _mats = {};
function propMaterial(doubleSide = false) {
  const key = doubleSide ? 'ds' : 'fs';
  if (_mats[key]) return _mats[key];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.0,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  m.customProgramCacheKey = () => 'envprop_' + key;
  _mats[key] = m; return m;
}

/** Verzamelt onderdelen en voegt ze samen tot één mesh. */
class PropBuilder {
  constructor() { this.geos = []; }
  /**
   * color: hex/Color, of fn(localPos, localNormal, outColor) -> glow
   * opts: { matrix, flat }
   */
  add(geo, color, glow = 0, opts = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (opts.flat || !g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    const ca = new Float32Array(n * 3), ga = new Float32Array(n);
    const P = g.attributes.position, N = g.attributes.normal;
    const p = new THREE.Vector3(), nn = new THREE.Vector3(), c = new THREE.Color();
    const base = typeof color === 'function' ? null : col(color);
    for (let i = 0; i < n; i++) {
      let gv = glow;
      if (base) c.copy(base);
      else { p.fromBufferAttribute(P, i); nn.fromBufferAttribute(N, i); c.setRGB(1, 1, 1); const r = color(p, nn, c); if (r != null) gv = r; }
      ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; ga[i] = gv;
    }
    g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(ga, 1));
    if (opts.matrix) g.applyMatrix4(opts.matrix);
    this.geos.push(g); return this;
  }
  build(doubleSide = false, shadows = true) {
    const g = mergeGeometries(this.geos, false);
    this.geos.forEach((x) => x.dispose());
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, propMaterial(doubleSide));
    m.castShadow = shadows; m.receiveShadow = true; return m;
  }
}

// ---------------------------------------------------------------------------
// Textures
// ---------------------------------------------------------------------------
// reach (optioneel, standaard 1): <1 = dezelfde gloed maar strakker in de textuur gepakt; de gebruiker tekent
// het vlak/punt dan reach× zo groot → identiek beeld, alleen de vrijwel onzichtbare buitenste rand (<2% helderheid)
// valt weg en er worden (1-reach²) minder pixels geblend.
export function makeGlowTexture(inner = '#fff', outer = 'rgba(0,0,0,0)', reach = 1) {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const RG = S / 2 / reach;
  let gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, RG);
  gr.addColorStop(0, inner); gr.addColorStop(0.15, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  // zachte alpha-falloff over elk kleurpaar heen
  g.globalCompositeOperation = 'destination-in';
  gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, RG);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.25, 'rgba(0,0,0,0.55)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.15)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _glowTex = null;
function glowTex() { return _glowTex || (_glowTex = makeGlowTexture()); }
// strakke variant voor eigen deeltjes/vlakken: teken GLOW_REACH× zo groot → zelfde beeld, ~36% minder overdraw
const GLOW_REACH = 0.8;
let _glowTexT = null;
function glowTexTight() { return _glowTexT || (_glowTexT = makeGlowTexture('#fff', 'rgba(0,0,0,0)', GLOW_REACH)); }

const _spriteMats = new Map();
function glowSprite(color, scale, opacity = 0.5) {
  const key = color + '_' + opacity;
  let m = _spriteMats.get(key);
  if (!m) { m = new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: true }); _spriteMats.set(key, m); }
  const s = new THREE.Sprite(m); s.scale.setScalar(scale); return s;
}

// ---------------------------------------------------------------------------
// Puntdeeltjes-shader (grootte in wereld-eenheden, additief, fog-fade)
// ---------------------------------------------------------------------------
const PT_VERT = `
attribute float aSize; attribute float aAlpha; attribute vec3 color;
uniform float uScale; uniform float uSizeMul;
varying vec3 vColor; varying float vAlpha;
#include <fog_pars_vertex>
void main(){
  vColor = color; vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = min(128.0 * ${GLOW_REACH.toFixed(3)}, aSize * uSizeMul * uScale / max(0.05, -mvPosition.z));
  #include <fog_vertex>
}`;
const PT_FRAG = `
uniform sampler2D map; varying vec3 vColor; varying float vAlpha;
#include <fog_pars_fragment>
void main(){
  vec4 tx = texture2D(map, gl_PointCoord);
  float a = tx.a * vAlpha;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    a *= 1.0 - fogFactor * 0.9;
  #endif
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * tx.rgb, a);
  #include <colorspace_fragment>
}`;
function pointsMaterial(vert = PT_VERT, extraUniforms = {}, blending = THREE.AdditiveBlending, fog = true) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, uScale: { value: 600 },
      uSizeMul: { value: 1 }, uTime: { value: 0 }, ...extraUniforms }]),
    vertexShader: vert, fragmentShader: PT_FRAG, transparent: true, depthWrite: false, blending, fog,
  });
}
/** per frame de juiste pixelschaal voor puntgrootte zetten */
function attachScale(obj, mat) {
  obj.onBeforeRender = (r, s, cam) => {
    const h = r.domElement.height || 800;
    mat.uniforms.uScale.value = cam.isPerspectiveCamera ? h / (2 * Math.tan(cam.fov * Math.PI / 360)) : h * 0.05;
  };
}

/** upload-bereik toevoegen; nog niet geüpload (niet gerenderd)? dan het bestaande bereik uitbreiden */
function addRange(attr, R, start, count) {
  if (attr.updateRanges.length === 0) { R.start = start; R.count = count; attr.updateRanges.push(R); }
  else { const end = Math.max(R.start + R.count, start + count); R.start = Math.min(R.start, start); R.count = end - R.start; }
  attr.needsUpdate = true;
}
/** gepoolde deeltjes (ringbuffer) */
class ParticlePool {
  constructor(scene, max, { gravity = 0, drag = 0, mode = 'shrink', blending = THREE.AdditiveBlending, tex } = {}) {
    this.max = max; this.gravity = gravity; this.drag = drag; this.mode = mode; this.next = 0; this.alive = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max); this.a0 = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = pointsMaterial(PT_VERT, {}, blending);
    this.mat.uniforms.map.value = tex || glowTexTight();
    if (!tex) this.mat.uniforms.uSizeMul.value = GLOW_REACH;
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    attachScale(this.points, this.mat); scene.add(this.points); this.dirty = true;
    // alleen het gewijzigde stuk van de buffers uploaden (vooraf gemaakte range-objecten: geen allocaties per frame)
    this.rng = { p: { start: 0, count: 0 }, s: { start: 0, count: 0 }, a: { start: 0, count: 0 }, c: { start: 0, count: 0 } };
    this.cLo = max; this.cHi = -1;
  }
  spawn(x, y, z, vx, vy, vz, life, size, color, alpha = 1) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    if (this.life[i] <= 0) this.alive++;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size0[i] = size; this.a0[i] = alpha;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.size[i] = size; this.alpha[i] = alpha; this.dirty = true;
    if (i < this.cLo) this.cLo = i; if (i > this.cHi) this.cHi = i;
    this.points.visible = true;
  }
  update(dt) {
    if (this.alive <= 0 && !this.dirty) return;
    dt = Math.min(dt, 0.05);
    const dr = Math.max(0, 1 - this.drag * dt); let alive = 0, lo = this.max, hi = -1;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      if (i < lo) lo = i; hi = i;                       // levend of net gestorven → uploaden
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      alive++;
      const i3 = i * 3;
      this.vel[i3 + 1] += this.gravity * dt;
      this.vel[i3] *= dr; this.vel[i3 + 1] *= dr; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const k = this.life[i] / this.maxLife[i];
      if (this.mode === 'grow') { this.size[i] = this.size0[i] * (1.6 - 0.8 * k); this.alpha[i] = this.a0[i] * Math.sin(Math.PI * k); }
      else { this.size[i] = this.size0[i] * (0.3 + 0.7 * k); this.alpha[i] = this.a0[i] * Math.min(1, k * 2.5) * (0.75 + 0.25 * Math.sin(i * 7.3 + this.life[i] * 40)); }
    }
    this.alive = alive;
    const a = this.points.geometry.attributes, R = this.rng;
    if (hi >= lo) {
      const n = hi - lo + 1;
      addRange(a.position, R.p, lo * 3, n * 3); addRange(a.aSize, R.s, lo, n); addRange(a.aAlpha, R.a, lo, n);
    }
    if (this.cHi >= this.cLo) {   // kleuren veranderen alleen bij spawn
      addRange(a.color, R.c, this.cLo * 3, (this.cHi - this.cLo + 1) * 3);
      this.cLo = this.max; this.cHi = -1;
    }
    this.dirty = alive > 0;
    this.points.visible = alive > 0;   // lege pool: geen draw call (wachtende uploads gaan mee bij de volgende spawn)
  }
}

// ---------------------------------------------------------------------------
// Vuurvliegjes — volledig op de GPU (drift + knipperen in de vertex shader)
// ---------------------------------------------------------------------------
const FF_VERT = `
attribute vec4 aRand; attribute vec3 color;
uniform float uScale; uniform float uSizeMul; uniform float uTime;
varying vec3 vColor; varying float vAlpha;
#include <fog_pars_vertex>
void main(){
  float ph = aRand.x * 6.2831;
  float t = uTime * aRand.y;
  vec3 p = position + vec3(
    sin(t * 0.7 + ph) * 1.3 + sin(t * 1.9 + ph * 3.0) * 0.35,
    sin(t * 0.9 + ph * 2.0) * 0.6 + sin(t * 2.3 + ph) * 0.15,
    cos(t * 0.6 + ph * 1.7) * 1.3 + cos(t * 1.7 + ph) * 0.35);
  float b = sin(uTime * aRand.z + ph * 5.0);
  float blink = 0.12 + 0.88 * smoothstep(-0.3, 0.85, b);
  vColor = color; vAlpha = blink;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = min(96.0 * ${GLOW_REACH.toFixed(3)}, uSizeMul * aRand.w * (0.55 + 0.6 * blink) * uScale / max(0.05, -mvPosition.z));
  #include <fog_vertex>
}`;

export function createFireflies(scene, { count = 200, center = new THREE.Vector3(), radius = 20, height = 6, size = 0.18, colors } = {}) {
  const pal = (colors || [0xfff3a0, 0xfff3a0, 0xc8ff7a, 0xe0b0ff, 0xff9ae0, 0xc9a8ff, 0x9fe8ff]).map(col);
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), rnd = new Float32Array(count * 4), cl = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * radius;
    pos[i * 3] = center.x + Math.cos(a) * r; pos[i * 3 + 1] = center.y + 0.3 + Math.pow(Math.random(), 1.4) * height;
    pos[i * 3 + 2] = center.z + Math.sin(a) * r;
    rnd[i * 4] = Math.random(); rnd[i * 4 + 1] = 0.4 + Math.random() * 0.8; rnd[i * 4 + 2] = 1 + Math.random() * 3;
    rnd[i * 4 + 3] = 0.6 + Math.random() * 0.9;
    const c = pal[(Math.random() * pal.length) | 0]; cl[i * 3] = c.r; cl[i * 3 + 1] = c.g; cl[i * 3 + 2] = c.b;
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  g.boundingSphere = new THREE.Sphere(center.clone().setY(center.y + height / 2), radius + height + 3);
  const mat = pointsMaterial(FF_VERT);
  mat.uniforms.map.value = glowTexTight(); mat.uniforms.uSizeMul.value = size * 2.2 * GLOW_REACH;
  const points = new THREE.Points(g, mat); points.renderOrder = 6;
  attachScale(points, mat); scene.add(points);
  return { points, update(dt, t) { mat.uniforms.uTime.value = t; } };
}

// ---------------------------------------------------------------------------
// Sparkles + waterdruppels
// ---------------------------------------------------------------------------
export function createSparkles(scene, { max = 400 } = {}) {
  const pool = new ParticlePool(scene, max, { gravity: -0.6, drag: 2.2 });
  const defPal = [0xc9a8ff, 0xff6ad5, 0x9fb4ff, 0xffffff, 0xfff3a0, 0x7a4cff, 0x5fd8ff].map(col);
  const tmp = new THREE.Color();
  return {
    points: pool.points,
    burst(pos, n = 20, colors) {
      const pal = colors && colors.length ? colors : null;
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 3.5;
        const q = Math.sqrt(1 - u * u);
        const c = pal ? tmp.set(pal[(Math.random() * pal.length) | 0]) : defPal[(Math.random() * defPal.length) | 0];
        pool.spawn(pos.x, pos.y, pos.z, q * Math.cos(th) * s, Math.abs(u) * s * 0.8 + 1.0, q * Math.sin(th) * s,
          0.6 + Math.random() * 0.7, 0.15 + Math.random() * 0.2, c);
      }
    },
    trail(pos) {
      const c = defPal[(Math.random() * defPal.length) | 0];
      pool.spawn(pos.x + (Math.random() - 0.5) * 0.3, pos.y + (Math.random() - 0.5) * 0.3, pos.z + (Math.random() - 0.5) * 0.3,
        (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.3, 0.1 + Math.random() * 0.08, c);
    },
    update(dt) { pool.update(dt); },
  };
}

export function createWaterDrops(scene, { max = 400 } = {}) {
  const pool = new ParticlePool(scene, max, { gravity: -9.5, drag: 0.4 });
  const pal = [0x9ff4ff, 0xffffff, 0x5fd8ff, 0xc9a8ff, 0x7fe9ff].map(col);
  return {
    points: pool.points,
    splash(pos, n = 20, power = 1) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, h = (0.4 + Math.random() * 1.4) * power;
        pool.spawn(pos.x, pos.y + 0.05, pos.z, Math.cos(a) * h, (2 + Math.random() * 2.8) * power, Math.sin(a) * h,
          0.5 + Math.random() * 0.5, 0.07 + Math.random() * 0.09, pal[(Math.random() * pal.length) | 0]);
      }
    },
    emit(pos, vel, life = 0.8) {
      pool.spawn(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, life, 0.07 + Math.random() * 0.07, pal[(Math.random() * pal.length) | 0]);
    },
    update(dt) { pool.update(dt); },
  };
}

// ---------------------------------------------------------------------------
// Beek / stroom
// ---------------------------------------------------------------------------
function makeWaterTexture() {
  const W = 128, H = 256;
  const layer = (count, wMin, wMax, hMin, hMax, aMin, aMax) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < count; i++) {
      const x = Math.random() * W, y = Math.random() * H, w = wMin + Math.random() * (wMax - wMin), h = hMin + Math.random() * (hMax - hMin);
      const a = aMin + Math.random() * (aMax - aMin);
      for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
        g.save(); g.translate(x + ox, y + oy); g.scale(w, h);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
      }
    }
    return g.getImageData(0, 0, W, H).data;
  };
  const R = layer(70, 1.5, 5, 14, 50, 0.25, 0.7), G = layer(50, 2, 7, 20, 70, 0.2, 0.6), B = layer(90, 3, 9, 3, 9, 0.3, 0.9);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { img.data[i * 4] = R[i * 4]; img.data[i * 4 + 1] = G[i * 4]; img.data[i * 4 + 2] = B[i * 4]; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  return t;
}
let _waterTex = null;

const WATER_VERT = `
attribute float aFade; attribute float aSpeed;
varying vec2 vUv; varying float vFade; varying float vSpeed; varying vec3 vWorld;
#include <fog_pars_vertex>
void main(){
  vUv = uv; vFade = aFade; vSpeed = aSpeed;
  vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WATER_FRAG = `
uniform sampler2D map; uniform float uTime; uniform float uOpacity;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uGlow; uniform vec3 uTint;
varying vec2 vUv; varying float vFade; varying float vSpeed; varying vec3 vWorld;
#include <fog_pars_fragment>
void main(){
  float sp = uTime * vSpeed;
  vec4 a = texture2D(map, vec2(vUv.x, vUv.y * 0.35 - sp * 0.35));
  vec4 b = texture2D(map, vec2(vUv.x * 0.7 + 0.31, vUv.y * 0.6 - sp * 0.6));
  vec4 c = texture2D(map, vec2(vUv.x * 1.3 + 0.57, vUv.y * 0.9 - sp * 0.9));
  float e = abs(vUv.x - 0.5) * 2.0;
  float foam = smoothstep(0.66, 0.97, e + (a.b - 0.5) * 0.35);
  float shimmer = 0.5 + 0.5 * sin(vWorld.x * 3.1 + uTime * 2.0) * sin(vWorld.z * 2.7 - uTime * 1.6);
  vec3 colr = mix(uShallow, uDeep, e * e);
  colr += uGlow * (a.r * 0.55 + b.g * 0.45);
  colr += uTint * c.g * 0.35;
  float spark = pow(a.r * b.g * c.r, 1.5) * 6.0 * shimmer;
  colr += vec3(1.0) * spark;
  colr = mix(colr, uFoam, foam * 0.8);
  colr += uFoam * c.b * 0.25 * smoothstep(0.3, 0.9, b.r);
  float alpha = uOpacity * (0.78 + 0.22 * foam) * (1.0 - smoothstep(0.92, 1.0, e)) * vFade;
  gl_FragColor = vec4(colr, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createStream(scene, { points, width = 3, depth = 0.25, speed = 1.6, groundHeight = null,
  color = 0x18c6e8, glowColor = 0x5fe8ff, tint = 0xb08aff } = {}) {
  if (!points || points.length < 2) throw new Error('createStream: need >= 2 points');
  if (!_waterTex) _waterTex = makeWaterTexture();
  const group = new THREE.Group(); group.name = 'stream'; scene.add(group);

  // --- splits polyline in "runs" en "watervallen" (steile drops) ---
  const runs = [], falls = [];
  let cur = [points[0].clone()];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dy = b.y - a.y, hd = Math.hypot(b.x - a.x, b.z - a.z);
    if (dy < -0.8 && hd < -dy * 1.3) {
      if (cur.length >= 2) runs.push(cur);
      falls.push({ top: a.clone(), bottom: b.clone() });
      cur = [b.clone()];
    } else cur.push(b.clone());
  }
  if (cur.length >= 2) runs.push(cur);

  const pos = [], uv = [], fade = [], spd = [], idx = [];
  const samples = []; // {x,y,z,tx,tz,run}
  const runData = [];
  const COLS = 4;
  const firstStart = points[0], lastEnd = points[points.length - 1];
  const tmpV = new THREE.Vector3();
  for (let r = 0; r < runs.length; r++) {
    const curve = new THREE.CatmullRomCurve3(runs[r], false, 'centripetal');
    const len = curve.getLength(); const N = Math.max(2, Math.ceil(len / 0.5));
    const pts = curve.getSpacedPoints(N);
    const startFree = pts[0].distanceTo(firstStart) < 0.01, endFree = pts[N].distanceTo(lastEnd) < 0.01;
    const base = pos.length / 3; const sStart = samples.length;
    for (let i = 0; i <= N; i++) {
      const p = pts[i], pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(N, i + 1)];
      let tx = pb.x - pa.x, tz = pb.z - pa.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const sx = -tz, sz = tx; const d = (i / N) * len;
      const w = width * (1 + 0.07 * Math.sin(d * 0.9 + r) + 0.04 * Math.sin(d * 2.3));
      let f = 1;
      if (startFree) f = Math.min(f, THREE.MathUtils.smoothstep(d, 0, 1.5));
      if (endFree) f = Math.min(f, THREE.MathUtils.smoothstep(len - d, 0, 1.5));
      for (let j = 0; j <= COLS; j++) {
        const u = j / COLS, o = (u - 0.5) * w;
        const x = p.x + sx * o, z = p.z + sz * o;
        let y = p.y;
        if (groundHeight) { const gh = groundHeight(x, z); if (gh != null) y = gh; }
        pos.push(x, y + 0.03, z); uv.push(u, d / width); fade.push(f); spd.push(speed / width);
      }
      if (i < N) for (let j = 0; j < COLS; j++) {
        const a = base + i * (COLS + 1) + j, b = a + COLS + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      samples.push({ x: p.x, y: p.y + 0.03, z: p.z, tx, tz, w });
    }
    runData.push({ s0: sStart, n: N, len, ds: len / N });
  }

  // --- watervallen: verticale sheet met parabolische boog ---
  const fallInfo = [];
  for (const f of falls) {
    const top = f.top, bot = f.bottom; const Hf = top.y - bot.y;
    let hx = bot.x - top.x, hz = bot.z - top.z; let hl = Math.hypot(hx, hz);
    // flowrichting bij de top
    let dx = hx, dz = hz;
    const prevRun = runs.find((rp) => rp[rp.length - 1].distanceTo(top) < 0.01);
    if (prevRun && prevRun.length >= 2) { const q = prevRun[prevRun.length - 2]; dx = top.x - q.x; dz = top.z - q.z; }
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    if (hl < 0.6) { hx = dx * 0.8; hz = dz * 0.8; hl = 0.8; }
    const sx = -dz, sz = dx; const ROWS = 12; const base = pos.length / 3;
    for (let i = 0; i <= ROWS; i++) {
      const s = i / ROWS; const hf = Math.sqrt(s);
      const cx = top.x + hx * hf, cz = top.z + hz * hf, cy = top.y + 0.03 - Hf * s - 0.03 * s;
      for (let j = 0; j <= COLS; j++) {
        const u = j / COLS; const o = (u - 0.5) * width * (0.92 - 0.1 * s);
        const bulge = Math.sin(u * Math.PI) * 0.12 * s;
        pos.push(cx + sx * o + dx * bulge, cy, cz + sz * o + dz * bulge);
        uv.push(u, -(s * (Hf + hl)) / width); fade.push(1); spd.push(-speed * 2.6 / width);
      }
      if (i < ROWS) for (let j = 0; j < COLS; j++) {
        const a = base + i * (COLS + 1) + j, b = a + COLS + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    fallInfo.push({ top: top.clone(), bottom: new THREE.Vector3(top.x + hx, bot.y, top.z + hz), height: Hf });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aFade', new THREE.Float32BufferAttribute(fade, 1));
  geo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(spd, 1));
  geo.setIndex(idx); geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: null }, uTime: { value: 0 }, uOpacity: { value: 0.88 },
      uDeep: { value: col(0x1a2a9a) }, uShallow: { value: col(color) },
      uFoam: { value: col(0xe8fbff) }, uGlow: { value: col(glowColor).multiplyScalar(0.7) }, uTint: { value: col(tint) },
    }]),
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
  });
  mat.uniforms.map.value = _waterTex;
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2; mesh.receiveShadow = false; group.add(mesh);

  // --- poel + gloed onder elke waterval ---
  if (fallInfo.length) {
    const pg = [];
    for (const f of fallInfo) pg.push(new THREE.CircleGeometry(width * 0.95 * GLOW_REACH, 20).rotateX(-Math.PI / 2).translate(f.bottom.x, f.bottom.y + 0.06, f.bottom.z));
    const pool = new THREE.Mesh(mergeGeometries(pg), new THREE.MeshBasicMaterial({ map: glowTexTight(), color: 0x9ff0ff,
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.renderOrder = 3; group.add(pool);
  }

  // --- bubbels/sparkles drijvend op het water ---
  let totalLen = 0; for (const r of runData) totalLen += r.len;
  const NB = Math.min(220, Math.max(12, Math.round(totalLen * 2)));
  const bg = new THREE.BufferGeometry();
  const bPos = new Float32Array(NB * 3), bCol = new Float32Array(NB * 3), bSize = new Float32Array(NB), bAlpha = new Float32Array(NB);
  const bub = [];
  const bPal = [0xffffff, 0xbff8ff, 0xe0c8ff, 0x7fe9ff, 0xffb8ec].map(col);
  for (let i = 0; i < NB; i++) {
    // kies een run gewogen naar lengte
    let rr = Math.random() * totalLen, ri = 0; while (ri < runData.length - 1 && rr > runData[ri].len) { rr -= runData[ri].len; ri++; }
    bub.push({ r: ri, d: Math.random() * runData[ri].len, lat: (Math.random() - 0.5) * 0.8, sp: 0.6 + Math.random() * 0.8, ph: Math.random() * 6.28 });
    const c = bPal[(Math.random() * bPal.length) | 0]; bCol[i * 3] = c.r; bCol[i * 3 + 1] = c.g; bCol[i * 3 + 2] = c.b;
    bSize[i] = 0.08 + Math.random() * 0.14;
  }
  bg.setAttribute('position', new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
  bg.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  bg.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));
  bg.setAttribute('aAlpha', new THREE.BufferAttribute(bAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  const bMat = pointsMaterial(); bMat.uniforms.map.value = glowTexTight(); bMat.uniforms.uSizeMul.value = GLOW_REACH;
  const bubbles = new THREE.Points(bg, bMat); bubbles.renderOrder = 4;
  // vaste bol om de hele beek → frustum culling werkt; onBeforeRender vertelt update() of de beek in beeld was
  bg.boundingSphere = geo.boundingSphere.clone(); bg.boundingSphere.radius += width + 1;
  attachScale(bubbles, bMat); group.add(bubbles);
  let seenFrame = 0, updFrame = 0;
  { const ob = bubbles.onBeforeRender; bubbles.onBeforeRender = function (r, s, c, g, m, gr) { seenFrame = updFrame; ob.call(this, r, s, c, g, m, gr); }; }

  // --- nevel + druppels bij watervallen ---
  const mist = fallInfo.length ? new ParticlePool(group, 160, { gravity: 0.35, drag: 1.2, mode: 'grow', blending: THREE.AdditiveBlending }) : null;
  const drops = fallInfo.length ? new ParticlePool(group, 120, { gravity: -9, drag: 0.3 }) : null;
  const mistCol = col(0xb8d8ff).multiplyScalar(0.55), dropCol = col(0xcff8ff);
  let mistAcc = 0;

  // --- queries ---
  const near = { i: 0, d2: Infinity };
  function findNearest(p) {
    let best = Infinity, bi = 0;
    for (let i = 0; i < samples.length; i++) { const s = samples[i]; const dx = p.x - s.x, dz = p.z - s.z; const d2 = dx * dx + dz * dz; if (d2 < best) { best = d2; bi = i; } }
    near.i = bi; near.d2 = best; return near;
  }
  function centerDist(p) {
    const n = findNearest(p); const s = samples[n.i];
    // afstand loodrecht op de stroomrichting (nauwkeuriger dan sample-afstand)
    const dx = p.x - s.x, dz = p.z - s.z; const along = dx * s.tx + dz * s.tz;
    const perp = Math.abs(-dx * s.tz + dz * s.tx);
    return Math.abs(along) > 0.6 ? Math.sqrt(n.d2) : perp;
  }
  const _flow = new THREE.Vector3();
  const api = {
    mesh, group, width, depth, speed,
    waterfalls: fallInfo,
    waterfallAt: fallInfo.length ? fallInfo[0].bottom.clone() : undefined,
    isInside(p) {
      if (!samples.length) return false;
      const d = centerDist(p); const s = samples[near.i];
      return d <= s.w * 0.5 && p.y <= s.y + 0.35 && p.y >= s.y - 2.5;
    },
    flowDir(p, out) {
      const o = out || _flow;
      if (!samples.length) return o.set(0, 0, 0);
      findNearest(p); const s = samples[near.i]; return o.set(s.tx, 0, s.tz);
    },
    distanceTo(p) {
      let best = samples.length ? Math.max(0, centerDist(p) - samples[near.i].w * 0.5) : Infinity;
      for (const f of fallInfo) best = Math.min(best, Math.hypot(p.x - f.bottom.x, p.z - f.bottom.z) - width * 0.5);
      return Math.max(0, best);
    },
    update(dt, t) {
      mat.uniforms.uTime.value = t;
      updFrame++;
      const onScreen = updFrame - seenFrame <= 2;   // de laatste 2 frames getekend?
      if (onScreen) for (let i = 0; i < NB; i++) {
        const b = bub[i]; const rd = runData[b.r];
        b.d += speed * b.sp * dt; if (b.d > rd.len - 0.2) { b.d = Math.random() * 1.5; b.lat = (Math.random() - 0.5) * 0.8; }
        const fi = b.d / rd.ds; const i0 = Math.min(rd.n - 1, Math.floor(fi)); const k = fi - i0;
        const s0 = samples[rd.s0 + i0], s1 = samples[rd.s0 + i0 + 1];
        const x = s0.x + (s1.x - s0.x) * k, z = s0.z + (s1.z - s0.z) * k, y = s0.y + (s1.y - s0.y) * k;
        const lat = (b.lat + Math.sin(t * 0.8 + b.ph) * 0.06) * s0.w;
        bPos[i * 3] = x - s0.tz * lat; bPos[i * 3 + 1] = y + 0.05; bPos[i * 3 + 2] = z + s0.tx * lat;
        const edge = Math.min(1, b.d / 1.2, (rd.len - b.d) / 1.2);
        bAlpha[i] = edge * (0.35 + 0.65 * Math.max(0, Math.sin(t * 3 + b.ph * 3)));
      }
      if (onScreen) { bg.attributes.position.needsUpdate = true; bg.attributes.aAlpha.needsUpdate = true; }
      if (mist) {
        mistAcc += onScreen ? dt * 22 : 0;
        while (mistAcc >= 1) {
          mistAcc -= 1;
          for (const f of fallInfo) {
            const a = Math.random() * 6.283, r = Math.random() * width * 0.6;
            mist.spawn(f.bottom.x + Math.cos(a) * r, f.bottom.y + 0.2, f.bottom.z + Math.sin(a) * r,
              Math.cos(a) * 0.6, 0.4 + Math.random() * 0.6, Math.sin(a) * 0.6, 1.4 + Math.random() * 1.2, 0.9 + Math.random() * 0.9, mistCol, 0.5);
            const b2 = Math.random() * 6.283;
            drops.spawn(f.bottom.x + (Math.random() - 0.5) * width * 0.7, f.bottom.y + 0.1, f.bottom.z + (Math.random() - 0.5) * width * 0.5,
              Math.cos(b2) * 1.2, 2 + Math.random() * 2.5, Math.sin(b2) * 1.2, 0.5 + Math.random() * 0.4, 0.07 + Math.random() * 0.06, dropCol);
          }
        }
        mist.update(dt); drops.update(dt);
      }
    },
  };
  return api;
}

// ---------------------------------------------------------------------------
// Kikker
// ---------------------------------------------------------------------------
export function createFrog(scene, { position = new THREE.Vector3(), rotationY = 0, color = 0x3fbf5a, size = 1 } = {}) {
  const group = new THREE.Group(); group.name = 'frog';
  group.position.copy(position); group.rotation.y = rotationY;
  const pivot = new THREE.Group(); pivot.scale.setScalar(size); group.add(pivot);
  const body = new THREE.Group(); pivot.add(body);
  const C = col(color), belly = C.clone().lerp(col(0xfff6c8), 0.55), dark = C.clone().multiplyScalar(0.55);
  const b = new PropBuilder();
  b.add(blobGeo(0.2, 1.1, 0.78, 1.25, 0, 0.17, -0.02, 12, 8), (p, n, c) => { c.copy(n.y < -0.2 ? belly : C).lerp(dark, Math.max(0, -p.z) * 1.5); return 0.05; });
  b.add(blobGeo(0.19, 1.15, 0.72, 0.95, 0, 0.27, 0.13, 12, 8), (p, n, c) => { c.copy(n.y < -0.1 && p.z > 0.12 ? belly : C); return 0.06; });
  // mond (glimlach)
  b.add(new THREE.TorusGeometry(0.11, 0.009, 3, 8, Math.PI).rotateZ(Math.PI).translate(0, 0.25, 0.3), 0x2a0f2a, 0);
  // wangen
  for (const s of [-1, 1]) b.add(blobGeo(0.035, 1, 0.6, 0.4, s * 0.13, 0.24, 0.27, 6, 4), 0xff7ac8, 0.6);
  // gloeiende rugstippen
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.28 + 0.4, r = 0.07 + (i % 2) * 0.05;
    b.add(blobGeo(0.028, 1, 0.4, 1, Math.cos(a) * r, 0.3 - r * 0.25, -0.05 + Math.sin(a) * r * 0.8, 5, 3), 0x9fe8ff, 1.2);
  }
  // achterpoten + voeten
  for (const s of [-1, 1]) {
    b.add(blobGeo(0.1, 0.8, 0.85, 1.4, s * 0.19, 0.1, -0.08, 8, 6), C, 0.05);
    b.add(blobGeo(0.07, 1.1, 0.3, 1.6, s * 0.21, 0.02, 0.05, 8, 4), dark, 0.04);
    b.add(limbGeo(new THREE.Vector3(s * 0.12, 0.15, 0.17), new THREE.Vector3(s * 0.15, 0.02, 0.24), 0.035, 0.03, 5), C, 0.05);
    b.add(blobGeo(0.05, 1, 0.3, 1.1, s * 0.16, 0.015, 0.27, 6, 4), dark, 0.04);
  }
  const bodyMesh = b.build(); body.add(bodyMesh);
  // ogen
  const eb = new PropBuilder();
  for (const s of [-1, 1]) {
    eb.add(new THREE.SphereGeometry(0.075, 9, 7).translate(s * 0.1, 0, 0), C, 0.05);
    eb.add(new THREE.SphereGeometry(0.06, 9, 7).translate(s * 0.105, 0.012, 0.03), 0xf4fff0, 0.35);
    eb.add(new THREE.SphereGeometry(0.038, 7, 5).translate(s * 0.108, 0.015, 0.062), 0xd8ff5a, 1.4);
    eb.add(new THREE.SphereGeometry(0.02, 5, 3).scale(0.6, 1, 0.6).translate(s * 0.108, 0.015, 0.095), 0x0a0618, 0);
  }
  const eyes = eb.build(); eyes.position.set(0, 0.36, 0.11); body.add(eyes);
  // keelzak
  const sacMat = new THREE.MeshStandardMaterial({ color: 0xffa0e0, emissive: 0xff5ad0, emissiveIntensity: 0.4, roughness: 0.3, transparent: true, opacity: 0.9 });
  const sac = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 7), sacMat);
  sac.position.set(0, 0.18, 0.25); sac.scale.setScalar(0.2); body.add(sac);
  scene.add(group);

  const home = position.clone();
  let croakT = -1, nextCroak = 2 + Math.random() * 5, blinkT = 2 + Math.random() * 3, hopT = -1, idleHop = 8 + Math.random() * 8;
  const hopFrom = new THREE.Vector3(), hopTo = new THREE.Vector3(); let hopYaw = 0, yawFrom = 0;
  const HOP_DUR = 0.5;
  function startHop(dx, dz, dist) {
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    hopFrom.copy(group.position); hopTo.set(group.position.x + dx * dist, group.position.y, group.position.z + dz * dist);
    yawFrom = group.rotation.y; hopYaw = Math.atan2(dx, dz);
    let dy = hopYaw - yawFrom; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; hopYaw = yawFrom + dy;
    hopT = 0;
  }
  const frog = {
    group, onCroak: null, croaking: false,
    update(dt, t, nearPos) {
      // ver weg (buiten de mist): verbergen en niet animeren
      if (nearPos) {
        const fx = nearPos.x - group.position.x, fz = nearPos.z - group.position.z, lim = group.visible ? 64 : 60;
        group.visible = fx * fx + fz * fz < lim * lim;
        if (!group.visible) return;
      }
      // blink
      blinkT -= dt; if (blinkT < 0) { eyes.scale.y = 0.15; if (blinkT < -0.12) { blinkT = 2 + Math.random() * 3.5; eyes.scale.y = 1; } }
      // croak
      nextCroak -= dt;
      if (croakT < 0 && nextCroak <= 0 && hopT < 0) {
        croakT = 0; frog.croaking = true; nextCroak = 2 + Math.random() * 5;
        if (typeof frog.onCroak === 'function') frog.onCroak(frog);
      }
      let sacS = 0.2, lift = 0;
      if (croakT >= 0) {
        croakT += dt; const k = croakT;
        const puff = Math.pow(Math.abs(Math.sin((k / 0.45) * Math.PI)), 0.7);
        sacS = 0.2 + 1.0 * puff; lift = puff * 0.03;
        if (croakT > 0.9) { croakT = -1; frog.croaking = false; }
      }
      sac.scale.set(sacS * 1.1, sacS * 0.85, sacS);
      sacMat.emissiveIntensity = 0.3 + sacS * 1.2;
      // hop
      if (hopT < 0) {
        if (nearPos) {
          const dx = group.position.x - nearPos.x, dz = group.position.z - nearPos.z;
          if (dx * dx + dz * dz < 1.0 && Math.abs(nearPos.y - group.position.y) < 1.5) {
            const ang = Math.atan2(dx, dz) + (Math.random() - 0.5) * 1.2;
            startHop(Math.sin(ang), Math.cos(ang), 1.0 + Math.random() * 0.5);
          }
        }
        idleHop -= dt;
        if (hopT < 0 && idleHop < 0) {
          idleHop = 8 + Math.random() * 10;
          const hx = home.x - group.position.x, hz = home.z - group.position.z;
          if (hx * hx + hz * hz > 4) startHop(hx, hz, 0.8); else { const a = Math.random() * 6.28; startHop(Math.sin(a), Math.cos(a), 0.5); }
        }
      }
      if (hopT >= 0) {
        hopT += dt; const k = Math.min(1, hopT / HOP_DUR);
        const e = k * k * (3 - 2 * k);
        group.position.x = hopFrom.x + (hopTo.x - hopFrom.x) * e; group.position.z = hopFrom.z + (hopTo.z - hopFrom.z) * e;
        group.rotation.y = yawFrom + (hopYaw - yawFrom) * Math.min(1, k * 3);
        body.position.y = Math.sin(Math.PI * k) * 0.4;
        body.rotation.x = -Math.sin(Math.PI * k) * 0.35 * (1 - k * 1.6);
        const st = 1 + Math.sin(Math.PI * k) * 0.18; body.scale.set(1 / Math.sqrt(st), st, 1 / Math.sqrt(st));
        if (k >= 1) { hopT = -1; body.position.y = 0; body.rotation.x = 0; body.scale.set(1.15, 0.82, 1.15); }
      } else {
        // terugveren + ademen
        const br = 1 + Math.sin(t * 3 + home.x) * 0.025;
        body.scale.x += (br - body.scale.x) * Math.min(1, dt * 10); body.scale.z = body.scale.x;
        body.scale.y += ((2 - br) - body.scale.y) * Math.min(1, dt * 10);
        body.position.y = lift; body.rotation.x = -lift * 3;
      }
    },
  };
  return frog;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
const MUSH_COLORS = [0xa24cff, 0xff4fb8, 0xff7a2e, 0xff3355, 0x6a5cff, 0xd05cff];

export function createMushroom({ height = 3, capRadius, color, glow = 0.8, spots = true, seed, babies = true } = {}) {
  const rnd = makeRng(seed);
  const H = height, R = capRadius ?? H * 0.55;
  const C = col(color ?? MUSH_COLORS[(rnd() * MUSH_COLORS.length) | 0]);
  const light = C.clone().lerp(col(0xffffff), 0.45), gillC = C.clone().lerp(col(0xfff0ff), 0.55);
  const capH = R * 0.62, stemTop = H - capH * 0.75, sr = Math.max(0.06, R * 0.22);
  const bend = (rnd() - 0.5) * R * 0.5;
  const b = new PropBuilder();
  // steel
  const prof = [[sr * 1.45, 0], [sr * 1.15, H * 0.08], [sr * 0.95, H * 0.35], [sr * 0.85, stemTop * 0.8], [sr * 0.95, stemTop], [sr * 0.5, stemTop + capH * 0.1]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const stem = new THREE.LatheGeometry(prof, 10);
  const sp = stem.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i), k = y / H; sp.setX(i, sp.getX(i) + bend * k * k); }
  stem.computeVertexNormals();
  const stemC = col(0xe6dcff), stemG = col(0xb8a8ff);
  b.add(stem, (p, n, c) => { const k = p.y / stemTop; c.copy(stemC).lerp(stemG, 1 - k); return 0.1 + 0.25 * glow * k; });
  // ring/rokje rond steel
  const skirt = new THREE.TorusGeometry(sr * 1.0, sr * 0.22, 4, 11).rotateX(Math.PI / 2).scale(1, 0.6, 1);
  skirt.translate(bend * 0.49, stemTop * 0.7, 0);
  b.add(skirt, gillC, 0.5 * glow);
  // hoed (bovenkant)
  const top = [];
  for (let i = 0; i <= 7; i++) {
    const th = (i / 7) * Math.PI / 2; // rand → top
    top.push(new THREE.Vector2(R * Math.cos(th) * (i === 0 ? 1 : 1.0), capH * Math.sin(th) + (i === 0 ? -R * 0.06 : 0)));
  }
  const capTop = new THREE.LatheGeometry(top, 14);
  capTop.translate(bend, stemTop, 0);
  b.add(capTop, (p, n, c) => { const k = (p.y - stemTop) / capH; c.copy(light).lerp(C, Math.min(1, 0.35 + k)); return 0.3 * glow + (1 - k) * 0.45 * glow; });
  // onderkant met lamellen (gloeiend)
  const under = new THREE.LatheGeometry([new THREE.Vector2(sr * 0.6, capH * 0.12), new THREE.Vector2(R * 0.6, -R * 0.02), new THREE.Vector2(R * 0.99, -R * 0.06)], 14);
  under.translate(bend, stemTop, 0);
  b.add(under, gillC, 1.1 * glow);
  // gill-lijnen
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    // platte strook met de voorkant naar beneden (alleen van onderen zichtbaar, net als de lamellen zelf)
    const g = gillStrip(new THREE.Vector3(Math.cos(a) * sr * 0.9, -0.01 - R * 0.01, Math.sin(a) * sr * 0.9), new THREE.Vector3(Math.cos(a) * R * 0.93, -R * 0.085, Math.sin(a) * R * 0.93), R * 0.024);
    g.translate(bend, stemTop + capH * 0.05, 0);
    b.add(g, C.clone().lerp(col(0xffffff), 0.2), 0.7 * glow);
  }
  // stippen
  if (spots) {
    const ns = 7 + ((rnd() * 6) | 0);
    for (let i = 0; i < ns; i++) {
      const a = rnd() * Math.PI * 2, th = 0.25 + rnd() * 1.2; // hoek vanaf top
      const nx = Math.sin(th) * Math.cos(a), nz = Math.sin(th) * Math.sin(a), ny = Math.cos(th);
      const pnt = new THREE.Vector3(bend + R * nx, stemTop + capH * ny, R * nz);
      const nrm = new THREE.Vector3(nx / R, ny / capH, nz / R).normalize();
      const rs = R * (0.07 + rnd() * 0.08);
      // alleen het koepeltje boven de hoed is zichtbaar: halve bol, iets verzonken zodat de rand onder het hoedoppervlak valt
      const sink = rs * rs / R * 1.3;
      const dome = new THREE.SphereGeometry(rs, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, (rs * 0.3 + sink) / rs, 1).translate(0, -sink, 0);
      b.add(orientTo(dome, nrm, pnt), 0xfff8ff, 1.1 * glow + 0.2);
    }
  }
  // baby-paddenstoeltjes
  if (babies) for (let k = 0; k < 2 + ((rnd() * 2) | 0); k++) {
    const a = rnd() * Math.PI * 2, d = sr * 1.8 + rnd() * R * 0.5, h = H * (0.08 + rnd() * 0.08), r = h * 0.55;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    b.add(new THREE.CylinderGeometry(r * 0.22, r * 0.3, h, 6, 1, true).translate(x, h / 2, z), stemC, 0.3 * glow);
    b.add(new THREE.SphereGeometry(r, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1).translate(x, h, z), light, 0.6 * glow);
    b.add(new THREE.CircleGeometry(r, 7).rotateX(Math.PI / 2).translate(x, h + 0.001, z), gillC, 1.0 * glow);
  }
  const g = new THREE.Group(); g.name = 'mushroom';
  g.add(b.build());
  if (glow > 0.05) { const s = glowSprite(C.getHex(), R * 3.2, 0.18 * Math.min(1, glow)); s.position.set(bend, stemTop - capH * 0.2, 0); g.add(s); }
  g.userData = { height: H, capRadius: R, topY: H, capCenter: new THREE.Vector3(bend, stemTop + capH, 0) };
  return g;
}

/** bladvorm langs +Z, holle kom naar +Y. u (0..1) langs lengte. */
function leafGeo(len, wid, cup = 0.3, curl = 0.2, rows = 6) {
  const pos = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const u = i / rows; const w = wid * Math.sin(Math.PI * Math.pow(u, 0.75)) * (i === rows ? 0 : 1);
    for (let j = -1; j <= 1; j++) {
      const x = j * w * 0.5; const y = Math.abs(j) * cup * w * 0.5 - curl * len * u * u;
      pos.push(x, y, u * len);
    }
    if (i < rows) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}

export function createFlower({ size = 3, color = 0xff6ad5, seed, tilt = 0.25, centerColor = 0xfff3a0 } = {}) {
  const rnd = makeRng(seed);
  const C = col(color), inner = C.clone().lerp(col(0xffffff), 0.55), stemC = col(0x1f6a6a), leafC = col(0x2a7a6a);
  const b = new PropBuilder();
  // steel als gebogen bezier
  const yaw = rnd() * Math.PI * 2, bendAmt = size * 0.12;
  const bx = Math.cos(yaw) * bendAmt, bz = Math.sin(yaw) * bendAmt;
  const pts = [];
  for (let i = 0; i <= 5; i++) { const u = i / 5; pts.push(new THREE.Vector3(bx * u * u, size * u, bz * u * u)); }
  const sr = size * 0.025;
  for (let i = 0; i < 5; i++) b.add(limbGeo(pts[i], pts[i + 1], sr * (1.3 - i * 0.12), sr * (1.3 - (i + 1) * 0.12), 6, 1, true), stemC, 0.12);
  // bladeren aan steel
  for (let k = 0; k < 2; k++) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(bx * 0.1, size * (0.22 + k * 0.2), bz * 0.1),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6, yaw + k * Math.PI + 0.5, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    const lg = leafGeo(size * 0.38, size * 0.16, 0.5, 0.35, 6);
    b.add(lg, (p, n, c) => { const v = Math.abs(p.x) / (size * 0.08); c.copy(leafC).lerp(col(0x5fe8c0), Math.max(0, 0.6 - v)); return v < 0.12 ? 0.9 : 0.1; }, 0, { matrix: m });
  }
  // bloemhoofd
  const head = new THREE.Vector3(bx, size, bz);
  const hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ'));
  const pl = size * 0.32;
  const ring = (n, len, wid, pitch, cA, cB, gA, gB, off) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, a, 0, 'YXZ'));
      q.premultiply(hq);
      const m = new THREE.Matrix4().compose(head, q, new THREE.Vector3(1, 1, 1));
      b.add(leafGeo(len, wid, 0.45, -0.15, 6), (p, nn, c) => { const u = p.z / len; c.copy(cA).lerp(cB, Math.min(1, u * 1.3)); return gA + (gB - gA) * u; }, 0, { matrix: m });
    }
  };
  ring(7, pl, pl * 0.55, 0.35, inner, C, 1.0, 0.35, rnd());
  ring(5, pl * 0.6, pl * 0.45, 0.9, col(0xffffff), inner, 1.2, 0.7, rnd());
  // hart + meeldraden
  const cm = new THREE.Matrix4().compose(head, hq, new THREE.Vector3(1, 1, 1));
  b.add(new THREE.SphereGeometry(pl * 0.2, 8, 4).scale(1, 0.6, 1), centerColor, 1.6, { matrix: cm });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, r = pl * 0.18;
    const tip = new THREE.Vector3(Math.cos(a) * r * 1.4, pl * 0.35, Math.sin(a) * r * 1.4);
    b.add(limbGeo(new THREE.Vector3(Math.cos(a) * r * 0.5, 0.0, Math.sin(a) * r * 0.5), tip, pl * 0.015, pl * 0.012, 3, 1, true), centerColor, 0.8, { matrix: cm });
    b.add(dotGeo(pl * 0.05).translate(tip.x, tip.y, tip.z), 0xffffff, 2.0, { matrix: cm });
  }
  const g = new THREE.Group(); g.name = 'flower';
  g.add(b.build(true));
  const s = glowSprite(C.getHex(), pl * 4, 0.35); s.position.copy(head).add(new THREE.Vector3(0, pl * 0.15, 0)); g.add(s);
  g.userData = { height: size, headY: size, headRadius: pl, headCenter: head.clone() };
  return g;
}

export function createFern({ size = 1.6, color = 0x2a1f7a, seed, glowColor = 0xc9a8ff } = {}) {
  const rnd = makeRng(seed);
  const C = col(color), tipC = col(glowColor), ribC = col(0x9a86e8);
  const b = new PropBuilder();
  const nF = 8 + ((rnd() * 4) | 0); const K = 9;
  for (let f = 0; f < nF; f++) {
    const yaw = (f / nF) * Math.PI * 2 + rnd() * 0.4;
    const len = size * (0.75 + rnd() * 0.4); const seg = len / K;
    const pitch0 = 1.15 - rnd() * 0.4; // bijna verticaal
    const dir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    let p = new THREE.Vector3(0, 0.03, 0), ang = pitch0; const ps = [p.clone()];
    for (let i = 0; i < K; i++) { ang -= 0.1 + i * 0.022; p = p.clone().addScaledVector(dir, Math.cos(ang) * seg); p.y += Math.sin(ang) * seg; ps.push(p); }
    const pos = [];
    for (let i = 1; i < K; i++) {
      const u = i / K; const w = size * 0.15 * Math.sin(Math.PI * (0.15 + u * 0.85)) + size * 0.015;
      const a = ps[i], fwd = new THREE.Vector3().subVectors(ps[i + 1], ps[i]);
      for (const s of [-1, 1]) {
        const B = a.clone().addScaledVector(side, s * w * 0.45).addScaledVector(fwd, 0.25); B.y += w * 0.12;
        const Ct = a.clone().addScaledVector(side, s * w).addScaledVector(fwd, 0.9); Ct.y -= w * 0.15;
        const D = a.clone().addScaledVector(fwd, 0.75);
        pos.push(a.x, a.y, a.z, B.x, B.y, B.z, Ct.x, Ct.y, Ct.z, a.x, a.y, a.z, Ct.x, Ct.y, Ct.z, D.x, D.y, D.z);
      }
      b.add(limbGeo(ps[i - 1], ps[i], size * 0.01, size * 0.008, 3, 1, true), ribC, 0.1 + u * 0.5);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.computeVertexNormals();
    b.add(lg, (q, n, c) => { const u = Math.min(1, Math.hypot(q.x, q.z) / len); const u4 = u * u * u * u; c.copy(C).lerp(tipC, Math.min(1, u4 * 1.5)); return 0.04 + u4 * 1.2; });
  }
  // fiddlehead in het midden
  b.add(new THREE.TorusGeometry(size * 0.06, size * 0.018, 4, 8, Math.PI * 1.6).rotateY(Math.PI / 2).translate(0, size * 0.32, 0), tipC, 0.9);
  b.add(limbGeo(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, size * 0.27, 0), size * 0.02, size * 0.016, 4, 1, true), C, 0.15);
  const g = new THREE.Group(); g.name = 'fern'; g.add(b.build(true));
  g.userData = { size };
  return g;
}

export function createBush({ size = 1.5, color = 0x3aff7a, seed } = {}) {
  const rnd = makeRng(seed);
  const C = col(color), hi = C.clone().lerp(col(0xffffcc), 0.4), lo = C.clone().lerp(col(0x1a0a40), 0.6);
  const b = new PropBuilder();
  const nL = 22 + ((rnd() * 10) | 0);
  for (let i = 0; i < nL; i++) {
    const yaw = rnd() * Math.PI * 2, el = 0.15 + rnd() * 1.1;
    const len = size * (0.45 + rnd() * 0.35), wid = len * (0.42 + rnd() * 0.15);
    const base = new THREE.Vector3((rnd() - 0.5) * size * 0.3, size * (0.05 + rnd() * 0.25), (rnd() - 0.5) * size * 0.3);
    const m = new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromEuler(new THREE.Euler(-el, yaw, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    b.add(leafGeo(len, wid, 0.5, 0.25, 5), (p, n, c) => {
      const u = p.z / len, v = Math.abs(p.x) / (wid * 0.5 + 1e-4);
      c.copy(lo).lerp(C, Math.min(1, u * 1.6)).lerp(hi, Math.max(0, u - 0.6));
      return (v < 0.12 ? 0.9 : 0.25) * (0.3 + u);
    }, 0, { matrix: m });
  }
  // gloeiende besjes
  const berry = [0xff6ad5, 0xfff3a0, 0xc9a8ff];
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28, r = size * (0.2 + rnd() * 0.3);
    b.add(dotGeo(size * 0.038).translate(Math.cos(a) * r, size * (0.35 + rnd() * 0.35), Math.sin(a) * r), berry[i % 3], 1.8);
  }
  const g = new THREE.Group(); g.name = 'bush'; g.add(b.build(true));
  g.userData = { size };
  return g;
}

export function createTree({ height = 16, trunkRadius = 1.2, canopyColor = 0x4a2f9e, seed, vines = true } = {}) {
  const rnd = makeRng(seed);
  const H = height, r = trunkRadius;
  const bark = col(0x2a1f48), barkHi = col(0x4a3878), moss = col(0x3a6a9a);
  const b = new PropBuilder();
  // stam
  const trunk = new THREE.CylinderGeometry(r * 0.55, r, H * 0.82, 9, 7, true);
  trunk.translate(0, H * 0.41, 0);
  const bx = (rnd() - 0.5) * r * 1.2, bz = (rnd() - 0.5) * r * 1.2;
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i), k = y / H;
    const ang = Math.atan2(tp.getZ(i), tp.getX(i));
    const ridge = 1 + 0.08 * Math.sin(ang * 5 + y * 0.6);
    tp.setXYZ(i, tp.getX(i) * ridge + bx * Math.sin(k * Math.PI) , y, tp.getZ(i) * ridge + bz * Math.sin(k * Math.PI));
  }
  trunk.computeVertexNormals();
  b.add(trunk, (p, n, c) => { const ang = Math.atan2(p.z, p.x); const s = 0.5 + 0.5 * Math.sin(ang * 5 + p.y * 0.6); c.copy(bark).lerp(barkHi, s * 0.6); return 0.02; });
  // wortels
  const nR = 6;
  for (let i = 0; i < nR; i++) {
    const a = (i / nR) * Math.PI * 2 + rnd() * 0.5;
    const a0 = new THREE.Vector3(Math.cos(a) * r * 0.6, r * 1.8, Math.sin(a) * r * 0.6);
    const a1 = new THREE.Vector3(Math.cos(a) * r * 1.5, r * 0.6, Math.sin(a) * r * 1.5);
    const a2 = new THREE.Vector3(Math.cos(a) * r * (2.4 + rnd()), -0.15, Math.sin(a) * r * (2.4 + rnd()));
    // open buizen: de uiteinden zitten in de stam / het knoopbolletje / de grond
    b.add(limbGeo(a0, a1, r * 0.45, r * 0.32, 6, 1, true), bark, 0.02);
    b.add(limbGeo(a1, a2, r * 0.32, r * 0.08, 6, 1, true), bark, 0.02);
    b.add(new THREE.SphereGeometry(r * 0.32, 6, 3).scale(1.15, 1.08, 1.15).translate(a1.x, a1.y, a1.z), bark, 0.02);
  }
  // takken + kruin
  const top = new THREE.Vector3(bx * 0.3, H * 0.82, bz * 0.3);
  const CC = col(canopyColor);
  const blobs = [];
  const nB = 7 + ((rnd() * 3) | 0);
  for (let i = 0; i < nB; i++) {
    const a = (i / nB) * Math.PI * 2 + rnd() * 0.6, d = i === 0 ? 0 : r * (2.2 + rnd() * 2.2);
    const c = new THREE.Vector3(top.x + Math.cos(a) * d, H * (0.78 + rnd() * 0.18) + (i === 0 ? H * 0.06 : 0), top.z + Math.sin(a) * d);
    const br = r * (1.8 + rnd() * 1.3);
    blobs.push({ c, r: br });
    if (i > 0) b.add(limbGeo(new THREE.Vector3(top.x * 0.8, H * (0.62 + rnd() * 0.12), top.z * 0.8), c, r * 0.32, r * 0.14, 5, 1, true), bark, 0.02);
    // detail 1 (80 vlakken) i.p.v. 2 (180): de kruinen hangen hoog boven de camera en zijn gejitterd + zacht belicht
    const ico = new THREE.IcosahedronGeometry(br, 1); ico.deleteAttribute('uv'); ico.deleteAttribute('normal');
    const geo = jitter(mergeVertices(ico).scale(1.15, 0.75, 1.15).translate(c.x, c.y, c.z), br * 0.3);
    const shade = CC.clone().offsetHSL((rnd() - 0.5) * 0.08, 0, (rnd() - 0.5) * 0.08);
    const topC = shade.clone().lerp(col(0xd0b8ff), 0.35), botC = shade.clone().multiplyScalar(0.35);
    b.add(geo, (p, n, cc) => { cc.copy(botC).lerp(topC, n.y * 0.5 + 0.5); const sp = hash3(Math.round(p.x * 3), Math.round(p.y * 3), Math.round(p.z * 3));
      return 0.1 + Math.max(0, n.y) * 0.12 + (sp > 0.9 ? 0.5 : 0); });
  }
  b.add(limbGeo(new THREE.Vector3(top.x, H * 0.8, top.z), new THREE.Vector3(top.x, H * 0.92, top.z), r * 0.5, r * 0.3, 6, 1, true), bark, 0.02);
  // gloeiende knoppen in de kruin (paars/roze)
  for (const bl of blobs) for (let k = 0; k < 9; k++) {
    const u = rnd() * 2 - 1, th = rnd() * 6.28, q = Math.sqrt(1 - u * u);
    const n = new THREE.Vector3(q * Math.cos(th), Math.abs(u) * 0.6 - 0.2, q * Math.sin(th)).normalize();
    b.add(new THREE.TetrahedronGeometry(r * (0.13 + rnd() * 0.1), 0).translate(bl.c.x + n.x * bl.r * 1.1, bl.c.y + n.y * bl.r * 0.8, bl.c.z + n.z * bl.r * 1.1),
      [0xe07aff, 0xff6ad5, 0xc9a8ff, 0x8fa8ff][k % 4], 2.0);
  }
  // mos + plaatzwammen op de stam
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28, y = r * 1.5 + rnd() * H * 0.5, k = y / H; const rr = r * (1 - 0.45 * k) * 0.98;
    const pnt = new THREE.Vector3(Math.cos(a) * rr + bx * Math.sin(k * Math.PI), y, Math.sin(a) * rr + bz * Math.sin(k * Math.PI));
    const nrm = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    if (i < 3) b.add(orientTo(new THREE.SphereGeometry(r * 0.45, 7, 4).scale(1, 0.25, 1.3), nrm, pnt), moss, 0.5);
    else {
      const sh = new THREE.CylinderGeometry(r * 0.35, r * 0.3, r * 0.08, 8, 1, false, 0, Math.PI).rotateY(-a + Math.PI / 2).translate(pnt.x, pnt.y, pnt.z);
      b.add(sh, 0x7fd8ff, 1.0);
    }
  }
  // lianen met gloeiende bessen
  if (vines) {
    const berries = [0xff6ad5, 0xc9a8ff, 0x8fdcff, 0xe07aff];
    for (let i = 0; i < 10; i++) {
      const bl = blobs[1 + (i % (blobs.length - 1))];
      const a = rnd() * 6.28, d = bl.r * (0.5 + rnd() * 0.6);
      const s = new THREE.Vector3(bl.c.x + Math.cos(a) * d, bl.c.y - bl.r * 0.45, bl.c.z + Math.sin(a) * d);
      const L = H * (0.18 + rnd() * 0.3);
      const m = s.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.6, -L * 0.5, (rnd() - 0.5) * 0.6));
      const e = s.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.8, -L, (rnd() - 0.5) * 0.8));
      b.add(limbGeo(s, m, 0.05, 0.045, 3, 1, true), 0x2a5a6a, 0.1);
      b.add(limbGeo(m, e, 0.045, 0.03, 3, 1, true), 0x2a5a6a, 0.1);
      const nb = 3 + ((rnd() * 3) | 0);
      for (let k = 1; k <= nb; k++) {
        const u = k / nb; const p = u < 0.5 ? s.clone().lerp(m, u * 2) : m.clone().lerp(e, (u - 0.5) * 2);
        b.add(dotGeo(0.1 + rnd() * 0.055).translate(p.x + 0.06, p.y, p.z), berries[(i + k) % 4], 2.0);
      }
    }
  }
  const g = new THREE.Group(); g.name = 'tree'; g.add(b.build());
  g.userData = { height: H, trunkRadius: r };
  return g;
}

export function createRock({ size = 1, color = 0x5a5490, seed, moss = true } = {}) {
  const rnd = makeRng(seed);
  const geo = new THREE.IcosahedronGeometry(size, 1);
  const off = rnd() * 100;
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 1000), ky = Math.round(y * 1000), kz = Math.round(z * 1000);
    const s = 1 + (hash3(kx * 0.001 + off, ky * 0.001, kz * 0.001) - 0.5) * 0.35;
    p.setXYZ(i, x * s * (1 + rnd() * 0), y * s * 0.68, z * s);
  }
  geo.translate(0, size * 0.5, 0);
  const C = col(color), M = col(0x3a9a6a), dark = C.clone().multiplyScalar(0.55);
  const b = new PropBuilder();
  b.add(geo, (q, n, c) => {
    const h = hash3(Math.round(q.x * 7), Math.round(q.y * 7), Math.round(q.z * 7) + off);
    c.copy(dark).lerp(C, Math.min(1, q.y / size + 0.2));
    if (moss && n.y > 0.45) { c.lerp(M, Math.min(1, (n.y - 0.45) * 2.5)); return h > 0.86 ? 0.9 : 0.06; }
    return h > 0.93 ? 0.7 : 0.02;
  }, 0, { flat: true });
  if (moss) for (let i = 0; i < 3; i++) {
    const a = rnd() * 6.28;
    b.add(dotGeo(size * 0.065).translate(Math.cos(a) * size * 0.4, size * 0.98, Math.sin(a) * size * 0.4), [0x9fe8ff, 0xe07aff, 0xfff3a0][i], 1.5);
  }
  const m = b.build(); m.name = 'rock';
  m.userData = { size, height: size * 1.18 };
  return m;
}

export function createLog({ length = 6, radius = 0.6, seed } = {}) {
  const rnd = makeRng(seed);
  const L = length, R = radius;
  const bark = col(0x3a2a58), barkHi = col(0x5a4486), wood = col(0xd8b890), ringC = col(0x8a6a50), moss = col(0x2f8a7a);
  const b = new PropBuilder();
  const cyl = new THREE.CylinderGeometry(R, R * 1.05, L, 10, 5, false);
  const p = cyl.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = 1 + (hash3(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100)) - 0.5) * 0.12; p.setXYZ(i, x * s, y, z * s); }
  cyl.computeVertexNormals();
  cyl.rotateZ(Math.PI / 2).translate(0, R * 0.92, 0);
  b.add(cyl, (q, n, c) => {
    if (Math.abs(n.x) > 0.9) { const rr = Math.hypot(q.y - R * 0.92, q.z) / R; c.copy(wood).lerp(ringC, 0.5 + 0.5 * Math.sin(rr * 18)); return 0.05; }
    const ang = Math.atan2(q.z, q.y - R); c.copy(bark).lerp(barkHi, 0.5 + 0.5 * Math.sin(ang * 6 + q.x));
    if (n.y > 0.4) { c.lerp(moss, Math.min(1, (n.y - 0.4) * 2.2)); return 0.08; }
    return 0.02;
  });
  // mosklodders bovenop
  for (let i = 0; i < 5; i++) {
    const x = (rnd() - 0.5) * L * 0.85;
    b.add(new THREE.SphereGeometry(R * (0.35 + rnd() * 0.25), 8, 4).scale(1.6, 0.4, 1).translate(x, R * 1.82, (rnd() - 0.5) * R * 0.5), moss, 0.25);
  }
  // takstompjes
  for (let i = 0; i < 2; i++) {
    const x = (rnd() - 0.5) * L * 0.6, s = i ? 1 : -1;
    b.add(limbGeo(new THREE.Vector3(x, R, s * R * 0.6), new THREE.Vector3(x + 0.2, R * 1.5, s * R * 1.6), R * 0.22, R * 0.14, 6), bark, 0.02);
  }
  // gloeiende zwammetjes + mini-paddenstoelen
  const fc = [0x7fd8ff, 0xe07aff, 0xff6ad5];
  for (let i = 0; i < 4; i++) {
    const x = (rnd() - 0.5) * L * 0.8, s = rnd() < 0.5 ? -1 : 1;
    b.add(new THREE.CylinderGeometry(R * 0.28, R * 0.24, R * 0.06, 8, 1, false, 0, Math.PI).rotateY(s > 0 ? Math.PI : 0).translate(x, R * (0.6 + rnd() * 0.5), s * R * 0.95), fc[i % 3], 1.1);
  }
  for (let i = 0; i < 6; i++) {
    const x = (rnd() - 0.5) * L * 0.9, z = (rnd() - 0.5) * R * 0.8, h = R * (0.2 + rnd() * 0.2);
    const yb = R * 1.78;
    b.add(new THREE.CylinderGeometry(h * 0.08, h * 0.1, h, 5).translate(x, yb + h / 2, z), 0xe8e0ff, 0.6);
    b.add(new THREE.SphereGeometry(h * 0.35, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, yb + h, z), fc[i % 3], 1.6);
  }
  const g = new THREE.Group(); g.name = 'log'; g.add(b.build());
  g.userData = { length: L, radius: R, axis: 'x', height: R * 1.9 };
  return g;
}

export function createCrystal({ size = 2, color = 0xb07aff, seed } = {}) {
  const rnd = makeRng(seed);
  const C = col(color), tip = C.clone().lerp(col(0xffffff), 0.65), base = C.clone().multiplyScalar(0.45);
  const b = new PropBuilder();
  const n = 5 + ((rnd() * 4) | 0);
  for (let i = 0; i < n; i++) {
    const main = i === 0; const h = size * (main ? 1 : 0.35 + rnd() * 0.5), w = h * (0.12 + rnd() * 0.05);
    const a = rnd() * Math.PI * 2, lean = main ? 0.05 : 0.3 + rnd() * 0.5;
    // open zuil + open punt (de verborgen tussendoppen weg), alleen de bodem blijft dicht
    const g = new THREE.CylinderGeometry(w, w * 0.9, h * 0.78, 6, 1, true).translate(0, h * 0.39, 0);
    const bottom = new THREE.CircleGeometry(w * 0.9, 6).rotateX(Math.PI / 2).rotateY(-Math.PI / 2);
    const cone = new THREE.ConeGeometry(w, h * 0.22, 6, 1, true).translate(0, h * 0.89, 0);
    const geo = mergeGeometries([g.toNonIndexed(), bottom.toNonIndexed(), cone.toNonIndexed()].map((x) => { x.deleteAttribute('uv'); return x; }));
    geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * lean, rnd() * 3, Math.cos(a) * lean)));
    const off = main ? 0 : size * 0.12 * (0.5 + rnd());
    geo.translate(Math.cos(a) * off, -size * 0.04, Math.sin(a) * off);
    b.add(geo, (p, nn, c) => { const k = Math.min(1, Math.max(0, p.y / (size * 0.95))); c.copy(base).lerp(C, Math.min(1, k * 1.8)).lerp(tip, Math.max(0, k - 0.5) * 1.6); return 0.7 + k * 1.2; }, 0, { flat: true });
  }
  // rotsvoet
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28 + rnd();
    b.add(jitter(new THREE.OctahedronGeometry(size * 0.17, 0).scale(1, 0.6, 1).translate(Math.cos(a) * size * 0.15, size * 0.03, Math.sin(a) * size * 0.15), size * 0.05), 0x2a2450, 0.03, { flat: true });
  }
  const g = new THREE.Group(); g.name = 'crystal'; g.add(b.build(false, false));
  const s = glowSprite(C.getHex(), size * 2.6, 0.4); s.position.y = size * 0.5; g.add(s);
  g.userData = { size, height: size };
  return g;
}

// ---------------------------------------------------------------------------
// Spiraal-portaal
// ---------------------------------------------------------------------------
function makeSpiralTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.translate(S / 2, S / 2);
  g.globalCompositeOperation = 'lighter';
  // twee spiraalarmen als aaneengesloten zachte stippen
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 420; i++) {
      const u = i / 420; const th = u * Math.PI * 5.2 + arm * Math.PI;
      const r = 6 + u * (S * 0.47 - 6);
      const x = Math.cos(th) * r, y = Math.sin(th) * r;
      const w = 3 + u * 12; const a = 0.2 * (1 - u * 0.5);
      const gr = g.createRadialGradient(x, y, 0, x, y, w);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - w, y - w, w * 2, w * 2);
    }
  }
  // sterretjes
  for (let i = 0; i < 160; i++) {
    const r = Math.random() * S * 0.47, th = Math.random() * 6.28, x = Math.cos(th) * r, y = Math.sin(th) * r;
    g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; g.fillRect(x, y, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _spiralTex = null;

export function createSpiralPortal({ radius = 4, color = 0xc9a8ff } = {}) {
  if (!_spiralTex) _spiralTex = makeSpiralTexture();
  const group = new THREE.Group(); group.name = 'spiralPortal';
  const center = new THREE.Group(); center.position.y = radius; group.add(center);
  const C = col(color);
  const layers = [];
  const specs = [
    { s: 2.15, sp: 0.35, op: 0.55, c: C.clone().lerp(col(0x5f6aff), 0.5) },
    { s: 2.0, sp: -0.22, op: 0.35, c: col(0xff8ae0) },
    { s: 1.6, sp: 0.6, op: 0.75, c: C.clone() },
    { s: 1.05, sp: 1.0, op: 0.9, c: C.clone().lerp(col(0xffffff), 0.6) },
  ];
  // De 4 draaiende spiraallagen worden in ÉÉN vlak (grootste laag) in de fragment shader samengesteld:
  // 1 draw call i.p.v. 4 en ~2.7× minder gemengde pixels. Per laag exact wat MeshBasic+additief deed:
  // sRGB(tex.rgb * kleur) * tex.a * opacity, opgeteld.
  const S0 = specs[0].s;
  const layerMat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: _spiralTex },
      uRot: { value: specs.map((sp, i) => i * 1.3) },
      uOp: { value: specs.map((sp) => sp.op) },
      uScl: { value: specs.map((sp) => S0 / sp.s) },
      uCol: { value: specs.map((sp) => sp.c) },
    },
    vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float uRot[4]; uniform float uOp[4]; uniform float uScl[4]; uniform vec3 uCol[4];
      varying vec2 vP;
      void main(){
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          float c = cos(uRot[i]), s = sin(uRot[i]);
          vec2 q = vec2(c * vP.x + s * vP.y, -s * vP.x + c * vP.y) * uScl[i];   // lokaal in de (gedraaide) laag
          vec4 t = texture2D(map, q * 0.5 + 0.5);                                  // altijd samplen (afgeleiden blijven geldig)
          float inside = step(abs(q.x), 1.0) * step(abs(q.y), 1.0);
          acc += linearToOutputTexel(vec4(t.rgb * uCol[i], 1.0)).rgb * (t.a * uOp[i] * inside);
        }
        gl_FragColor = vec4(acc, 1.0);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
  });
  const layerMesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * S0, radius * S0), layerMat);
  layerMesh.renderOrder = 7; center.add(layerMesh);
  specs.forEach((sp, i) => layers.push({ i, sp: sp.sp, op: sp.op }));
  // gloeiende kern + halo
  const core = glowSprite(0xffffff, radius * 0.9, 0.9); core.position.z = 0.1; center.add(core);
  const halo = glowSprite(C.getHex(), radius * 3.4, 0.45); center.add(halo);
  const halo2 = glowSprite(0x6a5cff, radius * 5.0, 0.25); halo2.position.z = -0.1; center.add(halo2);
  // ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.98, radius * 0.02, 6, 48),
    new THREE.MeshBasicMaterial({ color: C.clone(), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  center.add(ring);
  // ronddraaiende sparkles
  const N = 140;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), cl = new Float32Array(N * 3), sz = new Float32Array(N), al = new Float32Array(N), orb = [];
  const pal = [0xffffff, 0xe0c8ff, 0xff9ae0, 0xa8b8ff].map(col);
  for (let i = 0; i < N; i++) {
    orb.push({ r: radius * (0.15 + Math.random() * 1.0), a: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.4, z: (Math.random() - 0.5) * radius * 0.5, ph: Math.random() * 6.28, drift: 0.2 + Math.random() * 0.5 });
    const c = pal[(Math.random() * pal.length) | 0]; cl[i * 3] = c.r; cl[i * 3 + 1] = c.g; cl[i * 3 + 2] = c.b;
    sz[i] = radius * (0.03 + Math.random() * 0.05);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
  const pm = pointsMaterial(); pm.uniforms.map.value = glowTexTight(); pm.uniforms.uSizeMul.value = GLOW_REACH;
  const pts = new THREE.Points(g, pm); pts.renderOrder = 8; attachScale(pts, pm); center.add(pts);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius * 1.5);
  let seenFrame = 0, updFrame = 0;
  { const ob = pts.onBeforeRender; pts.onBeforeRender = function (r, s, c, gg, m, gr) { seenFrame = updFrame; ob.call(this, r, s, c, gg, m, gr); }; }
  return {
    group,
    update(dt, t) {
      const U = layerMat.uniforms;
      for (const L of layers) { U.uRot.value[L.i] -= L.sp * dt; U.uOp.value[L.i] = L.op * (0.85 + 0.15 * Math.sin(t * 1.7 + L.sp * 5)); }
      const pulse = 1 + 0.06 * Math.sin(t * 2.2);
      core.scale.setScalar(radius * 0.9 * pulse); halo.scale.setScalar(radius * 3.4 * (1 + 0.04 * Math.sin(t * 1.3)));
      ring.rotation.z = t * 0.2; ring.scale.setScalar(1 + 0.02 * Math.sin(t * 3));
      updFrame++;
      if (updFrame - seenFrame > 2) return;   // niet in beeld: deeltjes niet bijwerken
      for (let i = 0; i < N; i++) {
        const o = orb[i]; o.a -= o.sp * dt * (radius / Math.max(0.5, o.r)) * 0.5; o.r -= o.drift * dt;
        if (o.r < radius * 0.08) { o.r = radius * (0.9 + Math.random() * 0.3); o.a = Math.random() * 6.28; }
        pos[i * 3] = Math.cos(o.a) * o.r; pos[i * 3 + 1] = Math.sin(o.a) * o.r; pos[i * 3 + 2] = o.z * (o.r / radius);
        al[i] = Math.min(1, o.r / (radius * 0.3)) * (0.5 + 0.5 * Math.sin(t * 5 + o.ph));
      }
      g.attributes.position.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------
// Laaghangende mist
// ---------------------------------------------------------------------------
function makeMistTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const x = S * 0.2 + Math.random() * S * 0.6, y = S * 0.3 + Math.random() * S * 0.4, r = S * (0.1 + Math.random() * 0.22);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  // zachte randen
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createRadialGradient(S / 2, S / 2, S * 0.15, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _mistTex = null;
let _mistOct = null;
/** achthoek (eenheidsvierkant-coördinaten, uv = positie + 0.5) die de cirkel r=0.5 precies omsluit */
function mistOctagon() {
  if (_mistOct) return _mistOct;
  const g = new THREE.CircleGeometry(0.5 / Math.cos(Math.PI / 8), 8, Math.PI / 8);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) + 0.5);
  return (_mistOct = g);
}

export function createMist({ width = 40, depth = 40, color = 0x9a86ff, count, height = 0.6, opacity = 0.35 } = {}) {
  if (!_mistTex) _mistTex = makeMistTexture();
  const group = new THREE.Group(); group.name = 'mist';
  const n = count ?? Math.min(40, Math.max(6, Math.round((width * depth) / 60)));
  // alle mistvlakken in één geometrie; drift gebeurt in de vertex shader (1 draw call)
  const geos = [];
  for (let i = 0; i < n; i++) {
    const s = 6 + Math.random() * 10;
    // achthoek om de ingeschreven cirkel i.p.v. een vierkant: de textuur is buiten die cirkel volledig doorzichtig
    // → zelfde beeld, ~17% minder geblende pixels
    const g = mistOctagon().clone().scale(s * 1.6, s, 1).rotateX(-Math.PI / 2).rotateY(Math.random() * 6.28);
    const cx = (Math.random() - 0.5) * width, cz = (Math.random() - 0.5) * depth, cy = height * (0.3 + Math.random());
    g.translate(cx, cy, cz);
    const cnt = g.attributes.position.count;
    const ph = new Float32Array(cnt * 2); const p0 = Math.random() * 6.28, sp = 0.05 + Math.random() * 0.1;
    for (let k = 0; k < cnt; k++) { ph[k * 2] = p0; ph[k * 2 + 1] = sp; }
    g.setAttribute('aPh', new THREE.BufferAttribute(ph, 2)); g.deleteAttribute('normal');
    geos.push(g);
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: _mistTex }, uColor: { value: col(color) }, uTime: { value: 0 }, uOpacity: { value: opacity } }]),
    vertexShader: `attribute vec2 aPh; uniform float uTime; varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec3 p = position;
        p.x += sin(uTime * aPh.y + aPh.x) * 3.0; p.z += cos(uTime * aPh.y * 0.8 + aPh.x) * 2.0; p.y += sin(uTime * 0.3 + aPh.x) * 0.15;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 uColor; uniform float uOpacity; uniform float uTime; varying vec2 vUv;
      #include <fog_pars_fragment>
      void main(){ float a = texture2D(map, vUv).a * uOpacity * (0.85 + 0.15 * sin(uTime * 0.4));
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          a *= 1.0 - fogFactor * 0.7;
        #endif
        gl_FragColor = vec4(uColor * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
  });
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat); mesh.renderOrder = 9; mesh.frustumCulled = false;
  group.add(mesh);
  return { group, mesh, update(dt, t) { mat.uniforms.uTime.value = t; } };
}

// ---------------------------------------------------------------------------
// Lichtbundels (god rays)
// ---------------------------------------------------------------------------
export function createLightShafts({ count = 6, area = 40, height = 40, color = 0x8fa8ff } = {}) {
  const group = new THREE.Group(); group.name = 'lightShafts';
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: col(color) }, uTime: { value: 0 } },
    // pulse is per bundel constant → in de vertex shader (één sin minder per pixel)
    vertexShader: `attribute float aPh; uniform float uTime; varying vec2 vUv; varying float vPh; varying float vPulse;
      void main(){ vUv = uv; vPh = aPh; vPulse = (0.65 + 0.35 * sin(uTime * 0.6 + aPh * 6.2831)) * 0.22;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv; varying float vPh; varying float vPulse;
      void main(){
        float edge = sin(vUv.x * 3.14159);
        float v = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float streak = 0.75 + 0.25 * sin(vUv.x * 23.0 + vPh * 7.0 + uTime * 0.3);
        float a = edge * edge * v * streak * vPulse;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const geos = [];
  for (let i = 0; i < count; i++) {
    const w = 2 + Math.random() * 3.5; const x = (Math.random() - 0.5) * area, z = (Math.random() - 0.5) * area;
    const tilt = (Math.random() - 0.5) * 0.3, yaw = Math.random() * Math.PI;
    for (let k = 0; k < 2; k++) { // gekruiste vlakken
      const g = new THREE.PlaneGeometry(w, height, 1, 1); g.translate(0, height / 2, 0);
      // onderaan breder
      const p = g.attributes.position; for (let j = 0; j < p.count; j++) if (p.getY(j) < 1) p.setX(j, p.getX(j) * 1.9);
      g.rotateZ(tilt); g.rotateY(yaw + k * Math.PI / 2); g.translate(x, 0, z);
      const ph = new Float32Array(p.count).fill(Math.random()); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
      g.deleteAttribute('normal'); geos.push(g);
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat); mesh.renderOrder = 10; group.add(mesh);
  return { group, mesh, update(dt, t) { mat.uniforms.uTime.value = t; } };
}

// ---------------------------------------------------------------------------
// Nachtelijke hemel
// ---------------------------------------------------------------------------
function makeMoonTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  let gr = g.createRadialGradient(S * 0.45, S * 0.42, S * 0.05, S / 2, S / 2, S * 0.48);
  gr.addColorStop(0, '#fffaff'); gr.addColorStop(0.7, '#eadcff'); gr.addColorStop(1, '#c8b0ff');
  g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, S * 0.47, 0, Math.PI * 2); g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 16; i++) {
    const x = S * (0.2 + Math.random() * 0.6), y = S * (0.2 + Math.random() * 0.6), r = S * (0.02 + Math.random() * 0.07);
    gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(150,120,210,0.35)'); gr.addColorStop(0.8, 'rgba(170,140,230,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const STAR_VERT = `
attribute float aSize; attribute float aPhase; attribute vec3 color;
uniform float uScale; uniform float uSizeMul; uniform float uTime;
varying vec3 vColor; varying float vAlpha;
void main(){
  vColor = color;
  float tw = 0.55 + 0.45 * sin(uTime * (1.0 + aPhase * 3.0) + aPhase * 40.0);
  vAlpha = tw;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = min(64.0, max(1.5, aSize * uSizeMul * (0.7 + 0.5 * tw) * uScale / max(0.05, -mvPosition.z)));
}`;

export function createSky(scene, { radius = 400 } = {}) {
  const group = new THREE.Group(); group.name = 'sky'; scene.add(group);
  const R = radius;
  // gradient-koepel met melkweg-band en maangloed
  const moonDir = new THREE.Vector3(0.35, 0.42, -0.84).normalize();
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: col(0x050418) }, uMid: { value: col(0x140c44) }, uHorizon: { value: col(0x3a2486) },
      uGlow: { value: col(0x6a4cc8) }, uPink: { value: col(0xff6ad5) }, uTeal: { value: col(0x3a8aff) },
      uMoon: { value: moonDir }, uTime: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uZenith, uMid, uHorizon, uGlow, uPink, uTeal, uMoon; uniform float uTime; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
        c = mix(c, uZenith, smoothstep(0.25, 0.85, h));
        c = mix(c, uHorizon * 0.5, smoothstep(0.0, -0.3, h));
        float m = max(0.0, dot(d, uMoon));
        c += uGlow * (pow(m, 8.0) * 0.6 + pow(m, 60.0) * 0.8);
        // melkweg band
        vec3 bn = normalize(vec3(0.5, 0.35, 0.8));
        float band = exp(-pow(dot(d, bn), 2.0) * 18.0) * smoothstep(-0.05, 0.2, h);
        float neb = 0.5 + 0.5 * sin(d.x * 9.0 + sin(d.z * 7.0)) * sin(d.z * 11.0 + d.y * 5.0);
        c += mix(uTeal, uPink, neb) * band * neb * 0.16 + vec3(0.6,0.5,1.0) * band * 0.05;
        // gloed aan de horizon (roze/paars)
        c += uPink * exp(-abs(h) * 14.0) * 0.08;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 12), domeMat);   // kleurverloop zit in de fragment shader
  dome.renderOrder = -1000; dome.frustumCulled = false; group.add(dome);

  // sterren
  const NS = 1800;
  const sg = new THREE.BufferGeometry();
  const sp = new Float32Array(NS * 3), sc = new Float32Array(NS * 3), ss = new Float32Array(NS), sph = new Float32Array(NS);
  const spal = [0xffffff, 0xffffff, 0xcfd8ff, 0xffd8f4, 0xfff3c8, 0xd8c8ff].map(col);
  for (let i = 0; i < NS; i++) {
    const u = Math.pow(Math.random(), 0.8) * 0.98 + 0.02, th = Math.random() * Math.PI * 2, q = Math.sqrt(1 - u * u);
    sp[i * 3] = q * Math.cos(th) * R * 0.95; sp[i * 3 + 1] = u * R * 0.95; sp[i * 3 + 2] = q * Math.sin(th) * R * 0.95;
    const c = spal[(Math.random() * spal.length) | 0]; sc[i * 3] = c.r; sc[i * 3 + 1] = c.g; sc[i * 3 + 2] = c.b;
    ss[i] = Math.random() < 0.04 ? 3.2 + Math.random() * 2 : 0.8 + Math.random() * 1.6; sph[i] = Math.random();
  }
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  sg.setAttribute('aSize', new THREE.BufferAttribute(ss, 1)); sg.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
  const smat = pointsMaterial(STAR_VERT, {}, THREE.AdditiveBlending, false); smat.uniforms.map.value = glowTex();
  smat.uniforms.uSizeMul.value = R / 400;
  const stars = new THREE.Points(sg, smat); stars.frustumCulled = false; stars.renderOrder = -999; group.add(stars);

  // maan + halo + klein roze maantje
  const moonMat = new THREE.MeshBasicMaterial({ map: makeMoonTexture(), transparent: true, depthWrite: false, fog: false });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.13, R * 0.13), moonMat);
  moon.position.copy(moonDir).multiplyScalar(R * 0.85); moon.lookAt(0, 0, 0); moon.renderOrder = -998; moon.frustumCulled = false;
  const haloMat = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xb89cff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.6, R * 0.6), haloMat);
  halo.position.copy(moonDir).multiplyScalar(R * 0.87); halo.lookAt(0, 0, 0); halo.renderOrder = -998; halo.frustumCulled = false;
  const m2dir = new THREE.Vector3(-0.5, 0.3, -0.8).normalize();
  const moon2 = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.04, R * 0.04), new THREE.MeshBasicMaterial({ map: moonMat.map, color: 0xffa8e8, transparent: true, depthWrite: false, fog: false }));
  moon2.position.copy(m2dir).multiplyScalar(R * 0.85); moon2.lookAt(0, 0, 0); moon2.renderOrder = -998; moon2.frustumCulled = false;
  const halo2 = new THREE.Mesh(new THREE.PlaneGeometry(R * 0.16, R * 0.16), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff6ad5, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo2.position.copy(m2dir).multiplyScalar(R * 0.86); halo2.lookAt(0, 0, 0); halo2.renderOrder = -998; halo2.frustumCulled = false;
  group.add(halo, moon, halo2, moon2);

  // aurora-linten
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uA: { value: col(0x3ff0d0) }, uB: { value: col(0x8a5cff) }, uC: { value: col(0xff6ad5) } },
    vertexShader: `uniform float uTime; attribute float aSeed; varying vec2 vUv; varying float vSeed;
      void main(){ vUv = uv; vSeed = aSeed; vec3 p = position;
        float w = sin(uv.x * 9.0 + uTime * 0.25 + aSeed * 6.0) * 0.06 + sin(uv.x * 23.0 - uTime * 0.4 + aSeed) * 0.02;
        p.xz *= 1.0 + w; p.y += sin(uv.x * 6.0 + uTime * 0.2 + aSeed * 3.0) * ${(R * 0.03).toFixed(2)} * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uA, uB, uC; varying vec2 vUv; varying float vSeed;
      void main(){
        float bottom = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.15, 1.0, vUv.y));
        float curtain = 0.55 + 0.45 * sin(vUv.x * 140.0 + uTime * 0.8 + sin(vUv.x * 30.0 + uTime * 0.3) * 3.0);
        float ends = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
        vec3 c = mix(uA, uB, smoothstep(0.05, 0.5, vUv.y));
        c = mix(c, uC, smoothstep(0.5, 1.0, vUv.y) * (0.5 + 0.5 * sin(vUv.x * 5.0 + vSeed * 4.0)));
        float a = bottom * curtain * ends * (0.6 + 0.4 * sin(uTime * 0.5 + vSeed * 5.0 + vUv.x * 4.0)) * 0.45;
        gl_FragColor = vec4(c * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const ag = [];
  const auroraDefs = [[-2.1, 1.3, 0.28, 0.2], [-1.2, 1.1, 0.33, 0.26], [0.4, 1.0, 0.26, 0.22]]; // start-azimut, spreiding, basis-hoogte, hoogte
  auroraDefs.forEach(([a0, span, yb, hh], k) => {
    const N = 64, pos = [], uv = [], seed = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = a0 + span * u, rr = R * (0.78 - 0.05 * k);
      for (let j = 0; j <= 1; j++) {
        pos.push(Math.cos(a) * rr, R * (yb + hh * j), Math.sin(a) * rr); uv.push(u, j); seed.push(k * 1.7);
      }
      if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1)); g.setIndex(idx);
    ag.push(g);
  });
  const aurora = new THREE.Mesh(mergeGeometries(ag), auroraMat); aurora.renderOrder = -997; aurora.frustumCulled = false; group.add(aurora);

  // hemel volgt de camera en past binnen camera.far
  dome.onBeforeRender = (r, s, cam) => {
    group.position.copy(cam.position);
    const sc = Math.min(1, (cam.far * 0.92) / R);
    group.scale.setScalar(sc); group.updateMatrixWorld(true);
  };
  attachScale(stars, smat);
  const prev = stars.onBeforeRender;
  stars.onBeforeRender = (r, s, cam) => { prev(r, s, cam); smat.uniforms.uSizeMul.value = group.scale.x * R / 400; };

  return {
    group,
    update(dt, t) {
      smat.uniforms.uTime.value = t; auroraMat.uniforms.uTime.value = t; domeMat.uniforms.uTime.value = t;
      haloMat.opacity = 0.7 + 0.08 * Math.sin(t * 0.7);
    },
  };
}

// ---------------------------------------------------------------------------
// Instancing-helper
// ---------------------------------------------------------------------------
/**
 * makeGeoMat: fn() of waarde die { geometry, material } | [geometry, material] | Mesh | Group (props uit dit bestand) oplevert.
 * transforms: [{ position, rotation?: number(yaw)|Euler|Quaternion, scale?: number|Vector3 }] of Matrix4[].
 * Sprites/Points binnen een Group worden overgeslagen.
 */
export function scatterInstanced(scene, makeGeoMat, transforms) {
  let r = typeof makeGeoMat === 'function' ? makeGeoMat() : makeGeoMat;
  let geometry, material;
  if (Array.isArray(r)) [geometry, material] = r;
  else if (r && r.isObject3D) {
    r.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(r.matrixWorld).invert();
    const geos = [], mats = [];
    r.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      geos.push(g.index ? g.toNonIndexed() : g); mats.push(o.material);
    });
    if (geos.length === 1) { geometry = geos[0]; material = mats[0]; }
    else {
      // attributen gelijk maken
      const names = geos.map((g) => Object.keys(g.attributes).sort().join());
      const common = Object.keys(geos[0].attributes).filter((k) => geos.every((g) => g.attributes[k]));
      if (names.some((n) => n !== names[0])) geos.forEach((g) => { for (const k of Object.keys(g.attributes)) if (!common.includes(k)) g.deleteAttribute(k); });
      geometry = mergeGeometries(geos, true); material = mats;
    }
  } else { geometry = r.geometry; material = r.material; }
  const list = transforms || [];
  const im = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  list.forEach((tr, i) => {
    if (tr.isMatrix4) { im.setMatrixAt(i, tr); return; }
    p.copy(tr.position || p.set(0, 0, 0));
    const rot = tr.rotation;
    if (rot == null) q.identity();
    else if (typeof rot === 'number') q.setFromEuler(e.set(0, rot, 0));
    else if (rot.isQuaternion) q.copy(rot);
    else if (rot.isEuler) q.setFromEuler(rot);
    else q.setFromEuler(e.set(rot.x || 0, rot.y || 0, rot.z || 0));
    const sc = tr.scale;
    if (sc == null) s.set(1, 1, 1); else if (typeof sc === 'number') s.setScalar(sc); else s.copy(sc);
    im.setMatrixAt(i, m.compose(p, q, s));
  });
  im.count = list.length;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = false; im.receiveShadow = true;
  scene.add(im);
  return im;
}
