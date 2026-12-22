// firebird.js — vuurvogel (model + houding), overgenomen uit het eigen Snuf-spel (birds.js), zonder dorp-gedrag
import * as THREE from 'three';
import { V2D, F2D, SU, reg, regHull, schilNormalen } from './stijl.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ---------------------------------------------------------------------------
// Model uitpakken (één keer; geometrie wordt per level opnieuw naar de GPU gestuurd)
// ---------------------------------------------------------------------------
let META = null, BUF = null, loading = null;
export function loadBirds() {
  return loading || (loading = import('./birds_model.js').then(async (m) => {
    const s = atob(m.B64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    BUF = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    META = m.META;
  }).catch((e) => { loading = null; throw e; }));
}
function unpack(off, n, comp, T) {   // byte-vlakken (+ delta bij 2/4 bytes) → array
  const B = T.BYTES_PER_ELEMENT, out = new T(n * comp);
  for (let c = 0; c < comp; c++) {
    if (B === 1) { for (let i = 0; i < n; i++) out[i * comp + c] = BUF[off + i]; off += n; } else {
      let a = 0;
      for (let i = 0; i < n; i++) { let v = 0; for (let j = 0; j < B; j++) v |= BUF[off + j * n + i] << (8 * j); a = (a + v) | 0; out[i * comp + c] = a; }
      off += n * B;
    }
  }
  return { a: out, off };
}
function makeGeos() {   // KNAL: alleen de middelste LOD (9k driehoeken); de zware versie wordt niet uitgepakt
  const one = [META.lods[1]].map((L) => {
    let o = L.off, r; const n = L.nv, g = new THREE.BufferGeometry();
    const rd = (cnt, comp, T) => { r = unpack(o, cnt, comp, T); o = r.off; return r.a; };
    const pos = rd(n, 3, Int16Array), fold = rd(n, 3, Int16Array), idx = rd(L.nt, 3, L.wide ? Uint32Array : Uint16Array), nor = rd(n, 3, Int8Array), fn = rd(n, 3, Int8Array),
      col = rd(n, 3, Uint8Array), x = rd(n, 3, Uint8Array), jt = rd(n, 2, Uint8Array), w = rd(n, 1, Uint8Array);
    const pad = (a, T) => { const b = new T(n * 4); for (let i = 0; i < n; i++) { b[i * 4] = a[i * 3]; b[i * 4 + 1] = a[i * 3 + 1]; b[i * 4 + 2] = a[i * 3 + 2]; } return b; };   // 4-byte uitlijning voor de GPU
    const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = jt[i * 2]; si[i * 4 + 1] = jt[i * 2 + 1]; sw[i * 4] = w[i]; sw[i * 4 + 1] = 255 - w[i]; }
    g.setAttribute('position', new THREE.BufferAttribute(pad(pos, Int16Array), 4, true));
    g.setAttribute('aFold', new THREE.BufferAttribute(pad(fold, Int16Array), 4, true));
    g.setAttribute('normal', new THREE.BufferAttribute(pad(nor, Int8Array), 4, true));
    g.setAttribute('aFoldN', new THREE.BufferAttribute(pad(fn, Int8Array), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(pad(col, Uint8Array), 4, true));
    g.setAttribute('aX', new THREE.BufferAttribute(pad(x, Uint8Array), 4, false));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4, false));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);   // echte bol staat op de mesh (SkinnedMesh.boundingSphere)
    return g;
  }); return [one[0], one[0], one[0]];
}

