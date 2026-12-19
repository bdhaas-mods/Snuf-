// character.js — Snuf-poppetje: laden, riggen en geanimeerd (cartoony) bewegen.
// API (zie CONTRACT.md): loadCharacterBase(), createCharacter(opts) -> Character
//
// Prestaties: alle onderdelen die samen bewegen worden per rig-groep samengevoegd tot ÉÉN mesh,
// en elk karakter gebruikt ÉÉN materiaal (ruwheid / gloed / antenne-buiging staan per vertex in `aMat`).
// => 12 draw calls per karakter (torso, sjaalpunt, hoofd, hoed+antenne, 2 ogen, wenkbrauwen, mond,
//    2 wanten, 2 laarzen). De antenne veert in de vertex-shader (geen extra draw call).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLB_B64 } from './model.js';

// ---------------------------------------------------------------------------
// Basis-model (één keer geparsed, geometrie wordt gedeeld door alle karakters)
// ---------------------------------------------------------------------------
let _basePromise = null;
let _geos = null; // Map naam -> BufferGeometry (in model-ruimte, met normalen)

export function loadCharacterBase() {
  if (_basePromise) return _basePromise;
  _basePromise = new Promise((resolve, reject) => {
    const bin = atob(GLB_B64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
      _geos = new Map();
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);       // bak eventuele node-transform in
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        g.computeBoundingBox();
        g.computeBoundingSphere();
        _geos.set(o.name, g);
        if (o.material && o.material.dispose) o.material.dispose();
      });
      resolve();
    }, (err) => { _basePromise = null; reject(err); });
  });
  return _basePromise;
}

// Rig-groepen (namen uit het model). Elke groep = één mesh.
const GROUPS = {
  torso: ['hoodie_torso', 'hoodie_hem', 'hoodie_pocket', 'hoodie_patch_0', 'hoodie_cords', 'hood', 'chest_ring', 'scarf_wrap'],
  tail: ['scarf_tail', 'scarf_stripe'],
  head: ['head', 'nose', 'nose_tip', 'ear_L', 'ear_R', 'cheek_-1', 'cheek_1'],
  cap: ['hair_base', 'hair_tuft_0', 'hair_tuft_1', 'hair_tuft_2', 'hair_tuft_3'],
  eyeL: ['eye_white_-1', 'pupil_-1'],
  eyeR: ['eye_white_1', 'pupil_1'],
  brows: ['brow_-1', 'brow_1'],
  mouth: ['grin_line', 'teeth'],
  gloveL: ['glove_L', 'glove_cuff_L', 'thumb_L'],
  gloveR: ['glove_R', 'glove_cuff_R', 'thumb_R'],
  shoeL: ['shoe_L', 'sole_L', 'shoe_tongue_L'],
  shoeR: ['shoe_R', 'sole_R', 'shoe_tongue_R'],
};
const NO_SHADOW = new Set(['eyeL', 'eyeR', 'brows', 'mouth']);
const ANTENNA = new Set(['hair_tuft_2', 'hair_tuft_3']);
// materiaal-klassen per onderdeel (ruwheid / gloed)
const GLOSSY = new Set(['eye_white_-1', 'eye_white_1', 'pupil_-1', 'pupil_1', 'teeth', 'grin_line']);
const SHINY = new Set(['hair_base', 'hair_tuft_1', 'shoe_L', 'shoe_R', 'brow_-1', 'brow_1', 'nose_tip', 'hair_tuft_3']);
const CLOTH = new Set(['hoodie_patch_0', 'hoodie_cords', 'hoodie_torso', 'hoodie_hem', 'hoodie_pocket', 'hood', 'scarf_wrap', 'scarf_tail', 'scarf_stripe',
  'glove_L', 'glove_R', 'glove_cuff_L', 'glove_cuff_R', 'thumb_L', 'thumb_R', 'shoe_tongue_L', 'shoe_tongue_R', 'sole_L', 'sole_R']);
