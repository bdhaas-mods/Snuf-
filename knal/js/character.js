// character.js — Snuf-poppetje: laden, riggen en geanimeerd (cartoony) bewegen.
// API (zie CONTRACT.md): loadCharacterBase(), createCharacter(opts) -> Character
//
// Prestaties: alle onderdelen die samen bewegen worden per rig-groep samengevoegd tot ÉÉN mesh,
// en elk karakter gebruikt ÉÉN materiaal (ruwheid / gloed / antenne-buiging staan per vertex in `aMat`).
// => 12 draw calls per karakter (torso, sjaalpunt, hoofd, hoed+antenne, 2 ogen, wenkbrauwen, mond,
//    2 wanten, 2 laarzen). De antenne veert in de vertex-shader (geen extra draw call).
//
// Acties (dorp): character.update(dt, { speed, action, actionT?, sit? })
//   action: null | 'saw' | 'reach' | 'carry' | 'eat' | 'sit' | 'chop' | 'sweep' | 'wave'  (blend ~0.3 s, ease-in-out)
//   actionT: optionele cyclusfase (1 = één cyclus) om karakters te synchroniseren (zaag-maatje: +0.5)
//   sit: true = zitten combineerbaar met een andere actie (bv. eten aan tafel)
//   speed > 0 houdt de looppas in de laarzen; de wanten houden de actie-pose (bv. mandje dragen tijdens lopen)
// character.attach(slot, obj) / detach(slot): slots 'handL' | 'handR' | 'back' | 'head'
// Cutscenes: update(dt, { pose }) = poppenspel-pose (zie update), setNose(sx, sy, sz, red) blaast de neus op (vertex-shader,
//   geen extra draw call), getAnchor('nose'|'nostrilL'|'nostrilR'|'noseC'|'handL'|'handR'|'head', out) = wereldpositie.
// makeProp(name): 'saw' | 'basket' | 'berry' | 'broom' | 'axe' | 'peg' | 'bowl'  (1 draw call per rekwisiet)
import * as THREE from 'three';
import { V2D, F2D, ST, reg, hullMat, randMat, regHull, onStyle, schilNormalen } from './stijl.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLB_B64 } from './model.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clusterDecimate } from './lod.js';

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

/** omtrek van de trui: [straal, hoogte] van onder naar boven, voor een patroon er strak omheen */
let _om = null; export function omtrek() { if (_om) return _om; const n = 26, y0 = 0.325, y1 = 0.90, R = new Float32Array(n); for (const k of ['hoodie_torso', 'hoodie_hem']) { const g = _geos.get(k); if (!g) continue; const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = Math.round((p.getY(i) - y0) / (y1 - y0) * (n - 1)); if (u >= 0 && u < n) R[u] = Math.max(R[u], Math.hypot(p.getX(i), p.getZ(i))); } } for (let i = 1; i < n; i++) if (!R[i]) R[i] = R[i - 1]; return _om = Array.from(R, (r, i) => [r, y0 + (y1 - y0) * i / (n - 1)]); }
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
  kap: ['hair_base'], cape: ['hood'], merk: ['chest_ring', 'hoodie_patch_0', 'hoodie_cords'], handen: ['glove_L', 'glove_R', 'thumb_L', 'thumb_R'], boord: ['glove_cuff_L', 'glove_cuff_R'], schoen: ['shoe_L', 'shoe_R'], zool: ['sole_L', 'sole_R'], tong: ['shoe_tongue_L', 'shoe_tongue_R'],      // kleding (kleding3d.js)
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
// Neus: zit in de hoofd-mesh; per vertex een zacht gewicht (aMat.w) zodat de vertex-shader hem kan opblazen
// rond NOSE_C (model-ruimte, iets achter de neusbol). Ankers relatief t.o.v. NOSE_C (×neus-schaal).
const NOSE_C = new THREE.Vector3(0, 1.125, 0.30);
// schaalpunt bovenaan de neus: hij groeit naar voren en omlaag (over de mond), niet over de ogen
const NOSE_S = new THREE.Vector3(0, 1.17, 0.30);
const NOSE_ANCHORS = {                                // model-ruimte (absoluut), vóór het opblazen
  nose: new THREE.Vector3(0, 1.12, 0.43),             // puntje
  nostrilL: new THREE.Vector3(-0.042, 1.055, 0.385),  // linker neusgat (onderkant, -X kant)
  nostrilR: new THREE.Vector3(0.042, 1.055, 0.385),
  noseC: new THREE.Vector3(0, 1.125, 0.33),
};
function noseWeight(x, y, z) {
  return sstep(0.24, 0.32, z) * (1 - sstep(0.10, 0.16, Math.hypot(x, (y - NOSE_C.y) * 1.05)));
}

const _box = new THREE.Box3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