// ---------------------------------------------------------------------------
// Gedeeld materiaal
// ---------------------------------------------------------------------------
const PB = 14;   // index van het parameter-bot
function patch(sh, depth) {
  const QK = (META.Q * META.K).toFixed(5);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>
attribute vec4 aFold; attribute vec4 aFoldN; attribute vec4 aX; varying float vGl;
uniform float uTime;
mat4 bP; float bF, bFl, bSide;`)
    .replace('#include <begin_vertex>', `
  bP = getBoneMatrix(${PB}.0);
  bSide = position.x > 0.0 ? 0.0 : 1.0;
  bF = mix(bP[0].x, bP[0].y, bSide); bFl = aX.y / 255.0;
  vec3 transformed = mix(position.xyz, aFold.xyz, bF) * ${QK};
  { float k = aX.z, f2 = bFl * bFl;
    vec3 bN = normalize(mix(normal.xyz, aFoldN.xyz, bF));
    if (k < 0.5) { float w = sin(uTime * 7.0 + bP[2].z + position.x * 26.0 + position.z * 9.0) * 0.05 * bP[2].w;
      transformed.y += f2 * (mix(bP[0].z, bP[0].w, bSide) + w) * (1.0 - bF); transformed += bN * f2 * bP[1].x * 0.07 * bF; }
    else if (k < 1.5) transformed += bN * bFl * bP[1].x * 0.16 + vec3(0.0, 1.0, 0.0) * bFl * bP[1].x * 0.05;
    else if (k > 3.5 && k < 4.5) { transformed.y += bFl * bP[1].x * 0.35 + bFl * bP[1].w * 0.3; transformed.z += bFl * bP[1].w * 0.16; transformed.x += sin(uTime * 2.1 + bP[2].z + position.z * 20.0) * 0.03 * bFl; }
    else if (k > 4.5) { transformed.y += f2 * (bP[2].x + sin(uTime * 1.7 + bP[2].z - bFl * 3.0 + position.x * 8.0) * 0.10); transformed.x += f2 * (bP[2].y + sin(uTime * 1.3 + bP[2].z - bFl * 2.5) * 0.12); } }`);
  if (depth) return;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n#if STIJL > 0\nvarying vec2 vO; varying vec3 vWn; uniform vec4 uLn;\n#ifdef HULL\nattribute vec3 aO;\n#endif\n#endif')
    .replace('#include <project_vertex>', `#include <project_vertex>
#if STIJL > 0
  vO = (modelMatrix * vec4(transformed, 1.0)).xy - modelMatrix[3].xy; vWn = vNormal;
#ifdef HULL
  { vec2 d = normalize(vNormal.xy + vec2(1e-4)); mvPosition.xy += d * uLn.x * 0.62 * (0.85 + 0.3 * sin(vO.x * 4.0 + vO.y * 6.0 + uLn.w)) + uLn.yz; gl_Position = projectionMatrix * mvPosition; }
#endif
#endif`);
  sh.vertexShader = sh.vertexShader
    .replace('#include <beginnormal_vertex>', `
  vec3 objectNormal; { mat4 q = getBoneMatrix(${PB}.0); float f = position.x > 0.0 ? q[0].x : q[0].y; objectNormal = normalize(mix(normal.xyz, aFoldN.xyz, f) + 1e-5); }`)
    .replace('#include <color_vertex>', `
  { mat4 q = getBoneMatrix(${PB}.0); vec3 c = color.rgb * color.rgb; float a = q[1].y, ca = cos(a), sa = sin(a); vec3 ax = vec3(0.57735);
    c = c * ca + cross(ax, c) * sa + ax * dot(ax, c) * (1.0 - ca); vColor = vec4(max(c, 0.0), 1.0); vGl = aX.x / 255.0 * (0.55 + 0.6 * q[1].z) + 0.02 + 0.14 * q[2].w; }   // in de lucht iets meer eigen gloed`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGl; varying vec3 vWn;\n' + F2D)
    .replace('#include <colorspace_fragment>', `
#if STIJL > 0
  { vec3 b = pow(max(vColor.rgb, 0.0), vec3(0.4545));
#ifdef HULL
#if STIJL == 3
    gl_FragColor = vec4(ramp(b, 2.0), 1.0);
#else
    gl_FragColor = vec4(uInk, 1.0);
#endif
#else
    gl_FragColor = vec4(toon(b, normalize(vWn), vec3(0.3, 0.0, 0.0)), 1.0);
#endif
  }
#else
#include <colorspace_fragment>
#endif`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 vd = normalize(vViewPosition); float fr = pow(1.0 - abs(dot(vd, normal)), 3.0);
    totalEmissiveRadiance += vColor.rgb * (0.13 + vGl * 1.25) + (vColor.rgb * 0.7 + vec3(0.10, 0.08, 0.22)) * fr * 0.5; }`)
    .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vColor.rgb * (1.25 + vGl * 2.0) + 0.10);   // Snufs lampje vlakbij mag de veren niet uitbleken\n#include <opaque_fragment>');
}
function makeMats() {
  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  const obc = (sh) => { sh.uniforms.uTime = uTime; Object.assign(sh.uniforms, SU); patch(sh, false); }; mat.onBeforeCompile = obc; mat.customProgramCacheKey = () => 'birds-v1'; reg(mat);
  const hull = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.BackSide }); hull.onBeforeCompile = obc; hull.customProgramCacheKey = () => 'birds-h1'; hull.defines = { ...hull.defines, HULL: 1 }; reg(hull);
  const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dep.onBeforeCompile = (sh) => { sh.uniforms.uTime = uTime; patch(sh, true); }; dep.customProgramCacheKey = () => 'birds-d1';
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });   // schaduw-dubbel: alleen in de schaduwkaart zichtbaar
  return { mat, hull, dep, ghost, uTime };
}

// ---------------------------------------------------------------------------
// Eén vogel: botten + houding. Alles in T (doel) → A (gedempt); rate per kanaal.
// ---------------------------------------------------------------------------
const CH = ['foldL', 'foldR', 'pitch', 'roll', 'dy', 'leg', 'n1x', 'n1y', 'n2x', 'n2y', 'hx', 'hy', 'hz', 'jaw', 'lid', 'tail', 'tailY', 'ruff', 'crest', 'shL', 'shR', 'elL', 'elR', 'swL', 'swR', 'stepL', 'stepR'];
const RATE = { foldL: 3.6, foldR: 3.6, pitch: 4, roll: 3.5, dy: 6, leg: 4.5, jaw: 16, lid: 20, tail: 3, tailY: 2, ruff: 9, crest: 6, shL: 6, shR: 6, elL: 5, elR: 5, swL: 5, swR: 5, stepL: 14, stepR: 14 };
const HIP = 36 * 0.028;   // heup boven de grond (schaal 1)
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4();
export class Bird {
  constructor(geos, mats, o) {
    this.o = o; this.scale = o.scale; this.hue = o.hue || 0; this.geos = geos;
    this.root = new THREE.Group(); this.root.name = 'vogel_' + o.name; this.root.scale.setScalar(o.scale); this.root.rotation.order = 'YXZ';
    const K = META.K, piv = { ...META.piv, body: [0, 36, -14] }, bones = [], by = {};
    for (const n of META.bones) { const b = new THREE.Bone(); b.name = n; bones.push(b); by[n] = b; }
    const par = { neck1: 'body', neck2: 'neck1', head: 'neck2', jaw: 'head', eyes: 'head', tail: 'body', tail2: 'tail', legL: 'body', legR: 'body', shL: 'body', elL: 'shL', shR: 'body', elR: 'shR' };
    this.rest = {};
    for (const n of META.bones) {
      const p = piv[n], q = par[n] ? piv[par[n]] : [0, 0, 0]; const b = by[n];
      b.position.set((p[0] - q[0]) * K, (p[1] - q[1]) * K, (p[2] - q[2]) * K); this.rest[n] = b.position.clone(); (par[n] ? by[par[n]] : this.root).add(b);
    }
    const pb = new THREE.Bone(); bones.push(pb); this.b = by;
    this.root.updateMatrixWorld(true);
    const sk = this.skel = new THREE.Skeleton(bones), P = this.P = new Float32Array(16);
    sk.update = () => { sk.constructor.prototype.update.call(sk); sk.boneMatrices.set(P, PB * 16); };
    this.mesh = new THREE.SkinnedMesh(geos[2], mats.mat); this.mesh.bind(sk, new THREE.Matrix4()); this.mesh.name = 'vogel';
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, -1), 5.4); this.mesh.raycast = () => {};
    this.mesh.receiveShadow = false; this.root.add(this.mesh); if (mats.hull) { const h = this.hull = regHull(new THREE.SkinnedMesh(geos[2], mats.hull)); h.bind(sk, new THREE.Matrix4()); h.boundingSphere = this.mesh.boundingSphere; this.mesh.add(h); }
    this.shadow = new THREE.SkinnedMesh(geos[2], mats.ghost); this.shadow.bind(sk, new THREE.Matrix4()); this.shadow.customDepthMaterial = mats.dep; this.shadow.castShadow = true; this.shadow.visible = false;
    this.shadow.boundingSphere = this.mesh.boundingSphere; this.shadow.raycast = () => {}; this.root.add(this.shadow);
    this.T = {}; this.A = {}; for (const c of CH) this.T[c] = this.A[c] = 0; this.T.foldL = this.T.foldR = this.A.foldL = this.A.foldR = 1;
    this.lod = 2; this.t = Math.random() * 50; this.ph = Math.random() * TAU; this.blinkT = 1 + Math.random() * 4; this.blink = 0;
    this.flap = 0; this.flapT = 0; this.flapHz = 1.15; this.phase = Math.random() * TAU; this.flexL = 0; this.flexR = 0; this.squash = 0; this.squashV = 0; this.breath = 1;
    this.look = new THREE.Vector3(); this.lookW = 0; this.lookT = 0; this.k = 1;   // k: dempings-versneller
    this.glow = 1; this.prevYaw = 0; this.tailV = 0; this.tailX = 0;
  }
  setLod(i) { if (i !== this.lod) { this.lod = i; this.mesh.geometry = this.geos[i]; } }
  // basis-houding zetten; activiteiten passen daarna T aan
  standPose() {
    const T = this.T; for (const c of CH) T[c] = 0;
    T.foldL = T.foldR = 1; T.tail = 0.22;
    this.flapT = 0;
  }
  flyPose() {
    const T = this.T; for (const c of CH) T[c] = 0;
    T.leg = 1.25; T.n1x = 0.42; T.n2x = 0.22; T.hx = -0.42; T.tail = 0.16; T.crest = -0.5;
  }
  // nek omlaag: d = 0 (rechtop) … 1 (snavel bij de grond)
  down(d) { const T = this.T; T.pitch += 0.42 * d; T.n1x += 0.95 * d; T.n2x += 0.62 * d; T.hx += -0.12 * d + 0.25 * d * d; T.tail += 0.12 * d; }
  update(dt, t, stand) {
    const A = this.A, T = this.T, b = this.b, R = this.rest; this.t += dt;
    for (let i = 0; i < CH.length; i++) { const c = CH[i]; A[c] = damp(A[c], T[c], (RATE[c] || 4.2) * this.k, dt); }
    // knipperen
    this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = 2 + Math.random() * 4; this.blink = 0.2; }
    this.blink = Math.max(0, this.blink - dt); const lid = Math.max(A.lid, this.blink > 0 ? sst(0, 0.06, this.blink) * (1 - sst(0.14, 0.2, this.blink)) : 0);
    // kijken naar een wereldpunt (verdeeld over nek en kop)
    this.lookW = damp(this.lookW, this.lookT, 3, dt); let ly = 0, lx = 0;
    if (this.lookW > 0.01) {
      _v.copy(this.look); this.root.worldToLocal(_v); const hy = 2.95, hz = 1.4; const yaw = clamp(Math.atan2(_v.x, _v.z - 0.6), -2.0, 2.0), dist = Math.hypot(_v.x, _v.z - hz);
      ly = yaw * this.lookW; lx = clamp(Math.atan2(hy - _v.y, Math.max(0.6, dist)), -0.5, 0.95) * this.lookW;
    }
    // ademen + veer bij landen
    const br = Math.sin(this.t * 1.7 + this.ph), bw = this.breath;
    this.squashV += (-this.squash * 90 - this.squashV * 9) * dt; this.squash += this.squashV * dt;
    const dy = A.dy + br * 0.012 * bw * stand - this.squash * 0.35;
    b.body.position.set(R.body.x, R.body.y + dy, R.body.z); b.body.rotation.set(A.pitch + br * 0.012 * bw, 0, A.roll);
    b.body.scale.setScalar(1 + br * 0.008 * bw * stand);
    const ls = Math.max(0.25, (HIP + dy) / HIP), un = 1 / b.body.scale.x;
    for (let i = 0; i < 2; i++) { const L = i ? b.legR : b.legL, st = i ? A.stepR : A.stepL; L.rotation.set(A.leg - A.pitch * stand + st * 0.5, 0, -A.roll * stand); L.scale.set(un, un * (stand > 0.5 ? ls : 1) * (1 - 0.18 * Math.max(0, st)), un); }
    b.neck1.rotation.set(A.n1x + lx * 0.15 + br * 0.012, A.n1y + ly * 0.32, 0, 'YXZ'); b.neck2.rotation.set(A.n2x + lx * 0.25, A.n2y + ly * 0.34, 0, 'YXZ');
    b.head.rotation.set(A.hx + lx * 0.6, A.hy + ly * 0.34, A.hz, 'YXZ');
    b.jaw.rotation.set(A.jaw * 0.35, 0, 0);
    const ex = 1 - 0.09 * lid; b.eyes.scale.set(ex, 1 - 0.88 * lid, 1); b.eyes.position.set(R.eyes.x, R.eyes.y, R.eyes.z);
    // staart sleept na bij draaien
    const yaw = this.root.rotation.y, w = dt > 0 ? clamp(angD(this.prevYaw, yaw) / dt, -2.5, 2.5) : 0; this.prevYaw = yaw;
    this.tailX = damp(this.tailX, w, 1.8, dt);
    b.tail.rotation.set(A.tail + br * 0.01 - A.pitch * 0.5 * stand, A.tailY + this.tailX * 0.28, 0); b.tail2.rotation.set(A.tail * 0.35, A.tailY * 0.6 + this.tailX * 0.30, 0);
    // vleugelslag: neerslag iets sneller dan opslag; buitenvleugel loopt achter, veerpunten nog verder
    this.flap = damp(this.flap, this.flapT, 3.2, dt); this.phase += dt * TAU * this.flapHz * (Math.cos(this.phase) < 0 ? 1.18 : 0.86); if (this.phase > TAU) this.phase -= TAU;
    const F = this.flap, s = Math.sin(this.phase), s2 = Math.sin(this.phase - 1.0), s3 = Math.sin(this.phase - 1.9), c = Math.cos(this.phase);
    const op = 1 - A.foldL, oq = 1 - A.foldR, gl = 0.05 * Math.sin(this.t * 0.9 + this.ph) * (1 - F);
    const up1 = F * (0.62 * s + 0.12) + gl + 0.05 * (1 - F), up2 = F * (0.50 * s2 - 0.10) - gl * 0.5 + 0.03 * (1 - F);
    const tw = F * c * -0.20;
    b.shL.rotation.set(tw * op, A.swL * op, (up1 + A.shL) * op); b.shR.rotation.set(tw * oq, -A.swR * oq, -(up1 + A.shR) * oq);
    b.elL.rotation.set(tw * 0.6 * op, (A.swL * 0.6 + F * Math.max(0, c) * 0.22) * op, (up2 + A.elL) * op); b.elR.rotation.set(tw * 0.6 * oq, -(A.swR * 0.6 + F * Math.max(0, c) * 0.22) * oq, -(up2 + A.elR) * oq);
    const bob = F * -s3 * 0.55;
    const P = this.P; P[0] = clamp(A.foldL + F * Math.max(0, c) * 0.10, 0, 1); P[1] = clamp(A.foldR + F * Math.max(0, c) * 0.10, 0, 1); P[2] = -bob * 0.5 + 0.10 * (1 - F); P[3] = P[2];
    P[4] = A.ruff + br * 0.05 * stand; P[5] = this.hue; P[6] = this.glow + 0.35 * Math.sin(this.t * 1.4); P[7] = A.crest;
    P[8] = -b.body.rotation.x * 0.3 + F * s2 * 0.22; P[9] = -this.tailX * 0.5; P[10] = this.ph; P[11] = 1 - stand;
    this.bobY = -F * s * 0.16;   // lijf deint tegen de slag in
  }
  // wereldpositie: 'beak' (snavelpunt), 'head', 'chest', 'tailL'/'tailR', 'tipL'/'tipR'
  anchor(n, out) {
    const K = META.K, a = ANCH[n], b = this.b[a[0]], p = META.piv[a[0]] || [0, 0, 0], pv = a[0] === 'body' ? [0, 36, -14] : p;
    b.updateWorldMatrix(true, false); return out.set((a[1] - pv[0]) * K, (a[2] - pv[1]) * K, (a[3] - pv[2]) * K).applyMatrix4(b.matrixWorld);
  }
  dispose() { this.skel.dispose(); this.root.parent?.remove(this.root); }
}
// ankers in model-mm (na omzetting: x links, y omhoog vanaf de grond, z naar voren)
const ANCH = { beak: ['head', 0, 101, 75], cheek: ['head', 6, 107, 62], brow: ['head', 0, 113, 58], chest: ['body', 0, 58, 40], back: ['body', 0, 80, 0], flankL: ['body', 21, 60, 4], flankR: ['body', -21, 60, 4], bellyL: ['body', 17, 42, 6], tailL: ['tail2', 40, 0, -195], tailR: ['tail2', -40, 0, -195], tipL: ['elL', 158, 122, -50], tipR: ['elR', -158, 122, -50] };
export const _test = { makeGeos, makeMats };
