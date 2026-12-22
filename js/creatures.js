// creatures.js — procedurele, geanimeerde wezentjes voor het Feeënboomhuis, de kroeg en de legendarische combi's.
//
// Elk wezen = ÉÉN SkinnedMesh (alle onderdelen + rekwisieten samengevoegd, rigide per bot gewogen) met één gedeeld
// materiaal (vertex-kleur + per-vertex ruwheid/gloed/metaal + zachte maan-randbelichting, zelfde look als Snuf).
// Feeën hebben daarnaast 1 vleugel-mesh (doorschijnend, iriserend) + een gedeeld vonkjes-systeem (1 draw call per scène)
// + een gloed-sprite. Geometrie wordt per variant gecachet en gedeeld door alle exemplaren; animatie = procedureel,
// botten worden per frame zonder allocaties gezet. "Rubberslang"-armen/benen: de hand/voet heeft een doelpositie en de
// arm richt zich daarop en rekt mee (cartoon), zodat poses precies kloppen (luit, drumstokken, kaarten).
//
// API (zie CONTRACT_TREEHOUSE.md, "## creatures.js (beschikbaar)"):
//   makeFairy({color, hair, scale, light, trail})        acties: hover | fly | wave | sit | dance | talk | idle
//   makeFrog({variant:'guard'|'suit'|'guest'|'drummer'|'player'|'king', scale, seed, skin})
//                                                         acties: idle | talk | croak | crossArms | scan | clap | dance | drum | sit
//                                                                 (+ algemene: wave | laugh | cheer | playCard | slam | shuffle | think)
//   makeBeetle({instrument:'lute'}) -> 'play' | makeMoth({instrument:'flute'}) -> 'play' | makeMushroomKid({role:'dj'}) -> 'play'
//   makeDancer({kind:'snail'|'ladybug'|'shroom', color}) -> 'dance'
//   makeCardTable({players:n, seed}) -> tafel + spelers, gebaren: playCard | laugh | slam | shuffle | think
//   makeFrogSuit() + attachFrogSuit(character, suit) -> Kikkerkoning-transformatie voor Snuf (idle/run/jump/tongue)
// Elk wezen: { root, update(dt, t, opts), setAction(name, aopts), dispose(), ... }
//   opts: { beat: true (puls op de tel) | beatPhase: 0..1, bpm, lookAt: Vector3 (wereld), seated }
import * as THREE from 'three';
import { clusterDecimate } from './lod.js';

const TAU = Math.PI * 2, PI = Math.PI;
const SIDES = [-1, 1];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sst = (e0, e1, x) => { const k = clamp((x - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };
const damp = (c, tg, k, dt) => c + (tg - c) * (1 - Math.exp(-k * dt));
const mix = (a, b, k) => a + (b - a) * k;
const hit = (ph, k = 7) => Math.exp(-ph * k);          // klap-omhullende op de tel (ph 0..1)
const fr = (x) => x - Math.floor(x);
function nz(t, s) { return Math.sin(t * 1.13 + s) * 0.6 + Math.sin(t * 2.71 + s * 1.7) * 0.3 + Math.sin(t * 0.37 + s * 3.1) * 0.4; }

const h1 = (x) => fr(Math.sin(x * 12.9898 + 4.1) * 43758.5453);
const env = (x, a = 0.25, b = 0.75) => sst(0, a, x) * (1 - sst(b, 1, x));

// AANDACHT: wezens in de buurt kijken af en toe naar Snuf. Zonder setCreatureFocus() wordt het punt geschat uit de
// hoofdcamera (≈ 3 m vóór de camera = waar Snuf loopt). setCreatureFocus(vec3) elke frame = exact; null = uit.
const _focus = new THREE.Vector3(), _fx = new THREE.Vector3();
let _focusOK = false, _fxT = -9, _ff = -1, _attn = true;
export function setCreatureFocus(v) { if (v === null) { _fxT = -9; return; } _fx.copy(v); _fxT = U.uTime.value; }
export function setCreatureAttention(on) { _attn = !!on; }
const ATT = { watch: 0, lounge: 0.9, idle: 1, sit: 1, crossArms: 1, talk: 1, hover: 1, wave: 1, carry: 0.8, think: 0.4, dance: 0.3, clap: 0.6, cheer: 0.4, croak: 0.5, sip: 0.6 };

// gedeelde tijd voor shaders (vleugels, vonkjes)
const U = { uTime: { value: 0 } };

// ---------------------------------------------------------------------------
// MATERIALEN (gedeeld)
// ---------------------------------------------------------------------------
let _mat = null;
export function creatureMaterial() {
  if (_mat) return _mat;
  _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  _mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec3 aMat;\nvarying vec3 vMat;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMat = aMat;');
    sh.fragmentShader = 'varying vec3 vMat;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(vd, normal), 0.0, 1.0), 2.4);
          totalEmissiveRadiance += fr * 0.34 * mix(vec3(0.6, 0.52, 1.0), diffuseColor.rgb, 0.5);
          totalEmissiveRadiance += diffuseColor.rgb * (vMat.y + 0.05);
        }`);
  };
  _mat.customProgramCacheKey = () => 'creature-v1';
  return _mat;
}

let _wingMat = null;
function wingMaterial() {
  if (_wingMat) return _wingMat;
  _wingMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: U.uTime }]),
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      #include <fog_pars_vertex>
      varying vec2 vUv; varying vec3 vCol; varying float vFr;
      void main() {
        vUv = uv; vCol = color;
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vec3 n = normalize(normalMatrix * objectNormal);
        vFr = 1.0 - abs(dot(n, normalize(-mvPosition.xyz)));
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime;
      varying vec2 vUv; varying vec3 vCol; varying float vFr;
      void main() {
        float r = vUv.x, a = vUv.y;
        float vein = smoothstep(0.86, 1.0, abs(sin(a * 6.2831 * 4.0))) * smoothstep(0.08, 0.3, r);
        float ring = smoothstep(0.035, 0.0, abs(r - 0.62)) * 0.7;
        float edge = smoothstep(0.78, 0.98, r);
        float h = fract(r * 0.55 + a * 0.35 + vFr * 0.6 + uTime * 0.07);
        vec3 iri = 0.55 + 0.45 * cos(6.2831 * (h + vec3(0.0, 0.33, 0.67)));
        vec3 col = mix(vCol, iri, 0.42) * (0.7 + 0.6 * edge) + vec3(1.0, 0.95, 1.0) * (vein + ring) * 0.55;
        float alpha = 0.16 + 0.42 * edge + 0.3 * (vein + ring) + 0.18 * vFr;
        alpha *= smoothstep(1.0, 0.965, r);
        gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 0.85));
        #include <fog_fragment>
      }`,
  });
  return _wingMat;
}

let _haloTex = null, _haloMat = null;
function haloMaterial() {
  if (_haloMat) return _haloMat;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _haloTex = new THREE.CanvasTexture(cv); _haloTex.colorSpace = THREE.SRGBColorSpace;
  _haloMat = new THREE.SpriteMaterial({ map: _haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3 });
  return _haloMat;
}

