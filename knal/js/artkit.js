// artkit.js — gedeelde bouwdoos van ART: geometrie-bouwer, glans-/geleimateriaal (geen scène-lampen nodig) en een
// lichte rig: één mesh = één draw call, stijve delen volgen knopen via uniform-matrices. Geen allocaties per frame.
import * as THREE from 'three';
import { platRig } from './p2.js';
import { V2D, F2D, reg, hullMat, randMat, regHull, dropHull, schilNormalen, rechtDraaien, schilGeo } from './stijl.js';

export const TAU = Math.PI * 2, PI = Math.PI;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, k) => a + (b - a) * k;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const fr = (x) => x - Math.floor(x);
export const hash = (x) => fr(Math.sin(x * 127.1 + 11.7) * 43758.5453);
export const back = (k) => { const c = 1.9; const q = k - 1; return 1 + (c + 1) * q * q * q + c * q * q; };   // overshoot 0→1
let Q = 1;   // detail-factor tijdens het bouwen
export function detail(k, f) { const o = Q; Q = k; try { return f(); } finally { Q = o; } }
const sg = (n, m) => Math.max(m, Math.round(n * Q));
export const IMPACT = { x: 0, p: 0, n: 0 };   // laatste klap op de grond (fx → veld)
export const KO = { t: 0, dur: 1.2, x: 0, y: 0 };   // K.O.-kaart: fx.ko() start hem, world tekent hem
export const U = { uTime: { value: 0 } };

// ---------------------------------------------------------------------------
// Licht: vaste maan linksboven-voor, paars omgevingslicht, dikke rand. aMat = (glans, gloed, gelei)
// ---------------------------------------------------------------------------
export const SHADE = /* glsl */`
vec3 knalShade(vec3 base, vec3 n, vec3 v, vec3 m) {   // vlakke tweetoons-kleur met harde glans en inktrand
  if (dot(n, v) < -0.1) n = -n; float ndv = clamp(dot(n, v), 0.0, 1.0), w = dot(n, vec3(-0.401, 0.745, 0.535)) * 0.5 + 0.5, b = smoothstep(0.50, 0.57, w);
  vec3 c = base * mix(vec3(0.56, 0.44, 0.82), vec3(1.10, 1.04, 0.98), b); c = mix(c, base * mix(vec3(0.66, 0.62, 0.78), vec3(1.16), b) + 0.02, m.z);
  c += vec3(1.0, 0.98, 0.95) * smoothstep(0.955, 0.970, dot(n, normalize(vec3(-0.401, 0.745, 0.535) + v))) * m.x * 0.80 + base * m.y;
  return mix(c, base * 0.10 + vec3(0.016, 0.006, 0.040), smoothstep(0.40, 0.29, ndv) * (1.0 - 0.75 * min(m.y, 1.0)));
}`;

