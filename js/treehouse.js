// treehouse.js — "Het Feeënboomhuis": een reusachtige oude boom buiten het dorp met hoog in de takken
// een warm, zacht feestboomhuis (grote ronde zaal rond de stam, band, kaarters, dansers, open haard,
// rond raam met uitzicht), een gang met kamers (bibliotheek, slaapkamer met slapende feetjes, keuken,
// balkon) en achterin "De Groene Kamer" (kinderversie: "De Toverkamer") met twee kikkerguards en
// Meneer Kwak. Fee Pluis brengt Snuf erheen (en weer terug).
//
// API (zie CONTRACT_TREEHOUSE.md):
//   buildTreehouse(scene, env, { createCharacter, makeProp, kids }) -> Treehouse
//   Treehouse = { contains(x,y,z), footprint(x,z), groundHeight(x,z), colliders, interiors, spawn, yaw,
//                 setup(api), update(dt, t, wdt, tw), busy, scn, dispose() }
// Alles statisch is samengevoegd per gebied (weinig draw calls); de binnenkant (meubels, wezentjes) wordt pas
// opgebouwd als Snuf er voor het eerst heen gaat en is alleen zichtbaar/geanimeerd als hij in de buurt is.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildVip } from './treehouse_vip.js';   // VIP-inrichting van de club (18+ / kinderversie)

const TAU = Math.PI * 2;
export const TREE = { x: -115, z: 30, floor: 42 };
const TX = TREE.x, TZ = TREE.z, F = TREE.floor;
// zaal (lokaal: oorsprong = midden van de stam op vloerhoogte; +x = oost (naar het dorp), +z = noord)
const RH = 11.0, RW = 0.4, RT = 3.0, WALL_H = 5.5, ROOF_TOP = 9.4;
const ROOMS = {
  corridor: { x0: -1.6, x1: 1.6, z0: 11.0, z1: 33.0, h: 4.2 },
  library:  { x0: -9.0, x1: -1.9, z0: 13.0, z1: 21.0, h: 4.4 },
  bunk:     { x0: -9.0, x1: -1.9, z0: 23.0, z1: 31.0, h: 4.4 },
  kitchen:  { x0: 1.9, x1: 9.0, z0: 13.0, z1: 21.0, h: 4.4 },
  balcony:  { x0: 1.9, x1: 9.0, z0: 23.0, z1: 31.0, h: 0 },
  club:     { x0: -10.5, x1: 10.5, z0: 33.3, z1: 50.0, h: 5.0 },   // groter VIP-gedeelte
  porch:    { x0: -5.0, x1: 5.0, z0: -17.0, z1: -11.0, h: 0 },
};
const DOORS = { library: 16.5, bunk: 26.5, kitchen: 16.5, balcony: 27.0 };   // midden van de deuropening (z) in de gangmuur
const ARRIVE = new THREE.Vector3(0, 0, -14.6);                              // landingsplek op de veranda (lokaal)
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const W = (x, y, z) => new THREE.Vector3(x + TX, y + F, z + TZ);            // lokaal → wereld
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const polar = (r, deg, y = 0) => V3(r * Math.cos(deg * Math.PI / 180), y, r * Math.sin(deg * Math.PI / 180));
// kijkrichting (yaw, karakters kijken naar +Z bij yaw 0) van a naar b
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

