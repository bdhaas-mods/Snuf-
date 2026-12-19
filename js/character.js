// character.js — Snuf-poppetje: laden, riggen en geanimeerd (cartoony) bewegen.
// API (zie CONTRACT.md): loadCharacterBase(), createCharacter(opts) -> Character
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

// Groepen van onderdelen (namen uit het model)
const HEAD_PARTS = ['head', 'nose', 'nose_tip', 'ear_L', 'ear_R', 'cheek_-1', 'cheek_1',
  'hair_base', 'hair_tuft_0', 'hair_tuft_1', 'hair_tuft_2', 'hair_tuft_3'];
// materiaal-klassen per onderdeel (ruwheid / glans / gloed)
const GLOSSY = new Set(['eye_white_-1', 'eye_white_1', 'pupil_-1', 'pupil_1', 'teeth', 'grin_line']);
const SHINY = new Set(['hair_base', 'hair_tuft_1', 'shoe_L', 'shoe_R', 'brow_-1', 'brow_1', 'nose_tip']);
const CLOTH = new Set(['hoodie_patch_0', 'hoodie_cords', 'hoodie_torso', 'hoodie_hem', 'hoodie_pocket', 'hood', 'scarf_wrap', 'scarf_tail', 'scarf_stripe',
  'glove_L', 'glove_R', 'glove_cuff_L', 'glove_cuff_R', 'thumb_L', 'thumb_R', 'shoe_tongue_L', 'shoe_tongue_R', 'sole_L', 'sole_R']);
const GLOW = { hair_tuft_3: 0.55, chest_ring: 0.3, hair_tuft_1: 0.07, hair_tuft_0: 0.22, 'eye_white_-1': 0.07, eye_white_1: 0.07 };
const BODY_PARTS = ['hoodie_torso', 'hoodie_hem', 'hoodie_pocket', 'hoodie_patch_0', 'hoodie_cords', 'hood', 'chest_ring', 'scarf_wrap'];
const TINT_SETS = {
  hoodie: ['hoodie_torso', 'hoodie_hem', 'hoodie_pocket', 'hood'],
  scarf: ['scarf_wrap', 'scarf_tail', 'scarf_stripe'],
  hair: ['hair_base', 'brow_-1', 'brow_1'],
  skin: ['head', 'nose', 'ear_L', 'ear_R'],
};

const TAU = Math.PI * 2;
const BODY_PIVOT_Y = 0.75;   // draaipunt voor salto / wiebelen (model-eenheden)
const HEAD_PIVOT_Y = 0.9;   // "nek"

const _box = new THREE.Box3();
const _v = new THREE.Vector3();

