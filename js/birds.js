// birds.js — de Reuzenvogels van Zwammendorp: vriendelijke vuurvogels die boven het dorp vliegen, landen, rondkijken en in
// "De Vogelweide" (achterdorp) gevoerd, geborsteld en gewassen worden. Snuf kan meedoen (VOEREN / AAIEN).
//
// Model: js/birds_model.js (gegenereerd door /home/claude/birdbuild/build_birds.py uit de STL's; lui ingeladen).
// Per vogel 1 SkinnedMesh met een gedeeld materiaal; 3 LOD-geometrieën (~54k / ~9k / ~1,2k driehoeken) die worden omgewisseld.
// INGEVOUWEN VLEUGELS: elke vertex heeft een tweede positie/normaal (aFold/aFoldN) waarin elke veer al op zijn plek langs de flank
//   ligt; `fold` (0 = gespreid, 1 = dicht) mengt daartussen, per vleugel apart. Zo klapt de vleugel echt dicht als dakpannen.
// PER-VOGEL PARAMETERS (vouw, wapper van de veerpunten, opgezette veren, kleurtint, gloed) zitten in een extra 'bot' in de
//   bot-textuur → alle vogels delen één materiaal/shader.
//
// API: await loadBirds();  const b = buildBirds(scene, env, { createCharacter, makeProp, kids, level });
//   b.npc (Veerle, voor level.npcs) · b.colliders · b.setup(api) · b.update(dt, t, wdt, ctx) · b.busy / b.scn (Snuf doet mee) · b.dispose()
import * as THREE from 'three';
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
function makeGeos() {
  return META.lods.map((L) => {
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
  });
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
  sh.vertexShader = sh.vertexShader
    .replace('#include <beginnormal_vertex>', `
  vec3 objectNormal; { mat4 q = getBoneMatrix(${PB}.0); float f = position.x > 0.0 ? q[0].x : q[0].y; objectNormal = normalize(mix(normal.xyz, aFoldN.xyz, f) + 1e-5); }`)
    .replace('#include <color_vertex>', `
  { mat4 q = getBoneMatrix(${PB}.0); vec3 c = color.rgb * color.rgb; float a = q[1].y, ca = cos(a), sa = sin(a); vec3 ax = vec3(0.57735);
    c = c * ca + cross(ax, c) * sa + ax * dot(ax, c) * (1.0 - ca); vColor = vec4(max(c, 0.0), 1.0); vGl = aX.x / 255.0 * (0.55 + 0.6 * q[1].z) + 0.02 + 0.14 * q[2].w; }   // in de lucht iets meer eigen gloed`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGl;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 vd = normalize(vViewPosition); float fr = pow(1.0 - abs(dot(vd, normal)), 3.0);
    totalEmissiveRadiance += vColor.rgb * (0.13 + vGl * 1.25) + (vColor.rgb * 0.7 + vec3(0.10, 0.08, 0.22)) * fr * 0.5; }`)
    .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vColor.rgb * (1.25 + vGl * 2.0) + 0.10);   // Snufs lampje vlakbij mag de veren niet uitbleken\n#include <opaque_fragment>');
}
function makeMats() {
  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = uTime; patch(sh, false); }; mat.customProgramCacheKey = () => 'birds-v1';
  const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dep.onBeforeCompile = (sh) => { sh.uniforms.uTime = uTime; patch(sh, true); }; dep.customProgramCacheKey = () => 'birds-d1';
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });   // schaduw-dubbel: alleen in de schaduwkaart zichtbaar
  return { mat, dep, ghost, uTime };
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
    this.mesh.receiveShadow = false; this.root.add(this.mesh);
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

// ---------------------------------------------------------------------------
// Hoogteraster van dorp + bosrand (4 m cellen, hoogte × 4; offline gemeten met /tmp-script in het echte level: bomen, huizen, kroeg).
// Vliegbanen blijven hier altijd ruim boven; landingen kiezen de vrijste aanvliegrichting.
// ---------------------------------------------------------------------------
const GX = -72, GZ = -60, GC = 4, GW = 36, GD = 60;
const GRID = (() => { const s = atob('AAAAAABMR6Tgh4SEfHYIAwABAYCMmJaPMtHRU1hcaAAAAAAAAAAAAABG4TZ0hYaGg3MIAgAEAgGOnZyQMz7mVFlbYgAAAAAAAAAAAABK4jiBiYuChnwDAgAKBAeNnJqRMDrmVFpcXQAAAAAAAAAAAABMR8zMi4x/e3oDAQAEBgqKj4+xsjxGVV9kYwAAAAAAAAAAAABMRrHMfn54dXUBBQEIBgePk5GOsdDQVmFmZgAAAAAAAAAAAABGQ7GGhYWBDgoHAAEBBweSlZaRidDQVWBlZgAAAAAAAAAAAABAQn2EhYR+dgcHBgABCQePkpDMzINKTldeYAAAAAAAAAAAAABCRG6BhnyAfXkHBQACBgg1iIjMzIFNTVBYXQAAAAAAAAAAAABCQ0RE431+enkIBQAIAwiAjJCTi4XMzFBVXQAAAAAAAAAAAABBPulC43d6fHYHCAgIAQh6ipGSk4+37FFSWAAAAAAAAAAAAABJ6elFZXB8fXgfFxoaGxyAhIqKkJLs7E9LTgAAAAAAAAA8QwDi4khISEtydFFgWhwaHR56f4GJjZG6ulZITFdcAAAAAABGSEdPV1dPUE9WXmRkXxgAGh0WDkZeYWe6WlhWXF5fXAAAAABLUFFYWFxWVVRYW2BkXz4BAQwPEUZbZmhsX1xeaGZlYFEAAABIT05bW1tXWFRZXGBgXzwBAQoPDyROXmpjYV1iZ2pkXgAAAABARkpaYF1fW1pZWF1dUQEAAAABFRhFWGBkY1pdX2JgWQAAAABMS0lVWlxeVlVOVFxTAQAAAAQEGR1BWV5fWh9ZVlRWSwAAAEdOU1BJH1FSFxcCGB4WAQICAgUKGRoYARYXFQAATFJRAQAAAEdNVFJMHyIiGhoAAAAAAAAJBwMCABMXFxoaFQBTWl5YXQAAAEJOUE9NAgAAERAJCAAJCgkCAwMJCQAWFg4SEgRaYWJjYFUAAABCSElIAgAAAAYFBgAACQgJCAAAAAABAAUFAARWXWBdYl4AAAA4Q0IAAAABBQYEBhgYFAYAAQASGhoRFBIEDQ5LVlpeXFsAAABEV1RUPBgYBQAAEBkcFwsJAAAWHxwWEwYEDxBRWFRXWlgAAABPXFhZQBsYAQYAAhgXFAAACQIWHBwWBAQQGBhSVlJWV1YAAFBZYV5aUBQTEgoAAwARAAAJAAADFRAGAAAWGhpdX11bXFgAAFVaX1xSTQIWFgwGAQEQCQAACQICDBkaFQAVHhpgYGRjXFYAAE5aXFpURgIeHhoDBwYYGhcJABIXFhkaFQAAGxxbY2dlYWIAAFZdXmBXBBQeHhoGBQIdHBkJARIaFxQRAAAAHB1KZWhoZloAAFhgZmRhWBQUDRAMBAQYGRgACQ0SFRYUAgIAEBcAYmJjYVQAAGBjamdiXwMNExMMCQkEAAAJAAUAExUQEhkUHR0DTFNUKwAAAFxgZmheXA4RGBgDAQAADgABCQAZGhIBEhYVHR1DUlhYXmJUAFdfX1xWVw4AExAEAAAVGRIJABkfHx0AABIRAgU+S1pfYGNdAEdWW1xYUgQREQQABwAVFhIAABsiIh0DABAEBgUAVV1fYGRbXGJeZGJWURIEAwMADAsADQEUFBkiIhgEGRsZABIUW1xeYl5ZaGRiYGFXSBIRAAwSEgEJAiAsLCIICAACGRsZAxgVU1hdXV4AZGZfX1pWABAREQwWEgIQEiMpKSIECAAVFg4DARNVVFpiXl9QYGNgXlQ8AgQUFAwLCwIQEiMoKCAKAgESEg4AAQhSXGFoZFxaXl5bVk4jGhkcIyMEAAsBAQgfHwoCBgIAEgAAAAVUXWBlYl5gXFZMUSIjIxkeJCMEAQ8OAgANBAICBQIWGBQBAwQEXFpdUlRcVk8YACAjIhgWHh4CAg4PDwAAAAECBgEVFhMCBRQUEFVVBVpjXwABBRoeHBoWAAYCFBMQEAkJCQAAAQIAGBgCBBgaGRYXClVjYmECDgYEEhUSBAYKAgEAAAIAAAAIAQAHFhYLAhgdGRYWClNeY14HCAIEAAAiIgEBDg0AAAMACQABAg0CCQEBCBQVFBACAgJVYlICEgIAEgglJiAIEhUHAAAQEAAAAAEPAwMAAAAOEA4HBERRPREZEgAREQQlJB4AEhIARkZHSUZGAgMLCwQACQAAAAQDA0VMIhUZFQAQBAoCAhgYAABGVFRUVFRURgELCwIAAAAAABcXAABTVhIVEgAZHRkIFhwcAEZUVGBgYGBUVEYBAQEACQAAHCUlIkxTXFMBCgAeHx0RFBsbAEhUYGBdWGBgVEYACAAACQAAHyYnJBpMW1oBCgkdHhsKAQIAAElUYGBmZl9gVEsAICEaAAABBiQkH0xYWVQIAgICAgAAAAAAAElUYF9mZ15gVFQ8ISEeIiMgDAwXG05VUQIDEBABAAAJAAAJAUZUYGAEXGBgVEYAHR0YJCQgDAwUF05XWFESEgUFCQAAAAAEA0ZUVGBgYGBUVEYABgYCIiIeAAAAAFJXUkgSEBkZAAAAABsdGwBGVFRUVFRURgAABhkfHgIAAAAABFRaW08CBRkZDAAAABsdGggARkZGVEZGAAAAAhsgIAFZUg4CAlVaWFBGQ0YYFBkZSEYAUFFFAEpRTU0+QQhLX2BiWVRgXVcPT1pfWFJUUE1NT0tSUFBTWFNORlVWV1RGR0dWYmRlYVxhYlxXVlheW15fVlFPUlRWU09YXllOTVJUVlJQSlRZZW1sX1ldYV9NWl9eXWFgWlZSUldUU1BaX1tRT0pPU1FQTldfZ2poYFheXF1XXGJeWFxWVk9UVlZWTU9WW1ZTS0hNTE9PSVFcZmRjYk1ZWlZWW1tbREpPUEdNUVNVREJSV1JDR0dIRAA6AE1KX2RfAABRWVFSV1ZU'), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; })();
function hAt(x, z) {   // hoogste punt in de cel + buren (ruim)
  const i = Math.floor((x - GX) / GC - 0.5), j = Math.floor((z - GZ) / GC - 0.5); let m = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const p = i + a, q = j + b; const h = p < 0 || q < 0 || p >= GW || q >= GD ? 26 : GRID[q * GW + p] / 4; if (h > m) m = h; }
  return m;
}

// ---------------------------------------------------------------------------
// Deeltjes: gloeiende vonkjes, hartjes, hooisprietjes + de zachte gloed om elke vogel (1 draw call)
// ---------------------------------------------------------------------------
class Embers {
  constructor(scene, n, fixed) {
    this.n = n; this.fixed = fixed; this.next = fixed; const mk = (c) => new Float32Array(n * c);
    this.p = mk(3); this.c = mk(4); this.s = mk(2); this.v = mk(3); this.l = mk(1); this.m = mk(1); this.b = mk(3); this.g = mk(1);
    const g = this.geo = new THREE.BufferGeometry(), at = (a, k) => { const b = new THREE.BufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('position', at(this.p, 3)); g.setAttribute('aC', at(this.c, 4)); g.setAttribute('aS', at(this.s, 2));
    this.U = { uH: { value: 400 }, uF: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aC; attribute vec2 aS; varying vec4 vC; varying float vK; uniform float uH, uF;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(0.3, -mv.z); vC = aC; vC.a *= exp(-uF * uF * d * d); vK = aS.y; gl_PointSize = aS.x <= 0.0 ? 0.0 : min(aS.x * uH / d, 220.0); if (aC.a <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `varying vec4 vC; varying float vK;
void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float a;
  if (vK > 0.5) { q.y = -q.y; q *= 1.15; q.y -= 0.12; float x = abs(q.x); float h = q.y - sqrt(x) * 0.62; a = smoothstep(0.98, 0.80, length(vec2(q.x, h * 1.15))); }
  else { float r = dot(q, q); a = max(0.0, 1.0 - r); a = a * a * a * (0.35 + 1.1 * a); }
  gl_FragColor = vec4(vC.rgb * a * vC.a, 1.0);
  #include <colorspace_fragment>
}` });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5; const v2 = new THREE.Vector2();
    this.pts.onBeforeRender = (r, s, cam) => { r.getDrawingBufferSize(v2); this.U.uH.value = v2.y * 0.5 * cam.projectionMatrix.elements[5]; this.U.uF.value = s.fog?.density || 0; };
    this.pts.raycast = () => {}; scene.add(this.pts);
  }
  put(x, y, z, vx, vy, vz, life, size, r, g, b, grav = 0, heart = 0) {
    const i = this.next; if (++this.next >= this.n) this.next = this.fixed;
    const j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz; this.b[j] = r; this.b[j + 1] = g; this.b[j + 2] = b;
    this.l[i] = this.m[i] = life; this.s[i * 2] = size; this.s[i * 2 + 1] = heart; this.g[i] = grav;
  }
  glow(i, x, y, z, size, a) { const j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.c[i * 4] = 1.0; this.c[i * 4 + 1] = 0.48; this.c[i * 4 + 2] = 0.22; this.c[i * 4 + 3] = a; this.s[i * 2] = size; }
  hearts(p, n) { for (let i = 0; i < n; i++) this.put(p.x + (Math.random() - 0.5) * 0.9, p.y + Math.random() * 0.4, p.z + (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.5, 0.7 + Math.random() * 0.7, (Math.random() - 0.5) * 0.5, 1.3 + Math.random() * 0.8, 0.24 + Math.random() * 0.16, 1, 0.22, 0.5, -0.1, 1); }
  puff(p, n, sp, r, g, b, size = 0.16) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = sp * (0.4 + Math.random()); this.put(p.x, p.y, p.z, Math.cos(a) * q, 0.4 + Math.random() * sp * 0.6, Math.sin(a) * q, 0.5 + Math.random() * 0.7, size, r, g, b, 1.6); } }
  update(dt) {
    for (let i = this.fixed; i < this.n; i++) {
      const L = this.l[i]; if (L <= 0) continue; const k = (this.l[i] = L - dt) / this.m[i], j = i * 3, q = i * 4;
      if (k <= 0) { this.c[q + 3] = 0; continue; }
      const d = Math.exp(-1.2 * dt); this.v[j] *= d; this.v[j + 2] *= d; this.v[j + 1] = this.v[j + 1] * d - this.g[i] * dt;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      this.c[q] = this.b[j]; this.c[q + 1] = this.b[j + 1]; this.c[q + 2] = this.b[j + 2]; this.c[q + 3] = Math.min(1, k * 2.2) * Math.min(1, (1 - k) * 9);
    }
    const a = this.geo.attributes; a.position.needsUpdate = a.aC.needsUpdate = a.aS.needsUpdate = true;
  }
  dispose() { this.pts.parent?.remove(this.pts); this.geo.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------------------
// De Vogelweide: indeling (wereld-meters). Pleintje (-40, 146), r 9; de paden (-32,140) → midden → (-54,140) blijven vrij.
// ---------------------------------------------------------------------------
const SPOTS = [
  { x: -43, z: 150, yaw: 2.67, w: true, home: true },      // vaste plek van de oudste vogel (wordt geborsteld en gewassen)
  { x: -34, z: 148.4, yaw: -2.5, w: true },
  { x: -40.5, z: 138.4, yaw: 0.15, w: true },
  { x: -48.2, z: 138.4, yaw: 0.9, w: true, y: 1.45, high: true },   // op de reuzenstronk
  { x: 25, z: 11.5, yaw: -1.5 }, { x: -41, z: 21, yaw: 1.4 }, { x: 28, z: 51, yaw: -1.7 }, { x: 23, z: 66, yaw: -2.0 }, { x: -24, z: 97, yaw: 1.2 },
  { x: 35, z: 91, yaw: -2.4 }, { x: 43, z: 125, yaw: -2.2 },
];
const STREET = [[0, 73, 10], [0, 56, 5.5], [0, 34, 5.5], [2, 16, 9]];   // scheervlucht: x, z, hoogte
const FLOCK = [
  { name: 'Vuurtje', scale: 1.0, hue: 0, home: true },
  { name: 'Saffraan', scale: 0.92, hue: 0.10, loop: [0, 40, 25, 32, 9.5, 1], low: true },
  { name: 'Pluimpje', scale: 0.74, hue: -0.24, loop: [-2, 58, 33, 46, 15, -1] },
  { name: 'Kobalt', scale: 1.06, hue: -0.12, loop: [2, 38, 40, 42, 27, 1] },
  { name: 'Robijn', scale: 0.84, hue: -0.38, loop: [-8, 88, 32, 28, 12, 1], low: true },
];

function weideProps(root, colliders, disp) {
  const list = [], c = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = (a, b) => a + (b - a) * rnd();
  const add = (geo, col, x, y, z, ry = 0, rx = 0, rz = 0, s = 1) => {
    const g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose(); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); c.set(col);
    for (let i = 0; i < n; i += 3) { const k = 0.88 + rnd() * 0.24; for (let j = 0; j < 3; j++) { a[(i + j) * 3] = c.r * k; a[(i + j) * 3 + 1] = c.g * k; a[(i + j) * 3 + 2] = c.b * k; } }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.setScalar(s)); g.applyMatrix4(M); list.push(g);
  };
  const cyl = (x, z, r, h, y0 = 0) => colliders.push({ type: 'cyl', x, z, r, y0, y1: y0 + h, tag: 'vogelweide' });
  const Cy = (a, b, h, n = 10, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open), Bx = (a, b, d) => new THREE.BoxGeometry(a, b, d);
  // nesten: gevlochten takken, stro en gespikkelde eieren
  for (const [x, z, r] of [[-50, 148.6, 1.75], [-38.4, 156, 1.6]]) {
    for (let k = 0; k < 3; k++) add(new THREE.TorusGeometry(r - 0.1 * k, 0.24 - k * 0.03, 5, 20), [0x5a3a22, 0x6e4a2a, 0x7e5a34][k], x, 0.16 + k * 0.2, z, 0, Math.PI / 2);
    for (let i = 0; i < 54; i++) { const a = rnd() * TAU, q = r + R(-0.25, 0.28); add(Cy(0.02, 0.035, R(0.8, 1.7), 4), [0x8a6238, 0x5e3e24, 0xa87c48][i % 3], x + Math.sin(a) * q, R(0.1, 0.72), z + Math.cos(a) * q, a + R(-0.4, 0.4), R(-0.25, 0.25), Math.PI / 2 + R(-0.4, 0.4)); }
    add(new THREE.SphereGeometry(r * 0.96, 14, 5, 0, TAU, 0, Math.PI / 2).scale(1, 0.26, 1), 0xffd050, x, 0.28, z);
    for (let i = 0; i < 26; i++) { const a = rnd() * TAU, q = r * Math.sqrt(rnd()) * 0.85; add(Bx(0.03, 0.02, R(0.3, 0.6)), [0xffe890, 0xe8b040][i % 2], x + Math.sin(a) * q, 0.31 + Math.sqrt(Math.max(0, r * r * 0.92 - q * q)) * 0.26, z + Math.cos(a) * q, rnd() * TAU, R(-0.3, 0.3)); }
    cyl(x, z, r + 0.1, 0.9);
  }
  // stronk om op te landen
  { const x = -48.2, z = 138.4; add(Cy(1.15, 1.35, 1.4, 14), 0x5a3a2a, x, 0.7, z); add(Cy(1.12, 1.12, 0.06, 18), 0xc89a5e, x, 1.42, z); for (let i = 1; i < 4; i++) add(new THREE.TorusGeometry(0.27 * i, 0.018, 3, 18), 0x8a6238, x, 1.45, z, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; add(Cy(0.1, 0.34, 1.1, 6), 0x4a3022, x + Math.sin(a) * 1.35, 0.28, z + Math.cos(a) * 1.35, a, -0.95); } cyl(x, z, 1.25, 1.45); }
  // zitstok op twee gaffels
  { const x = -33.4, z = 155.4; for (const s of [-1.3, 1.3]) { add(Cy(0.11, 0.16, 1.5, 7), 0x5a3a2a, x + s, 0.75, z); cyl(x + s, z, 0.18, 1.5); } add(Cy(0.13, 0.13, 3.5, 8), 0x8a6238, x, 1.52, z, 0, 0, Math.PI / 2); }
  // drinkbak
  { const x = -44.4, z = 140.2, ry = 0.35; add(Bx(2.3, 0.12, 0.8), 0x5a3a2a, x, 0.3, z, ry); for (const s of [-1, 1]) { add(Bx(2.3, 0.4, 0.08), 0x7a5230, x + Math.sin(ry) * s * 0.4, 0.5, z + Math.cos(ry) * s * 0.4, ry); add(Bx(0.1, 0.62, 0.86), 0x6a4628, x + Math.cos(ry) * s * 1.13, 0.4, z - Math.sin(ry) * s * 1.13, ry); cyl(x + Math.cos(ry) * s * 0.6, z - Math.sin(ry) * s * 0.6, 0.55, 0.75); }
    add(Bx(2.1, 0.02, 0.7), 0x7fe8ff, x, 0.58, z, ry); list[list.length - 1].userData.w = 1; }
  // voerhoek: hooibalen, zakken, emmers met bessen, borstelrek
  { const x = -33.8, z = 135.4; const bale = (bx, by, bz, ry) => { add(Bx(1.1, 0.6, 0.65), 0xffd458, bx, by, bz, ry); for (const s of [-0.28, 0.28]) add(Bx(0.05, 0.63, 0.68), 0x7a4a2a, bx + Math.cos(ry) * s, by, bz - Math.sin(ry) * s, ry); };
    bale(x, 0.3, z, 0.2); bale(x + 1.25, 0.3, z + 0.25, -0.1); bale(x + 0.6, 0.9, z + 0.1, 0.35); cyl(x, z, 0.62, 0.62); cyl(x + 1.25, z + 0.25, 0.62, 0.62); cyl(x + 0.6, z + 0.1, 0.5, 1.2);
    for (let i = 0; i < 3; i++) { const bx = x - 1.4 - i * 0.62, bz = z + 0.45 + (i % 2) * 0.25; add(Cy(0.24, 0.18, 0.36, 12, true), [0x9aa4c0, 0x7a8ad0, 0xb07a4a][i], bx, 0.18, bz); add(Cy(0.225, 0.2, 0.05, 12), 0xd83a5a, bx, 0.27, bz); for (let k = 0; k < 9; k++) { const a = k * 2.4, q = 0.05 * Math.sqrt(k); add(new THREE.IcosahedronGeometry(0.06, 0), [0xff4a6a, 0xff8a3a, 0xc83aff][k % 3], bx + Math.sin(a) * q, 0.32, bz + Math.cos(a) * q); } cyl(bx, bz, 0.25, 0.4); }
    for (const s of [0, 1]) add(Cy(0.05, 0.06, 1.3, 6), 0x5a3a2a, x + 2.2, 0.65, z + 1.0 + s * 1.2); add(Bx(0.08, 0.1, 1.4), 0x7a5230, x + 2.2, 1.2, z + 1.6); for (let k = 0; k < 3; k++) { add(Bx(0.1, 0.2, 0.09), 0xe8c070, x + 2.13, 1.0, z + 1.2 + k * 0.4); add(Bx(0.05, 0.12, 0.09), 0xfff0d0, x + 2.05, 1.0, z + 1.2 + k * 0.4); } cyl(x + 2.2, z + 1.6, 0.35, 1.3); }
  // opstapje naast de vaste vogel
  { const x = STEP.x, z = STEP.z, ry = STEP.yaw; for (let k = 0; k < 2; k++) add(Bx(0.85, 0.25 * (k + 1), 0.4), [0x9a6a3a, 0x7a5230][k], x - Math.sin(ry) * (0.42 - 0.42 * k), 0.125 * (k + 1), z - Math.cos(ry) * (0.42 - 0.42 * k), ry); cyl(x, z, 0.42, 0.5); }
  // bordje
  { const x = -29.6, z = 145; for (const s of [-1.12, 1.12]) add(Cy(0.07, 0.09, 1.9, 7), 0x5a3a2a, x - 0.35 * s, 0.95, z + s * 0.93); cyl(x, z, 0.35, 1.9); }
  const water = list.filter((g) => g.userData.w), solid = list.filter((g) => !g.userData.w);
  const geo = mergeGeometries(solid); solid.forEach((g) => g.dispose()); const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor * 0.10;'); }; mat.customProgramCacheKey = () => 'weide-v1';
  const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.name = 'vogelweide'; root.add(m); disp.push(geo, mat);
  const wm = new THREE.MeshStandardMaterial({ color: 0x3ab8e8, emissive: 0x1a6a9a, roughness: 0.15 }), w = new THREE.Mesh(water[0], wm); root.add(w); disp.push(water[0], wm);
  // eieren
  const eg = []; for (const [x, y, z, rx, rz] of [[-50.4, 0.98, 148.4, 0.3, 0.2], [-49.5, 0.98, 148.9, -0.2, -0.4], [-49.9, 0.96, 147.8, 0.5, 0], [-38.2, 0.94, 156.1, 0.2, -0.3]]) { const g = new THREE.SphereGeometry(0.34, 14, 10); g.scale(1, 1.32, 1); g.rotateX(rx); g.rotateZ(rz); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const sp = rnd() < 0.24; a.set(sp ? [0.5, 0.1, 0.04] : [1.0, 0.78, 0.42], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.translate(x, y, z); eg.push(g); }
  const e = mergeGeometries(eg); eg.forEach((g) => g.dispose()); const em = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: 0x3a1a08 }), eM = new THREE.Mesh(e, em); root.add(eM); disp.push(e, em);
  // bord met tekst
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; const g = cv.getContext('2d');
  g.fillStyle = '#7a5230'; g.fillRect(0, 0, 512, 192); g.strokeStyle = '#4a2f1a'; g.lineWidth = 3; for (let y = 48; y < 192; y += 48) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(160, y + 6, 340, y - 6, 512, y + 2); g.stroke(); } g.lineWidth = 12; g.strokeRect(6, 6, 500, 180);
  g.fillStyle = '#ffe9a8'; g.textAlign = 'center'; g.font = '800 62px "Baloo 2", sans-serif'; g.fillText('De Vogelweide', 256, 92); g.font = '700 34px "Baloo 2", sans-serif'; g.fillStyle = '#ffb84a'; g.fillText('voeren · aaien · borstelen', 256, 146);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; const sg = new THREE.BoxGeometry(2.1, 0.8, 0.08), sm = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.35 }), s = new THREE.Mesh(sg, sm);
  s.position.set(-29.6, 1.5, 145); s.rotation.y = Math.atan2(0.93, 0.35); s.castShadow = true; root.add(s); disp.push(sg, sm, tx);
}
const H0 = SPOTS[0], STEP = (() => { const s = 1.42, a = H0.yaw; return { x: H0.x + Math.cos(a) * s, z: H0.z - Math.sin(a) * s, yaw: Math.atan2(-Math.cos(a), Math.sin(a)) }; })();   // links van de vaste vogel, kijkt naar zijn flank

const mkPose = () => ({ w: 1, gL: [-0.42, 0.52, 0.12, 0, 0, 0.3], gR: [0.42, 0.52, 0.12, 0, 0, -0.3], wL: new THREE.Vector3(), wR: new THREE.Vector3(), wLw: 0, wRw: 0, lx: 0, lz: 0, tw: 0, udy: 0, hrx: 0, hry: 0, hrz: 0, mo: 0, eye: 1, eyeS: 1, brow: 0, sy: 0 });
const VEERLE = {
  adult: [
    ['Welkom bij De Vogelweide! Ik ben Veerle, ik hou de vogels. En zij houden mij van mijn werk.', 'Mensen noemen ze reuzenvogels. Vuurtje noemt ze "familie". Hij noemt mij "ontbijt", maar dat is liefde.', 'Ga er maar voor staan: VOEREN mag, AAIEN ook. Niet aan de staart, dan krijg je een vleugel op je kanis.'],
    ['Ze vliegen elke dag een rondje boven het dorp. Een soort politiehelikopter, maar dan met fatsoen.', 'Bessen vinden ze heerlijk. Gegiste bessen nóg heerlijker. Vraag maar niet waarom Kobalt gisteren achterstevoren landde.'],
    ['Weet je wat zo’n vogel per dag uitpoept? Nee? Fijn, hou dat zo.', 'Eén keer goed borstelen en ze glimmen een week. Probeer dat maar eens met je eigen haar, Snuf.'],
  ],
  kids: [
    ['Hoi Snuf! Welkom bij De Vogelweide. Ik ben Veerle en ik zorg voor de reuzenvogels.', 'Ze zien er groot uit, maar ze zijn zo lief als een knuffel!', 'Ga maar bij een vogel staan. Dan mag je VOEREN of AAIEN.'],
    ['De vogels vliegen elke dag rondjes boven het dorp. Zwaai maar eens!', 'Als ze moe zijn, landen ze hier voor een bad en een borstelbeurt.'],
    ['In het nest liggen eieren. Ssst… misschien komen er kleintjes uit!', 'Vuurtje is de oudste. Die vindt kriebels bij de snavel het allerfijnst.'],
  ],
};

export function buildBirds(scene, env, { createCharacter, makeProp, kids = false, level }) {
  const root = new THREE.Group(); root.name = 'Vogels'; scene.add(root);
  const geos = makeGeos(), mats = makeMats(), disp = [], colliders = [], chars = [];
  const gh = (x, z) => level.groundHeight(x, z) ?? 0;
  weideProps(root, colliders, disp);
  const em = new Embers(root, 260, FLOCK.length);
  const birds = FLOCK.map((o, i) => { const b = new Bird(geos, mats, o); b.i = i; b.w = 0; b.vel = new THREE.Vector3(); b.st = 'fly'; b.stT = 0; b.act = 'idle'; b.actT = 2 + Math.random() * 2; b.roll = 0; b.pit = 0; b.stand = 0; b.cool = 0; b.spot = null; b.burst = 1; b.glide = 0; b.swoop = 12 + i * 7; b.trail = 0; b.callT = 20 + i * 9;
    b.p0 = new THREE.Vector3(); b.v0 = new THREE.Vector3(); b.p1 = new THREE.Vector3(); b.v1 = new THREE.Vector3(); b.busy = null;
    b.col = { type: 'cyl', x: 0, z: 0, r: 0.95 * o.scale, y0: -99, y1: -98, tag: 'villager' }; colliders.push(b.col); root.add(b.root); return b; });

  // snavelhoogte/-afstand per 'omlaag'-waarde meten (schaal 1), zodat emmer, Snuf en verzorger precies goed staan
  const DN = 21, dnY = new Float32Array(DN), dnZ = new Float32Array(DN);
  { const b = birds[0], sc = b.root.scale.x; b.root.scale.setScalar(1); b.root.position.set(0, 0, 0); b.root.rotation.set(0, 0, 0);
    for (let i = 0; i < DN; i++) { b.standPose(); b.down(i / (DN - 1)); for (const c of CH) b.A[c] = b.T[c]; b.breath = 0; b.update(1e-5, 0, 1); b.root.updateMatrixWorld(true); b.anchor('beak', _v); dnY[i] = _v.y; dnZ[i] = _v.z; }
    b.breath = 1; b.root.scale.setScalar(sc); b.standPose(); for (const c of CH) b.A[c] = b.T[c]; }
  const downFor = (y) => { for (let i = 1; i < DN; i++) if (dnY[i] <= y) return (i - 1 + (dnY[i - 1] - y) / Math.max(1e-4, dnY[i - 1] - dnY[i])) / (DN - 1); return 1; };
  const zFor = (d) => { const f = d * (DN - 1), i = Math.min(DN - 2, f | 0); return lerp(dnZ[i], dnZ[i + 1], f - i); };

  // landingsplekken controleren op vrije ruimte + beste aanvlieg-/vertrekrichting
  const spots = SPOTS.filter((s) => s.w || !(level.colliders || []).some((q) => q.tag !== 'villager' && (q.type === 'cyl' ? Math.hypot(s.x - q.x, s.z - q.z) < q.r + 2.2 : q.min && s.x > q.min.x - 2.2 && s.x < q.max.x + 2.2 && s.z > q.min.z - 2.2 && s.z < q.max.z + 2.2))).map((s) => {
    const o = { ...s, y: gh(s.x, s.z) + (s.y || 0), bird: null }; let bi = 1e9, bo = 1e9;
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * TAU, sx = Math.sin(a), sz = Math.cos(a); let m = -1e9;
      for (let d = 5; d <= 30; d += 2.5) m = Math.max(m, hAt(s.x + sx * d, s.z + sz * d) + 1.5 - (s.y || 0) - 13 * Math.pow(Math.min(1, d / 24), 1.1));
      const ci = m + Math.abs(angD(a + Math.PI, s.yaw)) * 0.5, co = m + Math.abs(angD(a, s.yaw)) * 0.8;
      if (ci < bi) { bi = ci; o.inA = a; } if (co < bo) { bo = co; o.outA = a; }
    }
    o.risk = Math.max(bi, bo); return o;
  }).filter((s) => s.w || s.risk < 7);
  let S = null, callCd = 14, playerPos = new THREE.Vector3(0, 0, 0);
  const sfx = (n, o) => S?.sfx(n, o);
  const vol = (p, r) => clamp(1 - Math.hypot(p.x - playerPos.x, (p.y - playerPos.y) * 0.7, p.z - playerPos.z) / r, 0, 1);

  // ---- toestanden ----
  function perch(b, s) { b.st = 'stand'; b.spot = s; s.bird = b; b.root.position.set(s.x, s.y, s.z); b.root.rotation.set(0, s.yaw, 0); b.prevYaw = s.yaw; b.stand = 1; b.standPose(); for (const c of CH) b.A[c] = b.T[c]; b.flap = 0; b.stayT = 14 + Math.random() * 22; setAct(b, 'idle', 1 + Math.random() * 2); }
  function pickSpot(b) {
    let best = null, bs = -1e9;
    for (const s of spots) { if (s.bird || s.home) continue; const dp = Math.hypot(s.x - playerPos.x, s.z - playerPos.z); if (dp < 3.5) continue;
      const q = Math.random() * 2 + (dp < 45 ? 1.6 : 0) + (s.w ? 0.9 : 0) - (b.lastSpot === s ? 3 : 0); if (q > bs) { bs = q; best = s; } }
    return best;
  }
  function setAct(b, a, T) { b.act = a; b.actT = 0; b.actD = T; b.side = Math.random() < 0.5 ? -1 : 1; b.ev = 0; }
  const ACTS = [['idle', 3, 2.5, 5], ['look', 3, 2.5, 4.5], ['preen', 2.2, 4, 6.5], ['shake', 1.2, 1.7, 1.7], ['stretch', 1.3, 3.4, 3.8], ['peck', 1.4, 3, 4], ['rest', 1.2, 7, 11], ['call', 0.35, 2, 2]];
  function nextAct(b) { let r = Math.random() * 13.65, i = 0; while (i < ACTS.length - 1 && (r -= ACTS[i][1]) > 0) i++; const a = ACTS[i]; if (a[0] === b.act || (b.o.home && a[0] === 'stretch' && Math.random() < 0.7)) return setAct(b, 'idle', 1.5 + Math.random() * 2); setAct(b, a[0], a[2] + Math.random() * (a[3] - a[2])); }
  function call(b, v = 1) { const q = vol(b.root.position, 60) * v; if (q > 0.04) sfx('birdCry', { vol: q * 0.8, pitch: 1.25 - b.scale * 0.3 }); }

  function standing(b, dt, t) {
    const T = b.T, s = b.spot; b.standPose(); b.k = 1; b.actT += dt; b.lookT = 0; b.breath = 1; b.flapHz = 1.15;
    // na de landing in pasjes naar de juiste kant draaien; vlak voor vertrek naar de vertrekrichting
    const want = b.st === 'leave' ? s.outA : s.yaw, dy = angD(b.root.rotation.y, want);
    if (Math.abs(dy) > 0.03) { const w = clamp(dy * 2, -1, 1) * 0.95; b.root.rotation.y += w * dt; const p = Math.sin(t * 9), m = Math.min(1, Math.abs(dy) * 4); T.stepL = Math.max(0, p) * m; T.stepR = Math.max(0, -p) * m; T.dy = -0.02 + Math.abs(p) * 0.03 * m; T.roll = p * 0.03 * m; }
    const pd = Math.hypot(playerPos.x - b.root.position.x, playerPos.z - b.root.position.z), near = pd < 12 && Math.abs(playerPos.y - b.root.position.y) < 6;
    const u = b.actT, D = b.actD, env1 = sst(0, 0.7, u) * (1 - sst(D - 0.7, D, u));
    if (b.busy) { b.act = 'idle'; b.actT = 0; b.busy.pose(b, dt, t); }
    else {
      switch (b.act) {
        case 'look': case 'idle': if (near && (b.act === 'look' || Math.sin(t * 0.5 + b.ph) > -0.2)) { b.look.copy(playerPos); b.look.y += 0.8; b.lookT = 1; T.hz = Math.sin(t * 0.8 + b.ph) * 0.16; }
          else { const a = Math.floor(t * 0.55 + b.ph) * 2.4 + b.ph; T.n1y = Math.sin(a) * 0.35; T.n2y = Math.sin(a) * 0.3; T.hy = Math.sin(a) * 0.4; T.hx = Math.cos(a * 1.7) * 0.18; T.hz = Math.sin(a * 2.3) * 0.12; } b.k = 1.25; break;
        case 'preen': { const e = env1, n = Math.sin(t * 13) * (Math.sin(t * 2.2) > -0.2 ? 1 : 0); T.n1y = b.side * 0.95 * e; T.n2y = b.side * 1.05 * e; T.hy = b.side * 0.72 * e; T.n1x = 0.18 * e; T.n2x = 0.35 * e; T.hx = (0.62 + n * 0.07) * e; T.hz = b.side * 0.2 * e; T.jaw = Math.max(0, n) * 0.5 * e; T.lid = 0.45 * e; T.ruff = 0.35 * e; T[b.side > 0 ? 'foldL' : 'foldR'] = 1 - 0.13 * e; T.roll = -b.side * 0.04 * e; break; }
        case 'shake': { const e = sst(0, 0.35, u) * (1 - sst(1.15, 1.7, u)), w = Math.sin(t * 38); T.ruff = 1.0 * e; T.roll = w * 0.07 * e; T.n1y = Math.sin(t * 38 - 0.8) * 0.3 * e; T.hz = Math.sin(t * 38 - 1.6) * 0.5 * e; T.hx = 0.15 * e; T.foldL = T.foldR = 1 - 0.10 * e; T.tailY = Math.sin(t * 30) * 0.12 * e; T.crest = e * 0.8; T.lid = e; b.k = 4;
          if (!b.ev && u > 0.45) { b.ev = 1; b.anchor('back', _v); em.puff(_v, 16, 2.2, 1, 0.5, 0.15, 0.13); if (b.wet > 0) { b.wet = 0; S?.g.drops?.splash?.(_v, 40, 1.5); } if (vol(b.root.position, 26) > 0.1) sfx('bird', { count: 1, vol: 0.6 * vol(b.root.position, 26) }); } break; }
        case 'stretch': { const e = env1, L = b.side > 0; T[L ? 'foldL' : 'foldR'] = 1 - e; T[L ? 'swL' : 'swR'] = 0.30; T[L ? 'shL' : 'shR'] = 0.22; T[L ? 'elL' : 'elR'] = 0.15; T.roll = b.side * -0.10 * e; T.n1y = b.side * 0.3 * e; T.n1x = 0.2 * e; T.tailY = b.side * 0.2 * e; T[L ? 'stepL' : 'stepR'] = 0.25 * e; T.lid = 0.3 * e; break; }
        case 'peck': { const p = Math.max(0, Math.sin(u * 3.6 - 1.2)); b.down((0.72 + 0.24 * p) * env1); T.jaw = p > 0.8 ? 0.6 : 0; T.hy = Math.sin(u * 1.1) * 0.12; b.k = 1.5; break; }
        case 'rest': { const e = env1; T.dy = -0.62 * e; T.n1x = -0.30 * e; T.n2x = 0.25 * e; T.hx = 0.10 * e; T.lid = 0.92 * sst(1.2, 2.2, u) * (1 - sst(D - 1.6, D - 0.8, u)); T.ruff = 0.32 * e; T.tail = 0.22 - 0.02 * e; T.crest = -0.4 * e; b.breath = 1.6; b.k = 0.6; break; }
        case 'call': { const e = sst(0, 0.5, u) * (1 - sst(1.5, 2, u)); T.n1x = -0.18 * e; T.n2x = -0.2 * e; T.hx = -0.35 * e; T.jaw = e * (0.8 + 0.2 * Math.sin(t * 30)); T.crest = e; T.foldL = T.foldR = 1 - 0.14 * e; if (!b.ev && u > 0.5) { b.ev = 1; if (callCd <= 0) { callCd = 26; call(b); } } break; }
      }
      if (u > D) nextAct(b);
    }
    // vertrekken
    if (!b.o.home && b.st === 'stand' && !b.busy) { b.stayT -= dt; if (b.stayT < 0) { const up = birds.reduce((n, q) => n + (q.st === 'fly' ? 1 : 0), 0); if (up < 3 || Math.random() < 0.5) { b.st = 'leave'; b.stT = 0; setAct(b, 'idle', 9); } else b.stayT = 6; } }
    if (b.st === 'leave') {
      b.stT += dt; b.lookT = 0; if (Math.abs(dy) > 0.08) b.stT = Math.min(b.stT, 0.01);
      const e = sst(0.1, 0.55, b.stT); T.dy = -0.26 * e; T.foldL = T.foldR = 1 - sst(0.35, 0.9, b.stT); T.shL = T.shR = 0.75 * e; T.elL = T.elR = 0.25 * e; T.pitch = -0.05 + 0.12 * e; T.n1x = 0.25 * e; T.crest = -0.5; b.k = 2;
      if (b.stT > 1.0) { b.st = 'takeoff'; b.stT = 0; b.p0.copy(b.root.position); const a = b.root.rotation.y; b.v0.set(Math.sin(a) * 3, 5, Math.cos(a) * 3); b.p1.set(b.p0.x + Math.sin(a) * 25, b.p0.y + 13.5, b.p0.z + Math.cos(a) * 25); b.v1.set(Math.sin(a) * 9, 1.6, Math.cos(a) * 9); b.dur = 3.9; b.lastSpot = b.spot; b.spot.bird = null; b.spot = null; b.phase = 1.2; b.flap = 1; _v.copy(b.p0); em.puff(_v, 14, 2.6, 0.5, 0.38, 0.6, 0.2); sfx('bird', { count: 3, vol: vol(b.p0, 34) }); }
    }
    b.stand = damp(b.stand, 1, 6, dt);
  }
  function hermite(b, u, out) { const u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, c = u3 - 2 * u2 + u, d = -2 * u3 + 3 * u2, e = u3 - u2, k = b.dur; return out.set(a * b.p0.x + c * k * b.v0.x + d * b.p1.x + e * k * b.v1.x, a * b.p0.y + c * k * b.v0.y + d * b.p1.y + e * k * b.v1.y, a * b.p0.z + c * k * b.v0.z + d * b.p1.z + e * k * b.v1.z); }
  function flyTo(b, dt) {   // houding uit de beweging: neus, helling, kop stil
    const v = b.vel, h = Math.hypot(v.x, v.z), P = b.root;
    b.pit = damp(b.pit, clamp(-Math.atan2(v.y, Math.max(h, 3)) * 0.75, -0.5, 0.45), 3, dt); b.roll = damp(b.roll, clamp(-Math.atan(h * b.w / 9.8) * 1.45, -0.85, 0.85), 2.4, dt);
    P.rotation.set(b.pit, P.rotation.y, b.roll); const T = b.T; T.hz = clamp(-b.roll * 0.85, -0.6, 0.6); T.hx -= b.pit * 0.7; T.n1y = clamp(b.w * 0.35, -0.3, 0.3); T.hy = clamp(b.w * 0.5, -0.35, 0.35);
  }
  function flying(b, dt, t) {
    const P = b.root.position, L = b.o.loop, T = b.T; b.flyPose(); b.k = 1; b.lookT = 0; b.stand = damp(b.stand, 0, 3, dt);
    if (b.st === 'takeoff' || b.st === 'land') {
      b.stT += dt; const u = Math.min(1, b.stT / b.dur); _v2.copy(P); hermite(b, u, P); b.vel.copy(P).sub(_v2).divideScalar(Math.max(dt, 1e-4)); if (b.vel.lengthSq() > 400) b.vel.setLength(20);
      const h = Math.hypot(b.vel.x, b.vel.z), yw = h > 0.8 ? Math.atan2(b.vel.x, b.vel.z) : b.root.rotation.y, d = angD(b.root.rotation.y, yw); b.w = damp(b.w, clamp(d * 3, -1.6, 1.6), 5, dt); b.root.rotation.y += b.w * dt;
      if (b.st === 'takeoff') {
        b.flapT = 1.25; b.flapHz = lerp(1.9, 1.3, u); b.k = 2; T.leg = 1.25 * sst(0.1, 0.45, u); T.pitch = -0.35 * (1 - sst(0.2, 0.8, u)); T.tail = -0.1;
        flyTo(b, dt); if (u >= 1) { b.st = 'fly'; b.flyT = 26 + Math.random() * 30; b.burst = 2; b.swoop = 14 + Math.random() * 16; }
      } else {
        const f = sst(0.35, 0.86, u); b.flapT = lerp(0.25, 1.2, f) * (1 - sst(0.97, 1, u) * 0.3); b.flapHz = lerp(1.1, 1.75, f); b.k = 1.6;
        T.leg = lerp(1.25, -0.42, sst(0.3, 0.72, u)); T.leg = lerp(T.leg, 0.05, sst(0.9, 1, u)); T.pitch = -0.62 * f * (1 - sst(0.93, 1, u)); T.n1x = lerp(0.42, 0.25, f); T.hx = 0.35 * f; T.tail = lerp(0.16, -0.35, f); T.swL = T.swR = -0.15 * f; T.shL = T.shR = 0.18 * f; T.crest = 0.5 * f;
        b.vel.y *= 0.5; flyTo(b, dt); b.root.rotation.x *= 1 - sst(0.85, 1, u); b.root.rotation.z *= 1 - sst(0.85, 1, u);
        if (u >= 1) { b.st = 'stand'; b.stand = 1; b.root.rotation.x = b.root.rotation.z = 0; b.roll = b.pit = 0; b.flapT = 0; b.squashV = 2.6; b.stayT = 22 + Math.random() * 26; setAct(b, Math.random() < 0.6 ? 'shake' : 'look', 1.9); _v.copy(P); _v.y += 0.1; em.puff(_v, 18, 3, 0.5, 0.4, 0.65, 0.22); const q = vol(P, 30); if (q > 0) sfx('land', { vol: q }); }
      }
      return;
    }
    // --- vrije vlucht: lus met wisselende straal, hoogte uit het raster ---
    b.flyT -= dt; if (b.st === 'fly' && b.o.low) { b.swoop -= dt; if (b.swoop < 0 && b.wp == null) { if (birds.some((q) => q.wp != null && q !== b)) b.swoop = 6; else { b.wdir = b.root.position.z > 45 ? 1 : -1; b.wp = 0; } } } else if (b.wp != null) { b.wp = null; b.swoop = 20; }
    let tx, tz, ty, rate = 0.55;
    if (b.st === 'approach') {
      const s = b.spot, sx = Math.sin(s.inA), sz = Math.cos(s.inA); tx = s.x + sx * 25; tz = s.z + sz * 25; ty = s.y + 14.5; rate = 0.95; b.stT += dt;
      if (Math.hypot(tx - P.x, tz - P.z) < 8 || (b.stT > 24 && Math.hypot(tx - P.x, tz - P.z) < 26)) {
        if (Math.hypot(s.x - playerPos.x, s.z - playerPos.z) < 2.6) { s.bird = null; b.spot = null; b.st = 'fly'; b.flyT = 8; }   // Snuf staat er: nog een rondje
        else { b.st = 'land'; b.stT = 0; b.p0.copy(P); b.v0.copy(b.vel); b.p1.set(s.x, s.y, s.z); b.v1.set(-sx * 1.2, -2.0, -sz * 1.2); b.dur = clamp(Math.hypot(P.x - s.x, P.z - s.z) / 6.2, 3.2, 6); sfx('bird', { count: 4, vol: vol(b.p1, 32) * 0.8 }); return; }
      }
    } else if (b.wp != null) {   // lage scheervlucht door de dorpsstraat
      const w = STREET[b.wdir > 0 ? b.wp : STREET.length - 1 - b.wp]; tx = w[0]; tz = w[1]; ty = w[2]; rate = 0.95; b.flyT = Math.max(b.flyT, 3); if (Math.hypot(tx - P.x, tz - P.z) < 8 && ++b.wp >= STREET.length) { b.wp = null; b.turn = 1.8; b.swoop = 26 + Math.random() * 28; }
    } else {
      const r = 1 + 0.16 * Math.sin(t * 0.045 * (1 + b.i * 0.3) + b.ph), a = Math.atan2((P.z - L[1]) / L[3], (P.x - L[0]) / L[2]) + L[5] * 0.6; tx = L[0] + Math.cos(a) * L[2] * r; tz = L[1] + Math.sin(a) * L[3] * r;
      ty = L[4] + 2.5 * Math.sin(t * 0.13 + b.ph * 2);
      if (b.flyT < 0) { const s = birds.reduce((n, q) => n + (q.spot && !q.o.home ? 1 : 0), 0) < 2 ? pickSpot(b) : null; if (s) { s.bird = b; b.spot = s; b.st = 'approach'; b.stT = 0; } else b.flyT = 6 + Math.random() * 6; }
    }
    { const a = b.root.rotation.y, x = Math.sin(a), z = Math.cos(a), g = Math.max(hAt(P.x + x * 11, P.z + z * 11), hAt(P.x + x * 20, P.z + z * 20)); if (g > P.y - 1 && g > 12) b.turn = 1.6; if (b.turn > 0) { b.turn -= dt; tx = P.z > 118 ? -34 : 0; tz = P.z > 118 ? 100 : 50; rate = 1.15; ty = Math.max(ty, g + 3); } }   // hoge bomen of de kroeg vooruit: afdraaien naar het open dorp
    let ds = angD(b.root.rotation.y, Math.atan2(tx - P.x, tz - P.z)), lift = 0;
    for (const q of birds) if (q !== b && q.stand < 0.5) { const dx = P.x - q.root.position.x, dz = P.z - q.root.position.z, d2 = dx * dx + dz * dz; if (d2 < 170) { const k = 1 - Math.sqrt(d2) / 13; lift += (P.y > q.root.position.y || (P.y === q.root.position.y && b.i > q.i) ? 1 : -1) * k * 9; ds += clamp(angD(b.root.rotation.y, Math.atan2(dx, dz)), -1, 1) * k * 1.2; } }
    b.w = damp(b.w, clamp(ds * 1.0, -rate, rate), 1.7, dt); b.root.rotation.y += b.w * dt;
    const yw = b.root.rotation.y, sx = Math.sin(yw), sz = Math.cos(yw); let hm = 0; for (let d = 0; d <= 20; d += 5) hm = Math.max(hm, hAt(P.x + sx * d, P.z + sz * d) - (d > 14 ? 1 : 0)); ty = Math.max(ty + lift, hm + 3.4);
    const vy = clamp((ty - P.y) * 0.55, -3.2, 4.2), here = hAt(P.x, P.z); b.vel.y = damp(b.vel.y, here + 3 > P.y ? 6.5 : vy, here + 3 > P.y ? 3 : 1.5, dt);
    const sp = (8.6 - clamp(b.vel.y, -3, 3) * 0.55) * (0.9 + 0.1 / b.scale); b.vel.x = sx * sp; b.vel.z = sz * sp; P.x += b.vel.x * dt; P.y += b.vel.y * dt; P.z += b.vel.z * dt;
    // slaan–zweven: paar slagen, dan glijden (bij klimmen blijven slaan)
    b.burst -= dt; if (b.burst < -b.glide) { b.burst = (2.5 + Math.floor(Math.random() * 3)) / 1.1; b.glide = 1.8 + Math.random() * 2.8; }
    b.flapT = b.burst > 0 || b.vel.y > 1.1 ? 0.95 : 0; b.flapHz = (b.vel.y > 1 ? 1.35 : 1.1) * (1.12 - 0.12 * b.scale); if (!b.flapT) { T.shL = T.shR = 0.05; T.elL = T.elR = -0.08; T.swL = T.swR = clamp(-b.vel.y * 0.03, 0, 0.12); }
    flyTo(b, dt);
    b.callT -= dt; if (b.callT < 0) { b.callT = 45 + Math.random() * 50; if (callCd <= 0 && vol(P, 60) > 0.1) { callCd = 28; call(b, 0.8); b.cry = 1.6; } }
    if (b.cry > 0) { b.cry -= dt; T.jaw = sst(0, 0.3, b.cry) * 0.9; T.crest = 0.6; }
  }

  // ---- verzorgers ----
  const prop = (n) => { const m = makeProp(n); return m; };
  const small = (geo, col, o = {}) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, ...o })); disp.push(geo, m.material); return m; };
  const man = (o, x, z, yaw, y = 0) => { const ch = createCharacter({ scale: 0.6, ...o }); const m = { ch, P: mkPose(), pos: new THREE.Vector3(x, gh(x, z) + y, z), yaw, sp: 0, t: Math.random() * 6, st: 0, s: { speed: 0, grounded: true, vy: 0, flip: -1, talking: false, hurt: 0, wave: false, carried: false, celebrate: false, pose: null } }; m.s.pose = m.P; ch.root.position.copy(m.pos); ch.root.rotation.y = yaw; root.add(ch.root); chars.push(m); return m; };
  const relax = (m, t) => { const P = m.P; P.wLw = P.wRw = 0; P.lx = P.lz = P.tw = P.hrx = P.hry = P.udy = P.mo = P.brow = 0; P.eye = 1; set6(P.gL, -0.42, 0.52 + Math.sin(t * 2.1) * 0.02, 0.12, 0, 0, 0.3); set6(P.gR, 0.42, 0.52 + Math.sin(t * 2.1 + 1) * 0.02, 0.12, 0, 0, -0.3); m.s.celebrate = m.s.wave = false; m.s.speed = 0; };
  const set6 = (a, b, c, d, e, f, g) => { a[0] = b; a[1] = c; a[2] = d; a[3] = e; a[4] = f; a[5] = g; };
  const bucketG = (() => { const a = new THREE.CylinderGeometry(0.21, 0.155, 0.32, 12, 1, true).translate(0, 0.16, 0).toNonIndexed(), b = new THREE.CylinderGeometry(0.195, 0.17, 0.06, 12).translate(0, 0.23, 0).toNonIndexed(), h = new THREE.TorusGeometry(0.2, 0.012, 4, 12, Math.PI).translate(0, 0.32, 0).toNonIndexed(), l = [[a, 0x9fb0d8], [b, 0xe03a5a], [h, 0x5a6080]], c = new THREE.Color(); for (const [g, k] of l) { c.set(k); const n = g.attributes.position.count, q = new Float32Array(n * 3); for (let i = 0; i < n; i++) q.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(q, 3)); } const r = mergeGeometries(l.map((q) => q[0])); l.forEach((q) => q[0].dispose()); return r; })();
  const bucketM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }); disp.push(bucketG, bucketM);
  const bucket = new THREE.Mesh(bucketG, bucketM), washB = new THREE.Mesh(bucketG, bucketM); bucket.castShadow = true; root.add(bucket, washB);
  const home = birds[0], hs = spots.find((s) => s.home);
  perch(home, hs);
  const feeder = man({ hoodie: 0x3f8a4a, scarf: 0xffd84a, hair: 0xe0662a, name: 'voerder' }, -35.2, 137.8, 0);
  const brusher = man({ hoodie: 0x7a4cff, scarf: 0xff8a3a, hair: 0xffd06a, name: 'borstelaar' }, STEP.x, STEP.z, STEP.yaw, 0.5);
  const SP = { x: hs.x - Math.cos(hs.yaw) * 1.45, z: hs.z + Math.sin(hs.yaw) * 1.45, yaw: Math.atan2(Math.cos(hs.yaw), -Math.sin(hs.yaw)) };
  const scrub = man({ hoodie: 0x2f9ad6, scarf: 0xffffff, hair: 0x6a3a9e, name: 'wasser', scale: 0.56 }, SP.x, SP.z, SP.yaw);
  washB.position.set(SP.x + Math.sin(hs.yaw) * 0.75, gh(SP.x, SP.z), SP.z + Math.cos(hs.yaw) * 0.75);
  colliders.push({ type: 'cyl', x: SP.x, z: SP.z, r: 0.3, y0: 0, y1: 1.1, tag: 'vogelweide' }, { type: 'cyl', x: washB.position.x, z: washB.position.z, r: 0.22, y0: 0, y1: 0.4, tag: 'vogelweide' });
  { const b = small(new THREE.BoxGeometry(0.26, 0.09, 0.14), 0xc88a4a), h = small(new THREE.BoxGeometry(0.24, 0.07, 0.12), 0xfff0d8); h.position.y = -0.07; b.add(h); brusher.ch.attach('handR', b); const sp = small(new THREE.DodecahedronGeometry(0.12, 0), 0xffd84a, { flatShading: true }); sp.scale.set(1.2, 0.8, 1); scrub.ch.attach('handR', sp); }

  // voeren door de verzorger: emmer neerzetten, vogel buigt en eet, daarna een aai over de snavel
  const FD = downFor(0.36), feedJob = { b: null, ph: 0, t: 0, pose(b, dt, t) {
    const u = feedJob.t, T = b.T; if (feedJob.ph === 2) { const c = u % 3.1, dn = sst(0.1, 0.7, c) * (1 - sst(2.0, 2.5, c)); b.down(lerp(0.34, FD, dn)); T.jaw = dn > 0.9 ? 0.35 + 0.35 * Math.sin(t * 17) : c > 2.3 ? 0.5 * Math.max(0, Math.sin((c - 2.3) * 18)) : 0; T.hx += dn * Math.sin(t * 9) * 0.05 - (c > 2.2 ? 0.25 : 0); T.tail += Math.sin(t * 5) * 0.03; b.k = 1.6;
      if (dn > 0.95 && Math.random() < dt * 7) em.put(bucket.position.x, bucket.position.y + 0.35, bucket.position.z, (Math.random() - 0.5) * 1.6, 1.2, (Math.random() - 0.5) * 1.6, 0.6, 0.09, 1, 0.2, 0.35, 5); }
    else if (feedJob.ph === 3) { b.down(PD); T.lid = 0.95; T.hz = Math.sin(t * 1.8) * 0.12; T.ruff = 0.3; }
    else { b.look.copy(feeder.pos); b.look.y += 0.7; b.lookT = 1; } } };
  const PD = downFor(0.95);
  const stationX = -35.2, stationZ = 137.8, go = new THREE.Vector3();
  function walk(m, x, z, dt, sp = 1.35) { const dx = x - m.pos.x, dz = z - m.pos.z, d = Math.hypot(dx, dz); if (d < 0.08) { m.s.speed = 0; return true; } const st = Math.min(d, sp * dt); m.pos.x += dx / d * st; m.pos.z += dz / d * st; m.pos.y = gh(m.pos.x, m.pos.z); m.yaw += angD(m.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 7); m.s.speed = sp; return false; }
  const face = (m, x, z, dt) => { m.yaw += angD(m.yaw, Math.atan2(x - m.pos.x, z - m.pos.z)) * Math.min(1, dt * 7); };
  const local = (b, x, y, z, out) => out.set(x * b.scale, y * b.scale, z * b.scale).applyAxisAngle(UP, b.root.rotation.y).add(b.root.position);
  const UP = new THREE.Vector3(0, 1, 0);
  let feedN = 0;
  function feederStep(dt, t) {
    const m = feeder, J = feedJob; relax(m, t); J.t += dt; const P = m.P; let carry = true;
    if (J.b && J.ph < 4 && (J.b.st !== 'stand' || (J.b.busy && J.b.busy !== J))) { if (J.b.busy === J) J.b.busy = null; J.b = null; J.ph = 4; }
    if (J.ph === 0) {   // emmer vullen
      face(m, -36, 135.9, dt); const s = Math.sin(t * 5); P.lx = 0.35; P.hrx = 0.2; set6(P.gL, -0.15, 0.35 + 0.08 * s, 0.55, 0, 0, 0); set6(P.gR, 0.35, 0.4, 0.4, 0, 0, 0);
      if (J.t > 3.5) { J.b = null; feedN++; for (let i = 0; i < birds.length; i++) { const b = birds[(i + feedN) % birds.length]; if (b.st === 'stand' && b.spot?.w && !b.spot.high && !b.busy && Math.abs(angD(b.root.rotation.y, b.spot.yaw)) < 0.1) { J.b = b; break; } } J.t = J.b ? 0 : 1.5; if (J.b) { J.ph = 1; J.b.busy = J; } }
    } else if (J.ph === 1) {
      local(J.b, 0.62, 0, zFor(FD) / 1 + 0.25, go); set6(P.gR, 0.36, 0.55, 0.3, 0, 0, 0);
      if (walk(m, go.x, go.z, dt)) { local(J.b, 0, 0, zFor(FD), bucket.position); bucket.position.y = m.pos.y; J.ph = 2; J.t = 0; if (vol(m.pos, 14) > 0) sfx('clink'); }
    } else if (J.ph === 2) {
      carry = false; face(m, bucket.position.x, bucket.position.z, dt); m.s.wave = false; const c = (J.t % 3.1); P.hrx = -0.12; if (c > 1.0 && c < 2.0) { set6(P.gL, -0.2, 0.75, 0.4, -0.8, 0, 0); set6(P.gR, 0.2, 0.75 + 0.05 * Math.sin(t * 12), 0.4, -0.8, 0, 0); }
      if (J.t > 12.4) { J.ph = 3; J.t = 0; }
    } else if (J.ph === 3) {
      carry = false; J.b.anchor('beak', _v); face(m, _v.x, _v.z, dt); P.wR.copy(_v); P.wR.y += 0.14 + Math.sin(t * 5) * 0.05; P.wR.x += Math.cos(m.yaw) * 0.08; P.wRw = sst(0.5, 1.1, J.t) * (1 - sst(3.6, 4, J.t)); P.eye = 0.5; P.mo = 0.3; P.hrx = -0.15;
      if (Math.random() < dt * 1.8 && J.t > 1) em.hearts(_v, 1);
      if (J.t > 4.2) { J.b.busy = null; setAct(J.b, 'shake', 1.7); J.b = null; J.ph = 4; J.t = 0; }
    } else { set6(P.gR, 0.36, 0.55, 0.3, 0, 0, 0); if (walk(m, stationX, stationZ, dt)) { J.ph = 0; J.t = 0; } }
    if (carry) { m.ch.getAnchor?.('handR', _v); bucket.position.set(_v.x, _v.y - 0.36, _v.z); bucket.rotation.y = m.yaw; }
  }
  function brushStep(dt, t) {
    const m = brusher, P = m.P, c = (m.t += dt) % 13; relax(m, t); m.s.celebrate = home.act === 'shake' && home.actT < 1.2;
    if (c < 9.5) { const s = Math.sin(t * 3.4), w = sst(0, 0.5, c) * (1 - sst(9, 9.5, c)); home.anchor('flankL', _v); P.wR.copy(_v); const a = hs.yaw; P.wR.x -= Math.sin(a) * s * 0.42; P.wR.z -= Math.cos(a) * s * 0.42; P.wR.y += Math.sin(t * 0.6) * 0.22 - Math.abs(s) * 0.04; P.wR.x += Math.cos(a) * 0.12; P.wR.z -= Math.sin(a) * 0.12; P.wRw = w; P.tw = -s * 0.12; P.lx = 0.12; set6(P.gL, -0.28, 0.72, 0.42, -0.7, 0, 0.3); P.hrx = -0.1;
      if (Math.random() < dt * 3) em.put(P.wR.x, P.wR.y, P.wR.z, (Math.random() - 0.5) * 0.6, 0.4, (Math.random() - 0.5) * 0.6, 0.9, 0.09, 1, 0.75, 0.3, 0.6); }
    else { const w = sst(9.5, 10, c) * (1 - sst(12.4, 13, c)); P.hrx = -0.35 * w; set6(P.gL, -0.42 + 0.2 * w, 0.52 + 0.55 * w, 0.12 + 0.3 * w, -0.4 * w, 0, 0.3); m.s.wave = false; P.mo = 0.2 * w; }
  }
  function scrubStep(dt, t) {
    const m = scrub, P = m.P, c = (m.t += dt) % 10; relax(m, t); const a = hs.yaw;
    if (c < 2) { const w = sst(0, 0.4, c) * (1 - sst(1.6, 2, c)); P.wR.copy(washB.position); P.wR.y += 0.36 - 0.12 * Math.abs(Math.sin(c * 5)); P.wRw = w; P.lx = 0.35 * w; P.tw = 0.5 * w; if (!m.ev && c > 1) { m.ev = 1; _v.copy(washB.position); _v.y += 0.35; if (vol(_v, 22) > 0) { S?.g.drops?.splash?.(_v, 12, 0.7); if (vol(_v, 12) > 0) sfx('splash', { vol: 0.4 }); } } }
    else if (c < 9) { m.ev = 0; const w = sst(2, 2.5, c) * (1 - sst(8.6, 9, c)), th = t * 6.2; home.anchor('flankR', _v); P.wR.copy(_v); P.wR.x += Math.sin(a) * Math.cos(th) * 0.24 - Math.cos(a) * 0.14; P.wR.z += Math.cos(a) * Math.cos(th) * 0.24 + Math.sin(a) * 0.14; P.wR.y += -0.42 + Math.sin(th) * 0.17; P.wRw = w; P.lx = 0.1; P.tw = Math.cos(th) * 0.1; set6(P.gL, -0.3, 0.7, 0.45, -0.7, 0, 0.3); home.wet = 1;
      if (Math.random() < dt * 5 && vol(P.wR, 24) > 0) { _v.copy(P.wR); S?.g.drops?.splash?.(_v, 2, 0.35); } if (Math.random() < dt * 9) em.put(P.wR.x, P.wR.y, P.wR.z, (Math.random() - 0.5) * 0.5, 0.25, (Math.random() - 0.5) * 0.5, 1.0, 0.13, 0.5, 0.75, 0.9, 0.5); }
    else { P.hrx = -0.2; set6(P.gL, -0.3, 0.95, 0.35, -1, 0, 0.4); }
    m.s.celebrate = home.act === 'shake' && home.actT < 1.2;
  }

  // ---- Snuf doet mee ----
  const scnPose = mkPose(), scn = { rootPos: new THREE.Vector3(), curYaw: 0, walk: 0, pose: scnPose };
  const act = { on: false, kind: '', b: null, t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), yaw0: 0, yaw1: 0, side: 1, ev: 0, berry: null, D: 0,
    pose(b, dt, t) {
      const u = act.t, T = b.T; b.k = 1.7;
      if (act.kind === 'voer') { const dn = sst(0.5, 1.3, u) * (1 - sst(3.0, 3.6, u)); if (dn > 0.02) b.down(act.D * dn); const nib = u > 1.35 && u < 3.0; T.jaw = u > 0.9 && u < 1.35 ? 0.8 : nib ? 0.35 + 0.35 * Math.sin(u * 20) : 0; if (nib) T.hx += Math.sin(u * 10) * 0.05;
        const j = sst(3.5, 3.9, u) * (1 - sst(5.0, 5.4, u)); T.n1x += 0.25 * j; T.n2x += 0.1 * j; T.hx -= 0.45 * j; T.crest = j; T.foldL = T.foldR = 1 - 0.55 * j; T.shL = T.shR = 0.4 * j; b.flapT = j * 0.35; b.flapHz = 2.6; T.dy = Math.abs(Math.sin(u * 8)) * 0.07 * j; if (u > 3.6 && u < 4.4) T.jaw = 0.8; if (u < 0.6) { b.look.copy(scn.rootPos); b.look.y += 0.7; b.lookT = 1; } }
      else { const e = sst(0.2, 1.1, u) * (1 - sst(4.4, 5.1, u)); b.down(act.D * e); T.lid = 0.97 * sst(1.0, 1.5, u) * (1 - sst(4.2, 4.6, u)); T.hz = (Math.sin(u * 2.4) * 0.16 + 0.10 * act.side) * e; T.roll = act.side * 0.07 * e; T.hy = Math.sin(u * 1.2) * 0.08 * e; T.ruff = 0.45 * e; T.crest = -0.5 * e; T.tailY = Math.sin(u * 4) * 0.12 * e; }
    } };
  function start(kind) {
    const b = nearB; if (!b || act.on || b.busy) return false; const p = S.g.player; act.on = true; act.kind = kind; act.b = b; act.t = 0; act.ev = 0; b.busy = act; b.lookT = 0;
    act.D = downFor((kind === 'voer' ? 0.72 : 0.92) / b.scale); const z = zFor(act.D) + (kind === 'voer' ? 0.62 : 0.60) / b.scale; local(b, kind === 'voer' ? 0 : 0.22, 0, z, act.to); act.to.y = gh(act.to.x, act.to.z);
    act.from.copy(p.pos); act.yaw0 = p.yaw; act.yaw1 = Math.atan2(b.root.position.x - act.to.x, b.root.position.z - act.to.z); act.side = Math.random() < 0.5 ? -1 : 1; act.camSide = angD(act.yaw1 + Math.PI, S.cam.yaw) >= 0 ? 1 : -1; scn.rootPos.copy(p.pos); scn.curYaw = p.yaw; p.vel.set(0, 0, 0);
    if (kind === 'voer') { if (!act.berry) act.berry = prop('berry'); act.berry.scale.setScalar(2.6); p.ch.attach('handR', act.berry); act.berry.visible = true; }
    S.sfx('talk', { pitch: 1.1 }); return true;
  }
  function stopAct() { if (!act.on) return; act.on = false; if (act.b.busy === act) act.b.busy = null; act.b.cool = 5; setAct(act.b, 'look', 3); const p = S.g.player; if (p) { p.pos.copy(scn.rootPos); p.yaw = scn.curYaw; p.vel.set(0, 0, 0); p.ch.detach('handR'); } act.b = null; }
  function snufStep(dt, t) {
    if (!act.on) return; act.t += dt; const u = act.t, b = act.b, P = scnPose, p = S.g.player, k = sst(0, 0.55, u); b.busy = act;
    scn.rootPos.lerpVectors(act.from, act.to, k); scn.curYaw = act.yaw0 + angD(act.yaw0, act.yaw1) * k; scn.walk = u < 0.55 ? Math.min(5, act.from.distanceTo(act.to) / 0.55) : 0; p.pos.copy(scn.rootPos); p.yaw = scn.curYaw; p.vel.set(0, 0, 0);
    P.wRw = P.wLw = 0; P.lx = 0; P.hrx = -0.12; P.hrz = 0; P.mo = 0.15; P.eye = 1; P.udy = 0; set6(P.gL, -0.4, 0.52, 0.12, 0, 0, 0.3); set6(P.gR, 0.4, 0.52, 0.12, 0, 0, -0.3);
    S.cam.yaw += angD(S.cam.yaw, act.yaw1 + Math.PI + act.camSide * 1.15) * Math.min(1, dt * 2.2); S.cam.pitch = damp(S.cam.pitch, act.kind === 'voer' ? 0.03 : 0.12, 2, dt); S.cam.dragT = 0;
    b.anchor('beak', _v);
    if (act.kind === 'voer') {
      const h = sst(0.35, 0.8, u) * (1 - sst(3.0, 3.4, u)); set6(P.gR, 0.4 - 0.28 * h, 0.52 + 0.26 * h, 0.12 + 0.55 * h, -0.9 * h, 0, -0.3 * (1 - h)); P.wR.copy(_v); P.wR.y -= 0.10; P.wRw = h * sst(1.0, 1.4, u);
      if (!act.ev && u > 2.6) { act.ev = 1; act.berry.visible = false; em.puff(_v, 12, 1.2, 1, 0.3, 0.45, 0.1); S.sfx('orb'); } else if (u > 1.4 && u < 2.6) act.berry.scale.setScalar(2.6 * (1 - 0.7 * sst(1.4, 2.6, u)));
      if (act.ev === 1 && u > 3.6) { act.ev = 2; call(b, 1); callCd = 20; b.anchor('brow', _v); em.hearts(_v, 14); S.g.sparkles?.burst?.(_v, 24, HAP); }
      const j = sst(3.4, 3.7, u) * (1 - sst(4.9, 5.3, u)); if (j > 0) { set6(P.gL, -0.4, 0.52 + 0.6 * j, 0.2, 0, 0, 0.3); set6(P.gR, 0.4, 0.52 + 0.6 * j, 0.2, 0, 0, -0.3); P.udy = Math.abs(Math.sin(u * 8)) * 0.12 * j; P.mo = 0.5 * j; P.hrx = -0.3 * j; }
      if (u > 5.4) stopAct();
    } else {
      const h = sst(0.7, 1.3, u) * (1 - sst(4.3, 4.7, u)), s = Math.sin(u * 5); P.wR.copy(_v); P.wR.y += 0.16 + 0.10 * s; const a = b.root.rotation.y; P.wR.x -= Math.sin(a) * (0.16 - 0.14 * s); P.wR.z -= Math.cos(a) * (0.16 - 0.14 * s); P.wRw = h; set6(P.gR, 0.15, 0.75, 0.6, -0.8, 0, 0);
      P.wL.copy(_v); P.wL.y -= 0.12; P.wLw = h * 0.9; set6(P.gL, -0.2, 0.6, 0.55, -0.5, 0, 0); P.lx = 0.08 * h; P.hrz = 0.12 * h; P.eye = 1 - 0.5 * h; P.mo = 0.3 * h; b.anchor('brow', _v); if (u > 1.3 && u < 4.4 && Math.random() < dt * 4) em.hearts(_v, 1);
      if (!act.ev && u > 1.6) { act.ev = 1; S.sfx('chill'); } if (act.ev === 1 && u > 4.4) { act.ev = 2; S.g.sparkles?.burst?.(_v, 18, HAP); }
      if (u > 5.2) stopAct();
    }
  }
  const HAP = [0xff6ad5, 0xffd84a, 0xffffff];

  // ---- startopstelling: twee op de weide/in het dorp, de rest in de lucht ----
  birds.forEach((b, i) => { if (!i) return; if (i === 2) return perch(b, spots.find((s) => s.w && !s.home)); const L = b.o.loop, a = 1.2 + i * 1.7; b.root.position.set(L[0] + Math.cos(a) * L[2], L[4] + 3, L[1] + Math.sin(a) * L[3]); b.root.position.y = Math.max(b.root.position.y, hAt(b.root.position.x, b.root.position.z) + 5); b.root.rotation.y = Math.atan2(-Math.sin(a) * L[5], Math.cos(a) * L[5]); b.st = 'fly'; b.flyT = 14 + i * 13; b.swoop = 5 + i * 5; b.flyPose(); for (const c of CH) b.A[c] = b.T[c]; });
  let nearB = null, vis = true, acc = 0;

  function update(dt, t, C) {
    // C: { pos, cam, lodK, q, shadows, hidden, canAct }
    playerPos.copy(C.pos); mats.uTime.value = t; callCd -= dt; dt = Math.min(dt, 0.1);
    vis = !C.hidden; root.visible = vis;
    if (!vis) { acc += dt; if (acc < 0.1) return; dt = Math.min(acc, 0.1); acc = 0; }
    const cp = _cam.setFromMatrixPosition(C.cam.matrixWorld); let bestD = 1e9, best = null;
    for (const b of birds) {
      if (b.st === 'stand' || b.st === 'leave') standing(b, dt, t); else flying(b, dt, t);
      b.cool -= dt; const P = b.root.position, d = Math.hypot(P.x - cp.x, P.y + 1.6 - cp.y, P.z - cp.z); b.d = d;
      if (d < bestD) { bestD = d; best = b; }
      // ver weg: botten op halve snelheid
      b.skip = (b.skip || 0) + dt; b.fr = (b.fr || 0) + 1; if (vis && (d < 45 || (b.fr + b.i) % 2 === 0)) { b.update(b.skip, t, b.stand > 0.5 ? 1 : 0); b.skip = 0; b.root.position.y += 0; }
      b.mesh.position.y = b.shadow.position.y = 0;
      const st = b.st === 'stand' || b.st === 'leave', c = b.col, pd = Math.hypot(P.x - playerPos.x, P.z - playerPos.z);
      if (!st) { c.y0 = -99; c.y1 = -98; } else if (c.y0 < -50 && pd > c.r + 0.4) { c.y0 = P.y; c.y1 = P.y + 2.6 * b.scale; c.x = P.x; c.z = P.z; } else if (c.y0 < -50 && pd < 1.6) { c.y0 = P.y; c.y1 = P.y + 2.6 * b.scale; c.x = P.x; c.z = P.z; }
      // vonkjes van vleugelpunten en staart
      if (vis && !st && d < 75) { b.trail += dt * (d < 30 ? 16 : 9); while (b.trail > 1) { b.trail -= 1; const q = Math.random(); b.anchor(q < 0.3 ? 'tipL' : q < 0.6 ? 'tipR' : q < 0.8 ? 'tailL' : 'tailR', _v); em.put(_v.x, _v.y, _v.z, b.vel.x * 0.12 + (Math.random() - 0.5) * 0.7, -0.2, b.vel.z * 0.12 + (Math.random() - 0.5) * 0.7, 1.0 + Math.random() * 1.1, 0.13 + Math.random() * 0.12, 1, 0.42 + Math.random() * 0.3, 0.10, 0.25); } }
      em.glow(b.i, P.x, P.y + 1.7 * b.scale, P.z, 8 * b.scale, vis && !st ? 0.12 * sst(4, 11, d) : 0);
    }
    if (vis) {
      for (const b of birds) { const k = C.lodK || 1; const nearOk = b === best && (C.q ?? 0) <= 2 && !act.on, n = (b.lod === 0 ? 11.5 : 10) * k, m = (b.lod <= 1 ? 34 : 31) * k; b.setLod((nearOk && b.d < n) || (act.on && b === act.b && (C.q ?? 0) <= 1) ? 0 : b.d < m ? 1 : 2);
        const P = b.root.position; b.shadow.visible = !!C.shadows && P.y < 26 && Math.hypot(P.x - playerPos.x, P.z - playerPos.z) < 20;
        b.mesh.visible = !camInside(b, cp); }
    }
    // verzorgers (alleen als Snuf in de buurt is; ver weg stil en verborgen)
    const wd = Math.hypot(playerPos.x + 40, playerPos.z - 146), on = vis && wd < 62 && playerPos.y < 30;
    for (const m of chars) m.ch.root.visible = on; bucket.visible = washB.visible = on;
    if (on) { feederStep(dt, t); brushStep(dt, t); scrubStep(dt, t); for (const m of chars) { m.ch.root.position.copy(m.pos); m.ch.root.rotation.y = m.yaw; m.ch.update(dt, m.s); } }
    // Snuf
    nearB = null; if (S) {
      if (act.on && (!S.g.player?.alive || act.b.st !== 'stand')) stopAct(); snufStep(dt, t);
      if (!act.on && C.canAct) { let bd = 2.9; for (const b of birds) { if (b.st !== 'stand' || b.busy || b.cool > 0 || b.spot.high || b.act === 'rest' && b.actT < 0 || Math.abs(angD(b.root.rotation.y, b.spot.yaw)) > 0.1) continue; local(b, 0, 0, 1.7, _v); const d = Math.hypot(_v.x - playerPos.x, _v.z - playerPos.z); if (d < bd && Math.abs(playerPos.y - b.root.position.y) < 1.2) { bd = d; nearB = b; } } }
    }
    em.update(dt);
  }
  const _cam = new THREE.Vector3(), _ci = new THREE.Vector3();
  function camInside(b, cp) { if (b.d > 6) return false; _ci.copy(cp).sub(b.root.position).applyAxisAngle(UP, -b.root.rotation.y).divideScalar(b.scale); return Math.abs(_ci.x) < 0.72 && _ci.y > 0.7 && _ci.y < 2.7 && _ci.z > -1.4 && _ci.z < 1.3; }

  let talkN = 0;
  const npc = { name: 'Veerle', position: new THREE.Vector3(-32.6, gh(-32.6, 141.9), 141.9), yaw: Math.atan2(1, -0.5), hoodie: 0xff8a3a, scarf: 0x3fd0c0, hair: 0x7a3a1a, lines: VEERLE[kids ? 'kids' : 'adult'][0], linesFn: () => VEERLE[kids ? 'kids' : 'adult'][talkN++ % 3] };
  return {
    root, birds, spots, colliders, npc, get busy() { return act.on; }, get scn() { return act.on ? scn : null; }, get near() { return nearB; }, start, update,
    setup(api) { S = api; },
    dispose() { try { if (act.on) act.on = false; act.berry?.parent?.remove(act.berry); } catch { /* */ } for (const m of chars) try { m.ch.dispose?.(); } catch { /* */ } for (const b of birds) b.dispose(); em.dispose(); for (const g of geos) g.dispose(); mats.mat.dispose(); mats.dep.dispose(); mats.ghost.dispose(); for (const d of disp) d.dispose(); scene.remove(root); S = null; },
    debug: { feedJob, act, perch, setAct, hAt, em, feeder, brusher, scrub, downFor, zFor,
      land(i, s) { const b = birds[i]; s = typeof s === 'number' ? spots[s] : s; if (b.spot) b.spot.bird = null; if (s.bird && s.bird !== b) { s.bird.spot = null; s.bird.st = 'fly'; s.bird.flyT = 40; s.bird.root.position.y += 12; } s.bird = b; b.spot = s; b.st = 'approach'; b.stT = 0; b.root.position.set(s.x + Math.sin(s.inA) * 30, s.y + 15, s.z + Math.cos(s.inA) * 30); b.root.rotation.y = s.inA + Math.PI; b.vel.set(-Math.sin(s.inA) * 8, 0, -Math.cos(s.inA) * 8); } },
  };
}