function damp(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function clampA(x, a) { return x < -a ? -a : x > a ? a : x; }
function sstep(e0, e1, x) { const k = clamp01((x - e0) / (e1 - e0)); return k * k * (3 - 2 * k); }
function frac(x) { return x - Math.floor(x); }

// ---------------------------------------------------------------------------
// ACTIES (dorpsleven): zagen, was ophangen, mandje dragen, eten, zitten, hakken, vegen
// Elke actie levert een pose in een vaste rij getallen (geen allocaties per frame).
// Posities in model-eenheden (absoluut, voeten = 0; ×0.6 = meters bij schaal 0.6).
// ---------------------------------------------------------------------------
const BROOM_LEN = 0.62;   // meters (volwassene): greep -> punt van de borstel
const ACTIONS = ['saw', 'reach', 'carry', 'eat', 'sit', 'chop', 'sweep'];
const ARATE = { saw: 1.0, reach: 0.36, carry: 0.5, eat: 0.42, sit: 0.3, chop: 0.55, sweep: 0.75 };   // cycli per seconde
const A_GL = 0, A_GR = 6, A_SL = 12, A_SR = 18,     // handschoen L/R (abs pos + rot), schoen L/R (additief)
  A_GP = 24, A_GW = 30,                              // greep-frame (pos + euler YXZ) en gewicht (tweehandig)
  A_LX = 31, A_LZ = 32, A_TW = 33, A_UDY = 34,       // bovenlijf: voorover, zijwaarts, draaien, omhoog/omlaag
  A_HRX = 35, A_HRY = 36, A_MO = 37, A_BH = 38,      // hoofd knik/draai, mond open, bes verstopt (opgegeten)
  A_TSQ = 39, A_CHEW = 40, A_N = 41;
const _pose = new Float32Array(A_N);
const _acc = new Float32Array(A_N);
function pGlove(o, b, x, y, z, rx, ry, rz) { o[b] = x; o[b + 1] = y; o[b + 2] = z; o[b + 3] = rx; o[b + 4] = ry; o[b + 5] = rz; }
function pGrip(o, x, y, z, rx, ry, rz) { o[A_GP] = x; o[A_GP + 1] = y; o[A_GP + 2] = z; o[A_GP + 3] = rx; o[A_GP + 4] = ry; o[A_GP + 5] = rz; o[A_GW] = 1; }

// u = fase in de cyclus (0..1), t = tijd, ph = looppas-fase, wLeg = loop-gewicht
function actionPose(name, u, t, ph, wLeg, o) {
  o.fill(0);
  const c = TAU * u;
  const bobL = Math.sin(t * 2.4 + 1.2) * 0.012, bobR = Math.sin(t * 2.4 + 2.4) * 0.012;
  if (name === 'saw') {
    // trekzaag laag voor het lijf: duwen/trekken (± z), lijf gaat mee in het ritme
    const s = Math.sin(c), gy = 0.45 + 0.03 * Math.abs(Math.cos(c)), gz = 0.68 + 0.24 * s;
    pGrip(o, 0, gy, gz, 0, 0, 0);
    pGlove(o, A_GL, -0.115, gy + 0.05, gz - 0.02, -1.2, 0, 0.3);
    pGlove(o, A_GR, 0.115, gy + 0.05, gz - 0.02, -1.2, 0, -0.3);
    o[A_LX] = 0.3 + 0.16 * s; o[A_UDY] = -0.1 + 0.035 * Math.cos(2 * c); o[A_TW] = 0.06 * s;
    o[A_HRX] = 0.14 - 0.06 * s; o[A_MO] = -0.4;
    o[A_SL] = -0.03; o[A_SL + 2] = -0.12; o[A_SR] = 0.03; o[A_SR + 2] = 0.07;
    o[A_SL + 3] = -0.1 * s; o[A_SR + 3] = 0.06 * s;
  } else if (name === 'reach') {
    // was ophangen: om de beurt een want hoog (knijpen = knijper vastzetten), op de tenen
    let tip = 0, eR = 0, eL = 0;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const v = frac(u + (i === 0 ? 0.5 : 0)) * 2;          // 0..1 = omhoog-fase, 1..2 = beneden (pakken)
      const e = v < 1 ? sstep(0, 0.28, v) * (1 - sstep(0.72, 1, v)) : 0;
      const hold = v < 1 ? sstep(0.25, 0.32, v) * (1 - sstep(0.62, 0.7, v)) : 0;
      const low = v >= 1 ? 1 : 0;
      const x = side * (0.3 - 0.17 * e + 0.16 * Math.sin(Math.PI * e)), y = 0.5 + 1.15 * e + hold * 0.03 * Math.sin(t * 17) + low * 0.025 * Math.sin(t * 7 + i),
        z = 0.4 + 0.34 * e * e;
      const rx = -0.35 - 2.4 * e, rz = -side * (0.3 + 0.3 * hold * Math.sin(t * 13));
      pGlove(o, i === 0 ? A_GL : A_GR, x, y, z, rx, 0, rz);
      if (i === 0) eL = e; else eR = e;
      tip = Math.max(tip, e);
    }
    o[A_UDY] = 0.07 * tip; o[A_HRX] = -0.3 * tip - 0.04; o[A_LX] = -0.07 * tip;
    o[A_TW] = 0.14 * (eR - eL); o[A_LZ] = 0.07 * (eR - eL); o[A_HRY] = 0.1 * (eR - eL);
    o[A_SL + 1] = o[A_SR + 1] = 0.04 * tip; o[A_SL + 3] = o[A_SR + 3] = 0.45 * tip;
  } else if (name === 'carry') {
    // mandje voor de buik, wanten aan de zijkanten van de rand
    const sway = 0.06 * Math.sin(ph) * wLeg + 0.03 * Math.sin(t * 1.3);
    const gy = 0.56 + 0.012 * Math.sin(t * 2.4), gz = 0.53;
    pGrip(o, 0, gy, gz, 0, 0, sway);
    pGlove(o, A_GL, -0.245, gy + 0.035 - sway * 0.25, gz + 0.01, -0.3, 0, 0.45);
    pGlove(o, A_GR, 0.245, gy + 0.035 + sway * 0.25, gz + 0.01, -0.3, 0, -0.45);
    o[A_LX] = -0.06; o[A_HRX] = 0.1;
  } else if (name === 'eat') {
    // rechterwant brengt een besje naar de mond, hap, kauwen
    const e = sstep(0.18, 0.4, u) * (1 - sstep(0.52, 0.72, u));
    const arc = Math.sin(Math.PI * e) * 0.1;
    pGlove(o, A_GR, 0.23 - 0.14 * e, 0.5 + 0.47 * e, 0.42 + 0.06 * e + arc, -0.3 - 1.2 * e, 0, -0.35 + 1.1 * e);
    pGlove(o, A_GL, -0.22, 0.47 + bobL, 0.4, -0.35, 0, 0.5);
    const open = sstep(0.28, 0.4, u) * (1 - sstep(0.44, 0.47, u));
    const chew = sstep(0.46, 0.5, u) * (1 - sstep(0.9, 1.0, u));
    o[A_MO] = 0.9 * open + chew * (0.05 + 0.3 * Math.max(0, Math.sin(t * 15)));
    o[A_CHEW] = chew;
    o[A_BH] = sstep(0.44, 0.47, u) * (1 - sstep(0.76, 0.8, u));
    o[A_HRX] = 0.12 * (1 - e) - 0.1 * e + chew * 0.035 * Math.sin(t * 15);
    o[A_LX] = -0.03; o[A_HRY] = 0.05 * chew * Math.sin(t * 2);
  } else if (name === 'sit') {
    // wanten rustig op schoot
    pGlove(o, A_GL, -0.2, 0.37 + bobL, 0.36, -0.55, 0, 0.75);
    pGlove(o, A_GR, 0.2, 0.37 + bobR, 0.36, -0.55, 0, -0.75);
  } else if (name === 'chop') {
    // bijl: rustig optillen boven het hoofd, even wachten, hard omlaag, trillen
    let e;
    if (u < 0.45) e = sstep(0, 0.45, u);
    else if (u < 0.56) e = 1 + 0.07 * Math.sin((u - 0.45) / 0.11 * Math.PI);
    else if (u < 0.62) { const x = (u - 0.56) / 0.06; e = 1 - x * x; }
    else e = 0;
    const imp = u >= 0.62 ? Math.exp(-(u - 0.62) * 22) : 0;
    const em = Math.min(e, 1);
    const gy = 0.5 + 1.2 * e, gz = 0.64 + 0.32 * Math.sin(Math.PI * em) - 0.04 * em, rx = 1.45 - 2.2 * e;
    pGrip(o, 0, gy, gz, rx, 0, 0);
    const dy = Math.cos(rx), dz = Math.sin(rx);
    pGlove(o, A_GR, 0.035, gy + dy * 0.07, gz + dz * 0.07, rx - 1.5, 0, -0.15);
    pGlove(o, A_GL, -0.035, gy - dy * 0.09, gz - dz * 0.09, rx - 1.5, 0, 0.15);
    o[A_LX] = 0.32 * (1 - em) - 0.14 * em + imp * 0.06 * Math.sin(t * 55);
    o[A_UDY] = -0.04 - 0.07 * imp + 0.03 * em;
    o[A_HRX] = 0.2 * (1 - em) - 0.22 * em;
    o[A_MO] = 0.6 * sstep(0.3, 0.5, u) * (1 - sstep(0.57, 0.62, u)) - 0.3 * imp;
    o[A_SL] = -0.05; o[A_SR] = 0.05; o[A_SL + 2] = -0.07; o[A_SR + 2] = 0.04;
    o[A_SL + 1] = 0.03 * em; o[A_SR + 1] = 0.03 * em;
  } else if (name === 'sweep') {
    // bezem schuin naar voren, borstel op de grond, zij-tot-zij vegen
    const sn = Math.sin(c), psi = 0.6 * sn;
    const gx = 0.1 * sn, gy = 0.66, gz = 0.4;
    const L = BROOM_LEN / 0.6;           // lengte greep->borstelpunt in model-eenheden
    const ca = clampA((gy - 0.02) / L, 0.98), al = Math.acos(ca), sa = Math.sin(al);
    pGrip(o, gx, gy, gz, -al, psi, 0);
    const Dx = sa * Math.sin(psi), Dy = -ca, Dz = sa * Math.cos(psi);   // richting langs de steel (omlaag)
    pGlove(o, A_GR, gx + Dx * 0.15 + 0.03, gy + Dy * 0.15 + 0.03, gz + Dz * 0.15, -1.0, psi, -0.3);
    pGlove(o, A_GL, gx - Dx * 0.13 - 0.03, gy - Dy * 0.13 + 0.03, gz - Dz * 0.13, -1.2, psi, 0.3);
    o[A_TW] = 0.25 * sn; o[A_LX] = 0.14; o[A_LZ] = -0.04 * sn; o[A_HRX] = 0.12; o[A_HRY] = 0.15 * sn;
    o[A_UDY] = -0.03 + 0.02 * Math.abs(Math.cos(c));
    o[A_SL] = -0.03; o[A_SR] = 0.03; o[A_SR + 2] = 0.06; o[A_SL + 2] = -0.04;
    o[A_SL + 1] = Math.max(0, -sn) * 0.03; o[A_SR + 1] = Math.max(0, sn) * 0.03;
  }
}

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
function buildMerged(tintFor, src = _geos, weg = null) {
  // antenne-buigingsgewicht: 0 aan de voet, 1 bij het lampje
  _box.makeEmpty();
  for (const n of ANTENNA) { const g = src.get(n); if (g) _box.union(g.boundingBox); }
  const aMin = _box.min.y, aSpan = Math.max(_box.max.y - _box.min.y, 1e-3);
  const res = {};
  for (const [gname, names] of Object.entries(GROUPS)) {
    let nv = 0, ni = 0;
    const parts = [];
    for (const n of names) {
      const g = src.get(n); if (!g || (weg && weg.has(n))) continue;
      parts.push([n, g]); nv += g.getAttribute('position').count; ni += g.index ? g.index.count : g.getAttribute('position').count;
    }
    if (!parts.length) { res[gname] = null; continue; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), mat = new Float32Array(nv * 4);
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
      const r = roughOf(n), gl = GLOW[n] || 0, ant = ANTENNA.has(n), nose = gname === 'head';
      for (let i = 0; i < cnt; i++) {
        mat[(ov + i) * 4] = r; mat[(ov + i) * 4 + 1] = gl;
        mat[(ov + i) * 4 + 2] = ant ? Math.pow(clamp01((p.getY(i) - aMin) / aSpan), 1.6) : 0;
        mat[(ov + i) * 4 + 3] = nose ? noseWeight(p.getX(i), p.getY(i), p.getZ(i)) : 0;
      }
      if (g.index) { const gi = g.index; for (let i = 0; i < gi.count; i++) idx[oi + i] = gi.getX(i) + ov; oi += gi.count; }
      else { for (let i = 0; i < cnt; i++) idx[oi + i] = i + ov; oi += cnt; }
      ov += cnt;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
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
  for (const n of ['hair', 'hoodie']) if (opts[n] != null) for (const [a, b] of [['kap', 'hair'], ['cape', 'hoodie']]) if (b === n && opts[a] != null) for (const m of TINT_SETS[a]) tintFor.set(m, new THREE.Color(opts[a]));      // het kledingstuk wint van de eigen kleur
  const weg = new Set((opts.weg || []).flatMap((g) => GROUPS[g])); if (weg.size) key += 'weg' + opts.weg.join('+');
  if (!_mergedCache.has(key) && _mergedCache.size > 5) for (const [k, v] of _mergedCache) if (k && !v._inGebruik) { _mergedCache.delete(k); for (const f of _farGeo) { f.get(v)?.dispose(); f.delete(v); } for (const g of Object.values(v)) g?.dispose?.(); break; }
  if (!_mergedCache.has(key)) { const r = buildMerged(tintFor, _geos, weg); r._tint = tintFor; r._weg = weg; _mergedCache.set(key, r); }
  return _mergedCache.get(key);
}

// ---------------------------------------------------------------------------
// LOD (perf v34): verder dan ~8 m van de camera wordt een poppetje ÉÉN mesh met vereenvoudigde geometrie.
// De 6 bewegende rig-delen (lijf+sjaal, hoofd+hoed+ogen+mond, 2 wanten, 2 laarzen) volgen hun pivot-groep via
// 6 uniform-matrices (aGrp per vertex), dus lopen/zwaaien/zitten blijft zichtbaar; alleen knipperen/mond/hoed-veren
// vallen weg (een paar pixels op een telefoon). 12 → 1 draw call, ~37k → ~7.6k / ~3.5k driehoeken. Animatie-update ver weg
// op halve snelheid. Uit te zetten per karakter met opts.lod = false (Snuf zelf en Spiegel-Snuf staan standaard uit).
// ---------------------------------------------------------------------------
// meters (hysterese, × LOD_K): < 5 m vol detail, > 6.5 m verre mesh (~7.6k driehoeken; op 3 m nauwelijks te onderscheiden),
// > 14 m nog grover (~3.5k), < 12 m weer terug
const LOD_IN = 5, LOD_OUT = 6.5, LOD2_IN = 12, LOD2_OUT = 14;
let LOD_K = 1;                              // main.js koppelt dit aan het kwaliteitsniveau (lager = eerder ver)
export function setCharacterLodScale(k) { LOD_K = Math.max(0.3, Math.min(3, k)); }
const LOD_CELL = 0.024;                     // clustercel in model-eenheden (model ≈ 1.82 hoog)
const FAR_PARTS = [['torso', 'tail'], ['head', 'cap', 'eyeL', 'eyeR', 'brows', 'mouth'], ['gloveL'], ['gloveR'], ['shoeL'], ['shoeR']];
const _farGeo = [new WeakMap(), new WeakMap()];
const _farBase = [null, null];   // per model-onderdeel vereenvoudigd (één keer), daarna per tint samengevoegd zoals de gewone groepen
// vooraf vereenvoudigde onderdelen (quadric, tests/build_char_lod.py → js/model_lod.js), los geladen zodat de start niet wacht
let _lodParts = null, _lodReady = false;
export const lodReady = import('./model_lod.js').then(m => { _lodParts = m; }).catch(e => console.warn('model_lod.js niet geladen (val terug op clustering)', e)).finally(() => { _lodReady = true; });
function decodeLodPart(rec, box) {
  const [nv, , b64] = rec, bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const q = new Uint16Array(u8.buffer, 0, nv * 3), nq = new Int8Array(u8.buffer, nv * 6, nv * 3), cq = new Uint8Array(u8.buffer, nv * 9, nv * 3);
  const idx = new Uint16Array(u8.buffer.slice(nv * 12));
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) { const a = i % 3; pos[i] = box[a] + (q[i] / 65535) * (box[a + 3] - box[a]); nor[i] = nq[i] / 127; col[i] = cq[i] / 255; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingBox();
  return g;
}
function farGeoFor(geos, lvl = 0) {
  let g = _farGeo[lvl].get(geos); if (g) return g;
  if (!_farBase[lvl]) {
    const base = _farBase[lvl] = new Map();
    for (const [n, src] of _geos) {
      const rec = (lvl ? _lodParts?.LOD_PARTS2 : _lodParts?.LOD_PARTS)?.[n];
      let d = null;
      if (rec && rec[1] === src.attributes.position.count) try { d = decodeLodPart(rec, _lodParts.LOD_BOX); } catch (e) { console.warn('LOD-onderdeel', n, e); }
      if (!d) { d = clusterDecimate(src, LOD_CELL * (lvl ? 2 : 1), { colorQ: 0, normalBins: 6 }); d.computeBoundingBox(); }   // model gewijzigd: terugval
      base.set(n, d);
    }
  }
  const low = buildMerged(geos._tint || new Map(), _farBase[lvl], geos._weg);
  const parts = [];
  FAR_PARTS.forEach((names, gi) => {
    for (const n of names) {
      const d = low[n]; if (!d) continue;
      d.setAttribute('aGrp', new THREE.BufferAttribute(new Float32Array(d.attributes.position.count).fill(gi), 1));
      parts.push(d);
    }
  });
  g = mergeGeometries(parts); for (const p of parts) p.dispose();
  g.computeBoundingSphere(); g.boundingSphere.radius *= 1.3;   // wanten/laarzen bewegen buiten de rust-bol
  _farGeo[lvl].set(geos, g);
  return g;
}
const FAR_VS_HEAD = 'attribute vec4 aMat;\nattribute float aGrp;\nuniform mat4 uGrp[6];\nuniform vec3 uAnt;\nuniform vec4 uNose;\nvarying vec3 vMat;\n';
const farNormal = '#include <beginnormal_vertex>\n  mat4 gM = uGrp[int(aGrp + 0.5)];\n  objectNormal = normalize(mat3(gM) * objectNormal);';
function makeFarMat(uGrp, uAnt, uNose) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrp = uGrp; sh.uniforms.uAnt = uAnt; sh.uniforms.uNose = uNose;   // KNAL: neus en antenne ook op de lichte mesh
    const NC = `vec3(${NOSE_S.x.toFixed(4)}, ${NOSE_S.y.toFixed(4)}, ${NOSE_S.z.toFixed(4)})`;
    sh.vertexShader = FAR_VS_HEAD + sh.vertexShader
      .replace('#include <beginnormal_vertex>', farNormal)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMat = vec3(aMat.xy, aMat.w);\n  transformed += uAnt * aMat.z;\n  transformed = ' + NC + ' + (transformed - ' + NC + ') * mix(vec3(1.0), uNose.xyz, aMat.w);\n  transformed = (gM * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vMat;\nuniform vec4 uNose;\nfloat vInk = 0.0;\n' + sh.fragmentShader
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * 0.10 + vec3(0.016, 0.006, 0.04), vInk);\n#include <opaque_fragment>')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.32, 0.36), clamp(uNose.w * vMat.z, 0.0, 1.0));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(vd, normal), 0.0, 1.0), 2.6);
          vInk = smoothstep(0.42, 0.30, clamp(dot(vd, normal), 0.0, 1.0));   // KNAL-inkt
          totalEmissiveRadiance += diffuseColor.rgb * 0.22 + 0.0 * fr * mix(vec3(0.55, 0.5, 1.0), diffuseColor.rgb, 0.55);
          totalEmissiveRadiance += diffuseColor.rgb * vMat.y;
        }`);
  };
  m.customProgramCacheKey = () => 'snuf-far-knal';
  return m;
}
// KNAL-2D: getekende versie (inktkaart + schil), alleen gebruikt als er een stijl aan staat
function makeFar2D(uGrp, uAnt, uNose, uSm, uFl) {
  const NC = `vec3(${NOSE_S.x.toFixed(4)}, ${NOSE_S.y.toFixed(4)}, ${NOSE_S.z.toFixed(4)})`;
  return reg(new THREE.ShaderMaterial({ uniforms: { uGrp, uAnt, uNose, uSm, uFl }, vertexShader: `attribute vec3 color; attribute vec4 aMat; attribute float aGrp; uniform mat4 uGrp[6]; uniform vec3 uAnt; uniform vec4 uNose; uniform vec2 uSm; varying vec3 vC, vN, vM;