function damp(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

// ---------------------------------------------------------------------------
export function createCharacter(opts = {}) {
  if (!_geos) throw new Error('createCharacter: roep eerst await loadCharacterBase() aan');
  const scale = opts.scale ?? 0.6;

  // ---- materialen (per karakter, zodat flitsen/tinten per karakter zijn) ----
  // Alle materialen gebruiken vertex-kleuren (met ingebakken AO) + een zachte maanlicht-randbelichting.
  const materials = [];
  const matCache = new Map();
  function makeMat(rough, glow) {
    const key = rough + '|' + glow;
    if (matCache.has(key)) return matCache.get(key);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uGlow = { value: glow };
      sh.fragmentShader = 'uniform float uGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(vd, normal), 0.0, 1.0), 2.6);
          totalEmissiveRadiance += fr * 0.32 * mix(vec3(0.55, 0.5, 1.0), diffuseColor.rgb, 0.55);
          totalEmissiveRadiance += diffuseColor.rgb * uGlow;
        }`);
    };
    m.customProgramCacheKey = () => 'snuf' + glow;
    materials.push(m); matCache.set(key, m);
    return m;
  }
  function matForName(n) {
    if (GLOW[n] !== undefined) return makeMat(GLOSSY.has(n) ? 0.14 : 0.4, GLOW[n]);
    if (GLOSSY.has(n)) return makeMat(0.14, 0);
    if (SHINY.has(n)) return makeMat(0.32, 0);
    if (CLOTH.has(n)) return makeMat(0.88, 0);
    return makeMat(0.58, 0);
  }
  // tinten: kleur vervangen maar helderheid (schaduw/AO/strepen) van de vertex-kleuren behouden
  const tintFor = new Map();
  for (const key of Object.keys(TINT_SETS)) {
    if (opts[key] === undefined || opts[key] === null) continue;
    const col = new THREE.Color(opts[key]);
    for (const n of TINT_SETS[key]) tintFor.set(n, col);
  }
  const ownGeos = [];
  function tintedGeo(g, col) {
    const c = g.getAttribute('color');
    if (!c) return g;
    const g2 = g.clone(); const a = g2.getAttribute('color');
    let avg = 0;
    for (let i = 0; i < a.count; i++) avg += 0.3 * a.getX(i) + 0.59 * a.getY(i) + 0.11 * a.getZ(i);
    avg = Math.max(avg / a.count, 1e-4);
    for (let i = 0; i < a.count; i++) {
      const l = (0.3 * a.getX(i) + 0.59 * a.getY(i) + 0.11 * a.getZ(i)) / avg;
      const k = 0.35 + 0.65 * Math.min(l, 1.6);
      a.setXYZ(i, col.r * k, col.g * k, col.b * k);
    }
    a.needsUpdate = true; ownGeos.push(g2);
    return g2;
  }

  const meshes = [];
  function mesh(name) {
    let g = _geos.get(name);
    if (!g) return null;
    if (tintFor.has(name)) g = tintedGeo(g, tintFor.get(name));
    const m = new THREE.Mesh(g, matForName(name));
    m.name = name;
    m.castShadow = !(name.startsWith('pupil') || name.startsWith('eye') || name === 'teeth' || name === 'grin_line' || name === 'nose_tip' || name.startsWith('brow'));
    meshes.push(m);
    return m;
  }
  // Maak een pivot-groep op `pivot` (model-ruimte, absolute coördinaten) met daarin de meshes;
  // parentPivot = absolute pivot van de oudergroep (zodat wereldtransformaties behouden blijven).
  function pivotGroup(names, parent, parentPivot, pivot) {
    const g = new THREE.Group();
    if (!pivot) {
      _box.makeEmpty();
      for (const n of names) { const geo = _geos.get(n); if (geo) _box.union(geo.boundingBox); }
      pivot = _box.getCenter(new THREE.Vector3());
    }
    g.position.copy(pivot).sub(parentPivot);
    for (const n of names) {
      const m = mesh(n);
      if (!m) continue;
      m.position.set(-pivot.x, -pivot.y, -pivot.z);
      g.add(m);
    }
    parent.add(g);
    g.userData.pivot = pivot;
    g.userData.rest = g.position.clone();
    return g;
  }

  // ---- hiërarchie ----
  // root (voeten) > scaler > squash (draaipunt voeten: squash/lean/wiebel) > body (draaipunt 0.9: salto/bob)
  const root = new THREE.Group();
  root.name = opts.name || 'Snuf';
  const scaler = new THREE.Group(); scaler.scale.setScalar(scale); root.add(scaler);
  const squash = new THREE.Group(); scaler.add(squash);
  const body = new THREE.Group(); body.position.y = BODY_PIVOT_Y; squash.add(body);
  const BP = new THREE.Vector3(0, BODY_PIVOT_Y, 0);

  const torso = pivotGroup(BODY_PARTS, body, BP, new THREE.Vector3(0, 0.5, 0));
  const TP = torso.userData.pivot;
  const scarfTail = pivotGroup(['scarf_tail', 'scarf_stripe'], torso, TP, new THREE.Vector3(0.12, 0.88, 0.2));
  const head = pivotGroup(HEAD_PARTS, body, BP, new THREE.Vector3(0, HEAD_PIVOT_Y, 0.02));
  const HP = head.userData.pivot;
  const eyeL = pivotGroup(['eye_white_-1', 'pupil_-1'], head, HP);
  const eyeR = pivotGroup(['eye_white_1', 'pupil_1'], head, HP);
  const browL = pivotGroup(['brow_-1'], head, HP);
  const browR = pivotGroup(['brow_1'], head, HP);
  const mouth = pivotGroup(['grin_line', 'teeth'], head, HP, new THREE.Vector3(0, 1.035, 0.25));
  const hair = head.children.filter((c) => c.name.startsWith('hair_'));
  const gloveL = pivotGroup(['glove_L', 'glove_cuff_L', 'thumb_L'], body, BP);
  const gloveR = pivotGroup(['glove_R', 'glove_cuff_R', 'thumb_R'], body, BP);
  const shoeL = pivotGroup(['shoe_L', 'sole_L', 'shoe_tongue_L'], body, BP);
  const shoeR = pivotGroup(['shoe_R', 'sole_R', 'shoe_tongue_R'], body, BP);
  void hair;

  // ---- animatie-toestand ----
  const st = {
    t: Math.random() * 10,
    phase: 0,            // looppas-fase (radialen)
    wRun: 0, wAir: 0, jf: 0, wTalk: 0, wWave: 0, wCarry: 0, wCeleb: 0, wTuck: 0, hurt: 0,
    flipAngle: 0,
    wasGrounded: true, lastVy: 0,
    landT: 10, landAmp: 0,
    blinkT: 2 + Math.random() * 3, blink: 0,
    talkV: 0, talkTarget: 0, talkTimer: 0,
    flash: 0,
    scarfSwing: 0,
  };
  const emis = new THREE.Color();

  // hulpfunctie: zet pivot-groep op rustpositie + offset (model-eenheden)
  function place(g, dx, dy, dz, rx, ry, rz) {
    const r = g.userData.rest;
    g.position.set(r.x + dx, r.y + dy, r.z + dz);
    g.rotation.set(rx, ry, rz);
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

    // landing-squash detecteren
    if (grounded && !st.wasGrounded && !carried) {
      st.landT = 0;
      st.landAmp = Math.min(1, 0.35 + Math.max(0, -st.lastVy) / 14);
    }
    st.wasGrounded = grounded;
    st.lastVy = vy;
    st.landT += dt;

    // looppas-fase loopt mee met snelheid (± 1.5 m per volledige cyclus)
    st.phase += dt * TAU * (0.6 + Math.max(speed, 0) / 1.6) * (0.25 + 0.75 * st.wRun);
    const ph = st.phase;
    const sp = Math.sin(ph), cp = Math.cos(ph);

    const wRun = st.wRun, wAir = st.wAir * (1 - st.wTuck), wCarry = st.wCarry, wTuck = st.wTuck;
    const wIdle = (1 - wRun) * (1 - st.wAir) * (1 - wCarry);
    const up = st.jf * wAir, fall = (1 - st.jf) * wAir;
    const wCeleb = st.wCeleb * (1 - st.wAir), wWave = st.wWave * (1 - wCarry);

    // --- squash / lean / wiebel (draaipunt voeten) ---
    let sq = 0;
    if (st.landT < 0.6) sq = st.landAmp * Math.exp(-st.landT * 9) * Math.cos(st.landT * 22);
    const stretch = up * 0.08 * clamp01(vy / 6);
    const sy = 1 - 0.28 * sq + stretch, sxz = 1 + 0.18 * sq - stretch * 0.5;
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
    const breathe = 1 + Math.sin(t * 2.4 + 0.6) * 0.015;
    torso.scale.set(breathe, 1 + (breathe - 1) * 0.5, breathe);
    torso.rotation.set(0, wRun * sp * 0.12, 0);

    // --- sjaal-staart: zwaait naar achteren met snelheid ---
    const swingTarget = -wRun * 0.9 - wAir * (st.jf - 0.5) * 1.2 - wCarry * 0.4;
    st.scarfSwing = damp(st.scarfSwing, swingTarget, 5, dt);
    scarfTail.rotation.set(
      st.scarfSwing + Math.sin(t * 3 + ph) * (0.08 + 0.15 * wRun),
      0,
      Math.sin(t * 2.1) * 0.1 + wCarry * Math.sin(t * 4) * 0.3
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
    const surprise = clamp01(wCarry + hurtW + up * 0.5);
    eyeS *= 1 + surprise * 0.15;
    eyeL.scale.set(1, eyeS, 1); eyeR.scale.set(1, eyeS, 1);
    const browUp = surprise * 0.05 + talk * Math.max(0, st.talkV - 0.6) * 0.06 + wCeleb * 0.03;
    place(browL, 0, browUp, 0, 0, 0, -0.15 * hurtW + 0.1 * wCarry);
    place(browR, 0, browUp, 0, 0, 0, 0.15 * hurtW - 0.1 * wCarry);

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
      // springen omhoog: handen omhoog
      dy += up * 0.55; dx += side * 0.1 * up; rz += side * -0.5 * up;
      // vallen: armen omhoog, fladderen
      dy += fall * (0.4 + flail * 0.06 * side); dx += side * 0.15 * fall; rz += side * (-0.7 + flail2 * 0.3) * fall;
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
    for (let i = 0; i < materials.length; i++) materials[i].emissive.copy(emis);
  }

  function setFlash(v) { st.flash = clamp01(v); }

  function dispose() {
    if (root.parent) root.parent.remove(root);
    for (const m of materials) m.dispose();
    for (const g of ownGeos) g.dispose();
    // geometrie is gedeeld met andere karakters: niet vrijgeven
  }

  // hoogte in wereld-eenheden
  _box.makeEmpty();
  for (const g of _geos.values()) _box.union(g.boundingBox);
  const height = _box.getSize(_v).y * scale;

  update(0, {});
  return { root, height, update, setFlash, dispose };
}