// ---------------------------------------------------------------------------
// VONKJES: één gedeeld puntensysteem per scène (shader-gedreven, CPU schrijft alleen nieuwe vonkjes)
// ---------------------------------------------------------------------------
const SPARK_N = 640;
const _sparkSys = new Map();   // scene -> sys
let _sparkMat = null;
function sparkMaterial() {
  if (_sparkMat) return _sparkMat;
  _sparkMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uScale: { value: 380 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime; uniform float uScale;
      attribute vec4 aVel;   // xyz = snelheid, w = geboortetijd
      attribute vec4 aCol;   // rgb, a = grootte
      varying vec3 vC; varying float vA;
      void main() {
        float age = uTime - aVel.w; float life = 1.3;
        float k = clamp(age / life, 0.0, 1.0);
        vec3 p = position + aVel.xyz * age + vec3(0.0, -0.06, 0.0) * age * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.65 + 0.35 * sin(age * 22.0 + aVel.w * 91.0);
        vA = (age < 0.0 || age > life) ? 0.0 : (1.0 - k) * tw;
        vC = aCol.rgb;
        gl_PointSize = vA > 0.0 ? aCol.a * uScale * (1.0 - 0.5 * k) / max(0.2, -mv.z) : 0.0;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5; float r = length(d);
        float core = smoothstep(0.5, 0.0, r);
        float star = max(smoothstep(0.08, 0.0, abs(d.x)) * smoothstep(0.5, 0.1, abs(d.y)), smoothstep(0.08, 0.0, abs(d.y)) * smoothstep(0.5, 0.1, abs(d.x)));
        float a = (core * core * 0.9 + star * 0.8) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vC, vec3(1.0), core * core * 0.6) * a, a);
      }`,
  });
  return _sparkMat;
}
function sparkSystem(scene) {
  let s = _sparkSys.get(scene);
  if (s) return s;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(SPARK_N * 3), vel = new Float32Array(SPARK_N * 4), col = new Float32Array(SPARK_N * 4);
  for (let i = 0; i < SPARK_N; i++) vel[i * 4 + 3] = -100;
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(geo, sparkMaterial());
  pts.frustumCulled = false; pts.renderOrder = 5; pts.name = 'creatureSparks';
  scene.add(pts);
  s = { pts, geo, pos, vel, col, head: 0, users: 0, dirty: false, scene };
  _sparkSys.set(scene, s);
  return s;
}
function sparkEmit(s, x, y, z, vx, vy, vz, born, c, size) {
  const i = s.head; s.head = (s.head + 1) % SPARK_N;
  s.pos[i * 3] = x; s.pos[i * 3 + 1] = y; s.pos[i * 3 + 2] = z;
  s.vel[i * 4] = vx; s.vel[i * 4 + 1] = vy; s.vel[i * 4 + 2] = vz; s.vel[i * 4 + 3] = born;
  s.col[i * 4] = c.r; s.col[i * 4 + 1] = c.g; s.col[i * 4 + 2] = c.b; s.col[i * 4 + 3] = size;
  s.dirty = true;
}
function sparkFlush(s) {
  if (!s.dirty) return;
  s.geo.attributes.position.needsUpdate = true; s.geo.attributes.aVel.needsUpdate = true; s.geo.attributes.aCol.needsUpdate = true;
  s.dirty = false;
}

// ---------------------------------------------------------------------------
// GEOMETRIE-BOUWER: losse primitieven (kleur, bot, gloed, ruwheid, metaal) -> één geïndexeerde geometrie met skin-attributen
// ---------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0), _DOWN = new THREE.Vector3(0, -1, 0);
const _sphCache = new Map();
function sphG(w, h) { const k = w + 'x' + h; if (!_sphCache.has(k)) _sphCache.set(k, new THREE.SphereGeometry(1, w, h)); return _sphCache.get(k); }
// detail: 1 = normaal, 0.6 = zuinig (oudere telefoons). Zet vóór het bouwen: setCreatureDetail(0.6)
let DETAIL = 1;
export function setCreatureDetail(k) { DETAIL = clamp(k, 0.4, 1.5); }
const dseg = (n, min) => Math.max(min, Math.round(n * DETAIL));
function segsFor(r) { const s = r > 0.12 ? [20, 13] : r > 0.05 ? [14, 10] : r > 0.02 ? [10, 7] : [7, 5]; return [dseg(s[0], 6), dseg(s[1], 4)]; }

function builder() {
  const parts = [];
  const b = {
    // o: { b: bot, p:[x,y,z], r:[rx,ry,rz] | q: Quaternion, s: n | [sx,sy,sz], gl, ro, me, c2 (kleur onder), gy:[y0,y1], ao }
    add(geo, color, o = {}) {
      const g = geo.clone();
      const s = o.s == null ? _s.set(1, 1, 1) : typeof o.s === 'number' ? _s.setScalar(o.s) : _s.fromArray(o.s);
      if (o.q) _q.copy(o.q); else if (o.r) _q.setFromEuler(_e.set(o.r[0], o.r[1], o.r[2], o.ro_ ?? 'XYZ')); else _q.identity();
      _m4.compose(o.p ? _p.fromArray(o.p) : _p.set(0, 0, 0), _q, s);
      g.applyMatrix4(_m4);
      parts.push({ g, c: new THREE.Color(color), c2: o.c2 != null ? new THREE.Color(o.c2) : null, gy: o.gy, b: o.b | 0, gl: o.gl || 0, ro: o.ro ?? 0.62, me: o.me || 0, ao: o.ao ?? 1, uvk: !!o.uvk });
      return b;
    },
    // ellipsoïde
    ell(bone, color, c, r, o = {}) {
      const rr = typeof r === 'number' ? [r, r, r] : r, m = Math.max(rr[0], rr[1], rr[2]);
      const [w, h] = o.seg || segsFor(m);
      return b.add(o.geo || sphG(w, h), color, { ...o, b: bone, p: c, s: rr });
    },
    // capsule/cilinder tussen twee punten
    cap(bone, color, a, z, r, o = {}) {
      _v.fromArray(z).sub(_v2.fromArray(a)); const L = _v.length();
      const g = o.cyl ? new THREE.CylinderGeometry(o.r2 ?? r, r, L, o.rs || 10, 1, !!o.open) : new THREE.CapsuleGeometry(r, Math.max(0.0001, L), r > 0.03 ? 4 : 2, dseg(o.rs || (r > 0.03 ? 10 : 7), 5));
      const q = new THREE.Quaternion().setFromUnitVectors(_UP, _v.normalize());
      const mid = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2, (a[2] + z[2]) / 2];
      b.add(g, color, { ...o, b: bone, p: mid, q, s: o.s });
      g.dispose();
      return b;
    },
    // buis langs punten met verlopende straal (antennes, hoorn, slakkenhuis, snoer)
    sweep(bone, color, pts, radii, o = {}) {
      const rs = o.rs || 8, n = pts.length;
      const pos = [], nor = [], idx = [], col = [];
      const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), ref = new THREE.Vector3(0, 0, 1);
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], z = pts[Math.min(n - 1, i + 1)];
        T.set(z[0] - a[0], z[1] - a[1], z[2] - a[2]).normalize();
        if (Math.abs(T.dot(ref)) > 0.95) ref.set(1, 0, 0);
        N.crossVectors(T, ref).normalize(); B.crossVectors(T, N).normalize();
        const r = typeof radii === 'function' ? radii(i / (n - 1)) : radii;
        for (let j = 0; j <= rs; j++) {
          const th = (j / rs) * TAU, cs = Math.cos(th), sn = Math.sin(th);
          P.set(N.x * cs + B.x * sn, N.y * cs + B.y * sn, N.z * cs + B.z * sn);
          pos.push(pts[i][0] + P.x * r, pts[i][1] + P.y * r, pts[i][2] + P.z * r); nor.push(P.x, P.y, P.z);
        }
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < rs; j++) {
        const a = i * (rs + 1) + j, c = a + rs + 1;
        idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
      g.setIndex(idx);
      b.add(g, color, { ...o, b: bone });
      g.dispose();
      // dopjes
      if (o.caps !== false) {
        const r0 = typeof radii === 'function' ? radii(0) : radii, r1 = typeof radii === 'function' ? radii(1) : radii;
        b.ell(bone, color, pts[0], r0, { ...o, seg: [8, 6] });
        b.ell(bone, o.tipColor ?? color, pts[n - 1], o.tipR ?? r1, { ...o, gl: o.tipGl ?? o.gl, seg: [10, 8] });
      }
      return b;
    },
    // plat vlekje op een ellipsoïde-oppervlak (stippen, wangen)
    spot(bone, color, c, r, dir, size, o = {}) {
      _v.fromArray(dir).normalize();
      const p = [c[0] + _v.x * r[0], c[1] + _v.y * r[1], c[2] + _v.z * r[2]];
      _v2.set(_v.x / r[0], _v.y / r[1], _v.z / r[2]).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(_UP, _v2);
      const sz = typeof size === 'number' ? [size, size * (o.th ?? 0.28), size] : size;
      return b.add(sphG(dseg(9, 6), dseg(5, 4)), color, { ...o, b: bone, p, q, s: sz });
    },
    raw(geo, color, o) { return b.add(geo, color, o); },
    build() {
      let nv = 0, ni = 0;
      for (const pt of parts) { const g = pt.g; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), mat = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
      const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
      const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let o = 0, oi = 0;
      const c = new THREE.Color();
      for (const pt of parts) {
        const g = pt.g, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv;
        for (let i = 0; i < P.count; i++) {
          const k = o + i, x = P.getX(i), y = P.getY(i), z = P.getZ(i);
          pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
          const ny = N.getY(i);
          nor[k * 3] = N.getX(i); nor[k * 3 + 1] = ny; nor[k * 3 + 2] = N.getZ(i);
          c.copy(pt.c);
          if (pt.c2 && pt.gy) c.lerpColors(pt.c2, pt.c, sst(pt.gy[0], pt.gy[1], y));
          const ao = 1 - pt.ao * 0.3 * (0.5 - 0.5 * ny);
          col[k * 3] = c.r * ao; col[k * 3 + 1] = c.g * ao; col[k * 3 + 2] = c.b * ao;
          mat[k * 3] = pt.ro; mat[k * 3 + 1] = pt.gl; mat[k * 3 + 2] = pt.me;
          if (UV && pt.uvk) { uv[k * 2] = UV.getX(i); uv[k * 2 + 1] = UV.getY(i); }
          si[k * 4] = pt.b; sw[k * 4] = 1;
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) index[oi + i] = g.index.getX(i) + o;
        else for (let i = 0; i < P.count; i++) index[oi + i] = i + o;
        oi += g.index ? g.index.count : P.count; o += P.count;
        g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      return geo;
    },
    get count() { return parts.length; },
  };
  return b;
}

// vleugel (ellips-vorm vanaf de wortel), uv.x = straal 0..1 vanaf het midden, uv.y = hoek 0..1
function wingShape(b, bone, color, root, len, wid, ang, tilt, side, o = {}) {
  const R = 7, S = 26, pos = [], nor = [], uv = [], idx = [];
  const cx = len * 0.5;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
    const r = i / R, a = (j / S) * TAU;
    // druppel: breder aan de buitenkant
    const bulge = 1 + 0.25 * Math.cos(a);
    let x = cx + Math.cos(a) * cx * r, y = Math.sin(a) * wid * 0.5 * r * bulge;
    pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(r, j / S);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, c = a + S + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // naar buiten (side = -1 links, +1 rechts), omhoog onder hoek `ang`, licht naar achteren gekanteld
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, side < 0 ? PI : 0, side * ang, 'YXZ'));
  b.add(g, color, { ...o, b: bone, p: root, q, uvk: true, ao: 0 });
  g.dispose();
}

// ---------------------------------------------------------------------------
// RIG
// ---------------------------------------------------------------------------
// vaste botten (zelfde index voor elk wezen, zodat algemene acties overal werken)
const B = { root: 0, body: 1, head: 2, jaw: 3, eyeL: 4, eyeR: 5, armL: 6, handL: 7, armR: 8, handR: 9, legL: 10, footL: 11, legR: 12, footR: 13 };
const STD = ['root', 'body', 'head', 'jaw', 'eyeL', 'eyeR', 'armL', 'handL', 'armR', 'handR', 'legL', 'footL', 'legR', 'footR'];
const STD_PAR = ['', 'root', 'body', 'head', 'head', 'head', 'body', 'body', 'body', 'body', 'root', 'root', 'root', 'root'];
const NBS = 14;
const LIMBS = [[B.armL, B.handL], [B.armR, B.handR], [B.legL, B.footL], [B.legR, B.footR]];

// at: { naam: [x,y,z] } absolute bind-posities (meter); extra: [[naam, ouder, x,y,z], ...]
function rigLayout(at, extra = []) {
  const names = STD.slice(), par = STD_PAR.slice(), abs = [];
  for (const n of STD) abs.push(at[n] || [0, 0, 0]);
  for (const [n, p, x, y, z] of extra) { names.push(n); par.push(p); abs.push([x, y, z]); }
  const idx = {}; names.forEach((n, i) => (idx[n] = i));
  return { names, par: par.map((p) => (p ? idx[p] : -1)), abs, idx };
}

const _pa = new THREE.Vector3();
class Creature {
  constructor(kind, layout, geo, opts = {}) {
    this.kind = kind;
    this.L = layout;
    const nb = layout.names.length;
    this.nb = nb;
    this.root = new THREE.Group(); this.root.name = 'creature:' + kind; this.root.userData.creature = this;
    const bones = [];
    for (let i = 0; i < nb; i++) { const bn = new THREE.Bone(); bn.name = layout.names[i]; bones.push(bn); }
    for (let i = 0; i < nb; i++) {
      const bn = bones[i], p = layout.par[i], a = layout.abs[i];
      if (p < 0) bn.position.fromArray(a); else { bn.position.set(a[0] - layout.abs[p][0], a[1] - layout.abs[p][1], a[2] - layout.abs[p][2]); bones[p].add(bn); }
    }
    this.bones = bones;
    this.mesh = new THREE.SkinnedMesh(geo, creatureMaterial());
    this.mesh.add(bones[0]);
    this.mesh.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(bones);
    this.mesh.bind(this.skeleton);
    this.mesh.castShadow = true; this.mesh.receiveShadow = false;
    const bs = geo.boundingSphere;
    this.mesh.boundingSphere = new THREE.Sphere(bs.center.clone(), bs.radius * 1.5 + 0.1);
    this.root.add(this.mesh);
    // LOD (perf v34): verder dan ~5.5 m van de camera een vereenvoudigde geometrie (zelfde botten/skin, ~25% driehoeken)
    // en animatie op halve snelheid. Wissel in onBeforeRender (alleen de hoofdcamera), geldt vanaf de volgende frame.
    this._far = false; this._lodN = 0; this._lodAcc = 0; this._d2 = 0;
    if (opts.lod !== false) {
      const mesh = this.mesh;
      mesh.onBeforeRender = (r, sc, cam) => {
        if (!cam.isPerspectiveCamera) return;
        const a = mesh.matrixWorld.elements, b = cam.matrixWorld.elements;
        const fn = r.info.render.frame;
        if (fn !== _ff) { _ff = fn; _focusOK = true; if (U.uTime.value - _fxT < 0.6) _focus.copy(_fx); else _focus.set(b[12] - b[8] * 3.1, b[13] - b[9] * 3.1 + 0.25, b[14] - b[10] * 3.1); }
        const x = a[12] - b[12], y = a[13] - b[13], z = a[14] - b[14], d = x * x + y * y + z * z;
        this._d2 = d;
        const far = this._far ? d > CR_LOD_IN * CR_LOD_IN * CR_K * CR_K : d > CR_LOD_OUT * CR_LOD_OUT * CR_K * CR_K;
        if (far !== this._far) { this._far = far; mesh.geometry = far ? lodGeo(geo) : geo; }
      };
    }
    if (opts.wingGeo) {
      this.wings = new THREE.SkinnedMesh(opts.wingGeo, wingMaterial());
      this.wings.bind(this.skeleton, this.mesh.bindMatrix);
      this.wings.boundingSphere = this.mesh.boundingSphere;
      this.wings.renderOrder = 3;
      this.root.add(this.wings);
    }
    // rust-pose
    this.rest = new Float32Array(nb * 9);
    for (let i = 0; i < nb; i++) { const k = i * 9; this.rest[k] = bones[i].position.x; this.rest[k + 1] = bones[i].position.y; this.rest[k + 2] = bones[i].position.z; this.rest[k + 6] = this.rest[k + 7] = this.rest[k + 8] = 1; }
    this.O = new Float32Array(nb * 9); this.O2 = new Float32Array(nb * 9);
    this.limbLen = LIMBS.map(([a, e]) => { const A = layout.abs[a], E = layout.abs[e]; return Math.hypot(E[0] - A[0], E[1] - A[1], E[2] - A[2]) || 1; });
    // staat
    this.time = 0; this.u = 0; this.u2 = 0;
    this.action = opts.action || 'idle'; this.prev = null; this.blend = 1; this.aopts = {}; this.paopts = {};
    this.seated = false; this.ph = 0; this.bn = 0; this.bpm = 112; this.beatAge = 9;
    this.blinkT = 1; this.blink = 0; this.lookX = 0; this.lookY = 0; this.lookT = 0; this.headYaw = 0; this.headPitch = 0;
    this.seed = opts.seed ?? Math.random() * 1000;
    // per exemplaar: eigen tempo + startfase (niets loopt synchroon), fidgets, aandacht, beweging van de root
    this.rate = 0.9 + 0.2 * h1(this.seed + 1.7); this.time = h1(this.seed + 9.1) * 40; this.blinkT = 0.5 + h1(this.seed + 3.3) * 4;
    this.fid = -1; this.fidT = 2 + h1(this.seed + 5.5) * 6; this.fidU = 0; this.fidD = 2; this.fidDir = 1; this._dt = 0.016;
    this.at = 0; this.atT = 0; this._near = false; this.attn = opts.attn ?? 1;
    this._mi = false; this._px = 0; this._py = 0; this._pz = 0; this._pyaw = 0; this.mvF = 0; this.mvS = 0; this.mvY = 0; this.mvR = 0; this._sc = 1;
    this.gait = h1(this.seed) * 6; this.gw = 0; this._fl = 1;
    this.lz = 0; this.lx = 0; this.ly = 0; this.q = 0; this.qv = 0; this._qi = false;
    this.lh = new Float32Array(6); this._lhi = false;
    this.sp = opts.spec; this.acts = opts.acts || {};
    this.layers = opts.layers || null;   // extra per-wezen laag (vleugels, antennes)
    this.events = null;
    this._disposables = [geo]; if (opts.wingGeo) this._disposables.push(opts.wingGeo);
    this.fired = 0;
  }
  setAction(name, aopts) {
    if (name === this.action && !aopts) return this;
    if (name === 'sit') this.seated = true;
    else if (name === 'stand') { this.seated = false; name = 'idle'; }
    if (name !== this.action) { this.prev = this.action; this.paopts = this.aopts; this.u2 = this.u; this.blend = 0; this.u = 0; this.fired = 0; }
    else this.u = 0;
    this.action = name; this.aopts = aopts || {};
    if (this.aopts.dir && name === 'fly') { const d = this.aopts.dir; this.root.rotation.y = Math.atan2(d.x, d.z); }
    return this;
  }
  _pose(name, o, u, ao) {
    o.set(this.rest);
    const fn = this.acts[name] || ACTS[name] || ACTS.idle;
    this._ao = ao;
    fn(this, o, u, this.time);
  }
  update(dt, t, opts) {
    if (this._far && this._d2 > 256 && !(opts && opts.beat)) {   // > 16 m: om de frame (tel-pulsen gaan altijd door)
      this._lodAcc += dt;
      if ((++this._lodN & 1) === 1) return this;
      dt = this._lodAcc; this._lodAcc = 0;
    } else this._lodAcc = 0;
    dt = Math.min(dt, 0.1);
    this._dt = dt;
    this.time += dt * this.rate; this.u += dt; this.u2 += dt;
    this._track(dt);
    if (t == null) t = performance.now() / 1000;
    if (t > U.uTime.value || t < U.uTime.value - 5) U.uTime.value = t;
    if (opts) {
      if (opts.bpm) this.bpm = opts.bpm;
      if (opts.seated != null) this.seated = opts.seated;
    }
    // tel
    const spb = 60 / this.bpm;
    if (opts && opts.beatPhase != null) { const np = fr(opts.beatPhase); if (np < this.ph - 0.5) this.bn++; this.ph = np; }
    else {
      this.ph += dt / spb;
      if (opts && opts.beat) { if (this.ph > 0.5) this.bn++; this.ph = 0; }
      while (this.ph >= 1) { this.ph -= 1; this.bn++; }
    }
    // knipperen + rondkijken
    this.blinkT -= dt;
    if (this.blinkT < 0) { const r = fr(Math.sin(this.time * 12.9 + this.seed) * 43758); this.blinkT = r < 0.18 ? 0.26 : 1.6 + r * 4.2; this.blink = 0.16; }   // soms een dubbele knipper
    this.blink = Math.max(0, this.blink - dt);
    this.lookT -= dt;
    if (this.lookT < 0) { this.lookT = 0.8 + fr(Math.sin(this.time * 7.7 + this.seed * 3) * 9631) * 2.2; this.tlx = (fr(Math.sin(this.time * 3.3 + this.seed) * 4371) - 0.5) * 0.5; this.tly = (fr(Math.sin(this.time * 5.1 + this.seed) * 1733) - 0.5) * 0.25; }
    this.lookX = damp(this.lookX, this.tlx || 0, 18, dt); this.lookY = damp(this.lookY, this.tly || 0, 18, dt);
    // hoofd naar doel
    let ty = 0, tp = 0;
    const la = opts && opts.lookAt, auto = !la && _attn && _focusOK && this.attn > 0;
    if (la || auto) {
      _pa.copy(la || _focus); this.root.worldToLocal(_pa);
      const hy = this.L.abs[B.head][1] + 0.1, ang = Math.atan2(_pa.x, _pa.z), dh = Math.hypot(_pa.x, _pa.z);
      let w = 1;
      if (auto) {
        // dichtbij en vóór het wezen: opmerken (knipper + blik), een paar tellen volgen, dan weer even wegkijken
        const R = (this.variant === 'guard' ? 6.5 : 4.4) / this._sc, near = dh < R && dh > 0.25 / this._sc && Math.abs(ang) < 1.75 && Math.abs(_pa.y - hy) < 2.2 / this._sc;
        this.atT -= dt;
        if (near && !this._near) { this.at = 1; this.atT = 2.5 + h1(this.seed + this.time) * 3.5; if (this.blinkT > 0.3) this.blinkT = 0.12 + h1(this.seed) * 0.25; }
        else if (this.atT < 0) { this.at = this.at ? 0 : 1; this.atT = this.at ? 2.2 + h1(this.seed + this.time) * 4 : 1.6 + h1(this.seed - this.time) * 3.2; if (this.variant === 'guard' || this.action === 'talk') this.at = 1; }
        this._near = near;
        w = near ? this.at * (ATT[this.action] || 0) * this.attn : 0;
      }
      if (w > 0 && Math.abs(ang) < 2.2) {
        ty = clamp(ang, -1.05, 1.05) * w; tp = clamp(-Math.atan2(_pa.y - hy, dh) * 0.6, -0.4, 0.4) * w;
        // ogen gaan voor: ze springen naar het doel, het hoofd komt er rustig achteraan
        this.tlx = clamp((ty - this.headYaw) * 0.55, -0.45, 0.45); this.tly = clamp((tp - this.headPitch) * 0.5, -0.25, 0.25); this.lookT = 0.35;
      }
    }
    this.headYaw = damp(this.headYaw, ty, 4.2, dt); this.headPitch = damp(this.headPitch, tp, 4.2, dt);
    // poses
    this._pose(this.action, this.O, this.u, this.aopts);
    if (this.blend < 1 && this.prev) {
      this.blend = Math.min(1, this.blend + dt / 0.32);
      this._pose(this.prev, this.O2, this.u2, this.paopts);
      const w = this.blend * this.blend * (3 - 2 * this.blend), O = this.O, O2 = this.O2;
      for (let i = 0; i < O.length; i++) O[i] = O2[i] + (O[i] - O2[i]) * w;
    }
    this._finish(dt);
    this._apply();
    if (this.layers) this.layers(this, dt, opts);
    return this;
  }
  // beweging van de root in de wereld -> lokale snelheid (vooruit/opzij/omhoog, eenheden van het wezen) + draaisnelheid
  _track(dt) {
    const r = this.root; r.updateWorldMatrix(true, false);
    const e = r.matrixWorld.elements, sc2 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1, yaw = Math.atan2(e[8], e[10]);
    this._sc = Math.sqrt(sc2);
    if (this._mi && dt > 1e-4) {
      let dx = e[12] - this._px, dy = e[13] - this._py, dz = e[14] - this._pz, dyaw = yaw - this._pyaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      if (dx * dx + dy * dy + dz * dz > 2.2 * sc2) { dx = dy = dz = dyaw = 0; this._qi = false; }   // teleport
      const i = 1 / (dt * sc2), a = 1 - Math.exp(-10 * dt);
      this.mvF += ((dx * e[8] + dy * e[9] + dz * e[10]) * i - this.mvF) * a;
      this.mvS += ((dx * e[0] + dy * e[1] + dz * e[2]) * i - this.mvS) * a;
      this.mvY += ((dx * e[4] + dy * e[5] + dz * e[6]) * i - this.mvY) * a;
      this.mvR += (dyaw / dt - this.mvR) * a;
    }
    this._mi = true; this._px = e[12]; this._py = e[13]; this._pz = e[14]; this._pyaw = yaw;
  }
  _finish(dt) {
    const O = this.O, s = this.sp, k = s.k, A = s.AL, kb = B.body * 9, kh = B.head * 9, fl = this._fl;
    this._fl = 1;
    // actiewissel: kort inveren (anticipatie) i.p.v. alleen een kruisvervaging
    if (this.blend < 1) { const a = Math.sin(this.blend * PI); O[kb + 1] -= 0.018 * k * a; O[kb + 6] *= 1 + 0.035 * a; O[kb + 7] *= 1 - 0.045 * a; O[kb + 8] *= 1 + 0.035 * a; }
    // ---- beweegt de root? dan lopen de voeten mee (geen glijden), vliegers hellen mee
    const sp = Math.hypot(this.mvF, this.mvS);
    if (s.fly) {
      if (this.action !== 'fly') { O[kb + 3] += clamp(this.mvF * 0.45, -0.3, 0.75); O[kb + 5] += clamp(-this.mvS * 0.5 - this.mvR * 0.1, -0.5, 0.5); O[kh + 3] -= clamp(this.mvF * 0.3, -0.2, 0.5);
        const tr = clamp(this.mvF * 0.035, -0.02, 0.05); O[B.footL * 9 + 2] -= tr; O[B.footR * 9 + 2] -= tr * 1.3; O[B.footL * 9 + 1] += Math.abs(tr) * 0.4; }
    } else if (s.walk !== false) {
      this.gw = damp(this.gw, this.seated || this.action === 'auto' ? 0 : sst(0.1 * k, 0.45 * k, sp), 8, dt);
      const w = this.gw;
      if (w > 0.01) {
        this.gait += dt * TAU * clamp(sp / (0.52 * k), 1.3, 3.2);
        const g = this.gait, dz = this.mvF / (sp + 1e-4), dx = this.mvS / (sp + 1e-4), st = 0.11 * k * clamp(sp / (0.7 * k), 0.5, 1.3) * w;
        for (let i = 0; i < 2; i++) {
          const f = (i ? B.footR : B.footL) * 9, hd = (i ? B.handL : B.handR) * 9, sn = Math.sin(g + i * PI), cs = Math.cos(g + i * PI);
          O[f] += dx * sn * st; O[f + 2] += dz * sn * st; O[f + 1] += Math.max(0, cs) * 0.075 * k * w; O[f + 3] += (cs > 0 ? 0.5 * cs : 0.25 * cs) * w * dz;
          O[hd + 2] += sn * 0.07 * k * w * dz * fl; O[hd + 1] += Math.abs(sn) * 0.012 * k * w;
        }
        const sn = Math.sin(g);
        O[kb + 1] += (Math.abs(Math.cos(g)) * 0.024 - 0.012) * k * w; O[kb + 5] += sn * 0.05 * w; O[kb + 4] += sn * 0.07 * w * dz; O[kb + 3] += 0.1 * w * dz; O[kb] += sn * 0.012 * k * w;
        O[kh + 5] -= sn * 0.035 * w;
      }
    }
    // ---- omhoog/omlaag en draaien van de root (paal, sprongetjes, hupjes): rek, sleep en middelpuntvliedend
    {
      const vy = clamp(this.mvY / k, -3, 3), yr = clamp(this.mvR, -7, 7), st = vy * 0.035, ay = Math.abs(yr);
      O[kb + 7] *= 1 + st; O[kb + 6] *= 1 - st * 0.5; O[kb + 8] *= 1 - st * 0.5;
      O[B.handL * 9 + 1] -= vy * 0.02 * k * fl; O[B.handR * 9 + 1] -= vy * 0.02 * k * fl;
      O[B.footL * 9 + 1] -= clamp(vy, -1, 2) * 0.012 * k; O[B.footR * 9 + 1] -= clamp(vy, -1, 2) * 0.012 * k;
      O[B.handL * 9] -= ay * 0.012 * k * fl; O[B.handR * 9] += ay * 0.012 * k * fl;
      O[kh + 4] -= yr * 0.045; O[kh + 5] += yr * 0.02;
    }
    // ---- doorwerking: hoofd en handen slepen een fractie na op het lijf (overlap), handen draaien met hun baan mee
    {
      const brz = O[kb + 5], brx = O[kb + 3], by = O[kb + 1], lh = this.lh, a = 1 - Math.exp(-9 * dt), ah = 1 - Math.exp(-16 * dt);
      if (!this._lhi) { this.lz = brz; this.lx = brx; this.ly = by; for (let i = 0; i < 2; i++) { const h = (i ? B.handR : B.handL) * 9; lh[i * 3] = O[h]; lh[i * 3 + 1] = O[h + 1]; lh[i * 3 + 2] = O[h + 2]; } this._lhi = true; }
      this.lz += (brz - this.lz) * a; this.lx += (brx - this.lx) * a; this.ly += (by - this.ly) * a;
      O[kh + 5] += clamp((this.lz - brz) * 0.75, -0.3, 0.3); O[kh + 3] += clamp((this.lx - brx) * 0.6 + (by - this.ly) / k * -2.2, -0.3, 0.3);
      for (let i = 0; i < 2; i++) {
        const h = (i ? B.handR : B.handL) * 9, j = i * 3;
        lh[j] += (O[h] - lh[j]) * ah; lh[j + 1] += (O[h + 1] - lh[j + 1]) * ah; lh[j + 2] += (O[h + 2] - lh[j + 2]) * ah;
        const dx = lh[j] - O[h], dy = lh[j + 1] - O[h + 1], dz = lh[j + 2] - O[h + 2], g = fl / A;
        O[h + 5] += clamp(-dx * g * 1.6, -0.6, 0.6); O[h + 3] += clamp((dy - dz) * g * 1.3, -0.6, 0.6);
        O[h] += dx * 0.22 * fl; O[h + 1] += dy * 0.22 * fl; O[h + 2] += dz * 0.22 * fl;
      }
    }
    // ---- buik-veer: het lijf deint na op stuiters, landingen en stappen
    {
      const drive = O[kb + 1] + O[1] + this._py / this._sc;
      if (!this._qi) { this.q = drive; this.qv = 0; this._qi = true; }
      const n = dt > 0.022 ? (dt > 0.045 ? 4 : 2) : 1, h = dt / n;
      for (let i = 0; i < n; i++) { this.qv += ((drive - this.q) * 260 - this.qv * 15) * h; this.q += this.qv * h; }
      const j = clamp((this.q - drive) / k, -0.09, 0.09) * (s.jig ?? 1);
      O[kb + 7] *= 1 + j * 1.1; O[kb + 6] *= 1 - j * 0.7; O[kb + 8] *= 1 - j * 0.7;
      if (s.sacI != null) { const q = s.sacI * 9, a = Math.abs(j) * 2.5; O[q + 6] *= 1 + a; O[q + 7] *= 1 + a; O[q + 8] *= 1 + a; }
    }
    // gemeenschappelijke laag: knipperen, oogbeweging, hoofd-doel
    const bl = this.blink > 0 ? Math.sin((this.blink / 0.16) * PI) : 0;
    for (let ei = 4; ei <= 5; ei++) {
      const q = ei * 9;
      O[q + 7] *= Math.max(0.08, 1 - bl * 0.92) * (this._eyeOpen ?? 1);
      O[q + 4] += this.lookX * (s.eyeRot ?? 1); O[q + 3] += this.lookY * (s.eyeRot ?? 1);
    }
    this._eyeOpen = 1;
    O[kh + 4] += this.headYaw * 0.82; O[kh + 3] += this.headPitch; O[kb + 4] += this.headYaw * 0.18;
    // benen volgen de lijf-verschuiving (rubber: heup-bovenkant blijft in het lijf)
    const by = O[kb + 1] - this.rest[kb + 1], bx = O[kb] - this.rest[kb], bz = O[kb + 2] - this.rest[kb + 2];
    for (let l = B.legL; l <= B.legR; l += 2) { O[l * 9] += bx; O[l * 9 + 1] += by * 0.8; O[l * 9 + 2] += bz; }
  }
  _apply() {
    const O = this.O, bones = this.bones;
    for (let i = 0; i < this.nb; i++) {
      const k = i * 9, bn = bones[i];
      bn.position.set(O[k], O[k + 1], O[k + 2]);
      bn.rotation.set(O[k + 3], O[k + 4], O[k + 5]);
      bn.scale.set(O[k + 6], O[k + 7], O[k + 8]);
    }
    for (let li = 0; li < 4; li++) {
      const a = LIMBS[li][0], e = LIMBS[li][1], ka = a * 9, ke = e * 9;
      _v.set(O[ke] - O[ka], O[ke + 1] - O[ka + 1], O[ke + 2] - O[ka + 2]);
      const len = _v.length();
      if (len < 1e-5) continue;
      _v.multiplyScalar(1 / len);
      bones[a].quaternion.setFromUnitVectors(_DOWN, _v);
      const sy = len / this.limbLen[li], sx = clamp(1 / Math.sqrt(sy), 0.72, 1.25);
      bones[a].scale.set(sx * O[ka + 6], sy, sx * O[ka + 8]);
    }
  }
  // wereldpositie van een bot (bv. 'handR', 'mouth' = kaak)
  getAnchor(name, out) {
    const i = this.L.idx[name === 'mouth' ? 'jaw' : name];
    this.root.updateWorldMatrix(true, true);
    return (out || new THREE.Vector3()).setFromMatrixPosition(this.bones[i ?? 0].matrixWorld);
  }
  fire(name, aopts) { const f = aopts && aopts['on' + name[0].toUpperCase() + name.slice(1)]; if (f) f(this); if (this.onEvent) this.onEvent(name, this); }
  dispose() {
    this.root.parent?.remove(this.root);
    for (const d of this._disposables) { d.dispose?.(); if (d.isBufferGeometry && d.userData.lo && d.userData.lo !== d) d.userData.lo.dispose(); }
    this.skeleton.dispose();
    if (this._spark) { this._spark.users--; if (this._spark.users <= 0) { this._spark.scene.remove(this._spark.pts); this._spark.geo.dispose(); _sparkSys.delete(this._spark.scene); } this._spark = null; }
    if (this.light) this.light.dispose?.();
  }
}

// ---------------------------------------------------------------------------
// POSE-HULPJES (geen allocaties)
// ---------------------------------------------------------------------------
function P(o, i, x, y, z) { const k = i * 9; o[k] += x; o[k + 1] += y; o[k + 2] += z; }
function R(o, i, x, y, z) { const k = i * 9; o[k + 3] += x; o[k + 4] += y; o[k + 5] += z; }
function S(o, i, x, y, z) { const k = i * 9; o[k + 6] *= x; o[k + 7] *= y; o[k + 8] *= z; }
// hand/voet absoluut (lijf- resp. root-ruimte), x = "naar buiten" (gespiegeld per kant)
function H(o, c, side, x, y, z) { const i = side < 0 ? B.handL : B.handR, k = i * 9; o[k] = side * x; o[k + 1] = y; o[k + 2] = z; }
function HR(o, c, side, rx, ry, rz) { const i = side < 0 ? B.handL : B.handR, k = i * 9; o[k + 3] = rx; o[k + 4] = side * ry; o[k + 5] = side * rz; }
function F(o, c, side, x, y, z) { const i = side < 0 ? B.footL : B.footR, k = i * 9; o[k] = side * x; o[k + 1] = y; o[k + 2] = z; }
// hand in root-ruimte (bv. drumstel, draaitafel) -> lijf-ruimte (lijf-rotatie genegeerd, houd die klein)
function Hroot(o, c, side, x, y, z) { const kb = B.body * 9; const i = side < 0 ? B.handL : B.handR, k = i * 9; o[k] = x - o[kb] - o[0]; o[k + 1] = y - o[kb + 1] - o[1]; o[k + 2] = z - o[kb + 2] - o[2]; }
function mouth(o, c, a) {   // a = 0..1
  const k = B.jaw * 9;
  if (c.sp.mouth === 'jaw') { o[k + 3] += a * (c.sp.jawMax ?? 0.45); o[k + 1] -= a * 0.012; if (c.sp.sacI != null) { const q = c.sp.sacI * 9, e = 1 + a * 0.45; o[q + 6] *= e; o[q + 7] *= e; o[q + 8] *= e; } }
  else { o[k + 7] *= 1 + a * (c.sp.mouthOpen ?? 2.2); o[k + 6] *= 1 - a * 0.15; }
}
function talkMouth(t, s) { return clamp(0.5 + 0.5 * Math.sin(t * 13 + s) * Math.sin(t * 3.7 + s * 2) + 0.15 * Math.sin(t * 23), 0, 1); }

// rust-lijnen (afgeleid van de bind-pose)
function spec(c) { return c.sp; }
function handRest(o, c, side, out = 0.12, fwd = 0.08, up = 0) {
  const s = c.sp, A = s.AL;
  H(o, c, side, s.S[0] + A * out, s.S[1] - A * (0.98 - up), s.S[2] + A * fwd);
}
function legsSit(o, c) {
  const s = c.sp;
  P(o, B.root, 0, -s.butt, 0);
  P(o, B.body, 0, 0, -s.k * 0.02); R(o, B.body, -0.08, 0, 0);
  for (const sd of SIDES) F(o, c, sd, s.hip[0] * 1.1, s.hip[1] - s.LL * 0.55, s.hip[2] + s.LL * 0.95 + s.k * 0.05);
  // voeten bungelen
  const t = c.time;
  P(o, B.footL, 0, 0.012 * s.k * Math.sin(t * 2.1 + c.seed), 0.01 * s.k * Math.sin(t * 2.1 + c.seed));
  P(o, B.footR, 0, 0.012 * s.k * Math.sin(t * 2.3 + c.seed + 2), 0.01 * s.k * Math.sin(t * 2.3 + c.seed + 2));
  R(o, B.footL, -0.5, 0, 0); R(o, B.footR, -0.5, 0, 0);
}
function lower(o, c) { if (c.seated) legsSit(o, c); }
function breathe(o, c, t, amt = 1) {
  const b = Math.sin(t * 1.7 + c.seed) * 0.022 * amt;
  S(o, B.body, 1 + b * 0.6, 1 + b, 1 + b * 0.6);
  P(o, B.head, 0, b * c.sp.k * 0.25, 0);
}

// zachte overgang naar een hand-doel (gewicht w) — voor fidgets en lagen bovenop een basis-pose
function lH(o, c, side, x, y, z, w) { const k = (side < 0 ? B.handL : B.handR) * 9; o[k] += (side * x - o[k]) * w; o[k + 1] += (y - o[k + 1]) * w; o[k + 2] += (z - o[k + 2]) * w; }
function lHR(o, c, side, rx, ry, rz, w) { const k = (side < 0 ? B.handL : B.handR) * 9; o[k + 3] += (rx - o[k + 3]) * w; o[k + 4] += (side * ry - o[k + 4]) * w; o[k + 5] += (side * rz - o[k + 5]) * w; }
const headY = (c) => c.rest[B.head * 9 + 1];
function seatedHands(o, c, t) {
  const s = c.sp, A = s.AL;
  for (const sd of SIDES) { H(o, c, sd, s.S[0] * 0.75, s.S[1] - A * 0.95 + 0.006 * s.k * Math.sin(t * 1.7 + sd + c.seed), s.S[2] + A * 0.65); HR(o, c, sd, -0.5, 0, 0.15); }
  if (c.cards) { H(o, c, -1, s.S[0] * 0.5, s.S[1] - A * 0.4, s.S[2] + A * 0.75); HR(o, c, -1, -1.3, 0.4, 0.15); }
}
// gewichtsverplaatsing met rust-plateaus (van been naar been), -1..1
function weight(c, o, t, amt = 1) {
  if (c.seated) return 0;
  const ws = Math.sin(t * 0.43 + c.seed * 1.3), sh = Math.sign(ws) * sst(0.25, 0.9, Math.abs(ws)) * amt, k = c.sp.k, a = Math.abs(sh);
  P(o, B.body, sh * 0.02 * k, -a * 0.007 * k, 0); R(o, B.body, 0, 0, -sh * 0.04); R(o, B.head, 0, 0, sh * 0.035);
  const f = sh > 0 ? B.footL : B.footR;   // onbelast been: hiel los, knie iets naar binnen
  P(o, f, (sh > 0 ? 1 : -1) * 0.012 * k * a, 0.008 * k * a, 0.01 * k * a); R(o, f, 0.18 * a, 0, 0);
  return sh;
}
// FIDGETS: om de paar tellen een klein eigen gebaar (per exemplaar ander moment, andere keuze)
const FID_STAND = [0, 1, 2, 3, 5, 1, 4], FID_SIT = [0, 1, 2, 5, 1], FID_GUARD = [1, 6, 7, 8, 9, 1, 6], FID_SUIT = [10, 1, 10, 8], FID_DUR = [2.4, 2.6, 2.8, 2.6, 3.4, 2.2, 3.0, 2.0, 2.2, 3.0, 3.2];
function fidget(c, o, t, list) {
  const dt = c._dt;
  if (c.fid < 0) {
    c.fidT -= dt;
    if (c.fidT <= 0) { const r = h1(c.seed + t * 3.7); c.fid = list[(r * list.length) | 0]; c.fidU = 0; c.fidD = FID_DUR[c.fid] * (0.85 + 0.3 * h1(r * 77)); c.fidDir = h1(r * 31) < 0.5 ? -1 : 1; }
    return;
  }
  c.fidU += dt; const x = c.fidU / c.fidD;
  if (x >= 1) { c.fid = -1; c.fidT = 2.5 + 6.5 * h1(c.seed + t); return; }
  const w = env(x, 0.22, 0.8), s = c.sp, k = s.k, A = s.AL, hy = headY(c), d = c.fidDir, fu = c.fidU;
  switch (c.fid) {
    case 0: {   // buik krabben
      lH(o, c, 1, s.S[0] * 0.3 + 0.012 * k * Math.sin(fu * 13), s.S[1] - A * 0.75 + 0.012 * k * Math.cos(fu * 13), s.fz + 0.03 * k, w); lHR(o, c, 1, -1.3, 0, -1.0, w);
      R(o, B.head, 0.12 * w, 0.1 * w, 0); c.tly = 0.15; break; }
    case 1: {   // over de schouder kijken (ogen eerst)
      const e = env(x, 0.3, 0.7); R(o, B.head, 0, d * 0.8 * e, d * 0.05 * e); R(o, B.body, 0, d * 0.16 * e, 0); c.tlx = d * 0.4; c.lookT = 0.2; break; }
    case 2: {   // uitrekken + gapen
      for (const sd of SIDES) { lH(o, c, sd, s.S[0] + A * 0.65, s.S[1] + A * (0.85 + 0.1 * Math.sin(fu * 2 + sd)), s.S[2] - 0.03 * k, w); lHR(o, c, sd, 0, 0, PI * 0.9, w); }
      R(o, B.body, -0.13 * w, 0, 0); S(o, B.body, 1 - 0.03 * w, 1 + 0.05 * w, 1 - 0.03 * w); R(o, B.head, -0.28 * w, 0, 0.06 * w);
      mouth(o, c, 0.85 * env(x, 0.3, 0.65)); c._eyeOpen = 1 - 0.9 * w; break; }
    case 3: {   // handen in de zij, voet tikt
      for (const sd of SIDES) { lH(o, c, sd, s.S[0] * 0.98, s.S[1] - A * 0.62, s.S[2] + 0.03 * k, w); lHR(o, c, sd, -0.3, 0, -0.9, w); }
      const tp = Math.max(0, Math.sin(fu * 11)) * w; R(o, d > 0 ? B.footR : B.footL, -0.4 * tp, 0, 0); P(o, d > 0 ? B.footR : B.footL, 0, 0.012 * k * tp, 0.02 * k * w);
      R(o, B.head, 0.08 * w, -d * 0.3 * w, 0); break; }
    case 4: {   // op de tenen wippen
      const b = Math.max(0, Math.sin(fu * 5.5)) * w; P(o, B.body, 0, 0.03 * k * b, 0); R(o, B.footL, 0.3 * b, 0, 0); R(o, B.footR, 0.3 * b, 0, 0);
      for (const sd of SIDES) { lH(o, c, sd, s.S[0] * 0.5, s.S[1] - A * 0.9, s.S[2] - A * 0.45, w); } R(o, B.body, -0.06 * w, 0, 0); break; }
    case 5: {   // hoofd krabben
      lH(o, c, -1, s.S[0] * 0.55 + 0.01 * k * Math.sin(fu * 15), hy + 0.27 * k, 0.04 * k + 0.01 * k * Math.cos(fu * 15), w); lHR(o, c, -1, -0.4, 0, PI * 0.8, w);
      R(o, B.head, 0.06 * w, 0, -0.14 * w); c.tly = -0.15; c._eyeOpen = 1 - 0.3 * w; break; }
    case 6: {   // (guard) vinger aan het oortje, mompelt iets
      lH(o, c, -1, s.S[0] * 1.12, hy + 0.15 * k, 0.03 * k, w); lHR(o, c, -1, -0.2, 0, PI * 0.75, w);
      R(o, B.head, 0.12 * w, -0.25 * w, -0.1 * w); mouth(o, c, talkMouth(t, c.seed) * 0.35 * env(x, 0.35, 0.75)); c.tlx = -0.3; c.lookT = 0.2; break; }
    case 7: {   // (guard) zonnebril rechtzetten
      lH(o, c, 1, s.S[0] * 0.75, hy + 0.27 * k, s.fz + 0.03 * k, w); lHR(o, c, 1, -0.6, 0.3, PI * 0.75, w);
      R(o, B.head, 0.12 * env(x, 0.3, 0.5) - 0.1 * env(x, 0.55, 0.8), 0, 0); break; }
    case 8: {   // nek losdraaien, schouders ophalen
      R(o, B.head, 0.1 * w * Math.cos(x * TAU), 0, 0.38 * w * Math.sin(x * TAU)); P(o, B.armL, 0, 0.03 * k * env(x, 0.5, 0.8), 0); P(o, B.armR, 0, 0.03 * k * env(x, 0.5, 0.8), 0); break; }
    case 9: {   // (guard) op de hakken wiegen
      const r = Math.sin(fu * 2.6) * w; R(o, B.body, -0.05 * r, 0, 0); P(o, B.body, 0, 0.012 * k * Math.abs(r), 0.012 * k * r); R(o, B.footL, 0.14 * r, 0, 0); R(o, B.footR, 0.14 * r, 0, 0); break; }
    case 10: {  // (Kwak) slokje uit het lelieglas
      const e = env(x, 0.3, 0.72); lH(o, c, -1, s.S[0] * 0.3, hy + 0.1 * k, s.fz + 0.1 * k, e); lHR(o, c, -1, -1.3 - 0.5 * env(x, 0.42, 0.62), 0, 0.25, e);
      R(o, B.head, -0.2 * env(x, 0.42, 0.62), 0, 0); c._eyeOpen = 1 - 0.6 * e; break; }
  }
}

// ---------------------------------------------------------------------------
// ALGEMENE ACTIES (alle tweevoeters)
// ---------------------------------------------------------------------------
const ACTS = {
  idle(c, o, u, t) {
    const s = c.sp, k = s.k;
    lower(o, c); breathe(o, c, t);
    const sh = weight(c, o, t);
    R(o, B.head, nz(t * 0.5, c.seed) * 0.05, nz(t * 0.35, c.seed + 3) * 0.12, Math.sin(t * 0.6 + c.seed) * 0.04);
    if (c.seated) seatedHands(o, c, t);
    else for (const sd of SIDES) { handRest(o, c, sd, 0.14 + 0.03 * Math.sin(t * 1.7 + c.seed + sd), 0.08 - sh * sd * 0.1); P(o, sd < 0 ? B.handL : B.handR, 0, Math.sin(t * 1.7 + c.seed + sd * 0.4) * 0.008 * k, 0); }
    if (c.variant !== 'suit') fidget(c, o, t, c.seated ? FID_SIT : FID_STAND);
  },
  walk(c, o, u, t) { ACTS.idle(c, o, u, t); },
  talk(c, o, u, t) {
    // zinnen met pauzes; elk zinnetje een ander gebaar; hoofd knikt op de klemtoon
    const s = c.sp, A = s.AL, k = s.k, PL = 2.7, pi = Math.floor(t / PL + c.seed), px = fr(t / PL + c.seed);
    const sp = env(px, 0.08, 0.8), g = (pi + ((c.seed * 7) | 0)) % 3, em = Math.max(0, Math.sin(t * 6.3 + c.seed)) * sp, hy = headY(c);
    lower(o, c); breathe(o, c, t, 0.6); weight(c, o, t, 0.5);
    mouth(o, c, talkMouth(t, c.seed) * 0.8 * sp + 0.04);
    R(o, B.head, 0.09 * em - 0.03 + 0.05 * (1 - sp), Math.sin(t * 0.9 + c.seed) * 0.12, ((pi & 1) ? 0.08 : -0.06) * sp);
    R(o, B.body, 0.05 * sp, Math.sin(t * 0.9 + c.seed) * 0.06, 0); P(o, B.body, 0, 0.006 * k * em, 0);
    if (c.seated) seatedHands(o, c, t); else { handRest(o, c, -1, 0.16, 0.1); handRest(o, c, 1, 0.16, 0.1); }
    const w = env(px, 0.12, 0.86);
    if (g === 0) {          // open hand, slaat de maat van de zin
      lH(o, c, 1, s.S[0] + A * 0.2, s.S[1] - A * (0.4 - 0.16 * em), s.S[2] + A * 0.65, w); lHR(o, c, 1, -1.0 + 0.3 * em, 0.3, 0.5, w);
    } else if (g === 1) {   // allebei de handen: "tja!"
      for (const sd of SIDES) { lH(o, c, sd, s.S[0] + A * (0.45 + 0.1 * em), s.S[1] - A * 0.35, s.S[2] + A * 0.5, w); lHR(o, c, sd, -1.3, 0.2, 0.9, w); }
      P(o, B.armL, 0, 0.02 * k * w, 0); P(o, B.armR, 0, 0.02 * k * w, 0);
    } else {                // wijsvinger omhoog, tikt mee
      lH(o, c, -1, s.S[0] + A * 0.1, Math.min(hy + 0.1 * k, s.S[1] + A * 0.5) + 0.02 * k * em, s.S[2] + A * 0.55, w); lHR(o, c, -1, -0.3, 0, PI * 0.9, w);
      if (!c.seated) { lH(o, c, 1, s.S[0] * 0.95, s.S[1] - A * 0.62, s.S[2] + 0.03 * k, w); lHR(o, c, 1, -0.3, 0, -0.9, w); }
    }
  },
  wave(c, o, u, t) {
    // aanloop (hand zakt even), uithaal omhoog met doorschieten, pols zwaait na op de onderarm
    const s = c.sp, A = s.AL, k = s.k, wv = Math.sin(t * 8.2), wl = Math.sin(t * 8.2 - 1.0);
    lower(o, c); breathe(o, c, t, 0.5); weight(c, o, t, 0.4);
    const ant = env(u / 0.22, 0.4, 0.6), up = sst(0.14, 0.42, u), over = Math.sin(sst(0.3, 0.75, u) * PI) * 0.12;
    if (c.seated) H(o, c, -1, s.S[0] * 0.75, s.S[1] - A * 0.95, s.S[2] + A * 0.65); else handRest(o, c, -1, 0.2, 0.1);
    handRest(o, c, 1, 0.14, 0.08);
    lH(o, c, 1, s.S[0] + A * (0.34 + 0.15 * wv * up), s.S[1] + A * (0.95 + over) - ant * A * 0.2 * (1 - up), s.S[2] + A * 0.15, Math.max(up, ant * 0.4));
    lHR(o, c, 1, 0, 0, PI - 0.6 * wl, up);
    R(o, B.body, 0, 0.1 * up, (-0.08 - 0.03 * wv) * up); R(o, B.head, -0.06 * up, 0.1 * up, (0.12 + 0.03 * wl) * up);
    if (!c.seated) P(o, B.body, 0, (Math.abs(Math.sin(t * 4.1)) * 0.012 - 0.02 * ant) * k, 0);
    mouth(o, c, (0.35 + 0.15 * Math.sin(t * 5)) * up); c._eyeOpen = 1 - 0.25 * up;
  },
  clap(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k;
    lower(o, c); breathe(o, c, t, 0.4);
    const ph = fr(t * 2.5), open = Math.pow(Math.sin(ph * PI), 0.7), d = 0.03 * k + A * 0.46 * open, hitc = hit(ph, 9);
    for (const sd of SIDES) { H(o, c, sd, d, s.S[1] - A * (0.28 - 0.06 * open * sd), s.S[2] + A * 0.75); HR(o, c, sd, -1.2, -0.3, -1.45 + 0.25 * open); S(o, sd < 0 ? B.handL : B.handR, 1 - 0.25 * hitc, 1 + 0.15 * hitc, 1 + 0.15 * hitc); }
    P(o, B.body, 0, (-hitc * 0.014 + (c.seated ? 0 : Math.abs(Math.sin(ph * PI)) * 0.012)) * k, 0);
    R(o, B.head, -0.08 + hitc * 0.08, 0, Math.sin(t * 1.25) * 0.09); R(o, B.body, 0, Math.sin(t * 1.25) * 0.08, 0);
    mouth(o, c, 0.55); c._eyeOpen = 0.55;
  },
  cheer(c, o, u, t) {
    // inveren -> sprong met rek -> landing met squash; armen komen na het lijf
    const s = c.sp, A = s.AL, k = s.k, cy = fr(t * 1.15), cyA = fr(t * 1.15 - 0.09);
    lower(o, c);
    const cr = env(cy / 0.3, 0.3, 0.75), air = cy > 0.26 && cy < 0.74 ? Math.sin((cy - 0.26) / 0.48 * PI) : 0, land = cy >= 0.74 ? hit((cy - 0.74) / 0.26, 5) : 0;
    const airA = cyA > 0.26 && cyA < 0.74 ? Math.sin((cyA - 0.26) / 0.48 * PI) : 0;
    const sq = cr * 0.1 + land * 0.12 - air * 0.07;
    if (!c.seated) { P(o, B.root, 0, air * 0.13 * k, 0); for (const sd of SIDES) { P(o, sd < 0 ? B.footL : B.footR, sd * 0.015 * k * air, air * 0.035 * k, 0); R(o, sd < 0 ? B.footL : B.footR, 0.5 * air, 0, 0); } }
    P(o, B.body, 0, -sq * 0.3 * k * (c.seated ? 0.4 : 1), 0); S(o, B.body, 1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    const upA = 0.35 + 0.65 * Math.max(airA, 1 - cr);
    for (const sd of SIDES) { H(o, c, sd, s.S[0] + A * (0.42 + 0.1 * Math.sin(t * 7 + sd)), s.S[1] + A * (0.95 * upA - 0.25), s.S[2] + A * 0.05); HR(o, c, sd, 0, 0, PI * (0.55 + 0.4 * upA) + 0.3 * Math.sin(t * 9 + sd)); }
    R(o, B.head, -0.22 + cr * 0.25, 0, Math.sin(t * 4) * 0.08); mouth(o, c, 0.6 + 0.35 * air); c._eyeOpen = 0.3 + 0.5 * cr;
  },
  // biljetten/confetti gooien: uithalen achter het hoofd, werpen, doorzwaaien (event 'throw' op het loslaat-moment)
  throw(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, cy = fr(u / 1.5), hy = headY(c);
    lower(o, c); breathe(o, c, t, 0.4); weight(c, o, t, 0.3);
    const wind = env(cy / 0.42, 0.5, 0.85), rel = sst(0.36, 0.5, cy) * (1 - sst(0.72, 1, cy));
    if (c.seated) H(o, c, -1, s.S[0] * 0.75, s.S[1] - A * 0.95, s.S[2] + A * 0.65); else handRest(o, c, -1, 0.25, 0.2);
    handRest(o, c, 1, 0.14, 0.1);
    lH(o, c, 1, s.S[0] + A * 0.3, hy + 0.2 * k, -A * 0.5, wind); lHR(o, c, 1, 0.8, 0, PI * 0.7, wind);
    lH(o, c, 1, s.S[0] * 0.5, s.S[1] + A * 0.15, s.S[2] + A * 1.35, rel); lHR(o, c, 1, -1.5, 0, 0.3, rel);
    R(o, B.body, -0.14 * wind + 0.2 * rel, -0.25 * wind + 0.2 * rel, 0); R(o, B.head, -0.1 * wind + 0.05 * rel, 0.15 * wind, 0);
    P(o, B.body, 0, -0.012 * k * wind, 0.03 * k * rel); mouth(o, c, 0.3 + 0.5 * rel); c._eyeOpen = 0.7;
    const n = (u / 1.5) | 0; if (cy > 0.42 && c.fired !== n + 1) { c.fired = n + 1; c.fire('throw', c._ao); }
  },
  dance(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, ph = c.ph, bn = c.bn, side = (bn & 1) ? 1 : -1, si = (c.seed * 3.7) | 0;
    const move = ((bn >> 3) + si) % 5, x = bn + ph, xl = x - 0.14;   // xl: armen lopen een fractie achter (overlap)
    const h = hit(ph, 6), h2 = hit(fr(ph + 0.5), 7) * 0.45, sw = Math.sin(x * PI), swl = Math.sin(xl * PI), sw2 = Math.sin(x * PI * 0.5 + si);
    lower(o, c);
    P(o, B.body, sw * 0.022 * k, (-(h + h2) * 0.03 + 0.016) * k, Math.cos(x * PI) * 0.012 * k);
    S(o, B.body, 1 + (h + h2) * 0.04, 1 - (h + h2) * 0.05, 1 + (h + h2) * 0.04);
    R(o, B.body, 0.03, sw * 0.16 + sw2 * 0.12, sw * 0.13);
    R(o, B.head, 0.15 * h - 0.04, -sw * 0.08, -swl * 0.14);
    mouth(o, c, 0.4 + 0.2 * h);
    if (!c.seated) {
      const lift = Math.sin(ph * PI) * 0.055 * k;   // om de tel een voet: optillen, tik opzij, terug
      F(o, c, side, s.hip[0] * (1.15 + 0.35 * Math.sin(ph * PI)), s.footY + lift, s.hip[2] + 0.02 * k);
      F(o, c, -side, s.hip[0] * 1.15, s.footY, s.hip[2]);
      R(o, side < 0 ? B.footL : B.footR, -0.45 * Math.sin(ph * PI), 0, 0);
    }
    const hl = hit(fr(ph - 0.1), 5);
    if (move === 0) {            // pompen
      for (const sd of SIDES) {
        const up = sd === side ? 1 - hl * 0.5 : 0.3 + 0.2 * hl;
        H(o, c, sd, s.S[0] + A * 0.35, s.S[1] + A * (up * 0.75 - 0.25), s.S[2] + A * 0.25); HR(o, c, sd, 0, 0, PI * up);
      }
    } else if (move === 1) {     // disco: wijzen omhoog / omlaag
      const p = (bn & 2) ? 1 : -1, hi = side * p > 0;
      H(o, c, side, s.S[0] + A * 0.7, s.S[1] + A * (hi ? 0.85 - 0.12 * hl : -0.25), s.S[2] + A * 0.2); HR(o, c, side, 0, 0, hi ? PI * 0.85 : 0.6);
      H(o, c, -side, s.S[0] * 0.95, s.S[1] - A * 0.62, s.S[2] + 0.03 * k); HR(o, c, -side, -0.3, 0, -0.9);
      R(o, B.body, 0, 0, side * 0.1); P(o, B.body, -side * 0.02 * k, 0, 0);
    } else if (move === 2) {     // boven het hoofd klappen
      const d = 0.03 * k + A * 0.4 * Math.pow(Math.abs(Math.sin(ph * PI)), 0.8);
      for (const sd of SIDES) { H(o, c, sd, d, s.S[1] + A * 0.95, s.S[2] + A * 0.15); HR(o, c, sd, 0, -0.2, PI - 0.4); }
    } else if (move === 3) {     // twist: schouders tegen de heupen in, ellebogen zwaaien
      R(o, B.body, 0, -sw * 0.45, 0); R(o, B.head, 0, sw * 0.3, 0);
      for (const sd of SIDES) { H(o, c, sd, s.S[0] * 0.95 + A * 0.1, s.S[1] - A * 0.45, s.S[2] + A * (0.35 + 0.4 * swl * sd)); HR(o, c, sd, -1.2, 0, 0.3); }
      if (!c.seated) { R(o, B.footL, 0, sw * 0.5, 0); R(o, B.footR, 0, sw * 0.5, 0); }
    } else {                     // armen boven het hoofd heen en weer
      for (const sd of SIDES) { H(o, c, sd, sd * (sd * s.S[0] * 0.8 + swl * A * 0.55), s.S[1] + A * (0.95 - 0.1 * Math.abs(swl)), s.S[2] + A * 0.05); HR(o, c, sd, 0, 0, PI + sd * swl * 0.4); }
      R(o, B.body, 0, 0, sw * 0.08);
    }
    c._eyeOpen = 0.7; c._fl = 0.7;
  },
  sit(c, o, u, t) { c.seated = true; (c.acts.idle || ACTS.idle)(c, o, u, t); },
  sleep(c, o, u, t) {
    const s = c.sp, A = s.AL, br = Math.sin(t * 0.9 + c.seed);
    lower(o, c); S(o, B.body, 1 + br * 0.02, 1 + br * 0.035, 1 + br * 0.03);
    if (c.seated) seatedHands(o, c, 0); else { handRest(o, c, -1, 0.1, 0.05); handRest(o, c, 1, 0.1, 0.05); }
    R(o, B.head, 0.32 + br * 0.03, 0, 0.16 * (h1(c.seed) < 0.5 ? -1 : 1) + br * 0.015); R(o, B.body, 0.06, 0, 0);
    mouth(o, c, 0.1 + 0.1 * Math.max(0, -br)); c._eyeOpen = 0.04; c.blink = 0;
  },
  crossArms(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k;
    lower(o, c); breathe(o, c, t, 1.3); weight(c, o, t, 0.5);
    S(o, B.body, 1.03, 1, 1.03);
    const br = Math.sin(t * 1.7 + c.seed) * 0.006 * k;
    H(o, c, -1, -s.S[0] * 0.42, s.S[1] - A * 0.52 + br, s.fz + 0.035 * k); HR(o, c, -1, -1.3, 0.2, -1.2);
    H(o, c, 1, -s.S[0] * 0.38, s.S[1] - A * 0.42 + br, s.fz + 0.06 * k); HR(o, c, 1, -1.3, 0.2, -1.2);
    // de zaal afspeuren: links vasthouden, rechts vasthouden (geen pendule)
    const sc = Math.sin(t * 0.31 + c.seed), look = Math.sign(sc) * sst(0.15, 0.6, Math.abs(sc));
    R(o, B.head, -0.06 + nz(t * 0.4, c.seed) * 0.03, look * 0.38, 0); R(o, B.body, 0, look * 0.07, 0);
    fidget(c, o, t, c.variant === 'guard' ? FID_GUARD : FID_STAND);
  },
  laugh(c, o, u, t) {
    // inademen -> losbarsten; de schok ebt weg en komt in golven terug
    const s = c.sp, A = s.AL, k = s.k, burst = fr(u / 1.25), amp = (0.35 + 0.65 * hit(burst, 2.2)) * sst(0.12, 0.3, u), sh = Math.sin(t * 21) * amp;
    const inh = env(u / 0.28, 0.4, 0.7);
    lower(o, c);
    R(o, B.head, -0.3 * sst(0.15, 0.35, u) + 0.15 * inh + sh * 0.05, 0, Math.sin(t * 2.6) * 0.09); R(o, B.body, -0.12 * sst(0.15, 0.35, u) + 0.08 * inh + sh * 0.03, 0, Math.sin(t * 2.6) * 0.04);
    P(o, B.body, 0, Math.abs(sh) * 0.012 * k, 0); S(o, B.body, 1 + Math.abs(sh) * 0.03, 1 - Math.abs(sh) * 0.03, 1 + Math.abs(sh) * 0.03);
    mouth(o, c, (0.65 + 0.35 * Math.abs(Math.sin(t * 10.5))) * sst(0.15, 0.3, u)); c._eyeOpen = 0.12 + 0.6 * inh;
    for (const sd of SIDES) { H(o, c, sd, s.S[0] * 0.55, s.S[1] - A * 0.8 + Math.abs(sh) * 0.014 * k, s.fz + 0.02 * k); HR(o, c, sd, -1.2, 0, -0.9); }
    if (c.seated) { const sl = Math.max(0, Math.sin(u * 5.2)); lH(o, c, 1, s.S[0] * 0.8, s.S[1] - A * (0.95 - 0.5 * sl), s.S[2] + A * 0.6, 1); }   // op de knie slaan
    c._fl = 0.5;
  },
  think(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, tap = Math.max(0, Math.sin(t * 5.2)) * (Math.sin(t * 0.9) > 0 ? 1 : 0);
    lower(o, c); breathe(o, c, t, 0.5); weight(c, o, t, 0.6);
    H(o, c, 1, s.S[0] * 0.15, headY(c) + 0.03 * k + tap * 0.012 * k, s.fz + 0.05 * k); HR(o, c, 1, -2.0, 0, -0.6);
    H(o, c, -1, s.S[0] * 0.2, s.S[1] - A * 0.62, s.fz + A * 0.1); HR(o, c, -1, -1.3, 0, -1.2);
    const sdn = Math.sin(t * 0.37 + c.seed) > 0 ? 1 : -1;
    R(o, B.head, 0.1 - 0.12 * sst(0.3, 0.8, Math.sin(t * 0.5)), 0.25 * sdn + Math.sin(t * 0.5) * 0.06, 0.15 * sdn); c.tlx = 0.3 * sdn; c.tly = -0.14; c.lookT = 0.3;
    if (!c.seated) R(o, B.footR, -0.3 * tap, 0, 0);
  },
  sip(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, cy = fr(u / 3.4), e = env(cy, 0.25, 0.7), tip = env(cy, 0.4, 0.6);
    lower(o, c); breathe(o, c, t, 0.6);
    if (c.seated) seatedHands(o, c, t); else { handRest(o, c, -1, 0.14, 0.08); handRest(o, c, 1, 0.14, 0.08); }
    H(o, c, 1, s.S[0] * 0.8, s.S[1] - A * 0.45, s.S[2] + A * 0.7); HR(o, c, 1, -1.3, 0, 0.2);
    lH(o, c, 1, s.S[0] * 0.3, headY(c) + 0.1 * k, s.fz + 0.1 * k, e); lHR(o, c, 1, -1.3 - 0.5 * tip, 0, 0.25, e);
    R(o, B.head, -0.2 * tip, 0, 0); c._eyeOpen = 1 - 0.6 * e;
  },
  // loungen (club): ontspannen op één been, hand in de zij, knikt mee op de maat, kletst en nipt af en toe
  lounge(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, h = hit(c.ph, 5), d = h1(c.seed + 4) < 0.5 ? -1 : 1;
    const cy = fr(t / (9 + 4 * h1(c.seed)) + h1(c.seed + 6)), tk = env((cy - 0.1) / 0.4, 0.15, 0.85), sp = env((cy - 0.6) / 0.3, 0.25, 0.75);
    lower(o, c); breathe(o, c, t, 0.8);
    if (!c.seated) { P(o, B.body, d * 0.03 * k, -0.01 * k - 0.008 * k * h, 0); R(o, B.body, -0.05, d * 0.12, -d * 0.07); const f = d > 0 ? B.footL : B.footR; P(o, f, -d * 0.03 * k, 0.006 * k, 0.05 * k); R(o, f, 0.2 - 0.25 * h, -d * 0.3, 0); }
    else P(o, B.body, 0, -0.006 * k * h, 0), R(o, B.body, -0.12, 0, 0);
    R(o, B.head, 0.1 * h - 0.02 + 0.06 * tk * Math.max(0, Math.sin(t * 6.3)), nz(t * 0.3, c.seed) * 0.2, d * 0.05);
    H(o, c, d, s.S[0] * 0.98, s.S[1] - A * 0.62, s.S[2] + 0.03 * k); HR(o, c, d, -0.3, 0, -0.9);                                  // hand in de zij
    H(o, c, -d, s.S[0] * 0.85, s.S[1] - A * 0.5 + 0.004 * k * Math.sin(t * 2), s.S[2] + A * 0.6); HR(o, c, -d, -1.3, 0, 0.2);     // glas-hand
    lH(o, c, -d, s.S[0] * 0.3, headY(c) + 0.1 * k, s.fz + 0.1 * k, sp); lHR(o, c, -d, -1.3 - 0.5 * env((cy - 0.6) / 0.3, 0.4, 0.6), 0, 0.25, sp);
    lH(o, c, d, s.S[0] + A * 0.3, s.S[1] - A * (0.4 - 0.12 * Math.max(0, Math.sin(t * 6.3))), s.S[2] + A * 0.6, tk); lHR(o, c, d, -1.0, 0.3, 0.5, tk);
    mouth(o, c, talkMouth(t, c.seed) * 0.7 * tk + 0.04); c._eyeOpen = 0.8 - 0.4 * sp;
  },
  // dienblad dragen (rechterhand hoog naast het hoofd, in root-ruimte: aopts.tray = [x,y,z], standaard [0.32,0.82,0.12])
  carry(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, tr = (c._ao && c._ao.tray) || c.tray;
    lower(o, c); breathe(o, c, t, 0.6); weight(c, o, t, 0.6);
    R(o, B.head, nz(t * 0.5, c.seed) * 0.05, nz(t * 0.35, c.seed + 3) * 0.2, 0);
    handRest(o, c, -1, 0.2, 0.1);
    Hroot(o, c, 1, tr ? tr[0] : 0.32 * k, (tr ? tr[1] : 0.82 * k) - 0.03 * k, tr ? tr[2] : 0.12 * k); HR(o, c, 1, -0.2, 0, PI * 0.5);
    c._fl = 0.15;
  },
  // ---- kaarttafel (zittend) ----
  playCard(c, o, u, t) {
    // kaart even optillen (aanloop), flitsend neerleggen met polsknik, hand blijft kort liggen, terug met een boogje
    const s = c.sp, A = s.AL, k = s.k;
    lower(o, c); breathe(o, c, t, 0.4);
    const ant = env(u / 0.3, 0.4, 0.8), reach = sst(0.26, 0.46, u) * (1 - sst(0.95, 1.5, u)), snap = hit(clamp((u - 0.44) / 0.5, 0, 1), 6) * (u > 0.44 ? 1 : 0);
    H(o, c, 1, mix(s.S[0] * 0.7, s.S[0] * 0.3, reach), s.S[1] - A * mix(0.6, 0.62, reach) + ant * A * 0.3 * (1 - reach) + Math.sin(reach * PI) * A * 0.18, s.S[2] + A * mix(0.55, 1.45, reach) - ant * A * 0.2 * (1 - reach));
    HR(o, c, 1, -1.2 - reach * 0.4 + ant * 0.5 - snap * 0.4, 0, -0.4);
    H(o, c, -1, s.S[0] * 0.55, s.S[1] - A * 0.42, s.S[2] + A * 0.8); HR(o, c, -1, -1.4, 0.5, 0.2);
    R(o, B.head, 0.2 * reach + 0.05 - 0.08 * ant, -0.1 * reach, 0); R(o, B.body, 0.13 * reach - 0.05 * ant, -0.12 * reach, 0);
    c.tly = 0.2 * reach;
    if (u > 0.46 && c.fired < 1) { c.fired = 1; c.fire('card', c._ao); }
    if (u > 1.4) { mouth(o, c, 0.3); const g = Math.sin(c.seed) > 0 ? 1 : -1; c.tlx = 0.4 * g; c.lookT = 0.2; R(o, B.head, 0, 0.25 * g * sst(1.4, 1.8, u), 0); }
  },
  deal(c, o, u, t) {   // delen: kaarten één voor één wegflitsen, telkens een andere kant op
    const s = c.sp, A = s.AL, k = s.k, n = Math.floor(u / 0.42), x = fr(u / 0.42), dir = ((n % 3) - 1) * 0.9;
    lower(o, c); breathe(o, c, t, 0.4);
    const fl = sst(0.15, 0.45, x) * (1 - sst(0.6, 1, x));
    H(o, c, -1, s.S[0] * 0.35, s.S[1] - A * 0.45, s.S[2] + A * 0.85); HR(o, c, -1, -1.4, 0.4, 0.2);
    H(o, c, 1, mix(s.S[0] * 0.2, s.S[0] * 0.5 + Math.sin(dir) * A * 0.9, fl), s.S[1] - A * 0.5 + Math.sin(fl * PI) * A * 0.12, s.S[2] + A * mix(0.85, 0.85 + Math.cos(dir) * 0.6, fl)); HR(o, c, 1, -1.4, dir * fl * 0.8, -0.3 - 0.6 * fl);
    R(o, B.head, 0.18, dir * 0.25 * fl, 0); R(o, B.body, 0.06, dir * 0.12 * fl, 0); c.tly = 0.2; c.tlx = dir * 0.3; c.lookT = 0.2;
    if (x > 0.4 && c.fired !== n + 1) { c.fired = n + 1; c.fire('deal', c._ao); }
    c._fl = 0.6;
  },
  bet(c, o, u, t) {    // inzetten: fiches met twee handen naar voren schuiven, zelfverzekerd achterover
    const s = c.sp, A = s.AL, k = s.k, push = sst(0.2, 0.7, u) * (1 - sst(1.3, 1.9, u)), ant = env(u / 0.3, 0.4, 0.8);
    lower(o, c); breathe(o, c, t, 0.5);
    for (const sd of SIDES) { H(o, c, sd, s.S[0] * mix(0.55, 0.35, push), s.S[1] - A * 0.58, s.S[2] + A * mix(0.75, 1.4, push) - ant * A * 0.12); HR(o, c, sd, -1.5, 0, -0.5); }
    R(o, B.body, 0.14 * push - 0.05 * ant - 0.1 * sst(1.4, 2.0, u), 0, 0); R(o, B.head, 0.12 * push - 0.12 * sst(1.4, 2.0, u), 0, 0.06 * sst(1.4, 2.0, u));
    if (u > 0.6 && c.fired < 1) { c.fired = 1; c.fire('bet', c._ao); }
    if (u > 1.5) { c._eyeOpen = 0.6; mouth(o, c, 0.12); }
  },
  slam(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k;
    lower(o, c);
    const up = sst(0.0, 0.4, u), down = sst(0.44, 0.52, u), rb = u > 0.52 ? Math.exp(-(u - 0.52) * 7) * Math.sin((u - 0.52) * 38) : 0;
    const yy = down > 0 ? mix(s.S[1] + A * 0.6, s.S[1] - A * 0.62, down) : mix(s.S[1] - A * 0.6, s.S[1] + A * 0.6, up);
    H(o, c, 1, s.S[0] * 0.45, yy + Math.abs(rb) * 0.03 * k, s.S[2] + A * mix(0.6, 1.25, Math.max(up * 0.55, down)));
    HR(o, c, 1, -1.6 + 0.5 * up * (1 - down), 0, -0.2);
    H(o, c, -1, s.S[0] * 0.6, s.S[1] - A * 0.5, s.S[2] + A * 0.8);
    R(o, B.body, -0.12 * up * (1 - down) + 0.2 * down + rb * 0.05, 0, 0); R(o, B.head, -0.18 * up * (1 - down) + 0.12 * down + rb * 0.08, 0, 0);
    P(o, B.body, 0, rb * 0.012 * k, 0); S(o, B.body, 1 - rb * 0.03, 1 + rb * 0.04, 1 - rb * 0.03);
    if (u > 0.5 && u < 0.64) S(o, B.handR, 1.3, 0.7, 1.3);
    mouth(o, c, 0.3 + 0.6 * down); c._eyeOpen = 1 - 0.4 * up * (1 - down);
    if (u > 0.5 && c.fired < 1) { c.fired = 1; c.fire('slam', c._ao); }
    if (u > 0.9) { c._eyeOpen = 0.2; R(o, B.head, -0.15, 0, Math.sin(t * 18) * 0.05); mouth(o, c, 0.6 + 0.3 * Math.abs(Math.sin(t * 12))); }
    c._fl = 0.3;
  },
  shuffle(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k;
    lower(o, c); breathe(o, c, t, 0.4);
    const cy = fr(u / 1.8), rif = cy < 0.6 ? 1 : 0, f = Math.sin(t * 17) * rif, br = env((cy - 0.6) / 0.4, 0.3, 0.7);   // riffelen, dan de "brug"
    H(o, c, -1, (0.045 + 0.03 * br) * k, s.S[1] - A * (0.45 - 0.14 * br) + f * 0.018 * k, s.S[2] + A * 0.95); HR(o, c, -1, -1.4, 0, -1.2 + 0.5 * br);
    H(o, c, 1, (0.045 + 0.03 * br) * k, s.S[1] - A * (0.45 - 0.14 * br) - f * 0.018 * k, s.S[2] + A * 0.95); HR(o, c, 1, -1.4, 0, -1.2 + 0.5 * br);
    const gl = sst(0.75, 0.95, Math.sin(t * 0.7 + c.seed));   // af en toe opkijken naar de anderen
    R(o, B.head, 0.25 - 0.22 * gl, Math.sin(t * 0.8) * 0.06 + 0.3 * gl * Math.sin(c.seed), 0); c.tly = 0.25 * (1 - gl); c._fl = 0.4;
  },
  // hendel van de gokkast: c.lever = [x,y,z] (root-ruimte, mag elke frame bijgewerkt worden = hendel volgen).
  // De kikker is te klein: hij springt, grijpt de knop en gaat eraan hangen terwijl de hendel omlaag komt.
  pull(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, lv = (c._ao && c._ao.lever) || c.lever;
    lower(o, c); breathe(o, c, t, 0.5);
    const cr = env(u / 0.28, 0.45, 0.9), w = sst(0.18, 0.34, u);
    handRest(o, c, -1, 0.14, 0.08); handRest(o, c, 1, 0.14, 0.08);
    const lx = lv ? lv[0] : -0.05 * k, ly = lv ? lv[1] : 1.2 * k, lz = lv ? lv[2] : 0.4 * k;
    const ry = Math.max(0, ly - (s.S[1] + c.rest[B.body * 9 + 1] + A * 1.25)) * w, rz = (lz - 0.2 * k) * w;
    P(o, B.root, 0, ry, rz); P(o, B.body, 0, -0.04 * k * cr * (1 - w), 0); S(o, B.body, 1 + 0.06 * cr * (1 - w) - 0.04 * w, 1 - 0.08 * cr * (1 - w) + 0.07 * w, 1 + 0.06 * cr * (1 - w) - 0.04 * w);
    const kb = B.body * 9;
    lH(o, c, 1, lx - o[kb] - o[0], ly - o[kb + 1] - o[1], lz - o[kb + 2] - o[2], Math.max(w, cr * 0.5)); lHR(o, c, 1, -0.4, 0, PI * 0.9, w);
    lH(o, c, -1, s.S[0] * 0.9, s.S[1] - A * 0.3, s.S[2] + A * 0.5, w);
    for (const sd of SIDES) { const f = (sd < 0 ? B.footL : B.footR) * 9; o[f + 1] += (0.05 + 0.03 * Math.sin(t * 9 + sd)) * k * w; o[f + 2] += 0.03 * k * Math.sin(t * 9 + sd * 1.6) * w; o[f + 3] += 0.5 * w; }
    R(o, B.body, -0.1 * w, 0, 0.06 * Math.sin(t * 5) * w); R(o, B.head, -0.25 * w + 0.1 * cr * (1 - w), 0, 0); c.tly = -0.2 * w; c._eyeOpen = 1 + 0.12 * w; mouth(o, c, 0.35 * w);
    if (u > 0.34 && c.fired < 1) { c.fired = 1; c.fire('pull', c._ao); }
    c._fl = 0.2;
  },
  // gespannen naar de rollen kijken: vuistjes voor de borst, wippen, grote ogen
  watch(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, b = Math.abs(Math.sin(t * 7));
    lower(o, c); breathe(o, c, t, 0.5);
    for (const sd of SIDES) { H(o, c, sd, s.S[0] * 0.5, s.S[1] - A * 0.25 + 0.01 * k * b, s.S[2] + A * 0.6); HR(o, c, sd, -1.2, 0, -1.0); }
    P(o, B.body, 0, 0.012 * k * b, 0.01 * k); R(o, B.body, 0.08, 0, 0); R(o, B.head, -0.12, 0.05 * Math.sin(t * 3), 0); c.tly = -0.12; c._eyeOpen = 1.12; mouth(o, c, 0.2 + 0.1 * b);
  },
  // (18+ club) lijntje: voorover naar de tafel, snuivend langs het lijntje, dan achterover schieten en het hoofd schudden
  snort(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k;
    lower(o, c);
    const dn = sst(0.1, 0.5, u) * (1 - sst(2.0, 2.25, u)), sl = sst(0.6, 2.0, u), back = sst(2.0, 2.3, u) * (1 - sst(3.4, 4.0, u)), shake = back * Math.exp(-(Math.max(0, u - 2.25)) * 1.6) * Math.sin((u - 2.25) * 24);
    R(o, B.body, 0.5 * dn - 0.2 * back, 0.25 * (sl - 0.5) * dn, 0); R(o, B.head, 0.45 * dn - 0.3 * back, 0.3 * (sl - 0.5) * dn + shake * 0.35, shake * 0.12);
    P(o, B.body, (sl - 0.5) * 0.06 * k * dn, -0.03 * k * dn, 0.06 * k * dn);
    for (const sd of SIDES) { H(o, c, sd, s.S[0] * 0.9, s.S[1] - A * 0.55, s.S[2] + A * 1.0); HR(o, c, sd, -1.5, 0, -0.4); }
    lH(o, c, 1, s.S[0] * 0.2, headY(c) + 0.06 * k, s.fz + 0.1 * k, 0.8 * sst(2.5, 2.8, u) * (1 - sst(3.3, 3.8, u)));   // neus wrijven
    S(o, B.body, 1 + 0.04 * back, 1 + 0.03 * Math.sin(u * 30) * dn * 0.3, 1 + 0.04 * back);
    c._eyeOpen = dn > 0.3 ? 0.5 : 1 + 0.2 * back; mouth(o, c, 0.5 * back); c.tly = 0.3 * dn;
    if (u > 2.05 && c.fired < 1) { c.fired = 1; c.fire('snort', c._ao); }
    c._fl = 0.5;
  },
  // goochelaar: stok heffen, cirkel draaien, "tadaa!" met beide armen wijd (event 'magic' op het tadaa-moment)
  magic(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, cy = fr(u / 4.2), up = sst(0.05, 0.2, cy), circ = sst(0.2, 0.55, cy), ta = sst(0.58, 0.64, cy) * (1 - sst(0.88, 1, cy)), ant = env((cy - 0.5) / 0.1, 0.4, 0.7);
    lower(o, c); breathe(o, c, t, 0.5); weight(c, o, t, 0.3);
    handRest(o, c, -1, 0.2, 0.1); handRest(o, c, 1, 0.14, 0.08);
    const a = circ * TAU * 2;
    lH(o, c, 1, s.S[0] + A * (0.3 + 0.25 * Math.cos(a)), s.S[1] + A * (0.75 + 0.25 * Math.sin(a)), s.S[2] + A * 0.5, up * (1 - ta)); lHR(o, c, 1, -0.6, 0, PI * 0.8, up * (1 - ta));
    for (const sd of SIDES) { lH(o, c, sd, s.S[0] + A * 0.85, s.S[1] + A * 0.55, s.S[2] + A * 0.2, ta); lHR(o, c, sd, -0.5, 0, PI * 0.7, ta); }
    P(o, B.body, 0, (-0.03 * ant + 0.02 * ta) * k, 0); S(o, B.body, 1 + 0.05 * ant, 1 - 0.06 * ant + 0.03 * ta, 1 + 0.05 * ant);
    R(o, B.head, -0.05 * up - 0.15 * ta + 0.1 * ant, 0.15 * Math.cos(a) * up * (1 - ta), 0); R(o, B.body, -0.08 * ta, 0, 0);
    mouth(o, c, 0.2 * up + 0.6 * ta); c._eyeOpen = 1 - 0.3 * ant + 0.15 * ta;
    const n = (u / 4.2) | 0; if (cy > 0.6 && c.fired !== n + 1) { c.fired = n + 1; c.fire('magic', c._ao); }
  },
  // roeren/kloppen (bakken): rechterhand maakt rondjes boven de kom (aopts.bowl = [x,y,z] in root-ruimte)
  stir(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, bw = (c._ao && c._ao.bowl) || c.bowl, a = t * 9, taste = env(fr(t / 7 + c.seed), 0.82, 0.95);
    (c.acts.hover || ACTS.idle)(c, o, u, t);
    const kb = B.body * 9, bx = bw ? bw[0] - o[kb] - o[0] : 0.02 * k, by = bw ? bw[1] - o[kb + 1] - o[1] : s.S[1] - A * 0.35, bz = bw ? bw[2] - o[kb + 2] - o[2] : s.S[2] + A * 1.0;
    lH(o, c, 1, bx + Math.cos(a) * 0.05 * k, by + 0.1 * k + 0.008 * k * Math.sin(a * 2), bz + Math.sin(a) * 0.05 * k, 1); lHR(o, c, 1, -0.35 + 0.2 * Math.sin(a), 0, 0.2 * Math.cos(a), 1);
    if (taste > 0) { lH(o, c, 1, s.S[0] * 0.3, headY(c) + 0.02 * k, s.fz + 0.08 * k, taste); R(o, B.head, -0.2 * taste, 0, 0); mouth(o, c, 0.5 * taste); }
    lH(o, c, -1, -bx + 0.1 * k, by, bz, 1); lHR(o, c, -1, -1.2, 0.4, 0.2, 1);
    R(o, B.head, 0.22, Math.sin(a * 0.5) * 0.05, 0.04 * Math.sin(a)); R(o, B.body, 0.08, 0, 0.03 * Math.sin(a)); c.tly = 0.25; c._fl = 0.3;
  },
  // paaldans (cartoon): de paal staat links naast het wezen op aopts.r (standaard 0.3) — root draait zelf om de paal
  poleSpin(c, o, u, t) {
    // kikkerarmen zijn kort: greep op schouderhoogte, lijf hangt van de paal weg, buitenarm en -been zwieren uit
    const s = c.sp, A = s.AL, k = s.k, r = (c._ao && c._ao.r) || c.poleR || 0.3 * k, w = Math.sin(t * 2.1);
    Hroot(o, c, -1, -r, 0.6 * k, 0.03 * k); HR(o, c, -1, 0, 0, PI * 0.5);
    H(o, c, 1, s.S[0] + A * 0.9, s.S[1] + A * (0.15 + 0.15 * w), s.S[2] - A * 0.3); HR(o, c, 1, 0, 0, PI * 0.55);
    R(o, B.body, -0.1, 0.15, 0.1); R(o, B.head, -0.22, 0.3, 0.1);
    F(o, c, -1, r * 0.75, s.footY + 0.1 * k, s.hip[2] + 0.08 * k); R(o, B.footL, -0.5, 0, 0);   // binnenbeen haakt om de paal
    F(o, c, 1, s.hip[0] * 1.5, s.footY + 0.07 * k + 0.03 * k * w, s.hip[2] - 0.2 * k); R(o, B.footR, 0.9, 0, 0);   // buitenbeen gestrekt naar achter
    mouth(o, c, 0.35); c._eyeOpen = 0.6; c._fl = 0.2;
  },
  poleClimb(c, o, u, t) {
    // draait zich naar de paal toe en klimt hand-over-hand, voeten klemmen om de paal
    const s = c.sp, A = s.AL, k = s.k, r = (c._ao && c._ao.r) || c.poleR || 0.3 * k, st = Math.sin(t * 5), a = sst(-0.4, 0.4, st);
    R(o, B.root, 0, -PI / 2, 0);
    for (const sd of SIDES) { const up = sd < 0 ? a : 1 - a; H(o, c, sd, 0.04 * k, s.S[1] + A * (0.1 + 0.55 * up), r - 0.03 * k); HR(o, c, sd, -0.6, 0, -1.3);
      F(o, c, sd, 0.05 * k, s.footY + (0.05 + 0.07 * (1 - up)) * k, r - 0.05 * k); R(o, sd < 0 ? B.footL : B.footR, -0.6, -sd * 0.5, 0); }
    P(o, B.body, 0, 0.015 * k * Math.abs(st), 0.03 * k); R(o, B.body, 0.08, 0.06 * st, 0); R(o, B.head, -0.3, 0.5 * Math.sin(t * 0.9), 0);
    c._eyeOpen = 0.8; c._fl = 0.1; mouth(o, c, 0.2);
  },
  polePose(c, o, u, t) {   // poseren: heup uit, hand in de lucht, haar-flip op de maat
    const s = c.sp, A = s.AL, k = s.k, ph = c.ph, bn = c.bn, d = (bn >> 2) & 1 ? 1 : -1, h = hit(ph, 5);
    P(o, B.body, d * 0.04 * k, -0.012 * k * h, 0); R(o, B.body, 0, -d * 0.2, d * 0.16); R(o, B.head, -0.2 + 0.1 * h, d * 0.3, -d * 0.1);
    H(o, c, d, s.S[0] + A * 0.3, s.S[1] + A * (1.0 - 0.08 * h), s.S[2]); HR(o, c, d, 0, 0, PI * 0.95);
    H(o, c, -d, s.S[0] * 0.98, s.S[1] - A * 0.6, s.S[2] + 0.03 * k); HR(o, c, -d, -0.3, 0, -0.9);
    F(o, c, d, s.hip[0] * 1.5, s.footY, s.hip[2] + 0.04 * k); F(o, c, -d, s.hip[0] * 0.9, s.footY + 0.01 * k, s.hip[2] - 0.02 * k); R(o, d < 0 ? B.footL : B.footR, 0, 0.5, 0);
    mouth(o, c, 0.3); c._eyeOpen = 0.6;
  },
};

// ---------------------------------------------------------------------------
// GEOMETRIE-CACHE
// ---------------------------------------------------------------------------
const _geoCache = new Map();
function cached(key, fn) {
  key += '@' + DETAIL;
  let e = _geoCache.get(key);
  if (!e) { e = fn(); e.refs = 0; _geoCache.set(key, e); if (e.geo) e.geo.userData.mk = fn; }
  e.refs++;
  return e;
}
// cache-geometrie niet weggooien zolang andere wezens hem gebruiken
function releaser(key) { key += '@' + DETAIL; return { dispose() { const e = _geoCache.get(key); if (!e) return; if (--e.refs <= 0) { if (e.geo?.userData.lo && e.geo.userData.lo !== e.geo) e.geo.userData.lo.dispose(); e.geo?.dispose(); e.wing?.dispose(); _geoCache.delete(key); } } }; }
// verre LOD-geometrie: dezelfde bouwfunctie opnieuw met minder segmenten (zelfde onderdelen/botten/kleuren),
// één keer per (gedeelde) geometrie, bij het eerste gebruik. Zonder bouwfunctie: vertex-clustering.
const CR_LOD_IN = 4.5, CR_LOD_OUT = 5.5, CR_LOD_DETAIL = 0.4;
let CR_K = 1;   // main.js koppelt dit aan het kwaliteitsniveau
export function setCreatureLodScale(k) { CR_K = clamp(k, 0.3, 3); }
function lodGeo(geo) {
  if (!geo.userData.lo) {
    const mk = geo.userData.mk, save = DETAIL;
    try {
      if (mk) { DETAIL = Math.min(save, CR_LOD_DETAIL); const r = mk(); r.wing?.dispose(); geo.userData.lo = r.geo; }
      else { if (!geo.boundingSphere) geo.computeBoundingSphere(); geo.userData.lo = clusterDecimate(geo, Math.max(0.006, geo.boundingSphere.radius * 0.035), { colorQ: 4 }); }
    } catch (e) { console.warn('creature-LOD', e); geo.userData.lo = geo; }
    finally { DETAIL = save; }
    if (geo.userData.lo === geo) geo.userData.lo = null;
  }
  return geo.userData.lo || geo;
}
export const _lodGeo = lodGeo;   // test/debug

// ogen (Snuf-stijl): wit + iris + pupil + glimmers, op het oog-bot (centrum = bot)
function eyeBall(b, bone, c, r, iris, o = {}) {
  const z = c[2];
  b.ell(bone, o.white ?? 0xfbf8ff, c, [r, r * (o.sy ?? 1), r * 0.85], { ro: 0.14, gl: 0.06, ao: 0.4 });
  const ir = r * (o.irisK ?? 0.62);
  b.ell(bone, iris, [c[0], c[1], z + r * 0.62], [ir, ir * (o.sy ?? 1) * (o.irisSy ?? 1), r * 0.32], { ro: 0.12, gl: 0.18, c2: o.iris2 ?? iris, gy: [c[1] - ir, c[1] + ir], ao: 0 });
  const pr = ir * (o.pupK ?? 0.55);
  b.ell(bone, 0x0d0716, [c[0], c[1], z + r * 0.75], [pr * (o.pupSx ?? 1), pr * (o.pupSy ?? 1), r * 0.25], { ro: 0.08, ao: 0 });
  b.ell(bone, 0xffffff, [c[0] + r * 0.28, c[1] + r * 0.3, z + r * 0.86], r * 0.17, { gl: 1.2, ro: 0.1, ao: 0, seg: [8, 6] });
  b.ell(bone, 0xffffff, [c[0] - r * 0.2, c[1] - r * 0.25, z + r * 0.88], r * 0.08, { gl: 1.0, ro: 0.1, ao: 0, seg: [6, 4] });
}

// ===========================================================================
// FEE
// ===========================================================================
const FAIRY_COLS = [0xff7ad9, 0x7ae7ff, 0xc89bff, 0xffd36a, 0x8dffb0, 0xff9b7a];
export function makeFairy(opts = {}) {
  const color = opts.color ?? FAIRY_COLS[(Math.random() * FAIRY_COLS.length) | 0];
  const hair = opts.hair ?? new THREE.Color(color).offsetHSL(0.08, 0.05, -0.12).getHex();
  const key = 'fairy:' + color + ':' + hair;
  const at = {
    root: [0, 0, 0], body: [0, 0.17, 0], head: [0, 0.245, 0], jaw: [0, 0.276, 0.062],
    eyeL: [-0.029, 0.305, 0.054], eyeR: [0.029, 0.305, 0.054],
    armL: [-0.038, 0.222, 0], handL: [-0.038, 0.132, 0], armR: [0.038, 0.222, 0], handR: [0.038, 0.132, 0],
    legL: [-0.018, 0.13, 0], footL: [-0.018, 0.035, 0], legR: [0.018, 0.13, 0], footR: [0.018, 0.035, 0],
  };
  const extra = [['wUL', 'body', -0.012, 0.215, -0.03], ['wUR', 'body', 0.012, 0.215, -0.03], ['wLL', 'body', -0.012, 0.19, -0.028], ['wLR', 'body', 0.012, 0.19, -0.028]];
  const L = rigLayout(at, extra);
  const e = cached(key, () => {
    const b = builder(), w = builder();
    const skin = 0xffe2ea, dress = color, dressLo = new THREE.Color(color).offsetHSL(-0.04, 0, -0.1).getHex();
    // jurkje: tulp van bloemblaadjes
    const prof = [];
    for (let i = 0; i <= 10; i++) { const s = i / 10; prof.push(new THREE.Vector2(0.024 + 0.05 * Math.pow(s, 1.4) + 0.006 * Math.sin(s * PI), 0.215 - s * 0.11)); }
    prof.reverse();
    b.raw(new THREE.LatheGeometry(prof, 18), dress, { b: B.body, gl: 0.2, ro: 0.5, c2: dressLo, gy: [0.1, 0.21] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      b.ell(B.body, new THREE.Color(dress).offsetHSL(0.02 * (i % 2), 0, 0.06).getHex(), [Math.sin(a) * 0.058, 0.118, Math.cos(a) * 0.058], [0.03, 0.045, 0.014],
        { gl: 0.25, ro: 0.45, r: [-0.5, a, 0], ro_: 'YXZ', seg: [10, 8] });
    }
    b.ell(B.body, dress, [0, 0.212, 0], [0.03, 0.026, 0.026], { gl: 0.3 });               // lijfje
    b.ell(B.body, 0xfff3a0, [0, 0.198, 0.027], 0.007, { gl: 1.2, seg: [8, 6] });          // broche
    // hoofd
    b.ell(B.head, skin, [0, 0.30, 0], [0.07, 0.066, 0.064], { gl: 0.08, ro: 0.55 });
    b.spot(B.head, 0xff8fb8, [0, 0.30, 0], [0.07, 0.066, 0.064], [-0.55, -0.32, 0.77], [0.014, 0.004, 0.01], { gl: 0.25 });
    b.spot(B.head, 0xff8fb8, [0, 0.30, 0], [0.07, 0.066, 0.064], [0.55, -0.32, 0.77], [0.014, 0.004, 0.01], { gl: 0.25 });
    b.ell(B.head, 0xf5c3cf, [0, 0.29, 0.064], [0.007, 0.006, 0.005], { seg: [8, 6] });   // neusje
    // puntoren
    for (const sd of SIDES) b.add(new THREE.ConeGeometry(0.014, 0.05, 8), skin, { b: B.head, p: [sd * 0.072, 0.305, -0.005], r: [0, 0, -sd * 1.15], gl: 0.08 });
    // haar: kapje + pony + knot met glimmend bandje
    b.ell(B.head, hair, [0, 0.318, -0.008], [0.074, 0.062, 0.068], { gl: 0.2, ro: 0.38 });
    for (let i = -2; i <= 2; i++) b.ell(B.head, hair, [i * 0.022, 0.338 - Math.abs(i) * 0.008, 0.052 - Math.abs(i) * 0.008], [0.019, 0.014, 0.012], { gl: 0.2, ro: 0.38, r: [0.4, 0, i * 0.3] });
    b.ell(B.head, hair, [0, 0.39, -0.012], 0.032, { gl: 0.22, ro: 0.35 });
    b.add(new THREE.TorusGeometry(0.026, 0.006, 6, 18), 0xfff1a8, { b: B.head, p: [0, 0.368, -0.01], r: [PI / 2, 0, 0], gl: 0.9 });
    b.ell(B.head, 0xfff7c8, [0.02, 0.415, 0.0], 0.008, { gl: 1.4, seg: [8, 6] });
    // ogen: groot, donker glanzend met kleurgloed onderin
    for (const [bn, x] of [[B.eyeL, -0.029], [B.eyeR, 0.029]]) {
      const c = [x, 0.305, 0.054];
      b.ell(bn, 0x1a0a2e, c, [0.017, 0.023, 0.012], { ro: 0.08, c2: new THREE.Color(color).multiplyScalar(0.9).getHex(), gy: [0.29, 0.31], gl: 0.25, ao: 0 });
      b.ell(bn, 0xffffff, [x + 0.006, 0.313, 0.064], 0.0055, { gl: 1.5, ao: 0, seg: [8, 6] });
      b.ell(bn, 0xffffff, [x - 0.005, 0.298, 0.065], 0.0028, { gl: 1.5, ao: 0, seg: [6, 4] });
      b.ell(B.head, 0x3a1a3a, [x * 1.05, 0.334, 0.058], [0.012, 0.0028, 0.004], { r: [0, 0, x > 0 ? -0.25 : 0.25], seg: [8, 4] }); // wenkbrauw
    }
    b.ell(B.jaw, 0xb2305a, [0, 0.276, 0.062], [0.009, 0.0045, 0.004], { seg: [10, 6], ro: 0.3 });   // mondje
    // armpjes + handjes, beentjes + puntschoentjes
    for (const sd of SIDES) {
      const arm = sd < 0 ? B.armL : B.armR, hand = sd < 0 ? B.handL : B.handR, leg = sd < 0 ? B.legL : B.legR, foot = sd < 0 ? B.footL : B.footR;
      b.cap(arm, skin, [sd * 0.038, 0.222, 0], [sd * 0.038, 0.132, 0], 0.0095, { gl: 0.08 });
      b.ell(hand, skin, [sd * 0.038, 0.132, 0], [0.0135, 0.015, 0.012], { gl: 0.08 });
      b.ell(arm, dress, [sd * 0.038, 0.214, 0], 0.016, { gl: 0.3 });                    // pofmouwtje
      b.cap(leg, skin, [sd * 0.018, 0.13, 0], [sd * 0.018, 0.035, 0], 0.008, { gl: 0.08 });
      b.ell(foot, dressLo, [sd * 0.018, 0.03, 0.01], [0.012, 0.011, 0.022], { gl: 0.25 });
      b.add(new THREE.ConeGeometry(0.008, 0.022, 8), dressLo, { b: foot, p: [sd * 0.018, 0.036, 0.034], r: [1.2, 0, 0], gl: 0.25 });
    }
    // vleugels
    const wc = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex();
    wingShape(w, L.idx.wUL, wc, [-0.012, 0.215, -0.03], 0.155, 0.085, 0.55, -0.2, -1);
    wingShape(w, L.idx.wUR, wc, [0.012, 0.215, -0.03], 0.155, 0.085, 0.55, -0.2, 1);
    wingShape(w, L.idx.wLL, wc, [-0.012, 0.19, -0.028], 0.1, 0.055, -0.45, -0.2, -1);
    wingShape(w, L.idx.wLR, wc, [0.012, 0.19, -0.028], 0.1, 0.055, -0.45, -0.2, 1);
    return { geo: b.build(), wing: w.build() };
  });
  const c = new Creature('fairy', L, e.geo, { wingGeo: e.wing, spec: {
    k: 0.4, S: [0.038, 0.052, 0], AL: 0.09, hip: [0.018, 0.13, 0], LL: 0.095, footY: 0.035, fz: 0.03, butt: 0.11, mouth: 'scale', mouthOpen: 2.4, eyeRot: 0.6, fly: true, jig: 0.5,
  }, acts: FAIRY_ACTS, layers: fairyLayer, action: opts.action || 'hover' });
  c._disposables = [releaser(key)];
  c.color = new THREE.Color(color);
  c.sparkCols = [new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3), new THREE.Color(0xfff2a8), new THREE.Color(0xffffff)];
  c.trail = opts.trail !== false; c.emitAcc = 0;
  // gloed-halo (sprite aan het lijf-bot)
  const halo = new THREE.Sprite(haloMaterial()); halo.scale.setScalar(0.3); halo.position.set(0, 0.05, -0.06); halo.renderOrder = 2;
  c.halo = halo; c.bones[B.body].add(halo);
  if (opts.light) { c.light = new THREE.PointLight(color, opts.light === true ? 1.2 : opts.light, 3.5, 1.8); c.light.position.set(0, 0.2, 0.16); c.bones[B.body].add(c.light); }
  c.wingRate = 15; c.wingAmp = 0.55;
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  return c;
}
const FAIRY_ACTS = {
  hover(c, o, u, t) {
    // watertrappelen in de lucht: lijf deint, benen trappelen om de beurt, armen stromen na; af en toe een pirouette
    const s = c.sp, A = s.AL, k = s.k, b = Math.sin(t * 2.2 + c.seed), bl = Math.sin(t * 2.2 + c.seed - 0.7);
    P(o, B.root, 0.012 * Math.sin(t * 1.1 + c.seed), 0.03 * b + 0.01 * Math.sin(t * 5.1), 0.008 * Math.sin(t * 0.7 + c.seed * 2));
    const tw = fr(t / (9 + 5 * h1(c.seed)) + h1(c.seed + 2)), spin = tw < 0.09 ? ease(tw / 0.09) : 0;
    R(o, B.root, 0, spin * TAU, 0); P(o, B.root, 0, Math.sin(spin * PI) * 0.03, 0);
    R(o, B.body, 0.12 + 0.06 * Math.cos(t * 2.2 + c.seed), 0, 0.07 * Math.sin(t * 1.3 + c.seed));
    R(o, B.head, -0.08 + nz(t * 0.6, c.seed) * 0.06 - 0.05 * bl, nz(t * 0.4, c.seed) * 0.25, Math.sin(t * 1.1 + c.seed) * 0.1);
    for (const sd of SIDES) {
      const sw = Math.sin(t * 2.2 + c.seed + sd - 0.9), kick = Math.sin(t * 4.4 + c.seed + sd * 1.57);
      H(o, c, sd, s.S[0] + A * (0.5 + 0.12 * sw + 0.25 * Math.sin(spin * PI)), s.S[1] - A * (0.72 - 0.16 * sw), s.S[2] + A * 0.15); HR(o, c, sd, 0.2, 0, 0.45 + 0.25 * sw);
      F(o, c, sd, s.hip[0] * (sd < 0 ? 0.8 : 1.3), s.footY + 0.014 + 0.012 * kick, s.hip[2] - 0.012 - (sd > 0 ? 0.015 : 0) + 0.012 * Math.cos(t * 4.4 + c.seed + sd * 1.57));
      R(o, sd < 0 ? B.footL : B.footR, 0.45 + 0.3 * kick, 0, 0);
    }
    c.wingRate = 15 + 3 * Math.max(0, Math.cos(t * 2.2 + c.seed)); c.wingAmp = 0.5; c.wingFold = 0;
  },
  fly(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k;
    P(o, B.root, 0, 0.015 * Math.sin(t * 4 + c.seed), 0);
    R(o, B.body, 0.95, 0, 0.12 * Math.sin(t * 1.6)); R(o, B.head, -0.7, 0.1 * Math.sin(t * 0.8 + c.seed), 0);
    for (const sd of SIDES) {
      H(o, c, sd, s.S[0] + A * (0.3 + 0.1 * Math.sin(t * 3 + sd)), s.S[1] - A * 0.6, s.S[2] - A * 0.55); HR(o, c, sd, 0.9, 0, 0.3);
      F(o, c, sd, s.hip[0], s.footY + 0.045, s.hip[2] - 0.075 + 0.014 * Math.sin(t * 7 + sd * 1.7));
    }
    R(o, B.footL, 1.2, 0, 0); R(o, B.footR, 1.2, 0, 0);
    c.wingRate = 19; c.wingAmp = 0.7; c.wingFold = 0;
  },
  sit(c, o, u, t) {
    // op de rand: handjes naast de heupen, benen bungelen om de beurt, vleugels gaan langzaam open en dicht.
    // 'sleep' (treehouse) gebruikt deze pose: dan liggen de vleugels stil en zakt het hoofdje opzij.
    const s = c.sp, A = s.AL, sl = c.action === 'sleep' ? 1 : 0, br = Math.sin(t * (sl ? 0.9 : 1.7) + c.seed);
    c.seated = true;
    P(o, B.root, 0, -s.butt, 0); R(o, B.body, -0.08 + 0.02 * br, 0, sl ? 0 : 0.03 * Math.sin(t * 0.6 + c.seed));
    S(o, B.body, 1 + br * 0.015, 1 + br * (sl ? 0.04 : 0.02), 1 + br * 0.02);
    for (const sd of SIDES) {
      const kk = sl ? 0 : Math.sin(t * 2.3 + sd * 1.57 + c.seed);
      F(o, c, sd, s.hip[0] * 1.2, s.hip[1] - 0.06 + 0.008 * kk, s.hip[2] + 0.055 + 0.016 * kk);
      R(o, sd < 0 ? B.footL : B.footR, -0.4 - 0.3 * kk, 0, 0);
      H(o, c, sd, s.S[0] + A * 0.35, s.S[1] - A * 1.0, s.S[2] - A * 0.1); HR(o, c, sd, -0.3, 0, 0.5);
    }
    if (sl) { R(o, B.head, 0.3 + 0.03 * br, 0, 0.22 * (h1(c.seed) < 0.5 ? -1 : 1)); mouth(o, c, 0.25 + 0.2 * Math.max(0, -br)); c.blink = 0; c.wingRate = 0.25; c.wingAmp = 0.04; c.wingFold = 0.75; return; }
    R(o, B.head, nz(t * 0.5, c.seed) * 0.08, nz(t * 0.3, c.seed + 2) * 0.3, 0.12 * Math.sin(t * 0.7 + c.seed));
    const hm = env(fr(t / 8 + h1(c.seed)), 0.7, 0.95);   // af en toe neuriën: hoofdje wiegt
    R(o, B.head, 0, 0, 0.15 * hm * Math.sin(t * 3.2)); mouth(o, c, 0.3 * hm);
    c.wingRate = 1.6; c.wingAmp = 0.3; c.wingFold = 0.25;
  },
  dance(c, o, u, t) {
    const s = c.sp, A = s.AL, ph = c.ph, bn = c.bn, x = bn + ph, xl = x - 0.15;
    const spin = ((bn >> 2) & 1) ? ease((bn % 4 + ph) / 4) * TAU : 0;
    P(o, B.root, 0, 0.04 + 0.035 * Math.abs(Math.sin(x * PI)) - 0.012 * hit(ph, 6), 0);
    R(o, B.root, 0, spin, 0);
    R(o, B.body, 0.05, 0, 0.2 * Math.sin(x * PI));
    R(o, B.head, -0.15, 0, -0.17 * Math.sin(xl * PI));
    for (const sd of SIDES) {
      const up = 0.5 + 0.5 * Math.sin(xl * PI + (sd > 0 ? 0 : PI));
      H(o, c, sd, s.S[0] + A * (0.55 + 0.3 * (spin ? 1 : 0)), s.S[1] + A * (0.9 * up - 0.1), s.S[2] + A * 0.1); HR(o, c, sd, 0, 0, PI * 0.8 * up);
      F(o, c, sd, s.hip[0] * 1.4, s.footY + 0.02 + (sd > 0 ? 0.025 * up : 0.012 * (1 - up)), s.hip[2] + (sd > 0 ? -0.03 : 0.01));
    }
    R(o, B.footR, 0.9, 0, 0); R(o, B.footL, 0.4, 0, 0);
    mouth(o, c, 0.5); c._eyeOpen = 0.4;
    c.wingRate = 17; c.wingAmp = 0.6; c.wingFold = 0;
  },
  // slapen = liggen (root ligt op de rug gedraaid door de scène): benen gestrekt, handjes op de buik, hoofdje opzij
  sleep(c, o, u, t) {
    const s = c.sp, A = s.AL, br = Math.sin(t * 0.9 + c.seed), d = h1(c.seed) < 0.5 ? -1 : 1;
    S(o, B.body, 1 + br * 0.02, 1, 1 + br * 0.07);
    for (const sd of SIDES) { F(o, c, sd, s.hip[0] * (1.1 + 0.5 * (sd === d ? 1 : 0)), s.footY + (sd === d ? 0.02 : 0), s.hip[2] + 0.004); R(o, sd < 0 ? B.footL : B.footR, -0.2, sd * 0.4, 0);
      H(o, c, sd, s.S[0] * 0.35, s.S[1] - A * 0.62, s.S[2] + 0.03 + 0.003 * br); HR(o, c, sd, -1.2, 0, -1.1); }
    R(o, B.head, 0.05 + 0.02 * br, d * 0.45, d * 0.12); mouth(o, c, 0.2 + 0.25 * Math.max(0, -br)); c._eyeOpen = 0.04; c.blink = 0; c.tlx = 0; c.tly = 0;
    c.wingRate = 0.25; c.wingAmp = 0.03; c.wingFold = 1.3; c._fl = 0;
  },
  talk(c, o, u, t) { FAIRY_ACTS.hover(c, o, u, t); ACTS_TALK_UPPER(c, o, t); },
  wave(c, o, u, t) { FAIRY_ACTS.hover(c, o, u, t); const s = c.sp, A = s.AL, w = Math.sin(t * 10), wl = Math.sin(t * 10 - 1), up = sst(0.05, 0.3, u);
    lH(o, c, 1, s.S[0] + A * (0.5 + 0.18 * w), s.S[1] + A * 0.6, s.S[2] + A * 0.15, up); lHR(o, c, 1, 0, 0, PI - 0.5 * wl, up);
    R(o, B.head, 0, 0.1, 0.15 * up); R(o, B.body, 0, 0, -0.1 * up); mouth(o, c, 0.5 * up); },
  idle(c, o, u, t) { FAIRY_ACTS.hover(c, o, u, t); },
};
function ACTS_TALK_UPPER(c, o, t) {
  const s = c.sp, A = s.AL, px = fr(t / 2.4 + c.seed), sp = env(px, 0.08, 0.8), g = Math.sin(t * 2.3 + c.seed) * sp;
  mouth(o, c, talkMouth(t, c.seed) * 0.9 * sp + 0.05);
  H(o, c, 1, s.S[0] + A * 0.35, s.S[1] - A * (0.35 - 0.15 * g), s.S[2] + A * 0.55); HR(o, c, 1, -1.0, 0.3, 0.6 + 0.3 * g);
  H(o, c, -1, s.S[0] + A * 0.45, s.S[1] - A * (0.55 + 0.1 * g), s.S[2] + A * 0.35); HR(o, c, -1, -0.6, 0, 0.6);
  R(o, B.head, Math.sin(t * 2.6) * 0.08, Math.sin(t * 0.9 + c.seed) * 0.15, 0.1 * Math.sin(t * 1.3));
}
const _wp = new THREE.Vector3(), _wv = new THREE.Vector3();
function fairyLayer(c, dt, opts) {
  // vleugels (fladderen) — na _apply, direct op de botten
  const t = c.time, idx = c.L.idx;
  c.wr = damp(c.wr ?? c.wingRate, c.wingRate, 4, dt); c.wa = damp(c.wa ?? c.wingAmp, c.wingAmp, 4, dt);
  c.wph = (c.wph || 0) + dt * c.wr * TAU;
  c.wf = damp(c.wf ?? 0, c.wingFold || 0, 3, dt);
  const f = Math.sin(c.wph), f2 = Math.sin(c.wph - 0.7), bank = clamp(c.mvR * 0.06 + c.mvS * 0.3, -0.25, 0.25), fo = c.wf * 0.9;
  c.bones[idx.wUL].rotation.set(0, -0.35 - fo - c.wa * f * (1 + bank), -fo * 0.3);
  c.bones[idx.wUR].rotation.set(0, 0.35 + fo + c.wa * f * (1 - bank), fo * 0.3);
  c.bones[idx.wLL].rotation.set(0, -0.45 - fo - c.wa * 0.8 * f2 * (1 + bank), -fo * 0.2);
  c.bones[idx.wLR].rotation.set(0, 0.45 + fo + c.wa * 0.8 * f2 * (1 - bank), fo * 0.2);
  // halo pulseert zacht
  const hs = 0.28 + 0.03 * Math.sin(t * 3 + c.seed);
  c.halo.scale.setScalar(hs);
  c.halo.material.color.copy(c.color);
  // vonkjes-spoor (wereldruimte)
  if (!c.trail) return;
  let top = c.root; while (top.parent) top = top.parent;
  if (!top.isScene) return;
  if (!c._spark || c._spark.scene !== top) { if (c._spark) c._spark.users--; c._spark = sparkSystem(top); c._spark.users++; }
  const moving = c.action === 'sleep' ? 0 : c.action === 'sit' ? 0.25 : clamp(1 + Math.hypot(c.mvF, c.mvS, c.mvY) * 1.2, 1, 3.5);
  c.emitAcc += dt * 14 * moving;
  if (c.emitAcc >= 1) {
    c.bones[B.body].updateWorldMatrix(true, false);
    _wp.setFromMatrixPosition(c.bones[B.body].matrixWorld);
    const sc = c.root.getWorldScale(_wv).x;
    while (c.emitAcc >= 1) {
      c.emitAcc -= 1;
      const r1 = Math.sin(t * 91.7 + c.emitAcc * 13 + c.seed) * 0.5, r2 = Math.sin(t * 57.3 + c.seed * 2.3) * 0.5, r3 = Math.sin(t * 33.1 + c.seed);
      const col = c.sparkCols[((t * 37) | 0) % 3];
      sparkEmit(c._spark, _wp.x + r1 * 0.05 * sc, _wp.y - 0.03 * sc + r3 * 0.02 * sc, _wp.z + r2 * 0.05 * sc,
        r1 * 0.12 * sc, (-0.08 + r3 * 0.05) * sc, r2 * 0.12 * sc, U.uTime.value, col, (0.018 + 0.012 * Math.abs(r3)) * Math.max(0.6, sc));
    }
    sparkFlush(c._spark);
  }
}

// ===========================================================================
// KIKKER
// ===========================================================================
const FROG_SKINS = {
  guard: [0x3f9a5a, 0x2b6e48], suit: [0x5ccf6a, 0x379a55], guest: [0x67d06a, 0x3d9a4e], drummer: [0x9ee05a, 0x5fae3a], player: [0x52c28e, 0x2e8a66], king: [0x6fd65e, 0x3e9e45],
};
const GUEST_SKINS = [[0x4ab8ff, 0x1d5fc0], [0xffb43a, 0xe0661c], [0xff5a7a, 0xb8284e], [0x67d06a, 0x3d9a4e], [0xb98cff, 0x6a3fc0], [0x3ff0d0, 0x14a090]];
const GUEST_CLOTH = [0xff6ad5, 0xffd84a, 0x3ff0d0, 0x7a4cff, 0xff8a3a, 0x8dffb0];
export function makeFrog(opts = {}) {
  const v = opts.variant || 'guest';
  const seed = opts.seed ?? ((Math.random() * 1e6) | 0);
  const gi = seed % GUEST_SKINS.length;
  const [skin, skinD] = opts.skin || (v === 'guest' ? GUEST_SKINS[gi] : FROG_SKINS[v] || FROG_SKINS.guest);
  const cloth = opts.cloth ?? (v === 'guest' ? GUEST_CLOTH[(seed >> 3) % GUEST_CLOTH.length] : 0);
  const W = v === 'guard' ? 1.14 : 1;   // breedte
  const at = {
    root: [0, 0, 0], body: [0, 0.36, 0], head: [0, 0.56, 0], jaw: [0, 0.645, -0.05],
    eyeL: [-0.15, 0.83, 0.115], eyeR: [0.15, 0.83, 0.115],
    armL: [-0.235 * W, 0.47, 0.02], handL: [-0.235 * W, 0.26, 0.02], armR: [0.235 * W, 0.47, 0.02], handR: [0.235 * W, 0.26, 0.02],
    legL: [-0.12 * W, 0.2, 0], footL: [-0.13 * W, 0.045, 0.01], legR: [0.12 * W, 0.2, 0], footR: [0.13 * W, 0.045, 0.01],
  };
  const extra = [['sac', 'jaw', 0, 0.585, 0.1], ['propR', 'handR', 0.235 * W, 0.2, 0.06], ['propL', 'handL', -0.235 * W, 0.2, 0.06],
    ['led', 'propR', 0.235 * W, 0.2, 0.06], ['coin', 'handR', 0.235 * W, 0.24, 0.07]];
  if (v === 'drummer') extra.push(['kit', 'root', 0, 0, 0], ['kick', 'kit', 0, 0.17, 0.56], ['crash', 'kit', -0.36, 0.85, 0.42], ['hat', 'kit', 0.33, 0.6, 0.3], ['snare', 'kit', -0.13, 0.46, 0.36]);
  if (v === 'king') extra.push(['tongue', 'jaw', 0, 0.635, 0.12], ['tip', 'jaw', 0, 0.635, 0.12]);
  const L = rigLayout(at, extra);
  const key = 'frog:' + v + ':' + skin + ':' + cloth + ':' + (opts.cards ? 1 : 0);
  const e = cached(key, () => ({ geo: frogGeo(v, L, skin, skinD, cloth, W, seed, opts) }));
  const c = new Creature('frog', L, e.geo, { spec: {
    k: 1, S: [0.235 * W, 0.11, 0.02], AL: 0.21, hip: [0.12 * W, 0.2, 0], LL: 0.155, footY: 0.045, fz: 0.22, butt: 0.11, mouth: 'jaw', jawMax: 0.4, eyeRot: 0.7, sacI: L.idx.sac,
  }, acts: FROG_ACTS, seed, action: opts.action || (v === 'guard' ? 'crossArms' : v === 'drummer' ? 'drum' : 'idle') });
  c._disposables = [releaser(key)];
  c.variant = v; c.cards = !!opts.cards;
  if (v === 'drummer') c.seated = true;
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  else if (v === 'guard') c.root.scale.setScalar(1.18);
  if (v === 'suit') c.layers = suitLayer;
  return c;
}

function frogGeo(v, L, skin, skinD, cloth, W, seed, opts) {
  const b = builder(), I = L.idx;
  const belly = v === 'guest' && seed % GUEST_SKINS.length === 0 ? 0xbfe6ff : 0xf2f5c0;
  const slick = v === 'suit' ? 0.22 : 0.45;
  const sk = { gl: 0.05, ro: slick };
  // lijf
  b.ell(B.body, skin, [0, 0.36, -0.005], [0.25 * W, 0.265, 0.22], { ...sk, c2: skinD, gy: [0.12, 0.5] });
  const clothed = v === 'guard' || v === 'guest' || v === 'drummer' || v === 'player' || v === 'suit';
  b.ell(B.body, belly, [0, 0.335, 0.12], [0.19 * W, 0.2, clothed ? 0.085 : 0.11], { ...sk, gl: 0.07 });
  // bovenkop (open onderkant) + kaak
  const headTop = new THREE.SphereGeometry(1, 30, 14, 0, TAU, 0, PI * 0.56);
  b.raw(headTop, skin, { b: B.head, p: [0, 0.655, 0.02], s: [0.29, 0.2, 0.25], ...sk, c2: skinD, gy: [0.62, 0.86] });
  headTop.dispose();
  const jawG = new THREE.SphereGeometry(1, 30, 10, 0, TAU, PI * 0.5, PI * 0.5);
  b.raw(jawG, belly, { b: B.jaw, p: [0, 0.652, 0.025], s: [0.275, 0.125, 0.235], ...sk, ao: 0.25, gl: 0.12 });
  jawG.dispose();
  b.ell(B.head, 0x3a0d2c, [0, 0.647, 0.02], [0.262, 0.03, 0.222], { ro: 0.7, ao: 0 });      // gehemelte
  b.ell(B.head, 0x2a0820, [0, 0.6, -0.07], [0.235, 0.1, 0.15], { ro: 0.8, ao: 0 });         // keel: dichte donkere achterwand (geen doorkijk)
  b.ell(B.jaw, 0x7a1a3c, [0, 0.643, 0.022], [0.262, 0.016, 0.224], { ro: 0.6, ao: 0 });     // mondbodem sluit de kaak af (geen holle kom)
  { const lp = []; for (let i = 0; i <= 26; i++) { const a = -1.1 + (i / 26) * 2.2, q = Math.abs(a) / 1.1; lp.push([Math.sin(a) * 0.272, 0.645 + 0.03 * Math.pow(q, 4), 0.025 + Math.cos(a) * 0.232]); }
    b.sweep(B.jaw, belly, lp, 0.012, { rs: 5, ro: slick, gl: 0.1, ao: 0.2 }); }                 // onderlip
  b.ell(B.jaw, 0xff6f9a, [0, 0.656, 0.075], [0.13, 0.024, 0.135], { ro: 0.35, gl: 0.1 });   // tong
  b.ell(B.jaw, 0xe0507f, [0, 0.672, 0.07], [0.008, 0.008, 0.1], { ro: 0.4, seg: [6, 4] });
  // lip-lijn: grijns
  // glimlach: buisje langs de voorkant van de kop, mondhoeken krullen omhoog
  const smile = [];
  for (let i = 0; i <= 30; i++) { const a = -1.12 + (i / 30) * 2.24, q = Math.abs(a) / 1.12; smile.push([Math.sin(a) * 0.286, 0.628 + 0.05 * Math.pow(q, 4), 0.02 + Math.cos(a) * 0.252 + 0.004]); }
  b.sweep(B.head, 0x1a0614, smile, (s) => 0.011 + 0.005 * Math.sin(s * PI), { rs: 6, ro: 0.35 });
  // keelzak (opgeblazen bij kwaken; in rust verstopt in de kin)
  b.ell(I.sac, 0xffe2b0, [0, 0.585, 0.1], [0.075, 0.066, 0.066], { ro: 0.18, gl: 0.14 });
  // neusgaten, wangen
  for (const sd of SIDES) {
    b.ell(B.head, 0x1f3a20, [sd * 0.04, 0.745, 0.245], [0.012, 0.007, 0.008], { seg: [8, 6] });
    b.spot(B.head, 0xff8fa8, [0, 0.655, 0.02], [0.29, 0.2, 0.25], [sd * 0.72, 0.08, 0.62], [0.05, 0.008, 0.034], { gl: 0.15, ro: 0.5 });
  }
  // oog-koepels + ogen (goudgele iris, liggende pupil)
  const eyeIris = v === 'guest' && seed % 3 === 1 ? 0x7af0ff : 0xffc43a;
  for (const sd of SIDES) {
    b.ell(B.head, skin, [sd * 0.15, 0.8, 0.07], [0.102, 0.1, 0.095], { ...sk, c2: skinD, gy: [0.72, 0.88] });
    eyeBall(b, sd < 0 ? B.eyeL : B.eyeR, [sd * 0.15, 0.83, 0.115], 0.088, eyeIris, { iris2: 0xff8a1a, pupSx: 1.12, pupSy: 0.92, irisK: 0.64, pupK: 0.6 });
  }
  // stippen op rug en kop
  const rnd = mulberry(seed + 7);
  for (let i = 0; i < 9; i++) {
    const a = PI * 0.65 + rnd() * PI * 0.7, y = rnd() * 1.2 - 0.3;
    b.spot(B.body, skinD, [0, 0.36, -0.005], [0.25 * W, 0.265, 0.22], [Math.cos(a), y, Math.sin(a) - 0.2], 0.03 + rnd() * 0.03, { ...sk });
  }
  for (let i = 0; i < 4; i++) b.spot(B.head, skinD, [0, 0.655, 0.02], [0.29, 0.2, 0.25], [(rnd() - 0.5) * 0.9, 0.8, -0.3 - rnd() * 0.6], 0.025 + rnd() * 0.02, { ...sk });
  // armen + handen (3 vingers met ronde kussentjes)
  for (const sd of SIDES) {
    const arm = sd < 0 ? B.armL : B.armR, hand = sd < 0 ? B.handL : B.handR, x = sd * 0.235 * W;
    b.cap(arm, skin, [x, 0.47, 0.02], [x, 0.26, 0.02], 0.05 * (W > 1 ? 1.15 : 1), { ...sk });
    b.ell(hand, skin, [x, 0.25, 0.02], [0.055, 0.05, 0.045], { ...sk });
    for (let f = -1; f <= 1; f++) {
      const fx = x + f * 0.03, fz = 0.02 + (1 - Math.abs(f)) * 0.012;
      b.cap(hand, skin, [fx, 0.24, fz], [fx + f * 0.012, 0.195, fz + 0.01], 0.016, { ...sk, rs: 8 });
      b.ell(hand, 0xe8f2b8, [fx + f * 0.013, 0.187, fz + 0.012], 0.022, { ...sk, seg: [10, 7] });
    }
    b.ell(hand, 0xe8f2b8, [x - sd * 0.045, 0.255, 0.05], 0.02, { ...sk, seg: [10, 7] });   // duim
    // benen + zwemvliesvoeten
    const leg = sd < 0 ? B.legL : B.legR, foot = sd < 0 ? B.footL : B.footR, lx = sd * 0.12 * W, fx = sd * 0.13 * W;
    b.cap(leg, skin, [lx, 0.2, 0], [lx, 0.045, 0.01], 0.062, { ...sk });
    b.ell(foot, skin, [fx, 0.03, 0.06], [0.085, 0.028, 0.1], { ...sk, c2: skinD, gy: [0.0, 0.05] });
    for (let f = -1; f <= 1; f++) b.ell(foot, 0xe8f2b8, [fx + f * 0.052, 0.024, 0.15 - Math.abs(f) * 0.02], 0.024, { ...sk, s: [1, 0.6, 1], seg: [10, 7] });
  }
  // ---- outfits ----
  const cover = (col, th, k = 1.07, o = {}) => {
    const g = new THREE.SphereGeometry(1, 26, 14, 0, TAU, 0, PI * th);
    b.raw(g, col, { b: B.body, p: [0, 0.36, -0.005], s: [0.25 * W * k, 0.265 * k, 0.22 * k], ro: 0.85, ...o });
    g.dispose();
    // zoom
    b.add(new THREE.TorusGeometry(1, 0.03, 6, 30), col, { b: B.body, p: [0, 0.36 + 0.265 * k * Math.cos(PI * th), -0.005], r: [PI / 2, 0, 0], s: [0.25 * W * k * Math.sin(PI * th), 0.22 * k * Math.sin(PI * th), 0.6], ro: 0.85, ...o });
  };
  const sleeves = (col, o = {}) => { for (const sd of SIDES) b.ell(sd < 0 ? B.armL : B.armR, col, [sd * 0.235 * W, 0.44, 0.02], [0.075 * W, 0.07, 0.075], { ro: 0.85, ...o }); };
  if (v === 'guard') {
    cover(0x17131f, 0.66); sleeves(0x17131f);
    // zonnebril
    for (const sd of SIDES) {
      b.ell(B.head, 0x0b0a14, [sd * 0.15, 0.838, 0.2], [0.106, 0.086, 0.03], { ro: 0.05, me: 0.5, r: [0, sd * 0.3, 0], ao: 0 });
      b.ell(B.head, 0xa89cff, [sd * 0.15 + 0.025, 0.858, 0.226], [0.045, 0.008, 0.004], { gl: 1.0, r: [0, sd * 0.3, -0.5], ao: 0, seg: [8, 4] });
      b.cap(B.head, 0x0b0a14, [sd * 0.245, 0.84, 0.17], [sd * 0.28, 0.8, 0.0], 0.009, { ro: 0.2, me: 0.4 });
    }
    b.cap(B.head, 0x0b0a14, [-0.06, 0.84, 0.218], [0.06, 0.84, 0.218], 0.01, { ro: 0.2, me: 0.4 });
    // oortje + krulsnoer
    b.ell(B.head, 0x1a1a22, [-0.285, 0.71, 0.02], [0.02, 0.026, 0.02], { ro: 0.25, me: 0.3 });
    b.ell(B.head, 0x6af0ff, [-0.3, 0.715, 0.025], 0.006, { gl: 1.5 });
    const pts = [];
    for (let i = 0; i <= 40; i++) { const s = i / 40, a = s * TAU * 7; pts.push([-0.282 + Math.cos(a) * 0.012 + s * 0.02, 0.7 - s * 0.19, 0.0 + Math.sin(a) * 0.012 - s * 0.06]); }
    b.sweep(B.head, 0x26232e, pts, 0.004, { rs: 5, ro: 0.3, caps: false });
    // "SECURITY"-streep op de rug: gouden badge op de borst
    b.spot(B.body, 0xffd84a, [0, 0.36, -0.005], [0.26 * W, 0.275, 0.23], [-0.45, 0.45, 0.75], [0.03, 0.006, 0.03], { gl: 0.5, ro: 0.3, me: 0.8 });
  } else if (v === 'suit') {
    cover(0x14111c, 0.8, 1.045, { ro: 0.55 });
    sleeves(0x14111c, { ro: 0.55 });
    for (const sd of SIDES) b.ell(sd < 0 ? B.handL : B.handR, 0xffffff, [sd * 0.235, 0.295, 0.02], [0.058, 0.02, 0.052], { ro: 0.5 });   // manchet
    // wit overhemd (V) + revers + strikje
    b.ell(B.body, 0xfbf6ff, [0, 0.47, 0.175], [0.07, 0.12, 0.05], { ro: 0.6, r: [-0.35, 0, 0] });
    for (const sd of SIDES) b.ell(B.body, 0x221c2e, [sd * 0.075, 0.47, 0.19], [0.035, 0.13, 0.025], { ro: 0.35, r: [-0.35, 0, sd * 0.35] });
    b.ell(B.body, 0x111018, [0, 0.555, 0.205], [0.028, 0.018, 0.018], { ro: 0.3 });
    for (const sd of SIDES) b.ell(B.body, 0x111018, [sd * 0.035, 0.555, 0.2], [0.03, 0.022, 0.015], { ro: 0.3, r: [0, 0, sd * 0.3] });
    for (let i = 0; i < 2; i++) b.ell(B.body, 0xffd84a, [0, 0.3 - i * 0.07, 0.235 - i * 0.005], 0.012, { me: 1, ro: 0.25, gl: 0.2 });
    // gouden schakelketting
    const N = 15;
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1), a = -1.15 + s * 2.3;
      const x = Math.sin(a) * 0.17, z = 0.06 + Math.cos(a) * 0.15, y = 0.575 - Math.cos(a * 1.0) * 0.09;
      b.add(new THREE.TorusGeometry(0.016, 0.006, 4, 8), 0xffc83a, { b: B.body, p: [x, y, z], r: [0, a + (i % 2) * PI / 2, 0.3], me: 1, ro: 0.22, gl: 0.18 });
    }
    b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 20), 0xffd84a, { b: B.body, p: [0, 0.45, 0.235], r: [PI / 2 - 0.3, 0, 0], me: 1, ro: 0.2, gl: 0.25 });
    b.ell(B.body, 0x3ff0a0, [0, 0.452, 0.242], 0.012, { gl: 1.2, ro: 0.1 });
    // glad achterovergekamde kuif
    b.ell(B.head, 0x123426, [0, 0.83, -0.06], [0.13, 0.06, 0.16], { ro: 0.12, r: [-0.25, 0, 0] });
    b.ell(B.head, 0x123426, [0, 0.86, 0.03], [0.09, 0.05, 0.1], { ro: 0.12, r: [-0.4, 0, 0] });
    b.ell(B.head, 0x2a6a4a, [0.03, 0.885, 0.02], [0.05, 0.012, 0.07], { ro: 0.1, gl: 0.2, r: [-0.4, 0, 0] });
    // pinkring
    b.add(new THREE.TorusGeometry(0.016, 0.006, 6, 12), 0xffc83a, { b: B.handR, p: [0.235 + 0.03, 0.215, 0.035], r: [PI / 2, 0, 0], me: 1, ro: 0.2 });
    // lelie-glas (links) met groen glimmend drankje
    lilyGlass(b, I.propL, [-0.235, 0.2, 0.06]);
    // munt (rechts) om mee te knippen
    b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.007, 18), 0xffd84a, { b: I.coin, p: [0.235, 0.24, 0.07], r: [PI / 2, 0, 0], me: 1, ro: 0.2, gl: 0.3 });
  } else if (v === 'guest') {
    const style = (seed >> 5) % 3;
    if (style === 0) {     // bloemetjeshemd
      cover(cloth, 0.62); sleeves(cloth);
      const r2 = mulberry(seed);
      for (let i = 0; i < 12; i++) { const a = r2() * TAU, y = r2() * 0.9 - 0.15; b.spot(B.body, 0xffffff, [0, 0.36, -0.005], [0.262 * W, 0.277, 0.232], [Math.cos(a), y + 0.25, Math.sin(a)], 0.022, { gl: 0.25, ro: 0.8 }); }
    } else if (style === 1) {   // jurkje + kraaltjes
      const g = new THREE.CylinderGeometry(0.2, 0.3, 0.22, 24, 1, true);
      b.raw(g, cloth, { b: B.body, p: [0, 0.24, 0], ro: 0.6, gl: 0.08 }); g.dispose();
      cover(cloth, 0.55, 1.03, { ro: 0.6 });
      for (let i = 0; i < 13; i++) { const a = -1.3 + i * 0.2; b.ell(B.body, GUEST_CLOTH[i % 6], [Math.sin(a) * 0.17, 0.58 - Math.cos(a) * 0.07, 0.07 + Math.cos(a) * 0.14], 0.016, { gl: 0.5, ro: 0.2, seg: [8, 6] }); }
    } else {                    // vestje + strik
      cover(0xfbf6ff, 0.58, 1.03); sleeves(0xfbf6ff);
      for (const sd of SIDES) b.ell(B.body, cloth, [sd * 0.13, 0.4, 0.14], [0.11, 0.17, 0.09], { ro: 0.7, r: [0, sd * 0.5, sd * 0.12] });
      for (const sd of SIDES) b.ell(B.body, 0xff4d6d, [sd * 0.04, 0.555, 0.2], [0.04, 0.026, 0.018], { ro: 0.4, r: [0, 0, sd * 0.3] });
      b.ell(B.body, 0xff4d6d, [0, 0.555, 0.21], 0.016, { ro: 0.4 });
    }
    // feesthoedje of bloem
    if ((seed >> 2) % 2) {
      b.add(new THREE.ConeGeometry(0.07, 0.17, 16), GUEST_CLOTH[(seed >> 4) % 6], { b: B.head, p: [0.05, 0.92, -0.04], r: [-0.15, 0, -0.25], gl: 0.2, ro: 0.5 });
      b.ell(B.head, 0xfff1a8, [0.072, 1.0, -0.052], 0.025, { gl: 0.8 });
    } else {
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; b.ell(B.head, 0xff9ad5, [-0.22 + Math.cos(a) * 0.03, 0.76, 0.0 + Math.sin(a) * 0.03], [0.026, 0.012, 0.026], { r: [0.5, 0, -0.6], gl: 0.3 }); }
      b.ell(B.head, 0xffe066, [-0.225, 0.77, 0.0], 0.018, { gl: 0.7 });
    }
  } else if (v === 'drummer') {
    cover(0xff8a3a, 0.6); sleeves(0xff8a3a);
    b.spot(B.body, 0xfff1a8, [0, 0.36, -0.005], [0.262, 0.277, 0.232], [0, 0.35, 1], [0.06, 0.008, 0.06], { gl: 0.5, ro: 0.7 });
    // halsdoek + zweetbandjes
    b.add(new THREE.TorusGeometry(1, 0.2, 8, 28), 0xe8344e, { b: B.body, p: [0, 0.6, 0.0], r: [PI / 2 + 0.12, 0, 0], s: [0.19, 0.17, 0.2], ro: 0.8 });
    b.add(new THREE.ConeGeometry(0.07, 0.12, 3), 0xe8344e, { b: B.body, p: [0, 0.54, 0.2], r: [PI + 0.35, 0, 0], s: [1.3, 1, 0.35], ro: 0.8 });
    for (let i = 0; i < 7; i++) { const a = -1.2 + i * 0.4; b.ell(B.body, 0xffffff, [Math.sin(a) * 0.195, 0.6 - Math.cos(a) * 0.0 + 0.01, Math.cos(a) * 0.175 + 0.02], 0.008, { seg: [6, 4] }); }
    for (const sd of SIDES) b.add(new THREE.TorusGeometry(0.05, 0.02, 6, 14), 0xffd84a, { b: sd < 0 ? B.handL : B.handR, p: [sd * 0.235, 0.29, 0.02], r: [PI / 2, 0, 0], ro: 0.9 });
    // drumstokken
    for (const [bn, x] of [[I.propR, 0.235], [I.propL, -0.235]]) b.cap(bn, 0xf3d7a6, [x, 0.21, 0.04], [x, 0.21, 0.36], 0.011, { ro: 0.5, cyl: true, r2: 0.007 });
    drumKit(b, I);
  } else if (v === 'player') {
    cover(0xfbf6ff, 0.6, 1.03); sleeves(0xfbf6ff);
    for (const sd of SIDES) b.ell(B.body, 0x6a3fc0, [sd * 0.13, 0.4, 0.14], [0.11, 0.17, 0.09], { ro: 0.7, r: [0, sd * 0.5, sd * 0.12] });
    // groene dealer-klep
    const g = new THREE.CylinderGeometry(0.3, 0.3, 0.03, 30, 1, true, -0.9, 1.8);
    b.raw(g, 0x2fd07a, { b: B.head, p: [0, 0.79, 0.0], ro: 0.4, gl: 0.25 }); g.dispose();
    b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.008, 24, 1, false, -0.9, 1.8), 0x2fd07a, { b: B.head, p: [0, 0.776, 0.2], r: [0.25, 0, 0], s: [1.3, 1, 0.65], ro: 0.4, gl: 0.3 });
  } else if (v === 'king') {
    // Kikkerkoning: kroon + Snufs regenboogsjaal
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      b.add(new THREE.ConeGeometry(0.025, 0.07, 6), 0xffd84a, { b: B.head, p: [Math.sin(a) * 0.09, 0.91, -0.02 + Math.cos(a) * 0.09], me: 1, ro: 0.2, gl: 0.25 });
      b.ell(B.head, [0xff4d6d, 0x3ff0d0, 0x7a4cff][i % 3], [Math.sin(a) * 0.09, 0.95, -0.02 + Math.cos(a) * 0.09], 0.011, { gl: 1.0, ro: 0.1, seg: [8, 6] });
    }
    b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 24, 1, true), 0xffc83a, { b: B.head, p: [0, 0.87, -0.02], me: 1, ro: 0.2, gl: 0.2 });
    const rain = [0xff4d6d, 0xff9b3a, 0xffd84a, 0x5ae06a, 0x3fb8ff, 0x8a5cff];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; b.ell(B.body, rain[i % 6], [Math.sin(a) * 0.205, 0.575, Math.cos(a) * 0.17], [0.05, 0.04, 0.05], { ro: 0.9, r: [0, a, 0] }); }
    for (let i = 0; i < 6; i++) b.ell(B.body, rain[i], [0.1, 0.53 - i * 0.045, 0.2 + i * 0.004], [0.04, 0.026, 0.02], { ro: 0.9 });
    // tong (schaalt in z vanaf de kaak) + plakkerige punt
    b.cap(I.tongue, 0xff5f8f, [0, 0.635, 0.12], [0, 0.635, 1.12], 0.028, { ro: 0.25, gl: 0.1, cyl: true });
    b.ell(I.tip, 0xff3f7f, [0, 0.635, 0.12], 0.055, { ro: 0.15, gl: 0.2 });
  }
  if (opts.cards) cardFan(b, I.propL, [-0.235, 0.21, 0.06]);
  // kaartlezer (in rust onzichtbaar: bot-schaal 0)
  if (v === 'guard') {
    b.add(new THREE.BoxGeometry(0.07, 0.12, 0.025), 0x24202e, { b: I.propR, p: [0.235 * W, 0.2, 0.07], ro: 0.3, me: 0.3 });
    b.add(new THREE.BoxGeometry(0.05, 0.035, 0.004), 0x6af0ff, { b: I.propR, p: [0.235 * W, 0.225, 0.084], gl: 0.9, ro: 0.1 });
    b.ell(I.led, 0x4dff7a, [0.235 * W, 0.17, 0.085], 0.009, { gl: 2.0, seg: [8, 6] });
  }
  return b.build();
}
function lilyGlass(b, bone, p) {
  const [x, y, z] = p;
  b.cap(bone, 0xe8f6ff, [x, y - 0.03, z + 0.02], [x, y + 0.03, z + 0.02], 0.004, { cyl: true, ro: 0.1, gl: 0.3 });
  b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 16), 0xe8f6ff, { b: bone, p: [x, y - 0.03, z + 0.02], ro: 0.1, gl: 0.3 });
  b.add(new THREE.ConeGeometry(0.05, 0.06, 18, 1, true), 0xdff4ff, { b: bone, p: [x, y + 0.06, z + 0.02], r: [PI, 0, 0], ro: 0.08, gl: 0.35 });
  b.add(new THREE.ConeGeometry(0.042, 0.048, 18), 0x5aff9a, { b: bone, p: [x, y + 0.064, z + 0.02], r: [PI, 0, 0], ro: 0.1, gl: 0.9 });
  b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.004, 14, 1, false, 0.3, 5.6), 0x3fae5a, { b: bone, p: [x + 0.03, y + 0.092, z + 0.02], r: [0, 0, 0.3], ro: 0.5, gl: 0.15 });
}
function cardFan(b, bone, p) {
  const [x, y, z] = p, cols = [0xffffff, 0xfff4e8, 0xffffff];
  for (let i = 0; i < 3; i++) {
    const a = (i - 1) * 0.3;
    b.add(new THREE.BoxGeometry(0.055, 0.08, 0.003), cols[i], { b: bone, p: [x + Math.sin(a) * 0.03, y + 0.045 + Math.cos(a) * 0.01, z + 0.03 + i * 0.003], r: [-0.35, 0, -a], ro: 0.5, gl: 0.2 });
    b.ell(bone, i === 1 ? 0xff4d6d : 0x1d1240, [x + Math.sin(a) * 0.045, y + 0.06 + Math.cos(a) * 0.016, z + 0.036 + i * 0.003], [0.008, 0.01, 0.002], { gl: 0.3, seg: [6, 4] });
  }
}
function drumKit(b, I) {
  const kit = I.kit, wood = 0x7a4cff, woodD = 0x4a2aa0, chrome = 0xd8d4f0;
  // kruk (top op 0.26)
  b.add(new THREE.CylinderGeometry(0.15, 0.14, 0.06, 20), 0xff4d6d, { b: kit, p: [0, 0.23, -0.02], ro: 0.5 });
  b.add(new THREE.CylinderGeometry(0.025, 0.05, 0.2, 8), chrome, { b: kit, p: [0, 0.1, -0.02], me: 0.9, ro: 0.3 });
  // basdrum (vel naar voren, gloeiend logo)
  const K = [0, 0.17, 0.56];
  b.add(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 28), wood, { b: I.kick, p: K, r: [PI / 2, 0, 0], ro: 0.3, gl: 0.08, c2: woodD, gy: [0, 0.3] });
  for (const dz of [-0.1, 0.1]) b.add(new THREE.TorusGeometry(0.172, 0.012, 6, 30), chrome, { b: I.kick, p: [K[0], K[1], K[2] + dz], me: 0.9, ro: 0.25 });
  b.add(new THREE.CylinderGeometry(0.165, 0.165, 0.004, 28), 0xf4f0ff, { b: I.kick, p: [K[0], K[1], K[2] + 0.101], r: [PI / 2, 0, 0], ro: 0.6 });
  b.add(new THREE.TorusGeometry(0.08, 0.012, 6, 24), 0x3ff0d0, { b: I.kick, p: [K[0], K[1], K[2] + 0.104], gl: 1.2 });
  b.ell(I.kick, 0xff6ad5, [K[0], K[1], K[2] + 0.104], [0.035, 0.035, 0.004], { gl: 1.0 });
  // snare (chroom) + tom
  for (const [bn, x, y, z, r, col] of [[I.snare, -0.13, 0.46, 0.36, 0.11, 0xe8e4ff], [I.kit, 0.1, 0.55, 0.45, 0.09, wood]]) {
    b.add(new THREE.CylinderGeometry(r, r, 0.08, 24), col, { b: bn, p: [x, y, z], r: [-0.3, 0, 0], ro: 0.3, me: col === wood ? 0 : 0.7, gl: 0.05 });
    b.add(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.004, 24), 0xfaf8ff, { b: bn, p: [x, y + 0.04 * Math.cos(0.3), z + 0.04 * Math.sin(0.3)], r: [-0.3, 0, 0], ro: 0.7 });
    b.add(new THREE.TorusGeometry(r, 0.008, 5, 24), chrome, { b: bn, p: [x, y + 0.04 * Math.cos(0.3), z + 0.04 * Math.sin(0.3)], r: [PI / 2 - 0.3, 0, 0], me: 0.9, ro: 0.25 });
    b.cap(I.kit, chrome, [x, 0, z + 0.02], [x, y - 0.04, z], 0.009, { me: 0.9, ro: 0.3, cyl: true });
  }
  // hi-hat + crash (goud)
  for (const [bn, x, y, z, r] of [[I.hat, 0.33, 0.6, 0.3, 0.11], [I.crash, -0.36, 0.85, 0.42, 0.15]]) {
    b.add(new THREE.CylinderGeometry(r * 0.15, r, 0.018, 26), 0xffc83a, { b: bn, p: [x, y, z], me: 1, ro: 0.25, gl: 0.18 });
    if (bn === I.hat) b.add(new THREE.CylinderGeometry(r, r * 0.15, 0.018, 26), 0xffc83a, { b: kit, p: [x, y - 0.03, z], me: 1, ro: 0.25, gl: 0.18 });
    b.cap(I.kit, chrome, [x, 0, z], [x, y - 0.01, z], 0.008, { me: 0.9, ro: 0.3, cyl: true });
  }
}

function suitLayer(c, dt) { }

const FROG_ACTS = {
  croak(c, o, u, t) {
    // inademen (lijf zakt in, kop omlaag) -> keelzak bolt op en trilt -> loslaten met een knikje
    const s = c.sp, k = s.k;
    (c.seated ? ACTS.idle : ACTS.idle)(c, o, u, t);
    const cyc = fr(u / 1.25), inh = env(cyc / 0.22, 0.4, 0.8), inflate = Math.sin(clamp((cyc - 0.15) / 0.6, 0, 1) * PI), rel = hit(clamp((cyc - 0.75) / 0.25, 0, 1), 5) * (cyc > 0.75 ? 1 : 0);
    const sac = c.L.idx.sac, wob = 1 + 0.05 * Math.sin(u * 46) * inflate;
    S(o, sac, (1 + inflate * 1.7) * wob, (1 + inflate * 1.45) * wob, (1 + inflate * 1.45) * wob);
    P(o, sac, 0, -inflate * 0.05, inflate * 0.09);
    S(o, B.body, 1 + inflate * 0.05 - inh * 0.03, 1 - inflate * 0.02 + inh * 0.04, 1 + inflate * 0.05 - inh * 0.03);
    R(o, B.head, 0.1 * inh - 0.2 * inflate + 0.12 * rel, 0, 0); P(o, B.body, 0, -0.01 * k * rel, 0); c._eyeOpen = 1 - inflate * 0.6;
    const n = (u / 1.25) | 0; if (cyc > 0.3 && c.fired !== n + 1) { c.fired = n + 1; c.fire('croak', c._ao); }
  },
  idle(c, o, u, t) {
    ACTS.idle(c, o, u, t);
    // af en toe een klein kwaakje (eigen moment per kikker); keel klopt zacht mee met de adem
    const sac = c.L.idx.sac, ph = fr(t / (5.2 + 3 * h1(c.seed)) + c.seed * 0.13);
    const inflate = ph < 0.12 ? Math.sin(ph / 0.12 * PI) * 0.8 : 0, pu = 1 + 0.12 * Math.max(0, Math.sin(t * 3.4 + c.seed));
    S(o, sac, (1 + inflate * 1.0) * pu, (1 + inflate * 0.9) * pu, (1 + inflate * 0.9) * pu); P(o, sac, 0, -inflate * 0.035, inflate * 0.07);
    if (c.variant === 'suit') suitIdle(c, o, u, t);
    else if (c.variant === 'guard') S(o, c.L.idx.propR, 0, 0, 0);
  },
  crossArms(c, o, u, t) { ACTS.crossArms(c, o, u, t); S(o, c.L.idx.propR, 0, 0, 0); const sac = c.L.idx.sac, pu = 1 + 0.12 * Math.max(0, Math.sin(t * 3.4 + c.seed)); S(o, sac, pu, pu, pu); },
  talk(c, o, u, t) {
    ACTS.talk(c, o, u, t);
    if (c.variant === 'guard') S(o, c.L.idx.propR, 0, 0, 0);
    if (c.variant === 'suit') {   // gladde maffia-kikker: glas rustig in de linkerhand, walst het drankje
      const s = c.sp, A = s.AL;
      H(o, c, -1, s.S[0] + A * 0.05 + 0.01 * Math.cos(t * 3), s.S[1] - A * 0.45, s.S[2] + A * 0.55 + 0.01 * Math.sin(t * 3)); HR(o, c, -1, -1.3, 0, 0.2);
      c._eyeOpen = 0.7;
    }
  },
  scan(c, o, u, t) {
    // 1) greep naar de heup (aanloop)  2) lezer naar voren met doorschieten  3) aandachtig lezen, kleine veeg
    // 4) PIEP: groen lampje, knikje terug  5) goedkeurend knikken + linkerhand wijst "loop maar door"
    const s = c.sp, A = s.AL, k = s.k, idx = c.L.idx;
    lower(o, c); breathe(o, c, t, 0.8);
    const grab = env(u / 0.42, 0.45, 0.8), up = sst(0.3, 0.7, u), over = Math.sin(sst(0.5, 0.95, u) * PI) * 0.1, sweep = sst(0.8, 1.3, u), ok = sst(1.5, 1.8, u);
    const beep = u > 1.35, rc = beep ? hit(clamp((u - 1.35) / 0.4, 0, 1), 5) : 0, nod = ok * Math.max(0, Math.sin((u - 1.6) * 7)) * (u < 2.9 ? 1 : 0);
    handRest(o, c, 1, 0.1, 0.05);
    lH(o, c, 1, s.S[0] * 0.9, s.S[1] - A * 0.85, s.S[2] - A * 0.35, grab * (1 - up));
    lH(o, c, 1, s.S[0] * 0.3 - 0.02 * Math.sin(sweep * TAU) * k, s.S[1] + A * (0.35 + over) + 0.03 * Math.sin(sweep * PI) * k - rc * 0.02 * k, s.S[2] + A * (1.35 + over), up); lHR(o, c, 1, -1.55, 0, 0, up);
    H(o, c, -1, s.S[0] * 0.5, s.S[1] - A * 0.55, s.fz + 0.04); HR(o, c, -1, -1.2, 0, -1);
    lH(o, c, -1, s.S[0] + A * 0.75, s.S[1] - A * 0.15, s.S[2] + A * 0.35, ok * env(clamp((u - 1.5) / 2.2, 0, 1), 0.15, 0.8)); lHR(o, c, -1, -1.3, 0, 1.2, ok);
    R(o, B.head, 0.28 * up * (1 - ok) - 0.08 * grab * (1 - up) - 0.1 * rc + 0.16 * nod, -0.2 * grab * (1 - up), 0); R(o, B.body, 0.09 * up - 0.04 * rc, -0.1 * grab * (1 - up), 0);
    P(o, B.body, 0, -0.012 * k * grab * (1 - up), 0.02 * k * up);
    const show = sst(0.3, 0.42, u);
    S(o, idx.propR, show, show, show);
    const led = beep ? 1 + 0.3 * Math.sin(t * 20) : 0;
    S(o, idx.led, led, led, led);
    c.tly = 0.2 * up * (1 - ok);
    if (beep && c.fired < 1) { c.fired = 1; c.fire('beep', c._ao); }
    if (u > 1.6) mouth(o, c, (0.3 + 0.2 * Math.sin(t * 9)) * env(clamp((u - 1.6) / 1.4, 0, 1), 0.1, 0.8));
  },
  drum(c, o, u, t) {
    const s = c.sp, A = s.AL, k = s.k, ph = c.ph, bn = c.bn, I = c.L.idx;
    c.seated = true;
    legsSit(o, c);
    P(o, B.root, 0, 0.11 + 0.16, -0.02);   // op de kruk (kruk-top ≈ 0.26)
    // 8ste-noten hi-hat (rechts), snare op 2 en 4 (links), crash elke 8 tellen
    const e8 = fr(ph * 2), hatHit = hit(e8, 9);
    const crashBeat = (bn % 8) === 0, preCrash = (bn % 8) === 7 ? sst(0.4, 1, ph) : 0;
    const snareBeat = (bn & 1) === 1;
    const sH = Math.pow(Math.sin(e8 * PI), 0.6);   // stok veert op tussen de tikken, valt snel op de tel
    const cr = crashBeat ? hit(ph, 2.2) : 0;
    P(o, B.body, 0, -hit(ph) * 0.018 - 0.006 * hit(fr(ph + 0.5), 8), 0);
    R(o, B.body, 0.05 * hit(ph, 5), -0.3 * Math.max(cr, preCrash) + 0.06 * Math.sin((bn + ph) * PI), 0.05 * Math.sin((bn + ph) * PI));
    R(o, B.head, 0.2 * hit(ph, 5) - 0.06, 0.15 * Math.sin((bn + ph) * PI * 0.5) - 0.2 * Math.max(cr, preCrash), Math.sin((bn + ph) * PI) * 0.1);
    mouth(o, c, 0.25 + 0.3 * hit(ph)); c._eyeOpen = 0.65 - 0.3 * cr;
    // stokken steken 0.34 m naar voren uit de hand; rx > 0 = punt omlaag (slag)
    Hroot(o, c, 1, 0.24, 0.66 + 0.05 * sH, 0.0); HR(o, c, 1, 0.22 * hatHit - 0.5 * sH, -0.1, 0);
    { const w = Math.max(crashBeat ? 1 - sst(0.55, 0.95, ph) : 0, preCrash), hh = crashBeat ? hit(ph, 5) : 0; const kb = B.body * 9;
      lH(o, c, 1, -0.27 - o[kb] - o[0], 0.93 + 0.07 * (1 - hh) - o[kb + 1] - o[1], 0.1 - o[kb + 2] - o[2], w); lHR(o, c, 1, 0.25 * hh - 0.5 * (1 - hh), 0.45, 0, w); }
    const sh = snareBeat ? hit(ph, 8) : 0, wind = snareBeat ? 0 : sst(0.4, 1, ph);
    Hroot(o, c, -1, -0.12, 0.56 + 0.03 * (1 - sh) + 0.07 * wind, 0.03); HR(o, c, -1, 0.16 * sh - 0.3 * (1 - sh) - 0.5 * wind, 0.1, 0);
    // basdrum puls (op 1 en 3), crash wiebelt na, hi-hat tikt
    const kick = (bn & 1) === 0 ? hit(ph, 9) : 0;
    S(o, I.kick, 1 + kick * 0.04, 1 + kick * 0.04, 1);
    const cw = hit(fr((bn % 8 + ph) / 8), 1.6);
    R(o, I.crash, Math.sin(t * 13) * 0.3 * cw, 0, Math.cos(t * 11) * 0.15 * cw);
    P(o, I.hat, 0, -0.012 * hatHit, 0);
    P(o, I.snare, 0, -0.008 * sh, 0);
    // voet trapt de basdrum
    P(o, B.footR, 0, 0.025 * (1 - kick) * sst(0.3, 1, ph + ((bn & 1) ? 0 : 1)), 0); R(o, B.footR, -0.6 + 0.45 * kick, 0, 0);
    R(o, B.footL, -0.5 + 0.2 * hatHit, 0, 0);   // hi-hat-voet tikt de 8sten mee
    S(o, I.propR, 1, 1, 1); S(o, I.propL, 1, 1, 1);
    if (hatHit > 0.95 && !c._hf) { c._hf = 1; c.fire('hit', c._ao); } else if (hatHit < 0.5) c._hf = 0;
    c._fl = 0.25;
  },
};
function suitIdle(c, o, u, t) {
  const s = c.sp, A = s.AL, k = s.k, I = c.L.idx;
  // munt knippen: duim zakt (aanloop) -> tik omhoog -> ogen volgen de munt -> vangen met een veertje -> tevreden knikje.
  // Tussendoor rolt de hand de munt; het glas in de linkerhand walst (en soms een slokje: fidget 10).
  const cyc = fr(t / 3.4 + 0.3), ant = env(cyc / 0.07, 0.4, 0.8), fl = clamp((cyc - 0.06) / 0.34, 0, 1), up = Math.sin(fl * PI) * (cyc > 0.06 ? 1 : 0);
  const cat = cyc > 0.4 ? hit(clamp((cyc - 0.4) / 0.12, 0, 1), 4) : 0, flick = cyc > 0.06 && cyc < 0.11 ? 1 : 0;
  H(o, c, 1, s.S[0] * 0.75, s.S[1] - A * 0.62 - ant * 0.015 + flick * 0.025 - cat * 0.02 + 0.004 * Math.sin(t * 5), s.fz + 0.02);
  HR(o, c, 1, -1.1 - 0.25 * flick + 0.2 * cat, 0, -0.3);
  if (cat > 0.3) S(o, B.handR, 1.12, 0.85, 1.12);
  P(o, I.coin, 0, up * 0.3, 0); R(o, I.coin, fl * TAU * 4, 0, cyc > 0.4 ? Math.sin(t * 5) * 0.4 : 0);
  H(o, c, -1, s.S[0] + A * 0.05 + 0.008 * Math.cos(t * 2.4), s.S[1] - A * 0.45, s.S[2] + A * 0.55 + 0.008 * Math.sin(t * 2.4)); HR(o, c, -1, -1.3 + 0.05 * Math.sin(t * 2.4), 0, 0.2 + 0.05 * Math.cos(t * 2.4));
  R(o, B.head, -0.05 - up * 0.2 + cat * 0.1, 0.06 * up, 0.06); c.tly = -0.22 * up + 0.05; if (up > 0.1) { c.tlx = 0.12; c.lookT = 0.2; } c._eyeOpen = 0.72 + 0.2 * up;
  mouth(o, c, 0.06 + 0.1 * cat);
  R(o, B.body, -0.05, 0, 0);
  fidget(c, o, t, FID_SUIT);
}

// ===========================================================================
// KEVER met luit
// ===========================================================================
export function makeBeetle(opts = {}) {
  const shell = opts.color ?? 0x2ad0b8;
  const at = {
    root: [0, 0, 0], body: [0, 0.36, 0], head: [0, 0.56, 0.04], jaw: [0, 0.605, 0.18],
    eyeL: [-0.06, 0.67, 0.14], eyeR: [0.06, 0.67, 0.14],
    armL: [-0.16, 0.48, 0.07], handL: [-0.16, 0.3, 0.07], armR: [0.16, 0.48, 0.07], handR: [0.16, 0.3, 0.07],
    legL: [-0.085, 0.18, 0.0], footL: [-0.09, 0.04, 0.01], legR: [0.085, 0.18, 0.0], footR: [0.09, 0.04, 0.01],
  };
  const extra = [['antL', 'head', -0.04, 0.74, 0.1], ['antR', 'head', 0.04, 0.74, 0.1], ['lute', 'body', 0, 0.36, 0.2]];
  const L = rigLayout(at, extra), I = L.idx;
  const key = 'beetle:' + shell + ':' + (opts.instrument || 'lute');
  const e = cached(key, () => {
    const b = builder();
    const shellD = new THREE.Color(shell).offsetHSL(0.12, 0, -0.18).getHex(), dark = 0x2a2468, darkL = 0x463d9a;
    const shG = { ro: 0.22, me: 0.35, gl: 0.08 };
    // schild (2 vleugelschilden) + buik
    for (const sd of SIDES) b.ell(B.body, shell, [sd * 0.085, 0.38, -0.05], [0.115, 0.25, 0.19], { ...shG, c2: shellD, gy: [0.15, 0.6], r: [0.1, 0, -sd * 0.08] });
    b.ell(B.body, 0x1a1640, [0, 0.38, -0.04], [0.03, 0.24, 0.17], { ro: 0.4 });
    b.ell(B.body, 0xf0a850, [0, 0.36, 0.09], [0.15, 0.2, 0.09], { ro: 0.55, c2: 0xd07a30, gy: [0.2, 0.5], gl: 0.06 });
    for (let i = 0; i < 4; i++) b.ell(B.body, 0xc06a28, [0, 0.27 + i * 0.055, 0.17], [0.11 - i * 0.008, 0.005, 0.02], { ro: 0.6 });
    for (const sd of SIDES) for (let i = 0; i < 3; i++) b.spot(B.body, 0xfff1a8, [sd * 0.085, 0.38, -0.05], [0.115, 0.25, 0.19], [sd * 0.3, 0.5 - i * 0.4, -0.9], 0.014, { gl: 1.0, ro: 0.2 });
    // kleine middenpootjes
    for (const sd of SIDES) b.cap(B.body, dark, [sd * 0.15, 0.32, 0.05], [sd * 0.22, 0.26, 0.09], 0.016, { ro: 0.4 });
    // kop + hoorn
    b.ell(B.head, 0x5a4fd0, [0, 0.645, 0.08], [0.13, 0.115, 0.115], { ro: 0.3, me: 0.15, gl: 0.06, c2: 0x2a2468, gy: [0.55, 0.74] });
    const horn = [];
    for (let i = 0; i <= 10; i++) { const s = i / 10; horn.push([0, 0.73 + s * 0.11 + Math.sin(s * 2) * 0.01, 0.13 + Math.sin(s * 1.6) * 0.05 - s * s * 0.04]); }
    b.sweep(B.head, darkL, horn, (s) => 0.034 * (1 - s * 0.75), { ro: 0.25, me: 0.3, tipR: 0.012 });
    for (const sd of SIDES) {
      eyeBall(b, sd < 0 ? B.eyeL : B.eyeR, [sd * 0.06, 0.67, 0.14], 0.055, 0x7ae7ff, { iris2: 0x2a7aff });
      b.spot(B.head, 0xff8fb8, [0, 0.645, 0.08], [0.13, 0.115, 0.115], [sd * 0.75, -0.35, 0.6], [0.025, 0.004, 0.018], { gl: 0.3 });
      b.ell(B.head, 0x120e2a, [sd * 0.066, 0.74, 0.17], [0.028, 0.007, 0.01], { r: [0, 0, sd * -0.3] });
    }
    b.ell(B.jaw, 0x7a1a3a, [0, 0.605, 0.18], [0.03, 0.01, 0.01], { seg: [10, 6] });
    // antennes met lichtbolletjes
    for (const sd of SIDES) {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const s = i / 10; pts.push([sd * (0.04 + s * 0.07), 0.74 + s * 0.14 - s * s * 0.04, 0.1 + s * 0.05]); }
      b.sweep(sd < 0 ? I.antL : I.antR, darkL, pts, 0.008, { ro: 0.4, tipColor: 0xffd84a, tipR: 0.022, tipGl: 1.1 });
    }
    // armen, klauwhandjes, beentjes, voetjes
    for (const sd of SIDES) {
      const x = sd * 0.16;
      b.cap(sd < 0 ? B.armL : B.armR, dark, [x, 0.48, 0.07], [x, 0.3, 0.07], 0.024, { ro: 0.35 });
      const hand = sd < 0 ? B.handL : B.handR;
      b.ell(hand, darkL, [x, 0.29, 0.07], [0.038, 0.036, 0.032], { ro: 0.35 });
      for (let f = -1; f <= 1; f++) b.cap(hand, darkL, [x + f * 0.02, 0.28, 0.08], [x + f * 0.026, 0.25, 0.09], 0.011, { ro: 0.35, rs: 6 });
      const lx = sd * 0.085;
      b.cap(sd < 0 ? B.legL : B.legR, dark, [lx, 0.18, 0], [sd * 0.09, 0.04, 0.01], 0.028, { ro: 0.35 });
      b.ell(sd < 0 ? B.footL : B.footR, darkL, [sd * 0.09, 0.03, 0.035], [0.045, 0.03, 0.065], { ro: 0.35 });
    }
    // luit (oorsprong = bot 'lute', klankkast naar voren, hals naar +Y)
    luteGeo(b, I.lute, [0, 0.36, 0.2]);
    return { geo: b.build() };
  });
  const c = new Creature('beetle', L, e.geo, { spec: {
    k: 0.8, S: [0.16, 0.12, 0.07], AL: 0.18, hip: [0.085, 0.18, 0], LL: 0.14, footY: 0.04, fz: 0.18, butt: 0.13, mouth: 'scale', mouthOpen: 2.5, eyeRot: 0.6,
  }, acts: BAND_ACTS, layers: antennaLayer, action: opts.action || 'play' });
  c._disposables = [releaser(key)]; c.instrument = 'lute';
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  return c;
}
function luteGeo(b, bone, p) {
  const [x, y, z] = p;
  const bowl = new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, PI / 2);
  b.raw(bowl, 0xb8703a, { b: bone, p: [x, y, z], r: [-PI / 2, 0, 0], s: [0.1, 0.06, 0.13], ro: 0.35, c2: 0x7a3f1c, gy: [y - 0.12, y + 0.1] });
  bowl.dispose();
  // ribbels
  for (let i = -2; i <= 2; i++) b.ell(bone, 0x8a4a22, [x + i * 0.035, y, z - 0.035], [0.004, 0.12 - Math.abs(i) * 0.02, 0.025], { ro: 0.4 });
  b.ell(bone, 0xf0c78a, [x, y, z + 0.002], [0.098, 0.128, 0.004], { ro: 0.5 });
  b.add(new THREE.TorusGeometry(0.03, 0.006, 6, 20), 0x5a2a12, { b: bone, p: [x, y + 0.02, z + 0.006], ro: 0.5 });
  b.ell(bone, 0x2a1408, [x, y + 0.02, z + 0.004], [0.026, 0.026, 0.002], { ro: 0.8 });
  b.add(new THREE.BoxGeometry(0.05, 0.012, 0.012), 0x5a2a12, { b: bone, p: [x, y - 0.075, z + 0.009], ro: 0.4 });
  // hals + kam
  b.add(new THREE.BoxGeometry(0.032, 0.21, 0.018), 0x6a3418, { b: bone, p: [x, y + 0.215, z - 0.004], ro: 0.4 });
  b.add(new THREE.BoxGeometry(0.036, 0.09, 0.016), 0x4a240e, { b: bone, p: [x, y + 0.35, z - 0.035], r: [-0.9, 0, 0], ro: 0.4 });
  for (let i = 0; i < 3; i++) for (const sd of SIDES) b.cap(bone, 0xffd84a, [x + sd * 0.018, y + 0.33 + i * 0.025, z - 0.022 - i * 0.025], [x + sd * 0.034, y + 0.33 + i * 0.025, z - 0.022 - i * 0.025], 0.005, { me: 1, ro: 0.3, gl: 0.2, rs: 6 });
  for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.0022, 0.39, 0.0022), 0xfff1c8, { b: bone, p: [x - 0.0105 + i * 0.007, y + 0.12, z + 0.009], gl: 0.6, ro: 0.2 });
}

// ===========================================================================
// MOT met fluit
// ===========================================================================
export function makeMoth(opts = {}) {
  const fur = opts.color ?? 0xf1e0ff;
  const at = {
    root: [0, 0, 0], body: [0, 0.36, 0], head: [0, 0.56, 0.02], jaw: [0, 0.625, 0.135],
    eyeL: [-0.066, 0.675, 0.095], eyeR: [0.066, 0.675, 0.095],
    armL: [-0.13, 0.48, 0.05], handL: [-0.13, 0.31, 0.05], armR: [0.13, 0.48, 0.05], handR: [0.13, 0.31, 0.05],
    legL: [-0.07, 0.18, 0.0], footL: [-0.075, 0.04, 0.01], legR: [0.07, 0.18, 0.0], footR: [0.075, 0.04, 0.01],
  };
  const extra = [['antL', 'head', -0.04, 0.75, 0.07], ['antR', 'head', 0.04, 0.75, 0.07], ['wUL', 'body', -0.06, 0.48, -0.12], ['wUR', 'body', 0.06, 0.48, -0.12],
    ['wLL', 'body', -0.05, 0.36, -0.12], ['wLR', 'body', 0.05, 0.36, -0.12], ['flute', 'body', 0.0, 0.6, 0.2]];
  const L = rigLayout(at, extra), I = L.idx;
  const key = 'moth:' + fur;
  const e = cached(key, () => {
    const b = builder();
    const fuzz = { ro: 0.92, gl: 0.06 };
    const peach = 0xffc9a8, lil = 0xb89cff;
    b.ell(B.body, fur, [0, 0.35, 0], [0.16, 0.23, 0.15], { ...fuzz, c2: lil, gy: [0.12, 0.45] });
    for (let i = 0; i < 4; i++) b.ell(B.body, i % 2 ? lil : 0xd9c6ff, [0, 0.2 + i * 0.045, -0.01], [0.15 - i * 0.004, 0.012, 0.14], { ...fuzz });   // ringetjes
    // pluizen kraag
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.ell(B.body, 0xfff7ec, [Math.sin(a) * 0.12, 0.535 + Math.cos(a * 3) * 0.01, Math.cos(a) * 0.11 + 0.01], 0.058, { ...fuzz, gl: 0.1, seg: [10, 8] }); }
    b.ell(B.head, fur, [0, 0.665, 0.03], [0.125, 0.115, 0.115], { ...fuzz, c2: 0xfff7ec, gy: [0.6, 0.75] });
    b.ell(B.head, 0xfff7ec, [0, 0.77, 0.0], [0.07, 0.04, 0.06], { ...fuzz });
    for (const sd of SIDES) {
      // grote glimmende motten-ogen
      const eb = sd < 0 ? B.eyeL : B.eyeR, c = [sd * 0.066, 0.675, 0.095];
      b.ell(eb, 0x221040, c, [0.05, 0.058, 0.045], { ro: 0.08, c2: 0x6a3fc0, gy: [0.63, 0.68], gl: 0.12, ao: 0 });
      b.ell(eb, 0xffffff, [c[0] + 0.015, 0.698, 0.135], 0.012, { gl: 1.3, ao: 0, seg: [8, 6] });
      b.ell(eb, 0xffffff, [c[0] - 0.012, 0.66, 0.138], 0.006, { gl: 1.2, ao: 0, seg: [6, 4] });
      b.spot(B.head, 0xff9ab8, [0, 0.665, 0.03], [0.125, 0.115, 0.115], [sd * 0.55, -0.45, 0.7], [0.022, 0.004, 0.016], { gl: 0.3 });
    }
    b.ell(B.jaw, 0x8a2a5a, [0, 0.625, 0.14], [0.014, 0.008, 0.006], { seg: [10, 6] });
    // gevederde antennes
    for (const sd of SIDES) {
      const bone = sd < 0 ? I.antL : I.antR, pts = [];
      for (let i = 0; i <= 12; i++) { const s = i / 12; pts.push([sd * (0.04 + s * 0.1), 0.75 + s * 0.17 - s * s * 0.05, 0.07 + s * 0.02]); }
      b.sweep(bone, 0xffd9a0, pts, 0.005, { ro: 0.6, gl: 0.25, caps: false });
      for (let i = 2; i <= 11; i++) {
        const s = i / 12, p = pts[i], len = 0.035 * Math.sin(s * PI) + 0.01;
        for (const d of [-1, 1]) b.cap(bone, 0xffe6bd, p, [p[0] + sd * len * 0.35, p[1] + len * 0.85 * d * 0.6 + len * 0.3, p[2] + d * len * 0.6], 0.0035, { ro: 0.7, gl: 0.35, rs: 4 });
      }
    }
    // vleugels (zacht, ondoorzichtig, met oogvlek)
    const wingCol = [0xc8a8ff, 0xffc2a8];
    for (const sd of SIDES) {
      for (const [bn, y, len, wid, ang, col] of [[sd < 0 ? I.wUL : I.wUR, 0.48, 0.36, 0.22, 0.5, wingCol[0]], [sd < 0 ? I.wLL : I.wLR, 0.36, 0.24, 0.15, -0.55, wingCol[1]]]) {
        const cx = sd * (0.06 + Math.cos(ang) * len * 0.5), cy = y + Math.sin(ang) * len * 0.5;
        b.ell(bn, col, [cx, cy, -0.13], [len * 0.5, wid * 0.5, 0.012], { ro: 0.85, gl: 0.12, r: [0, 0, sd * ang], c2: 0xfff2e0, gy: [cy - wid * 0.4, cy + wid * 0.5] });
        b.ell(bn, 0x3ff0d0, [cx + sd * len * 0.12, cy + 0.01, -0.118], [0.03, 0.03, 0.004], { gl: 0.9, ro: 0.4 });
        b.ell(bn, 0x2a1060, [cx + sd * len * 0.12, cy + 0.01, -0.115], [0.014, 0.014, 0.004], { gl: 0.1, ro: 0.4 });
        b.ell(bn, 0x7a4cff, [cx + sd * len * 0.3, cy, -0.12], [len * 0.12, wid * 0.33, 0.006], { gl: 0.25, ro: 0.8, r: [0, 0, sd * ang] });
      }
    }
    // armen/handjes/beentjes
    for (const sd of SIDES) {
      const x = sd * 0.13;
      b.cap(sd < 0 ? B.armL : B.armR, fur, [x, 0.48, 0.05], [x, 0.31, 0.05], 0.02, { ...fuzz });
      b.ell(sd < 0 ? B.handL : B.handR, 0xfff7ec, [x, 0.3, 0.05], [0.032, 0.035, 0.028], { ...fuzz });
      b.cap(sd < 0 ? B.legL : B.legR, lil, [sd * 0.07, 0.18, 0], [sd * 0.075, 0.04, 0.01], 0.022, { ...fuzz });
      b.ell(sd < 0 ? B.footL : B.footR, 0xfff7ec, [sd * 0.075, 0.03, 0.03], [0.038, 0.028, 0.055], { ...fuzz });
    }
    // dwarsfluit: langs +X, mondstuk bij de oorsprong
    const fx = 0, fy = 0.6, fz = 0.2;
    b.cap(I.flute, 0xe4e0f5, [fx - 0.04, fy, fz], [fx + 0.3, fy, fz], 0.011, { cyl: true, me: 1, ro: 0.22, gl: 0.1 });
    b.ell(I.flute, 0x2a1840, [fx, fy + 0.009, fz], [0.006, 0.004, 0.004], { seg: [6, 4] });
    for (let i = 0; i < 6; i++) b.add(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8), 0xffd84a, { b: I.flute, p: [fx + 0.1 + i * 0.03, fy + 0.012, fz], me: 1, ro: 0.3, gl: 0.3 });
    b.add(new THREE.TorusGeometry(0.012, 0.003, 4, 12), 0xffd84a, { b: I.flute, p: [fx + 0.3, fy, fz], r: [0, PI / 2, 0], me: 1, ro: 0.3 });
    return { geo: b.build() };
  });
  const c = new Creature('moth', L, e.geo, { spec: {
    k: 0.85, S: [0.13, 0.12, 0.05], AL: 0.17, hip: [0.07, 0.18, 0], LL: 0.14, footY: 0.04, fz: 0.15, butt: 0.13, mouth: 'scale', mouthOpen: 1.8, eyeRot: 0.3,
  }, acts: BAND_ACTS, layers: antennaLayer, action: opts.action || 'play' });
  c._disposables = [releaser(key)]; c.instrument = 'flute';
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  return c;
}

// ===========================================================================
// PADDENSTOEL-KIND (DJ of danser) — zelfde volkje als Snuf: zwevende wantjes en laarsjes
// ===========================================================================
const SHROOM_CAPS = [[0x3fd0c8, 0xff6ad5], [0xff4d6d, 0xffffff], [0x9a6aff, 0xffd84a], [0xffa53a, 0xfff1a8], [0x4ab8ff, 0xb8ffea]];
export function makeMushroomKid(opts = {}) {
  const role = opts.role || 'dj';
  const ci = opts.capIndex ?? (role === 'dj' ? 0 : ((opts.seed ?? (Math.random() * 99) | 0) % SHROOM_CAPS.length));
  const [capC, dotC] = opts.cap || SHROOM_CAPS[ci];
  const at = {
    root: [0, 0, 0], body: [0, 0.27, 0], head: [0, 0.38, 0], jaw: [0, 0.455, 0.14],
    eyeL: [-0.052, 0.52, 0.12], eyeR: [0.052, 0.52, 0.12],
    armL: [-0.15, 0.36, 0.02], handL: [-0.17, 0.2, 0.04], armR: [0.15, 0.36, 0.02], handR: [0.17, 0.2, 0.04],
    legL: [-0.07, 0.14, 0], footL: [-0.075, 0.035, 0.02], legR: [0.07, 0.14, 0], footR: [0.075, 0.035, 0.02],
  };
  const extra = [['cap', 'head', 0, 0.62, -0.01]];
  if (role === 'dj') extra.push(['deck', 'root', 0, 0, 0], ['platL', 'deck', -0.14, 0.33, 0.3], ['platR', 'deck', 0.14, 0.33, 0.3], ['fader', 'deck', 0, 0.33, 0.37]);
  const L = rigLayout(at, extra), I = L.idx;
  const key = 'shroom:' + role + ':' + capC;
  const e = cached(key, () => {
    const b = builder();
    const stem = 0xf6e6d2, hood = role === 'dj' ? 0x6a4cff : new THREE.Color(capC).offsetHSL(0.45, -0.1, -0.05).getHex();
    // hoodie-lijf
    b.ell(B.body, hood, [0, 0.26, 0], [0.14, 0.15, 0.125], { ro: 0.88, c2: new THREE.Color(hood).multiplyScalar(0.6).getHex(), gy: [0.13, 0.33] });
    b.ell(B.body, 0xfff1a8, [0, 0.27, 0.12], [0.035, 0.035, 0.008], { gl: 0.6, ro: 0.6 });
    // steel-hoofd met gezicht
    b.ell(B.head, stem, [0, 0.48, 0.01], [0.13, 0.15, 0.125], { ro: 0.6, gl: 0.04, c2: 0xe8cdb2, gy: [0.36, 0.5] });
    for (const sd of SIDES) {
      eyeBall(b, sd < 0 ? B.eyeL : B.eyeR, [sd * 0.052, 0.52, 0.12], 0.036, sd < 0 ? 0x3fb85a : 0x3f8aff, { iris2: sd < 0 ? 0x1f7a3a : 0x1f4aa0 });
      b.spot(B.head, 0xff9aa8, [0, 0.48, 0.01], [0.13, 0.15, 0.125], [sd * 0.62, -0.25, 0.75], [0.022, 0.004, 0.016], { gl: 0.25 });
      b.ell(B.head, 0x5a2a12, [sd * 0.055, 0.565, 0.135], [0.026, 0.006, 0.008], { r: [0, 0, sd * -0.2] });
    }
    b.ell(B.head, 0xf0b89a, [0, 0.485, 0.14], [0.022, 0.018, 0.016]);   // neusje
    // mond (open lachje, schaalt in y)
    b.ell(B.jaw, 0x7a1a3a, [0, 0.455, 0.135], [0.028, 0.011, 0.01], { seg: [12, 8] });
    // hoed
    const capG = new THREE.SphereGeometry(1, 26, 14, 0, TAU, 0, PI * 0.55);
    b.raw(capG, capC, { b: I.cap, p: [0, 0.57, -0.01], s: [0.25, 0.17, 0.24], ro: 0.35, gl: 0.08, c2: new THREE.Color(capC).multiplyScalar(0.6).getHex(), gy: [0.56, 0.72] });
    capG.dispose();
    b.ell(I.cap, 0xfff4e0, [0, 0.565, -0.01], [0.23, 0.035, 0.22], { ro: 0.8 });
    const rnd = mulberry(capC);
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + rnd() * 0.4, el = 0.3 + rnd() * 0.5; b.spot(I.cap, dotC, [0, 0.57, -0.01], [0.25, 0.17, 0.24], [Math.cos(a) * Math.cos(el), Math.sin(el) + 0.2, Math.sin(a) * Math.cos(el)], 0.028 + rnd() * 0.02, { gl: role === 'dj' ? 0.9 : 0.35, ro: 0.4 }); }
    // koptelefoon (dj) of bloemetje
    if (role === 'dj') {
      for (const sd of SIDES) {
        b.add(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 18), 0x1d1240, { b: B.head, p: [sd * 0.135, 0.48, 0.0], r: [0, 0, PI / 2], ro: 0.3 });
        b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.005, 18), 0x3ff0d0, { b: B.head, p: [sd * 0.155, 0.48, 0.0], r: [0, 0, PI / 2], gl: 1.0 });
      }
      const pts = []; for (let i = 0; i <= 14; i++) { const a = -PI / 2 + (i / 14) * PI; pts.push([Math.sin(a) * 0.14, 0.48 - Math.cos(a) * 0.0 - 0.06 * Math.cos(a) * 0 , -0.07 - Math.cos(a) * 0.06]); }
      b.sweep(B.head, 0x1d1240, pts, 0.012, { ro: 0.3 });
    }
    // zwevende wantjes + laarsjes (zoals Snuf)
    for (const sd of SIDES) {
      const hand = sd < 0 ? B.handL : B.handR, x = sd * 0.17;
      b.ell(hand, role === 'dj' ? 0xff6ad5 : dotC === 0xffffff ? 0xffd84a : dotC, [x, 0.2, 0.04], [0.042, 0.05, 0.038], { ro: 0.85 });
      b.ell(hand, role === 'dj' ? 0xff6ad5 : dotC === 0xffffff ? 0xffd84a : dotC, [x - sd * 0.035, 0.215, 0.05], [0.017, 0.026, 0.017], { ro: 0.85 });
      b.add(new THREE.TorusGeometry(0.036, 0.014, 6, 14), 0xf3e4d0, { b: hand, p: [x, 0.25, 0.04], r: [PI / 2, 0, 0], ro: 0.95 });
      const foot = sd < 0 ? B.footL : B.footR;
      b.ell(foot, sd < 0 ? 0x3f6aff : 0xffc83a, [sd * 0.075, 0.035, 0.035], [0.05, 0.04, 0.07], { ro: 0.35 });
      b.ell(foot, 0x2a1840, [sd * 0.075, 0.008, 0.035], [0.052, 0.012, 0.072], { ro: 0.7 });
      b.add(new THREE.TorusGeometry(0.035, 0.013, 6, 14), 0xf3e4d0, { b: foot, p: [sd * 0.075, 0.07, 0.025], r: [PI / 2, 0, 0], ro: 0.95 });
    }
    if (role === 'dj') djDeck(b, I);
    return { geo: b.build() };
  });
  const c = new Creature('shroom', L, e.geo, { spec: {
    k: 0.7, S: [0.15, 0.09, 0.02], AL: 0.16, hip: [0.07, 0.14, 0], LL: 0.105, footY: 0.035, fz: 0.13, butt: 0.11, mouth: 'scale', mouthOpen: 2.2, eyeRot: 0.7, floating: true,
  }, acts: role === 'dj' ? BAND_ACTS : DANCER_ACTS, layers: capLayer, action: opts.action || (role === 'dj' ? 'play' : 'dance') });
  c._disposables = [releaser(key)]; c.role = role;
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  // zwevende handen/voeten: geen armen/benen-geometrie -> limb-aim mag gewoon draaien (geen effect)
  return c;
}
function djDeck(b, I) {
  const d = I.deck, T = 0.32, Z = 0.3;
  b.add(new THREE.BoxGeometry(0.52, T - 0.04, 0.22), 0x2a1a5a, { b: d, p: [0, (T - 0.04) / 2 + 0.02, Z], ro: 0.5, c2: 0x1a0f3a, gy: [0, T] });
  b.add(new THREE.BoxGeometry(0.56, 0.025, 0.25), 0x1d1240, { b: d, p: [0, T - 0.01, Z], ro: 0.4 });
  // neon-randen + equalizer op de voorkant
  b.add(new THREE.BoxGeometry(0.56, 0.01, 0.01), 0x3ff0d0, { b: d, p: [0, T - 0.022, Z + 0.126], gl: 1.4 });
  b.add(new THREE.BoxGeometry(0.52, 0.01, 0.01), 0xff6ad5, { b: d, p: [0, 0.03, Z + 0.112], gl: 1.4 });
  for (let i = 0; i < 9; i++) { const h = 0.04 + 0.1 * Math.abs(Math.sin(i * 1.7)); b.add(new THREE.BoxGeometry(0.03, h, 0.006), [0xff6ad5, 0xffd84a, 0x3ff0d0][i % 3], { b: d, p: [-0.2 + i * 0.05, 0.06 + h / 2, Z + 0.112], gl: 1.0 }); }
  // draaitafels
  for (const [bn, x] of [[I.platL, -0.14], [I.platR, 0.14]]) {
    b.add(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 30), 0x0d0716, { b: bn, p: [x, T + 0.008, Z], ro: 0.25 });
    for (let r = 0.04; r < 0.085; r += 0.015) b.add(new THREE.TorusGeometry(r, 0.0012, 3, 30), 0x3a2a5a, { b: bn, p: [x, T + 0.014, Z], r: [PI / 2, 0, 0], ro: 0.3 });
    b.add(new THREE.CylinderGeometry(0.028, 0.028, 0.004, 20), x < 0 ? 0xff6ad5 : 0xffd84a, { b: bn, p: [x, T + 0.015, Z], gl: 1.0 });
    b.add(new THREE.BoxGeometry(0.01, 0.005, 0.025), 0xffffff, { b: bn, p: [x + 0.015, T + 0.018, Z], gl: 1.0 });
    b.add(new THREE.BoxGeometry(0.01, 0.01, 0.09), 0xd8d4f0, { b: d, p: [x + (x < 0 ? -0.085 : 0.085), T + 0.02, Z - 0.02], r: [0, x < 0 ? -0.4 : 0.4, 0], me: 0.9, ro: 0.3 });
  }
  // mixer: knopjes + schuif
  for (let i = 0; i < 6; i++) b.ell(d, [0x3ff0d0, 0xff6ad5, 0xffd84a][i % 3], [-0.022 + (i % 2) * 0.044, T + 0.008, Z - 0.07 + ((i / 2) | 0) * 0.035], 0.008, { gl: 1.2, seg: [8, 6] });
  b.add(new THREE.BoxGeometry(0.02, 0.016, 0.012), 0xfaf8ff, { b: I.fader, p: [0, T + 0.01, Z + 0.07], ro: 0.3, gl: 0.3 });
}

const BAND_ACTS = {
  play(c, o, u, t) {
    if (c.kind === 'beetle') return playLute(c, o, u, t);
    if (c.kind === 'moth') return playFlute(c, o, u, t);
    if (c.kind === 'shroom') return playDJ(c, o, u, t);
    ACTS.idle(c, o, u, t);
  },
  idle(c, o, u, t) {
    ACTS.idle(c, o, u, t);
    const I = c.L.idx;
    if (c.kind === 'moth') { S(o, I.flute, 0, 0, 0); mothWings(c, o, t, 0.15); }
  },
};
function playLute(c, o, u, t) {
  const s = c.sp, A = s.AL, k = s.k, ph = c.ph, bn = c.bn, I = c.L.idx;
  lower(o, c); breathe(o, c, t, 0.5);
  const x = bn + ph, sw = Math.sin(x * PI), sw2 = Math.sin(x * PI * 0.25 + c.seed), h = hit(ph, 6);
  const flo = (bn % 16) === 15 ? Math.sin(ph * PI) : 0;   // elke 16 tellen: hals omhoog, uithaal
  // luit schuin: hals naar linksboven; lijf wiegt in twee maten, knie veert op de tel
  P(o, I.lute, 0.02, -0.07 + 0.02 * flo, 0.0); R(o, I.lute, -0.25, 0.15, 0.95 + 0.04 * sw + 0.22 * flo);
  P(o, B.body, sw2 * 0.015 * k, -h * 0.014 * k, 0);
  R(o, B.body, 0.04 - 0.08 * flo, 0.12 + sw * 0.05 + sw2 * 0.08, -sw * 0.06);
  R(o, B.head, 0.16 * h + 0.06 - 0.2 * flo, 0.15 + sw * 0.08, sw * 0.12 - 0.1);
  c._eyeOpen = 0.85 - 0.5 * flo; mouth(o, c, 0.35 + 0.2 * h + 0.4 * flo);
  if (!c.seated) { R(o, B.footR, -0.35 * (1 - h) * sst(0.5, 1, ph), 0, 0); P(o, B.footR, 0, 0.012 * k * (1 - h) * sst(0.5, 1, ph), 0.015 * k); }   // voet tikt de maat
  // tokkelhand: 8sten — snelle slag omlaag op de tel, lichtere opslag ertussen; pols knikt mee
  const e8 = fr(ph * 2), dn = (ph < 0.5), a = dn ? 1 - 2 * ease(clamp(e8 / 0.35, 0, 1)) : -1 + 2 * ease(clamp(e8 / 0.5, 0, 1));
  H(o, c, 1, 0.07 + 0.012 * (1 - a * a), -0.04 + 0.05 * a * (dn ? 1 : 0.7), 0.24 + 0.012 * (1 - a * a)); HR(o, c, 1, -1.2, 0, -0.5 - 0.4 * a);
  // greephand: glijdt bij de akkoordwissel (om de 2 tellen) met een boogje, vibrato na de aanslag
  const ci = (bn >> 1), POS = [0.0, 0.04, 0.02, 0.06], sl = (bn & 1) === 0 ? ease(clamp(ph / 0.22, 0, 1)) : 1, pos = mix(POS[(ci + 3) % 4], POS[ci % 4], sl);
  H(o, c, -1, 0.17 + pos * 0.8 + flo * 0.05, 0.12 + pos * 0.55 + 0.004 * Math.sin(t * 30) * hit(ph, 3) + flo * 0.06, 0.22 - 0.02 * Math.sin(sl * PI)); HR(o, c, -1, -0.6, 0.5, 0.9);
  c._fl = 0.3;
}
function playFlute(c, o, u, t) {
  const s = c.sp, A = s.AL, k = s.k, ph = c.ph, bn = c.bn, I = c.L.idx;
  lower(o, c);
  // frases van 8 tellen: korte hap lucht (ogen even open, borst omhoog), dan lang uitblazen met wiegen
  const px = ((bn % 8) + ph) / 8, inh = env(px / 0.07, 0.3, 0.75), blow = 1 - inh, sw = Math.sin((bn + ph) * PI * 0.5), b = Math.sin(t * 1.4);
  S(o, B.body, 1 + 0.03 * inh - 0.012 * px, 1 + 0.05 * inh - 0.02 * px, 1 + 0.04 * inh - 0.012 * px);
  P(o, B.body, sw * 0.012 * k, 0.012 * k * inh + 0.006 * k * hit(ph, 5), 0);
  // fluit horizontaal naar rechts, mondstuk bij de mond; fluit, hoofd en handen bewegen als één geheel met het lijf
  R(o, B.body, 0.05 * b, 0.1, sw * 0.07);
  R(o, B.head, 0.06 + 0.04 * b - 0.1 * inh, -0.25, sw * 0.06 - 0.05);
  P(o, I.flute, -0.035, 0.043 - 0.012 * inh, -0.03); R(o, I.flute, 0.05 * b, -0.25, -0.18 + sw * 0.05);
  S(o, I.flute, 1, 1, 1);
  c._eyeOpen = 0.1 + 0.9 * inh;
  mouth(o, c, 0.12 + 0.5 * inh);
  // vingers: per 8ste een andere vinger (hash), niet elke noot — klinkt als een melodie
  const n8 = bn * 2 + (ph >= 0.5 ? 1 : 0), e8 = fr(ph * 2), r = h1(n8 * 1.37 + 3), f1 = r < 0.55 ? hit(e8, 9) : 0, f2 = r > 0.35 ? hit(e8, 9) : 0;
  const fl = (d, dy) => [Math.cos(0.25) * d - 0.035, 0.24 + 0.043 - d * 0.18 + dy, 0.2 - 0.03 + Math.sin(0.25) * d];
  let p = fl(0.12, 0); H(o, c, -1, -p[0], p[1] - 0.012 + f1 * 0.01, p[2] + 0.025); HR(o, c, -1, -1.2 - f1 * 0.3, 0, -1.4 + f1 * 0.25);
  p = fl(0.23, 0); H(o, c, 1, p[0], p[1] - 0.012 + f2 * 0.01, p[2] + 0.02); HR(o, c, 1, -1.2 - f2 * 0.3, 0, 1.4 - f2 * 0.25);
  if (!c.seated) { R(o, B.footL, -0.3 * sst(0.5, 1, ph), 0, 0); }
  mothWings(c, o, t, 0.18 + 0.25 * inh + 0.1 * hit(ph, 4));
  c._fl = 0.15;
}
function mothWings(c, o, t, amp) {
  const I = c.L.idx, f = Math.sin(t * 2.4 + c.seed);
  R(o, I.wUL, 0, -0.12 - amp * f, 0); R(o, I.wUR, 0, 0.12 + amp * f, 0);
  R(o, I.wLL, 0, -0.16 - amp * 0.8 * f, 0); R(o, I.wLR, 0, 0.16 + amp * 0.8 * f, 0);
}
function playDJ(c, o, u, t) {
  const s = c.sp, A = s.AL, k = s.k, ph = c.ph, bn = c.bn, I = c.L.idx;
  const h = hit(ph, 6);
  P(o, B.body, 0, -h * 0.022, 0); S(o, B.body, 1 + h * 0.04, 1 - h * 0.05, 1 + h * 0.04);
  R(o, B.body, 0.12, 0, Math.sin((bn + ph) * PI) * 0.06);
  R(o, B.head, 0.3 * h - 0.02, Math.sin(t * 0.7) * 0.15, Math.sin((bn + ph) * PI) * 0.1);
  mouth(o, c, 0.3 + 0.35 * h); c._eyeOpen = 0.6;
  // voeten tikken mee
  F(o, c, 1, s.hip[0] * 1.1, s.footY + 0.02 * Math.max(0, Math.sin(ph * TAU)), s.hip[2] + 0.01);
  // rechts: scratchen op even maten-helften, anders pompen
  const scratch = ((bn >> 1) & 1) === 0;
  const sc = Math.sin(t * 15) * (scratch ? 1 : 0);
  const spin = (c._spin = (c._spin || 0) + c._dt * (scratch ? 0 : 3.5));
  R(o, I.platR, 0, scratch ? sc * 0.8 : spin, 0); R(o, I.platL, 0, t * 3.5, 0); c._fl = 0.3;
  const bodyY = o[B.body * 9 + 1];
  if (scratch || (bn & 3) !== 3) {
    Hroot(o, c, 1, 0.15 + sc * 0.02, 0.385, 0.28 + sc * 0.035); HR(o, c, 1, -1.2, 0, 0.3);
  } else { Hroot(o, c, 1, 0.3, 0.6 - 0.06 * h, 0.12); HR(o, c, 1, 0, 0, PI - 0.3); }
  // links: fader heen en weer of de andere plaat bijsturen
  const fd = Math.sin(t * 7) * (scratch ? 0.03 : 0.008);
  P(o, I.fader, fd, 0, 0);
  if ((bn >> 3) % 3 === 2) { lH(o, c, -1, 0.16, headY(c) + 0.1, 0.01, 1); lHR(o, c, -1, -0.2, 0, PI * 0.8, 1); R(o, B.head, 0, 0, -0.16); }   // één oor aan de koptelefoon
  else if ((bn >> 2) & 1) { Hroot(o, c, -1, -0.13, 0.385, 0.3 + 0.01 * Math.sin(t * 3)); HR(o, c, -1, -1.2, 0, -0.3); }
  else { Hroot(o, c, -1, fd, 0.38, 0.36); HR(o, c, -1, -1.2, 0, -0.2); }
}
function antennaLayer(c, dt) {
  const I = c.L.idx;
  // instrument weg als er niet gespeeld wordt: luit op de rug, fluit onzichtbaar
  if (c.action !== 'play' && I.lute != null && !c._noLute) {
    const k = I.lute * 9, bn = c.bones[I.lute];
    bn.position.set(c.rest[k] + 0.0, c.rest[k + 1] - 0.02, c.rest[k + 2] - 0.41); bn.rotation.set(0, PI, 0.55); bn.scale.set(1, 1, 1);
  }
  if (c.action !== 'play' && I.flute != null) c.bones[I.flute].scale.setScalar(0.0001);
  if (I.antL == null) return;
  const hb = c.bones[B.head];
  c._ax = damp(c._ax ?? 0, hb.rotation.z + (c.bones[B.body].rotation.z), 9, dt);
  c._ay = damp(c._ay ?? 0, hb.rotation.x, 9, dt);
  const t = c.time, w = 0.06 * Math.sin(t * 3.1 + c.seed);
  c.bones[I.antL].rotation.set((hb.rotation.x - c._ay) * 1.2 + w, 0, (hb.rotation.z - c._ax) * 1.6 + 0.05 * Math.sin(t * 2.3));
  c.bones[I.antR].rotation.set((hb.rotation.x - c._ay) * 1.2 - w, 0, (hb.rotation.z - c._ax) * 1.6 - 0.05 * Math.sin(t * 2.5));
}
function capLayer(c, dt) {
  // hoed wiebelt na (zachte veer)
  const I = c.L.idx, hb = c.bones[B.head];
  c._cx = damp(c._cx ?? 0, hb.rotation.x, 10, dt); c._cz = damp(c._cz ?? 0, hb.rotation.z, 10, dt);
  c.bones[I.cap].rotation.set((c._cx - hb.rotation.x) * 0.8, 0, (c._cz - hb.rotation.z) * 0.8);
}

// ===========================================================================
// DANSERS: slak, lieveheersbeestje, paddenstoel-volkje
// ===========================================================================
export function makeDancer(opts = {}) {
  const kind = opts.kind || 'shroom';
  if (kind === 'shroom') return makeMushroomKid({ ...opts, role: 'dancer' });
  if (kind === 'ladybug') return makeLadybug(opts);
  return makeSnail(opts);
}
const DANCER_ACTS = {
  dance(c, o, u, t) {
    ACTS.dance(c, o, u, t);
    // paddenstoeltjes: elke 8 tellen een pirouette
    const bn = c.bn, ph = c.ph;
    if ((bn % 8) === 7) R(o, B.root, 0, ease(ph) * TAU, 0);
  },
};
function makeLadybug(opts) {
  const red = opts.color ?? 0xff3b4e;
  const at = {
    root: [0, 0, 0], body: [0, 0.3, 0], head: [0, 0.47, 0.03], jaw: [0, 0.525, 0.15],
    eyeL: [-0.05, 0.575, 0.125], eyeR: [0.05, 0.575, 0.125],
    armL: [-0.15, 0.39, 0.06], handL: [-0.15, 0.24, 0.06], armR: [0.15, 0.39, 0.06], handR: [0.15, 0.24, 0.06],
    legL: [-0.07, 0.15, 0.0], footL: [-0.075, 0.035, 0.01], legR: [0.07, 0.15, 0.0], footR: [0.075, 0.035, 0.01],
  };
  const L = rigLayout(at, [['antL', 'head', -0.04, 0.64, 0.08], ['antR', 'head', 0.04, 0.64, 0.08]]), I = L.idx;
  const key = 'ladybug:' + red;
  const e = cached(key, () => {
    const b = builder(), blk = 0x1d1830, blkL = 0x2e2848;
    const sh = { ro: 0.18, gl: 0.06 };
    b.ell(B.body, blk, [0, 0.29, 0.05], [0.11, 0.17, 0.11], { ro: 0.4 });
    const shellR = [0.125, 0.205, 0.17];
    for (const sd of SIDES) {
      const c0 = [sd * 0.062, 0.31, -0.01];
      b.ell(B.body, red, c0, shellR, { ...sh, r: [0.06, -sd * 0.18, -sd * 0.06], c2: new THREE.Color(red).multiplyScalar(0.55).getHex(), gy: [0.1, 0.42] });
      for (const [dx, dy, dz, r] of [[0.55, 0.55, 0.45], [0.95, 0.05, 0.1], [0.45, -0.5, 0.55], [0.35, 0.25, -0.9], [0.75, -0.2, -0.6], [0.3, -0.75, -0.5]])
        b.spot(B.body, blk, c0, [0.126, 0.206, 0.171], [sd * dx, dy, dz], 0.034 + 0.008 * Math.abs(dy), { ...sh });
    }
    b.ell(B.body, 0xfff1f4, [0, 0.33, 0.155], [0.05, 0.065, 0.012], { gl: 0.2, ro: 0.6 });   // slabbetje
    for (let i = 0; i < 3; i++) b.ell(B.body, 0xffd84a, [0, 0.36 - i * 0.03, 0.166], 0.008, { gl: 0.6, ro: 0.3, seg: [6, 4] });
    b.ell(B.head, blk, [0, 0.56, 0.05], [0.12, 0.11, 0.11], { ro: 0.3, c2: blkL, gy: [0.5, 0.65] });
    for (const sd of SIDES) {
      eyeBall(b, sd < 0 ? B.eyeL : B.eyeR, [sd * 0.05, 0.575, 0.125], 0.045, 0x6ab8ff, { iris2: 0x2a5ad0 });
      b.spot(B.head, 0xff6a8a, [0, 0.56, 0.05], [0.12, 0.11, 0.11], [sd * 0.7, -0.4, 0.6], [0.02, 0.004, 0.014], { gl: 0.4 });
      const pts = []; for (let i = 0; i <= 10; i++) { const s = i / 10; pts.push([sd * (0.04 + s * 0.06), 0.64 + s * 0.12, 0.08 - s * 0.02 + s * s * 0.04]); }
      b.sweep(sd < 0 ? I.antL : I.antR, blkL, pts, 0.007, { ro: 0.3, tipColor: red, tipR: 0.02, tipGl: 0.6 });
      b.cap(sd < 0 ? B.armL : B.armR, blk, [sd * 0.15, 0.39, 0.06], [sd * 0.15, 0.24, 0.06], 0.02, { ro: 0.35 });
      b.ell(sd < 0 ? B.handL : B.handR, blkL, [sd * 0.15, 0.235, 0.06], [0.032, 0.034, 0.03], { ro: 0.35 });
      b.cap(sd < 0 ? B.legL : B.legR, blk, [sd * 0.07, 0.15, 0], [sd * 0.075, 0.035, 0.01], 0.022, { ro: 0.35 });
      b.ell(sd < 0 ? B.footL : B.footR, red, [sd * 0.075, 0.028, 0.03], [0.04, 0.028, 0.055], { ...sh });
    }
    b.ell(B.jaw, 0xff6a8a, [0, 0.525, 0.15], [0.025, 0.012, 0.01], { seg: [10, 6], gl: 0.2 });
    return { geo: b.build() };
  });
  const c = new Creature('ladybug', L, e.geo, { spec: {
    k: 0.6, S: [0.15, 0.09, 0.06], AL: 0.15, hip: [0.07, 0.15, 0], LL: 0.115, footY: 0.035, fz: 0.15, butt: 0.11, mouth: 'scale', mouthOpen: 2.0, eyeRot: 0.7,
  }, acts: DANCER_ACTS, layers: antennaLayer, action: opts.action || 'dance', seed: opts.seed });
  c._disposables = [releaser(key)];
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  return c;
}
function makeSnail(opts) {
  const shellC = opts.color ?? 0xff9a5a;
  // slak: geen armen; 'eyeL/eyeR' zitten bovenop steeltjes (stalkL/R)
  const at = {
    root: [0, 0, 0], body: [0, 0.07, 0.0], head: [0, 0.17, 0.2], jaw: [0, 0.265, 0.27],
    eyeL: [-0.05, 0.43, 0.25], eyeR: [0.05, 0.43, 0.25],
    armL: [-0.08, 0.2, 0.2], handL: [-0.08, 0.1, 0.2], armR: [0.08, 0.2, 0.2], handR: [0.08, 0.1, 0.2],
    legL: [0, 0, 0], footL: [0, -0.01, 0], legR: [0, 0, 0], footR: [0, -0.01, 0],
  };
  const L = rigLayout(at, [['shell', 'body', 0, 0.12, -0.06], ['stalkL', 'head', -0.03, 0.33, 0.24], ['stalkR', 'head', 0.03, 0.33, 0.24], ['hat', 'shell', 0, 0.34, -0.06]]), I = L.idx;
  // ogen moeten aan de steeltjes hangen
  L.par[B.eyeL] = I.stalkL; L.par[B.eyeR] = I.stalkR;
  const key = 'snail:' + shellC;
  const e = cached(key, () => {
    const b = builder(), skin = 0x9ae6c8, skinD = 0x4fae92;
    const sk = { ro: 0.25, gl: 0.08 };
    // voet (slak-lijf)
    b.ell(B.body, skin, [0, 0.055, -0.02], [0.1, 0.06, 0.27], { ...sk, c2: skinD, gy: [0.0, 0.1] });
    b.ell(B.body, 0xd8fff0, [0, 0.01, -0.02], [0.095, 0.012, 0.26], { ...sk });
    // nek + hoofd
    b.cap(B.head, skin, [0, 0.09, 0.17], [0, 0.24, 0.24], 0.07, { ...sk });
    b.ell(B.head, skin, [0, 0.27, 0.25], [0.085, 0.08, 0.075], { ...sk, c2: 0xd8fff0, gy: [0.22, 0.32] });
    for (const sd of SIDES) {
      b.spot(B.head, 0xff8fb8, [0, 0.27, 0.25], [0.085, 0.08, 0.075], [sd * 0.6, -0.2, 0.75], [0.02, 0.004, 0.014], { gl: 0.3 });
      const st = sd < 0 ? I.stalkL : I.stalkR, pts = [];
      for (let i = 0; i <= 8; i++) { const s = i / 8; pts.push([sd * (0.03 + s * 0.02), 0.33 + s * 0.1, 0.24 + Math.sin(s * PI) * 0.01]); }
      b.sweep(st, skin, pts, 0.014, { ...sk, caps: false });
      eyeBall(b, sd < 0 ? B.eyeL : B.eyeR, [sd * 0.05, 0.43, 0.25], 0.032, 0xb06aff, { iris2: 0x6a2ad0 });
    }
    b.ell(B.jaw, 0x8a2a4a, [0, 0.262, 0.322], [0.026, 0.008, 0.006], { seg: [10, 6] });
    // huisje: platte schijf met spiraal-richel aan beide kanten
    const SC = [0, 0.19, -0.06], SR = [0.085, 0.15, 0.15];
    const shD = new THREE.Color(shellC).offsetHSL(0, 0.05, -0.15).getHex(), shL = new THREE.Color(shellC).offsetHSL(0.04, 0.05, 0.12).getHex();
    b.ell(I.shell, shellC, SC, SR, { ro: 0.3, gl: 0.08, c2: shD, gy: [0.05, 0.3] });
    for (const sd of SIDES) {
      const pts = [];
      for (let i = 0; i <= 64; i++) {
        const q = i / 64, a = q * TAU * 2.4 + 0.6, r = 0.138 * (1 - q * 0.92);
        const y = Math.sin(a) * r, z = Math.cos(a) * r, k = Math.sqrt(Math.max(0, 1 - (y * y + z * z) / (0.15 * 0.15)));
        pts.push([sd * (SR[0] * k + 0.004), SC[1] + y, SC[2] + z]);
      }
      b.sweep(I.shell, shL, pts, (q) => 0.012 * (1 - q * 0.5), { rs: 6, ro: 0.3, gl: 0.3, caps: false });
      b.ell(I.shell, 0xfff1a8, [sd * (SR[0] + 0.004), SC[1], SC[2]], [0.008, 0.016, 0.016], { gl: 1.0 });
    }
    // hoge hoed!
    b.add(new THREE.CylinderGeometry(0.058, 0.058, 0.008, 18), 0x1d1240, { b: I.hat, p: [0, 0.338, -0.06], ro: 0.5 });
    b.add(new THREE.CylinderGeometry(0.036, 0.04, 0.075, 18), 0x1d1240, { b: I.hat, p: [0, 0.378, -0.06], ro: 0.5 });
    b.add(new THREE.CylinderGeometry(0.041, 0.041, 0.014, 18), 0xff4d6d, { b: I.hat, p: [0, 0.35, -0.06], ro: 0.5, gl: 0.2 });
    return { geo: b.build() };
  });
  const c = new Creature('snail', L, e.geo, { spec: {
    k: 0.5, S: [0.08, -0.07, 0.2], AL: 0.1, hip: [0, 0, 0], LL: 0.01, footY: -0.01, fz: 0.25, butt: 0.0, mouth: 'scale', mouthOpen: 2.4, eyeRot: 0.5, walk: false,
  }, acts: SNAIL_ACTS, action: opts.action || 'dance', seed: opts.seed });
  c._disposables = [releaser(key)];
  if (opts.scale) c.root.scale.setScalar(opts.scale);
  return c;
}
const SNAIL_ACTS = {
  idle(c, o, u, t) {
    const I = c.L.idx;
    S(o, B.body, 1, 1 + 0.03 * Math.sin(t * 1.3), 1 - 0.02 * Math.sin(t * 1.3));
    R(o, B.head, 0.05 * Math.sin(t * 0.9), 0.2 * nz(t * 0.4, c.seed), 0.05 * Math.sin(t * 0.7));
    R(o, I.stalkL, 0.1 * Math.sin(t * 1.7), 0, 0.15 + 0.1 * Math.sin(t * 1.3)); R(o, I.stalkR, 0.1 * Math.sin(t * 1.5 + 1), 0, -0.15 - 0.1 * Math.sin(t * 1.1 + 2));
    snailCommon(c, o);
  },
  dance(c, o, u, t) {
    const I = c.L.idx, ph = c.ph, bn = c.bn, h = hit(ph, 6), sw = Math.sin((bn + ph) * PI);
    S(o, B.body, 1 + h * 0.08, 1 - h * 0.15, 1 + h * 0.05);
    R(o, B.body, 0, sw * 0.12, 0);
    P(o, I.shell, 0, 0.025 * Math.abs(Math.sin((bn + ph) * PI)), 0); R(o, I.shell, 0, 0, sw * 0.18);
    R(o, B.head, 0.15 * h - 0.1, -sw * 0.25, -sw * 0.3);
    P(o, B.head, 0, 0.02 * (1 - h), 0);
    R(o, I.stalkL, 0.2 * h, 0, 0.25 + 0.3 * sw); R(o, I.stalkR, 0.2 * h, 0, -0.25 + 0.3 * sw);
    R(o, I.hat, 0, (bn & 3) === 3 ? ease(ph) * TAU : 0, -sw * 0.15);
    P(o, I.hat, 0, (bn & 3) === 3 ? Math.sin(ph * PI) * 0.035 : 0, 0);
    mouth(o, c, 0.5 + 0.3 * h); c._eyeOpen = 0.7;
    snailCommon(c, o);
  },
};
function snailCommon(c, o) {
  // geen armen/benen: botten naar het lijf (onzichtbaar)
  for (const i of [B.armL, B.armR, B.legL, B.legR]) { const k = i * 9; o[k + 6] = o[k + 7] = o[k + 8] = 0.0001; }
}

// ===========================================================================
// KAARTTAFEL met spelers
// ===========================================================================
export function makeCardTable(opts = {}) {
  const n = clamp(opts.players ?? 4, 1, 6);
  const rnd = mulberry(opts.seed ?? 11);
  const TR = 0.58, TH = 0.56, SEAT = 0.3, SR = 0.88;
  const root = new THREE.Group(); root.name = 'cardTable';
  // tafel = SkinnedMesh: bekers, dobbelstenen, kaartstapel en gespeelde kaarten hebben elk een bot (springen bij slaan)
  const names = ['root'], par = [-1], abs = [[0, 0, 0]];
  const addB = (nm, x, y, z) => { names.push(nm); par.push(0); abs.push([x, y, z]); return names.length - 1; };
  const mugB = [], playedB = [], seatA = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.4; seatA.push(a);
    mugB.push(addB('mug' + i, Math.sin(a) * TR * 0.7 + Math.cos(a) * 0.14, TH + 0.035, Math.cos(a) * TR * 0.7 - Math.sin(a) * 0.14));
    playedB.push(addB('card' + i, Math.sin(a) * TR * 0.3, TH + 0.012, Math.cos(a) * TR * 0.3));
  }
  const d0 = addB('die0', 0.12, TH + 0.025, -0.06), d1 = addB('die1', 0.05, TH + 0.025, -0.14), pile = addB('pile', -0.08, TH + 0.02, 0.04);
  const L = { names, par, abs, idx: Object.fromEntries(names.map((nm, i) => [nm, i])) };
  const key = 'table:' + n;
  const e = cached(key, () => {
    const b = builder();
    const wood = 0x8a5a3a, woodD = 0x5a341e;
    b.add(new THREE.CylinderGeometry(TR, TR * 0.97, 0.05, 40), wood, { b: 0, p: [0, TH - 0.025, 0], ro: 0.6, c2: woodD, gy: [TH - 0.05, TH] });
    b.add(new THREE.CylinderGeometry(TR * 0.86, TR * 0.86, 0.004, 40), 0x2f9a6a, { b: 0, p: [0, TH + 0.002, 0], ro: 0.9 });   // vilt
    b.add(new THREE.TorusGeometry(TR * 0.86, 0.008, 6, 40), 0xffd84a, { b: 0, p: [0, TH + 0.004, 0], r: [PI / 2, 0, 0], me: 0.8, ro: 0.3, gl: 0.2 });
    b.add(new THREE.CylinderGeometry(0.07, 0.1, TH - 0.06, 14), woodD, { b: 0, p: [0, (TH - 0.06) / 2 + 0.03, 0], ro: 0.6 });
    b.add(new THREE.CylinderGeometry(0.28, 0.3, 0.04, 24), woodD, { b: 0, p: [0, 0.02, 0], ro: 0.6 });
    // paddenstoel-krukjes
    for (let i = 0; i < n; i++) {
      const a = seatA[i], x = Math.sin(a) * SR, z = Math.cos(a) * SR;
      const capC = [0xff4d6d, 0x9a6aff, 0xffa53a, 0x3fd0c8, 0xff6ad5, 0x4ab8ff][i % 6];
      b.add(new THREE.CylinderGeometry(0.08, 0.1, SEAT - 0.04, 14), 0xf3e4d0, { b: 0, p: [x, (SEAT - 0.04) / 2, z], ro: 0.7 });
      const cg = new THREE.SphereGeometry(1, 18, 8, 0, TAU, 0, PI * 0.5);
      b.raw(cg, capC, { b: 0, p: [x, SEAT - 0.05, z], s: [0.2, 0.07, 0.2], ro: 0.4, gl: 0.06 }); cg.dispose();
      for (let k = 0; k < 4; k++) { const aa = k * 1.6 + i; b.ell(0, 0xfff4e0, [x + Math.cos(aa) * 0.12, SEAT + 0.005, z + Math.sin(aa) * 0.12], [0.022, 0.006, 0.022], { gl: 0.3 }); }
      // bekers (met schuim)
      const mb = mugB[i], mp = abs[mb];
      b.add(new THREE.CylinderGeometry(0.035, 0.03, 0.07, 14), 0xc87a3a, { b: mb, p: [mp[0], mp[1], mp[2]], ro: 0.45 });
      b.add(new THREE.CylinderGeometry(0.031, 0.031, 0.004, 14), [0xffd84a, 0x5aff9a, 0xff6ad5][i % 3], { b: mb, p: [mp[0], mp[1] + 0.03, mp[2]], gl: 0.9 });
      b.ell(mb, 0xfff8ec, [mp[0], mp[1] + 0.036, mp[2]], [0.034, 0.014, 0.034], { ro: 0.9, gl: 0.1 });
      b.add(new THREE.TorusGeometry(0.02, 0.006, 6, 10, PI), 0xc87a3a, { b: mb, p: [mp[0] + 0.035, mp[1], mp[2]], r: [0, 0, -PI / 2], ro: 0.45 });
      // gespeelde kaart (verschijnt bij 'card')
      const cb = playedB[i], cp = abs[cb];
      b.add(new THREE.BoxGeometry(0.06, 0.003, 0.085), 0xffffff, { b: cb, p: cp, r: [0, a + 0.3 * (rnd() - 0.5), 0], ro: 0.5, gl: 0.15 });
      b.ell(cb, i % 2 ? 0xff4d6d : 0x1d1240, [cp[0], cp[1] + 0.002, cp[2]], [0.012, 0.002, 0.014], { gl: 0.3, seg: [8, 4] });
    }
    // dobbelstenen + stapel
    for (const di of [d0, d1]) {
      const p = abs[di];
      b.add(new THREE.BoxGeometry(0.045, 0.045, 0.045), 0xfaf6ff, { b: di, p, r: [0, rnd() * 3, 0], ro: 0.3, gl: 0.1 });
      b.ell(di, 0xff4d6d, [p[0], p[1] + 0.0225, p[2]], [0.007, 0.002, 0.007], { gl: 0.4, seg: [6, 4] });
    }
    for (let k = 0; k < 6; k++) b.add(new THREE.BoxGeometry(0.06, 0.004, 0.085), k % 2 ? 0x7a4cff : 0x6a3fc0, { b: pile, p: [abs[pile][0], abs[pile][1] + k * 0.0045 - 0.012, abs[pile][2]], r: [0, k * 0.07, 0], ro: 0.5 });
    // kaarsje op tafel
    b.add(new THREE.CylinderGeometry(0.018, 0.02, 0.07, 10), 0xfff1d8, { b: 0, p: [-0.15, TH + 0.035, 0.12], ro: 0.6, gl: 0.2 });
    b.ell(0, 0xffc83a, [-0.15, TH + 0.085, 0.12], [0.012, 0.022, 0.012], { gl: 2.0 });
    return { geo: b.build() };
  });
  const rel = releaser(key);
  // tafel-skelet
  const bones = names.map((nm) => { const bn = new THREE.Bone(); bn.name = nm; return bn; });
  bones.forEach((bn, i) => { if (par[i] >= 0) { bones[par[i]].add(bn); bn.position.set(abs[i][0], abs[i][1], abs[i][2]); } });
  const mesh = new THREE.SkinnedMesh(e.geo, creatureMaterial());
  mesh.add(bones[0]); mesh.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones); mesh.bind(skel);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 1.3);
  root.add(mesh);
  const rest = abs.map((a) => a.slice());
  // spelers
  const kinds = opts.kinds || ['frog', 'beetle', 'shroom', 'ladybug', 'moth', 'frog'];
  const players = [];
  const st = new Float32Array(n * 4);   // per tafel-item: sprong-snelheid / hoogte
  for (let i = 0; i < n; i++) {
    const kind = kinds[i % kinds.length];
    let p;
    if (kind === 'frog') p = makeFrog({ variant: i % 2 ? 'player' : 'guest', seed: 31 + i * 17, cards: true, scale: 0.82, action: 'idle' });
    else if (kind === 'beetle') p = makeBeetle({ action: 'idle', scale: 1.05, color: [0x2ad0b8, 0xff8a3a, 0x9a6aff][i % 3] });
    else if (kind === 'moth') p = makeMoth({ action: 'idle', scale: 1.0 });
    else if (kind === 'ladybug') p = makeLadybug({ action: 'idle', scale: 1.25, seed: i });
    else p = makeMushroomKid({ role: 'dancer', action: 'idle', scale: 1.25, seed: i * 3 + 1 });
    p.seated = true;
    const a = seatA[i];
    const sc = p.root.scale.x;
    p.root.position.set(Math.sin(a) * SR, SEAT + 0.0, Math.cos(a) * SR);
    p.root.rotation.y = a + PI;
    if (p.kind === 'beetle') { const I = p.L.idx; p.acts = { ...BAND_ACTS, idle: ACTS.idle }; p._noLute = true; }
    p.setAction('idle');
    p.gestT = 1 + rnd() * 3; p.slot = i;
    root.add(p.root);
    players.push(p);
  }
  // beetles aan tafel: luit wegzetten (schaal 0)
  for (const p of players) if (p.kind === 'beetle' || p.kind === 'moth') {
    const I = p.L.idx, prop = I.lute ?? I.flute;
    const base = p.layers;
    p.layers = (c, dt, o) => { c.bones[prop].scale.setScalar(0.0001); if (p.kind === 'moth') { c.bones[I.wUL].rotation.y = -0.5; c.bones[I.wUR].rotation.y = 0.5; } base && base(c, dt, o); };
  }
  const shown = new Float32Array(n);
  const GEST = ['playCard', 'laugh', 'slam', 'shuffle', 'think', 'playCard', 'talk'];
  const DUR = { playCard: 2.2, laugh: 2.0, slam: 2.2, shuffle: 2.2, think: 2.6, talk: 2.4, idle: 0 };
  let jolt = 0;
  for (const p of players) p.onEvent = (ev, c) => {
    if (ev === 'card') shown[c.slot] = 4.5;
    if (ev === 'slam') {
      jolt = 1;
      for (let i = 0; i < n; i++) { st[i * 2] = 1.1 + rnd() * 0.5; }
      st[n * 2] = 1.4; st[n * 2 + 1] = 1.2;
      for (const q of players) if (q !== c && q.action === 'idle') { q.setAction('laugh'); q.gestT = 1.6 + rnd(); }
    }
  };
  const jy = new Float32Array(names.length), jv = new Float32Array(names.length);
  const api = {
    root, players, mesh,
    update(dt, t, o) {
      dt = Math.min(dt, 0.1);
      for (const p of players) {
        p.gestT -= dt;
        if (p.gestT <= 0) {
          if (p.action !== 'idle') { p.setAction('idle'); p.gestT = 1.2 + rnd() * 2.5; }
          else { const g = GEST[(rnd() * GEST.length) | 0]; p.setAction(g); p.gestT = DUR[g]; }
        }
        p.update(dt, t, o);
      }
      // slaan: alles op tafel springt
      if (jolt > 0) { for (let i = 1; i < names.length; i++) { jv[i] = (1.2 + 0.8 * Math.abs(Math.sin(i * 7.1))) * 0.9; } jolt = 0; }
      for (let i = 1; i < names.length; i++) {
        jv[i] -= 9.8 * dt; jy[i] += jv[i] * dt;
        if (jy[i] < 0) { jy[i] = 0; jv[i] = jv[i] < -0.5 ? -jv[i] * 0.3 : 0; }
        bones[i].position.set(rest[i][0], rest[i][1] + jy[i], rest[i][2]);
        bones[i].rotation.set(jy[i] * 3 * Math.sin(i), 0, jy[i] * 4 * Math.cos(i * 2));
      }
      for (let i = 0; i < n; i++) {
        shown[i] = Math.max(0, shown[i] - dt);
        const s = shown[i] > 0 ? Math.min(1, (4.5 - shown[i]) * 8) * Math.min(1, shown[i] * 3) : 0.0001;
        bones[playedB[i]].scale.set(s, s, s);
      }
    },
    setGesture(i, name) { const p = players[i]; if (p) { p.setAction(name); p.gestT = DUR[name] ?? 2; } },
    dispose() { root.parent?.remove(root); for (const p of players) p.dispose(); skel.dispose(); rel.dispose(); },
  };
  return api;
}

// ===========================================================================
// KIKKERPAK voor Snuf (Kikkerkoning)
// ===========================================================================
// const suit = makeFrogSuit();  const off = attachFrogSuit(snuf, suit);
// per frame: suit.update(dt, t, { speed, grounded, vy });   tong: suit.shootTongue(lengteInMeter, duur?)
// klaar: off()  (zet Snuf weer zichtbaar) ; suit.dispose()
export function makeFrogSuit(opts = {}) {
  const c = makeFrog({ variant: 'king', seed: 5, action: 'auto', scale: opts.scale ?? 1.2 });
  c.acts = { ...FROG_ACTS, ...SUIT_ACTS };
  c.tongueLen = 0; c.tongueT = -1; c.tongueDur = 0.45; c.tongueMax = 3;
  c.air = 0; c.land = 0; c.runPh = 0; c.wasGround = true;
  const base = c.update.bind(c);
  c.update = function (dt, t, o = {}) {
    c.mv = o;
    const g = o.grounded !== false;
    if (g && !c.wasGround) c.land = 1;
    c.wasGround = g;
    c.land = Math.max(0, c.land - dt * 5);
    c.runPh += dt * (1.2 + Math.min(o.speed || 0, 9) * 0.75);
    if (c.tongueT >= 0) { c.tongueT += dt; if (c.tongueT > c.tongueDur) c.tongueT = -1; }
    return base(dt, t, o);
  };
  c.shootTongue = (len = 2.5, dur = 0.45) => { c.tongueMax = len; c.tongueDur = dur; c.tongueT = 0; c.fire('tongue'); };
  c.croak = () => { c.setAction('croak'); };
  // tongpunt in wereldruimte (bv. om een bolletje te pakken)
  c.getTongueTip = (out) => c.getAnchor('tip', out);
  c.setAction('auto');
  return c;
}
const SUIT_ACTS = {
  auto(c, o, u, t) {
    const m = c.mv || {}, s = c.sp, A = s.AL, k = s.k;
    const spd = Math.min(m.speed || 0, 9), g = m.grounded !== false, vy = m.vy || 0;
    const run = clamp(spd / 3, 0, 1);
    if (!g) {
      // sprong: gestrekt omhoog, kikkerpoten gespreid bij het vallen
      const up = clamp(vy / 6, -1, 1);
      S(o, B.body, 1 - 0.06 * up, 1 + 0.1 * up, 1 - 0.06 * up);
      for (const sd of SIDES) {
        F(o, c, sd, s.hip[0] * (1.6 - 0.4 * up), s.footY + (up > 0 ? -0.06 : 0.02), s.hip[2] - (up > 0 ? 0.08 : -0.04));
        R(o, sd < 0 ? B.footL : B.footR, up > 0 ? 0.9 : -0.3, 0, sd * 0.3);
        H(o, c, sd, s.S[0] + A * (0.5 - 0.2 * up), s.S[1] + A * (up > 0 ? 0.55 : -0.1), s.S[2] + A * 0.1);
        HR(o, c, sd, 0, 0, up > 0 ? PI * 0.75 : 0.9);
      }
      R(o, B.head, -0.15 * up, 0, 0); mouth(o, c, up > 0 ? 0.25 : 0.5);
      c._eyeOpen = up > 0 ? 0.8 : 1.1;
    } else if (run > 0.05) {
      // huppel-ren: lijf stuitert, voeten zwiepen, armen pompen
      const p = c.runPh * TAU * 0.5, sw = Math.sin(p), bo = Math.abs(Math.cos(p));
      P(o, B.body, 0, (bo * 0.05 - 0.01) * run, 0.02 * run);
      R(o, B.body, 0.18 * run, sw * 0.12 * run, 0);
      R(o, B.head, -0.12 * run, -sw * 0.08, 0);
      for (const sd of SIDES) {
        const q = sd * sw;
        F(o, c, sd, s.hip[0] * 1.1, s.footY + Math.max(0, -q) * 0.1 * run, s.hip[2] + q * 0.17 * run);
        R(o, sd < 0 ? B.footL : B.footR, q * 0.5 * run, 0, 0);
        H(o, c, sd, s.S[0] + A * 0.2, s.S[1] - A * (0.75 - 0.25 * run), s.S[2] - q * A * 0.6 * run);
        HR(o, c, sd, -q * 0.8, 0, 0.2);
      }
      mouth(o, c, 0.2 * run);
    } else FROG_ACTS.idle(c, o, u, t);
    // landen: plat-drukken
    if (c.land > 0) { S(o, B.body, 1 + c.land * 0.18, 1 - c.land * 0.22, 1 + c.land * 0.18); P(o, B.body, 0, -c.land * 0.05, 0); }
    suitTongue(c, o);
  },
  croak(c, o, u, t) { FROG_ACTS.croak(c, o, u, t); suitTongue(c, o); if (u > 2.2) c.setAction('auto'); },
};
function suitTongue(c, o) {
  const I = c.L.idx;
  let ext = 0;
  if (c.tongueT >= 0) { const x = c.tongueT / c.tongueDur; ext = x < 0.35 ? ease(x / 0.35) : 1 - ease((x - 0.35) / 0.65); }
  const len = Math.max(0.0001, ext * c.tongueMax / (c.root.scale.x || 1));
  S(o, I.tongue, 1, 1, len);
  P(o, I.tip, 0, 0, len - 0.0);
  S(o, I.tip, ext > 0.01 ? 1 : 0.0001, ext > 0.01 ? 1 : 0.0001, ext > 0.01 ? 1 : 0.0001);
  if (ext > 0) { const ja = 0.5 * Math.min(1, ext * 3); o[B.jaw * 9 + 3] += ja; o[I.tongue * 9 + 3] -= ja * 0.9; o[I.tip * 9 + 3] -= ja * 0.9; o[I.tongue * 9 + 8] = len; P(o, I.tip, 0, len * Math.sin(ja * 0.9), 0); }
  else S(o, I.tongue, 0.0001, 0.0001, 1);
}
// Zet het kikkerpak op Snuf (character uit character.js): verbergt Snufs eigen meshes, schaalt het pak naar ~1.25× Snuf.
// Geeft een functie terug die alles terugzet.
export function attachFrogSuit(character, suit) {
  const root = character.root || character;
  const hidden = [];
  root.traverse((o) => { if (o.isMesh && o.visible && !isInside(o, suit.root)) { hidden.push(o); o.visible = false; } });
  root.add(suit.root);
  suit.root.position.set(0, 0, 0); suit.root.rotation.set(0, 0, 0);
  return () => { for (const o of hidden) o.visible = true; root.remove(suit.root); };
}
function isInside(o, r) { for (let p = o; p; p = p.parent) if (p === r) return true; return false; }

// ---------------------------------------------------------------------------
function mulberry(a) { a = (a | 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function ease(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }

// globale tel-helper: geef alle wezens in één keer de tel (bv. vanuit audio.onBeat)
export const CREATURE_ACTIONS = {
  fairy: ['hover', 'fly', 'wave', 'sit', 'dance', 'talk', 'idle'],
  frog: ['idle', 'talk', 'croak', 'crossArms', 'scan', 'clap', 'dance', 'drum', 'sit', 'wave', 'laugh', 'cheer', 'think', 'playCard', 'slam', 'shuffle'],
  band: ['play', 'idle', 'dance', 'clap', 'wave'],
  dancer: ['dance', 'idle', 'clap', 'cheer', 'wave'],
  suit: ['auto', 'croak'],
};