// ---------------------------------------------------------------------------
// Bouwer: losse vormen -> één geometrie met kleur, aMat, aB (bot)
// ---------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3();
export function builder() {
  const parts = [];
  const api = {
    // o: b (bot), p, r, ro (volgorde), s, gl (gloed), g (glans), j (gelei), c2 + gy:[y0,y1] (verloop: c2 onder → c boven), f(v) nabewerking, u (extra per vertex)
    add(geo, color, o = {}) {
      const g = geo.clone();
      const s = o.s === undefined ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
      const r = o.r || [0, 0, 0], p = o.p || [0, 0, 0];
      _m.compose(_p.set(...p), _q.setFromEuler(_e.set(r[0], r[1], r[2], o.ro || 'XYZ')), _s.set(...s));
      g.applyMatrix4(_m);
      if (_m.determinant() < 0 && g.index) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } }
      const n = g.attributes.position.count, col = new Float32Array(n * 3), P = g.attributes.position;
      _c.set(color); if (o.c2 !== undefined) _c2.set(o.c2);
      for (let i = 0; i < n; i++) {
        let R = _c.r, G = _c.g, B = _c.b;
        if (o.c2 !== undefined) { const k = 1 - sst(o.gy[0], o.gy[1], P.getY(i)); R = lerp(R, _c2.r, k); G = lerp(G, _c2.g, k); B = lerp(B, _c2.b, k); }
        if (o.paint) { const q = o.paint(P.getX(i), P.getY(i), P.getZ(i)); if (q) { R = lerp(R, q[0].r, q[1]); G = lerp(G, q[0].g, q[1]); B = lerp(B, q[0].b, q[1]); } }
        col[i * 3] = R; col[i * 3 + 1] = G; col[i * 3 + 2] = B;
      }
      parts.push({ g, col, b: o.b || 0, m: [o.g ?? 0.35, o.gl ?? 0, o.j ?? 0], n });
      return api;
    },
    ell(color, p, s, o = {}) { const q = o.seg || [14, 10]; return api.add(sph(sg(q[0], 5), sg(q[1], 4)), color, { ...o, p, s }); },
    // buis langs punten [[x,y,z,r],…]
    tube(color, pts, o = {}) { return api.add(tubeGeo(pts, o.seg || 7, o.div || 3), color, { ...o, seg: undefined }); },
    build() {
      let nv = 0, ni = 0; for (const q of parts) { nv += q.n; ni += q.g.index ? q.g.index.count : q.n; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), mat = new Float32Array(nv * 3), b = new Float32Array(nv);
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0;
      for (const q of parts) {
        pos.set(q.g.attributes.position.array, v * 3); nor.set(q.g.attributes.normal.array, v * 3); col.set(q.col, v * 3);
        for (let i = 0; i < q.n; i++) { mat[(v + i) * 3] = q.m[0]; mat[(v + i) * 3 + 1] = q.m[1]; mat[(v + i) * 3 + 2] = q.m[2]; b[v + i] = q.b; }
        if (q.g.index) { const I = q.g.index.array; for (let i = 0; i < I.length; i++) idx[k++] = I[i] + v; } else for (let i = 0; i < q.n; i++) idx[k++] = v + i;
        v += q.n; q.g.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 3)); g.setAttribute('aB', new THREE.BufferAttribute(b, 1));
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
      return schilNormalen(rechtDraaien(g), 'aB');
    },
  };
  return api;
}
const _sc = new Map();
export function sph(w = 14, h = 10) { const k = w * 100 + h; if (!_sc.has(k)) _sc.set(k, new THREE.SphereGeometry(1, w, h)); return _sc.get(k); }
export function lathe(pts, seg = 20) { seg = sg(seg, 8); const c = new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(p[0], p[1]))); const n = Math.max(pts.length, Math.round(pts.length * 3 * Math.min(1, Q))), a = []; for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); a.push(new THREE.Vector2(Math.max(0, p.x), p.y)); } const g = new THREE.LatheGeometry(a, seg); g.deleteAttribute('uv'); return g; }
// gladde vorm uit een straal-functie r(dir) → bol met bulten, spikes, druppels
export function blobGeo(fn, w = 24, h = 18) {
  w = sg(w, 9); h = sg(h, 6);
  const g = new THREE.SphereGeometry(1, w, h), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i).normalize(); const q = fn(_v.x, _v.y, _v.z); if (typeof q === 'number') _v.multiplyScalar(q); else _v.set(q[0], q[1], q[2]); P.setXYZ(i, _v.x, _v.y, _v.z); }
  g.computeVertexNormals();
  // naad dichtsmeren
  const N = g.attributes.normal, W = w + 1; for (let y = 0; y <= h; y++) { const a = y * W, b = a + w; const x = N.getX(a) + N.getX(b), yy = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, yy, z) || 1; N.setXYZ(a, x / l, yy / l, z / l); N.setXYZ(b, x / l, yy / l, z / l); }
  g.deleteAttribute('uv'); return g;
}
export function tubeGeo(pts, seg = 7, div = 3) {
  seg = sg(seg, 3); div = sg(div, 1);
  const P = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), c = new THREE.CatmullRomCurve3(P), N = (pts.length - 1) * div, pos = [], nor = [], idx = [];
  const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), O = new THREE.Vector3(); let ref = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= N; i++) {
    const u = i / N, f = u * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(f)), r = lerp(pts[k][3], pts[k + 1][3], f - k);
    c.getPoint(u, O); c.getTangent(u, T); if (Math.abs(T.dot(ref)) > 0.93) ref = Math.abs(T.y) > 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    A.crossVectors(T, ref).normalize(); B.crossVectors(T, A).normalize(); ref = B.clone().negate(); if (ref.lengthSq() < 0.1) ref.set(0, 0, 1);
    for (let j = 0; j <= seg; j++) { const a = (j / seg) * TAU, x = Math.cos(a), y = Math.sin(a); const nx = A.x * x + B.x * y, ny = A.y * x + B.y * y, nz = A.z * x + B.z * y; pos.push(O.x + nx * r, O.y + ny * r, O.z + nz * r); nor.push(nx, ny, nz); }
  }
  const W = seg + 1; for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + W; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  // eindkappen (punt)
  for (const e of [0, N]) { const u = e / N; c.getPoint(u, O); c.getTangent(u, T); if (!e) T.negate(); const r = e ? pts[pts.length - 1][3] : pts[0][3], o = pos.length / 3; pos.push(O.x + T.x * r * 0.7, O.y + T.y * r * 0.7, O.z + T.z * r * 0.7); nor.push(T.x, T.y, T.z); for (let j = 0; j < seg; j++) { const a = e * W + j; if (e) idx.push(a, a + 1, o); else idx.push(a + 1, a, o); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

// ---------------------------------------------------------------------------
// Rig
// ---------------------------------------------------------------------------
const RIG_VS = (n, bend) => `
attribute vec3 color; attribute vec3 aMat; attribute float aB;
uniform mat4 uB[${n}]; uniform float uLw; varying vec3 vC, vN, vW, vM; uniform vec3 uFlash; varying float vF;
${V2D}
${bend ? 'uniform vec2 uP1, uP2; uniform float uH, uFat;' : ''}
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = NRM;
  ${bend ? `if (aB < 0.5) {   // steel: buigt langs een kromme (0,0) → uP1 → uP2
    float s = clamp(p.y / uH, 0.0, 1.0), q = 1.0 - s, over = p.y - s * uH; vec2 c = 2.0 * q * s * uP1 + s * s * uP2, t = normalize(2.0 * q * uP1 + 2.0 * s * (uP2 - uP1) + vec2(0.0, 1e-4)), k = vec2(t.y, -t.x);
    float fat = 1.0 + uFat * sin(s * 3.1416);
    p.xyz = vec3(c + k * p.x * fat + t * over, p.z * fat); n = vec3(k * n.x + t * n.y, n.z);
  } else` : ''} { mat4 B = uB[int(aB + 0.5)]; p = B * p; n = mat3(B) * n; }
  vF = uFlash.b > 0.001 || uFlash.g < 0.001 || abs(aB - uFlash.g * 100.0) < 0.4 ? 1.0 : 0.0; vec4 w = modelMatrix * p; vW = w.xyz; vN = mat3(modelMatrix) * n; vC = color; vM = aMat;
#if STIJL > 0
  vC = NAAR_INKT(vC); gl_Position = knalPos(w.xyz, vN, modelMatrix[3].xy, 0.0, uLw);
#else
  gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`;
export const FS_HEAD = `varying vec3 vC, vN, vW, vM; uniform vec3 uFlash; uniform float uAlpha;\n` + F2D + SHADE;
const RIG_FS = FS_HEAD + `varying float vF;
void main() {
#if STIJL > 0
  gl_FragColor = vec4(mix(toon(vC, normalize(vN), vM), uFlash.b < 0.001 ? vec3(1.0, 0.16, 0.10) : vec3(1.0, 0.97, 0.9), vF * step(0.001, uFlash.r) * (uFlash.b < 0.001 ? (uFlash.g > 0.001 ? 0.80 : 0.55) : 0.85)), uAlpha); return;
#endif
  vec3 c = knalShade(vC, normalize(vN), normalize(cameraPosition - vW), vM);
  c = mix(c, vec3(uFlash.r, uFlash.b > 0.001 ? uFlash.g : 0.0, uFlash.b), vF * step(0.001, uFlash.r) * 0.75);
  gl_FragColor = vec4(c, uAlpha);
  #include <colorspace_fragment>
}`;
const BMAX = 18;
export class Rig {
  // nodes: { naam: [ouder|null, x, y, z] } — draaipunt absoluut in de ruststand; volgorde = ouders eerst
  constructor(geo, nodes, o = {}) {
    this.names = Object.keys(nodes); this.n = {}; this.list = []; this.mats = [];
    this.names.forEach((k, i) => {
      const [par, x, y, z] = nodes[k];
      const nd = { i, piv: [x, y, z], par: par ? this.n[par] : null, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, w: new THREE.Matrix4(), out: new THREE.Matrix4() };
      this.n[k] = nd; this.list.push(nd); this.mats.push(nd.out);
    });
    while (this.mats.length < BMAX) this.mats.push(new THREE.Matrix4());   // vaste lengte: alle figuren delen één shader-programma
    this.uni = { uB: { value: this.mats }, uFlash: { value: new THREE.Color(0, 0, 0) }, uAlpha: { value: 1 }, uTime: U.uTime, uLw: { value: o.lw || 1.15 }, ...(o.uniforms || {}) };
    this.mat = reg(new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: o.vs || RIG_VS(Math.max(BMAX, this.mats.length), !!o.bend), fragmentShader: o.fs || RIG_FS, side: THREE.DoubleSide, transparent: !!o.transparent }));
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.geo = geo; this.mesh.userData.rig = this;
    this.root = new THREE.Group(); this.root.add(this.mesh); this.hull = regHull(new THREE.Mesh(geo.userData.schil || (geo.userData.schil = schilGeo(geo)), hullMat(this.mat))); this.hull.renderOrder = 1; this.mesh.add(this.hull);
    this.apply(); if (geo.userData.soort) platRig(this, geo.userData.soort, nodes, o);
  }
  static bones(nodes) { const o = {}; Object.keys(nodes).forEach((k, i) => { o[k] = i; }); return o; }
  rest() { for (const q of this.list) { q.x = q.y = q.z = q.rx = q.ry = q.rz = 0; q.sx = q.sy = q.sz = 1; } }
  apply() {
    for (const q of this.list) {
      const a = q.par ? q.par.piv : ZERO;
      _p.set(q.piv[0] - a[0] + q.x, q.piv[1] - a[1] + q.y, q.piv[2] - a[2] + q.z); _q.setFromEuler(_e.set(q.rx, q.ry, q.rz, 'ZYX')); _s.set(q.sx, q.sy, q.sz);
      q.w.compose(_p, _q, _s); if (q.par) q.w.premultiply(q.par.w);
      const m = q.w.elements, o = q.out.copy(q.w).elements, [x, y, z] = q.piv;
      o[12] = m[12] - (m[0] * x + m[4] * y + m[8] * z); o[13] = m[13] - (m[1] * x + m[5] * y + m[9] * z); o[14] = m[14] - (m[2] * x + m[6] * y + m[10] * z);
    }
  }
  /** één botje rood */
  rood(bot, aan) { this.uni.uFlash.value.setRGB(aan ? 1 : 0, aan ? this.names.indexOf(bot) / 100 : 0, 0); }
  flash(k) { this.uni.uFlash.value.setRGB(k > 0.02 ? 1 : 0, 0.95 * k, 0.9 * k); }
  dispose() { this.root.parent?.remove(this.root); dropHull(this.hull); this.hull.material.dispose(); this.mat.dispose(); }
}
const ZERO = [0, 0, 0];