${V2D}
void main() {
#if STIJL > 0
  mat4 g = uGrp[int(aGrp + 0.5)]; vec3 p = position + uAnt * aMat.z; p = ${NC} + (p - ${NC}) * mix(vec3(1.0), uNose.xyz, aMat.w); p = (g * vec4(p, 1.0)).xyz; vec3 n = normalize(mat3(modelMatrix) * mat3(g) * NRM); vec4 w = modelMatrix * vec4(p, 1.0); vec2 o = (modelMatrix * vec4(0.0, 0.9, 0.0, 1.0)).xy;
  w.xyz = smeer(w.xyz, n, o, uSm); vN = n; vM = vec3(1.0 - aMat.x, aMat.y, 0.0); vC = NAAR_INKT(color); if (aGrp > 0.5 && aGrp < 1.5 && vC.r > 0.45 && vC.r - vC.b > 0.06 && vC.g > vC.b && vC.g > vC.r * 0.66) vC = vec3(1.0, 0.82, 0.66);   // gezicht: één huidkleur (schaduw komt uit de inktkaart)
  gl_Position = knalPos(w.xyz, n, o, 0.0, 0.88);
#endif
}`, fragmentShader: `varying vec3 vC, vN, vM; uniform vec3 uFl;
${F2D}
void main() {
#if STIJL > 0
  gl_FragColor = vec4(mix(toon(vC, normalize(vN), vM), vec3(1.0, 0.97, 0.9), step(0.3, uFl.r)), 1.0);
#endif
}` }));
}
function makeFarDepth(uGrp) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGrp = uGrp;
    sh.vertexShader = 'attribute float aGrp;\nuniform mat4 uGrp[6];\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = (uGrp[int(aGrp + 0.5)] * vec4(transformed, 1.0)).xyz;');
  };
  m.customProgramCacheKey = () => 'snuf-far-depth-v1';
  return m;
}
const _lodM = new THREE.Matrix4();

export function createCharacter(opts = {}) {
  if (!_geos) throw new Error('createCharacter: roep eerst await loadCharacterBase() aan');
  const scale = opts.scale ?? 0.6;
  const geos = mergedFor(opts);

  // ---- één materiaal per karakter (flits / tint per karakter) ----
  // vertex-kleuren (met ingebakken AO) + per-vertex ruwheid/gloed + zachte maanlicht-randbelichting
  const uAnt = { value: new THREE.Vector3() }, uSm = { value: new THREE.Vector2() };
  // alleen Snuf heeft een reuzenneus; andere paddenstoelmannetjes krijgen een klein neusje
  const NB = opts.nose ?? (opts.name === 'Snuf' ? 1.55 : 0.42);
  const uNose = { value: new THREE.Vector4(NB, NB, NB, 0) };   // xyz = neus-schaal, w = roodheid
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAnt = uAnt; sh.uniforms.uNose = uNose;
    const NC = `vec3(${NOSE_S.x.toFixed(4)}, ${NOSE_S.y.toFixed(4)}, ${NOSE_S.z.toFixed(4)})`;
    sh.vertexShader = 'attribute vec4 aMat;\nuniform vec3 uAnt;\nuniform vec4 uNose;\nvarying vec3 vMat;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vec3 nS = mix(vec3(1.0), uNose.xyz, aMat.w);\n  objectNormal = normalize(objectNormal / nS);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vMat = vec3(aMat.xy, aMat.w);
  transformed += uAnt * aMat.z;
  transformed = ${NC} + (transformed - ${NC}) * nS;`);
    sh.fragmentShader = 'varying vec3 vMat;\nuniform vec4 uNose;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.32, 0.36) * (0.75 + 0.25 * vMat.z), clamp(uNose.w * vMat.z, 0.0, 1.0));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(vd, normal), 0.0, 1.0), 2.6);
          totalEmissiveRadiance += fr * 0.32 * mix(vec3(0.55, 0.5, 1.0), diffuseColor.rgb, 0.55);
          totalEmissiveRadiance += diffuseColor.rgb * vMat.y;
        }`);
  };
  mat.customProgramCacheKey = () => 'snuf-v5';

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

  // ---- bevestigingspunten voor rekwisieten (attach/detach) ----
  // Rekwisieten zijn gemaakt in METERS voor een volwassene (schaal 0.6); slot-schaal 1/0.6 compenseert,
  // zodat een kind (schaal 0.38) automatisch een kleiner mandje/bezempje vasthoudt.
  // Frame van elk slot: +X = lokale +X van het karakter (kant van handR/glove_R), +Y = omhoog, +Z = vooruit (kijkrichting).
  const SLOT_S = 1 / 0.6;
  const slots = {};
  function mkSlot(name, parent, x, y, z) {
    const g = new THREE.Group(); g.name = 'slot_' + name;
    g.position.set(x, y, z); g.scale.setScalar(SLOT_S);
    parent.add(g); slots[name] = g; g.userData.obj = null;
    return g;
  }
  const slotHandL = mkSlot('handL', body, 0, 0, 0);
  const slotHandR = mkSlot('handR', body, 0, 0, 0);
  mkSlot('back', torso, 0, 0.12, -0.27);                         // op de rug (rekwisiet steekt uit naar -Z)
  mkSlot('head', cap, 0, 1.82 - CAP_PIVOT.y, 0.02 - CAP_PIVOT.z); // boven op de hoed
  // handpalm-punt t.o.v. het want-draaipunt (binnenkant, iets onder het midden)
  const PALM_L = new THREE.Vector3(0.05, -0.06, 0.05), PALM_R = new THREE.Vector3(-0.05, -0.06, 0.05);
  const gripQ = new THREE.Quaternion(), gripE = new THREE.Euler(0, 0, 0, 'YXZ'), gripP = new THREE.Vector3();
  const leanE = new THREE.Euler(), leanP = new THREE.Vector3(0, 0.45, 0);    // draaipunt bovenlijf (buik)

  function attach(slot, obj) {
    const g = slots[slot];
    if (!g) throw new Error('attach: onbekend slot ' + slot);
    if (g.userData.obj) g.remove(g.userData.obj);
    g.userData.obj = obj || null;
    if (obj) g.add(obj);
    return obj;
  }
  function detach(slot) {
    const g = slots[slot];
    if (!g || !g.userData.obj) return null;
    const o = g.userData.obj; g.remove(o); g.userData.obj = null;
    return o;
  }

  // ---- LOD (zie boven) ----
  const lod = { d2: 0, lvl: 0, on: opts.lod ?? !(opts.name === 'Snuf' || opts.name === 'Spiegel-Snuf'), far: false, mesh: null, mat: null, n: 0, acc: 0, force: null };
  const meshOf = (pg) => pg.children.find(c => c.isMesh) || null;
  const nearMeshes = [torso, scarfTail, head, cap, eyeL, eyeR, brows, mouth, gloveL, gloveR, shoeL, shoeR].map(meshOf).filter(Boolean);
  if (lod.on) {
    const reps = [torso, head, gloveL, gloveR, shoeL, shoeR].map(meshOf);
    const uGrp = { value: reps.map(() => new THREE.Matrix4()) };
    const d2 = (cam) => { const a = scaler.matrixWorld.elements, b = cam.matrixWorld.elements; const x = a[12] - b[12], y = a[13] - b[13], z = a[14] - b[14]; return x * x + y * y + z * z; };
    const setFar = (f) => {
      if (f === lod.far || (f && !_lodReady)) return;
      if (f && !lod.mesh) {
        lod.mat = makeFarMat(uGrp, uAnt, uNose);
        const fm = new THREE.Mesh(farGeoFor(geos), lod.mat);
        fm.name = 'lodFar'; fm.visible = false; fm.castShadow = false;
        fm.customDepthMaterial = makeFarDepth(uGrp);
        fm.onBeforeRender = (r, sc, cam) => {   // ook in de schaduw-pass: matrices van deze frame
          _lodM.copy(fm.matrixWorld).invert();
          for (let i = 0; i < 6; i++) if (reps[i]) uGrp.value[i].multiplyMatrices(_lodM, reps[i].matrixWorld);
          if (cam.isPerspectiveCamera && lod.force !== true) {
            const dd = lod.d2 = d2(cam), k2 = LOD_K * LOD_K, lv = lod.lvl ? (dd > LOD2_IN * LOD2_IN * k2 ? 1 : 0) : (dd > LOD2_OUT * LOD2_OUT * k2 ? 1 : 0);
            if (lv !== lod.lvl) { lod.lvl = lv; fm.geometry = farGeoFor(geos, lv); }
          }
          if (cam.isPerspectiveCamera && (lod.force === false || (lod.force === null && d2(cam) < LOD_IN * LOD_IN * LOD_K * LOD_K))) setFar(false);
        };
        lod.mat.emissive.copy(mat.emissive);
        for (const m of nearMeshes) if (m.material.transparent) { lod.mat.transparent = true; lod.mat.opacity = m.material.opacity; break; }
        scaler.add(fm); lod.mesh = fm;
        { const m0 = lod.mat, m2 = makeFar2D(uGrp, uAnt, uNose, uSm, { value: lod.mat.emissive }), h = regHull(new THREE.Mesh(fm.geometry, hullMat(m2))); const h2 = regHull(new THREE.Mesh(fm.geometry, randMat(m2))); h2.renderOrder = 2; fm.add(h, h2); lod.weg = onStyle((n) => { fm.material = n ? m2 : m0; if (n) schilNormalen(fm.geometry, 'aGrp'); h.geometry = h2.geometry = fm.geometry; }); }
      }
      lod.far = f;
      for (const m of nearMeshes) m.visible = !f;
      lod.mesh.visible = f;
    };
    // in de hoofd-pass beslist de romp (dichtbij) of de verre mesh (ver weg); wissel geldt vanaf de volgende frame
    if (reps[0]) reps[0].onBeforeRender = (r, sc, cam) => { if (!lod.far && cam.isPerspectiveCamera && (lod.force === true || (lod.force === null && d2(cam) > LOD_OUT * LOD_OUT * LOD_K * LOD_K))) setFar(true); };
    lod.setFar = setFar;
  }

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
    // acties
    aw: { saw: 0, reach: 0, carry: 0, eat: 0, sit: 0, chop: 0, sweep: 0 },
    actClock: Math.random() * 10, wSit: 0, wLeg: 0,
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
    if (lod.far && lod.d2 > 324) {   // > 18 m: animatie op halve snelheid (om de frame, met opgespaarde tijd)
      lod.acc += dt;
      if ((++lod.n & 1) === 1) return;
      dt = lod.acc; lod.acc = 0;
      if (lod.mesh && nearMeshes[0]) lod.mesh.castShadow = nearMeshes[0].castShadow;
    }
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
    st.wWave = s.wave || s.action === 'wave' ? Math.min(1, st.wWave + dt / 0.3) : Math.max(0, st.wWave - dt / 0.3);   // ramp + smoothstep
    st.wCarry = damp(st.wCarry, carried ? 1 : 0, 6, dt);
    st.wCeleb = damp(st.wCeleb, s.celebrate ? 1 : 0, 7, dt);
    st.wTuck = damp(st.wTuck, flip >= 0 ? 1 : 0, 16, dt);
    st.hurt = damp(st.hurt, s.hurt || 0, 20, dt);
    // loop-gewicht: al bij wandeltempo een echte pas (rennen voegt lean/bounce toe via wRun)
    st.wLeg = damp(st.wLeg, grounded && !carried ? clamp01(speed / 0.6) : 0, 10, dt);
    // acties: zacht in- en uitblenden (lineaire ramp van 0.3 s, daarna smoothstep = ease-in-out)
    const act = s.action || null;
    const aw = st.aw, rs = dt / 0.3;
    for (let i = 0; i < ACTIONS.length; i++) { const n = ACTIONS[i]; aw[n] = act === n ? Math.min(1, aw[n] + rs) : Math.max(0, aw[n] - rs); }
    st.wSit = act === 'sit' || s.sit ? Math.min(1, st.wSit + rs) : Math.max(0, st.wSit - rs);
    st.actClock += dt;

    // landing-squash en afzet-stretch detecteren
    if (grounded && !st.wasGrounded && !carried) {
      st.landT = 0;
      st.landAmp = Math.min(1, 0.35 + Math.max(0, -st.lastVy) / 14);
    }
    if (!grounded && st.wasGrounded && !carried && vy > 0.5) st.takeT = 0;
    st.wasGrounded = grounded;
    st.lastVy = vy;
    st.landT += dt; st.takeT += dt;

    // looppas-fase: wandelen = pas-frequentie passend bij paslengte (geen glijdende voeten), rennen = cartoon-tempo
    const spd = Math.max(speed, 0);
    const fWalk = Math.min(spd / (4 * 0.26 * scale), 4.5), fRun = 0.6 + spd / 1.6;
    st.phase += dt * TAU * (fWalk + (fRun - fWalk) * clamp01((spd - 1.5) / 3));
    const ph = st.phase;
    const sp = Math.sin(ph), cp = Math.cos(ph);

    const wRun = st.wRun, wAir = st.wAir * (1 - st.wTuck), wCarry = st.wCarry, wTuck = st.wTuck;
    const wLeg = Math.max(st.wLeg, wRun), wWalk = wLeg * (1 - wRun);
    const wIdle = (1 - wLeg) * (1 - st.wAir) * (1 - wCarry);
    const up = st.jf * wAir, fall = (1 - st.jf) * wAir;
    const wCeleb = st.wCeleb * (1 - st.wAir), wWave = sstep(0, 1, st.wWave) * (1 - wCarry);

    // --- wereld-traagheid van de hoed (uit de vorige frame-matrix; allocatie-vrij) ---
    let fx = 0, fy = 0, fz = 0;
    if (cap.matrixWorld && dt > 1e-4) {
      _v.setFromMatrixPosition(cap.matrixWorld); if (!(_v.x + _v.y + _v.z - (_v.x + _v.y + _v.z) === 0)) _v.set(0, 0, 0);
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

    // --- acties: poses gewogen optellen (in _acc) ---
    _acc.fill(0);
    const wAct = (1 - st.wAir) * (1 - wCarry);
    let wArm = 0;
    const hasT = typeof s.actionT === 'number';
    for (let i = 0; i < ACTIONS.length; i++) {
      const n = ACTIONS[i];
      const w = sstep(0, 1, aw[n]) * wAct;
      if (w < 1e-3) continue;
      const u = hasT && n === act ? frac(s.actionT) : frac(st.actClock * ARATE[n]);
      actionPose(n, u, t, ph, wLeg, _pose);
      for (let k = 0; k < A_N; k++) _acc[k] += w * _pose[k];
      wArm += w;
    }
    // --- poppenspel-pose (cutscenes): s.pose = { w, lx, lz, tw, udy, hrx, hry, hrz, mo, gL:[x,y,z,rx,ry,rz], gR:[…],
    //     nL/nR:[ox,oy,oz] (want-draaipunt t.o.v. NOSE_C, meegeschaald met de neus, hoofd-ruimte), nLw/nRw,
    //     wL/wR: Vector3 (wereldpunt voor de handpalm), wLw/wRw, eye, eyeS, brow, sy }
    const pz = s.pose || null, pw = pz ? clamp01(pz.w ?? 1) * (1 - st.wAir) : 0;
    if (pw > 1e-3) {
      _acc[A_LX] += pw * (pz.lx || 0); _acc[A_LZ] += pw * (pz.lz || 0); _acc[A_TW] += pw * (pz.tw || 0);
      _acc[A_UDY] += pw * (pz.udy || 0); _acc[A_HRX] += pw * (pz.hrx || 0); _acc[A_HRY] += pw * (pz.hry || 0);
      _acc[A_MO] += pw * (pz.mo || 0);
      if (pz.gL && pz.gR) {
        for (let k = 0; k < 6; k++) { _acc[A_GL + k] += pw * pz.gL[k]; _acc[A_GR + k] += pw * pz.gR[k]; }
        wArm += pw;
      }
      if (pz.sL) for (let k = 0; k < 6; k++) { _acc[A_SL + k] += pw * pz.sL[k]; _acc[A_SR + k] += pw * pz.sR[k]; }   // KNAL: voeten in de pose
    }
    // zitten (actie 'sit' of s.sit = true, combineerbaar met bv. 'eat'): lijf omlaag, voeten naar voren
    const wSit = sstep(0, 1, st.wSit) * wAct;
    if (wSit > 1e-3) {
      _acc[A_UDY] += -0.12 * wSit; _acc[A_LX] += -0.08 * wSit; _acc[A_TSQ] += 0.05 * wSit; _acc[A_HRX] += 0.03 * wSit;
      for (let i = 0; i < 2; i++) {
        const b = i === 0 ? A_SL : A_SR, side = i === 0 ? -1 : 1;
        _acc[b] += side * 0.05 * wSit; _acc[b + 2] += 0.3 * wSit; _acc[b + 1] += 0.01 * wSit;
        _acc[b + 3] += (-0.4 + 0.18 * Math.sin(t * 2.2 + i * Math.PI)) * wSit;
      }
      // zittend eten: de hap-hand zakt mee met de mond
      const we = sstep(0, 1, aw.eat) * wAct;
      if (we > 1e-3) _acc[A_GR + 1] += -0.12 * wSit * we * sstep(0.15, 0.4, _acc[A_GR + 1] / Math.max(we, 1e-3) - 0.5);
      if (we > 1e-3) { _acc[A_GL + 1] += -0.04 * wSit * we; }
    }
    const legKeep = 1 - wSit;   // zittend geen looppas

    // --- squash / lean / wiebel (draaipunt voeten) ---
    let sq = 0;
    if (st.landT < 0.6) sq = st.landAmp * Math.exp(-st.landT * 9) * Math.cos(st.landT * 22);
    const pop = st.takeT < 0.5 ? Math.exp(-st.takeT * 9) * Math.sin(Math.min(st.takeT * 18, Math.PI)) : 0;
    const stretch = up * 0.08 * clamp01(vy / 6) + pop * 0.14;
    const runSq = wRun * 0.035 * Math.cos(ph * 2);             // contact-squash in de looppas
    const sy = 1 - 0.28 * sq + stretch - runSq, sxz = 1 + 0.18 * sq - stretch * 0.5 + runSq * 0.6;
    const psy = pw > 1e-3 ? pw * (pz.sy || 0) : 0;
    squash.scale.set(sxz * (1 - psy * 0.45), sy * (1 + psy), sxz * (1 - psy * 0.45));
    const hurtW = st.hurt;
    // zware neus: hoe groter, hoe meer hij voorover gebogen staat (met een loom wiebeltje)
    st.noseLean = damp(st.noseLean || 0, clamp01(s.noseLean || 0), 3, dt);
    const nlw = st.noseLean;
    squash.rotation.set(
      wRun * (0.2 + 0.03 * Math.sin(ph * 2)) + wWalk * 0.04 + fall * 0.08 + nlw * (0.24 + 0.03 * Math.sin(t * 1.7)),
      0,
      Math.sin(t * 38) * 0.22 * hurtW + wRun * sp * 0.05 + wWalk * sp * 0.045 + wCarry * Math.sin(t * 2.2) * 0.25
    );

    // --- body: bob, hop, salto ---
    const idleBob = Math.sin(t * 2.4) * 0.03;
    const runBounce = Math.abs(Math.sin(ph)) * 0.09 - 0.03;
    const celebHop = Math.abs(Math.sin(t * 7)) * 0.3;
    const walkBounce = (Math.abs(Math.sin(ph)) * 0.05 - 0.015) * wWalk * legKeep;
    body.position.y = BODY_PIVOT_Y + idleBob * wIdle + runBounce * wRun + walkBounce + celebHop * wCeleb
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
    const tsq = _acc[A_TSQ];
    torso.scale.set(breathe * (1 + tsq * 0.6), (1 + (breathe - 1) * 0.6) * (1 - tsq), breathe * (1 + tsq * 0.6));
    // bovenlijf-houding van acties (voorover / opzij / draaien rond de buik) + omhoog/omlaag
    const lx = _acc[A_LX], lz = _acc[A_LZ], tw = _acc[A_TW], udy = _acc[A_UDY];
    leanE.set(lx, tw, lz);
    _v.copy(TP).sub(leanP).applyEuler(leanE).add(leanP).sub(BP); _v.y += udy;
    torso.position.copy(_v);
    torso.rotation.set(lx, tw + (0.08 * wLeg + 0.04 * wRun) * sp * legKeep, lz);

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
    const wNoAct = clamp01(1 - wArm);
    head.rotation.set(
      Math.sin(t * 2.4 - 0.5) * 0.04 * wIdle + talk * (st.talkV - 0.4) * 0.18 - wRun * 0.12 + (st.noseLean || 0) * 0.26
        + up * -0.1 + fall * 0.15 + wCarry * -0.2 + wCeleb * -0.2 + lx + _acc[A_HRX],
      Math.sin(t * 0.7) * 0.15 * wIdle * (1 - talk) * wNoAct + talk * Math.sin(t * 1.3) * 0.1 + tw * 0.6 + _acc[A_HRY],
      Math.sin(t * 1.1) * 0.05 * wIdle + talk * Math.sin(t * 2.3) * 0.06 + wCeleb * Math.sin(t * 7) * 0.12 + lz
        + (pw > 1e-3 ? pw * (pz.hrz || 0) : 0)
    );
    _v.copy(HP).sub(leanP).applyEuler(leanE).add(leanP).sub(BP);
    head.position.set(_v.x, _v.y + udy + runBounce * 0.3 * wRun, _v.z);

    // --- hoed: verende wiebel (kantelt tegen versnelling in, platt bij landen) ---
    for (const k of ['capX', 'capXV', 'capZ', 'capZV', 'capS', 'capSV', 'ax', 'ay', 'az', 'vx', 'vy', 'vz']) if (st[k] !== st[k]) st[k] = 0;      // ooit één kapot getal: niet voor altijd je hoed kwijt
    if (fx !== fx || fy !== fy || fz !== fz) fx = fy = fz = 0;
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
    const chew = _acc[A_CHEW];
    const open = Math.max(-0.5, talk * (0.5 + st.talkV * 1.3) + (wCarry + hurtW) * 0.9 + wCeleb * 0.5 + _acc[A_MO]);
    mouth.scale.set(1 - open * 0.12 + chew * 0.06 * Math.sin(t * 15 + 1), 1 + open, 1 + open * 0.2);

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
    let eyeU = 1;
    if (pw > 1e-3) {
      if (pz.eye !== undefined) eyeS = eyeS * (1 - pw) + pw * Math.min(eyeS, 1) * pz.eye;
      if (pz.eyeS !== undefined) eyeU = 1 + (pz.eyeS - 1) * pw;
    }
    eyeL.scale.set(eyeU, eyeS * eyeU, eyeU); eyeR.scale.set(eyeU, eyeS * eyeU, eyeU);
    const browUp = surprise * 0.05 + talk * Math.max(0, st.talkV - 0.6) * 0.06 + wCeleb * 0.03 - hurtW * 0.03
      + (1 - eyeS) * 0.015 + (pw > 1e-3 ? pw * (pz.brow || 0) : 0);
    place(brows, 0, browUp, 0, 0, 0, Math.sin(t * 0.8) * 0.03 * wIdle);
    brows.scale.set(1, 1 + surprise * 0.12 - hurtW * 0.1, 1);

    // --- poppenspel: wanten aan de (opgeblazen) neus vastpinnen ---
    if (pw > 1e-3 && pz.gL && pz.gR) {
      for (let i = 0; i < 2; i++) {
        const off = i === 0 ? pz.nL : pz.nR, wn = clamp01(i === 0 ? (pz.nLw ?? 0) : (pz.nRw ?? 0));
        if (!off || wn < 1e-3) continue;
        _v.set(NOSE_S.x + (NOSE_C.x + off[0] - NOSE_S.x) * uNose.value.x, NOSE_S.y + (NOSE_C.y + off[1] - NOSE_S.y) * uNose.value.y,
          NOSE_S.z + (NOSE_C.z + off[2] - NOSE_S.z) * uNose.value.z)
          .sub(HP).applyQuaternion(head.quaternion).add(head.position).add(BP);
        const b = i === 0 ? A_GL : A_GR, k = wn * pw;
        _acc[b] += k * (_v.x - pz[i === 0 ? 'gL' : 'gR'][0]); _acc[b + 1] += k * (_v.y - pz[i === 0 ? 'gL' : 'gR'][1]);
        _acc[b + 2] += k * (_v.z - pz[i === 0 ? 'gL' : 'gR'][2]);
      }
    }

    // --- poppenspel: want-handpalm naar een WERELD-punt (pz.wR / pz.wL, gewicht wRw / wLw) ---
    if (pw > 1e-3 && pz.gL && pz.gR && (pz.wRw > 0 || pz.wLw > 0)) {
      body.updateWorldMatrix(true, false);
      for (let i = 0; i < 2; i++) {
        const wp = i === 0 ? pz.wL : pz.wR, wn = clamp01(i === 0 ? (pz.wLw ?? 0) : (pz.wRw ?? 0));
        if (!wp || wn < 1e-3) continue;
        const b = i === 0 ? A_GL : A_GR, k = wn * pw, a = i === 0 ? pz.gL : pz.gR, palm = i === 0 ? PALM_L : PALM_R;
        gripE.set(a[3], a[4], a[5], 'XYZ'); gripQ.setFromEuler(gripE);
        _v.copy(wp); body.worldToLocal(_v); _v.add(BP).sub(gripP.copy(palm).applyQuaternion(gripQ));
        _acc[b] += k * (_v.x - a[0]); _acc[b + 1] += k * (_v.y - a[1]); _acc[b + 2] += k * (_v.z - a[2]);
      }
      gripE.set(0, 0, 0, 'YXZ');
    }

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
      // lopen/rennen: zwaaien
      dz += runSwing * (0.15 + 0.15 * wRun) * wLeg; dy += (0.05 + Math.abs(runSwing) * 0.06) * wRun; rx += -runSwing * (0.3 + 0.3 * wRun) * wLeg;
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
      // actie-pose (absoluut) vervangt de basis-armbeweging naar rato van het actie-gewicht
      if (wArm > 1e-3) {
        const b = i === 0 ? A_GL : A_GR, P = g.userData.pivot, k = 1 - wArm;
        dx = dx * k + _acc[b] - wArm * P.x; dy = dy * k + _acc[b + 1] - wArm * P.y; dz = dz * k + _acc[b + 2] - wArm * P.z;
        rx = rx * k + _acc[b + 3]; ry = ry * k + _acc[b + 4]; rz = rz * k + _acc[b + 5];
      }
      place(g, dx, dy, dz, rx, ry, rz);
    }

    // --- rekwisiet-slots in de handen ---
    // volgt de handpalm; bij tweehandige acties (zaag/mand/bijl/bezem) schuift handR naar het greep-frame
    for (let i = 0; i < 2; i++) {
      const g = i === 0 ? gloveL : gloveR, sl = i === 0 ? slotHandL : slotHandR;
      sl.quaternion.copy(g.quaternion);
      sl.position.copy(i === 0 ? PALM_L : PALM_R).applyQuaternion(g.quaternion).add(g.position);
    }
    const gw = _acc[A_GW];
    if (gw > 1e-3) {
      const iw = 1 / gw;
      gripP.set(_acc[A_GP] * iw - BP.x, _acc[A_GP + 1] * iw - BP.y, _acc[A_GP + 2] * iw - BP.z);
      gripE.set(_acc[A_GP + 3] * iw, _acc[A_GP + 4] * iw, _acc[A_GP + 5] * iw);
      gripQ.setFromEuler(gripE);
      const k = Math.min(gw, 1);
      slotHandR.position.lerp(gripP, k);
      slotHandR.quaternion.slerp(gripQ, k);
    }
    slotHandR.scale.setScalar(SLOT_S * Math.max(1e-3, 1 - _acc[A_BH]));   // besje 'opgegeten'

    // --- schoenen ---
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = i === 0 ? shoeL : shoeR;
      const s2 = i === 0 ? sp : -sp, c2 = i === 0 ? cp : -cp;
      let dx = 0, dy = 0, dz = 0, rx = 0, ry = 0, rz = 0;
      // idle: lichte zweef + wipwap
      dy += Math.max(0, Math.sin(t * 2.4 + i * 1.5)) * 0.015 * wIdle;
      // lopen/rennen: pas (wandelen: kortere, lagere pas)
      const wl = wLeg * legKeep;
      dz += s2 * (0.26 + 0.06 * wRun) * wl; dy += Math.max(0, c2) * (0.12 + 0.08 * wRun) * wl;
      rx += (c2 > 0 ? -s2 * 0.5 : s2 * 0.2) * wl;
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
      // acties (additief): stand, tenen, zitten
      const b = i === 0 ? A_SL : A_SR;
      dx += _acc[b]; dy += _acc[b + 1]; dz += _acc[b + 2]; rx += _acc[b + 3]; ry += _acc[b + 4]; rz += _acc[b + 5];
      place(g, dx, dy, dz, rx, ry, rz); g.scale.setScalar(1 + pw * (pz && pz.boot || 0));   // KNAL: laarzen groter in de dash
    }

    // --- flits (extern + pijn) ---
    const hurtFlash = hurtW > 0.01 ? hurtW * (0.5 + 0.5 * Math.sin(t * 40)) : 0;
    const f = Math.max(st.flash, hurtFlash);
    emis.setRGB(f, f * (hurtFlash > st.flash ? 0.55 : 1), f * (hurtFlash > st.flash ? 0.55 : 1));
    mat.emissive.copy(emis);
    if (lod.mat) lod.mat.emissive.copy(emis);
  }

  function setFlash(v) { st.flash = clamp01(v); }
  // neus opblazen (cartoon): schaal per as (1 = normaal) + roodheid 0..1
  function setNose(sx = 1, sy = sx, sz = sx, red = 0) {
    uNose.value.set(sx * NB, sy * NB, sz * NB, red);
    if (headMesh) headMesh.frustumCulled = Math.max(sx, sy, sz) * NB < 1.05;   // opgeblazen neus steekt buiten de bounding sphere
  }
  // wereldpositie van een ankerpunt: 'nose' | 'nostrilL' | 'nostrilR' | 'noseC' | 'handL' | 'handR' | 'head'
  const headMesh = head.children[0];
  function getAnchor(name, out = new THREE.Vector3()) {
    const a = NOSE_ANCHORS[name];
    if (a && headMesh) {
      headMesh.updateWorldMatrix(true, false);
      const n = uNose.value;
      return out.set(NOSE_S.x + (a.x - NOSE_S.x) * n.x, NOSE_S.y + (a.y - NOSE_S.y) * n.y, NOSE_S.z + (a.z - NOSE_S.z) * n.z).applyMatrix4(headMesh.matrixWorld);
    }
    const g = name === 'head' ? head : slots[name];
    if (!g) return out.set(0, 0, 0);
    g.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(g.matrixWorld);
  }

  function dispose() {
    if (root.parent) root.parent.remove(root);
    mat.dispose(); lod.mat?.dispose(); lod.mesh?.customDepthMaterial?.dispose();
    // groeps-geometrie is gedeeld (cache per tint-combinatie): niet vrijgeven
  }

  // hoogte in wereld-eenheden
  _box.makeEmpty();
  for (const g of _geos.values()) _box.union(g.boundingBox);
  const height = _box.getSize(_v).y * scale;

  update(0, {});
  // test/debug: LOD forceren (true = ver, false = dichtbij, null = automatisch op afstand)
  function setLodForce(f) { lod.force = f; if (lod.on && f !== null) lod.setFar(f); }
  return { delen: { torso, tail: scarfTail, head, cap, eyeL, eyeR, brows, mouth, gloveL, gloveR, shoeL, shoeR }, root, height, smeer: uSm.value, update, setFlash, dispose, attach, detach, setNose, getAnchor, setLodForce };
}

// ---------------------------------------------------------------------------
// REKWISIETEN voor het dorp: makeProp(name) -> THREE.Mesh (1 draw call, gedeelde geometrie + materiaal)
// Gemaakt in METERS voor een volwassene (schaal 0.6) in het frame van het hand-slot:
//   +X = lokale +X van het karakter (handR-kant), +Y = omhoog, +Z = vooruit. Gebruik: ch.attach('handR', makeProp('saw')).
//   'saw'    oorsprong = dwarshandvat bij de wanten; blad (1.3 m) ligt horizontaal naar +Z, tanden aan de −X-kant,
//            tweede handvat op z = 1.38 m (voor een zaag-maatje).            -> action 'saw'
//   'basket' oorsprong = midden van de rand; mandje hangt eronder (Ø 0.22 m, 0.12 m diep), gloeiende besjes -> 'carry'
//   'berry'  oorsprong = midden van het besje (Ø 6 cm)                         -> 'eat' (verdwijnt bij de hap)
//   'broom'  oorsprong = greep; steel naar −Y, borstelpunt 0.62 m onder de greep -> 'sweep'
//   'axe'    oorsprong = greep onderaan de steel; steel naar +Y (0.5 m), snede naar +Z -> 'chop'
//   'peg'    oorsprong = midden van de wasknijper (6 cm)                      -> 'reach' (handL/handR)
//   'bowl'   houten schaaltje vol besjes, oorsprong = midden van de bodem (voor op tafel)
// ---------------------------------------------------------------------------
let _propMat = null;
const _propGeo = new Map();
function propMaterial() {
  if (_propMat) return _propMat;
  _propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  _propMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aGlow;\nvarying float vGlow;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
    sh.fragmentShader = 'varying float vGlow;\n' + sh.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vGlow;
        roughnessFactor = mix(roughnessFactor, 0.3, clamp(vGlow * 2.0, 0.0, 1.0));`);
  };
  _propMat.customProgramCacheKey = () => 'snuf-prop-v1';
  return _propMat;
}
// bouwer: verzamelt losse primitieven (met kleur/gloed/transform) tot één geometrie
function propBuilder() {
  const parts = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const api = {
    add(geo, color, glow = 0, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, jitter = 0) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      m4.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(sx, sy, sz));
      g.applyMatrix4(m4);
      parts.push([g, new THREE.Color(color), glow, jitter]);
      return api;
    },
    build() {
      let n = 0; for (const [g] of parts) n += g.getAttribute('position').count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), glw = new Float32Array(n);
      let o = 0;
      for (const [g, c, gl, jit] of parts) {
        const P = g.getAttribute('position'), N = g.getAttribute('normal');
        for (let i = 0; i < P.count; i++) {
          pos[(o + i) * 3] = P.getX(i); pos[(o + i) * 3 + 1] = P.getY(i); pos[(o + i) * 3 + 2] = P.getZ(i);
          nor[(o + i) * 3] = N.getX(i); nor[(o + i) * 3 + 1] = N.getY(i); nor[(o + i) * 3 + 2] = N.getZ(i);
          // jitter: per driehoek een lichte kleurvariatie (handgemaakt, low-poly)
          const j = jit ? 1 + jit * (Math.sin(((o + i) / 3 | 0) * 12.9898) * 0.5) : 1;
          col[(o + i) * 3] = c.r * j; col[(o + i) * 3 + 1] = c.g * j; col[(o + i) * 3 + 2] = c.b * j;
          glw[o + i] = gl;
        }
        o += P.count; g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aGlow', new THREE.BufferAttribute(glw, 1));
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      return geo;
    },
  };
  return api;
}
const BERRY_COLS = [0xff4fa8, 0x7a5cff, 0x4fd2ff, 0xff6a6a, 0xb45cff, 0x3ff0d0];
function addBerryPile(b, cx, cy, cz, r, count, seed) {
  // kleine gloeiende besjes in een heuveltje (deterministisch)
  let k = seed;
  const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + rnd() * 0.4, rr = r * Math.sqrt((i + 0.5) / count);
    const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    const y = cy + (1 - (rr / r) ** 2) * r * 0.55 + rnd() * 0.006;
    const br = 0.016 + rnd() * 0.007;
    b.add(new THREE.IcosahedronGeometry(br, 1), BERRY_COLS[i % BERRY_COLS.length], 0.75, x, y, z);
  }
  // een paar blaadjes
  b.add(new THREE.ConeGeometry(0.022, 0.07, 4, 1), 0x3fae5a, 0.1, cx + r * 0.5, cy + r * 0.35, cz - r * 0.3, 1.2, 0.4, 0.5, 1, 1, 0.25);
  b.add(new THREE.ConeGeometry(0.02, 0.06, 4, 1), 0x2f9a6a, 0.1, cx - r * 0.55, cy + r * 0.3, cz + r * 0.25, -1.1, -0.6, -0.4, 1, 1, 0.25);
}
const PROP_BUILD = {
  saw(b) {
    const wood = 0x9a5a2e, woodD = 0x6e3c1e, steel = 0xc9d4e2;
    const L = 1.3, z0 = 0.06;
    b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 7), wood, 0, 0, 0, 0, 0, 0, Math.PI / 2);          // handvat (dwars)
    b.add(new THREE.BoxGeometry(0.04, 0.03, 0.08), woodD, 0, 0, 0, 0.035);                                  // klemblok
    b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 7), wood, 0, 0, 0, z0 + L + 0.02, 0, 0, Math.PI / 2); // tweede handvat
    b.add(new THREE.BoxGeometry(0.04, 0.03, 0.08), woodD, 0, 0, 0, z0 + L - 0.015);
    // blad: horizontaal, bolle buik in het midden (tandenkant −X na rotatie)
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.03);
    shape.quadraticCurveTo(L * 0.5, -0.05, L, -0.03);
    shape.lineTo(L, 0.03);
    // tanden
    const nT = 26;
    for (let i = nT; i >= 0; i--) {
      const zz = (i / nT) * L, bulge = 0.03 + 0.05 * Math.sin(Math.PI * i / nT);
      shape.lineTo(zz, bulge + ((i & 1) ? 0.018 : 0));
    }
    const bl = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false });
    // shape-x -> prop z, shape-y -> prop x, extrude -> y
    bl.rotateX(Math.PI / 2); bl.rotateY(-Math.PI / 2);
    b.add(bl, steel, 0.12, 0, 0.003, z0);
  },
  basket(b) {
    const wick = 0xc98a45, wickD = 0x9a6230;
    const seg = 12;
    // gevlochten wand: open cilinder in banden (afwisselende tinten)
    for (let i = 0; i < 4; i++) {
      const y0 = -0.12 + i * 0.03, r0 = 0.08 + i * 0.0075, r1 = r0 + 0.0075;
      b.add(new THREE.CylinderGeometry(r1, r0, 0.03, seg, 1, true), i & 1 ? wick : wickD, 0, 0, y0 + 0.015, 0, 0, (i & 1) * Math.PI / seg, 0, 1, 1, 1, 0.12);
    }
    b.add(new THREE.CircleGeometry(0.08, seg), wickD, 0, 0, -0.12, 0, Math.PI / 2);                 // bodem (buiten)
    b.add(new THREE.CircleGeometry(0.08, seg), wickD, 0, 0, -0.118, 0, -Math.PI / 2);               // bodem (binnen)
    b.add(new THREE.TorusGeometry(0.11, 0.012, 5, 16), wick, 0, 0, 0, 0, Math.PI / 2);                // rand
    b.add(new THREE.TorusGeometry(0.022, 0.008, 4, 8), wickD, 0, 0.115, -0.01, 0, 0, Math.PI / 2);    // oortjes
    b.add(new THREE.TorusGeometry(0.022, 0.008, 4, 8), wickD, 0, -0.115, -0.01, 0, 0, Math.PI / 2);
    addBerryPile(b, 0, -0.01, 0, 0.095, 22, 7);
  },
  berry(b) {
    b.add(new THREE.IcosahedronGeometry(0.03, 1), 0xff4fa8, 0.8, 0, 0, 0);
    b.add(new THREE.ConeGeometry(0.012, 0.03, 4), 0x3fae5a, 0.1, 0, 0.032, 0);
    b.add(new THREE.ConeGeometry(0.014, 0.04, 4, 1), 0x2f9a6a, 0.05, 0.016, 0.034, 0, 0, 0, -1.1, 1, 1, 0.3);
  },
  broom(b) {
    const wood = 0xa8703a, straw = 0xf0c45a, band = 0x7a4cff;
    const below = BROOM_LEN - 0.18;
    b.add(new THREE.CylinderGeometry(0.016, 0.018, below + 0.27, 6), wood, 0, 0, (0.27 - below) / 2, 0);
    b.add(new THREE.SphereGeometry(0.024, 6, 4), wood, 0, 0, 0.27, 0);
    b.add(new THREE.CylinderGeometry(0.034, 0.03, 0.04, 8), band, 0.15, 0, -below + 0.005, 0);        // paars bandje
    b.add(new THREE.CylinderGeometry(0.03, 0.12, 0.18, 10, 1), straw, 0, 0, -below - 0.09, 0, 0, 0, 0, 1, 1, 0.45, 0.18);
    b.add(new THREE.CylinderGeometry(0.12, 0.12, 0.004, 10), 0xd9a63e, 0, 0, -below - 0.18, 0, 0, 0, 0, 1, 1, 0.45);
  },
  axe(b) {
    const wood = 0x9a5a2e, steel = 0xc9d4e2, steelD = 0x7f8a9c;
    b.add(new THREE.CylinderGeometry(0.017, 0.02, 0.56, 6), wood, 0, 0, 0.23, 0);
    b.add(new THREE.SphereGeometry(0.024, 6, 4), wood, 0, 0, -0.05, 0);
    // kop: blok + wigvormige snede naar +Z
    b.add(new THREE.BoxGeometry(0.05, 0.09, 0.07), steelD, 0, 0, 0.45, -0.005);
    // driehoekig prisma: punt in de steel, brede snede (0.13 m) naar voren
    b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.016, 3), steel, 0.15, 0, 0.45, 0.07, Math.PI, 0, Math.PI / 2);
  },
  peg(b) {
    const wood = 0xe9c48f;
    b.add(new THREE.BoxGeometry(0.012, 0.065, 0.014), wood, 0, -0.008, 0, 0, 0, 0, 0.08);
    b.add(new THREE.BoxGeometry(0.012, 0.065, 0.014), wood, 0, 0.008, 0, 0, 0, 0, -0.08);
    b.add(new THREE.TorusGeometry(0.008, 0.003, 4, 8), 0x9aa6b8, 0, 0, 0.004, 0, 0, Math.PI / 2);
  },
  bowl(b) {
    const wood = 0xb0743c;
    const pts = [];
    for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new THREE.Vector2(0.03 + Math.sin(a) * 0.07, 0.055 - Math.cos(a) * 0.055)); }
    b.add(new THREE.LatheGeometry(pts, 12), wood, 0, 0, 0, 0);
    b.add(new THREE.TorusGeometry(0.1, 0.008, 4, 14), 0x8a5a2e, 0, 0, 0.055, 0, Math.PI / 2);
    addBerryPile(b, 0, 0.04, 0, 0.085, 16, 3);
  },
};
export function makeProp(name) {
  if (!PROP_BUILD[name]) throw new Error('makeProp: onbekend rekwisiet ' + name);
  if (!_propGeo.has(name)) { const b = propBuilder(); PROP_BUILD[name](b); _propGeo.set(name, b.build()); }
  const m = new THREE.Mesh(_propGeo.get(name), propMaterial());
  m.name = 'prop_' + name;
  m.castShadow = name !== 'berry' && name !== 'peg';
  return m;
}