const GLOW = { hair_tuft_3: 0.55, chest_ring: 0.3, hair_tuft_1: 0.07, hair_tuft_0: 0.22, 'eye_white_-1': 0.07, eye_white_1: 0.07 };
const TINT_SETS = {
  hoodie: ['hoodie_torso', 'hoodie_hem', 'hoodie_pocket', 'hood'],
  scarf: ['scarf_wrap', 'scarf_tail', 'scarf_stripe'],
  hair: ['hair_base', 'brow_-1', 'brow_1'],
  skin: ['head', 'nose', 'ear_L', 'ear_R'],
};
function roughOf(n) { return GLOSSY.has(n) ? 0.14 : SHINY.has(n) ? 0.32 : CLOTH.has(n) ? 0.88 : 0.58; }

const TAU = Math.PI * 2;
const BODY_PIVOT_Y = 0.75;   // draaipunt voor salto / wiebelen (model-eenheden)
const HEAD_PIVOT_Y = 0.9;    // "nek"
const CAP_PIVOT = new THREE.Vector3(0.0, 1.45, -0.02);

const _box = new THREE.Box3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

function damp(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function clampA(x, a) { return x < -a ? -a : x > a ? a : x; }

// ---------------------------------------------------------------------------
// Samengevoegde groeps-geometrie (gecached per tint-combinatie; gedeeld tussen karakters)
// ---------------------------------------------------------------------------
const _mergedCache = new Map();
function tintColors(src, col) {
  const out = new Float32Array(src.length);
  let avg = 0; const n = src.length / 3;
  for (let i = 0; i < n; i++) avg += 0.3 * src[i * 3] + 0.59 * src[i * 3 + 1] + 0.11 * src[i * 3 + 2];
  avg = Math.max(avg / n, 1e-4);
  for (let i = 0; i < n; i++) {
    const l = (0.3 * src[i * 3] + 0.59 * src[i * 3 + 1] + 0.11 * src[i * 3 + 2]) / avg;
    const k = 0.35 + 0.65 * Math.min(l, 1.6);
    out[i * 3] = col.r * k; out[i * 3 + 1] = col.g * k; out[i * 3 + 2] = col.b * k;
  }
  return out;
}
function buildMerged(tintFor) {
  // antenne-buigingsgewicht: 0 aan de voet, 1 bij het lampje
  _box.makeEmpty();
  for (const n of ANTENNA) { const g = _geos.get(n); if (g) _box.union(g.boundingBox); }
  const aMin = _box.min.y, aSpan = Math.max(_box.max.y - _box.min.y, 1e-3);
  const res = {};
  for (const [gname, names] of Object.entries(GROUPS)) {
    let nv = 0, ni = 0;
    const parts = [];
    for (const n of names) {
      const g = _geos.get(n); if (!g) continue;
      parts.push([n, g]); nv += g.getAttribute('position').count; ni += g.index ? g.index.count : g.getAttribute('position').count;
    }
    if (!parts.length) { res[gname] = null; continue; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), mat = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let ov = 0, oi = 0;
    for (const [n, g] of parts) {
      const p = g.getAttribute('position'), nn = g.getAttribute('normal'), c = g.getAttribute('color');
      const cnt = p.count;
      for (let i = 0; i < cnt; i++) {
        pos[(ov + i) * 3] = p.getX(i); pos[(ov + i) * 3 + 1] = p.getY(i); pos[(ov + i) * 3 + 2] = p.getZ(i);
        nor[(ov + i) * 3] = nn.getX(i); nor[(ov + i) * 3 + 1] = nn.getY(i); nor[(ov + i) * 3 + 2] = nn.getZ(i);
      }
      let cs = null;
      if (c) { cs = new Float32Array(cnt * 3); for (let i = 0; i < cnt; i++) { cs[i * 3] = c.getX(i); cs[i * 3 + 1] = c.getY(i); cs[i * 3 + 2] = c.getZ(i); } }
      else { cs = new Float32Array(cnt * 3).fill(1); }
      if (tintFor.has(n)) cs = tintColors(cs, tintFor.get(n));
      col.set(cs, ov * 3);
      const r = roughOf(n), gl = GLOW[n] || 0, ant = ANTENNA.has(n);
      for (let i = 0; i < cnt; i++) {
        mat[(ov + i) * 3] = r; mat[(ov + i) * 3 + 1] = gl;
        mat[(ov + i) * 3 + 2] = ant ? Math.pow(clamp01((p.getY(i) - aMin) / aSpan), 1.6) : 0;
      }
      if (g.index) { const gi = g.index; for (let i = 0; i < gi.count; i++) idx[oi + i] = gi.getX(i) + ov; oi += gi.count; }
      else { for (let i = 0; i < cnt; i++) idx[oi + i] = i + ov; oi += cnt; }
      ov += cnt;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    res[gname] = geo;
  }
  return res;
}
function mergedFor(opts) {
  const tintFor = new Map(); let key = '';
  for (const k of Object.keys(TINT_SETS)) {
    if (opts[k] === undefined || opts[k] === null) continue;
    const col = new THREE.Color(opts[k]); key += k + col.getHexString() + ';';
    for (const n of TINT_SETS[k]) tintFor.set(n, col);
  }
  if (!_mergedCache.has(key)) _mergedCache.set(key, buildMerged(tintFor));
  return _mergedCache.get(key);
}

// ---------------------------------------------------------------------------
export function createCharacter(opts = {}) {
  if (!_geos) throw new Error('createCharacter: roep eerst await loadCharacterBase() aan');
  const scale = opts.scale ?? 0.6;
  const geos = mergedFor(opts);

  // ---- één materiaal per karakter (flits / tint per karakter) ----
  // vertex-kleuren (met ingebakken AO) + per-vertex ruwheid/gloed + zachte maanlicht-randbelichting
  const uAnt = { value: new THREE.Vector3() };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAnt = uAnt;
    sh.vertexShader = 'attribute vec3 aMat;\nuniform vec3 uAnt;\nvarying vec2 vMat;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMat = aMat.xy;\n  transformed += uAnt * aMat.z;');
    sh.fragmentShader = 'varying vec2 vMat;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(vd, normal), 0.0, 1.0), 2.6);
          totalEmissiveRadiance += fr * 0.32 * mix(vec3(0.55, 0.5, 1.0), diffuseColor.rgb, 0.55);
          totalEmissiveRadiance += diffuseColor.rgb * vMat.y;
        }`);
  };
  mat.customProgramCacheKey = () => 'snuf-v4';

  function mesh(gname) {
    const g = geos[gname];
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    m.name = gname;
    m.castShadow = !NO_SHADOW.has(gname);
    return m;
  }
  // Pivot-groep op `pivot` (model-ruimte, absoluut) met daarin de groeps-mesh;
  // parentPivot = absolute pivot van de oudergroep (zodat wereldtransformaties behouden blijven).
  function pivotGroup(gname, parent, parentPivot, pivot) {
    const g = new THREE.Group();
    if (!pivot) pivot = geos[gname] ? geos[gname].boundingBox.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    g.position.copy(pivot).sub(parentPivot);
    const m = mesh(gname);
    if (m) { m.position.set(-pivot.x, -pivot.y, -pivot.z); g.add(m); }
    parent.add(g);
    g.userData.pivot = pivot;
    g.userData.rest = g.position.clone();
    return g;
  }

  // ---- hiërarchie ----
  // root (voeten) > scaler > squash (draaipunt voeten: squash/lean/wiebel) > body (draaipunt 0.75: salto/bob)
  const root = new THREE.Group();
  root.name = opts.name || 'Snuf';
  const scaler = new THREE.Group(); scaler.scale.setScalar(scale); root.add(scaler);
  const squash = new THREE.Group(); scaler.add(squash);
  const body = new THREE.Group(); body.position.y = BODY_PIVOT_Y; squash.add(body);
  const BP = new THREE.Vector3(0, BODY_PIVOT_Y, 0);

  const torso = pivotGroup('torso', body, BP, new THREE.Vector3(0, 0.5, 0));
  const TP = torso.userData.pivot;
  const scarfTail = pivotGroup('tail', torso, TP, new THREE.Vector3(0.12, 0.88, 0.2));
  const head = pivotGroup('head', body, BP, new THREE.Vector3(0, HEAD_PIVOT_Y, 0.02));
  const HP = head.userData.pivot;
  const cap = pivotGroup('cap', head, HP, CAP_PIVOT);
  const eyeL = pivotGroup('eyeL', head, HP);
  const eyeR = pivotGroup('eyeR', head, HP);
  const brows = pivotGroup('brows', head, HP, new THREE.Vector3(0, 1.33, 0.25));
  const mouth = pivotGroup('mouth', head, HP, new THREE.Vector3(0, 1.03, 0.25));
  const gloveL = pivotGroup('gloveL', body, BP);
  const gloveR = pivotGroup('gloveR', body, BP);
  const shoeL = pivotGroup('shoeL', body, BP);
  const shoeR = pivotGroup('shoeR', body, BP);

  // ---- animatie-toestand ----
  const st = {
    t: Math.random() * 10,
    phase: 0,            // looppas-fase (radialen)
    wRun: 0, wAir: 0, jf: 0, wTalk: 0, wWave: 0, wCarry: 0, wCeleb: 0, wTuck: 0, hurt: 0,
    flipAngle: 0,
    wasGrounded: true, lastVy: 0,
    landT: 10, landAmp: 0, takeT: 10,
    blinkT: 2 + Math.random() * 3, blink: 0,
    talkV: 0, talkTarget: 0, talkTimer: 0,
    flash: 0,
    // veren (secundaire beweging)
    tailA: 0, tailV: 0, tailZ: 0, tailZV: 0,
    capX: 0, capXV: 0, capZ: 0, capZV: 0, capS: 0, capSV: 0,
    antX: 0, antXV: 0, antY: 0, antYV: 0, antZ: 0, antZV: 0,
    // wereld-beweging van de hoed (voor traagheid)
    hasPrev: false, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0,
    prevSpeed: 0,
  };
  const emis = new THREE.Color();

  // hulpfunctie: zet pivot-groep op rustpositie + offset (model-eenheden)
  function place(g, dx, dy, dz, rx, ry, rz) {
    const r = g.userData.rest;
    g.position.set(r.x + dx, r.y + dy, r.z + dz);
    g.rotation.set(rx, ry, rz);
  }
  // gedempte veer (semi-impliciete Euler), geeft [pos, vel] terug via st-velden
  function spring(kp, kv, target, k, c, force, dt) {
    let x = st[kp], v = st[kv];
    v += ((target - x) * k - v * c + force) * dt;
    x += v * dt;
    st[kp] = x; st[kv] = v;
    return x;
  }

  function update(dt, s = {}) {
    dt = Math.min(dt, 0.1);
    const t = (st.t += dt);
    const speed = s.speed || 0;
    const grounded = s.grounded !== false;
    const vy = s.vy || 0;
    const flip = s.flip === undefined ? -1 : s.flip;
    const carried = !!s.carried;

    // --- gewichten soepel bijwerken ---
    const runTarget = grounded && !carried ? clamp01(speed / 6) : 0;
    st.wRun = damp(st.wRun, runTarget, 10, dt);
    st.wAir = damp(st.wAir, !grounded && !carried ? 1 : 0, grounded ? 18 : 10, dt);
    st.jf = damp(st.jf, clamp01(0.5 + vy / 8), 8, dt);          // 1 = omhoog, 0 = vallen
    st.wTalk = damp(st.wTalk, s.talking ? 1 : 0, 8, dt);
    st.wWave = damp(st.wWave, s.wave ? 1 : 0, 7, dt);
    st.wCarry = damp(st.wCarry, carried ? 1 : 0, 6, dt);
    st.wCeleb = damp(st.wCeleb, s.celebrate ? 1 : 0, 7, dt);
    st.wTuck = damp(st.wTuck, flip >= 0 ? 1 : 0, 16, dt);
    st.hurt = damp(st.hurt, s.hurt || 0, 20, dt);

    // landing-squash en afzet-stretch detecteren
    if (grounded && !st.wasGrounded && !carried) {
      st.landT = 0;
      st.landAmp = Math.min(1, 0.35 + Math.max(0, -st.lastVy) / 14);
    }
    if (!grounded && st.wasGrounded && !carried && vy > 0.5) st.takeT = 0;
    st.wasGrounded = grounded;
    st.lastVy = vy;
    st.landT += dt; st.takeT += dt;

    // looppas-fase loopt mee met snelheid (± 1.5 m per volledige cyclus)
    st.phase += dt * TAU * (0.6 + Math.max(speed, 0) / 1.6) * (0.25 + 0.75 * st.wRun);
    const ph = st.phase;
    const sp = Math.sin(ph), cp = Math.cos(ph);

    const wRun = st.wRun, wAir = st.wAir * (1 - st.wTuck), wCarry = st.wCarry, wTuck = st.wTuck;
    const wIdle = (1 - wRun) * (1 - st.wAir) * (1 - wCarry);
    const up = st.jf * wAir, fall = (1 - st.jf) * wAir;
    const wCeleb = st.wCeleb * (1 - st.wAir), wWave = st.wWave * (1 - wCarry);

    // --- wereld-traagheid van de hoed (uit de vorige frame-matrix; allocatie-vrij) ---
    let fx = 0, fy = 0, fz = 0;
    if (cap.matrixWorld && dt > 1e-4) {
      _v.setFromMatrixPosition(cap.matrixWorld);
      if (st.hasPrev) {
        const nvx = (_v.x - st.px) / dt, nvy = (_v.y - st.py) / dt, nvz = (_v.z - st.pz) / dt;
        if (Math.abs(nvx) + Math.abs(nvy) + Math.abs(nvz) > 40 || nvx !== nvx) {   // teleport: niets naveren
          st.vx = st.vy = st.vz = 0; st.ax = st.ay = st.az = 0;
        } else {
          const ax = clampA((nvx - st.vx) / dt, 150), ay = clampA((nvy - st.vy) / dt, 150), az = clampA((nvz - st.vz) / dt, 150);
          st.ax = damp(st.ax, ax, 30, dt); st.ay = damp(st.ay, ay, 30, dt); st.az = damp(st.az, az, 30, dt);
          st.vx = nvx; st.vy = nvy; st.vz = nvz;
        }
      }
      st.px = _v.x; st.py = _v.y; st.pz = _v.z; st.hasPrev = true;
      // versnelling naar root-lokale assen (x = zij, z = voor)
      root.getWorldQuaternion(_q); _q.invert();
      _v.set(st.ax, st.ay, st.az).applyQuaternion(_q);
      fx = _v.x; fy = _v.y; fz = _v.z;
    }

    // --- squash / lean / wiebel (draaipunt voeten) ---
    let sq = 0;
    if (st.landT < 0.6) sq = st.landAmp * Math.exp(-st.landT * 9) * Math.cos(st.landT * 22);
    const pop = st.takeT < 0.5 ? Math.exp(-st.takeT * 9) * Math.sin(Math.min(st.takeT * 18, Math.PI)) : 0;
    const stretch = up * 0.08 * clamp01(vy / 6) + pop * 0.14;
    const runSq = wRun * 0.035 * Math.cos(ph * 2);             // contact-squash in de looppas
    const sy = 1 - 0.28 * sq + stretch - runSq, sxz = 1 + 0.18 * sq - stretch * 0.5 + runSq * 0.6;
    squash.scale.set(sxz, sy, sxz);
    const hurtW = st.hurt;
    squash.rotation.set(
      wRun * (0.2 + 0.03 * Math.sin(ph * 2)) + fall * 0.08,
      0,
      Math.sin(t * 38) * 0.22 * hurtW + wRun * sp * 0.05 + wCarry * Math.sin(t * 2.2) * 0.25
    );

    // --- body: bob, hop, salto ---
    const idleBob = Math.sin(t * 2.4) * 0.03;
    const runBounce = Math.abs(Math.sin(ph)) * 0.09 - 0.03;
    const celebHop = Math.abs(Math.sin(t * 7)) * 0.3;
    body.position.y = BODY_PIVOT_Y + idleBob * wIdle + runBounce * wRun + celebHop * wCeleb
      + wCarry * Math.sin(t * 3.1) * 0.04;
    if (flip >= 0) {
      // ease-in-out salto, één volle draai voorover
      const e = flip * flip * (3 - 2 * flip);
      st.flipAngle = e * TAU;
    } else {
      st.flipAngle = 0;
    }
    body.rotation.set(st.flipAngle + wCarry * Math.sin(t * 1.7) * 0.12, Math.sin(t * 0.9) * 0.06 * wIdle, 0);

    // --- torso: ademen ---
    const breathe = 1 + Math.sin(t * 2.4 + 0.6) * 0.018 * (1 - wRun * 0.5);
    torso.scale.set(breathe, 1 + (breathe - 1) * 0.6, breathe);
    torso.rotation.set(0, wRun * sp * 0.12, 0);

    // --- sjaal-staart: veer (zwaait naar achteren met snelheid, slingert na) ---
    const swingTarget = wRun * 0.25 - wAir * (st.jf - 0.5) * 1.0 - wCarry * 0.4;
    const tA = spring('tailA', 'tailV', swingTarget, 60, 6, fz * 0.9 + fy * 0.05, dt);
    const tZ = spring('tailZ', 'tailZV', wRun * 0.75 + wAir * 0.3, 50, 5, -fx * 0.6, dt);
    scarfTail.rotation.set(
      clampA(tA, 1.4) + Math.sin(t * 3 + ph) * (0.05 + 0.08 * wRun),
      0,
      clampA(tZ, 1.2) + Math.sin(t * 2.1) * 0.08 + Math.sin(t * 11 + ph) * 0.12 * wRun + wCarry * Math.sin(t * 4) * 0.3
    );

    // --- hoofd: nek-bob, praten, kijken ---
    st.talkTimer -= dt;
    if (st.talkTimer <= 0) { st.talkTimer = 0.07 + Math.random() * 0.1; st.talkTarget = Math.random(); }
    st.talkV = damp(st.talkV, st.talkTarget, 25, dt);
    const talk = st.wTalk;
    head.rotation.set(
      Math.sin(t * 2.4 - 0.5) * 0.04 * wIdle + talk * (st.talkV - 0.4) * 0.18 - wRun * 0.12
        + up * -0.1 + fall * 0.15 + wCarry * -0.2 + wCeleb * -0.2,
      Math.sin(t * 0.7) * 0.15 * wIdle * (1 - talk) + talk * Math.sin(t * 1.3) * 0.1,
      Math.sin(t * 1.1) * 0.05 * wIdle + talk * Math.sin(t * 2.3) * 0.06 + wCeleb * Math.sin(t * 7) * 0.12
    );
    head.position.set(0, head.userData.rest.y + runBounce * 0.3 * wRun, head.userData.rest.z);

    // --- hoed: verende wiebel (kantelt tegen versnelling in, platt bij landen) ---
    const cX = spring('capX', 'capXV', -wRun * 0.05, 150, 8, -fz * 0.22, dt);
    const cZ = spring('capZ', 'capZV', 0, 150, 8, fx * 0.22, dt);
    const cS = spring('capS', 'capSV', 0, 240, 10, fy * 0.05 + sq * 8, dt);
    cap.rotation.set(clampA(cX, 0.3), 0, clampA(cZ, 0.3) + Math.sin(t * 38) * 0.06 * hurtW);
    const cs = clampA(cS, 0.15);
    cap.scale.set(1 + cs * 0.6, 1 - cs, 1 + cs * 0.6);

    // --- antenne: slappe veer in de vertex-shader (lampje slingert na) ---
    const aX = spring('antX', 'antXV', 0, 75, 4, -fx * 0.16, dt);
    const aZ = spring('antZ', 'antZV', -wRun * 0.06, 75, 4, -fz * 0.16, dt);
    const aY = spring('antY', 'antYV', 0, 110, 6, -fy * 0.03, dt);
    uAnt.value.set(clampA(aX + Math.sin(t * 1.7) * 0.008 * wIdle, 0.14), clampA(aY, 0.05), clampA(aZ + Math.sin(t * 1.3 + 1) * 0.008 * wIdle, 0.14));

    // mond: praten / verbaasd / blij
    const open = talk * (0.5 + st.talkV * 1.3) + (wCarry + hurtW) * 0.9 + wCeleb * 0.5;
    mouth.scale.set(1 - open * 0.12, 1 + open, 1 + open * 0.2);

    // knipperen (2-5 s)
    st.blinkT -= dt;
    if (st.blinkT <= 0) { st.blink = 0.16; st.blinkT = 2 + Math.random() * 3; if (Math.random() < 0.2) st.blinkT = 0.25; }
    let eyeS = 1;
    if (st.blink > 0) {
      st.blink -= dt;
      const b = clamp01(st.blink / 0.16);
      eyeS = 0.1 + 0.9 * Math.abs(b * 2 - 1);
    }
    const surprise = clamp01(wCarry + hurtW + up * 0.5 + pop);
    eyeS *= 1 + surprise * 0.15;
    eyeL.scale.set(1, eyeS, 1); eyeR.scale.set(1, eyeS, 1);
    const browUp = surprise * 0.05 + talk * Math.max(0, st.talkV - 0.6) * 0.06 + wCeleb * 0.03 - hurtW * 0.03
      + (1 - eyeS) * 0.015;
    place(brows, 0, browUp, 0, 0, 0, Math.sin(t * 0.8) * 0.03 * wIdle);
    brows.scale.set(1, 1 + surprise * 0.12 - hurtW * 0.1, 1);

    // --- handschoenen ---
    // L = -x kant, R = +x kant. Elke laag levert een additieve offset.
    const bobL = Math.sin(t * 2.4 + 1.2) * 0.04, bobR = Math.sin(t * 2.4 + 2.4) * 0.04;
    const flail = Math.sin(t * 16), flail2 = Math.sin(t * 13 + 1);
    const celebPump = Math.abs(Math.sin(t * 7));
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = i === 0 ? gloveL : gloveR;
      const runSwing = (i === 0 ? sp : -sp);
      let dx = 0, dy = 0, dz = 0, rx = 0, ry = 0, rz = 0;
      // idle
      dy += (i === 0 ? bobL : bobR) * wIdle; rz += side * Math.sin(t * 1.3 + i) * 0.08 * wIdle;
      // praten: gebaren
      dy += talk * Math.max(0, Math.sin(t * 3.1 + i * 2)) * 0.15 * wIdle; dz += talk * 0.08;
      rz += talk * side * Math.sin(t * 2.7 + i) * 0.2;
      // rennen: zwaaien
      dz += runSwing * 0.3 * wRun; dy += (0.05 + Math.abs(runSwing) * 0.06) * wRun; rx += -runSwing * 0.6 * wRun;
      dx += -side * 0.03 * wRun;
      // afzet: handen even naar beneden (anticipatie) en dan omhoog
      dy += -pop * 0.12;
      // springen omhoog: handen omhoog
      dy += up * 0.55; dx += side * 0.1 * up; rz += side * -0.5 * up;
      // vallen: armen omhoog, fladderen
      dy += fall * (0.4 + flail * 0.06 * side); dx += side * 0.15 * fall; rz += side * (-0.7 + flail2 * 0.3) * fall;
      // landen: handen zakken mee door
      dy += -Math.max(0, sq) * 0.15;
      // salto: ingetrokken
      dx += -side * 0.15 * wTuck; dy += 0.3 * wTuck; dz += 0.25 * wTuck; rx += -0.8 * wTuck;
      // gedragen: wild zwaaien boven het hoofd
      dy += wCarry * (0.6 + flail * 0.12); dx += side * wCarry * (0.08 + flail2 * 0.08); rz += side * wCarry * (-0.8 + flail * 0.4);
      // feest: handen omhoog pompen
      dy += wCeleb * (0.6 + celebPump * 0.25); dx += side * 0.12 * wCeleb; rz += side * -0.6 * wCeleb;
      // zwaaien (rechterhand boven hoofd)
      if (i === 1) {
        const w = wWave;
        dy += w * 1.1; dx += w * -0.05; dz += w * 0.05;
        rz += w * (-0.3 + Math.sin(t * 10) * 0.6); rx += w * -0.3;
      }
      place(g, dx, dy, dz, rx, ry, rz);
    }

    // --- schoenen ---
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = i === 0 ? shoeL : shoeR;
      const s2 = i === 0 ? sp : -sp, c2 = i === 0 ? cp : -cp;
      let dx = 0, dy = 0, dz = 0, rx = 0, ry = 0, rz = 0;
      // idle: lichte zweef + wipwap
      dy += Math.max(0, Math.sin(t * 2.4 + i * 1.5)) * 0.015 * wIdle;
      // rennen: pas
      dz += s2 * 0.32 * wRun; dy += Math.max(0, c2) * 0.2 * wRun; rx += (c2 > 0 ? -s2 * 0.5 : s2 * 0.2) * wRun;
      // springen: ingetrokken
      dy += up * 0.18; dz += up * (i === 0 ? 0.08 : -0.05); rx += up * 0.4;
      // vallen: bungelen, licht peddelen
      dy += -fall * 0.05; dx += side * 0.06 * fall; dz += fall * Math.sin(t * 9 + i * Math.PI) * 0.08; rx += fall * -0.3;
      // salto: dicht tegen lichaam
      dy += 0.35 * wTuck; dz += 0.15 * wTuck; dx += -side * 0.03 * wTuck; rx += 0.5 * wTuck;
      // gedragen: trappelen
      const kick = Math.sin(t * 12 + i * Math.PI);
      dy += wCarry * (-0.1 + Math.max(0, kick) * 0.12); dz += wCarry * kick * 0.18; rx += wCarry * (kick * 0.7 - 0.2);
      dx += side * wCarry * 0.05;
      // landen: voeten iets uit elkaar bij squash
      dx += side * Math.max(0, sq) * 0.06;
      place(g, dx, dy, dz, rx, ry, rz);
    }

    // --- flits (extern + pijn) ---
    const hurtFlash = hurtW > 0.01 ? hurtW * (0.5 + 0.5 * Math.sin(t * 40)) : 0;
    const f = Math.max(st.flash, hurtFlash);
    emis.setRGB(f, f * (hurtFlash > st.flash ? 0.55 : 1), f * (hurtFlash > st.flash ? 0.55 : 1));
    mat.emissive.copy(emis);
  }

  function setFlash(v) { st.flash = clamp01(v); }

  function dispose() {
    if (root.parent) root.parent.remove(root);
    mat.dispose();
    // groeps-geometrie is gedeeld (cache per tint-combinatie): niet vrijgeven
  }

  // hoogte in wereld-eenheden
  _box.makeEmpty();
  for (const g of _geos.values()) _box.union(g.boundingBox);
  const height = _box.getSize(_v).y * scale;

  update(0, {});
  return { root, height, update, setFlash, dispose };
}