// gezichts-hulpje: groot oog (wit + pupil + glimlichtje). dir = richting waarin het oog naar buiten wijst
export function eye(b, { p, r, dir = [0.7, 0, 0.7], bw, bp, pr = 0.52, iris = 0x1d1240, white = 0xffffff, look = [0, 0] }) {
  const d = new THREE.Vector3(...dir).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d), e = new THREE.Euler().setFromQuaternion(q);
  const at = (k, ox = 0, oy = 0) => { const o = new THREE.Vector3(ox, oy, 0).applyQuaternion(q); return [p[0] + d.x * r * k + o.x, p[1] + d.y * r * k + o.y, p[2] + d.z * r * k + o.z]; };
  b.ell(white, p, [r, r, r], { b: bw, g: 0.9, gl: 0.22, seg: [14, 10] });
  b.ell(iris, at(0.62, look[0] * r, look[1] * r), [r * pr, r * pr * 1.12, r * 0.46], { b: bp, g: 0.2, r: [e.x, e.y, e.z], seg: [12, 8] });
  b.ell(0xffffff, at(1.0, (look[0] + 0.17) * r, (look[1] + 0.22) * r), [r * 0.17, r * 0.17, r * 0.09], { b: bp, gl: 1.2, g: 0, r: [e.x, e.y, e.z], seg: [7, 5] });
}