// ---------------------------------------------------------------------------
// Matrices + geometrie-bouwer (alles met vertex-kleuren samenvoegen tot één mesh per materiaal)
// ---------------------------------------------------------------------------
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
}
class GB {
  constructor(uvScale = 0) { this.parts = []; this.uvScale = uvScale; }
  // color: hex | THREE.Color | fn(x,y,z,outColor) ; glow: extra zelf-licht (0..)
  add(geo, color = 0xffffff, m = null, glow = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (m) g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, n = P.count, c = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow);
    const fn = typeof color === 'function' ? color : null;
    if (!fn) _c.set(color);
    for (let i = 0; i < n; i++) {
      if (fn) fn(P.getX(i), P.getY(i), P.getZ(i), _c);
      c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(gl, 1));
    if (this.uvScale) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { uv[i * 2] = P.getX(i) * this.uvScale; uv[i * 2 + 1] = P.getZ(i) * this.uvScale; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    this.parts.push(g);
    return g;
  }
  build(bake) {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (bake) bakeLight(g, bake);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
// "Gebakken" licht: elke vertex krijgt warm lamplicht (binnen) of koel maanlicht (buiten), plus zachte
// verdonkering naar plafond/hoeken. Goedkoop op de telefoon en het geeft die warme, zachte sfeer.
function bakeLight(g, B) {
  const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, n = P.count;
  const lights = B.lights || [];
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
    const inside = B.inside ? B.inside(x + nx * 0.3, y + ny * 0.3, z + nz * 0.3) : true;
    let r, gg, b;
    if (inside) {
      const a = B.ambIn || [0.5, 0.4, 0.36];
      const ao = 0.72 + 0.28 * clamp(y / 1.2, 0, 1) - 0.12 * clamp((y - 3.2) / 3, 0, 1);
      r = a[0] * ao; gg = a[1] * ao; b = a[2] * ao;
      for (const L of lights) {
        const dx = L.x - x, dy = L.y - y, dz = L.z - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) + 1e-4;
        const lam = Math.max(0.3, (dx * nx + dy * ny + dz * nz) / d * 0.7 + 0.3);
        const k = L.i * lam / (1 + d2 / (L.r * L.r));
        r += L.c[0] * k; gg += L.c[1] * k; b += L.c[2] * k;
      }
    } else {
      const a = B.ambOut || [0.42, 0.42, 0.62];
      const up = 0.75 + 0.25 * ny;
      r = a[0] * up; gg = a[1] * up; b = a[2] * up;
      for (const L of B.outLights || []) {
        const dx = L.x - x, dy = L.y - y, dz = L.z - z, d2 = dx * dx + dy * dy + dz * dz;
        const k = L.i / (1 + d2 / (L.r * L.r)); r += L.c[0] * k; gg += L.c[1] * k; b += L.c[2] * k;
      }
    }
    C.setXYZ(i, C.getX(i) * Math.min(1.7, r), C.getY(i) * Math.min(1.6, gg), C.getZ(i) * Math.min(1.6, b));
  }
  C.needsUpdate = true;
}
// getaperde buis langs een curve (takken, wortels)
function taperTube(curve, r0, r1, segs = 10, rad = 8, wob = 0.08, seed = 1) {
  const fr = curve.computeFrenetFrames(segs, false), pos = [], idx = [], R = mulberry(seed);
  const ph = R() * 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, c = curve.getPointAt(t), r = lerp(r0, r1, Math.pow(t, 0.8));
    for (let j = 0; j <= rad; j++) {
      const a = j / rad * TAU, k = 1 + wob * Math.sin(a * 3 + ph + t * 7);
      const nx = fr.normals[i], bx = fr.binormals[i];
      pos.push(c.x + (nx.x * Math.cos(a) + bx.x * Math.sin(a)) * r * k, c.y + (nx.y * Math.cos(a) + bx.y * Math.sin(a)) * r * k, c.z + (nx.z * Math.cos(a) + bx.z * Math.sin(a)) * r * k);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < rad; j++) {
    const a = i * (rad + 1) + j, b = a + rad + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const curve = pts => new THREE.CatmullRomCurve3(pts.map(p => V3(...p)));

// ---------------------------------------------------------------------------
// Materialen. Mist: het boomhuis en de boom krijgen minder mist (uFogK), zodat de boom vanuit het dorp als
// herkenningspunt boven het bos uitsteekt.
// ---------------------------------------------------------------------------
const FOG_K = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth * uFogK );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
function warmMat({ fogK = 1, self = 0.6, rough = 0.85, map = null, side = THREE.FrontSide, metal = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, map, side });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFogK = { value: fogK }; sh.uniforms.uSelf = { value: self };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uFogK;\nuniform float uSelf;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (uSelf + vGlow);')
      .replace('#include <fog_fragment>', FOG_K);
  };
  m.customProgramCacheKey = () => `th-warm-${fogK}-${self}-${map ? 1 : 0}-${side}`;
  return m;
}
function glowMat({ fogK = 0.5, map = null, transparent = false, additive = false, opacity = 1, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, map, transparent: transparent || additive, opacity, side,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !(transparent || additive) });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFogK = { value: fogK };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFogK;').replace('#include <fog_fragment>', FOG_K);
  };
  m.customProgramCacheKey = () => `th-glow-${fogK}-${map ? 1 : 0}-${additive}-${side}`;
  return m;
}
// twinkelende lichtjes (slingers, lantaarn-gloed, vuurvliegjes in de boom): één draw call per groep
function makeTwinkles(list, { fogK = 0.25, maxPx = 220, minPx = 0 } = {}) {
  const n = list.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n), tw = new Float32Array(n);
  list.forEach((p, i) => {
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    _c.set(p.c ?? 0xffd890); col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    size[i] = p.s ?? 0.25; ph[i] = p.ph ?? Math.random() * 10; tw[i] = p.tw ?? 0.35;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('phase', new THREE.BufferAttribute(ph, 1)); g.setAttribute('tw', new THREE.BufferAttribute(tw, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uScale: { value: 340 }, uFogD: { value: 0.014 }, uFogK: { value: fogK }, uMax: { value: maxPx }, uMin: { value: minPx }, uBright: { value: 1 } },
    vertexShader: `attribute float size; attribute float phase; attribute float tw; attribute vec3 color;
      uniform float uT, uScale, uFogD, uFogK, uMax, uMin, uBright; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float k = 1.0 - tw + tw * (0.5 + 0.5 * sin(uT * (1.3 + fract(phase * 7.13) * 2.4) + phase * 6.283));
        float d = -mv.z; float fog = exp(-uFogD * uFogD * d * d * uFogK);
        vC = color * k * fog * uBright; gl_PointSize = clamp(size * uScale / max(0.2, d), uMin, uMax); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); a *= a; gl_FragColor = vec4(vC * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 3;
  return pts;
}

// ---------------------------------------------------------------------------
// Canvas-texturen
// ---------------------------------------------------------------------------
function cvs(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function plankTex() {
  const t = cvs(256, 256, (x, w, h) => {
    const R = mulberry(7), cols = ['#b07a48', '#a86f3e', '#b98552', '#9e6838', '#b37c46'];
    for (let i = 0; i < 8; i++) {
      x.fillStyle = cols[i % cols.length]; x.fillRect(0, i * 32, w, 32);
      // nerf
      for (let k = 0; k < 9; k++) { x.strokeStyle = `rgba(70,40,20,${0.08 + R() * 0.1})`; x.lineWidth = 1 + R(); x.beginPath(); const y0 = i * 32 + 3 + R() * 26; x.moveTo(0, y0); for (let s = 0; s <= 8; s++) x.lineTo(s * 32, y0 + Math.sin(s * 1.3 + k) * 2.2); x.stroke(); }
      x.fillStyle = 'rgba(50,25,10,0.55)'; x.fillRect(0, i * 32, w, 2);
      const cut = (R() * w) | 0; x.fillRect(cut, i * 32, 2, 32);
      x.fillStyle = 'rgba(60,30,15,0.5)'; for (let k = 0; k < 2; k++) { x.beginPath(); x.arc(cut + 8 + R() * 60, i * 32 + 16, 2, 0, TAU); x.fill(); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function rugTex(kids) {
  return cvs(256, 256, (x, w) => {
    const c = w / 2, rings = kids ? ['#ff8ad0', '#ffd84a', '#7ad8ff', '#b78aff', '#ff8ad0', '#fff0c0'] : ['#b8433f', '#e0a040', '#3f8f86', '#7a3f8a', '#c25a3a', '#f0d090'];
    x.clearRect(0, 0, w, w);
    for (let i = 0; i < rings.length; i++) { x.fillStyle = rings[i]; x.beginPath(); x.arc(c, c, c - 6 - i * 19, 0, TAU); x.fill(); }
    x.fillStyle = 'rgba(255,240,210,0.8)';
    for (let r = 30; r < 120; r += 19) for (let a = 0; a < TAU; a += 10 / r) { x.beginPath(); x.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 1.6, 0, TAU); x.fill(); }
    x.strokeStyle = '#f3e2c0'; x.lineWidth = 2; for (let a = 0; a < TAU; a += 0.06) { x.beginPath(); x.moveTo(c + Math.cos(a) * (c - 8), c + Math.sin(a) * (c - 8)); x.lineTo(c + Math.cos(a) * (c - 1), c + Math.sin(a) * (c - 1)); x.stroke(); }
  });
}
function runnerTex() {
  const t = cvs(64, 256, (x, w, h) => {
    x.fillStyle = '#8a2f3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#e0a040'; x.fillRect(4, 0, 5, h); x.fillRect(w - 9, 0, 5, h);
    for (let y = 8; y < h; y += 32) { x.fillStyle = '#f0d090'; x.beginPath(); x.moveTo(w / 2, y); x.lineTo(w / 2 + 12, y + 12); x.lineTo(w / 2, y + 24); x.lineTo(w / 2 - 12, y + 12); x.fill(); x.fillStyle = '#3f8f86'; x.beginPath(); x.arc(w / 2, y + 12, 4, 0, TAU); x.fill(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function signTex(text, { bg = '#7a4a28', fg = '#ffe6a8', w = 512, h = 128, font = 64, border = '#4a2a14' } = {}) {
  return cvs(w, h, (x) => {
    x.fillStyle = border; x.beginPath(); x.roundRect(0, 0, w, h, 26); x.fill();
    x.fillStyle = bg; x.beginPath(); x.roundRect(8, 8, w - 16, h - 16, 20); x.fill();
    for (let i = 0; i < 6; i++) { x.strokeStyle = 'rgba(40,20,8,0.18)'; x.beginPath(); x.moveTo(14, 20 + i * (h - 30) / 5); x.lineTo(w - 14, 22 + i * (h - 30) / 5); x.stroke(); }
    x.font = `800 ${font}px "Baloo 2", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillText(text, w / 2 + 3, h / 2 + 5); x.fillStyle = fg; x.fillText(text, w / 2, h / 2 + 2);
  });
}
function neonTex(text, color, w = 1024, h = 192) {
  return cvs(w, h, (x) => {
    x.clearRect(0, 0, w, h); x.font = `800 ${h * 0.5}px "Baloo 2", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = color; for (const b of [40, 22, 10]) { x.shadowBlur = b; x.fillStyle = color; x.fillText(text, w / 2, h / 2); }
    x.shadowBlur = 4; x.fillStyle = '#ffffff'; x.globalAlpha = 0.85; x.fillText(text, w / 2, h / 2);
  });
}
function quiltTex() {
  return cvs(128, 128, (x) => {
    const cols = ['#ff9ab8', '#ffd27a', '#9ad8ff', '#b79aff', '#9affc0', '#ffb08a'], R = mulberry(3);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = cols[(R() * cols.length) | 0]; x.fillRect(i * 16, j * 16, 16, 16); x.strokeStyle = 'rgba(255,255,255,0.6)'; x.setLineDash([2, 2]); x.strokeRect(i * 16 + 1.5, j * 16 + 1.5, 13, 13); }
  });
}
function paintingTex(seed) {
  return cvs(128, 96, (x, w, h) => {
    const R = mulberry(seed);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, ['#2a1f6a', '#3a2a7a', '#1f3a6a'][seed % 3]); g.addColorStop(1, '#f0a070'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff6c0'; x.beginPath(); x.arc(20 + R() * 90, 20 + R() * 15, 9, 0, TAU); x.fill();
    for (let k = 0; k < 3; k++) { x.fillStyle = ['#3a2a5a', '#2f5a4a', '#4a2a4a'][k]; x.beginPath(); x.moveTo(0, h); for (let s = 0; s <= 8; s++) x.lineTo(s * 16, h - 20 - k * 8 - Math.sin(s * 0.9 + seed + k) * 10); x.lineTo(w, h); x.fill(); }
    for (let k = 0; k < 3; k++) { const mx = 15 + R() * 100, my = h - 18; x.fillStyle = '#f0f0e0'; x.fillRect(mx - 1.5, my - 10, 3, 10); x.fillStyle = ['#ff5a6a', '#ff9ad0', '#7ad8ff'][k]; x.beginPath(); x.arc(mx, my - 10, 7, Math.PI, 0); x.fill(); }
    x.strokeStyle = '#d8a040'; x.lineWidth = 8; x.strokeRect(0, 0, w, h);
  });
}
function flameTex() {
  return cvs(64, 128, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h * 0.75, 2, w / 2, h * 0.6, h * 0.55);
    g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(0.25, 'rgba(255,200,90,0.95)'); g.addColorStop(0.55, 'rgba(255,110,40,0.6)'); g.addColorStop(1, 'rgba(255,60,20,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(w / 2, 2); x.bezierCurveTo(w * 0.95, h * 0.45, w * 0.95, h * 0.95, w / 2, h - 2); x.bezierCurveTo(w * 0.05, h * 0.95, w * 0.05, h * 0.45, w / 2, 2); x.fill();
  });
}
function hazeTex() {
  return cvs(128, 128, (x, w) => {
    const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, w);
  });
}
function noteTex() {
  return cvs(64, 64, (x) => { x.fillStyle = '#fff'; x.font = '800 52px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('♪', 32, 34); });
}
function zTex() { return cvs(64, 64, (x) => { x.fillStyle = '#fff'; x.font = '800 48px "Baloo 2", system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('z', 32, 34); }); }
function idCardTex(kids) {
  return cvs(256, 160, (x, w, h) => {
    x.fillStyle = kids ? '#ff8ad0' : '#6a4cff'; x.beginPath(); x.roundRect(0, 0, w, h, 18); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 26, w, 22);
    x.fillStyle = '#fff'; x.font = '800 22px "Baloo 2", system-ui'; x.fillText(kids ? 'TOVERPAS' : 'ZWAMMENPAS', 14, 44);
    x.fillStyle = '#ffe6c8'; x.fillRect(16, 62, 70, 80); x.fillStyle = '#ffb08a'; x.beginPath(); x.ellipse(51, 108, 20, 15, 0, 0, TAU); x.fill();   // de neus!
    x.fillStyle = '#5a3a8a'; x.fillRect(16, 62, 70, 16);
    x.fillStyle = '#fff'; x.font = '800 30px "Baloo 2", system-ui'; x.fillText('SNUF', 100, 96);
    x.font = '700 18px system-ui'; x.fillText(kids ? '★ groot genoeg ★' : 'leeftijd: 18+', 100, 126);
    x.fillStyle = '#ffd84a'; x.beginPath(); x.arc(220, 128, 14, 0, TAU); x.fill();
  });
}
function screenDraw(x, w, h, mode, kids) {
  x.fillStyle = '#0a1410'; x.fillRect(0, 0, w, h);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  if (mode === 0) { x.fillStyle = '#6aff9a'; x.font = '800 26px system-ui'; x.fillText('SCAN…', w / 2, h / 2); }
  else if (mode === 1) { x.fillStyle = '#ff5050'; x.font = '800 22px system-ui'; x.fillText('▮▮▮▯▯', w / 2, h / 2); }
  else { x.fillStyle = '#3aff6a'; x.font = '800 30px system-ui'; x.fillText(kids ? '✓ TOVER' : '✓ 18+', w / 2, h / 2); }
}

// ---------------------------------------------------------------------------
// Wezentjes. creatures.js (van de wezentjes-artiest) heeft voorrang; zolang die er niet is gebruiken we
// eenvoudige eigen modellen. Interface binnen deze module: { root, update(dt, t, s) } (s: talking, beat, act...).
// ---------------------------------------------------------------------------
let CR = null;   // creatures.js-module (optioneel)
export const ready = import('./creatures.js').then(m => { CR = m; }).catch(e => console.warn('creatures.js niet geladen', e));
const creatureMat = () => warmMat({ self: 0.42, rough: 0.6 });
const wingMat = () => glowMat({ additive: true, side: THREE.DoubleSide, fogK: 0.4 });
function sph(r, ws = 12, hs = 9) { return new THREE.SphereGeometry(r, ws, hs); }
function cyl(r0, r1, h, s = 10) { return new THREE.CylinderGeometry(r0, r1, h, s); }
function wingGeo(len, wid, tint, lower) {
  const s = new THREE.Shape(); s.moveTo(0, 0);
  if (lower) { s.bezierCurveTo(len * 0.3, -wid * 0.9, len * 0.9, -wid * 0.6, len * 0.75, -wid * 0.1); s.bezierCurveTo(len * 0.5, wid * 0.15, len * 0.2, wid * 0.1, 0, 0); }
  else { s.bezierCurveTo(len * 0.2, wid * 1.1, len * 1.05, wid * 1.05, len, wid * 0.35); s.bezierCurveTo(len * 0.9, -wid * 0.1, len * 0.4, -wid * 0.12, 0, 0); }
  const g = new THREE.ShapeGeometry(s, 8), P = g.attributes.position, c = new Float32Array(P.count * 3), tc = new THREE.Color(tint), wc = new THREE.Color(0xffffff);
  for (let i = 0; i < P.count; i++) { const k = clamp(Math.hypot(P.getX(i), P.getY(i)) / len, 0, 1); _c.copy(wc).lerp(tc, k).multiplyScalar(0.35 + 0.5 * k); c.set([_c.r, _c.g, _c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// een feetje: ±0.45 m, gloeiende vleugels die fladderen
function phFairy({ color = 0xff9ad0, hair = 0xffd84a, skin = 0xffe0c8, wing = 0x9ae8ff, sleep = false, mats } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = new GB();
  b.add(new THREE.ConeGeometry(0.11, 0.2, 12, 1, true), color, M(0, 0.1, 0));
  b.add(new THREE.CircleGeometry(0.11, 12), color, M(0, 0.0, 0, Math.PI / 2));
  b.add(sph(0.058, 10, 8), color, M(0, 0.215, 0, 0, 0, 0, 1, 1.25, 0.95));
  b.add(sph(0.075, 14, 11), skin, M(0, 0.33, 0.005));
  b.add(sph(0.081, 12, 9), hair, M(0, 0.355, -0.018, 0, 0, 0, 1, 0.92, 1));
  b.add(sph(0.038, 8, 6), hair, M(0, 0.43, -0.03));
  b.add(sph(0.012, 6, 4), 0x2a1830, M(-0.026, 0.335, 0.069)); b.add(sph(0.012, 6, 4), 0x2a1830, M(0.026, 0.335, 0.069));
  b.add(sph(0.014, 6, 4), 0xff8aa8, M(-0.045, 0.315, 0.058)); b.add(sph(0.014, 6, 4), 0xff8aa8, M(0.045, 0.315, 0.058));
  for (const s of [-1, 1]) { b.add(cyl(0.012, 0.011, 0.13, 5), skin, M(s * 0.075, 0.2, 0.02, 0.3, 0, s * 0.5)); b.add(cyl(0.013, 0.01, 0.12, 5), skin, M(s * 0.035, -0.05, 0)); b.add(sph(0.018, 6, 4), skin, M(s * 0.11, 0.15, 0.05)); }
  const bm = new THREE.Mesh(b.build(), mats?.body || creatureMat()); bm.castShadow = true; body.add(bm);
  const wm = mats?.wing || wingMat(), wings = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(0, 0.25, -0.045); body.add(piv);
    const gU = wingGeo(0.24, 0.13, wing, false), gL = wingGeo(0.17, 0.1, wing, true);
    const g = mergeGeometries([gU, gL]); gU.dispose(); gL.dispose();
    if (s < 0) g.scale(-1, 1, 1);
    const w = new THREE.Mesh(g, wm); w.rotation.y = s * 0.35; piv.add(w); wings.push(piv);
  }
  const ph = Math.random() * 10;
  return {
    root, body, glowColor: wing, height: 0.45,
    update(dt, t, s = {}) {
      const f = sleep || s.sleep ? 1.2 : (s.talking ? 30 : 22);
      const a = sleep || s.sleep ? 0.12 : 0.55 + 0.25 * Math.sin(t * 1.3 + ph);
      const fl = Math.sin(t * f + ph) * a;
      wings[0].rotation.y = -0.2 - fl; wings[1].rotation.y = 0.2 + fl;
      if (!s.noBob) { body.position.y = (sleep ? 0 : Math.sin(t * 2.4 + ph) * 0.04) + (s.talking ? Math.abs(Math.sin(t * 9)) * 0.02 : 0); body.rotation.z = sleep ? 0 : Math.sin(t * 1.7 + ph) * 0.1; }
    },
  };
}
// kikker: gast, guard (zwart pak, zonnebril, oortje), kwak (zwart pak + gouden ketting), drummer, kaarter
function phFrog({ kind = 'guest', color = 0x4fbf5a, kids = false, mats } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const suit = kind === 'guard' || kind === 'kwak', b = new GB(), belly = 0xd8f0a0, dark = suit ? (kids && kind === 'kwak' ? 0x5a2a8a : 0x15151c) : color;
  // zitten (gast/kaarter/kwak/drummer) of staan (guard)
  const stand = kind === 'guard';
  b.add(sph(0.36, 16, 12), dark, M(0, stand ? 0.62 : 0.4, 0, 0, 0, 0, 1, stand ? 1.25 : 0.95, 0.85));
  if (suit) {
    b.add(new THREE.ConeGeometry(0.13, 0.32, 3), 0xf4f4f0, M(0, stand ? 0.78 : 0.56, 0.24, -0.25, 0, Math.PI));
    b.add(new THREE.ConeGeometry(0.035, 0.2, 4), kind === 'kwak' ? 0xc81e3a : 0x15151c, M(0, stand ? 0.74 : 0.52, 0.31, -0.25, Math.PI / 4, Math.PI));
  } else b.add(sph(0.28, 14, 10), belly, M(0, 0.38, 0.12, 0, 0, 0, 0.9, 0.85, 0.7));
  const hy = stand ? 1.15 : 0.84;
  b.add(sph(0.32, 18, 12), color, M(0, hy, 0.03, 0, 0, 0, 1.15, 0.68, 1));
  b.add(sph(0.24, 14, 9), belly, M(0, hy - 0.08, 0.12, 0, 0, 0, 1.15, 0.45, 0.95));
  for (const s of [-1, 1]) {
    b.add(sph(0.11, 12, 9), color, M(s * 0.17, hy + 0.17, 0.08));
    b.add(sph(0.085, 12, 9), 0xffffff, M(s * 0.17, hy + 0.19, 0.13));
    b.add(sph(0.045, 8, 6), 0x101010, M(s * 0.17, hy + 0.2, 0.205));
    b.add(sph(0.2, 12, 9), color, M(s * 0.28, 0.14, 0.05, 0, 0, 0, 0.9, 0.65, 1.25));                    // dij
    b.add(sph(0.12, 10, 7), color, M(s * 0.25, 0.04, 0.32, 0, 0, 0, 1.3, 0.35, 1.6));                   // voet
  }
  b.add(new THREE.TorusGeometry(0.2, 0.014, 5, 20, Math.PI), 0x1a3a1a, M(0, hy - 0.04, 0.27, 0, 0, Math.PI, 1, 0.5, 1));   // grijns
  if (kind === 'guard') {
    b.add(new THREE.BoxGeometry(0.62, 0.11, 0.05), 0x050508, M(0, hy + 0.2, 0.24));
    for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.2, 0.13, 0.03), 0x111118, M(s * 0.17, hy + 0.19, 0.265));
    b.add(cyl(0.03, 0.03, 0.05, 6), 0x222228, M(0.36, hy + 0.05, 0.02, 0, 0, Math.PI / 2));
    b.add(new THREE.TorusGeometry(0.03, 0.006, 4, 8), 0xe8e8f0, M(0.37, hy - 0.08, 0.04, 0, Math.PI / 2));
    b.add(cyl(0.005, 0.005, 0.3, 4), 0xe8e8f0, M(0.36, hy - 0.25, 0.05, 0, 0, 0.1));
  }
  if (kind === 'kwak') {
    for (let i = 0; i < 16; i++) { const a = -0.15 + i / 15 * (Math.PI + 0.3); b.add(new THREE.TorusGeometry(0.03, 0.01, 5, 8), 0xffc830, M(Math.cos(a) * 0.24, 0.6 - Math.sin(a) * 0.17, 0.23 + Math.sin(a) * 0.08, 0, a, 0), 0.35); }
    b.add(cyl(0.07, 0.07, 0.02, 10), 0xffc830, M(0, 0.42, 0.32, Math.PI / 2), 0.4);
    b.add(new THREE.BoxGeometry(0.5, 0.1, 0.04), kids ? 0xff6ad5 : 0x0a0a0e, M(0, hy + 0.2, 0.25));        // zonnebril
  }
  const bm = new THREE.Mesh(b.build(), mats?.body || creatureMat()); bm.castShadow = true; body.add(bm);
  // armen (draaipunt schouder) + keelzak
  const arms = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * 0.32, stand ? 0.92 : 0.6, 0.05); body.add(piv);
    const ab = new GB(); ab.add(cyl(0.065, 0.055, 0.42, 8), suit ? dark : color, M(0, -0.2, 0)); ab.add(sph(0.08, 10, 7), color, M(0, -0.42, 0.02, 0, 0, 0, 1.2, 0.7, 1.2));
    if (suit) ab.add(cyl(0.07, 0.07, 0.05, 8), 0xf4f4f0, M(0, -0.36, 0));
    const am = new THREE.Mesh(ab.build(), mats?.body || creatureMat()); am.castShadow = true; piv.add(am); arms.push(piv);
  }
  const sacM = new THREE.Mesh(sph(0.12, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf0f8b0, roughness: 0.3, emissive: 0x404020 }));
  sacM.position.set(0, hy - 0.2, 0.2); body.add(sacM);
  const ph = Math.random() * 10;
  const api = {
    root, body, arms, hy, kind, height: stand ? 1.7 : 1.2,
    hold: null,   // optioneel voorwerp in de rechterhand (arm[1])
    update(dt, t, s = {}) {
      const tk = s.talking ? 1 : 0;
      sacM.scale.setScalar(0.6 + 0.4 * Math.max(0, Math.sin(t * (tk ? 9 : 1.4) + ph)) * (tk ? 1 : (Math.sin(t * 0.37 + ph) > 0.85 ? 1 : 0.15)));
      body.position.y = Math.sin(t * 1.8 + ph) * 0.012 + (s.beat ? s.beat * 0.03 : 0);
      body.rotation.x = s.lean || 0;
      if (!s.arms) {
        arms[0].rotation.set(-0.15 + Math.sin(t * 1.1 + ph) * 0.05, 0, -0.25);
        arms[1].rotation.set(-0.15 + Math.sin(t * 1.3 + ph) * 0.05 - tk * (0.4 + 0.3 * Math.sin(t * 5)), 0, 0.25);
      }
    },
  };
  return api;
}
// kever met luit
function phBeetle({ color = 0x2a8a9a, mats } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = new GB();
  b.add(sph(0.32, 16, 12), (x, y, z, c) => c.setHSL(0.5 + y * 0.25 + x * 0.1, 0.65, 0.32 + 0.12 * Math.max(0, z)), M(0, 0.5, -0.05, 0, 0, 0, 1, 1.2, 0.85));
  b.add(new THREE.BoxGeometry(0.012, 0.6, 0.02), 0x0a2a30, M(0, 0.55, 0.22, -0.2));
  b.add(sph(0.2, 14, 10), 0x1f2a3a, M(0, 0.95, 0.06));
  for (const s of [-1, 1]) {
    b.add(sph(0.06, 8, 6), 0xffffff, M(s * 0.09, 1.0, 0.2)); b.add(sph(0.032, 6, 5), 0x101010, M(s * 0.09, 1.0, 0.25));
    b.add(cyl(0.012, 0.008, 0.38, 5), 0x1f2a3a, M(s * 0.12, 1.25, 0.05, -0.3, 0, -s * 0.4)); b.add(sph(0.035, 6, 5), 0xffd84a, M(s * 0.2, 1.42, 0.0), 0.8);
    for (const y of [0.15, 0.3]) b.add(cyl(0.03, 0.02, 0.26, 5), 0x1f2a3a, M(s * 0.28, y, 0.1, 0, 0, s * 1.1));
  }
  const bm = new THREE.Mesh(b.build(), mats?.body || creatureMat()); bm.castShadow = true; body.add(bm);
  // luit (vast in de linker arm), rechter arm tokkelt
  const lute = new GB();
  lute.add(new THREE.SphereGeometry(0.2, 14, 8, 0, TAU, 0, Math.PI / 2), 0xb06a2a, M(0, 0, 0, -Math.PI / 2, 0, 0, 1, 1, 0.5));
  lute.add(cyl(0.2, 0.2, 0.01, 16), 0xe0b070, M(0, 0, 0.005, Math.PI / 2));
  lute.add(cyl(0.05, 0.05, 0.012, 10), 0x2a1408, M(0, 0.02, 0.012, Math.PI / 2));
  lute.add(new THREE.BoxGeometry(0.06, 0.5, 0.03), 0x6a3a18, M(0, 0.4, 0.0)); lute.add(new THREE.BoxGeometry(0.08, 0.12, 0.03), 0x4a2410, M(0, 0.68, -0.02, 0.5));
  const lm = new THREE.Mesh(lute.build(), mats?.body || creatureMat()); lm.position.set(-0.05, 0.55, 0.3); lm.rotation.set(0.1, 0, 1.0); body.add(lm);
  const arm = new THREE.Group(); arm.position.set(0.26, 0.62, 0.12); body.add(arm);
  const ab = new GB(); ab.add(cyl(0.03, 0.025, 0.3, 5), 0x1f2a3a, M(0, -0.15, 0)); ab.add(sph(0.04, 6, 5), 0x1f2a3a, M(0, -0.3, 0));
  const am = new THREE.Mesh(ab.build(), mats?.body || creatureMat()); arm.add(am);
  const ph = Math.random() * 10;
  return { root, body, height: 1.45, update(dt, t, s = {}) { const bt = s.beat ?? 0; body.rotation.z = Math.sin(t * 2.2 + ph) * 0.06; body.position.y = bt * 0.03; arm.rotation.set(-0.9 + Math.sin(t * 14) * 0.25 * (s.play === false ? 0 : 1), 0, 0.6); } };
}
// mot met fluit
function phMoth({ color = 0xf0e0c0, mats } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const b = new GB();
  for (let i = 0; i < 4; i++) b.add(sph(0.16 - i * 0.015, 12, 9), i % 2 ? 0xe8d6b0 : color, M(0, 0.25 + i * 0.2, -0.02 * i));
  b.add(sph(0.15, 14, 10), 0xfff0d8, M(0, 1.05, 0.04));
  for (const s of [-1, 1]) {
    b.add(sph(0.07, 10, 8), 0x1a1030, M(s * 0.075, 1.08, 0.15)); b.add(sph(0.022, 6, 5), 0xffffff, M(s * 0.085, 1.1, 0.21), 0.6);
    b.add(new THREE.ConeGeometry(0.06, 0.32, 6), 0xd8b880, M(s * 0.1, 1.33, 0.02, -0.2, 0, -s * 0.35, 1, 1, 0.25));
  }
  b.add(sph(0.18, 12, 9), 0xfffaf0, M(0, 0.82, 0.05, 0, 0, 0, 1.2, 0.5, 1));   // pluizige kraag
  const bm = new THREE.Mesh(b.build(), mats?.body || creatureMat()); bm.castShadow = true; body.add(bm);
  const fl = new THREE.Mesh(cyl(0.018, 0.018, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0xe8e0d0, metalness: 0.7, roughness: 0.3 }));
  fl.position.set(0.18, 0.96, 0.2); fl.rotation.set(0, 0, Math.PI / 2 - 0.25); body.add(fl);
  const wm = mats?.wing || wingMat(), wings = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(0, 0.75, -0.12); body.add(piv);
    const g = mergeGeometries([wingGeo(0.6, 0.38, 0xd890ff, false), wingGeo(0.45, 0.3, 0xffb070, true)]); if (s < 0) g.scale(-1, 1, 1);
    const w = new THREE.Mesh(g, wm); piv.add(w); wings.push(piv);
  }
  const ph = Math.random() * 10;
  return { root, body, glowColor: 0xd890ff, height: 1.4, update(dt, t, s = {}) { const f = Math.sin(t * 3 + ph) * 0.4; wings[0].rotation.y = -0.6 - f; wings[1].rotation.y = 0.6 + f; body.rotation.z = Math.sin(t * 1.6) * 0.08; body.position.y = (s.beat ?? 0) * 0.02 + Math.sin(t * 1.6) * 0.02; fl.rotation.x = Math.sin(t * 3.2) * 0.05; } };
}
// slak die bij het vuur ligt te slapen (ademt)
function phSnail(mats) {
  const root = new THREE.Group(), b = new GB();
  b.add(sph(0.22, 12, 8), 0xd8b890, M(0, 0.1, 0.05, 0, 0, 0, 1, 0.5, 2.4));
  b.add(sph(0.12, 10, 8), 0xd8b890, M(0, 0.22, 0.48));
  for (const s of [-1, 1]) b.add(cyl(0.015, 0.012, 0.2, 5), 0xd8b890, M(s * 0.05, 0.35, 0.52, -0.4, 0, s * 0.3));
  const body = new THREE.Mesh(b.build(), mats?.body || creatureMat()); root.add(body);
  const sh = new GB();
  sh.add(new THREE.TorusGeometry(0.22, 0.13, 10, 18), (x, y, z, c) => c.setHSL(0.85 + 0.08 * Math.sin(Math.atan2(y, z) * 3), 0.7, 0.55), M(0, 0.35, -0.12, 0, Math.PI / 2), 0.35);
  sh.add(sph(0.14, 10, 8), 0xff9ad0, M(0, 0.35, -0.12, 0, 0, 0, 0.8, 1, 1), 0.4);
  const shell = new THREE.Mesh(sh.build(), mats?.body || creatureMat()); root.add(shell);
  return { root, height: 0.6, update(dt, t) { shell.scale.setScalar(1 + Math.sin(t * 1.2) * 0.03); body.scale.y = 1 + Math.sin(t * 1.2) * 0.04; } };
}
// zachte gloed rond alle feetjes/lampjes in één Points-object (positie per frame bijgewerkt)
function glowPool(n, fogK = 0.3) {
  const list = []; for (let i = 0; i < n; i++) list.push({ x: 0, y: -999, z: 0, c: 0xffffff, s: 0.6, tw: 0.15 });
  const pts = makeTwinkles(list, { fogK, maxPx: 160 });
  let used = 0;
  return {
    pts,
    add(color, size) { const i = used++; if (i >= n) return -1; const C = pts.geometry.attributes.color, S = pts.geometry.attributes.size; _c.set(color); C.setXYZ(i, _c.r * 0.8, _c.g * 0.8, _c.b * 0.8); S.setX(i, size); C.needsUpdate = S.needsUpdate = true; return i; },
    set(i, v) { if (i < 0) return; pts.geometry.attributes.position.setXYZ(i, v.x, v.y, v.z); },
    flush() { pts.geometry.attributes.position.needsUpdate = true; },
  };
}

// ---------------------------------------------------------------------------
// Ruimtes: binnen/buiten, vloer-voetafdruk, plafondhoogte (lokale coördinaten)
// ---------------------------------------------------------------------------
const roofInnerY = r => WALL_H + clamp((RH - r) / (RH - RT), 0, 1) * (ROOF_TOP - 0.7 - WALL_H);
const BOXES_IN = ['corridor', 'library', 'bunk', 'kitchen', 'club'];
function insideLocal(x, y, z) {
  if (y < -0.05) return false;
  const r = Math.hypot(x, z);
  if (r < RH && r > RT - 0.3 && y < roofInnerY(r)) return true;
  for (const k of BOXES_IN) { const R = ROOMS[k]; if (x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1 && y < R.h) return true; }
  return false;
}
function footLocal(x, z) {
  if (x * x + z * z < (RH + RW) * (RH + RW)) return true;
  if (x > -1.95 && x < 1.95 && z > 10 && z < 33.4) return true;
  if (x > -9.35 && x < 9.35 && z > 12.6 && z < 31.4) return true;   // kamers + balkon
  if (x > ROOMS.club.x0 - 0.35 && x < ROOMS.club.x1 + 0.35 && z > 32.9 && z < ROOMS.club.z1 + 0.4) return true;   // club
  if (x > -5.35 && x < 5.35 && z > -17.35 && z < -10) return true;   // veranda
  return false;
}
// in welk gebied staat Snuf (lokaal)? 'hall' | 'porch' | kamernaam | null
function areaAt(x, y, z) {
  if (y < -3 || y > 14) return null;
  const r = Math.hypot(x, z);
  if (r < RH + 0.3) return 'hall';
  for (const k of ['corridor', 'library', 'bunk', 'kitchen', 'balcony', 'club', 'porch']) { const R = ROOMS[k]; if (x > R.x0 - 0.3 && x < R.x1 + 0.3 && z > R.z0 - 0.3 && z < R.z1 + 0.3) return k; }
  return null;
}

// ---------------------------------------------------------------------------
// Buitenkant: de reuzenboom + schil van het boomhuis (altijd zichtbaar, ook vanuit het dorp)
// ---------------------------------------------------------------------------
const MOSS = new THREE.Color(0.12, 0.38, 0.32);
const WOOD = [0x8a5a34, 0x7e5230, 0x93623a, 0x845632];
const plankCol = (a, R0 = RH) => { const i = Math.floor(a * R0 / 0.32) & 3; return WOOD[i]; };
const UPPER = [0xd29a5e, 0xc68c52, 0xdaa468, 0xbf8650], WAIN_Y = 1.05, TRIM_Y = 1.2;
const SPLITS = [WAIN_Y, TRIM_Y];
// binnenmuur: donkerrode lambrisering, gouden lijst, lichte honingplanken (k = plank-index)
function wallHex(y, k, club) {
  if (club) return y < WAIN_Y ? 0x1a3a26 : y < TRIM_Y ? 0xc8a040 : (k & 1 ? 0x173322 : 0x1c3c28);
  return y < WAIN_Y ? (k & 1 ? 0x7a3428 : 0x84382c) : y < TRIM_Y ? 0xe8b860 : UPPER[k & 3];
}
// splits een muurstuk [y0,y1] op de lambriseringshoogtes (zodat de kleuren scherp wisselen)
function ySplit(y0, y1, fn) { let a = y0; for (const s of SPLITS) if (s > a + 0.01 && s < y1 - 0.01) { fn(a, s); a = s; } fn(a, y1); }
const HALL_LIGHTS = [];   // gevuld in hallLights()
function hallLights() {
  if (HALL_LIGHTS.length) return HALL_LIGHTS;
  const f = polar(10.0, 205, 0.9); HALL_LIGHTS.push({ x: f.x, y: f.y, z: f.z, c: [1.0, 0.55, 0.22], i: 1.5, r: 5.5 });
  for (let i = 0; i < 10; i++) { const p = polar(7.2, i * 36 + 18, 4.1); HALL_LIGHTS.push({ x: p.x, y: p.y, z: p.z, c: [1.0, 0.75, 0.42], i: 0.42, r: 3.6 }); }
  for (let i = 0; i < 6; i++) { const p = polar(3.6, i * 60, 2.5); HALL_LIGHTS.push({ x: p.x, y: p.y, z: p.z, c: [1.0, 0.8, 0.5], i: 0.25, r: 2.5 }); }
  const s = polar(8, 320, 2.2); HALL_LIGHTS.push({ x: s.x, y: s.y, z: s.z, c: [0.9, 0.45, 0.9], i: 0.5, r: 3.5 });   // podiumlampjes
  HALL_LIGHTS.push({ x: 10.6, y: 2.6, z: 0, c: [0.35, 0.4, 0.8], i: 0.5, r: 3 });                                    // maanlicht door het raam
  for (const z of [14, 19, 24, 29]) HALL_LIGHTS.push({ x: 0, y: 3.4, z, c: [1.0, 0.72, 0.4], i: 0.5, r: 3.2 });          // gang
  HALL_LIGHTS.push({ x: -6, y: 3.0, z: 17, c: [1.0, 0.78, 0.45], i: 0.7, r: 3.5 }, { x: -4, y: 1.6, z: 15, c: [1.0, 0.7, 0.4], i: 0.4, r: 2.5 });  // bieb
  HALL_LIGHTS.push({ x: -5.5, y: 3.0, z: 27, c: [0.7, 0.7, 1.0], i: 0.45, r: 3.5 }, { x: -8, y: 1.0, z: 27, c: [1.0, 0.85, 0.6], i: 0.35, r: 2.5 });  // slaapkamer
  HALL_LIGHTS.push({ x: 7.8, y: 1.2, z: 17, c: [1.0, 0.5, 0.2], i: 1.0, r: 3.0 }, { x: 5.4, y: 3.2, z: 17, c: [1.0, 0.8, 0.5], i: 0.6, r: 3.5 });   // keuken
  return HALL_LIGHTS;
}
function clubLights(kids) {
  const c = kids ? [0.85, 0.35, 1.0] : [0.25, 1.0, 0.45];
  const K = ROOMS.club, KZ = K.z1 - 46;
  return [{ x: 0, y: 4.2, z: 45.5 + KZ, c, i: 0.9, r: 5 }, { x: K.x0 + 0.5, y: 4.4, z: 41, c, i: 0.5, r: 5 }, { x: K.x1 - 0.5, y: 4.4, z: 41, c, i: 0.5, r: 5 },
    { x: 0, y: 1.6, z: 43.2 + KZ, c: [1.0, 0.85, 0.5], i: 0.55, r: 2.4 }, { x: -5.5, y: 1.0, z: 38, c: [1.0, 0.7, 0.4], i: 0.35, r: 2.5 }, { x: 5.5, y: 1.0, z: 38.5, c: [1.0, 0.7, 0.4], i: 0.35, r: 2.5 },
    { x: 0, y: 3.5, z: 34.5, c: [1.0, 0.75, 0.45], i: 0.3, r: 3 }];
}
const OUT_LIGHTS = [
  { x: 11.8, y: 2.6, z: 0, c: [1, 0.7, 0.35], i: 0.9, r: 3.5 }, { x: 0, y: 1.6, z: -12, c: [1, 0.7, 0.35], i: 0.7, r: 4 },
  { x: -4.8, y: 2.3, z: -16.8, c: [1, 0.7, 0.35], i: 0.6, r: 3 }, { x: 4.8, y: 2.3, z: -16.8, c: [1, 0.7, 0.35], i: 0.6, r: 3 },
  { x: 9.3, y: 2, z: 27, c: [1, 0.7, 0.35], i: 0.5, r: 4 }];

// muur langs één zijde met gaten (deuren/ramen). side: 'N'|'S'|'E'|'W'; holes: [{c, w, y0, y1}]
function sideWall(gb, R, side, t, h, holes, colFn) {
  const alongX = side === 'N' || side === 'S';
  const a0 = alongX ? R.x0 - t : R.z0, a1 = alongX ? R.x1 + t : R.z1;
  const fixed = side === 'N' ? R.z1 + t / 2 : side === 'S' ? R.z0 - t / 2 : side === 'E' ? R.x1 + t / 2 : R.x0 - t / 2;
  const hs = (holes || []).slice().sort((p, q) => p.c - q.c);
  const piece = (s0, s1, y0, y1) => {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    const c = (s0 + s1) / 2, L = s1 - s0, hh = y1 - y0;
    ySplit(y0, y1, (a, b) => {
      const g = alongX ? new THREE.BoxGeometry(L, b - a, t) : new THREE.BoxGeometry(t, b - a, L);
      gb.add(g, (x, y, z, cc) => colFn(x, (a + b) / 2, z, cc), alongX ? M(c, (a + b) / 2, fixed) : M(fixed, (a + b) / 2, c));
    });
  };
  let s = a0;
  for (const H of hs) {
    const h0 = H.c - H.w / 2, h1 = H.c + H.w / 2;
    piece(s, h0, 0, h); piece(h0, h1, 0, H.y0); piece(h0, h1, H.y1, h);
    s = h1;
  }
  piece(s, a1, 0, h);
  return fixed;
}
// raamkozijn + kruisje (rechthoekig), in muur langs side
function winFrame(gb, side, fixed, c, w, y0, y1, col = 0x5a3418) {
  const alongX = side === 'N' || side === 'S', t = 0.42, hh = y1 - y0, ym = (y0 + y1) / 2;
  const P = (a, y) => alongX ? [a, y, fixed] : [fixed, y, a];
  const box = (L, H, a, y) => { const g = alongX ? new THREE.BoxGeometry(L, H, t) : new THREE.BoxGeometry(t, H, L); const [x, yy, z] = P(a, y); gb.add(g, col, M(x, yy, z)); };
  box(w + 0.2, 0.12, c, y0 - 0.04); box(w + 0.2, 0.12, c, y1 + 0.04); box(0.1, hh, c - w / 2 - 0.03, ym); box(0.1, hh, c + w / 2 + 0.03, ym);
  const thin = (L, H, a, y) => { const g = alongX ? new THREE.BoxGeometry(L, H, 0.06) : new THREE.BoxGeometry(0.06, H, L); const [x, yy, z] = P(a, y); gb.add(g, col, M(x, yy, z)); };
  thin(w, 0.05, c, ym); thin(0.05, hh, c, ym);
}
function doorFrame(gb, side, fixed, c, w, h, col = 0x5a3418) {
  const alongX = side === 'N' || side === 'S', t = 0.46;
  const box = (L, H, a, y) => { const g = alongX ? new THREE.BoxGeometry(L, H, t) : new THREE.BoxGeometry(t, H, L); gb.add(g, col, alongX ? M(a, y, fixed) : M(fixed, y, a)); };
  box(0.16, h, c - w / 2 - 0.06, h / 2); box(0.16, h, c + w / 2 + 0.06, h / 2); box(w + 0.44, 0.2, c, h + 0.08);
}

function buildExterior(kids) {
  const grp = new THREE.Group(); grp.name = 'boomhuis-buiten';
  const R = mulberry(42);
  // ---- 1. boom: stam, wortels, takken, bladerdak ----
  const tb = new GB();
  {
    const ys = [-43, -40, -36, -31, -25, -18, -11, -5, -1.5, 0, 1.5, 3, 5.5, 7.5, 9.4, 11.5, 15, 19, 24, 30, 36];
    const rad = 22, pos = [], idx = [];
    const rr = y => y < 0 ? 3.05 + 1.5 * (-y / 43) + 7 * Math.exp(-(y + 43) / 4.2) : Math.max(1.1, 3.05 - 1.6 * (y / 30));
    ys.forEach((y, i) => { for (let j = 0; j <= rad; j++) { const a = j / rad * TAU, k = 1 + 0.07 * Math.sin(a * 7 + y * 0.35) + 0.035 * Math.sin(a * 13 - y * 0.8); const r = rr(y) * k; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); } });
    for (let i = 0; i < ys.length - 1; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }   // buitenkant naar buiten (was binnenstebuiten: stam leek doorzichtig)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    tb.add(g, (x, y, z, c) => {
      const a = Math.atan2(z, x), ridge = 0.5 + 0.5 * Math.sin(a * 7 + y * 0.35), moss = Math.max(0, Math.sin(a * 2.3 + y * 0.12) * Math.sin(y * 0.21 + 1)) * (y < 2 ? 1 : 0.3);
      c.setRGB(0.24 + 0.08 * ridge, 0.15 + 0.05 * ridge, 0.2 + 0.06 * ridge).lerp(MOSS, moss * 0.8);
      if (y > -0.2 && y < 9.6) c.setRGB(0.5 + 0.2 * ridge, 0.3 + 0.12 * ridge, 0.2 + 0.06 * ridge).lerp(MOSS, moss * 0.25);   // binnen in de zaal: warme schors met ribbels
    });
  }
  for (let i = 0; i < 8; i++) {   // wortels
    const a = i / 8 * TAU + 0.3 + R() * 0.3, L = 13 + R() * 6;
    tb.add(taperTube(curve([[Math.cos(a) * 4.5, -34, Math.sin(a) * 4.5], [Math.cos(a) * 8, -39.5, Math.sin(a) * 8], [Math.cos(a + 0.1) * L * 0.75, -42.3, Math.sin(a + 0.1) * L * 0.75], [Math.cos(a + 0.15) * L, -43.5, Math.sin(a + 0.15) * L]]), 2.4, 0.4, 12, 8, 0.12, i), (x, y, z, c) => c.setRGB(0.25, 0.16, 0.2).lerp(MOSS, clamp((-y - 40) / 3, 0, 0.6)));
  }
  const branchEnds = [], gb0 = [];
  for (let i = 0; i < 9; i++) {   // grote takken naar het bladerdak (niet voor het ronde raam: oost)
    const a = (i / 9) * TAU + 0.5 + R() * 0.3, y0 = 10.5 + R() * 9, L = 13 + R() * 9, y1 = y0 + 7 + R() * 6;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pts = [[ca * 1.5, y0 - 1, sa * 1.5], [ca * L * 0.4, y0 + 2.5, sa * L * 0.4], [ca * L * 0.75, y1 - 1.5, sa * L * 0.75], [ca * L, y1, sa * L]];
    tb.add(taperTube(curve(pts), 1.5, 0.35, 12, 8, 0.1, 10 + i), (x, y, z, c) => c.setRGB(0.27, 0.17, 0.22));
    branchEnds.push(pts);
  }
  // draagtak onder de gang/club + steunen onder de veranda
  const carry = [[-2.5, -14, 1], [-0.6, -4.8, 13], [0, -2.0, 26], [0, -2.2, 40], [0.6, -3.8, 49]];
  tb.add(taperTube(curve(carry), 2.4, 0.7, 18, 10, 0.08, 77), (x, y, z, c) => c.setRGB(0.27, 0.17, 0.21));
  for (const [sx, ex, ez] of [[-1, -7, 44], [1, 7, 42], [-1, -7.5, 20], [1, 7.5, 24]]) tb.add(taperTube(curve([[0, -2.5, ez - 8], [ex * 0.5, -1.6, ez - 4], [ex, -0.9, ez]]), 0.7, 0.3, 8, 7, 0.1, ex * 3 + ez), (x, y, z, c) => c.setRGB(0.29, 0.18, 0.22));
  tb.add(taperTube(curve([[0, -12, -2], [0, -5, -9], [0, -1.2, -15]]), 1.4, 0.6, 10, 8, 0.1, 5), (x, y, z, c) => c.setRGB(0.27, 0.17, 0.21));
  // bladerdak: zachte blobs teal/violet met lichte toppen
  const blobs = [];
  for (let i = 0; i < 46; i++) {
    let p;
    if (i < 9) { const e = branchEnds[i][3]; p = V3(e[0], e[1] + 1, e[2]); }
    else if (i < 40) { const a = R() * TAU, r = 4 + R() * 20; p = V3(Math.cos(a) * r, 18 + R() * 16 - r * 0.25, Math.sin(a) * r); }
    else { p = V3((R() - 0.5) * 14, 15 + R() * 4, 22 + R() * 22); }   // boven de gang/club
    if (p.x > 6 && Math.abs(p.z) < 9 && p.y < 17) p.y = 17;            // vrij uitzicht uit het ronde raam
    const s = 4 + R() * 3.5; blobs.push(p);
    const hue = R() < 0.6 ? 0.47 + R() * 0.06 : 0.72 + R() * 0.08;
    tb.add(new THREE.IcosahedronGeometry(s, 1), (x, y, z, c) => c.setHSL(hue, 0.55, clamp(0.16 + (y - p.y + s) / (2 * s) * 0.24, 0.1, 0.42)), M(p.x, p.y, p.z, R(), R(), R(), 1, 0.72, 1), 0.18);
  }
  for (let i = 0; i < 26; i++) { const e = branchEnds[i % 9], cu = curve(e), p = cu.getPointAt(0.45 + R() * 0.5); gb0.push([p.x + (R() - 0.5) * 2, p.y - 1.2 - R() * 1.5, p.z + (R() - 0.5) * 2, [0xffd890, 0xff9ad0, 0x9ae8ff, 0xc8ff9a][i % 4]]); }
  const bark = new THREE.Mesh(tb.build(), warmMat({ fogK: 0.32, self: 0.32, rough: 0.95 }));
  bark.castShadow = false; bark.receiveShadow = true; grp.add(bark);

  // ---- 2. schil van het huis ----
  const wb = new GB(), gb = new GB();   // wb: hout/steen (licht gebakken), gb: gloei (ramen van buiten, lantaarns)
  for (const [x, y, z, c] of gb0) { gb.add(new THREE.SphereGeometry(0.45, 10, 8), c, M(x, y, z, 0, 0, 0, 1, 1.3, 1)); wb.add(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4), 0x2a1a20, M(x, y + 1.1, z)); }
  // zaalmuur: segmenten rond met gaten
  const holes = [
    { a: 270, w: 2.6, y0: 0, y1: 3.1, door: true }, { a: 90, w: 2.4, y0: 0, y1: 3.1, door: true },
    { a: 0, w: 4.4, cy: 2.65, round: true },
    { a: 38, w: 1.3, cy: 2.6, round: true }, { a: 142, w: 1.3, cy: 2.6, round: true }, { a: 238, w: 1.3, cy: 2.6, round: true }, { a: 302, w: 1.3, cy: 2.9, round: true }, { a: 172, w: 1.1, cy: 3.0, round: true },
  ];
  const Rm = RH + RW / 2, R1 = RH + RW;
  const edges = [];
  { let a = 0; while (a < TAU - 1e-6) {
    let near = false; for (const H of holes) if (Math.abs(angDiff(a, H.a * Math.PI / 180)) * Rm < H.w / 2 + 0.6) near = true;
    const step = (near ? 0.14 : 0.9) / Rm; edges.push([a, Math.min(TAU, a + step)]); a += step; } }
  for (const [a0, a1] of edges) {
    const am = (a0 + a1) / 2, ch = 2 * R1 * Math.sin((a1 - a0) / 2) + 0.03;
    let gaps = [];
    for (const H of holes) {
      const u = angDiff(am, H.a * Math.PI / 180) * Rm;
      if (H.round) { const rr = H.w / 2; if (Math.abs(u) < rr) { const hh = Math.sqrt(rr * rr - u * u); gaps.push([H.cy - hh, H.cy + hh]); } }
      else if (Math.abs(u) < H.w / 2) gaps.push([H.y0, H.y1]);
    }
    let y = 0; gaps.sort((p, q) => p[0] - q[0]);
    const k = Math.floor(am * Rm / 0.34);
    const seg = (Y0, Y1) => { if (Y1 - Y0 > 0.01) ySplit(Y0, Y1, (y0, y1) => wb.add(new THREE.BoxGeometry(ch, y1 - y0, RW), wallHex((y0 + y1) / 2, k), M(Rm * Math.cos(am), (y0 + y1) / 2, Rm * Math.sin(am), 0, Math.PI / 2 - am, 0))); };
    for (const [g0, g1] of gaps) { seg(y, g0); y = Math.max(y, g1); }
    seg(y, WALL_H);
  }
  // kozijnen (rond) + deurposten + raamglans van buiten
  for (const H of holes) {
    const a = H.a * Math.PI / 180, ry = Math.PI / 2 - a, cx = Math.cos(a), cz = Math.sin(a);
    if (H.round) {
      wb.add(new THREE.TorusGeometry(H.w / 2 + 0.05, 0.13, 8, 40), 0x5a3418, M(Rm * cx, H.cy, Rm * cz, 0, ry, 0, 1, 1, 1.8));
      wb.add(new THREE.BoxGeometry(H.w, 0.07, 0.07), 0x5a3418, M(Rm * cx, H.cy, Rm * cz, 0, ry, 0));
      wb.add(new THREE.BoxGeometry(0.07, H.w, 0.07), 0x5a3418, M(Rm * cx, H.cy, Rm * cz, 0, ry, 0));
      if (H.w > 3) wb.add(new THREE.TorusGeometry(H.w / 4, 0.045, 6, 28), 0x5a3418, M(Rm * cx, H.cy, Rm * cz, 0, ry, 0));
      gb.add(new THREE.CircleGeometry(H.w / 2, 24), 0xffb860, M((R1 + 0.03) * cx, H.cy, (R1 + 0.03) * cz, 0, ry, 0));   // alleen van buiten zichtbaar
      wb.add(new THREE.BoxGeometry(H.w * 0.9, 0.12, 0.7), 0x6a4020, M((Rm + 0.05) * cx, H.cy - H.w / 2 - 0.04, (Rm + 0.05) * cz, 0, ry, 0));   // vensterbank
    } else {
      for (const s of [-1, 1]) { const b = a + s * (H.w / 2 + 0.1) / Rm; wb.add(new THREE.BoxGeometry(0.22, H.y1, 0.6), 0x5a3418, M(Rm * Math.cos(b), H.y1 / 2, Rm * Math.sin(b), 0, ry, 0)); }
      wb.add(new THREE.TorusGeometry(H.w / 2 + 0.1, 0.14, 8, 24, Math.PI), 0x5a3418, M(Rm * cx, H.y1 - 0.02, Rm * cz, 0, ry, 0, 1, 0.55, 2.2));
    }
  }
  // dakrand onder de hoed + ring bovenop de muur
  wb.add(new THREE.TorusGeometry(Rm, 0.22, 6, 72), 0x5a3418, M(0, WALL_H, 0, Math.PI / 2));
  wb.add(new THREE.TorusGeometry(Rm, 0.16, 6, 72), 0x5a3418, M(0, 0.08, 0, Math.PI / 2));
  // platform onder de zaal + balken
  wb.add(new THREE.CylinderGeometry(RH + 0.9, RH - 1.5, 1.3, 48), (x, y, z, c) => c.setHex(plankCol(Math.atan2(z, x), RH + 1)).multiplyScalar(0.75), M(0, -0.66, 0));
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; wb.add(new THREE.BoxGeometry(9, 0.5, 0.5), 0x5a3a24, M(Math.cos(a) * 7.5, -1.55, Math.sin(a) * 7.5, 0, -a, -0.25)); }
  // veranda (vloer + reling + lantaarnpalen)
  const PR = ROOMS.porch;
  wb.add(new THREE.BoxGeometry(PR.x1 - PR.x0 + 0.3, 0.6, PR.z1 - PR.z0 + 0.6), 0x6a4426, M(0, -0.31, (PR.z0 + PR.z1) / 2 - 0.2));
  const rail = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(L / 1.2)), ry = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) { const x = lerp(x0, x1, i / n), z = lerp(z0, z1, i / n); wb.add(new THREE.CylinderGeometry(0.07, 0.08, 1.05, 6), 0x6a4020, M(x, 0.52, z)); }
    for (const y of [0.55, 1.02]) wb.add(new THREE.BoxGeometry(0.11, 0.1, L), 0x7a4a24, M((x0 + x1) / 2, y, (z0 + z1) / 2, 0, ry, 0));
  };
  rail(PR.x0, PR.z1 - 0.3, PR.x0, PR.z0); rail(PR.x0, PR.z0, PR.x1, PR.z0); rail(PR.x1, PR.z0, PR.x1, PR.z1 - 0.3);
  const lantern = (x, y, z, s = 1, col = 0xffc070) => {
    wb.add(new THREE.CylinderGeometry(0.09 * s, 0.14 * s, 0.08 * s, 8), 0x3a2410, M(x, y + 0.2 * s, z)); wb.add(new THREE.CylinderGeometry(0.12 * s, 0.09 * s, 0.06 * s, 8), 0x3a2410, M(x, y - 0.18 * s, z));
    gb.add(new THREE.SphereGeometry(0.15 * s, 10, 8), col, M(x, y, z, 0, 0, 0, 1, 1.25, 1));
  };
  for (const x of [PR.x0 + 0.2, PR.x1 - 0.2]) { wb.add(new THREE.CylinderGeometry(0.08, 0.1, 2.1, 6), 0x5a3418, M(x, 1.05, PR.z0 + 0.2)); lantern(x, 2.3, PR.z0 + 0.2); }
  lantern(-1.7, 3.4, -11.9, 1.2); lantern(1.7, 3.4, -11.9, 1.2);
  // hoed van de zaal: grote paarse paddenstoel met gloeistippen (stam steekt erdoorheen)
  {
    const prof = [[RH + 1.7, WALL_H - 0.55], [RH + 1.55, WALL_H - 0.2], [RH + 0.6, WALL_H + 0.75], [9, 7.2], [6.5, 8.5], [4.4, 9.35], [RT + 0.35, ROOF_TOP + 0.35]].map(([r, y]) => new THREE.Vector2(r, y));
    const capCol = kids ? [0.95, 0.42, 0.7] : [0.62, 0.28, 0.72];
    wb.add(new THREE.LatheGeometry(prof, 64), (x, y, z, c) => c.setRGB(...capCol).multiplyScalar(0.85 + 0.25 * clamp((y - WALL_H) / 4, 0, 1)));
    wb.add(new THREE.RingGeometry(RH + 0.2, RH + 1.72, 64, 1), 0xe8d8f0, M(0, WALL_H - 0.5, 0, Math.PI / 2));   // onderrand (lamellen-kleur)
    for (let i = 0; i < 34; i++) { const a = R() * TAU, t = R(), r = lerp(RH + 0.8, 4.8, t), y = lerp(WALL_H + 0.45, 9.2, t) + 0.1; gb.add(new THREE.SphereGeometry(0.28 + R() * 0.35, 8, 6), kids ? 0xfff0a0 : 0xffd8f8, M(Math.cos(a) * r, y, Math.sin(a) * r, 0, 0, 0, 1, 0.35, 1)); }
    // binnenplafond (normalen naar binnen) + balken
    const inner = [[RT + 0.05, ROOF_TOP - 0.7], [RH * 0.5 + RT * 0.5, (ROOF_TOP - 0.7 + WALL_H) / 2], [RH + 0.25, WALL_H]].map(([r, y]) => new THREE.Vector2(r, y));
    wb.add(new THREE.LatheGeometry(inner, 64), (x, y, z, c) => c.setHex([0x6a4058, 0x744862, 0x664056, 0x704a5e][Math.floor(Math.atan2(z, x) * 9) & 3]));
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = (RH + RT) / 2, y = roofInnerY(r) - 0.15, L = RH - RT + 0.4, tilt = Math.atan2(ROOF_TOP - 0.7 - WALL_H, RH - RT); wb.add(new THREE.BoxGeometry(L, 0.24, 0.22), 0x5a3418, M(Math.cos(a) * r, y, Math.sin(a) * r, 0, -a, tilt)); }
    wb.add(new THREE.TorusGeometry(RT + 0.15, 0.2, 6, 30), 0x5a3418, M(0, ROOF_TOP - 0.75, 0, Math.PI / 2));
  }
  // schoorsteen (steen) achter de open haard
  { const c = polar(12.1, 205); for (let i = 0; i < 14; i++) wb.add(new THREE.BoxGeometry(1.25, 0.72, 1.25), (x, y, z, cc) => cc.setRGB(0.46, 0.4, 0.46), M(c.x + (R() - 0.5) * 0.08, 0.36 + i * 0.7, c.z + (R() - 0.5) * 0.08, 0, R() * 0.2, 0)); gb.add(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 10), 0xff8a40, M(c.x, 9.85, c.z)); }

  // ---- gang, kamers, balkon, club ----
  const t = 0.3, col = (x, y, z, c) => c.setHex(wallHex(y, Math.floor((x + z) / 0.34)));
  const colClub = (x, y, z, c) => c.setHex(wallHex(y, Math.floor((x + z) / 0.34), true));
  const C = ROOMS.corridor;
  const winC = [{ c: 12.2, w: 1.0, y0: 1.3, y1: 2.5 }, { c: 22.0, w: 1.0, y0: 1.3, y1: 2.5 }, { c: 32.0, w: 0.8, y0: 1.4, y1: 2.4 }];
  const doorC = (zc, w) => ({ c: zc, w, y0: 0, y1: 2.7 });
  const fW = sideWall(wb, { x0: C.x0, x1: C.x1, z0: 10.9, z1: 33.0 }, 'W', t, C.h, [...winC.filter(h => h.c > 21 && h.c < 23), doorC(DOORS.library, 1.6), doorC(DOORS.bunk, 1.6)], col);
  const fE = sideWall(wb, { x0: C.x0, x1: C.x1, z0: 10.9, z1: 33.0 }, 'E', t, C.h, [...winC.filter(h => h.c > 21 && h.c < 23), doorC(DOORS.kitchen, 1.6), doorC(DOORS.balcony, 1.8)], col);
  for (const [side, f] of [['W', fW], ['E', fE]]) { winFrame(wb, side, f, 22.0, 1.0, 1.3, 2.5); doorFrame(wb, side, f, DOORS[side === 'W' ? 'library' : 'kitchen'], 1.6, 2.7); doorFrame(wb, side, f, DOORS[side === 'W' ? 'bunk' : 'balcony'], side === 'W' ? 1.6 : 1.8, 2.7); gb.add(new THREE.PlaneGeometry(1.0, 1.2), 0xffb860, M(side === 'W' ? f - 0.16 : f + 0.16, 1.9, 22, 0, side === 'W' ? -Math.PI / 2 : Math.PI / 2)); }
  wb.add(new THREE.BoxGeometry(C.x1 - C.x0 + 2 * t, 0.16, C.z1 - 10.9), col, M(0, C.h + 0.08, (C.z1 + 10.9) / 2));   // gangplafond
  for (const s of [-1, 1]) wb.add(new THREE.BoxGeometry(2.4, 0.14, C.z1 - 10.4), 0x5a3a5a, M(s * 1.05, C.h + 0.62, (C.z1 + 10.9) / 2, 0, 0, s * -0.55));   // zadeldak
  // kamers (deurkant = gangmuur, die bestaat al)
  const caps = { library: kids ? 0x5fd0c0 : 0x2f9a8a, bunk: kids ? 0xff9ad0 : 0xd8609a, kitchen: kids ? 0xffb050 : 0xe07a30, club: kids ? 0x8a4ad8 : 0x1f6a3a };
  for (const k of ['library', 'bunk', 'kitchen', 'club']) {
    const Rr = ROOMS[k], west = Rr.x1 < 0, h = Rr.h;
    const outer = k === 'club' ? 'N' : (west ? 'W' : 'E');
    const win = k === 'club' ? [] : [{ c: (Rr.z0 + Rr.z1) / 2, w: 1.4, y0: 1.2, y1: 2.6 }];
    const fo = sideWall(wb, Rr, outer, t, h, win, k === 'club' ? colClub : col);
    if (win.length) { winFrame(wb, outer, fo, win[0].c, 1.4, 1.2, 2.6); gb.add(new THREE.PlaneGeometry(1.4, 1.4), 0xffb860, M(west ? fo - 0.16 : fo + 0.16, 1.9, win[0].c, 0, west ? -Math.PI / 2 : Math.PI / 2)); }
    if (k === 'club') {
      sideWall(wb, Rr, 'W', t, h, [], colClub); sideWall(wb, Rr, 'E', t, h, [{ c: 40, w: 1.0, y0: 2.2, y1: 3.0 }], colClub);
      const fS = sideWall(wb, { x0: Rr.x0, x1: Rr.x1, z0: 33.3, z1: Rr.z1 }, 'S', t, h, [{ c: 0, w: 2.2, y0: 0, y1: 3.0 }], (x, y, z, c) => (z > 33.2 ? colClub : col)(x, y, z, c));
      doorFrame(wb, 'S', fS, 0, 2.2, 3.0, 0x1a1a1a);
      gb.add(new THREE.PlaneGeometry(1.0, 0.8), kids ? 0xd890ff : 0x60ff90, M(8.8 + 0.16, 2.6, 40, 0, Math.PI / 2));
    } else {
      sideWall(wb, Rr, 'N', t, h, [], col); sideWall(wb, Rr, 'S', t, h, [], col);
    }
    wb.add(new THREE.BoxGeometry(Rr.x1 - Rr.x0 + 2 * t, 0.16, Rr.z1 - Rr.z0 + 2 * t), col, M((Rr.x0 + Rr.x1) / 2, h + 0.08, (Rr.z0 + Rr.z1) / 2));
    // paddenstoelhoed als dak
    const cw = (Rr.x1 - Rr.x0) / 2 + 1.2, cd = (Rr.z1 - Rr.z0) / 2 + 1.2, cx = (Rr.x0 + Rr.x1) / 2, cz = (Rr.z0 + Rr.z1) / 2;
    wb.add(new THREE.SphereGeometry(1, 28, 10, 0, TAU, 0, Math.PI / 2), (x, y, z, c) => c.setHex(caps[k]).multiplyScalar(0.8 + 0.3 * clamp((y - h) / 3, 0, 1)), M(cx, h + 0.05, cz, 0, 0, 0, cw, k === 'club' ? 2.6 : 2.9, cd));
    wb.add(new THREE.RingGeometry(0.75, 1, 28, 1), 0xeadcf0, M(cx, h + 0.04, cz, Math.PI / 2, 0, 0, cw, cd, 1));
    for (let i = 0; i < 10; i++) { const a = R() * TAU, e = 0.3 + R() * 0.55; gb.add(new THREE.SphereGeometry(0.22 + R() * 0.2, 7, 5), k === 'club' ? (kids ? 0xffd0ff : 0x9affb0) : 0xfff0e0, M(cx + Math.cos(a) * cw * e, h + 0.1 + Math.sqrt(1 - e * e) * (k === 'club' ? 2.6 : 2.9), cz + Math.sin(a) * cd * e, 0, 0, 0, 1, 0.4, 1)); }
  }
  // platform onder gang/kamers/club
  wb.add(new THREE.BoxGeometry(18.9, 0.7, 21.0), 0x6a4426, M(0, -0.36, 22.9));
  { const K = ROOMS.club, w = K.x1 - K.x0 + 0.9, d = K.z1 - 33.0 + 0.7; wb.add(new THREE.BoxGeometry(w, 0.7, d), 0x6a4426, M((K.x0 + K.x1) / 2, -0.36, 33.0 + d / 2 - 0.1)); }
  for (const z of [12, 22, 32, 42, 49]) wb.add(new THREE.BoxGeometry(z > 33 ? ROOMS.club.x1 - ROOMS.club.x0 + 1.4 : 19.4, 0.4, 0.4), 0x4a2e1a, M(0, -0.8, z));
  // balkon
  const BA = ROOMS.balcony;
  rail(BA.x1, BA.z0, BA.x1, BA.z1); rail(BA.x0 + 0.3, BA.z0, BA.x1, BA.z0); rail(BA.x0 + 0.3, BA.z1, BA.x1, BA.z1);
  lantern(BA.x1 - 0.1, 1.35, BA.z0 + 0.1, 0.9); lantern(BA.x1 - 0.1, 1.35, BA.z1 - 0.1, 0.9);

  const wood = new THREE.Mesh(wb.build({ lights: hallLights().concat(clubLights(kids)), inside: insideLocal, ambIn: [0.36, 0.27, 0.26], ambOut: [0.4, 0.37, 0.58], outLights: OUT_LIGHTS }), warmMat({ fogK: 0.38, self: 0.5 }));
  wood.receiveShadow = true; wood.castShadow = true; grp.add(wood);
  const glow = new THREE.Mesh(gb.build(), glowMat({ fogK: 0.22 }));
  grp.add(glow);
  // vloeren (planken-textuur, gebakken licht)
  const fb = new GB(0.5);
  fb.add(new THREE.RingGeometry(RT - 0.2, RH + 0.25, 72, 6), 0xffffff, M(0, 0.005, 0, -Math.PI / 2));
  for (const k of ['corridor', 'library', 'bunk', 'kitchen', 'club', 'balcony', 'porch']) {
    const Rr = ROOMS[k], z0 = k === 'corridor' ? 10.6 : Rr.z0, z1 = k === 'corridor' ? 33.15 : Rr.z1;
    fb.add(new THREE.PlaneGeometry(Rr.x1 - Rr.x0 + (k === 'corridor' ? 0 : 0.05), z1 - z0), k === 'club' ? (kids ? 0x9a7ab0 : 0x5a6a5a) : 0xffffff, M((Rr.x0 + Rr.x1) / 2, 0.006, (z0 + z1) / 2, -Math.PI / 2));
  }
  for (const k of ['library', 'kitchen']) fb.add(new THREE.PlaneGeometry(0.35, 1.6), 0xffffff, M(k === 'library' ? -1.75 : 1.75, 0.006, DOORS[k], -Math.PI / 2));
  fb.add(new THREE.PlaneGeometry(0.35, 1.6), 0xffffff, M(-1.75, 0.006, DOORS.bunk, -Math.PI / 2)); fb.add(new THREE.PlaneGeometry(0.35, 1.8), 0xffffff, M(1.75, 0.006, DOORS.balcony, -Math.PI / 2));
  fb.add(new THREE.PlaneGeometry(2.2, 0.4), 0xffffff, M(0, 0.006, 33.15, -Math.PI / 2));
  const floorTex = plankTex();
  const floor = new THREE.Mesh(fb.build({ lights: hallLights().concat(clubLights(kids)), inside: () => true, ambIn: [0.5, 0.4, 0.36] }), warmMat({ map: floorTex, self: 0.55, rough: 0.7, fogK: 0.4 }));
  floor.receiveShadow = true; grp.add(floor);
  // bord boven de voordeur
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map: signTex(kids ? 'Feeënboomhuis ★' : 'Feeënboomhuis'), transparent: true }));
  sign.position.set(0, 3.85, -RH - RW - 0.12); sign.rotation.y = Math.PI; grp.add(sign);
  // twinkelende lichtjes in de hele boom (zichtbaar vanuit het dorp)
  const tw = [], cols = [0xffd890, 0xff9ad0, 0x9ae8ff, 0xc8ff9a, 0xffffff];
  for (const pts of branchEnds) { const cu = curve(pts); for (let i = 0; i < 22; i++) { const p = cu.getPointAt(i / 21); tw.push({ x: p.x + (R() - 0.5) * 0.6, y: p.y - 0.4 - R() * 0.8, z: p.z + (R() - 0.5) * 0.6, c: cols[(R() * 5) | 0], s: 0.35 + R() * 0.25, tw: 0.6 }); } }
  for (const p of blobs) for (let i = 0; i < 6; i++) { const a = R() * TAU; tw.push({ x: p.x + Math.cos(a) * 4.5, y: p.y - 1.5 - R() * 2.5, z: p.z + Math.sin(a) * 4.5, c: cols[(R() * 5) | 0], s: 0.45 + R() * 0.3, tw: 0.7 }); }
  for (let i = 0; i < 70; i++) { const a = i * 0.55, y = -30 + i * 0.4; tw.push({ x: Math.cos(a) * (rr2(y)), y, z: Math.sin(a) * rr2(y), c: 0xffd890, s: 0.4, tw: 0.4 }); }   // spiraal om de stam
  for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; tw.push({ x: Math.cos(a) * (RH + 1.65), y: WALL_H - 0.55 - Math.abs(Math.sin(a * 12)) * 0.35, z: Math.sin(a) * (RH + 1.65), c: cols[i % 4], s: 0.3, tw: 0.5 }); }   // slinger langs de hoedrand
  for (let i = 0; i < 40; i++) tw.push({ x: (R() - 0.5) * 60, y: -30 + R() * 25, z: (R() - 0.5) * 60, c: 0xc8ff7a, s: 0.25, tw: 0.9 });   // vuurvliegjes rond de stam
  // grote zachte gloed bij de ramen/lantaarns (herkenbaar van ver)
  for (const L of OUT_LIGHTS) tw.push({ x: L.x, y: L.y, z: L.z, c: 0xffa850, s: 2.2, tw: 0.1 });
  for (const [x, y, z, c] of gb0) tw.push({ x, y, z, c, s: 2.4, tw: 0.2 });
  const lights = makeTwinkles(tw, { fogK: 0.1, maxPx: 120, minPx: 3.5 });
  grp.add(lights);
  return { grp, twinkles: [lights], floorTex };
}
function rr2(y) { return (y < 0 ? 3.05 + 1.5 * (-y / 43) + 7 * Math.exp(-(y + 43) / 4.2) : 3.05) + 0.35; }

// ---------------------------------------------------------------------------
// Botsing + camera-ruimtes (wereldcoördinaten)
// ---------------------------------------------------------------------------
const cboxL = (x0, y0, z0, x1, y1, z1, tag = 'boomhuis') => ({ type: 'box', min: W(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: W(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tag });
const ccylL = (x, z, r, y0, y1, tag = 'boomhuis') => ({ type: 'cyl', x: x + TX, z: z + TZ, r, y0: y0 + F, y1: y1 + F, tag });
function makeColliders() {
  const L = [], Rc = RH + 0.25;
  for (let a = 0; a < TAU; a += 0.8 / Rc) {
    const x = Math.cos(a) * Rc, z = Math.sin(a) * Rc;
    if (Math.abs(x) < 1.75 && Math.abs(z) > 9) continue;          // deuren noord/zuid
    L.push(ccylL(x, z, 0.5, -1, WALL_H + 0.6));
  }
  L.push(ccylL(0, 0, RT + 0.3, -1, 14), ccylL(0, 0, RT + 0.78, -1, 0.42));   // stam + rondbank (erop staan mag)
  L.push(cboxL(-11.7, WALL_H - 0.05, -11.7, 11.7, WALL_H + 0.7, 11.7));    // plafond (geen hoofd door het dak)
  const P = ROOMS.porch, T = 4.5;   // hoge onzichtbare reling: niet van de veranda springen
  L.push(cboxL(P.x0 - 0.35, -1, P.z0 - 0.35, P.x0, T, P.z1), cboxL(P.x1, -1, P.z0 - 0.35, P.x1 + 0.35, T, P.z1), cboxL(P.x0 - 0.35, -1, P.z0 - 0.35, P.x1 + 0.35, T, P.z0));
  const C = ROOMS.corridor, H = 4.6;
  const wallZ = (x0, x1, gaps) => { let z = 10.9; for (const [c, w] of gaps.sort((a, b) => a[0] - b[0])) { L.push(cboxL(x0, -1, z, x1, H, c - w / 2)); z = c + w / 2; } L.push(cboxL(x0, -1, z, x1, H, 33.3)); };
  wallZ(-1.9, -1.6, [[DOORS.library, 1.6], [DOORS.bunk, 1.6]]);
  wallZ(1.6, 1.9, [[DOORS.kitchen, 1.6], [DOORS.balcony, 1.8]]);
  L.push(cboxL(-1.9, C.h, 10.9, 1.9, C.h + 0.5, 33.3));
  for (const k of ['library', 'bunk', 'kitchen']) {
    const R = ROOMS[k], west = R.x1 < 0, t = 0.3;
    L.push(west ? cboxL(R.x0 - t, -1, R.z0 - t, R.x0, H, R.z1 + t) : cboxL(R.x1, -1, R.z0 - t, R.x1 + t, H, R.z1 + t));
    L.push(cboxL(R.x0 - t, -1, R.z0 - t, R.x1 + t, H, R.z0), cboxL(R.x0 - t, -1, R.z1, R.x1 + t, H, R.z1 + t));
    L.push(cboxL(R.x0, R.h, R.z0, R.x1, R.h + 0.5, R.z1));
  }
  const B = ROOMS.balcony;
  L.push(cboxL(B.x1, -1, B.z0 - 0.3, B.x1 + 0.35, T, B.z1 + 0.3), cboxL(1.9, -1, B.z0 - 0.35, B.x1, T, B.z0), cboxL(1.9, -1, B.z1, B.x1, T, B.z1 + 0.35));
  const K = ROOMS.club;
  L.push(cboxL(K.x0 - 0.3, -1, 33.0, K.x0, H + 0.6, K.z1 + 0.3), cboxL(K.x1, -1, 33.0, K.x1 + 0.3, H + 0.6, K.z1 + 0.3), cboxL(K.x0 - 0.3, -1, K.z1, K.x1 + 0.3, H + 0.6, K.z1 + 0.3));
  L.push(cboxL(K.x0 - 0.3, -1, 33.0, -1.1, H + 0.6, 33.3), cboxL(1.1, -1, 33.0, K.x1 + 0.3, H + 0.6, 33.3), cboxL(-1.1, 3.0, 33.0, 1.1, H + 0.6, 33.3));
  L.push(cboxL(K.x0, K.h, K.z0, K.x1, K.h + 0.5, K.z1));
  return L;
}
function makeInteriors() {
  const I = (id, x0, z0, x1, z1, h) => ({ id, min: W(x0, 0, z0), max: W(x1, h, z1), center: W((x0 + x1) / 2, 0, (z0 + z1) / 2), treehouse: true });
  const out = [I('TH_hall', -RH, -RH, RH, RH, 6.2)];
  for (const k of ['corridor', 'library', 'bunk', 'kitchen', 'club']) { const R = ROOMS[k]; out.push(I('TH_' + k, R.x0, k === 'corridor' ? 11.2 : R.z0, R.x1, R.z1, R.h)); }
  return out;
}

// ---------------------------------------------------------------------------
// Teksten (volwassen / kinderen)
// ---------------------------------------------------------------------------
const TXT = {
  adult: {
    fairy: 'Pluis', guard: 'Kikkerguard Bram', guard2: 'Kikkerguard Bart', kwak: 'Meneer Kwak', club: 'De Groene Kamer',
    pluisLines: ['Psst! Hé, jij daar met die neus!', 'Ik ben Pluis. Ik woon hoog in de oude reuzenboom, in het Feeënboomhuis.', 'Vanavond is er feest: muziek, kaarten, taart… en achterin zit iets héél bijzonders.'],
    pluisAgain: ['Daar ben je weer! Zin in nog een rondje feest?'],
    ask: 'Wil je met me mee naar het Feeënboomhuis?', yes: 'Ja, neem me mee!', no: 'Nee, nu even niet',
    pluisNo: 'Jammer! Je weet me te vinden. Ik fladder hier nog wel rond.', run: 'Eerst je race afmaken, snelle neus! Dan vlieg ik je erheen.',
    fly: ['Hou je neus vast!', 'Daar gaan we!'], arrive: 'Welkom in het Feeënboomhuis!', arriveToast: 'Het Feeënboomhuis',
    insideLines: ['Gezellig hè? Kijk vooral even uit het ronde raam!', 'Door de deur aan de achterkant kom je bij de kamers. En helemaal achterin… De Groene Kamer.'],
    askBack: 'Zal ik je terugbrengen naar het dorp?', backYes: 'Ja, terug naar het dorp', backNo: 'Nee, ik blijf nog even', backNo2: 'Goed zo! Feest!',
    backToast: 'Zwammendorp',
    guardLines: ['Ho ho ho. Rustig aan, kleine.', 'Dit is De Groene Kamer. Alleen voor volwassenen.'],
    guardQ: 'Hoe oud ben jij?', snufA: 'Oud genoeg, meneer. Achttien-plus!', guardDoubt: 'Dat zeggen ze allemaal. Pasje.', guardOk: 'Oké, kom maar binnen.',
    guardAfter: ['Je bent binnen geweest, je kent de regels.', 'Geen gedoe bij Meneer Kwak, hè.'], guard2Lines: ['…', 'Bram regelt de pasjes. Ik regel de rest.'],
    kwakLines: ['Ahh… een nieuw gezicht. Ga zitten, ga zitten.', 'Ik ben Meneer Kwak. In dit moeras regel ik de… bijzondere zaken.', 'Legendarische combi\'s, vriend. Niemand anders heeft ze. Wil je eens kijken?'],
    kwakClosed: 'De koffer blijft vandaag even dicht, vriend. Kom later terug.',
  },
  kids: {
    fairy: 'Pluis', guard: 'Kikkerwacht Bram', guard2: 'Kikkerwacht Bart', kwak: 'Meneer Kwak', club: 'De Toverkamer',
    pluisLines: ['Hoi hoi! Hé, jij daar met die grappige neus!', 'Ik ben Pluis. Ik woon hoog in de oude reuzenboom, in het Feeënboomhuis.', 'Vanavond is er feest: muziek, spelletjes, taart… en achterin is een geheime toverkamer!'],
    pluisAgain: ['Daar ben je weer! Zin in nog een rondje feest?'],
    ask: 'Wil je met me mee naar het Feeënboomhuis?', yes: 'Ja, neem me mee!', no: 'Nee, nu even niet',
    pluisNo: 'Oké! Je weet me te vinden. Ik fladder hier nog wel rond.', run: 'Eerst je race afmaken, snelle neus! Dan vlieg ik je erheen.',
    fly: ['Hou je neus vast!', 'Daar gaan we!'], arrive: 'Welkom in het Feeënboomhuis!', arriveToast: 'Het Feeënboomhuis',
    insideLines: ['Gezellig hè? Kijk vooral even uit het ronde raam!', 'Door de deur aan de achterkant kom je bij de kamers. En helemaal achterin… De Toverkamer!'],
    askBack: 'Zal ik je terugbrengen naar het dorp?', backYes: 'Ja, terug naar het dorp', backNo: 'Nee, ik blijf nog even', backNo2: 'Joepie! Feest!',
    backToast: 'Zwammendorp',
    guardLines: ['Ho ho! Wacht even, kleine.', 'Dit is De Toverkamer.'],
    guardQ: 'Ben je wel groot genoeg? Laat je toverpasje maar zien!', snufA: 'Tuurlijk! Kijk maar, hier is mijn toverpasje!', guardDoubt: 'Even scannen…', guardOk: 'Oké, kom maar binnen.',
    guardAfter: ['Veel plezier in De Toverkamer!', 'Niet rennen tussen de toverdrankjes, hè.'], guard2Lines: ['Kwaak!', 'Bram doet de pasjes. Ik doe de deur.'],
    kwakLines: ['Welkom in De Toverkamer, kleine vriend!', 'Ik ben Meneer Kwak. Ik verkoop de allerzeldzaamste toverdrankjes en toversnoepjes.', 'Legendarische tover-combi\'s! Wil je eens kijken?'],
    kwakClosed: 'Mijn toverkoffer is vandaag even dicht. Kom later terug!',
  },
};

// ---------------------------------------------------------------------------
// Het boomhuis
// ---------------------------------------------------------------------------
export function buildTreehouse(scene, env, opts = {}) {
  const kids = !!opts.kids, X = TXT[kids ? 'kids' : 'adult'];
  const root = new THREE.Group(); root.name = 'Feeenboomhuis'; root.position.set(TX, F, TZ); scene.add(root);
  const ext = buildExterior(kids); root.add(ext.grp);
  const twinkles = [...ext.twinkles];
  const colliders = makeColliders(), interiors = makeInteriors();
  const st = { built: false, area: null, k: 0, t: 0, scene: null, guardOpen: false, lastIn: -99, music: null, fog0: null, hemi: null, hemiC: null, hemiG: null, heroC: null, trips: 0 };
  const shared = { body: creatureMat(), wing: wingMat() };
  let api = null, inside = null;   // inside = opgebouwde binnenkant (lui)
  const npcs = {};                 // praatbare wezens: pluis (dorp), pluisIn, guard, guard2, kwak
  const fadeEl = () => document.getElementById('fade');
  const lp = new THREE.Vector3();
  const local = (v, out = lp) => out.set(v.x - TX, v.y - F, v.z - TZ);
  // warm puntlicht in de zaal + gekleurd licht in de club (alleen aan als Snuf dichtbij is)
  const hallLight = new THREE.PointLight(0xffa860, 0, 15, 1.4); hallLight.position.set(0, 3.6, 0); root.add(hallLight);
  const clubLight = new THREE.PointLight(kids ? 0xd070ff : 0x50ff80, 0, 12, 1.6); clubLight.position.set(0, 3.5, (ROOMS.club.z0 + ROOMS.club.z1) / 2); root.add(clubLight);

  const th = {
    name: 'Feeënboomhuis', root, kids, colliders, interiors,
    spawn: W(ARRIVE.x, 0, ARRIVE.z), yaw: 0,
    contains(x, y, z) { const a = areaAt(x - TX, y - F, z - TZ); return !!a; },
    footprint(x, z) { return footLocal(x - TX, z - TZ); },
    groundHeight(x, z) { return footLocal(x - TX, z - TZ) ? F : null; },
    get busy() { return !!st.scene; },
    get scn() { return st.scene?.snuf || null; },
    get area() { return st.area; },
    get open() { return st.guardOpen; },
    debug: { st, npcs, ROOMS, TREE, get inside() { return inside; }, local: (x, y, z) => W(x, y, z), buildInside: () => ensureInside() },
    setup, update, dispose, travel: (to) => startTravel(to), guardScene: () => startGuard(),
  };

  // ---------------- creatures.js (optioneel) ----------------
  let MUS = null, unBeat = null;
  import('./music.js').then(m => {
    MUS = m.music || m.default || null; if (st.disposed) { MUS = null; return; }
    try { unBeat = MUS?.onBeat?.((b, bar, zone) => { if (zone === 'boomhuis' || zone === 'kikkerclub' || zone === 'techno') { st.beatAt = st.t; st.beatN = b; st.beatZone = zone; st.beatBpm = MUS.bpm; } }); } catch { /* */ }
  }).catch(() => {});

  // ---------------- praatbare wezens ----------------
  function talker(cr, hover = 0, tagY = 1.55) {
    const r = new THREE.Group(); r.add(cr.root); cr.root.position.y = hover;
    const ch = { root: r, cr, update(dt, s) { cr.update(dt, st.t, { talking: s?.talking }); }, dispose() {} };
    return { ch, tagY };
  }
  function freeSpot(g) {
    const v = g.village; if (!v) return null;
    const sq = v.spots?.square || V3(0, 0, 13);
    const cands = [[6.5, 6], [-6.8, 6.5], [7.5, -1], [-7.5, -1], [8.5, 3], [-8.5, 3], [5, 9], [-5, 9]];
    for (const [dx, dz] of cands) {
      const x = sq.x + dx, z = sq.z + dz;
      if (v.contains && !v.contains(x, z)) continue;
      const hit = (g.level.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl' ? Math.hypot(x - q.x, z - q.z) < q.r + 1.6 : x > q.min.x - 1.6 && x < q.max.x + 1.6 && z > q.min.z - 1.6 && z < q.max.z + 1.6));
      const crowd = (g.npcs || []).some(n => Math.hypot(n.ch.root.position.x - x, n.ch.root.position.z - z) < 3.2);
      if (!hit && !crowd) return V3(x, v.groundHeight ? v.groundHeight(x, z) : 0, z);
    }
    return V3(sq.x + 6.5, 0, sq.z + 6);
  }
  function setup(a) {
    api = a; const g = api.game;
    if (inside && !inside.colPushed) { for (const c of inside.colliders) g.level.colliders.push(c); inside.colPushed = true; }   // binnenkant al gebouwd vóór setup
    // Pluis in het dorp
    const spot = freeSpot(g); st.villageSpot = spot;
    const pl = talker(mkFairy({ color: 0xff9ad0, hair: 0xffe070, wing: 0x9ae8ff, mats: shared }), 1.35, 2.15);
    npcs.pluis = api.addNpc({ voice: { pitch: 2.05, formant: 1.45, speed: 0.8 }, name: X.fairy, position: spot, yaw: Math.atan2(-spot.x, 13 - spot.z), tagY: 2.15,
      linesFn: () => (st.trips ? X.pluisAgain : X.pluisLines).slice(), onEnd: () => askTravel() }, pl.ch);
    // Pluis binnen (bij de voordeur van de zaal)
    const pin = W(...polar(8.3, 252).toArray());
    const pi2 = talker(mkFairy({ color: 0xff9ad0, hair: 0xffe070, wing: 0x9ae8ff, mats: shared }), 1.35, 2.15);
    npcs.pluisIn = api.addNpc({ voice: { pitch: 2.05, formant: 1.45, speed: 0.8 }, name: X.fairy, position: pin, yaw: 0.4, tagY: 2.15, lines: X.insideLines.slice(), onEnd: () => askBack() }, pi2.ch);
    // kikkerguards voor de clubdeur
    const gA = W(-1.05, 0, 31.7), gB = W(1.05, 0, 31.7);
    const ga = talker(mkFrog('guard', { kids, mats: shared }), 0, 2.05), gb = talker(mkFrog('guard', { kids, mats: shared, color: 0x3a9a4a }), 0, 2.05);
    npcs.guard = api.addNpc({ voice: { pitch: 0.62, formant: 0.8, grit: 0.3, speed: 1.15 }, name: X.guard, position: gA, yaw: Math.PI, tagY: 2.05, linesFn: () => (st.guardOpen ? X.guardAfter : X.guardLines).slice(), onEnd: () => { if (!st.guardOpen) startGuard(); } }, ga.ch);
    npcs.guard2 = api.addNpc({ voice: { pitch: 0.58, formant: 0.78, grit: 0.35, speed: 1.2 }, name: X.guard2, position: gB, yaw: Math.PI, tagY: 2.05, lines: X.guard2Lines.slice(), onEnd: () => { if (!st.guardOpen) startGuard(); } }, gb.ch);
    for (const p of [gA, gB]) colliders.push({ type: 'cyl', x: p.x, z: p.z, r: 0.5, y0: F - 0.5, y1: F + 2.0, tag: 'boomhuis' });
    st.doorCol = cboxL(-1.15, -0.5, 32.15, 1.15, 3.2, 33.3, 'clubdeur'); g.level.colliders.push(st.doorCol);
    for (const c of colliders.slice(-2)) g.level.colliders.push(c);
    // Meneer Kwak achter zijn bureau
    const kw = talker(mkFrog('kwak', { kids, mats: shared, color: 0x3f9a4a }), 0.42, 2.2);
    const kp = W(0, 0, 44.4 + ROOMS.club.z1 - 46);
    npcs.kwak = api.addNpc({ voice: { pitch: 0.4, formant: 0.6, grit: 0.9, speed: 1.6 }, name: X.kwak, position: kp, yaw: Math.PI, tagY: 2.2, lines: X.kwakLines.slice(), shop: 'legend', onEnd: n => openKwak(n) }, kw.ch);
    if (!kw.ch.cr.isCR) kw.ch.cr.root.scale.setScalar(1.25);
  }
  async function openKwak(n) {
    let ok = false; try { ok = await api.openLegend?.(n); } catch { ok = false; }
    if (!ok) api.say(X.kwak, X.kwakClosed, 2800);
  }
  async function askTravel() {
    const g = api.game;
    if (g.run?.active) { api.say(X.fairy, X.run, 2600); return; }
    const yes = await api.ask(X.fairy, X.ask, X.yes, X.no);
    if (api.game !== g) return;
    if (yes) startTravel('tree'); else api.say(X.fairy, X.pluisNo, 2600);
  }
  async function askBack() {
    const g = api.game;
    const yes = await api.ask(X.fairy, X.askBack, X.backYes, X.backNo);
    if (api.game !== g) return;
    if (yes) startTravel('village'); else api.say(X.fairy, X.backNo2, 2000);
  }
  // Pluis (dorp) fladdert heen en weer over het plein: achtjes, lusjes, korte sprintjes; komt Snuf dichtbij, dan remt
  // ze af en blijft ze bij hem hangen (praatknop bereikbaar). Tijdens een gesprek of de vliegscène staat ze stil.
  const flyS = { u: 0, pos: null, home: null, dash: 0 };
  function flyPluis(dt, t, g, p) {
    const n = npcs.pluis; if (!n || st.scene) return;
    const r = n.ch.root, inner = n.ch.cr.root;
    if (!flyS.home) { flyS.home = st.villageSpot.clone(); flyS.pos = r.position.clone(); }
    if (n.talking) { inner.position.y = 1.35 + Math.sin(t * 2) * 0.05; return; }
    const d = Math.hypot(p.pos.x - r.position.x, p.pos.z - r.position.z);
    const near = Math.hypot(p.pos.x - flyS.home.x, p.pos.z - flyS.home.z) < 9;
    flyS.dash = Math.max(0, flyS.dash - dt); if (!near && Math.random() < dt * 0.15) flyS.dash = 0.8;
    const slow = near ? Math.max(0.05, Math.min(1, (d - 2.5) / 5)) : 1;
    flyS.u += dt * (0.55 + flyS.dash * 1.8) * slow;
    const u = flyS.u, H = flyS.home;
    let tx = H.x + Math.sin(u) * 4.0, tz = H.z + Math.sin(u * 2) * 2.2;
    if (near && d < 6) {   // bij Snuf blijven hangen, ±1.8 m voor hem
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      tx = p.pos.x + fx * 1.8 + Math.sin(t * 0.9) * 0.35; tz = p.pos.z + fz * 1.8 + Math.cos(t * 0.7) * 0.25;
      const dh = Math.hypot(tx - H.x, tz - H.z); if (dh > 5) { tx = H.x + (tx - H.x) / dh * 5; tz = H.z + (tz - H.z) / dh * 5; }
    }
    flyS.pos.x += (tx - flyS.pos.x) * (1 - Math.exp(-dt * (near && d < 6 ? 1.8 : 3)));
    flyS.pos.z += (tz - flyS.pos.z) * (1 - Math.exp(-dt * (near && d < 6 ? 1.8 : 3)));
    r.position.set(flyS.pos.x, g.level.groundHeight(flyS.pos.x, flyS.pos.z) ?? 0, flyS.pos.z);
    // hoogte: zweven + af en toe een looping
    const loop = (u % 9) > 8.2 ? Math.sin(((u % 9) - 8.2) / 0.8 * Math.PI * 2) : 0;
    inner.position.y = 1.35 + Math.sin(t * 1.7) * 0.25 + (near && d < 6 ? 0 : 0.5 + Math.sin(u * 1.3) * 0.4) + loop * 0.6;
    inner.rotation.x = loop * 1.2; inner.rotation.z = Math.cos(u) * 0.25 * slow;
    if (!(near && d < 7)) r.rotation.y = Math.atan2(Math.cos(u) * 3.2, Math.cos(u * 2) * 3.6);
    if (Math.random() < 0.3 * slow && g.sparkles) { _fl.set(r.position.x, r.position.y + inner.position.y, r.position.z); g.sparkles.trail?.(_fl); }
  }
  const _fl = new THREE.Vector3();
  function ensureInside() {
    if (st.built) return inside;
    st.built = true;
    try { inside = buildInside({ kids, shared, createCharacter: opts.createCharacter, makeProp: opts.makeProp, X, glowTex: null, getApi: () => api }); }
    catch (e) { console.warn('boomhuis binnenkant', e); inside = null; return null; }
    root.add(inside.grp); twinkles.push(...inside.twinkles);
    if (api?.game?.level) { for (const c of inside.colliders) api.game.level.colliders.push(c); inside.colPushed = true; }
    return inside;
  }

  // ---------------- scènes: vliegen met Pluis, pasjescontrole ----------------
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _cp = new THREE.Vector3(), _lk = new THREE.Vector3();
  function setFade(op, col = '#fff1c4') { const f = fadeEl(); if (!f) return; f.style.transition = 'none'; f.style.background = col; f.style.opacity = op; }
  function poseObj() { return { w: 1, gL: [0, 0, 0, 0, 0, 0], gR: [0, 0, 0, 0, 0, 0], wL: V3(), wR: V3(), wLw: 0, wRw: 0, lx: 0, lz: 0, tw: 0, udy: 0, hrx: 0, hry: 0, hrz: 0, mo: 0, eye: 1, eyeS: 1, brow: 0, sy: 0 }; }
  const set6 = (a, ...v) => { for (let i = 0; i < 6; i++) a[i] = v[i]; };
  function startTravel(to) {
    const g = api?.game; if (!g || st.scene) return;
    if (to === 'tree') ensureInside();
    const p = g.player, fairy = to === 'tree' ? npcs.pluis : npcs.pluisIn, dest = to === 'tree' ? npcs.pluisIn : npcs.pluis;
    if (p.talkingTo) api.endTalk?.();
    const from = p.pos.clone(), yaw0 = p.yaw;
    const land = to === 'tree' ? W(ARRIVE.x, 0, ARRIVE.z) : st.villageSpot.clone().add(_a.set(-st.villageSpot.x, 0, 13 - st.villageSpot.z).normalize().multiplyScalar(1.8));
    if (to !== 'tree') land.y = g.level.groundHeight(land.x, land.z) ?? 0;
    const landYaw = to === 'tree' ? 0 : Math.atan2(st.villageSpot.x - land.x, st.villageSpot.z - land.z);
    { const ir = fairy.ch.cr.root; ir.position.y = 1.35; ir.rotation.x = ir.rotation.z = 0; }
    const pose = poseObj(), fr0 = fairy.ch.root.position.clone(), lift = to === 'tree' ? 7 : 2.6;
    const s = { T: 0, to, snuf: { rootPos: p.pos.clone(), curYaw: yaw0, walk: 0, pose }, done: false, ev: {} };
    api.letterbox?.(true); api.sfx('whoosh'); api.sfx('fee');
    api.say(X.fairy, X.fly[0], 1500);
    s.update = (dt) => {
      s.T += dt; const T = s.T, sp = g.sparkles;
      const once = k => (s.ev[k] ? false : (s.ev[k] = true));
      // vertrek
      if (T < 3.6) {
        const h = lift * sst(1.0, 3.5, T) * sst(1.0, 3.5, T);
        p.pos.set(from.x, from.y + h, from.z);
        s.snuf.curYaw = yaw0 + sst(1.1, 3.6, T) * TAU * 1.25;
        // feetje cirkelt om Snuf heen en strooit feeënstof
        const ang = T * 5.2, rad = lerp(1.3, 0.7, sst(0, 2.5, T));
        fairy.ch.root.position.set(p.pos.x + Math.cos(ang) * rad, p.pos.y + 0.1 + Math.sin(T * 3) * 0.2 - 1.35 + 0.9 + T * 0.25, p.pos.z + Math.sin(ang) * rad);
        if (sp) { _a.copy(fairy.ch.root.position); _a.y += 1.35; sp.trail?.(_a); if (Math.random() < 0.5) sp.burst?.(_b.set(p.pos.x + (Math.random() - 0.5), p.pos.y + 1.6, p.pos.z + (Math.random() - 0.5)), 2, [0xffe08a, 0xffffff, 0xffb0e0]); }
        // pose: armen wijd, verbaasd → juichend
        const k = sst(0.8, 1.6, T);
        set6(pose.gL, -0.62, 0.75 + 0.5 * k, 0.1, 0, 0, 0.6 + 0.6 * k); set6(pose.gR, 0.62, 0.75 + 0.5 * k, 0.1, 0, 0, -0.6 - 0.6 * k);
        pose.mo = 0.4 * k; pose.eyeS = 1 + 0.25 * k; pose.udy = Math.sin(T * 4) * 0.02;
        if (T > 1.2 && once('fly')) { api.sfx('whoosh'); api.say('Snuf', to === 'tree' ? 'Whoaaa! Ik vlieg!' : 'Daar gaan we weer!', 1600); }
        setFade(sst(2.7, 3.5, T));
        // camera: rondje om Snuf, kijkt omhoog naar hem
        const ca = yaw0 + Math.PI + 0.6 + T * 0.35, cd = to === 'tree' ? 4.6 + T * 0.4 : 3.6;
        _cp.set(from.x + Math.sin(ca) * cd, from.y + 1.4 + h * 0.35, from.z + Math.cos(ca) * cd); _lk.set(p.pos.x, p.pos.y + 0.9, p.pos.z);
        if (to !== 'tree') clampHallCam(_cp);
      } else {
        // aankomst
        if (once('tp')) {
          p.pos.copy(land); p.yaw = landYaw; s.snuf.curYaw = landYaw + TAU * 0.5;
          st.trips++; api.sfx('fee');
          if (to === 'tree') ensureInside();
        }
        const u = T - 3.6, h = 4.2 * (1 - sst(0, 2.2, u));
        p.pos.set(land.x, land.y + h, land.z);
        s.snuf.curYaw = landYaw + (1 - sst(0, 2.2, u)) * Math.PI;
        const k = 1 - sst(1.4, 2.2, u);
        set6(pose.gL, -0.6, 0.8 + 0.4 * k, 0.1, 0, 0, 0.6 + 0.5 * k); set6(pose.gR, 0.6, 0.8 + 0.4 * k, 0.1, 0, 0, -0.6 - 0.5 * k); pose.mo = 0.3 * k;
        pose.w = 1 - sst(2.0, 2.6, u);
        // bestemmings-feetje landt mee
        const df = dest.ch.root.position; if (!s.df0) s.df0 = df.clone();
        df.set(lerp(land.x + 1.4, s.df0.x, sst(1.5, 2.6, u)), lerp(land.y + h + 0.3 - 1.35 + 1.2, s.df0.y, sst(1.5, 2.6, u)), lerp(land.z + 0.6, s.df0.z, sst(1.5, 2.6, u)));
        if (g.sparkles && Math.random() < 0.7) g.sparkles.burst?.(_b.set(land.x + (Math.random() - 0.5) * 1.2, land.y + h + 0.6, land.z + (Math.random() - 0.5) * 1.2), 2, [0xffe08a, 0xffffff, 0x9ae8ff]);
        setFade(1 - sst(0, 0.9, u));
        if (u > 2.15 && once('land')) { api.sfx('land'); g.sparkles?.burst?.(_b.set(land.x, land.y + 0.2, land.z), 30, [0xffe08a, 0xffffff, 0xff9ad0]); api.say(X.fairy, to === 'tree' ? X.arrive : 'Tot snel, Snuf!', 2200); api.toast?.(to === 'tree' ? X.arriveToast : X.backToast, 1600); }
        const ca = landYaw + Math.PI + 0.35 - u * 0.12, cd = to === 'tree' ? 4.4 : 4.4;
        _cp.set(land.x + Math.sin(ca) * cd, land.y + 1.5 + h * 0.4, land.z + Math.cos(ca) * cd); _lk.set(p.pos.x, p.pos.y + 0.8, p.pos.z);
        if (u > 2.7) s.done = true;
      }
      p.vel.set(0, 0, 0); p.prevY = p.pos.y; s.snuf.rootPos.copy(p.pos);
      const c = g.camera; c.position.copy(_cp); c.lookAt(_lk);
    };
    s.end = () => {
      setFade(0); fairy.ch.root.position.copy(fr0);
      if (s.df0) dest.ch.root.position.copy(s.df0);
      p.vel.set(0, 0, 0); p.grounded = false; p.flip = -1; p.jumps = 0; p.groundRef = null; p.portalCd = 1; p.portalLock = true;
      api.letterbox?.(false); api.snapCamera?.();
      if (to === 'tree') setTimeout(() => api?.game === g && api.hint?.(kids ? 'Kijk rond! Achterin is De Toverkamer.' : 'Kijk rond! Achterin is De Groene Kamer.', 4200), 2600);
    };
    st.scene = s;
  }
  function startGuard() {
    const g = api?.game; if (!g || st.scene || st.guardOpen) return;
    ensureInside();
    const p = g.player, G = npcs.guard, G2 = npcs.guard2, I = inside;
    if (p.talkingTo) api.endTalk?.();
    const spot = W(-0.35, 0, 30.1), yaw = yawTo(spot, G.ch.root.position);
    const pose = poseObj(), s = { T: 0, snuf: { rootPos: spot.clone(), curYaw: yaw, walk: 0, pose }, ev: {} };
    const p0 = p.pos.clone();
    const card = I?.idCard; if (card) { p.ch.attach?.('handR', card); card.visible = true; }
    api.letterbox?.(true);
    s.update = (dt) => {
      s.T += dt; const T = s.T, once = k => (s.ev[k] ? false : (s.ev[k] = true));
      // Snuf schuift naar zijn plek
      const k0 = sst(0, 0.6, T); p.pos.lerpVectors(p0, spot, k0); s.snuf.walk = T < 0.6 ? 1.5 : 0;
      p.yaw = yaw; s.snuf.curYaw = yaw; s.snuf.rootPos.copy(p.pos); p.vel.set(0, 0, 0); p.prevY = p.pos.y;
      if (once('q')) api.say(X.guard, X.guardQ, 2300);
      if (T > 2.4 && once('a')) api.say('Snuf', X.snufA, 2000);
      if (!kids && T > 4.3 && once('d')) api.say(X.guard, X.guardDoubt, 1500);
      // pasje omhoog (rechterwant naar voren)
      const show = sst(2.4, 3.1, T) * (1 - sst(7.6, 8.2, T));
      set6(pose.gR, 0.3 + 0.32 * show, 0.62 + 0.42 * show, 0.18 + 0.4 * show, -0.2 - 1.0 * show, -0.5 * show, -0.3 - 0.2 * show);
      set6(pose.gL, -0.5, 0.55, 0.05, 0, 0, 0.3); pose.mo = T > 2.4 && T < 4.2 ? 0.25 + Math.sin(T * 14) * 0.15 : 0.05; pose.hry = -0.1 * show;
      // kaartlezer
      const R = I?.reader;
      if (R) {
        const out = sst(4.4, 5.2, T) * (1 - sst(7.4, 8.0, T));
        R.grp.visible = out > 0.01;
        const gp = G.ch.root.position; _a.set(spot.x - gp.x, 0, spot.z - gp.z).normalize();
        R.grp.position.set(lerp(gp.x + 0.45, gp.x + _a.x * 0.75 + 0.1, out), F + lerp(0.7, 1.05, out), lerp(gp.z - 0.1, gp.z + _a.z * 0.75, out));
        R.grp.rotation.set(-0.3, yawTo(R.grp.position, spot) , 0);
        G.ch.cr.arms?.[1]?.rotation.set(-0.2 - 1.2 * out, 0, 0.25);
        if (G.ch.cr.isCR) {
          R.body.visible = false; R.led.visible = false;
          if (T > 4.4 && once('scan')) { G.ch.cr.lock = true; G.ch.cr.cr.setAction('scan'); }
          if (I.idCard) { I.idCard.getWorldPosition(_a); R.grp.position.set(_a.x, _a.y + 0.3, _a.z); R.grp.lookAt(g.camera.position); R.grp.scale.setScalar(2.6); R.screen.mesh.position.set(0, 0, 0); }
          R.grp.visible = T > 5.1 && T < 7.6;
        }
        if (T > 5.2 && T < 6.4) { R.laser.visible = true; R.laser.position.y = 0.06 + Math.sin(T * 9) * 0.05; } else R.laser.visible = false;
        if (T > 5.3 && once('b1')) { api.sfx('beep'); R.screen(1); }
        if (T > 5.8 && once('b2')) api.sfx('beep');
        if (T > 6.4 && once('ok')) { api.sfx('beep', { ok: true }); R.screen(2); R.led.material.color.set(0x3aff6a); g.sparkles?.burst?.(R.grp.position, 14, [0x3aff6a, 0xffffff]); }
      }
      if (T > 6.6 && once('in')) api.say(X.guard, X.guardOk, 2400);
      // fluweel-koord los + deuren open
      const op = sst(7.2, 8.6, T);
      I?.openClub?.(op);
      if (G2) G2.ch.cr.arms?.[0]?.rotation.set(-0.2 - 0.9 * sst(6.9, 7.4, T) * (1 - sst(8.2, 8.8, T)), 0, -0.25);
      // camera: van opzij, Snuf + guard in beeld
      const gp = G.ch.root.position;
      _cp.set(spot.x - 1.15, F + 1.75, spot.z - 2.5); _lk.set((spot.x + gp.x) / 2 + 0.1, F + 1.15, (spot.z + gp.z) / 2 + 0.2);
      if (T > 4.3 && T < 6.9) { _cp.set(TX + 1.42, F + 1.45, TZ + 30.25); _lk.set(TX - 0.62, F + 0.98, TZ + 30.95); }
      if (T > 7.0) { _cp.set(0.0 + TX, F + 2.2, spot.z - 3.2); _lk.set(TX, F + 1.4, 33.3 + TZ); }
      const c = g.camera; c.position.copy(_cp); c.lookAt(_lk);
      if (T > 8.9) s.done = true;
    };
    s.end = () => {
      st.guardOpen = true; I?.openClub?.(1);
      const L = g.level.colliders, i = L.indexOf(st.doorCol); if (i >= 0) L.splice(i, 1);
      if (I?.idCard) { p.ch.detach?.('handR'); }
      if (I?.reader) I.reader.grp.visible = false;
      if (G.ch.cr.isCR) { G.ch.cr.lock = false; G.ch.cr.cr.setAction('crossArms'); }
      p.vel.set(0, 0, 0); api.letterbox?.(false); api.snapCamera?.();
      api.hint?.(kids ? 'De Toverkamer is open! Praat met Meneer Kwak.' : 'De Groene Kamer is open! Praat met Meneer Kwak.', 4000);
    };
    st.scene = s;
  }
  function clampHallCam(v) {
    local(v, _b); const r = Math.hypot(_b.x, _b.z);
    if (r > RH - 0.5) { _b.x *= (RH - 0.5) / r; _b.z *= (RH - 0.5) / r; }
    _b.y = Math.min(_b.y, roofInnerY(Math.hypot(_b.x, _b.z)) - 0.35);
    v.set(_b.x + TX, _b.y + F, _b.z + TZ);
  }

  // ---------------- per frame ----------------
  const _hw = new THREE.Color(0xffc890), _hg = new THREE.Color(0x5a3a2a), _rw = new THREE.Color(0xffe0b0);
  function update(dt, t, wdt = dt, tw = t) {
    if (!api) return;
    st.t += wdt;
    const g = api.game, p = g?.player; if (!p) return;
    local(p.pos);
    const area = areaAt(lp.x, lp.y, lp.z), dTree = Math.hypot(lp.x, lp.z - 15);
    st.area = area; if (area) st.lastIn = st.t;
    // in de boom: gewone achtergrondmuziek + jungle/water-ambience uit (alleen boomhuis-/techno-muziek); terug in het dorp weer aan
    const inTree = !!(area || (st.scene && st.scene.to === 'village' && !st.scene.ev?.tp) || (st.scene && st.scene.to === 'tree' && st.scene.ev?.tp));
    if (inTree !== !!st.ambOff && api.audio) { st.ambOff = inTree; try { api.audio.setScene(inTree ? 'none' : 'level'); if (inTree) api.audio.setTavern?.(0); } catch { /* */ } }
    flyPluis(dt, t, g, p);
    if (dTree < 75 && !st.built && !st.scene) ensureInside();
    // binnenkant per gebied tonen/animeren (LOD)
    st.game = g;
    if (inside) inside.update(wdt, st.t, area, lp, dt, st, npcs);
    // warmte: mist dunner (uitzicht!), hemellicht warmer, held-licht warmer
    const want = area === 'hall' || area === 'corridor' || area === 'library' || area === 'bunk' || area === 'kitchen' ? 1 : area === 'club' ? 0.8 : area ? 0.55 : 0;
    st.k = lerp(st.k, want, 1 - Math.exp(-dt * 2.5));
    const fog = g.scene.fog;
    if (fog && fog.density !== undefined) { if (st.fog0 == null) st.fog0 = fog.density; if (st.k > 0.001 || st.fogSet) { fog.density = lerp(st.fog0, 0.0068, st.k); st.fogSet = st.k > 0.001; } }
    if (!st.hemi) { st.hemi = g.scene.children.find(o => o.isHemisphereLight) || null; if (st.hemi) { st.hemiC = st.hemi.color.clone(); st.hemiG = st.hemi.groundColor.clone(); } if (g.heroLight) st.heroC = g.heroLight.color.clone(); }
    if (st.hemi && (st.k > 0.001 || st.hemiSet)) { st.hemi.color.copy(st.hemiC).lerp(_hw, st.k * 0.55); st.hemi.groundColor.copy(st.hemiG).lerp(_hg, st.k * 0.6); st.hemiSet = st.k > 0.001; }
    if (g.heroLight && st.heroC && (st.k > 0.001 || st.heroSet)) { g.heroLight.color.copy(st.heroC).lerp(_rw, st.k); st.heroSet = st.k > 0.001; }
    hallLight.intensity = 28 * clamp(1 - (Math.hypot(lp.x, lp.z) - 8) / 14, 0, 1) * (lp.y > -4 ? 1 : 0) * (0.92 + 0.08 * Math.sin(t * 7) * Math.sin(t * 3.1));
    clubLight.intensity = (area === 'club' || area === 'corridor' ? 14 : 0) * (st.guardOpen || area === 'club' ? 1 : 0.3);
    // in de gang/kamers/club (kleine raampjes) hoeft het dorp en bos niet getekend te worden
    const shortFar = !st.scene && area && area !== 'hall' && area !== 'porch' && area !== 'balcony';
    if (shortFar !== !!st.short) {
      if (st.far0 == null) st.far0 = g.camera.far;
      st.short = shortFar; g.camera.far = shortFar ? 75 : st.far0; g.camera.updateProjectionMatrix();
    }
    // in de zaal: alleen tot net voorbij het dorp tekenen (het verre bos verdwijnt toch in de mist)
    const midFar = !st.scene && area === 'hall';
    if (midFar !== !!st.mid && !st.short) { if (st.far0 == null) st.far0 = g.camera.far; st.mid = midFar; g.camera.far = midFar ? Math.min(st.far0, 135) : st.far0; g.camera.updateProjectionMatrix(); }
    else if (st.short) st.mid = false;
    // twinkels
    const dens = fog?.density ?? 0.014, sc = (api.renderer ? api.renderer.getDrawingBufferSize(_s).y : 390) / (2 * Math.tan((g.camera.fov || 60) * Math.PI / 360));
    for (const T of twinkles) { const u = T.material.uniforms; u.uT.value = t; u.uFogD.value = dens; u.uScale.value = sc; }
    // muziek per zone
    // gang + Groene Kamer: techno; in de gang dof door de muur (luider + nóg doffer richting de kikkerdeur), in de open deur half
    const zone = area === 'club' || area === 'corridor' ? 'techno' : area ? 'boomhuis' : null;
    if (MUS && zone !== st.music) {
      try { if (zone) MUS.play(zone, { fade: 1.6, kids }); else if (MUS.zone === st.music) MUS.stop({ fade: 2 }); } catch { /* */ }
      st.music = zone;
    }
    if (MUS) {
      let gz = st.music && (area === 'porch' || area === 'balcony') ? 0.5 : 1, mf = 0;
      if (area === 'corridor') {
        const k = Math.min(1, Math.max(0, (lp.z - 11) / 21));
        if (st.guardOpen && lp.z > 29) { const o = Math.min(1, (lp.z - 29) / 4.3); mf = 0.9 * (1 - o); gz = 0.8 + 0.2 * o; }
        else { mf = 0.75 + 0.15 * k; gz = 0.4 + 0.6 * k * k; }
      }
      if (Math.abs(gz - (st.musGain ?? 1)) > 0.01) { st.musGain = gz; try { MUS.setZoneGain?.(gz); } catch { /* */ } }
      if (Math.abs(mf - (st.muffle ?? 0)) > 0.005) { st.muffle = mf; try { MUS.setMuffle?.(mf); } catch { /* */ } }
    }
    // scène
    if (st.scene) {
      try { st.scene.update(dt); } catch (e) { console.warn('boomhuis-scène', e); st.scene.done = true; }
      if (st.scene.done) { const s = st.scene; st.scene = null; try { s.end?.(); } catch (e) { console.warn(e); } }
    }
    // binnen: camera iets vlakker (meer zaal, minder vloer), maar alleen als de speler niet zelf draait
    if (!st.scene && area && area !== 'porch' && area !== 'balcony' && api.cam && api.cam.dragT > 1.5) api.cam.pitch += (0.2 - api.cam.pitch) * (1 - Math.exp(-dt * 1.5));
    if (st.scene) { /* scène bepaalt de camera */ } else if (area === 'hall') {
      // camera binnen de ronde muren en onder het schuine plafond houden
      const c = g.camera; _a.copy(c.position); clampHallCam(_a);
      local(_a, _b); const r = Math.hypot(_b.x, _b.z);
      if (r < RT + 0.55 && r > 1e-3) { _b.x *= (RT + 0.55) / r; _b.z *= (RT + 0.55) / r; _a.set(_b.x + TX, _a.y, _b.z + TZ); }
      if (_a.distanceToSquared(c.position) > 1e-6) { c.position.copy(_a); c.lookAt(api.cam.look); }
    }
    // vangnet: van het boomhuis gevallen → Pluis vangt je op
    if (!st.scene && st.t - st.lastIn < 6 && lp.y < -2.5 && Math.hypot(lp.x, lp.z - 15) < 60 && p.alive) {
      p.pos.copy(W(ARRIVE.x, 0.2, ARRIVE.z)); p.vel.set(0, 0, 0); p.yaw = 0; api.snapCamera?.(); api.toast?.('Pluis vangt je op! ✨', 1600);
      g.sparkles?.burst?.(_a.copy(p.pos).setY(p.pos.y + 1), 30, [0xffe08a, 0xffffff]); api.sfx('fee');
    }
  }
  function dispose() {
    try { if (st.scene) { const f = fadeEl(); if (f) f.style.opacity = 0; } } catch {}
    st.scene = null;
    st.disposed = true;
    try { if (st.short && api?.game?.camera) { api.game.camera.far = st.far0; api.game.camera.updateProjectionMatrix(); } } catch { /* */ }
    try { unBeat?.(); if (MUS && st.music && MUS.zone === st.music) MUS.stop({ fade: 0.5 }); if (st.musGain && st.musGain !== 1) MUS?.setZoneGain?.(1); if (st.muffle) MUS?.setMuffle?.(0); } catch { /* */ }
    const q = document.getElementById('feeQ'); if (q) q.hidden = true;
    try { inside?.dispose?.(); } catch {}
    for (const k in npcs) try { npcs[k].ch.cr?.dispose?.(); } catch {}
    // de rest (geometrie/materialen/texturen) ruimt disposeGame() van main op via de scène
  }
  return th;
}

// adapters: creatures.js (één SkinnedMesh per wezen, rijke acties) als die er is, anders de eigen eenvoudige modellen.
// Gemeenschappelijke interface: { root, update(dt, t, s), isCR, cr, arms?, body? }
//   s: { act, talking, sleep, beatPhase, bpm, lookAt }   (onbekende acties vallen terug op 'idle')
function wrapC(c, base, talkAct = 'talk') {
  const w = { root: c.root, cr: c, isCR: true, base, lock: false,
    update(dt, t, s = {}) {
      const a = s.act || (s.talking ? talkAct : s.sleep ? 'sleep' : w.base);
      if (a && c.action !== a && !w.lock) c.setAction(a);
      _uo.beatPhase = s.beatPhase; _uo.bpm = s.bpm || 112; _uo.lookAt = s.lookAt || null;
      c.update(dt, t, s.beatPhase != null || s.lookAt ? _uo : undefined);
    },
    dispose() { try { c.dispose(); } catch { /* */ } } };
  return w;
}
const _uo = { beatPhase: null, bpm: 112, lookAt: null };
const _focusV = new THREE.Vector3();
function sleepify(c) { const base = c.acts || {}; if (base.sleep) { c.attn = 0; return; } c.acts = { ...base, sleep: (cc, o, u, t) => { (base.sit || base.idle || (() => {}))(cc, o, u, t); cc._eyeOpen = 0.03; } }; }
function mkFairy(o = {}) {
  try { if (CR?.makeFairy) { const c = CR.makeFairy({ color: o.color, hair: o.hair, scale: (o.scale || 1) * 1.35, trail: o.trail ?? !o.sleep }); if (o.sleep) { sleepify(c); c.halo && (c.halo.visible = false); } return wrapC(c, o.sleep ? 'sleep' : (o.act || 'hover'), o.talkAct || 'talk'); } } catch (e) { console.warn('makeFairy', e); }
  return phFairy(o);
}
const FROG_V = { guard: 'guard', kwak: 'suit', suit: 'suit', guest: 'guest', drummer: 'drummer', player: 'player' };
function mkFrog(kind, o = {}) {
  try {
    if (CR?.makeFrog) {
      const sc = { guard: 1.6, kwak: 1.3, suit: 1.05, guest: 1.0, drummer: 1.05, player: 1.0 }[kind] ?? 1;
      const c = CR.makeFrog({ variant: FROG_V[kind] || 'guest', scale: sc * (o.scale || 1), seed: o.seed, cards: !!o.cards });
      return wrapC(c, o.act || (kind === 'guard' ? 'crossArms' : kind === 'drummer' ? 'drum' : kind === 'kwak' ? 'sit' : 'idle'), o.talkAct || 'talk');
    }
  } catch (e) { console.warn('makeFrog', e); }
  return phFrog({ ...o, kind });
}
function mkBeetle(o = {}) { try { if (CR?.makeBeetle) return wrapC(CR.makeBeetle({ instrument: 'lute', scale: 1.25 }), 'play', 'play'); } catch (e) { console.warn(e); } return phBeetle(o); }
function mkMoth(o = {}) { try { if (CR?.makeMoth) return wrapC(CR.makeMoth({ instrument: 'flute', scale: 1.2 }), 'play', 'play'); } catch (e) { console.warn(e); } return phMoth(o); }

// ---------------------------------------------------------------------------
// BINNENKANT (lui opgebouwd): meubels, lampjes, wezentjes, band, dansers, kamers, De Groene Kamer
// ---------------------------------------------------------------------------
const P = (r, deg, y = 0) => polar(r, deg, y);
function atlasTex(tiles, cols, rows, tw = 256, th = 128) {
  return cvs(cols * tw, rows * th, (x) => tiles.forEach((fn, i) => { x.save(); x.translate((i % cols) * tw, ((i / cols) | 0) * th); fn(x, tw, th); x.restore(); }));
}
// vlakjes met een eigen stukje van een atlas-textuur, samengevoegd tot één mesh
function atlasMesh(quads, tex, cols, rows, mat) {
  const gs = quads.map(q => {
    const g = new THREE.PlaneGeometry(q.w, q.h), uv = g.attributes.uv, cx = q.tile % cols, cy = (q.tile / cols) | 0;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i)) / cols, 1 - (cy + 1 - uv.getY(i)) / rows);
    g.applyMatrix4(q.m); return g;
  });
  const g = mergeGeometries(gs); gs.forEach(x => x.dispose());
  return new THREE.Mesh(g, mat || new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
}
function wallM(r, deg, y, inset = 0.02) { const a = deg * Math.PI / 180; return M(Math.cos(a) * (r - inset), y, Math.sin(a) * (r - inset), 0, -Math.PI / 2 - a, 0); }   // vlak tegen de binnenkant van de zaalmuur

function buildInside({ kids, shared, createCharacter, X, getApi }) {
  const grp = new THREE.Group(); grp.name = 'boomhuis-binnen';
  const G = { hall: new THREE.Group(), wing: new THREE.Group(), club: new THREE.Group() };
  for (const k in G) { G[k].name = 'bh-' + k; grp.add(G[k]); }
  const R = mulberry(9), colliders = [], actors = [], twinkles = [], disposers = [];
  const B = { hall: new GB(), wing: new GB(), club: new GB() }, Gl = { hall: new GB(), wing: new GB(), club: new GB() }, TW = { hall: [], wing: [], club: [] };
  const LIGHTS = hallLights(), CL = clubLights(kids);
  const box = (b, w, h, d, col, x, y, z, ry = 0, glow = 0) => b.add(new THREE.BoxGeometry(w, h, d), col, M(x, y, z, 0, ry, 0), glow);
  const colBox = (x, z, w, d, h = 1, ry = 0) => {   // botsdoos rond een (gedraaid) meubel
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2;
    colliders.push(cboxL(x - hw, -0.5, z - hd, x + hw, h, z + hd, 'meubel'));
  };
  const colCyl = (x, z, r, h = 1) => colliders.push(ccylL(x, z, r, -0.5, h, 'meubel'));
  // ---- herbruikbare meubels ----
  const mushStool = (b, x, z, col = 0xd84a4a, h = 0.32) => { b.add(cyl(0.09, 0.12, h, 8), 0xf0e6d0, M(x, h / 2, z)); b.add(sph(0.22, 12, 6), col, M(x, h, z, 0, 0, 0, 1, 0.38, 1)); for (let i = 0; i < 3; i++) b.add(sph(0.035, 6, 4), 0xffffff, M(x + Math.cos(i * 2.1) * 0.12, h + 0.06, z + Math.sin(i * 2.1) * 0.12, 0, 0, 0, 1, 0.4, 1)); };
  const table = (b, x, z, r = 0.7, h = 0.72, cloth = null) => {
    b.add(cyl(r, r, 0.07, 18), 0x8a5a30, M(x, h, z)); b.add(cyl(0.09, 0.12, h, 8), 0x6a4020, M(x, h / 2, z)); b.add(cyl(0.38, 0.42, 0.05, 12), 0x6a4020, M(x, 0.025, z));
    if (cloth) { b.add(new THREE.CylinderGeometry(r + 0.04, r + 0.12, 0.22, 20, 1, true), cloth, M(x, h - 0.08, z)); b.add(cyl(r + 0.04, r + 0.04, 0.012, 20), cloth, M(x, h + 0.04, z)); }
    colCyl(x, z, r + 0.05, h + 0.05);
  };
  const cup = (b, x, y, z, col = 0xf4f0ff) => { b.add(cyl(0.035, 0.028, 0.06, 8), col, M(x, y + 0.03, z)); };
  const teapot = (b, x, y, z, col = 0x6ad0ff) => { b.add(sph(0.09, 10, 8), col, M(x, y + 0.08, z, 0, 0, 0, 1, 0.85, 1)); b.add(cyl(0.012, 0.02, 0.12, 6), col, M(x + 0.1, y + 0.1, z, 0, 0, -0.9)); b.add(sph(0.025, 6, 4), 0xffd84a, M(x, y + 0.17, z)); };
  const cake = (b, x, y, z, s = 1) => { b.add(cyl(0.16 * s, 0.16 * s, 0.1 * s, 14), 0xffd0e0, M(x, y + 0.05 * s, z)); b.add(cyl(0.11 * s, 0.11 * s, 0.08 * s, 14), 0xfff0f4, M(x, y + 0.14 * s, z)); b.add(sph(0.03 * s, 6, 4), 0xff3a5a, M(x, y + 0.2 * s, z)); b.add(cyl(0.18 * s, 0.18 * s, 0.015, 14), 0xffffff, M(x, y + 0.005, z)); };
  const candle = (b, gl, tw, x, y, z, h = 0.12) => { b.add(cyl(0.022, 0.024, h, 7), 0xfff4e0, M(x, y + h / 2, z)); gl.add(new THREE.ConeGeometry(0.018, 0.05, 6), 0xffc860, M(x, y + h + 0.025, z)); tw.push({ x, y: y + h + 0.03, z, c: 0xffb050, s: 0.35, tw: 0.25 }); };
  const plant = (b, gl, x, z, s = 1, potCol = 0xb86a4a) => {
    b.add(cyl(0.22 * s, 0.16 * s, 0.34 * s, 10), potCol, M(x, 0.17 * s, z)); b.add(cyl(0.2 * s, 0.2 * s, 0.02, 10), 0x3a2410, M(x, 0.33 * s, z));
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + R(), l = (0.4 + R() * 0.3) * s; b.add(new THREE.ConeGeometry(0.07 * s, l, 5), (xx, yy, zz, c) => c.setHSL(0.38 + R() * 0.08, 0.55, 0.28 + (yy - 0.3 * s) * 0.3), M(x + Math.cos(a) * 0.08 * s, 0.34 * s + l * 0.42, z + Math.sin(a) * 0.08 * s, Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45)); }
    if (R() < 0.6) gl.add(sph(0.045 * s, 6, 4), [0xff9ad0, 0xffd84a, 0x9ae8ff][(R() * 3) | 0], M(x, 0.75 * s, z));
    colCyl(x, z, 0.24 * s, 0.6);
  };
  const lanternHang = (b, gl, tw, x, y, z, top, col = 0xffc070, s = 1) => {
    b.add(cyl(0.008, 0.008, top - y - 0.2 * s, 4), 0x3a2410, M(x, (top + y + 0.2 * s) / 2, z));
    b.add(cyl(0.08 * s, 0.13 * s, 0.07 * s, 8), 0x3a2410, M(x, y + 0.22 * s, z)); b.add(cyl(0.11 * s, 0.08 * s, 0.05 * s, 8), 0x3a2410, M(x, y - 0.2 * s, z));
    gl.add(sph(0.17 * s, 12, 9), col, M(x, y, z, 0, 0, 0, 1, 1.25, 1));
    tw.push({ x, y, z, c: col, s: 1.1 * s, tw: 0.08 });
  };
  const armchair = (b, x, z, ry, col) => {
    const m = (lx, ly, lz) => { const c = Math.cos(ry), s = Math.sin(ry); return [x + lx * c + lz * s, ly, z - lx * s + lz * c]; };
    const add = (w, h, d, lx, ly, lz, cc = col) => { const [a, yy, c] = m(lx, ly, lz); b.add(new THREE.BoxGeometry(w, h, d), cc, M(a, yy, c, 0, ry, 0)); };
    add(0.9, 0.32, 0.8, 0, 0.22, 0); add(0.9, 0.75, 0.22, 0, 0.65, -0.32); add(0.18, 0.5, 0.8, -0.42, 0.45, 0); add(0.18, 0.5, 0.8, 0.42, 0.45, 0);
    const [a, yy, c] = m(0, 0.44, 0.05); b.add(sph(0.36, 10, 6), col, M(a, yy, c, 0, ry, 0, 1, 0.22, 0.95));
    for (const sx of [-1, 1]) { const [p, q, r2] = m(sx * 0.42, 0.7, 0); b.add(sph(0.11, 8, 6), col, M(p, q, r2, 0, ry, 0, 1, 1, 3.6)); }
    colBox(x, z, 0.95, 0.85, 0.75, ry);
  };
  const shelfUnit = (b, x, z, ry, w, h, d = 0.35, rows = 4, books = true, jars = null, gl = null) => {
    const m = (lx, ly, lz) => { const c = Math.cos(ry), s = Math.sin(ry); return [x + lx * c + lz * s, ly, z - lx * s + lz * c]; };
    const add = (bw, bh, bd, lx, ly, lz, cc, glow = 0, tgt = b) => { const [a, yy, c] = m(lx, ly, lz); tgt.add(new THREE.BoxGeometry(bw, bh, bd), cc, M(a, yy, c, 0, ry, 0), glow); };
    add(w, h, 0.05, 0, h / 2, -d / 2 + 0.025, 0x5a3418); add(0.06, h, d, -w / 2, h / 2, 0, 0x6a4020); add(0.06, h, d, w / 2, h / 2, 0, 0x6a4020);
    for (let i = 0; i <= rows; i++) add(w, 0.05, d, 0, 0.03 + i * (h - 0.06) / rows, 0, 0x7a4a24);
    const bc = [0xc84a4a, 0x4a7ac8, 0x4ab07a, 0xd8a040, 0x8a4ac8, 0xe07aa0, 0x3a8a8a, 0xf0e0c0];
    for (let i = 0; i < rows; i++) {
      const y0 = 0.055 + i * (h - 0.06) / rows, hh = (h - 0.06) / rows;
      let lx = -w / 2 + 0.06;
      while (lx < w / 2 - 0.1) {
        const bw = 0.04 + R() * 0.05;
        if (books) { const bh = hh * (0.6 + R() * 0.3); add(bw, bh, d * 0.75, lx + bw / 2, y0 + bh / 2, 0.02, bc[(R() * bc.length) | 0]); }
        else if (jars && R() < 0.5) { const [a, yy, c] = m(lx + 0.06, y0 + 0.08, 0.02); gl.add(cyl(0.05, 0.05, 0.14, 8), jars[(R() * jars.length) | 0], M(a, yy, c)); lx += 0.08; }
        lx += bw + (R() < 0.1 ? 0.12 : 0.004);
      }
    }
    colBox(x, z, w, d + 0.06, h, ry);
  };
  const RUG = rugTex(kids);
  const rugMesh = (tex, x, z, r, grpT, y = 0.012) => { tex = RUG; const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), warmMat({ map: tex, self: 0.55, rough: 1 })); m.material.transparent = true; m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3).fill(0.9), 3)); grpT.add(m); return m; };
  const puppet = (opt, x, z, yaw, grpT) => { if (!createCharacter) return null; const ch = createCharacter({ scale: 0.6, ...opt }); ch.root.position.set(x, 0, z); ch.root.rotation.y = yaw; grpT.add(ch.root); disposers.push(() => ch.dispose?.()); return ch; };
  const pose = () => ({ w: 1, gL: [-0.5, 0.55, 0, 0, 0, 0], gR: [0.5, 0.55, 0, 0, 0, 0], lx: 0, lz: 0, tw: 0, udy: 0, hrx: 0, hry: 0, hrz: 0, mo: 0, eye: 1, eyeS: 1, brow: 0, sy: 0, wLw: 0, wRw: 0 });
  const s6 = (a, x, y, z, rx = 0, ry = 0, rz = 0) => { a[0] = x; a[1] = y; a[2] = z; a[3] = rx; a[4] = ry; a[5] = rz; };
  const pool = glowPool(40, 0.3); G.hall.add(pool.pts); twinkles.push(pool.pts);
  const fairyAt = (opt, x, y, z, yaw, grpT, area = 'hall') => { const f = mkFairy({ ...opt, mats: shared }); f.root.position.set(x, y, z); f.root.rotation.y = yaw; grpT.add(f.root); f.gi = f.isCR ? -1 : pool.add(opt.wing || 0x9ae8ff, 0.9); f.area = area; return f; };
  const _w = new THREE.Vector3();
  const glowFollow = (f) => { f.root.getWorldPosition(_w); _w.x -= TX; _w.y -= F - 0.28; _w.z -= TZ; pool.set(f.gi, _w); };
  const FCOL = [{ color: 0xff9ad0, hair: 0xffe070, wing: 0x9ae8ff }, { color: 0x9ae8ff, hair: 0xff7a5a, wing: 0xffb0f0 }, { color: 0xc8ff9a, hair: 0x6a3a2a, wing: 0xfff0a0 }, { color: 0xffd27a, hair: 0x2a1a3a, wing: 0xb0ffd8 }, { color: 0xd0a8ff, hair: 0xffffff, wing: 0x9affc8 }, { color: 0xff8a8a, hair: 0xffd84a, wing: 0xa8c8ff }];
  const VILL = [{ hoodie: 0x3fae7a, scarf: 0xffd84a, hair: 0x6a3a1a }, { hoodie: 0xe0604a, scarf: 0x3a6ad8, hair: 0x2a1a10 }, { hoodie: 0x6a5ad8, scarf: 0xff9ad0, hair: 0xffc070 }, { hoodie: 0xf0b030, scarf: 0x8a3ad8, hair: 0x3a2a1a },
    { hoodie: 0x2a9ad8, scarf: 0xff6a4a, hair: 0xd8d8d8 }, { hoodie: 0xd84a9a, scarf: 0x4ad8b0, hair: 0x5a2a1a }, { hoodie: 0x8ad04a, scarf: 0xd84a4a, hair: 0x1a1a1a }];

  // ================= ZAAL =================
  const hb = B.hall, hg = Gl.hall, ht = TW.hall;
  // rondbank om de stam + kussens + paddenstoeltjes op de stam
  hb.add(new THREE.CylinderGeometry(RT + 0.78, RT + 0.82, 0.42, 48, 1, true), 0x7a4a26, M(0, 0.21, 0));
  hb.add(new THREE.RingGeometry(RT - 0.1, RT + 0.82, 48, 1), 0x8a5a30, M(0, 0.42, 0, -Math.PI / 2));
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + 0.2; hb.add(sph(0.3, 10, 6), [0xff8aa8, 0x8ad8ff, 0xffd27a, 0xb89aff, 0x9affc0][i % 5], M(Math.cos(a) * (RT + 0.45), 0.5, Math.sin(a) * (RT + 0.45), 0, -a, 0, 1, 0.35, 1.25)); }
  for (let i = 0; i < 14; i++) { const a = R() * TAU, y = 1.2 + R() * 6; hg.add(sph(0.18 + R() * 0.12, 8, 5, 0), [0xff9ad0, 0x9ae8ff, 0xffd890][i % 3], M(Math.cos(a) * (RT + 0.1), y, Math.sin(a) * (RT + 0.1), 0, -a, 0, 1, 0.28, 1)); }
  for (let i = 0; i < 150; i++) { const a = i * 0.36, y = 0.7 + i * 0.055; ht.push({ x: Math.cos(a) * (RT + 0.22), y, z: Math.sin(a) * (RT + 0.22), c: [0xffd890, 0xff9ad0, 0x9ae8ff, 0xc8ff9a][i % 4], s: 0.18, tw: 0.45 }); }
  // lichtslingers van de stam naar de muur
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU + 0.13, y0 = 6.6, y1 = WALL_H - 0.25, r0 = RT + 0.4, r1 = RH - 0.15;
    for (let i = 0; i <= 15; i++) { const u = i / 15, r = lerp(r0, r1, u), y = lerp(y0, y1, u) - Math.sin(u * Math.PI) * 0.9; ht.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, c: [0xffd890, 0xff9ad0, 0x9ae8ff, 0xc8ff9a, 0xffffff][(i + k) % 5], s: 0.17, tw: 0.5 }); }
    for (let i = 0; i < 7; i++) { const u = (i + 0.5) / 7, r = lerp(r0, r1, u), y = lerp(y0, y1, u) - Math.sin(u * Math.PI) * 0.9 - 0.12; hb.add(new THREE.ConeGeometry(0.1, 0.2, 3), [0xff6a8a, 0xffd84a, 0x6ad8ff, 0x9a6aff][(i + k) % 4], M(Math.cos(a) * r, y, Math.sin(a) * r, 0, -a, Math.PI)); }   // vlaggetjes
  }
  // hangende lantaarns
  for (let i = 0; i < 10; i++) { const p = P(7.2, i * 36 + 18, 4.1); lanternHang(hb, hg, ht, p.x, p.y + Math.sin(i * 1.7) * 0.25, p.z, roofInnerY(7.2), [0xffc070, 0xffa0c0, 0xffd890][i % 3], 1.1); }
  // zwevende kaarsjes hoog in de zaal
  for (let i = 0; i < 26; i++) { const a = R() * TAU, r = 4.5 + R() * 5.5; ht.push({ x: Math.cos(a) * r, y: 4.6 + R() * 1.0, z: Math.sin(a) * r, c: 0xffc060, s: 0.28, tw: 0.3 }); }
  // --- open haard (θ 205) ---
  {
    const a = 205 * Math.PI / 180, ry = -Math.PI / 2 - a, rr = RH - 0.55, c = Math.cos(a), s = Math.sin(a), tX = -s, tZ = c;
    const at = (u, y, v) => [c * (rr - v) + tX * u, y, s * (rr - v) + tZ * u];
    const stone = (u, y, v, sz) => { const [x, yy, z] = at(u, y, v); hb.add(new THREE.DodecahedronGeometry(sz, 0), (xx, y2, zz, cc) => cc.setRGB(0.5 + R() * 0.1, 0.44, 0.48), M(x, yy, z, R(), R(), R(), 1, 0.8, 0.8)); };
    for (let y = 0.15; y < 2.4; y += 0.34) for (const u of [-1.05, -0.8, 0.8, 1.05]) stone(u, y, 0, 0.2);
    for (let u = -1.1; u <= 1.1; u += 0.28) { stone(u, 2.3, 0, 0.19); stone(u, 2.6, -0.05, 0.17); }
    for (let y = 2.8; y < 5.4; y += 0.34) for (let u = -0.6; u <= 0.6; u += 0.3) stone(u, y, -0.1, 0.18);
    const [mx, my, mz] = at(0, 2.05, 0.18); hb.add(new THREE.BoxGeometry(2.7, 0.14, 0.5), 0x6a4020, M(mx, my, mz, 0, ry, 0));   // schoorsteenmantel
    const [bx, by, bz] = at(0, 0.08, 0.25); hb.add(new THREE.BoxGeometry(2.4, 0.16, 0.9), 0x4a4048, M(bx, by, bz, 0, ry, 0));
    const [kx, ky, kz] = at(0, 1.0, -0.2); hb.add(new THREE.BoxGeometry(1.5, 1.8, 0.1), 0x1a0a08, M(kx, ky, kz, 0, ry, 0));
    for (const u of [-0.3, 0.05, 0.35]) { const [x, y, z] = at(u, 0.25, 0.05); hb.add(cyl(0.08, 0.08, 0.9, 7), 0x5a3418, M(x, y, z, Math.PI / 2, ry + 0.4 * u, 0)); }
    const [ex, ey, ez] = at(0, 0.3, 0.05); hg.add(sph(0.45, 10, 6), 0xff7a20, M(ex, ey, ez, 0, ry, 0, 1.2, 0.35, 0.6));
    for (const u of [-1.0, -0.6, 0.6, 1.0]) { const [x, y, z] = at(u, 2.12, 0.2); candle(hb, hg, ht, x, y, z, 0.1 + R() * 0.1); }
    const [jx, jy, jz] = at(-0.2, 2.13, 0.2); hg.add(cyl(0.07, 0.07, 0.16, 8), 0xffc040, M(jx, jy + 0.08, jz));
    const [ox, oy, oz] = at(0.25, 2.13, 0.2); hb.add(sph(0.12, 12, 8), 0xe0c890, M(ox, oy + 0.13, oz)); hb.add(cyl(0.1, 0.1, 0.02, 12), 0xffffff, M(ox, oy + 0.15, oz + 0.0, Math.PI / 2, ry, 0));
    const fl = new THREE.Mesh(mergeGeometries([0, 1, 2].map(i => { const g = new THREE.PlaneGeometry(0.9, 1.1); g.translate(0, 0.55, 0); g.rotateY(i * Math.PI / 3); return g; })), new THREE.MeshBasicMaterial({ map: flameTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: kids ? 0xffd0ff : 0xffffff }));
    const [fx, fy, fz] = at(0, 0.18, 0.05); fl.position.set(fx, fy, fz); G.hall.add(fl);
    actors.push({ area: 'hall', update: (dt, t) => { fl.scale.set(1 + Math.sin(t * 9) * 0.06, 0.85 + Math.sin(t * 7.3) * 0.12 + Math.sin(t * 13) * 0.06, 1); fl.rotation.y = Math.sin(t * 1.3) * 0.15; } });
    ht.push({ x: fx, y: fy + 0.5, z: fz, c: 0xff8a30, s: 2.4, tw: 0.25 });
    colBox(mx, mz, 2.6, 0.9, 2.2, ry);
    // fauteuils + oma die breit + slapende slak
    const c1 = P(8.0, 190), c2 = P(8.0, 221);
    armchair(hb, c1.x, c1.z, yawTo(c1, P(10, 205)), 0x9a3a4a); armchair(hb, c2.x, c2.z, yawTo(c2, P(10, 205)), 0x3a6a8a);
    rugMesh(null, P(8.6, 205).x, P(8.6, 205).z, 1.25, G.hall);
    const sn = phSnail(shared); const sp = P(9.0, 206); sn.root.position.set(sp.x, 0.02, sp.z); sn.root.rotation.y = yawTo(sp, c2) + 0.5; G.hall.add(sn.root); actors.push({ area: 'hall', update: (dt, t) => sn.update(dt, t) });
    const oma = puppet({ hoodie: 0xb07ad8, scarf: 0xffe0a0, hair: 0xf0f0f0, name: 'Oma Morielje' }, c1.x, c1.z, yawTo(c1, P(10, 205)), G.hall);
    if (oma) { oma.root.position.y = 0.12; const po = pose(); actors.push({ area: 'hall', update: (dt, t) => { s6(po.gL, -0.1, 0.48, 0.42, -1.1, 0, 0.5); s6(po.gR, 0.1 + Math.sin(t * 5) * 0.03, 0.5 + Math.sin(t * 5) * 0.025, 0.42, -1.1, 0, -0.5); po.hrx = 0.25; po.eye = 0.6; po.hry = Math.sin(t * 0.3) * 0.15; oma.update(dt, { speed: 0, grounded: true, action: 'sit', pose: po }); } });
      const yb = P(7.4, 186); hb.add(sph(0.1, 10, 8), 0xff7ab0, M(yb.x, 0.1, yb.z)); }
  }
  // --- podium + band (θ 318) ---
  const SC = P(8.4, 318), stY = 0.3, faceIn = a => yawTo(a, V3(0, 0, 0));
  hb.add(cyl(2.5, 2.6, stY, 32), 0x6a3a24, M(SC.x, stY / 2, SC.z)); hb.add(new THREE.TorusGeometry(2.55, 0.05, 5, 40), 0xffd84a, M(SC.x, stY, SC.z, Math.PI / 2), 0.4);
  colliders.push(ccylL(SC.x, SC.z, 2.55, -0.5, stY, 'podium'));
  {
    const dr = P(9.6, 318), db = P(9.0, 318);   // drumstel
    const drummer = mkFrog('drummer', { mats: shared, color: 0x5aca5a }); drummer.root.position.set(dr.x, stY, dr.z); drummer.root.rotation.y = faceIn(dr); G.hall.add(drummer.root);
    let cym = null;
    if (!drummer.isCR) {
    hb.add(cyl(0.32, 0.32, 0.42, 16), 0xd83a4a, M(db.x, stY + 0.36, db.z, Math.PI / 2, faceIn(db), 0)); hb.add(cyl(0.3, 0.3, 0.44, 16), 0xf4f0e0, M(db.x, stY + 0.36, db.z, Math.PI / 2, faceIn(db), 0, 1, 0.98, 1));
    for (const [da, y, r] of [[-12, 0.62, 0.16], [12, 0.62, 0.16], [-22, 0.5, 0.2]]) { const q = P(8.6, 318 + da * 0.55); hb.add(cyl(r, r, 0.16, 12), 0x3a6ad8, M(q.x, stY + y, q.z)); hb.add(cyl(0.012, 0.012, y, 4), 0xcccccc, M(q.x, stY + y / 2, q.z)); }
    const cy = P(8.4, 330); hb.add(cyl(0.012, 0.012, 1.1, 4), 0xcccccc, M(cy.x, stY + 0.55, cy.z));
    cym = new THREE.Mesh(cyl(0.26, 0.26, 0.012, 16), new THREE.MeshStandardMaterial({ color: 0xffc840, metalness: 0.8, roughness: 0.3, emissive: 0x403010 })); cym.position.set(cy.x, stY + 1.12, cy.z); G.hall.add(cym);
    }
    mushStool(hb, dr.x, dr.z, 0x3a6ad8, drummer.isCR ? 0.26 : 0.2);
    actors.push({ area: 'hall', band: true, update: (dt, t, bt) => { drummer.update(dt, t, { beat: bt.k, arms: true, act: 'drum', beatPhase: bt.ph, bpm: bt.bpm });
      if (drummer.arms) { drummer.arms[0].rotation.set(-0.9 - bt.k * 0.6, 0, -0.35); drummer.arms[1].rotation.set(-0.9 - (bt.odd ? bt.k : 0.2) * 0.7, 0, 0.35); }
      if (cym) cym.rotation.x = Math.sin(t * 20) * 0.1 * (bt.odd ? bt.k : 0.2); } });
    const be = P(8.3, 306), mo = P(8.3, 330);
    const beetle = mkBeetle({ mats: shared }); beetle.root.position.set(be.x, stY, be.z); beetle.root.rotation.y = faceIn(be) - 0.3; G.hall.add(beetle.root);
    const moth = mkMoth({ mats: shared }); moth.root.position.set(mo.x, stY, mo.z); moth.root.rotation.y = faceIn(mo) + 0.3; G.hall.add(moth.root);
    actors.push({ area: 'hall', band: true, update: (dt, t, bt) => { beetle.update(dt, t, { beat: bt.k, beatPhase: bt.ph, bpm: bt.bpm }); moth.update(dt, t, { beat: bt.k, beatPhase: bt.ph, bpm: bt.bpm }); } });
    for (const q of [be, mo, dr]) colliders.push(ccylL(q.x, q.z, 0.45, -0.5, 1.6, 'band'));
    // DJ-kind (paddenstoelkindje) met draaitafel naast het podium
    const dj = P(9.2, 343), djYaw = faceIn(dj);
    const crKid = (() => { try { return CR?.makeMushroomKid ? wrapC(CR.makeMushroomKid({ role: 'dj', scale: 1.15 }), 'play', 'play') : null; } catch (e) { console.warn(e); return null; } })();
    if (crKid) { crKid.root.position.set(dj.x, 0, dj.z); crKid.root.rotation.y = djYaw; G.hall.add(crKid.root); colCyl(dj.x + Math.sin(djYaw) * 0.3, dj.z + Math.cos(djYaw) * 0.3, 0.55, 0.9);
      actors.push({ area: 'hall', band: true, update: (dt, t, bt) => crKid.update(dt, t, { beatPhase: bt.ph, bpm: bt.bpm }) }); }
    if (!crKid) {
    box(hb, 0.9, 0.62, 0.6, 0x8a5a30, dj.x + Math.sin(djYaw) * 0.45, 0.31, dj.z + Math.cos(djYaw) * 0.45, djYaw);
    const tt = V3(dj.x + Math.sin(djYaw) * 0.45, 0.64, dj.z + Math.cos(djYaw) * 0.45);
    hb.add(cyl(0.17, 0.17, 0.03, 18), 0x1a1a22, M(tt.x, tt.y, tt.z)); hg.add(cyl(0.05, 0.05, 0.035, 10), 0xff6ad5, M(tt.x, tt.y + 0.005, tt.z));
    for (const sx of [-1, 1]) { const q = P(9.6, 343 + sx * 8); box(hb, 0.5, 0.9, 0.45, 0x2a2030, q.x, 0.45, q.z, faceIn(q)); colBox(q.x, q.z, 0.5, 0.45, 0.9, faceIn(q)); }
    colBox(tt.x, tt.z, 0.9, 0.6, 0.65, djYaw);
    }
    const spk = new THREE.Mesh(mergeGeometries([-1, 1].map(sx => { const q = P(9.6, 343 + sx * 8), y = faceIn(q); const g = new THREE.CylinderGeometry(0.16, 0.12, 0.06, 14); g.rotateX(Math.PI / 2); g.translate(0, 0.0, 0.23); g.rotateY(y); g.translate(q.x, 0.55, q.z); return g; })), new THREE.MeshStandardMaterial({ color: 0x3a3a48, roughness: 0.5, emissive: kids ? 0x601050 : 0x301040 }));
    G.hall.add(spk);
    const kid = crKid ? null : puppet({ hoodie: 0xff6ad5, scarf: 0x5fd8ff, hair: 0xffb060, scale: 0.42, name: 'DJ Sporie' }, dj.x, dj.z, djYaw, G.hall);
    if (kid) {
      const hp = new THREE.Mesh(mergeGeometries([new THREE.TorusGeometry(0.17, 0.025, 6, 16, Math.PI).translate(0, -0.12, 0), new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10).rotateZ(Math.PI / 2).translate(-0.17, -0.14, 0), new THREE.CylinderGeometry(0.06, 0.06, 0.05, 10).rotateZ(Math.PI / 2).translate(0.17, -0.14, 0)]), new THREE.MeshStandardMaterial({ color: 0x2a2a3a, emissive: 0xff3aa0, emissiveIntensity: 0.25 }));
      hp.position.set(0, -0.12, 0); kid.attach?.('head', hp);
      const po = pose(); actors.push({ area: 'hall', band: true, update: (dt, t, bt) => { s6(po.gR, 0.2 + Math.sin(t * 7) * 0.08, 0.95, 0.55, -1.4, 0, -0.2); s6(po.gL, -0.48, 1.5, 0.05, 0, 0, 1.3); po.hrx = -0.05 + bt.k * 0.22; po.udy = bt.k * 0.04; po.mo = 0.2; kid.update(dt, { speed: 0, grounded: true, pose: po }); } });
    }
    actors.push({ area: 'hall', band: true, update: (dt, t, bt) => { spk.scale.setScalar(1 + bt.k * 0.06); } });
    // podiumlampjes + lichtbundels
    const beams = new GB();
    for (let i = 0; i < 4; i++) { const q = P(10.3, 304 + i * 9, 4.6); hg.add(sph(0.12, 8, 6), [0xff6ad5, 0x5fd8ff, 0xffd84a, 0x9a7aff][i], M(q.x, q.y, q.z)); const tgt = P(7.2, 312 + i * 4, 0), d = Math.hypot(tgt.x - q.x, q.y, tgt.z - q.z);
      const g = new THREE.CylinderGeometry(0.08, 0.7, d, 12, 1, true); g.translate(0, -d / 2, 0); const dir = V3(tgt.x - q.x, -q.y, tgt.z - q.z).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), dir)); g.translate(q.x, q.y, q.z);
      beams.add(g, (x, y, z, c) => c.set([0xff6ad5, 0x5fd8ff, 0xffd84a, 0x9a7aff][i]).multiplyScalar(0.025 + 0.06 * clamp(1 - (q.y - y) / 4.5, 0, 1))); }
    const bm = new THREE.Mesh(beams.build(), glowMat({ additive: true, side: THREE.DoubleSide, fogK: 0.5 })); bm.renderOrder = 2; G.hall.add(bm);
    actors.push({ area: 'hall', update: (dt, t, bt) => { bm.material.opacity = 0.6 + 0.4 * bt.k; } });
    // muzieknootjes die omhoog zweven
    const NN = 14, np = new Float32Array(NN * 3), nGeo = new THREE.BufferGeometry(); nGeo.setAttribute('position', new THREE.BufferAttribute(np, 3));
    const notes = new THREE.Points(nGeo, new THREE.PointsMaterial({ map: noteTex(), size: 0.32, transparent: true, depthWrite: false, color: 0xffe8a0, opacity: 0.9 })); notes.frustumCulled = false; G.hall.add(notes);
    const nst = []; for (let i = 0; i < NN; i++) nst.push({ t: R() * 3, a: 300 + R() * 40 });
    actors.push({ area: 'hall', update: (dt) => { for (let i = 0; i < NN; i++) { const n = nst[i]; n.t += dt; if (n.t > 3) { n.t = 0; n.a = 300 + R() * 40; } const q = P(8.4 - n.t * 0.4, n.a + Math.sin(n.t * 2 + i) * 3, 1.6 + n.t * 1.1); np[i * 3] = q.x; np[i * 3 + 1] = q.y; np[i * 3 + 2] = q.z; } nGeo.attributes.position.needsUpdate = true; } });
  }
  // --- dansvloer (θ 348) met dansers en zwierende feetjes ---
  {
    const DC = P(6.0, 350); rugMesh(null, DC.x, DC.z, 1.9, G.hall);
    const moves = CR?.makeDancer ? [1] : [0, 1, 2];
    moves.forEach((mv, i) => {
      const ch = puppet({ ...VILL[i + 2], name: 'danser' }, DC.x, DC.z, 0, G.hall); if (!ch) return;
      const po = pose(), ph = (moves.length === 1 ? 3 : i) * 2.1;
      actors.push({ area: 'hall', update: (dt, t, bt) => {
        const a = ph + t * 0.25, r = 1.25;
        ch.root.position.set(DC.x + Math.cos(a) * r, 0, DC.z + Math.sin(a) * r); ch.root.rotation.y = Math.atan2(DC.x - ch.root.position.x, DC.z - ch.root.position.z) + Math.sin(t * 1.3 + ph) * 0.8;
        const k = bt.k, sw = Math.sin(bt.ph * Math.PI);
        po.udy = -k * 0.08; po.tw = Math.sin(t * 2.2 + ph) * 0.35; po.lz = Math.sin(t * 2.2 + ph) * 0.12; po.mo = 0.35; po.hrz = Math.sin(t * 2.2 + ph) * 0.15;
        if (mv === 0) { s6(po.gL, -0.45, 1.25 + (bt.odd ? k : 0) * 0.4, 0.15, 0, 0, 0.8); s6(po.gR, 0.45, 1.25 + (bt.odd ? 0 : k) * 0.4, 0.15, 0, 0, -0.8); }
        else if (mv === 1) { s6(po.gL, -0.55, 0.6 + sw * 0.15, 0.25, -0.5, 0, 0.3); s6(po.gR, 0.3 + (bt.odd ? 0.25 : 0), bt.odd ? 1.55 : 0.65, 0.3, 0, 0, bt.odd ? -1.2 : -0.3); }
        else { s6(po.gL, -0.35 - sw * 0.15, 0.95, 0.4, -1.2, 0, 0.6); s6(po.gR, 0.35 + sw * 0.15, 0.95, 0.4, -1.2, 0, -0.6); }
        ch.update(dt, { speed: 0.6 + k * 0.4, grounded: true, pose: po, talking: false });
      } });
    });
    if (CR?.makeDancer) for (const [i, kind] of [[0, 'ladybug'], [1, 'snail'], [2, 'shroom'], [3, 'ladybug']]) {
      let d = null; try { d = wrapC(CR.makeDancer({ kind, seed: 7 + i }), 'dance', 'dance'); } catch (e) { console.warn(e); }
      if (!d) continue; G.hall.add(d.root); const ph = i === 3 ? 4.2 : 1.05 + i * 2.1;
      actors.push({ area: 'hall', update: (dt, t, bt) => { const a = ph + t * 0.25, r = i === 2 ? 0.35 : 1.25 + (i === 3 ? 0.2 : 0); d.root.position.set(DC.x + Math.cos(a) * r, 0, DC.z + Math.sin(a) * r); d.root.rotation.y = -a + (i === 2 ? t * 0.6 : Math.PI / 2); d.update(dt, t, { beatPhase: bt.ph, bpm: bt.bpm }); } });
    }
    for (let i = 0; i < 2; i++) {
      const f = fairyAt({ ...FCOL[i + 3], act: 'dance' }, DC.x, 2.2, DC.z, 0, G.hall);
      actors.push({ area: 'hall', update: (dt, t, bt) => { const a = t * (0.9 + i * 0.3) + i * Math.PI; f.root.position.set(DC.x + Math.cos(a) * (0.9 + i * 0.5), 2.0 + Math.sin(t * 1.7 + i) * 0.35 + bt.k * 0.08, DC.z + Math.sin(a) * (0.9 + i * 0.5)); f.root.rotation.y = -a; f.update(dt, t, { beatPhase: bt.ph, bpm: bt.bpm }); glowFollow(f); } });
    }
  }
  // --- theetafels met feetjes (θ 30 en 58) ---
  const cupsIM = new THREE.InstancedMesh(cyl(0.04, 0.03, 0.07, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x302020 }), 6); cupsIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.hall.add(cupsIM);
  const cupC = [0xff9ad0, 0x9ae8ff, 0xffd27a, 0xc8ff9a, 0xd0a8ff, 0xffb0b0]; for (let i = 0; i < 6; i++) cupsIM.setColorAt(i, _c.set(cupC[i]));
  let ci = 0; const _mm = new THREE.Matrix4();
  for (const [deg, rr] of [[28, 7.4], [57, 8.0]]) {
    const tc = P(rr, deg); table(hb, tc.x, tc.z, 0.62, 0.7, kids ? 0xffe0f0 : 0xf4e8ff); teapot(hb, tc.x, 0.75, tc.z); cake(hb, tc.x + 0.25, 0.75, tc.z - 0.2, 0.8); candle(hb, hg, ht, tc.x - 0.25, 0.75, tc.z + 0.15);
    for (let j = 0; j < 3; j++) {
      const a = j / 3 * TAU + deg * 0.05, fx = tc.x + Math.cos(a) * 0.85, fz = tc.z + Math.sin(a) * 0.85;
      mushStool(hb, fx, fz, [0xd84a4a, 0x4a8ad8, 0xd8a04a][j], 0.45);
      const f = fairyAt({ ...FCOL[(ci + j) % FCOL.length], act: 'sit', talkAct: 'talk' }, fx, 0.62, fz, Math.atan2(tc.x - fx, tc.z - fz), G.hall);
      if (f.isCR) f.root.position.y = 0.5;
      const my = ci++, ph = R() * 10;
      actors.push({ area: 'hall', update: (dt, t) => {
        f.update(dt, t, { talking: Math.sin(t * 0.7 + ph) > 0.4 }); glowFollow(f);
        const sip = sst(0.6, 1, Math.sin(t * 0.45 + ph)); f.root.rotation.z = sip * 0.1;
        const yy = lerp(0.76, 0.86 + f.root.position.y - 0.62, sip), dx = lerp(0.55, 0.12, sip);
        _mm.compose(_p.set(lerp(tc.x, f.root.position.x, 1 - dx * 0.9), yy + 0.04, lerp(tc.z, f.root.position.z, 1 - dx * 0.9)), _q.setFromEuler(_e.set(0, 0, -sip * 0.6)), _s.set(1, 1, 1));
        cupsIM.setMatrixAt(my, _mm); cupsIM.instanceMatrix.needsUpdate = true;
      } });
    }
  }
  // --- kaarttafel + dobbeltafel (θ 132 en 160) ---
  {
    const tc = P(7.3, 130); table(hb, tc.x, tc.z, 0.75, 0.72, kids ? 0x6ad0a0 : 0x2a7a4a);
    for (let i = 0; i < 4; i++) { const a = i * 1.6; hb.add(new THREE.BoxGeometry(0.09, 0.006, 0.13), 0xffffff, M(tc.x + Math.cos(a) * 0.22, 0.79 + i * 0.002, tc.z + Math.sin(a) * 0.18, 0, a, 0)); }
    for (let i = 0; i < 6; i++) hb.add(cyl(0.035, 0.035, 0.012, 10), 0xffc830, M(tc.x + (R() - 0.5) * 0.4, 0.79 + i * 0.012, tc.z + 0.3), 0.3);
    candle(hb, hg, ht, tc.x - 0.3, 0.76, tc.z - 0.2, 0.08);
    const seats = [0, 2.1, 4.2].map(a => V3(tc.x + Math.cos(a) * 1.05, 0, tc.z + Math.sin(a) * 1.05));
    seats.forEach((s, i) => mushStool(hb, s.x, s.z, [0x8a3ad8, 0xd8603a, 0x3aa8d8][i], 0.3));
    const fan = () => { const g = new GB(); for (let k = 0; k < 4; k++) g.add(new THREE.PlaneGeometry(0.1, 0.14), k % 2 ? 0xfff4e8 : 0xffffff, M((k - 1.5) * 0.03, 0.02, 0.002 * k, 0, 0, (k - 1.5) * -0.25)); return new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, emissive: 0x222222 })); };
    for (let i = 0; i < 2; i++) {
      const s = seats[i], ch = puppet({ ...VILL[i], name: 'kaarter' }, s.x, s.z, Math.atan2(tc.x - s.x, tc.z - s.z), G.hall); if (!ch) continue;
      const cards = fan(); cards.position.set(0, 0.03, 0.06); cards.rotation.x = -0.25; ch.attach?.('handL', cards);
      const po = pose(), ph = i * 3.3;
      actors.push({ area: 'hall', update: (dt, t) => {
        const c = (t + ph) % 6.5, play = sst(0, 0.5, c) * (1 - sst(0.9, 1.5, c)), laugh = c > 3.5 && c < 4.4 ? 1 : 0;
        s6(po.gL, -0.16, 0.72, 0.42, -1.1, 0.25, 0.35); s6(po.gR, 0.22 + play * -0.1, 0.62 + play * 0.05, 0.45 + play * 0.45, -1.4, 0, -0.3);
        po.hry = Math.sin(t * 0.5 + ph) * 0.3; po.hrx = 0.1 - laugh * 0.2; po.mo = laugh * (0.4 + Math.sin(t * 18) * 0.2); po.udy = laugh * Math.abs(Math.sin(t * 16)) * 0.03;
        ch.update(dt, { speed: 0, grounded: true, action: 'sit', pose: po, talking: c > 4.6 && c < 5.6 });
      } });
    }
    const fs = seats[2], fr = mkFrog('player', { mats: shared, color: 0x7acf5a, cards: true, act: 'sit', talkAct: 'laugh' }); fr.root.position.set(fs.x, 0.3, fs.z); fr.root.rotation.y = Math.atan2(tc.x - fs.x, tc.z - fs.z); if (!fr.isCR) fr.root.scale.setScalar(0.85); G.hall.add(fr.root);
    actors.push({ area: 'hall', update: (dt, t) => fr.update(dt, t, { talking: Math.sin(t * 0.6) > 0.6 }) });
    // dobbeltafel
    const dc = P(7.6, 160); table(hb, dc.x, dc.z, 0.6, 0.72, 0x8a2a3a);
    const dice = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.4, emissive: 0x333333 }), 2); G.hall.add(dice);
    const pl = V3(dc.x + Math.cos(Math.PI * 0.95) * 0.95, 0, dc.z + Math.sin(Math.PI * 0.95) * 0.95);
    const dp = puppet({ ...VILL[5], name: 'dobbelaar' }, pl.x, pl.z, Math.atan2(dc.x - pl.x, dc.z - pl.z), G.hall);
    const cheer = fairyAt({ ...FCOL[2], talkAct: 'wave' }, dc.x + 0.6, 1.3, dc.z - 0.5, Math.atan2(-0.6, 0.5), G.hall);
    const po = pose();
    actors.push({ area: 'hall', update: (dt, t) => {
      const c = t % 5.0, shake = c < 1.6 ? 1 : 0, thr = sst(1.6, 1.9, c) * (1 - sst(3.6, 4.2, c));
      s6(po.gR, 0.28 + Math.sin(t * 22) * 0.05 * shake, 0.95 + Math.sin(t * 22) * 0.06 * shake - thr * 0.2, 0.35 + thr * 0.35, -1.2 - thr * 0.4, 0, -0.3); s6(po.gL, -0.45, shake ? 0.6 : 1.3 * thr + 0.6, 0.2, 0, 0, thr * 0.9);
      po.mo = thr > 0.5 && c > 2.6 ? 0.5 : 0.1; po.udy = c > 2.6 && c < 3.6 ? Math.abs(Math.sin(t * 14)) * 0.05 : 0;
      dp?.update(dt, { speed: 0, grounded: true, pose: po, talking: false });
      for (let k = 0; k < 2; k++) {
        const u = clamp((c - 1.7) / 0.9, 0, 1), bounce = Math.abs(Math.sin(u * Math.PI * 2.5)) * (1 - u) * 0.25;
        const hx = lerp(pl.x + 0.35, dc.x + (k - 0.5) * 0.25, u), hz = lerp(pl.z, dc.z + k * 0.1, u);
        const hy = c < 1.7 ? (dp ? 1.0 : 0.8) : 0.8 + bounce;
        _mm.compose(_p.set(c < 1.7 ? hx + k * 0.06 : hx, hy, hz), _q.setFromEuler(_e.set(u * 9 + k, u * 7, u * 5)), _s.set(1, 1, 1)); dice.setMatrixAt(k, _mm);
      }
      dice.instanceMatrix.needsUpdate = true;
      cheer.update(dt, t, { talking: c > 2.6 && c < 3.8 }); cheer.root.position.y = 1.3 + (c > 2.6 && c < 3.8 ? Math.abs(Math.sin(t * 9)) * 0.25 : 0); glowFollow(cheer);
    } });
    colCyl(pl.x, pl.z, 0.35, 1.2);
  }
  // --- buffet (θ 110), raambank (θ 0), kapstok, kasten, planten, schilderijen ---
  {
    const bc = P(9.75, 110), ry = -Math.PI / 2 - 110 * Math.PI / 180;
    box(hb, 2.6, 0.08, 0.75, 0x8a5a30, bc.x, 0.82, bc.z, ry); box(hb, 2.5, 0.8, 0.65, 0xf4e8ff, bc.x, 0.4, bc.z, ry);
    const along = (u, y, v = 0) => { const a = 110 * Math.PI / 180, tx = -Math.sin(a), tz = Math.cos(a); return [bc.x + tx * u - Math.cos(a) * v, y, bc.z + tz * u - Math.sin(a) * v]; };
    let [x, y, z] = along(-0.85, 0.86); cake(hb, x, y, z, 1.3);
    [x, y, z] = along(0.0, 0.86); hg.add(sph(0.22, 14, 8, 0), kids ? 0xff6ad5 : 0xff4a6a, M(x, y + 0.12, z, 0, 0, 0, 1, 0.5, 1)); hb.add(sph(0.25, 14, 8), 0xdff4ff, M(x, y + 0.1, z, 0, 0, 0, 1, 0.55, 1));
    [x, y, z] = along(0.8, 0.86); for (let i = 0; i < 9; i++) hb.add(sph(0.06, 7, 5), [0xff4a6a, 0xffd84a, 0x8a3ad8, 0x6ad84a][i % 4], M(x + (R() - 0.5) * 0.25, y + 0.05 + (i > 5 ? 0.08 : 0), z + (R() - 0.5) * 0.2));
    for (let i = 0; i < 5; i++) { [x, y, z] = along(-1.1 + i * 0.5, 0.86, -0.22); cup(hb, x, y, z, cupC[i]); }
    colBox(bc.x, bc.z, 2.6, 0.8, 0.9, ry);
    // raambank met kussens + telescoop
    hb.add(new THREE.CylinderGeometry(RH - 0.05, RH - 0.05, 0.45, 40, 1, false, Math.PI / 2 - 0.3, 0.6), 0x8a5a30, M(0, 0.225, 0)); hb.add(new THREE.CylinderGeometry(RH - 0.75, RH - 0.75, 0.45, 40, 1, true, Math.PI / 2 - 0.3, 0.6), 0x7a4a26, M(0, 0.225, 0));
    for (let i = 0; i < 4; i++) { const q = P(10.4, -13 + i * 8.6); hb.add(sph(0.32, 10, 6), [0xff8aa8, 0x8ad8ff, 0xffd27a, 0xb89aff][i], M(q.x, 0.55, q.z, 0.3, -(i - 1.5) * 0.15, 0, 1, 0.5, 0.8)); }
    for (const deg of [-14, -6, 6, 14]) { const q = P(RH - 0.4, deg); colliders.push(ccylL(q.x, q.z, 0.5, -0.5, 0.45, 'bank')); }
    const tp = P(9.6, 19); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; hb.add(cyl(0.02, 0.02, 1.2, 4), 0x5a3418, M(tp.x + Math.cos(a) * 0.2, 0.55, tp.z + Math.sin(a) * 0.2, Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2)); }
    hb.add(cyl(0.06, 0.09, 0.9, 10), 0xc89a40, M(tp.x + 0.15, 1.2, tp.z - 0.12, 0, 0, -Math.PI / 2 + 0.35), 0.15); colCyl(tp.x, tp.z, 0.3, 1.3);
    for (const deg of [-22, 22, 72, 98, 252, 288, 150, 182]) { const q = P(10.25, deg); plant(hb, hg, q.x, q.z, 0.9 + R() * 0.5, [0xb86a4a, 0x4a8ab8, 0xd8a04a][(R() * 3) | 0]); }
    // kapstok bij de voordeur
    const kp = P(9.9, 283); hb.add(cyl(0.04, 0.05, 1.9, 6), 0x5a3418, M(kp.x, 0.95, kp.z)); for (let i = 0; i < 4; i++) hb.add(cyl(0.012, 0.012, 0.25, 4), 0x5a3418, M(kp.x + Math.cos(i * 1.6) * 0.1, 1.75, kp.z + Math.sin(i * 1.6) * 0.1, Math.sin(i * 1.6) * 0.8, 0, -Math.cos(i * 1.6) * 0.8));
    hb.add(sph(0.2, 8, 6), 0xe0604a, M(kp.x + 0.12, 1.55, kp.z, 0, 0, 0, 1, 1.4, 0.6)); hb.add(new THREE.ConeGeometry(0.2, 0.35, 10), 0x3a6ad8, M(kp.x - 0.1, 1.95, kp.z)); colCyl(kp.x, kp.z, 0.25, 1.9);
    const mat = P(9.6, 270); box(hb, 1.6, 0.02, 0.9, 0xc85a3a, mat.x, 0.012, mat.z, 0);
    // kasten
    for (const deg of [226, 166]) { const q = P(10.55, deg), ar = deg * Math.PI / 180; shelfUnit(hb, q.x, q.z, Math.atan2(-Math.cos(ar), -Math.sin(ar)), 1.5, 2.4, 0.4, 4, deg === 166, [0xffc040, 0xff9ad0, 0x9ae8ff], hg); }
  }
  // klok boven de noorddeur + schilderijen (atlas)
  const paint = atlasTex([0, 1, 2, 3, 4, 5, 6, 7].map(i => (x, w, h) => x.drawImage(paintingTex(i + 2).image, 0, 0, w, h)), 4, 2, 128, 96);
  const quads = [];
  [[76, 2.6, 0], [124, 2.7, 1], [196, 3.4, 2], [258, 2.6, 3], [292, 3.0, 4], [338, 3.4, 5], [48, 3.2, 6]].forEach(([deg, y, tile]) => quads.push({ w: 1.0, h: 0.75, tile, m: wallM(RH, deg, y, 0.03) }));
  quads.push({ w: 1.0, h: 0.75, tile: 7, m: M(-1.58, 2.0, 24.6, 0, Math.PI / 2, 0) });   // in de gang, aan de westmuur tussen de deuren
  const pm = atlasMesh(quads, paint, 4, 2, warmMat({ map: paint, self: 0.7 })); pm.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pm.geometry.attributes.position.count * 3).fill(1), 3)); G.hall.add(pm);
  { const cc = P(RH - 0.06, 90, 3.85); hb.add(cyl(0.32, 0.32, 0.06, 20), 0x8a5a30, M(cc.x, cc.y, cc.z, Math.PI / 2, 0, 0)); hb.add(cyl(0.26, 0.26, 0.07, 20), 0xfff4e0, M(cc.x, cc.y, cc.z - 0.01, Math.PI / 2, 0, 0)); }

  // ================= GANG + KAMERS =================
  const wb = B.wing, wg = Gl.wing, wt = TW.wing;
  { const rm = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 21.6), warmMat({ map: runnerTex(), self: 0.55, rough: 1 })); rm.material.map.repeat.set(1, 6); rm.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rm.geometry.attributes.position.count * 3).fill(0.95), 3)); rm.rotation.x = -Math.PI / 2; rm.position.set(0, 0.014, 22.0); rm.receiveShadow = true; G.wing.add(rm); }
  for (const z of [14, 19.5, 24.5, 30]) for (const s of [-1, 1]) {
    if (Math.abs(z - (s < 0 ? DOORS.library : DOORS.kitchen)) < 1.2 || Math.abs(z - (s < 0 ? DOORS.bunk : DOORS.balcony)) < 1.2) continue;
    const x = s * 1.5; wb.add(new THREE.BoxGeometry(0.06, 0.3, 0.16), 0x3a2410, M(x, 2.6, z)); wg.add(sph(0.11, 10, 8), 0xffc070, M(x - s * 0.1, 2.85, z, 0, 0, 0, 1, 1.3, 1)); wt.push({ x: x - s * 0.1, y: 2.85, z, c: 0xffb050, s: 0.9, tw: 0.1 });
  }
  for (let i = 0; i < 44; i++) { const z = 11.5 + i * 0.5, s = i % 2 ? 1 : -1; wt.push({ x: s * 1.4, y: 3.9 - Math.abs(Math.sin(i * 0.8)) * 0.2, z, c: [0xffd890, 0xff9ad0, 0x9ae8ff][i % 3], s: 0.14, tw: 0.5 }); }
  // bordjes boven de deuren (atlas)
  const signNames = kids ? ['Bibliotheek', 'Slaapkamer', 'Keuken', 'Balkon', 'De Toverkamer'] : ['Bibliotheek', 'Slaapkamer', 'Keuken', 'Balkon', 'De Groene Kamer'];
  const signs = atlasTex(signNames.map(n => (x, w, h) => x.drawImage(signTex(n, { font: 70 }).image, 0, 0, w, h)), 1, 5, 512, 128);
  const sq = [{ w: 1.3, h: 0.32, tile: 0, m: M(-1.58, 3.0, DOORS.library, 0, Math.PI / 2, 0) }, { w: 1.3, h: 0.32, tile: 1, m: M(-1.58, 3.0, DOORS.bunk, 0, Math.PI / 2, 0) },
    { w: 1.3, h: 0.32, tile: 2, m: M(1.58, 3.0, DOORS.kitchen, 0, -Math.PI / 2, 0) }, { w: 1.3, h: 0.32, tile: 3, m: M(1.58, 3.0, DOORS.balcony, 0, -Math.PI / 2, 0) }, { w: 1.8, h: 0.45, tile: 4, m: M(0, 3.55, 32.96, 0, Math.PI, 0) }];
  G.wing.add(atlasMesh(sq, signs, 1, 5));
  // fluwelen koord + messing paaltjes + clubdeuren
  const posts = new GB(); for (const x of [-1.0, 1.0]) { posts.add(cyl(0.05, 0.07, 0.95, 10), 0xffc830, M(x, 0.48, 32.35)); posts.add(sph(0.07, 10, 8), 0xffc830, M(x, 0.98, 32.35)); posts.add(cyl(0.15, 0.17, 0.05, 12), 0xffc830, M(x, 0.03, 32.35)); }
  const postM = new THREE.Mesh(posts.build(), warmMat({ self: 0.4, rough: 0.25, metal: 0.6 })); G.wing.add(postM);
  const ropePiv = new THREE.Group(); ropePiv.position.set(-1.0, 0.86, 32.35); G.wing.add(ropePiv);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(0, 0, 0), V3(0.5, -0.2, 0), V3(1.0, -0.27, 0), V3(1.5, -0.2, 0), V3(2.0, 0, 0)]), 20, 0.035, 6), new THREE.MeshStandardMaterial({ color: kids ? 0xff3aa0 : 0xa0102a, roughness: 0.8, emissive: kids ? 0x400020 : 0x300008 }));
  ropePiv.add(rope);
  const leaves = [];
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group(); hinge.position.set(s * 1.1, 0, 33.15); G.wing.add(hinge);
    const lb = new GB(); lb.add(new THREE.BoxGeometry(1.08, 2.95, 0.08), kids ? 0x4a2a7a : 0x15241a, M(-s * 0.55, 1.48, 0));
    for (const y of [0.7, 1.5, 2.3]) lb.add(new THREE.BoxGeometry(0.9, 0.5, 0.03), kids ? 0x5a3a8a : 0x1f3a28, M(-s * 0.55, y, -0.05));
    lb.add(sph(0.05, 8, 6), 0xffc830, M(-s * 0.95, 1.4, -0.07), 0.5); lb.add(sph(0.05, 8, 6), 0xffc830, M(-s * 0.95, 1.4, 0.07), 0.5);
    const lm = new THREE.Mesh(lb.build(), warmMat({ self: 0.35, rough: 0.6 })); lm.castShadow = true; hinge.add(lm); leaves.push(hinge);
  }
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), new THREE.MeshBasicMaterial({ map: neonTex(kids ? 'De Toverkamer' : 'De Groene Kamer', kids ? '#e070ff' : '#3aff7a'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  neon.position.set(0, 3.95, 32.94); neon.rotation.y = Math.PI; G.wing.add(neon);
  actors.push({ area: 'wing', update: (dt, t) => { neon.material.opacity = Math.sin(t * 23) > 0.96 ? 0.35 : 0.95; } });
  // --- bibliotheek ---
  {
    const Lr = ROOMS.library;
    shelfUnit(wb, -8.75, 17, Math.PI / 2, 7.4, 3.8, 0.4, 6); shelfUnit(wb, -5.5, 20.75, Math.PI, 6.5, 3.8, 0.4, 6); shelfUnit(wb, -6.2, 13.25, 0, 5.2, 2.6, 0.4, 4);
    const ch = V3(-4.5, 0, 17.2); armchair(wb, ch.x, ch.z, -Math.PI / 2 + 0.5, 0x7a3a5a);
    wb.add(cyl(0.02, 0.02, 1.6, 5), 0x3a2410, M(-4.1, 0.8, 18.4)); wg.add(new THREE.ConeGeometry(0.25, 0.3, 12, 1, true), 0xffd090, M(-4.1, 1.65, 18.4)); wt.push({ x: -4.1, y: 1.55, z: 18.4, c: 0xffc070, s: 1.3, tw: 0.05 }); colCyl(-4.1, 18.4, 0.2, 1.7);
    wb.add(cyl(0.3, 0.3, 0.05, 12), 0x6a4020, M(-3.4, 0.6, 16.0)); wb.add(cyl(0.05, 0.05, 0.6, 6), 0x6a4020, M(-3.4, 0.3, 16.0)); teapot(wb, -3.45, 0.62, 16.0, 0xd84a6a); cup(wb, -3.25, 0.62, 16.15); colCyl(-3.4, 16, 0.32, 0.7);
    wb.add(sph(0.32, 16, 12), (x, y, z, c) => c.setHSL(Math.sin(x * 9) * Math.cos(z * 9) > 0.1 ? 0.33 : 0.58, 0.55, 0.42), M(-2.8, 1.05, 13.9)); wb.add(new THREE.TorusGeometry(0.36, 0.02, 4, 24), 0xc89a40, M(-2.8, 1.05, 13.9, 0, 0.6, 0)); wb.add(cyl(0.04, 0.2, 0.72, 8), 0x6a4020, M(-2.8, 0.36, 13.9)); colCyl(-2.8, 13.9, 0.35, 1.4);
    for (let i = 0; i < 8; i++) wb.add(new THREE.BoxGeometry(0.4 - i * 0.02, 0.07, 0.3), [0xc84a4a, 0x4a7ac8, 0x4ab07a, 0xd8a040][i % 4], M(-7.8, 0.035 + i * 0.07, 19.4, 0, i * 0.3, 0));
    for (let i = 0; i < 9; i++) wb.add(cyl(0.025, 0.025, 1.0, 5), 0x8a5a30, M(-8.3, 0.3 + i * 0.38, 15.0, 0, 0, Math.PI / 2, 1, 0.5, 1));   // ladder-sporten
    for (const z of [14.6, 15.4]) wb.add(new THREE.BoxGeometry(0.06, 3.6, 0.06), 0x8a5a30, M(-8.3, 1.8, z, 0, 0, 0.15));
    rugMesh(null, -5.0, 16.8, 1.4, G.wing);
    const rd = puppet({ ...VILL[4], name: 'lezer' }, ch.x, ch.z, -Math.PI / 2 + 0.5, G.wing);
    if (rd) {
      rd.root.position.y = 0.12; const bk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.05), new THREE.MeshStandardMaterial({ color: 0x3a5ad8, emissive: 0x101830 })); bk.position.set(-0.12, 0.02, 0.06); bk.rotation.set(-0.5, 0, 0); rd.attach?.('handR', bk);
      const po = pose(); actors.push({ area: 'wing', update: (dt, t) => { s6(po.gL, -0.15, 0.62, 0.45, -1.2, 0.3, 0.6); s6(po.gR, 0.15, 0.62, 0.45, -1.2, -0.3, -0.6); po.hrx = 0.35; po.eye = 0.7; po.hry = Math.sin(t * 0.8) * 0.08; rd.update(dt, { speed: 0, grounded: true, action: 'sit', pose: po }); } });
    }
    const lf = fairyAt(FCOL[1], -8.0, 3.2, 17, Math.PI / 2, G.wing, 'wing');
    actors.push({ area: 'wing', update: (dt, t) => { lf.root.position.set(-8.0, 2.6 + Math.sin(t * 0.5) * 0.8, 17 + Math.sin(t * 0.33) * 2.6); lf.root.rotation.y = -Math.PI / 2; lf.update(dt, t, {}); glowFollow(lf); } });
  }
  // --- slaapkamer: slapende feetjes in notendopbedjes ---
  {
    const Br = ROOMS.bunk;
    wb.add(new THREE.BoxGeometry(0.5, 2.0, 5.4), 0x7a4a24, M(-8.7, 1.0, 27));   // kast met bedjes
    const zz = new Float32Array(6 * 3), zg = new THREE.BufferGeometry(); zg.setAttribute('position', new THREE.BufferAttribute(zz, 3));
    const zp = new THREE.Points(zg, new THREE.PointsMaterial({ map: zTex(), size: 0.26, transparent: true, depthWrite: false, color: 0xc8d8ff })); zp.frustumCulled = false; G.wing.add(zp);
    const sleepers = [];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const y = 0.55 + r * 0.85, z = 25.2 + c * 1.8;
      wb.add(new THREE.BoxGeometry(0.62, 0.06, 1.5), 0x5a3418, M(-8.45, y - 0.12, z));
      wb.add(sph(0.36, 12, 8, 0), 0x9a6a3a, M(-8.2, y, z, 0, 0, 0, 0.75, 0.32, 1.25));   // notendop
      wb.add(sph(0.3, 12, 8), [0xff9ab8, 0x9ad8ff, 0xffd27a, 0xb89aff, 0x9affc0, 0xffb08a][r * 3 + c], M(-8.2, y + 0.06, z + 0.1, 0, 0, 0, 0.65, 0.22, 0.85));   // dekentje
      const f = mkFairy({ ...FCOL[(r * 3 + c) % FCOL.length], sleep: true, mats: shared }); if (f.isCR) { f.root.position.set(-8.2, y + 0.07, z + 0.4); f.root.rotation.set(-Math.PI / 2 + 0.06, 0, 0); } else { f.root.position.set(-8.2, y + 0.08, z - 0.25); f.root.rotation.set(-Math.PI / 2 + 0.2, 0, 0); } f.root.scale.multiplyScalar(f.isCR ? 1.0 : 0.85); G.wing.add(f.root);
      sleepers.push({ f, y, z, ph: R() * 6 });
      wb.add(cyl(0.012, 0.016, 0.12, 5), 0xf0e6d0, M(-8.55, y - 0.03, z + 0.55)); wg.add(sph(0.05, 8, 5), [0xff9ad0, 0x9ae8ff, 0xffd890][(r + c) % 3], M(-8.55, y + 0.04, z + 0.55, 0, 0, 0, 1, 0.5, 1));
      wt.push({ x: -8.55, y: y + 0.05, z: z + 0.55, c: [0xff9ad0, 0x9ae8ff, 0xffd890][(r + c) % 3], s: 0.5, tw: 0.15 });
    }
    actors.push({ area: 'wing', update: (dt, t) => { sleepers.forEach((s, i) => { s.f.update(dt, t, { sleep: true, noBob: true }); if (!s.f.isCR) s.f.root.scale.y = s.f.root.scale.x * (1 + Math.sin(t * 1.4 + s.ph) * 0.04); const u = ((t * 0.35 + s.ph) % 1); zz[i * 3] = -8.0 + u * 0.4; zz[i * 3 + 1] = s.y + 0.35 + u * 0.7; zz[i * 3 + 2] = s.z - 0.25 + Math.sin(u * 6) * 0.1; }); zg.attributes.position.needsUpdate = true; zp.material.opacity = 0.85; } });
    colBox(-8.7, 27, 0.6, 5.5, 2.0);
    // gastenbed + quilt + maanlampje
    wb.add(new THREE.BoxGeometry(1.5, 0.45, 2.3), 0x8a5a30, M(-3.4, 0.225, 29.6)); wb.add(new THREE.BoxGeometry(1.55, 1.0, 0.12), 0x7a4a24, M(-3.4, 0.5, 30.8));
    const qm = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.14, 1.9), warmMat({ map: quiltTex(), self: 0.6 })); qm.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(qm.geometry.attributes.position.count * 3).fill(0.95), 3)); qm.position.set(-3.4, 0.5, 29.4); G.wing.add(qm);
    wb.add(sph(0.32, 10, 6), 0xffffff, M(-3.4, 0.6, 30.4, 0, 0, 0, 1.6, 0.4, 0.8)); colBox(-3.4, 29.7, 1.55, 2.4, 0.6);
    wb.add(new THREE.BoxGeometry(0.5, 0.5, 0.45), 0x6a4020, M(-2.3, 0.25, 30.5)); wg.add(new THREE.TorusGeometry(0.12, 0.05, 6, 14, Math.PI * 1.3), 0xfff0a0, M(-2.3, 0.68, 30.5, 0, 0, 0.6)); wt.push({ x: -2.3, y: 0.7, z: 30.5, c: 0xfff0a0, s: 1.0, tw: 0.1 }); colBox(-2.3, 30.5, 0.5, 0.45, 0.5);
    for (let i = 0; i < 70; i++) wt.push({ x: lerp(Br.x0 + 0.2, Br.x1 - 0.2, R()), y: Br.h - 0.05, z: lerp(Br.z0 + 0.2, Br.z1 - 0.2, R()), c: [0xffffff, 0xfff0a0, 0xa8c8ff][i % 3], s: 0.1 + R() * 0.08, tw: 0.8 });
    rugMesh(null, -4.8, 26.3, 1.3, G.wing);
    for (const z of [24.2, 24.6]) wb.add(sph(0.08, 8, 6), 0xff9ad0, M(-3.0, 0.05, z, 0, 0, 0, 1, 0.5, 1.8));   // sloffen
  }
  // --- keuken met bakfeetje ---
  {
    wb.add(new THREE.BoxGeometry(0.75, 0.9, 7.0), 0x8a5a30, M(8.55, 0.45, 17)); wb.add(new THREE.BoxGeometry(0.85, 0.06, 7.1), 0xe8d8c8, M(8.55, 0.93, 17)); colBox(8.55, 17, 0.85, 7.1, 0.95);
    wb.add(new THREE.BoxGeometry(0.9, 1.6, 1.3), 0x6a5a6a, M(8.5, 0.8, 14.3)); wb.add(cyl(0.18, 0.2, 1.6, 8), 0x5a4a5a, M(8.6, 2.4, 14.3)); colBox(8.5, 14.3, 0.9, 1.3, 1.7);
    const ovenGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5), new THREE.MeshBasicMaterial({ color: 0xff8a30 })); ovenGlow.position.set(8.04, 0.6, 14.3); ovenGlow.rotation.y = -Math.PI / 2; G.wing.add(ovenGlow);
    wt.push({ x: 7.9, y: 0.6, z: 14.3, c: 0xff8a30, s: 1.6, tw: 0.3 });
    actors.push({ area: 'wing', update: (dt, t) => { ovenGlow.material.color.setRGB(1, 0.45 + Math.sin(t * 6) * 0.05 + Math.sin(t * 11) * 0.03, 0.15); } });
    wb.add(cyl(0.02, 0.02, 3.2, 4), 0x8a8a90, M(7.9, 2.6, 17.5, Math.PI / 2, 0, 0));
    for (let i = 0; i < 6; i++) { const z = 16.2 + i * 0.5; wb.add(cyl(0.005, 0.005, 0.25, 3), 0x555555, M(7.9, 2.45, z)); wb.add(cyl(0.13 - (i % 3) * 0.02, 0.11, 0.08, 10), i % 2 ? 0xc87a3a : 0x8a8a96, M(7.9, 2.27, z, Math.PI / 2, 0, 0), 0.05); }
    shelfUnit(wb, 8.75, 19.6, -Math.PI / 2, 1.8, 1.4, 0.3, 3, false, [0xffc040, 0xff7a5a, 0x9affc0, 0xff9ad0], wg);
    const kt = V3(5.4, 0, 17); wb.add(new THREE.BoxGeometry(1.8, 0.08, 1.1), 0x9a6a3a, M(kt.x, 0.82, kt.z)); for (const [dx, dz] of [[-0.8, -0.45], [0.8, -0.45], [-0.8, 0.45], [0.8, 0.45]]) wb.add(new THREE.BoxGeometry(0.08, 0.8, 0.08), 0x6a4020, M(kt.x + dx, 0.4, kt.z + dz)); colBox(kt.x, kt.z, 1.85, 1.15, 0.9);
    cake(wb, kt.x - 0.5, 0.86, kt.z, 1.4); wb.add(sph(0.2, 10, 8), 0xf0e0c0, M(kt.x + 0.2, 0.9, kt.z + 0.1, 0, 0, 0, 1, 0.45, 1));
    wb.add(cyl(0.03, 0.03, 0.4, 8), 0xc8a070, M(kt.x + 0.25, 0.9, kt.z - 0.3, 0, 0.3, Math.PI / 2));
    for (let i = 0; i < 3; i++) { wb.add(cyl(0.15, 0.13, 0.05, 12), 0xd8a050, M(kt.x + 0.6, 0.88 + i * 0.06, kt.z + 0.25)); }
    wb.add(new THREE.BoxGeometry(0.3, 0.4, 0.2), 0xf0f0e8, M(kt.x + 0.65, 1.06, kt.z - 0.3)); wb.add(new THREE.BoxGeometry(0.32, 0.03, 0.22), 0xd84a4a, M(kt.x + 0.65, 1.12, kt.z - 0.3));
    const bf = fairyAt({ color: 0xffffff, hair: 0xff7a5a, wing: 0xffd0a0, act: 'fly' }, kt.x, 1.4, kt.z, 0, G.wing, 'wing');
    const hat = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.06, 0.05, 0.08, 10).translate(0, 0.45, -0.01), new THREE.SphereGeometry(0.075, 10, 6).scale(1, 0.6, 1).translate(0, 0.5, -0.01)]), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x404040 })); bf.body?.add(hat) ?? bf.root.add(hat);
    const whisk = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0xc0c0c8, metalness: 0.7, side: THREE.DoubleSide }));
    if (bf.isCR) { whisk.scale.setScalar(0.7); whisk.position.set(0, -0.05, 0.005); bf.cr.bones[9].add(whisk); bf.cr.bowl = [0, 0.13, 0.25]; } else { whisk.position.set(0.11, 0.17, 0.06); bf.body?.add(whisk) ?? bf.root.add(whisk); }
    // bakfeetje: staat op tafel achter de beslagkom te kloppen (proeft af en toe), vliegt naar de oven, kijkt, en komt terug
    const BT = V3(kt.x + 0.2, 0.88, kt.z - 0.24), BO = V3(7.6, 1.3, 14.5); let byaw = 0;
    actors.push({ area: 'wing', update: (dt, t, bt, g) => {
      const c = (t / 16) % 1, a = sst(0.5, 0.62, c) * (1 - sst(0.84, 0.96, c)), fly = a > 0.02 && a < 0.98;
      if (bf.isCR) {
        bf.root.position.set(lerp(BT.x, BO.x, a), lerp(BT.y, BO.y, a) + Math.sin(a * Math.PI) * 0.5, lerp(BT.z, BO.z, a));
        const want = fly ? (c < 0.7 ? Math.atan2(BO.x - BT.x, BO.z - BT.z) : Math.atan2(BT.x - BO.x, BT.z - BO.z)) : a > 0.5 ? Math.atan2(BO.x - BT.x, BO.z - BT.z) : 0;
        byaw += Math.atan2(Math.sin(want - byaw), Math.cos(want - byaw)) * Math.min(1, dt * 5); bf.root.rotation.y = byaw;
        bf.update(dt, t, { act: a < 0.02 ? 'stir' : fly ? 'hover' : 'wave' }); glowFollow(bf);
      } else {
        const c2 = (t * 0.12) % 1, a2 = c2 < 0.5 ? sst(0, 0.5, c2) : 1 - sst(0.5, 1, c2);
        bf.root.position.set(lerp(kt.x + 0.2, 7.6, a2), 1.2 + Math.sin(t * 2.6) * 0.12 + Math.sin(a2 * Math.PI) * 0.6, lerp(kt.z, 14.5, a2));
        bf.root.rotation.y = c2 < 0.5 ? Math.atan2(7.6 - kt.x, 14.5 - kt.z) : Math.atan2(kt.x - 7.6, kt.z - 14.5);
        whisk.rotation.z = Math.sin(t * 20) * 0.5; bf.update(dt, t, {}); glowFollow(bf);
      }
      if (a < 0.05 && Math.random() < dt * 3) g?.sparkles?.burst?.(_w.set(kt.x + 0.2 + TX, F + 0.95, kt.z + TZ), 4, [0xffffff, 0xf8f0e0]);
    } });
    rugMesh(null, 4.6, 14.6, 0.8, G.wing);
  }
  // --- balkon ---
  {
    wb.add(new THREE.BoxGeometry(0.5, 0.45, 2.6), 0x8a5a30, M(8.4, 0.225, 27)); for (let i = 0; i < 3; i++) wb.add(sph(0.26, 10, 6), [0xff8aa8, 0x8ad8ff, 0xffd27a][i], M(8.4, 0.52, 26.2 + i * 0.8, 0, 0, 0, 0.9, 0.45, 1)); colBox(8.4, 27, 0.5, 2.6, 0.45);
    for (const z of [23.6, 30.4]) plant(wb, wg, 8.4, z, 1.2, 0xd8a04a);
    for (let i = 0; i < 30; i++) { const u = i / 29; wt.push({ x: lerp(2.2, 8.9, u), y: 3.0 - Math.sin(u * Math.PI) * 0.6, z: 23.3 + (i % 2) * 0.1, c: [0xffd890, 0xff9ad0, 0x9ae8ff][i % 3], s: 0.2, tw: 0.5 }); wt.push({ x: lerp(2.2, 8.9, u), y: 3.0 - Math.sin(u * Math.PI) * 0.6, z: 30.7, c: [0xffd890, 0xff9ad0, 0x9ae8ff][(i + 1) % 3], s: 0.2, tw: 0.5 }); }
    for (const [x, z] of [[2.2, 23.3], [8.9, 23.3], [2.2, 30.7], [8.9, 30.7]]) wb.add(cyl(0.05, 0.06, 3.0, 6), 0x5a3418, M(x, 1.5, z));
  }

  // ================= DE GROENE KAMER / DE TOVERKAMER =================
  const cb = B.club, cg = Gl.club, ct = TW.club, NEON = kids ? 0xd070ff : 0x3aff7a, NEON2 = kids ? 0xff6ad5 : 0x9affc0;
  {
    const K = ROOMS.club;
    // lambrisering + neonbuizen langs de muren
    for (const [x0, z0, x1, z1] of [[K.x0, K.z0, K.x0, K.z1], [K.x1, K.z0, K.x1, K.z1], [K.x0, K.z1, K.x1, K.z1], [K.x0, K.z0, -1.1, K.z0], [1.1, K.z0, K.x1, K.z0]]) {
      const L = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, alongX = z0 === z1, inX = alongX ? 0 : (x0 < 0 ? 0.06 : -0.06), inZ = alongX ? (z0 > 40 ? -0.06 : 0.06) : 0;
      cb.add(alongX ? new THREE.BoxGeometry(L, 1.1, 0.08) : new THREE.BoxGeometry(0.08, 1.1, L), kids ? 0x4a2a6a : 0x1a3a26, M(mx + inX, 0.55, mz + inZ));
      cb.add(alongX ? new THREE.BoxGeometry(L, 0.06, 0.12) : new THREE.BoxGeometry(0.12, 0.06, L), 0xc8a040, M(mx + inX, 1.12, mz + inZ), 0.25);
      cg.add(alongX ? new THREE.BoxGeometry(L, 0.05, 0.05) : new THREE.BoxGeometry(0.05, 0.05, L), NEON, M(mx + inX * 2, K.h - 0.25, mz + inZ * 2));
      const n = Math.max(2, Math.round(L / 0.7)); for (let i = 0; i <= n; i++) ct.push({ x: lerp(x0, x1, i / n) + inX * 2, y: K.h - 0.25, z: lerp(z0, z1, i / n) + inZ * 2, c: NEON, s: 0.7, tw: 0.15 });
    }
    // bureau van Meneer Kwak
    const KZ = K.z1 - 46, D = V3(0, 0, 43.3 + KZ);
    cb.add(new THREE.BoxGeometry(3.2, 0.08, 1.15), 0x3a1a10, M(D.x, 0.86, D.z)); cb.add(new THREE.BoxGeometry(3.1, 0.8, 1.0), 0x2a120a, M(D.x, 0.42, D.z)); cb.add(new THREE.BoxGeometry(3.22, 0.04, 1.17), 0xc8a040, M(D.x, 0.9, D.z), 0.3);
    for (let i = 0; i < 3; i++) cb.add(new THREE.BoxGeometry(0.7, 0.5, 0.02), 0x3a1a10, M(D.x - 1 + i, 0.45, D.z - 0.51));
    colBox(D.x, D.z, 3.25, 1.2, 0.95);
    // bankierslamp, munten, koffer met gloeiende flesjes, naambordje
    cb.add(cyl(0.12, 0.14, 0.03, 12), 0xc8a040, M(-1.1, 0.92, D.z)); cb.add(cyl(0.015, 0.015, 0.35, 5), 0xc8a040, M(-1.1, 1.08, D.z)); cg.add(new THREE.CylinderGeometry(0.06, 0.22, 0.14, 14, 1, false, 0, Math.PI), kids ? 0xff8ad8 : 0x2aff6a, M(-1.1, 1.26, D.z, 0, Math.PI / 2, 0, 1, 1, 1.6));
    ct.push({ x: -1.1, y: 1.15, z: D.z, c: 0xffe0a0, s: 1.0, tw: 0.05 });
    for (let s = 0; s < 4; s++) for (let i = 0; i < 6 + s; i++) cb.add(cyl(0.05, 0.05, 0.015, 10), 0xffc830, M(0.4 + s * 0.13, 0.91 + i * 0.016, D.z + 0.25), 0.35);
    cb.add(new THREE.BoxGeometry(0.7, 0.08, 0.45), 0x1a1a1a, M(0.9, 0.95, D.z - 0.1)); cb.add(new THREE.BoxGeometry(0.7, 0.45, 0.04), 0x1a1a1a, M(0.9, 1.15, D.z + 0.12, -0.3, 0, 0));
    cb.add(new THREE.BoxGeometry(0.66, 0.02, 0.4), 0x8a1a2a, M(0.9, 0.995, D.z - 0.1));
    const vial = [0xff4a6a, 0x4ad8ff, 0xffd84a, 0x9a4aff, 0x4aff8a, 0xff8a2a, 0xff6ad5, 0xffffff];
    for (let i = 0; i < 8; i++) { cg.add(cyl(0.025, 0.025, 0.12, 8), vial[i], M(0.66 + (i % 4) * 0.16, 1.03, D.z - 0.2 + ((i / 4) | 0) * 0.14)); ct.push({ x: 0.66 + (i % 4) * 0.16, y: 1.06, z: D.z - 0.2 + ((i / 4) | 0) * 0.14, c: vial[i], s: 0.22, tw: 0.3 }); }
    cb.add(new THREE.BoxGeometry(0.5, 0.1, 0.03), 0xc8a040, M(-0.3, 0.97, D.z - 0.5, -0.4, 0, 0), 0.3);
    // grote stoel van Kwak
    cb.add(new THREE.BoxGeometry(1.0, 0.42, 0.9), 0x2a0a10, M(0, 0.21, 44.5 + KZ)); cb.add(new THREE.BoxGeometry(1.1, 1.7, 0.25), 0x3a0a14, M(0, 1.0, 45.0 + KZ)); for (const s of [-1, 1]) cb.add(new THREE.BoxGeometry(0.2, 0.7, 0.9), 0x3a0a14, M(s * 0.55, 0.5, 44.5 + KZ));
    for (let i = 0; i < 9; i++) cb.add(sph(0.03, 6, 4), 0xc8a040, M(-0.4 + (i % 3) * 0.4, 0.6 + ((i / 3) | 0) * 0.4, 44.87 + KZ));
    colBox(0, 44.6 + KZ, 1.2, 1.0, 1.0);
    // achterwand: kast met gloeiende flessen + portret + neonbord
    shelfUnit(cb, -2.6, 45.75 + KZ, Math.PI, 2.6, 2.2, 0.35, 3, false, kids ? [0xff6ad5, 0x6ad8ff, 0xffd84a, 0xb07aff] : [0x2aff6a, 0xffb030, 0x8aff3a, 0xff5a3a], cg);
    shelfUnit(cb, 2.6, 45.75 + KZ, Math.PI, 2.6, 2.2, 0.35, 3, false, kids ? [0xff6ad5, 0x6ad8ff, 0xffd84a, 0xb07aff] : [0x2aff6a, 0xffb030, 0x8aff3a, 0xff5a3a], cg);
    const kn = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.86), new THREE.MeshBasicMaterial({ map: neonTex(kids ? 'De Toverkamer' : 'De Groene Kamer', kids ? '#e070ff' : '#3aff7a'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    kn.position.set(0, 3.7, 45.93 + KZ); kn.rotation.y = Math.PI; G.club.add(kn);
    const portrait = cvs(128, 160, (x, w, h) => { x.fillStyle = kids ? '#5a2a8a' : '#123a22'; x.fillRect(0, 0, w, h); x.fillStyle = '#3f9a4a'; x.beginPath(); x.ellipse(64, 92, 42, 30, 0, 0, TAU); x.fill(); x.beginPath(); x.arc(42, 62, 14, 0, TAU); x.arc(86, 62, 14, 0, TAU); x.fill(); x.fillStyle = '#111'; x.fillRect(26, 56, 76, 12); x.fillStyle = '#111'; x.fillRect(30, 118, 68, 40); x.fillStyle = '#ffc830'; x.beginPath(); x.arc(64, 120, 18, 0.2, Math.PI - 0.2); x.lineWidth = 4; x.strokeStyle = '#ffc830'; x.stroke(); x.strokeStyle = '#c8a040'; x.lineWidth = 10; x.strokeRect(0, 0, w, h); });
    const pm2 = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.12), new THREE.MeshBasicMaterial({ map: portrait })); pm2.position.set(0, 2.45, 45.95 + KZ); pm2.rotation.y = Math.PI; G.club.add(pm2);
    // banken + lage tafels + kikkergasten
    const couch = (cx, cz, ry, col) => {
      const m = (lx, lz) => [cx + lx * Math.cos(ry) + lz * Math.sin(ry), cz - lx * Math.sin(ry) + lz * Math.cos(ry)];
      const add = (w, h, d, lx, ly, lz) => { const [x, z] = m(lx, lz); cb.add(new THREE.BoxGeometry(w, h, d), col, M(x, ly, z, 0, ry, 0)); };
      add(2.6, 0.38, 0.9, 0, 0.19, 0); add(2.6, 0.7, 0.25, 0, 0.6, -0.42); add(0.25, 0.55, 0.9, -1.35, 0.4, 0); add(0.25, 0.55, 0.9, 1.35, 0.4, 0);
      for (let i = 0; i < 3; i++) { const [x, z] = m(-0.85 + i * 0.85, 0.02); cb.add(sph(0.42, 10, 6), col, M(x, 0.42, z, 0, ry, 0, 1, 0.22, 0.95)); }
      for (let i = 0; i < 10; i++) { const [x, z] = m(-1.1 + (i % 5) * 0.55, -0.3); cb.add(sph(0.025, 5, 4), 0x0a0a0a, M(x, 0.55 + ((i / 5) | 0) * 0.22, z)); }
      const [x, z] = m(0, 0); colBox(x, z, 2.9, 1.0, 0.75, ry);
    };
    const leather = kids ? 0x7a3aa8 : 0x0f2a1a;
    for (const [cx, cz, ry, tx, tz] of [[-8.9, 38.0, Math.PI / 2, -7.3, 38.0], [8.9, 38.0, -Math.PI / 2, 7.3, 38.0], [-7.3, 35.0, 0, -7.3, 38.0]]) couch(cx, cz, ry, leather);
    for (const [tx, tz] of [[-7.3, 38.0], [7.3, 38.0]]) {
      cb.add(cyl(0.6, 0.6, 0.06, 16), 0x2a1208, M(tx, 0.45, tz)); cb.add(cyl(0.1, 0.25, 0.42, 8), 0xc8a040, M(tx, 0.21, tz), 0.2); colCyl(tx, tz, 0.62, 0.5);
      for (let i = 0; i < 3; i++) { const a = i * 2.1; cg.add(new THREE.ConeGeometry(0.06, 0.09, 8), [NEON, 0xffb030, NEON2][i], M(tx + Math.cos(a) * 0.3, 0.55, tz + Math.sin(a) * 0.3, Math.PI)); cb.add(cyl(0.006, 0.006, 0.08, 3), 0xdddddd, M(tx + Math.cos(a) * 0.3, 0.52, tz + Math.sin(a) * 0.3)); ct.push({ x: tx + Math.cos(a) * 0.3, y: 0.56, z: tz + Math.sin(a) * 0.3, c: [NEON, 0xffb030, NEON2][i], s: 0.25, tw: 0.2 }); }
      candle(cb, cg, ct, tx, 0.48, tz, 0.06);
    }
    const guests = [[-8.86, 37.2, Math.PI / 2, 0x3f9a4a], [-8.86, 38.8, Math.PI / 2, 0x6ac85a], [-7.3, 35.04, 0, 0x2a8a6a], [8.86, 37.4, -Math.PI / 2, 0x8ad04a], [8.86, 38.8, -Math.PI / 2, 0x4ab07a]];   // op de zitkussens (top ≈ 0.5)
    guests.forEach(([x, z, ry, col], i) => {
      const fr = mkFrog(i === 2 ? 'suit' : 'guest', { mats: shared, color: col, kids, seed: 11 + i * 13, act: 'sit', talkAct: i % 2 ? 'laugh' : 'talk' }); fr.root.position.set(x, fr.isCR ? 0.5 : 0.36, z); fr.root.rotation.y = ry; if (!fr.isCR) fr.root.scale.setScalar(0.8); else fr.cr.seated = true; G.club.add(fr.root);
      const ph = i * 1.7; actors.push({ area: 'club', update: (dt, t, bt) => { const sip = sst(0.7, 1, Math.sin(t * 0.4 + ph)); fr.update(dt, t, { talking: Math.sin(t * 0.55 + ph) > 0.5, beat: bt.k * 0.3, arms: !!fr.arms, act: 'lounge' }); if (fr.arms) { fr.arms[0].rotation.set(-0.15, 0, -0.3); fr.arms[1].rotation.set(-0.3 - sip * 1.6, 0, 0.3 + sip * 0.2); } } });
    });
    // kaarttafel met wezentjes (creatures.js) — kinderversie: kwartet; 18+ krijgt de pokertafel uit treehouse_vip.js
    if (kids && CR?.makeCardTable) { try { const ctb = CR.makeCardTable({ players: 4, seed: 5, kinds: ['frog', 'beetle', 'frog', 'moth'] }); ctb.root.position.set(5.4, 0, 44.2); G.club.add(ctb.root); colCyl(5.4, 44.2, 1.25, 0.9); disposers.push(() => ctb.dispose?.());
      actors.push({ area: 'club', update: (dt, t, bt) => ctb.update(dt, t, { beatPhase: bt.ph, bpm: bt.bpm }) }); } catch (e) { console.warn('kaarttafel', e); } }
    // aquarium met gloeiende visjes
    { const AX = K.x1 - 1.6, AZ = K.z1 - 0.5; cb.add(new THREE.BoxGeometry(1.6, 0.9, 0.5), 0x2a1a10, M(AX, 0.45, AZ)); const aq = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 0.45), new THREE.MeshBasicMaterial({ color: kids ? 0x6a3ab0 : 0x1a7a8a, transparent: true, opacity: 0.45, depthWrite: false })); aq.position.set(AX, 1.32, AZ); G.club.add(aq); colBox(AX, AZ, 1.6, 0.55, 1.8);
      const fishP = []; for (let i = 0; i < 6; i++) fishP.push({ x: AX, y: 1.32, z: AZ, c: [0xffa030, 0xff5aa0, 0x5affd0][i % 3], s: 0.12, tw: 0.2 });
      const fish = makeTwinkles(fishP, { fogK: 0.3, maxPx: 40 }); G.club.add(fish); twinkles.push(fish);
      actors.push({ area: 'club', update: (dt, t) => { const pa = fish.geometry.attributes.position; for (let i = 0; i < 6; i++) pa.setXYZ(i, AX + Math.sin(t * (0.6 + i * 0.13) + i) * 0.6, 1.15 + (i % 3) * 0.14 + Math.sin(t + i) * 0.05, AZ + Math.cos(t * 0.9 + i) * 0.12); pa.needsUpdate = true; } }); }
    // waterlelie-staande lampen
    for (const [x, z] of [[K.x0 + 0.6, 34], [K.x1 - 0.6, 34], [K.x1 - 0.6, 41.0], [K.x0 + 0.6, 38.2]]) { cb.add(cyl(0.03, 0.04, 1.5, 6), 0x2a5a2a, M(x, 0.75, z)); cg.add(sph(0.32, 12, 6), kids ? 0xffb0f0 : 0xb0ffc0, M(x, 1.55, z, 0, 0, 0, 1, 0.22, 1)); cg.add(sph(0.08, 8, 6), 0xfff0a0, M(x, 1.62, z)); ct.push({ x, y: 1.6, z, c: kids ? 0xffb0f0 : 0xb0ffc0, s: 1.3, tw: 0.1 }); colCyl(x, z, 0.3, 1.6); }
    // loper naar het bureau
    const cr = new THREE.Mesh(new THREE.PlaneGeometry(1.4, D.z - 0.7 - 33.5), warmMat({ map: runnerTex(), self: 0.4, rough: 1 })); cr.material.map = cr.material.map.clone(); cr.material.map.repeat.set(1, 2.5); cr.material.color = new THREE.Color(kids ? 0xd8a0ff : 0x60c080); cr.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cr.geometry.attributes.position.count * 3).fill(0.8), 3)); cr.rotation.x = -Math.PI / 2; cr.position.set(0, 0.014, (33.5 + D.z - 0.7) / 2); cr.material.map.repeat.set(1, (D.z - 34.2) / 3.4); G.club.add(cr);
    // nevel (rookvrij, gewoon sfeer)
    const hz = hazeTex(), hzG = new GB();
    for (let i = 0; i < 9; i++) { const g = new THREE.PlaneGeometry(4 + R() * 3, 1.4 + R()); hzG.add(g, kids ? 0xc080ff : 0x50ff90, M(-8 + R() * 16, 2.6 + R() * 1.8, 35 + R() * (K.z1 - 37), 0, R() * 3, 0)); }
    const hzGeo = hzG.build(); const uv = new Float32Array(hzGeo.attributes.position.count * 2); for (let i = 0; i < uv.length / 2; i++) { const v = i % 6; uv.set([[0, 1], [0, 0], [1, 1], [0, 0], [1, 0], [1, 1]][v], i * 2); } hzGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const haze = new THREE.Mesh(hzGeo, new THREE.MeshBasicMaterial({ map: hz, vertexColors: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); haze.renderOrder = 4; G.club.add(haze);
    // VIP: podium, paaldans/goochelaar, pokertafel/kwartet, DJ, discobal, ober… (js/treehouse_vip.js)
    try { buildVip({ ROOMS, getApi, kids, CR, wrapC, G: G.club, cb, cg, ct, actors, disposers, colBox, colCyl, colliders, cboxL, M, cyl, sph, glowMat, makeTwinkles, twinkles, neonTex, cvs, R, sst, clamp, lerp, TX, F, TZ }); }
    catch (e) { console.warn('vip-club', e); }
    actors.push({ area: 'club', update: (dt, t) => { haze.position.x = Math.sin(t * 0.07) * 0.8; haze.position.z = Math.cos(t * 0.05) * 0.5; haze.material.opacity = 0.13 + 0.04 * Math.sin(t * 0.3); kn.material.opacity = Math.sin(t * 17) > 0.97 ? 0.5 : 1; } });
  }

  // ---- kaartlezer (guard) + pasje van Snuf ----
  const reader = (() => {
    const g = new THREE.Group(); g.visible = false;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.05), new THREE.MeshStandardMaterial({ color: 0x22222a, roughness: 0.4, metalness: 0.3 })); g.add(body);
    const sc = document.createElement('canvas'); sc.width = 128; sc.height = 96; const sx = sc.getContext('2d'); const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.09), new THREE.MeshBasicMaterial({ map: stex })); screen.position.set(0, 0.05, 0.027); g.add(screen);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 })); led.position.set(0, -0.08, 0.027); g.add(led);
    const laser = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.012), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); laser.position.set(0, 0.06, 0.2); laser.rotation.x = -0.3; laser.visible = false; g.add(laser);
    const draw = m => { screenDraw(sx, 128, 96, m, kids); stex.needsUpdate = true; }; draw(0);
    g.scale.setScalar(1.8);
    draw.mesh = screen;
    return { grp: g, led, laser, body, screen: draw };
  })();
  G.wing.add(reader.grp);
  const idCard = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: idCardTex(kids), side: THREE.DoubleSide }));
  idCard.position.set(0, 0.08, 0.1); idCard.rotation.set(0.15, 0, 0);

  // ---- alles samenvoegen ----
  const ins = (x, y, z) => insideLocal(x, y, z) || true;
  for (const k of ['hall', 'wing', 'club']) {
    const gB = B[k].build({ lights: k === 'club' ? CL : LIGHTS, inside: ins, ambIn: k === 'club' ? (kids ? [0.4, 0.3, 0.46] : [0.26, 0.34, 0.3]) : [0.4, 0.31, 0.29] });
    if (gB) { const m = new THREE.Mesh(gB, warmMat({ self: k === 'club' ? 0.5 : 0.52, rough: 0.75 })); m.receiveShadow = true; G[k].add(m); }
    const gG = Gl[k].build(); if (gG) G[k].add(new THREE.Mesh(gG, glowMat({ fogK: 0.4 })));
    if (TW[k].length) { const tw = makeTwinkles(TW[k], { fogK: 0.4, maxPx: 200 }); G[k].add(tw); twinkles.push(tw); }
  }
  grp.traverse(o => { if (o.isMesh || o.isSkinnedMesh) o.castShadow = false; });
  // ---- per frame ----
  const beat = { k: 0, ph: 0, odd: false, n: 0, bpm: 112 };
  function update(dt, t, area, lpos, rdt, st, npcs) {
    const inClubZone = area === 'club' || (area === 'corridor' && lpos.z > 22);
    const vis = { hall: area === 'hall' || area === 'porch' || area === 'corridor' || area === 'library' || area === 'kitchen',
      wing: area === 'corridor' || area === 'library' || area === 'bunk' || area === 'kitchen' || area === 'balcony' || area === 'hall' || area === 'club',
      club: inClubZone || (area === 'balcony') };
    for (const k in G) if (G[k].visible !== !!vis[k]) G[k].visible = !!vis[k];
    // maat van de band (112 bpm), of uit music.js als die een beat-fase geeft
    const want = area === 'club' ? (kids ? 126 : 128) : 112;
    if (st.beatAt != null && st.beatZone && st.t - st.beatAt < 2.5) { beat.bpm = st.beatBpm || want; const bp = (st.t - st.beatAt) * beat.bpm / 60; beat.ph = bp % 1; beat.n = st.beatN + Math.floor(bp); }
    else { beat.bpm = want; const bp = t * want / 60; beat.ph = bp % 1; beat.n = Math.floor(bp); }
    beat.odd = (beat.n & 1) === 1; beat.k = Math.pow(1 - beat.ph, 3);
    if (CR?.setCreatureFocus && st.game?.player?.pos) { const pp = st.game.player.pos; CR.setCreatureFocus(_focusV.set(pp.x, pp.y + 0.75, pp.z)); }
    for (const a of actors) {
      const g = a.area === 'hall' ? G.hall : a.area === 'club' ? G.club : G.wing;
      if (!g.visible) continue;
      try { a.update(dt, t, beat, st.game); } catch (e) { console.warn('boomhuis-acteur', e); a.update = () => {}; }
    }
    if (G.hall.visible || G.wing.visible) pool.flush();
    // pasjeslezer volgt (buiten de scène) niets; deuren dicht/open
  }
  function openClub(k) {
    ropePiv.rotation.y = -k * 1.45; ropePiv.rotation.z = -k * 0.35;
    leaves[0].rotation.y = k * 1.5; leaves[1].rotation.y = -k * 1.5;
  }
  function dispose() { for (const d of disposers) try { d(); } catch {} }
  return { grp, colliders, twinkles, update, openClub, reader, idCard, dispose, groups: G, actors };
}
const K_H = h => h;
