// cutscene.js — Intro-filmpje: "Snuf en de Reuzenvogel"
// Snuf en zijn vrienden kletsen op de open plek; een reusachtige magische vogel
// plukt Pip mee en vliegt weg naar de Reuzenboom. Snuf moet erachteraan!
//
// export async function playIntro(ctx)
// ctx = { scene, camera, level, createCharacter, sfx, say, letterbox, isSkipped, sparkles }
//
// Alle tijd in dit filmpje loopt op "filmtijd" (opgetelde dt, geklemd op 0.05 s),
// zodat haperende frames de tijdlijn niet laten springen.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
// het vogelmodel (2 MB) wordt pas geladen als het filmpje begint, zodat de app sneller start
let BIRD_GLB_B64 = null, BIRD_JOINTS = null;

// ---------------------------------------------------------------------------
// Kleine helpers
// ---------------------------------------------------------------------------
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeInOut = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const easeInOutCubic = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeOut = (x) => { x = clamp01(x); return 1 - (1 - x) * (1 - x); };
const easeIn = (x) => { x = clamp01(x); return x * x; };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
function angleDamp(a, b, k, dt) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);
const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);
function wrapPi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
// Gedempte veer (massa-veer-demper) op een getal: s = { x, v }.
// Vaste sub-stappen (≤ 1/120 s) → stabiel en framerate-onafhankelijk, ook bij grote dt.
function spring(s, target, omega, zeta, dt) {
  const n = Math.min(16, Math.max(1, Math.ceil(dt * 120)));
  const h = dt / n, k = omega * omega, c = 2 * zeta * omega;
  for (let i = 0; i < n; i++) {
    s.v += (-k * (s.x - target) - c * s.v) * h;
    s.x += s.v * h;
  }
  return s.x;
}
const S = (x = 0) => ({ x, v: 0 });
// idem voor een Vector3 (p, v) richting doel
function springVec(p, v, target, omega, zeta, dt) {
  const n = Math.min(16, Math.max(1, Math.ceil(dt * 120)));
  const h = dt / n, k = omega * omega, c = 2 * zeta * omega;
  for (let i = 0; i < n; i++) {
    v.x += (-k * (p.x - target.x) - c * v.x) * h;
    v.y += (-k * (p.y - target.y) - c * v.y) * h;
    v.z += (-k * (p.z - target.z) - c * v.z) * h;
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
  }
}

// Vliegroute: centripetale Catmull-Rom-spline, geparametriseerd op booglengte.
// speeds (m/s per controlepunt) → snelheid varieert vloeiend langs de route (versnellen in de duik,
// afremmen voor de grijp); zonder speeds zet de cutscene zelf .v (vrije vlucht).
// events: [{ s: meters, fn }] — afgevuurd zodra de vogel dat punt passeert.
// Voorbij het einde vliegt de vogel rechtdoor verder (nooit stilstaan of springen).
class FlightPath {
  constructor(points, speeds = null, events = []) {
    const pts = [points[0]];
    for (let i = 1; i < points.length; i++) if (points[i].distanceToSquared(pts[pts.length - 1]) > 1e-4) pts.push(points[i]);
    if (pts.length < 2) pts.push(pts[0].clone().add(new THREE.Vector3(0, 0, 0.1)));
    let chord = 0;
    for (let i = 1; i < pts.length; i++) chord += pts[i].distanceTo(pts[i - 1]);
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.curve.arcLengthDivisions = Math.min(6000, Math.max(200, Math.ceil(chord * 6)));
    this.L = this.curve.getLength();
    this.n = pts.length;
    const lens = this.curve.getLengths(), div = this.curve.arcLengthDivisions;
    this.sPts = pts.map((_, i) => lens[Math.round((i / (this.n - 1)) * div)]);
    this.keys = speeds ? this.sPts.map((s, i) => [s, speeds[Math.min(i, speeds.length - 1)]]) : null;
    this.s = 0;
    this.v = speeds ? speeds[0] : 0;
    this.events = events.slice().sort((a, b) => a.s - b.s);
    this.end = this.curve.getPointAt(1);
    this.endTan = this.curve.getTangentAt(1);
    this.tan = this.curve.getTangentAt(0);
  }
  sAt(i) { return this.sPts[Math.max(0, Math.min(this.n - 1, i))]; }
  get u() { return this.s / this.L; }
  speedAt(s) {
    const k = this.keys;
    if (s <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (s <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * sstep(k[i - 1][0], k[i][0], s);
    }
    return k[k.length - 1][1];
  }
  duration() {
    if (!this.keys) return this.L / Math.max(0.5, this.v);
    let t = 0;
    const N = 400, ds = this.L / N;
    for (let i = 0; i < N; i++) t += ds / Math.max(0.2, this.speedAt((i + 0.5) * ds));
    return t;
  }
  step(dt, out) {
    if (this.keys) {   // midpoint-integratie van de snelheid langs de boog
      const v0 = this.speedAt(this.s);
      this.v = Math.max(0.05, this.speedAt(this.s + v0 * dt * 0.5));
    }
    this.s += this.v * dt;
    const u = this.s / this.L;
    if (u <= 1) {
      this.curve.getPointAt(u, out);
      this.curve.getTangentAt(u, this.tan);
    } else {
      out.copy(this.end).addScaledVector(this.endTan, this.s - this.L);
      this.tan.copy(this.endTan);
    }
    while (this.events.length && this.events[0].s <= this.s) this.events.shift().fn();
    return out;
  }
}

const SKIP = Symbol('skip');

// zachte gloed-stip als CanvasTexture (voor sprites en vuurvliegjes)
function makeGlow(color = '255,255,255') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, `rgba(${color},1)`);
  grd.addColorStop(0.25, `rgba(${color},0.75)`);
  grd.addColorStop(0.6, `rgba(${color},0.18)`);
  grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// De Reuzenvogel — een vuur-feniks (model: js/bird_model.js, gebouwd door build_bird.py)
// Rig in code: scharnier-groepen op de gewrichten (BIRD_JOINTS), procedurele animatie,
// gloeiende vonken/vlammen als één Points-object, warm oranje licht.
// ---------------------------------------------------------------------------
let _birdGeoPromise = null;
function loadBirdGeos() {
  if (_birdGeoPromise) return _birdGeoPromise;
  _birdGeoPromise = import('./bird_model.js').then(mod => { BIRD_GLB_B64 = mod.BIRD_GLB_B64; BIRD_JOINTS = mod.BIRD_JOINTS; }).then(() => new Promise((resolve, reject) => {
    const bin = atob(BIRD_GLB_B64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
      const geos = new Map();
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry; // bewust niet clonen: we bezitten deze geometrie
        g.applyMatrix4(o.matrixWorld);
        g.computeBoundingSphere();
        geos.set(o.name, g);
        o.material?.dispose?.();
      });
      resolve(geos);
    }, (e) => { _birdGeoPromise = null; reject(e); });
  }));
  return _birdGeoPromise;
}

// zachte puntjes (vlammen + vonken): per punt kleur, grootte, alpha
function makeFirePoints(max) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uH: { value: 800 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uH;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv; gl_PointSize = min(size * projectionMatrix[1][1] * uH * 0.5 / max(-mv.z, 0.1), 256.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q) * 2.0; if (d > 1.0) discard;
        float a = pow(1.0 - d, 1.8); vec3 c = vC * a + vec3(1.0, 0.9, 0.7) * pow(1.0 - d, 6.0) * 0.6;
        gl_FragColor = vec4(c * vA, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  const v2 = new THREE.Vector2();
  pts.onBeforeRender = (r) => { r.getDrawingBufferSize(v2); mat.uniforms.uH.value = v2.y; };
  return { pts, geo, mat, pos, col, size, alpha, max };
}

// silhouet-schaduw van een vogel met gespreide vleugels (canvas)
function makeBirdShadowTex() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.filter = 'blur(5px)';
  g.fillStyle = 'rgba(0,0,0,1)';
  g.translate(128, 64);
  // kop wijst naar +x op het canvas
  g.beginPath(); g.ellipse(0, 0, 38, 14, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(44, 0, 12, 8, 0, 0, Math.PI * 2); g.fill();
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(14, 0); g.quadraticCurveTo(24, s * 30, 6, s * 58);
    g.lineTo(-6, s * 62); g.quadraticCurveTo(-14, s * 34, -22, s * 8); g.closePath(); g.fill();
  }
  g.beginPath(); g.moveTo(-34, -6); g.lineTo(-118, -22); g.lineTo(-104, 0); g.lineTo(-118, 22); g.lineTo(-34, 6); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  return t;
}

// gedeelde shader-aanpassing: per-vertex gloed (_glow), iriserende rand, vlam-flikkering,
// buigende handpennen (BIRD_HAND) en golvende staartpluimen (BIRD_TAIL).
function makeBirdMaterial(kind, uni, wristX = 2.78) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 });
  if (kind === 'hand') m.defines = { BIRD_HAND: 1 };
  if (kind === 'tail') m.defines = { BIRD_TAIL: 1 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uni.uTime; sh.uniforms.uGlow = uni.uGlow; sh.uniforms.uBend = uni.uBend; sh.uniforms.uWave = uni.uWave;
    sh.vertexShader = 'attribute float _glow;\nvarying float vGlow;\nuniform float uTime;\nuniform float uBend;\nuniform vec2 uWave;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = _glow;
        #ifdef BIRD_HAND
          float bx = max(abs(position.x) - ${wristX.toFixed(3)}, 0.0);
          transformed.y += uBend * bx * bx + sin(uTime * 9.0 + bx * 3.0) * 0.012 * bx;
        #endif
        #ifdef BIRD_TAIL
          float dz = max(-1.4 - position.z, 0.0);
          float ph = dz * 1.5 - uTime * uWave.y + position.x * 2.5;
          transformed.y += uWave.x * dz * 0.16 * sin(ph);
          transformed.x += uWave.x * dz * 0.07 * sin(ph * 0.7 + 1.3);
        #endif`);
    sh.fragmentShader = 'varying float vGlow;\nuniform float uTime;\nuniform float uGlow;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(abs(dot(vd, normal)), 0.0, 1.0), 2.4);
          float fl = 0.82 + 0.18 * sin(uTime * 11.0 + vViewPosition.x * 2.3 + vViewPosition.y * 1.7);
          totalEmissiveRadiance += diffuseColor.rgb * vGlow * uGlow * fl * 1.6;
          vec3 iri = mix(vec3(0.05, 0.8, 0.95), vec3(0.35, 0.3, 1.0), 0.5 + 0.5 * sin(fr * 7.0 + uTime * 0.7));
          totalEmissiveRadiance += fr * (0.26 * iri * (1.0 - clamp(vGlow * 2.0, 0.0, 1.0)) + 0.5 * vec3(1.0, 0.55, 0.15) * clamp(vGlow, 0.0, 1.0));
          totalEmissiveRadiance += diffuseColor.rgb * 0.08;
        }`);
  };
  m.customProgramCacheKey = () => 'feniks-' + kind;
  return m;
}

// ---------------------------------------------------------------------------
// Vleugel-poses. Elke pose vult een array (rechter-vleugel-conventie, +x-kant):
//  0..2 schouder (twist x: + = voorrand omlaag, sweep y: + = naar achter, heffing z: + = omhoog)
//  3..5 elleboog, 6..8 pols (zelfde assen, relatief), 9 handpennen-buiging (+ = tips omhoog)
//  10 romp-deining (y), 11 romp-knik (+ = neus omlaag), 12 staart-kanteling (+ = omhoog), 13 staart-waaier
// ---------------------------------------------------------------------------
const POSE_N = 14;
const DOWN = 0.57;   // neerslag duurt 57% van de cyclus: krachtig en trager, opslag sneller
// heffing: +1 bovenaan (begin neerslag) → −1 onderaan → +1; C1-continu op de keerpunten
function strokeE(p) {
  p = frac(p);
  return p < DOWN ? Math.cos(Math.PI * p / DOWN) : -Math.cos(Math.PI * (p - DOWN) / (1 - DOWN));
}
// 'kracht' van de neerslag (0 in de opslag), piek midden in de neerslag
function strokeDown(p) { p = frac(p); return p < DOWN ? Math.sin(Math.PI * p / DOWN) : 0; }
// vouwen in de opslag: begint vlak voor het onderste punt, piek halverwege de opslag,
// pas vroeg in de volgende neerslag weer helemaal gestrekt
function strokeFold(p) {
  const u = frac(p - (DOWN - 0.06)) / (1 - DOWN + 0.14);
  if (u >= 1) return 0;
  const s = Math.sin(Math.PI * u);
  return s * s;
}
// Klapvlucht. Faseverschuiving schouder → elleboog → pols → handpennen (de tip sleept na).
function poseFlap(o, ph, a) {
  const E0 = strokeE(ph), E1 = strokeE(ph - 0.05), E2 = strokeE(ph - 0.1);
  const Dn = strokeDown(ph), F1 = strokeFold(ph - 0.03), F2 = strokeFold(ph - 0.08);
  o[0] = (0.1 * Dn - 0.08 * F1) * a;
  o[1] = (-0.1 * Dn + 0.2 * F1) * a;
  o[2] = 0.16 + 0.62 * a * E0;
  o[3] = 0.05 * Dn * a;
  o[4] = -0.42 * F1 * a;
  o[5] = 0.22 * a * E1 + 0.12 * F1 * a;
  o[6] = (0.05 * Dn - 0.32 * F2) * a;
  o[7] = 0.04 + 0.72 * F2 * a;
  o[8] = 0.06 + 0.3 * a * E2 - 0.16 * F2 * a;
  o[9] = a * (0.12 * strokeDown(ph - 0.14) - 0.07 * strokeFold(ph - 0.12));
  o[10] = -0.15 * a * strokeE(ph - 0.12);   // romp stijgt in de neerslag, zakt in de opslag
  o[11] = 0.035 * a * strokeE(ph - 0.2);
  o[12] = 0.06 * a * strokeE(ph - 0.3);
  o[13] = 0.15;
}
// Zweefvlucht: vleugels gestrekt met lichte V, kleine stuur-correcties; binnenste vleugel in de bocht iets ingetrokken
function poseGlide(o, t, s, bank) {
  const n1 = Math.sin(t * 1.1 + s * 0.7) * 0.5 + Math.sin(t * 2.7 + s * 2.1) * 0.3 + Math.sin(t * 4.3 + s) * 0.2;
  const inner = Math.max(0, -s * bank);
  o[0] = 0.03 + 0.02 * n1;
  o[1] = 0.05 + 0.015 * n1;
  o[2] = 0.12 + 0.03 * n1;
  o[3] = 0;
  o[4] = -0.08 - 0.2 * inner;
  o[5] = 0.02;
  o[6] = -0.04;
  o[7] = 0.12 + 0.35 * inner + 0.03 * n1;
  o[8] = 0.07 + 0.03 * Math.sin(t * 1.9 + s * 1.3);
  o[9] = 0.05 + 0.015 * Math.sin(t * 3.1 + s);
  o[10] = 0.04 * Math.sin(t * 0.9);
  o[11] = 0;
  o[12] = -0.03;
  o[13] = 0.08;
}
// Duik (stoot): vleugels half ingevouwen en naar achter geveegd, staart dicht
function poseDive(o, t, s) {
  const n = Math.sin(t * 5.3 + s * 1.7) * 0.02;
  o[0] = 0.05; o[1] = 0.36 + n; o[2] = 0.24;
  o[3] = 0; o[4] = -0.55; o[5] = 0.04;
  o[6] = -0.05; o[7] = 0.86 + n; o[8] = -0.04;
  o[9] = 0.03; o[10] = 0; o[11] = 0; o[12] = 0.02; o[13] = -0.35;
}
// Remmen / bidden: vleugels hoog en naar voren, steile invalshoek, grote rem-slagen, staart gewaaierd omlaag
function poseBrake(o, ph, a) {
  const E0 = strokeE(ph), E1 = strokeE(ph - 0.05), E2 = strokeE(ph - 0.1);
  const Dn = strokeDown(ph), F1 = strokeFold(ph - 0.03), F2 = strokeFold(ph - 0.08);
  o[0] = -0.28 + (0.16 * Dn - 0.1 * F1) * a;
  o[1] = -0.46 + (-0.2 * Dn + 0.4 * F1) * a;
  o[2] = 0.5 + 0.46 * a * E0;
  o[3] = 0;
  o[4] = 0.05 - 0.35 * F1 * a;
  o[5] = 0.1 + 0.22 * a * E1 + 0.1 * F1 * a;
  o[6] = -0.12 - 0.25 * F2 * a;
  o[7] = -0.1 * Dn * a + 0.55 * F2 * a;
  o[8] = 0.12 + 0.26 * a * E2 - 0.12 * F2 * a;
  o[9] = 0.06 + a * (0.12 * strokeDown(ph - 0.14) - 0.05 * strokeFold(ph - 0.12));
  o[10] = -0.2 * a * strokeE(ph - 0.12);
  o[11] = 0.05 * a * strokeE(ph - 0.2);
  o[12] = -0.42 + 0.06 * a * strokeE(ph - 0.3);
  o[13] = 1.0;
}
function addW(P, Q, w) { for (let i = 0; i < POSE_N; i++) P[i] += Q[i] * w; }

export async function createPhoenix(track) {
  const geos = await loadBirdGeos();
  const J = BIRD_JOINTS;
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const uni = {
    uTime: { value: 0 }, uGlow: { value: 1 }, uBend: { value: 0 }, uWave: { value: new THREE.Vector2(1, 4) },
  };
  const mats = { main: makeBirdMaterial('main', uni), hand: makeBirdMaterial('hand', uni, J.wrist[0]), tail: makeBirdMaterial('tail', uni) };

  const root = new THREE.Group();
  root.name = 'reuzenvogel';
  const body = new THREE.Group();
  root.add(body);
  const meshes = {};
  // maak een mesh onder een scharnier; geometrie staat in model-ruimte, scharnier op 'joint'
  function part(name, parent, joint, mat = mats.main) {
    const g = geos.get(name);
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.position.set(-joint.x, -joint.y, -joint.z);
    m.frustumCulled = false;
    parent.add(m);
    meshes[name] = m;
    return m;
  }
  function pivot(parent, parentJoint, joint) {
    const p = new THREE.Group();
    p.position.subVectors(joint, parentJoint);
    parent.add(p);
    return p;
  }
  const O = new THREE.Vector3();
  part('body', body, O);
  // kop + nek, kaak, kuif
  const jNeck = v3(J.neck), jJaw = v3(J.jaw), jCrest = v3(J.crest);
  const neck = pivot(body, O, jNeck);
  part('head', neck, jNeck);
  const jaw = pivot(neck, jNeck, jJaw);
  part('jaw', jaw, jJaw);
  const crest = pivot(neck, jNeck, jCrest);
  part('crest', crest, jCrest);
  let crestTip = new THREE.Vector3(0, 1, -1.6);
  {
    const g = geos.get('crest');
    if (g) { g.computeBoundingBox(); const bb = g.boundingBox; crestTip = new THREE.Vector3(0, bb.max.y, bb.min.z).sub(jCrest); }
  }
  root.rotation.order = 'YXZ';   // koers, dan stampen, dan rollen (overhellen)
  // vleugels
  const wings = [];
  for (const s of [1, -1]) {
    const side = s > 0 ? 'R' : 'L';
    const mx = (a) => new THREE.Vector3(a[0] * s, a[1], a[2]);
    const jS = mx(J.shoulder), jE = mx(J.elbow), jW = mx(J.wrist);
    const shoulder = pivot(body, O, jS);
    part(`wing_${side}_upper`, shoulder, jS);
    const elbow = pivot(shoulder, jS, jE);
    part(`wing_${side}_fore`, elbow, jE);
    const wrist = pivot(elbow, jE, jW);
    part(`wing_${side}_hand`, wrist, jW, mats.hand);
    // eerst twist om de eigen spanwijdte-as, dan sweep, dan heffing om de lengte-as van de romp
    shoulder.rotation.order = elbow.rotation.order = wrist.rotation.order = 'ZYX';
    wings.push({ s, shoulder, elbow, wrist });
  }
  // staart
  const jTail = v3(J.tail);
  const tailP = pivot(body, O, jTail);
  part('tail_fan', tailP, jTail, mats.tail);
  const plumes = [];
  for (let i = 0; i < 12; i++) {
    const g = geos.get('tail_' + i);
    if (!g) break;
    const p = new THREE.Group();
    tailP.add(p);
    part('tail_' + i, p, jTail, mats.tail);
    // punt van de pluim (verste punt naar achter), relatief aan het staartgewricht
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const tip = new THREE.Vector3((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.min.z).sub(jTail);
    plumes.push({ p, tip, k: 0 });
  }
  plumes.forEach((pl, i) => { pl.k = plumes.length > 1 ? (i / (plumes.length - 1)) * 2 - 1 : 0; });
  // poten + tenen
  const legs = [];
  for (const s of [1, -1]) {
    const side = s > 0 ? 'R' : 'L';
    const jH = new THREE.Vector3(J.hip[0] * s, J.hip[1], J.hip[2]);
    const jA = new THREE.Vector3(J.ankle[0] * s, J.ankle[1], J.ankle[2]);
    const hip = pivot(body, O, jH);
    part('leg_' + side, hip, jH);
    const ankle = pivot(hip, jH, jA);
    const toes = [];
    const yaws = [-0.45 * s, 0, 0.45 * s, Math.PI];
    for (let k = 0; k < 4; k++) {
      const tp = new THREE.Group();
      ankle.add(tp);
      part(`toe_${side}_${k}`, tp, jA);
      const d = new THREE.Vector3(Math.sin(yaws[k]), 0, Math.cos(yaws[k]));
      toes.push({ p: tp, axis: new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(), back: k === 3 });
    }
    legs.push({ s, hip, ankle, toes });
  }
  // grijppunt tussen de klauwen (wordt elke frame bijgewerkt)
  const grab = new THREE.Object3D();
  grab.position.set(0, -1.45, 0.15);
  body.add(grab);
  // warm vuurlicht dat de open plek verlicht
  // (los in de scène: hangt onder de vogel maar blijft boven de grond, zodat de open plek oplicht
  //  zonder hete vlekken op de vogel zelf; st.groundY zet de cutscene)
  const light = new THREE.PointLight(0xff8a3a, 40, 28, 1.5);
  if (track) track(light);

  // vlam-ankers: gloeiende punten op veerpunten (model-ruimte vertices met hoge gloed)
  const anchors = [];
  const pickAnchors = (name, n, minGlow, size, colA, colB) => {
    const m = meshes[name]; if (!m) return;
    const g = m.geometry, gp = g.getAttribute('position'), gg = g.getAttribute('_glow');
    if (!gg) return;
    const cand = [];
    for (let i = 0; i < gp.count; i++) if (gg.getX(i) >= minGlow) cand.push(i);
    for (let k = 0; k < n && cand.length; k++) {
      const i = cand[Math.floor((k + 0.5) / n * cand.length)];
      anchors.push({ m, p: new THREE.Vector3(gp.getX(i), gp.getY(i), gp.getZ(i)), size: size * (0.7 + Math.random() * 0.6),
        ph: Math.random() * 10, c: new THREE.Color(Math.random() < 0.5 ? colA : colB) });
    }
  };
  for (const side of ['R', 'L']) {
    pickAnchors(`wing_${side}_hand`, 20, 0.85, 0.75, 0xff7a1a, 0xffc040);
    pickAnchors(`wing_${side}_fore`, 16, 0.8, 0.7, 0xff5a10, 0xffb030);
    pickAnchors(`wing_${side}_upper`, 6, 0.75, 0.6, 0xff5a10, 0xffa030);
  }
  for (let i = 0; i < plumes.length; i++) pickAnchors('tail_' + i, 5, 0.9, 0.8, 0xff6a10, 0xffd060);
  pickAnchors('crest', 6, 0.85, 0.35, 0xffc040, 0xffe080);
  const NA = anchors.length;
  const NE = 140; // vonken
  const fire = makeFirePoints(NA + NE);
  if (track) track(fire.pts);
  const embers = [];
  for (let i = 0; i < NE; i++) embers.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, s: 0.1, c: new THREE.Color() });
  let emberIdx = 0, emberAcc = 0;
  const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();
  const cEmberA = new THREE.Color(0xffb040), cEmberB = new THREE.Color(0xff4a10), cEmberC = new THREE.Color(0xfff0a0);
  function spawnEmber(pos, vel, life, size, col) {
    const e = embers[emberIdx]; emberIdx = (emberIdx + 1) % NE;
    e.p.copy(pos); e.v.copy(vel); e.life = e.max = life; e.s = size; e.c.copy(col);
  }

  // ---------------------------------------------------------------------------
  // Animatie-toestand. De cutscene stuurt met setPose()/beats()/cry()/impact() en st.legsT,
  // st.clawsT, st.carrying, st.look; zet root-positie/rotatie, en leest st.noseUp terug.
  // ---------------------------------------------------------------------------
  const st = {
    t: 0, phase: 0, freq: 1.0, freqT: 1.0, amp: S(0.8), ampT: 0.8,
    w: { flap: S(1), glide: S(0), brake: S(0), dive: S(0) },
    wT: { flap: 1, glide: 0, brake: 0, dive: 0 },
    blend: 3.5, burst: 0, burstSave: null,
    heave: S(0), heaveT: 0, impact: S(0),
    legs: S(0), legsT: 0, claws: S(-0.75), clawsT: 0, carrying: false,
    jaw: S(0), jawT: 0, cryClock: -1, cryDur: 1.2, cryT: 0, cryHold: S(0),
    look: null, bank: 0, yawRate: 0, noseUp: 0, spread: S(0.15),
    freezePhase: null, airspeed: null,
    emberRate: 30, fireGlow: 1,
  };
  st.groundY = -1e9;
  const prevWorld = new THREE.Vector3();
  let velSm = new THREE.Vector3();

  // vloeiend wisselen tussen poses (gewichten veren naar hun doel, nooit een sprong)
  function setPose(t, o = {}) {
    for (const k in st.wT) st.wT[k] = t[k] || 0;
    if (o.freq !== undefined) st.freqT = o.freq;
    if (o.amp !== undefined) st.ampT = o.amp;
    if (o.blend !== undefined) st.blend = o.blend;
    if (o.heave !== undefined) st.heaveT = o.heave;
    st.burst = 0; st.burstSave = null;
    if (o.instant) {
      for (const k in st.w) { st.w[k].x = st.wT[k]; st.w[k].v = 0; }
      st.freq = st.freqT; st.amp.x = st.ampT; st.amp.v = 0;
    }
  }
  // een paar vleugelslagen tijdens het zweven, daarna vanzelf terug naar de vorige mix
  function beats(n = 2, o = {}) {
    if (st.burst > 0) return;
    st.burstSave = { ...st.wT };
    for (const k in st.wT) st.wT[k] = k === 'flap' ? 1 : 0;
    if (o.freq !== undefined) st.freqT = o.freq;
    if (o.amp !== undefined) st.ampT = o.amp;
    st.burst = n;
  }
  // kreet: anticipatie (kop terug) → snavel open + kop naar voren + kuif op + vleugels mantelen
  function cry(dur = 1.2) { st.cryClock = 0; st.cryDur = dur; }
  // klap op de romp (gewicht van Pip bij het grijpen)
  function impact(v = -1.5) { st.impact.v += v; }

  const P = new Float32Array(POSE_N), Q = new Float32Array(POSE_N), PB = new Float32Array(POSE_N);
  const qPar = new THREE.Quaternion(), qRoot = new THREE.Quaternion(), qHead = new THREE.Quaternion();
  const qT = new THREE.Quaternion(), qL = new THREE.Quaternion(), qJ = new THREE.Quaternion();
  const eL = new THREE.Euler(0, 0, 0, 'YXZ'), eB = new THREE.Euler(0, 0, 0, 'XYZ');
  const mB = new THREE.Matrix4();
  const vF = new THREE.Vector3(), vU = new THREE.Vector3(), vX = new THREE.Vector3(), vY = new THREE.Vector3();
  const WUP = new THREE.Vector3(0, 1, 0);
  const vel = new THREE.Vector3(), velPrev = new THREE.Vector3(), lastPos = new THREE.Vector3();
  let headInit = false, hasPrev = false;
  const jA = new THREE.Vector3(), jB = new THREE.Vector3(), jC = new THREE.Vector3(), jD = new THREE.Vector3();
  const neckBase = jNeck.clone();

  // veer-'jiggle' voor kuif en staartpluimen: een massapunt volgt de punt van het onderdeel;
  // de achterstand wordt omgezet in een kleine draaiing (sleept na bij versnellen/bochten).
  function makeJiggle(obj, tip, omega, zeta) {
    return { obj, tip, omega, zeta, p: new THREE.Vector3(), v: new THREE.Vector3(), init: false, qBase: new THREE.Quaternion() };
  }
  function jiggle(j, dt, maxA = 0.4) {
    const o = j.obj;
    o.quaternion.copy(j.qBase);
    o.updateWorldMatrix(true, false);
    jA.copy(j.tip).applyMatrix4(o.matrixWorld);                 // ankerpunt (wereld)
    if (!j.init || dt <= 0) { j.p.copy(jA); j.v.set(0, 0, 0); j.init = true; return; }
    springVec(j.p, j.v, jA, j.omega, j.zeta, dt);
    // verschil anker → massa en arm (scharnier → anker), beide in de ouder-ruimte
    jB.copy(j.p); o.parent.worldToLocal(jB);
    jC.copy(jA); o.parent.worldToLocal(jC);
    jB.sub(jC);
    jC.sub(o.position);
    jD.crossVectors(jC, jB).divideScalar(Math.max(jC.lengthSq(), 1e-4));   // kleine rotatievector
    const ang = Math.min(jD.length(), maxA);
    if (ang > 1e-5) { qJ.setFromAxisAngle(jD.normalize(), ang); o.quaternion.premultiply(qJ); }
  }
  const crestJ = makeJiggle(crest, crestTip, 9, 0.28);
  const plumeJ = plumes.map((pl) => makeJiggle(pl.p, pl.tip, 4.2 + 2.2 * Math.abs(pl.k), 0.22));

  function update(dt) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    st.t += dt;
    uni.uTime.value = st.t;
    root.updateMatrixWorld();
    // eigen snelheid in de wereld (voor luchtstroom-afhankelijke secundaire beweging)
    tmpV.setFromMatrixPosition(root.matrixWorld);
    if (hasPrev && dt > 1e-4) {
      tmpW.subVectors(tmpV, lastPos).divideScalar(dt);
      velPrev.copy(vel);
      vel.lerp(tmpW, 1 - Math.exp(-10 * dt));
    }
    hasPrev = true;
    lastPos.copy(tmpV);
    const airspeed = st.airspeed ?? vel.length();
    const fast = clamp01(airspeed / 12);
    // luchtstroom t.o.v. de romp: invalshoek (neus boven de vliegbaan) en slip opzij
    root.getWorldQuaternion(qRoot);
    vX.copy(vel).applyQuaternion(qL.copy(qRoot).invert());
    const flow = clamp01((airspeed - 1) / 5);
    const aoa = vX.z > 0.3 ? clampN(Math.atan2(-vX.y, vX.z), -0.6, 0.9) * flow : 0;
    const slip = vX.z > 0.3 ? clampN(Math.atan2(vX.x, vX.z), -0.5, 0.5) * flow : 0;
    const noseUpW = Math.asin(clampN(vY.set(0, 0, 1).applyQuaternion(qRoot).y, -1, 1));   // neus-hoek in de wereld

    // --- mix-gewichten, slagfrequentie, amplitude (allemaal geveerd) ---
    let sum = 0;
    for (const k in st.w) {
      spring(st.w[k], st.wT[k], st.blend, 1, dt);
      if (st.w[k].x < 0) st.w[k].x = 0;
      sum += st.w[k].x;
    }
    if (sum < 1e-3) { st.w.glide.x = 1; sum = 1; }
    const wf = st.w.flap.x / sum, wg = st.w.glide.x / sum, wb = st.w.brake.x / sum, wd = st.w.dive.x / sum;
    st.freq = damp(st.freq, st.freqT, 2.5, dt);
    const amp = spring(st.amp, st.ampT, 3, 1, dt);
    const prevPh = st.phase;
    st.phase = frac(st.phase + st.freq * dt);
    if (st.freezePhase !== null) st.phase = frac(st.freezePhase);
    if (st.burst > 0 && st.phase < prevPh && st.freezePhase === null) {
      if (--st.burst === 0 && st.burstSave) { Object.assign(st.wT, st.burstSave); st.burstSave = null; }
    }
    const ph = st.phase;

    // --- kreet-envelop ---
    let pull = 0, open = 0, mantle = 0, flare = 0;
    if (st.cryClock >= 0) {
      const c = (st.cryClock += dt), d = st.cryDur;
      pull = sstep(0, 0.26, c) * (1 - sstep(0.26, 0.4, c));
      open = sstep(0.24, 0.36, c) * (1 - sstep(d - 0.25, d, c));
      mantle = sstep(0.05, 0.45, c) * (1 - sstep(d - 0.1, d + 0.5, c));
      flare = sstep(0.18, 0.42, c) * (1 - sstep(d, d + 0.7, c));
      if (c > d + 0.8) st.cryClock = -1;
    }
    const hold = spring(st.cryHold, st.cryT, 10, 1, dt);   // aanhoudende kreet (preview)
    open = Math.max(open, hold); flare = Math.max(flare, hold); mantle = Math.max(mantle, hold * 0.7);

    // --- vleugels: gemengde pose per kant ---
    for (const wing of wings) {
      const s = wing.s;
      P.fill(0);
      if (wf > 1e-3) { poseFlap(Q, ph, amp); addW(P, Q, wf); }
      if (wg > 1e-3) { poseGlide(Q, st.t, s, st.bank); addW(P, Q, wg); }
      if (wb > 1e-3) { poseBrake(Q, ph, amp); addW(P, Q, wb); }
      if (wd > 1e-3) { poseDive(Q, st.t, s); addW(P, Q, wd); }
      // mantelen (kreet): schouders op en naar voren, hand gebogen omlaag
      P[1] -= 0.14 * mantle; P[2] += 0.24 * mantle; P[4] -= 0.1 * mantle; P[5] += 0.1 * mantle;
      P[7] += 0.06 * mantle; P[8] -= 0.22 * mantle; P[9] -= 0.02 * mantle;
      wing.shoulder.rotation.set(P[0], s * P[1], s * P[2]);
      wing.elbow.rotation.set(P[3], s * P[4], s * P[5]);
      wing.wrist.rotation.set(P[6], s * P[7], s * P[8]);
      if (s > 0) PB.set(P);
    }
    uni.uBend.value = PB[9];

    // --- romp: deining met de slag (+ extra bij zware start), klap bij het grijpen ---
    const heave = spring(st.heave, st.heaveT, 3, 1, dt);
    const imp = spring(st.impact, 0, 7, 0.35, dt);
    body.position.y = PB[10] * (1 + heave * 1.2) + imp;
    body.rotation.x = PB[11] * (1 + heave) - 0.06 * pull + 0.04 * open;
    st.noseUp = 0.5 * wb + 0.18 * heave - 0.05 * wd;

    // --- nek/kop: gestabiliseerd in de wereld (kop blijft rustiger dan de romp), volgt een doel ---
    neck.position.set(neckBase.x, neckBase.y - body.position.y * 0.55 + 0.05 * pull - 0.06 * open,
      neckBase.z - 0.14 * pull + 0.16 * open);
    body.updateMatrixWorld();
    body.getWorldQuaternion(qPar);
    root.getWorldQuaternion(qRoot);
    if (st.look) {
      neck.getWorldPosition(vU);
      vF.set(0, 0.6, 0.9).applyQuaternion(qPar).add(vU);   // ~ ooghoogte
      vF.subVectors(st.look, vF);
      if (vF.lengthSq() < 1e-6) vF.set(0, 0, 1).applyQuaternion(qRoot);
      vF.normalize();
    } else {
      vF.set(0, 0, 1).applyQuaternion(qRoot);
      vF.y *= 0.5;                                    // kop vlakker dan de romp in duik/klim
      vF.normalize().applyAxisAngle(WUP, clampN(st.yawRate * 0.3, -0.35, 0.35));   // kijkt de bocht in
    }
    vU.set(0, 1, 0).applyQuaternion(qRoot).lerp(WUP, 0.7).normalize();   // kop rolt maar half mee
    vX.crossVectors(vU, vF);
    if (vX.lengthSq() < 1e-6) vX.set(1, 0, 0);
    vX.normalize();
    vY.crossVectors(vF, vX);
    mB.makeBasis(vX, vY, vF);
    qT.setFromRotationMatrix(mB);
    if (!headInit) { qHead.copy(qT); headInit = true; } else qHead.slerp(qT, 1 - Math.exp(-(st.look ? 5 : 7) * dt));
    qL.copy(qPar).invert().multiply(qHead);
    eL.setFromQuaternion(qL, 'YXZ');
    eL.x = clampN(eL.x, -0.6, 0.65); eL.y = clampN(eL.y, -1.05, 1.05); eL.z = clampN(eL.z, -0.45, 0.45);
    qL.setFromEuler(eL);
    qHead.copy(qPar).multiply(qL);                   // houd de opgeslagen kop binnen de grenzen
    eL.x = eL.x + (Math.min(eL.x, 0.12) - eL.x) * 0.75 * Math.max(open, pull);   // schreeuwen: kop omhoog uit de kijkrichting
    eL.x += -0.34 * pull + 0.1 * open + 0.03 * Math.sin(st.t * 31) * open;
    eL.y += 0.025 * Math.sin(st.t * 23) * open;
    neck.quaternion.setFromEuler(eL);
    // snavel
    jaw.rotation.x = Math.max(0, spring(st.jaw, Math.max(open * 0.62, st.jawT * 0.6), 24, 0.5, dt)) + 0.04 * Math.sin(st.t * 38) * open;
    // kuif: zet op bij de kreet, ligt plat in snelle vlucht, veert na
    crest.scale.setScalar(1 + 0.14 * flare);
    eB.set(0.32 * flare - 0.1 * fast + 0.25 * aoa * (1 - flare) + 0.04 * Math.sin(st.t * 2.3), 0, 0);
    crestJ.qBase.setFromEuler(eB);
    jiggle(crestJ, dt, 0.35);

    // --- staart: kantelen met de slag, waaieren bij remmen/bochten, draaien om te sturen ---
    const spreadT = PB[13] + Math.abs(st.bank) * 0.5 + heave * 0.35;
    const spread = spring(st.spread, spreadT, 4, 0.9, dt);
    tailP.rotation.set(PB[12] - 0.1 * (1 - fast) * wg + 0.25 * aoa * (1 - wb), clampN(-st.yawRate * 0.22, -0.3, 0.3), clampN(-st.bank * 0.35, -0.3, 0.3));
    for (let i = 0; i < plumes.length; i++) {
      const pl = plumes[i];
      // pluimen waaien mee met de luchtstroom (volgen de vliegbaan, niet de romp)
      eB.set(-0.16 * (1 - fast) + 0.7 * aoa * (1 - wb) + (0.42 + Math.max(0, noseUpW)) * wb + 0.3 * heave + 0.03 * amp * wf * strokeE(ph - 0.35 - Math.abs(pl.k) * 0.1),
        -pl.k * spread * 0.5 + 0.6 * slip, 0);
      plumeJ[i].qBase.setFromEuler(eB);
      jiggle(plumeJ[i], dt, 0.45);
    }
    uni.uWave.value.set(0.35 + 0.5 * fast + 0.3 * wb, 3 + 3 * fast);

    // --- poten: ingetrokken in de vlucht, naar voren met open klauwen voor de grijp, dicht bij contact ---
    const Lg = spring(st.legs, st.legsT, 6, 0.7, dt);
    const toeT = st.clawsT > 0.5 ? 0.5 : st.carrying ? -1.05 : Lg > 0.3 ? -0.55 : -0.8;
    const toeA = spring(st.claws, toeT, st.carrying ? 26 : 14, 0.45, dt);
    for (const l of legs) {
      l.hip.rotation.set(1.25 * (1 - Lg) - 0.8 * Lg + 0.04 * Math.sin(st.t * 2.1 + l.s) * Lg, 0, l.s * 0.07 * Lg);
      l.ankle.rotation.x = -0.6 * (1 - Lg) + Lg * (0.05 + 0.3 * clamp01(-toeA));
      for (const t of l.toes) t.p.quaternion.setFromAxisAngle(t.axis, toeA - (1 - Lg) * 0.25);
    }
    // grijppunt: midden tussen de enkels
    body.updateMatrixWorld(true);
    tmpV.set(0, -0.32, 0.05); legs[0].ankle.localToWorld(tmpV);
    tmpW.set(0, -0.32, 0.05); legs[1].ankle.localToWorld(tmpW);
    tmpV.add(tmpW).multiplyScalar(0.5);
    body.worldToLocal(tmpV);
    grab.position.copy(tmpV);
    grab.rotation.x = -body.rotation.x;
    uni.uGlow.value = st.fireGlow * (1 + flare * 0.5);
    light.intensity = (34 + Math.sin(st.t * 13) * 5 + Math.sin(st.t * 7.3) * 4 + open * 20) * st.fireGlow * (root.visible ? 1 : 0);
    root.updateMatrixWorld();
    light.position.setFromMatrixPosition(root.matrixWorld);
    light.position.y = Math.max(light.position.y - 3.2 * root.scale.y, st.groundY + 1.3);

    // vlammen + vonken
    root.updateMatrixWorld();
    if (st.t > 0.05) {
      tmpV.setFromMatrixPosition(root.matrixWorld);
      velSm.lerp(tmpW.subVectors(tmpV, prevWorld).divideScalar(Math.max(dt, 1e-3)), 1 - Math.exp(-8 * dt));
    }
    prevWorld.setFromMatrixPosition(root.matrixWorld);
    const FP = fire.pos, Cc = fire.col, FS = fire.size, FA = fire.alpha;
    for (let i = 0; i < NA; i++) {
      const a = anchors[i];
      tmpV.copy(a.p).applyMatrix4(a.m.matrixWorld);
      const fl = 0.75 + 0.25 * Math.sin(st.t * 17 + a.ph) + 0.15 * Math.sin(st.t * 31 + a.ph * 2);
      FP[i * 3] = tmpV.x; FP[i * 3 + 1] = tmpV.y + 0.12 * fl; FP[i * 3 + 2] = tmpV.z;
      Cc[i * 3] = a.c.r; Cc[i * 3 + 1] = a.c.g; Cc[i * 3 + 2] = a.c.b;
      FS[i] = a.size * fl * st.fireGlow * (root.visible ? 1 : 0) * root.scale.x;
      FA[i] = 0.42 * st.fireGlow;
    }
    // nieuwe vonken uit willekeurige ankers
    emberAcc += dt * st.emberRate * (root.visible ? 1 : 0);
    while (emberAcc >= 1 && NA > 0) {
      emberAcc -= 1;
      const a = anchors[Math.floor(Math.random() * NA)];
      tmpV.copy(a.p).applyMatrix4(a.m.matrixWorld);
      tmpW.set((Math.random() - 0.5) * 1.2 + velSm.x * 0.12, 0.6 + Math.random() * 1.2 + velSm.y * 0.1, (Math.random() - 0.5) * 1.2 + velSm.z * 0.12);
      const r = Math.random();
      spawnEmber(tmpV, tmpW, 0.8 + Math.random() * 1.4, 0.08 + Math.random() * 0.14, r < 0.33 ? cEmberA : r < 0.8 ? cEmberB : cEmberC);
    }
    for (let i = 0; i < NE; i++) {
      const e = embers[i], j = NA + i;
      if (e.life > 0) {
        e.life -= dt;
        e.v.y += dt * 0.6; e.v.multiplyScalar(1 - dt * 0.8);
        e.v.x += Math.sin(st.t * 3 + i) * dt * 0.8;
        e.p.addScaledVector(e.v, dt);
      }
      const k = Math.max(0, e.life / e.max);
      FP[j * 3] = e.p.x; FP[j * 3 + 1] = e.p.y; FP[j * 3 + 2] = e.p.z;
      Cc[j * 3] = e.c.r; Cc[j * 3 + 1] = e.c.g * (0.5 + 0.5 * k); Cc[j * 3 + 2] = e.c.b * k;
      FS[j] = e.s * (0.4 + 0.6 * k); FA[j] = k > 0 ? Math.min(1, k * 2.5) * (0.7 + 0.3 * Math.sin(st.t * 23 + i)) : 0;
    }
    fire.geo.attributes.position.needsUpdate = true;
    fire.geo.attributes.color.needsUpdate = true;
    fire.geo.attributes.size.needsUpdate = true;
    fire.geo.attributes.alpha.needsUpdate = true;
  }
  // een burst vonken (kreet, grijpen, verdwijnen)
  function burst(n = 40, power = 3) {
    root.updateMatrixWorld();
    for (let i = 0; i < n; i++) {
      const a = anchors[Math.floor(Math.random() * NA)];
      tmpV.copy(a.p).applyMatrix4(a.m.matrixWorld);
      tmpW.set(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(power * (0.5 + Math.random()));
      spawnEmber(tmpV, tmpW, 1 + Math.random() * 1.5, 0.12 + Math.random() * 0.2, Math.random() < 0.5 ? cEmberA : cEmberC);
    }
  }
  const headPos = (out) => { neck.updateWorldMatrix(true, false); return out.set(0, 0.6, 0.85).applyMatrix4(neck.matrixWorld); };

  function dispose() {
    root.removeFromParent();
    fire.pts.removeFromParent();
    light.removeFromParent();
    light.dispose?.();
    for (const m of Object.values(mats)) m.dispose();
    fire.geo.dispose(); fire.mat.dispose();
    // gedeelde GLB-geometrie blijft in de cache (de vogel kan opnieuw gemaakt worden)
  }

  if (track) track(root);
  return { root, body, neck, grab, st, update, dispose, burst, headPos, meshes, light, setPose, beats, cry, impact };
}

// ---------------------------------------------------------------------------
// playIntro
// ---------------------------------------------------------------------------
export async function playIntro(ctx) {
  const { scene, camera, level } = ctx;
  const sfx = (n) => { try { ctx.sfx?.(n); } catch (e) { /* geluid mag nooit crashen */ } };
  const sparkle = (pos, n, cols) => { try { ctx.sparkles?.burst?.(pos, n, cols); } catch (e) { /* */ } };
  const letterbox = (on) => { try { ctx.letterbox?.(on); } catch (e) { /* */ } };

  const spot = level?.introSpot || { position: new THREE.Vector3(), yaw: 0 };
  const P0 = spot.position.clone();
  const gy = (x, z) => {
    const h = level?.groundHeight ? level.groundHeight(x, z) : null;
    return (h === null || h === undefined || !isFinite(h)) ? P0.y : h;
  };
  P0.y = gy(P0.x, P0.z);
  // hulpfunctie: punt relatief aan de open plek
  const at = (x, y, z, out = new THREE.Vector3()) => out.set(P0.x + x, P0.y + y, P0.z + z);

  const created = [];   // objecten in de scène die we straks weghalen
  const track = (o) => { scene.add(o); created.push(o); return o; };

  const oldFov = camera.fov;

  // --- vuurvliegjes waar de camera doorheen zakt ---
  const ffCount = 90;
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = new Float32Array(ffCount * 3);
  const ffBase = new Float32Array(ffCount * 3);
  const ffCol = new Float32Array(ffCount * 3);
  const cA = new THREE.Color(0xfff3a0), cB = new THREE.Color(0xc8ff7a), cC = new THREE.Color(0x5fd8ff);
  for (let i = 0; i < ffCount; i++) {
    const r = 2 + Math.random() * 12, a = Math.random() * Math.PI * 2;
    ffBase[i * 3] = P0.x + Math.cos(a) * r;
    ffBase[i * 3 + 1] = P0.y + 0.6 + Math.random() * 13;
    ffBase[i * 3 + 2] = P0.z + 4 + Math.sin(a) * r;
    const c = i % 5 === 0 ? cC : (i % 2 ? cA : cB);
    ffCol[i * 3] = c.r; ffCol[i * 3 + 1] = c.g; ffCol[i * 3 + 2] = c.b;
  }
  ffPos.set(ffBase);
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('color', new THREE.BufferAttribute(ffCol, 3));
  const ffTex = makeGlow('255,255,255');
  const ffMat = new THREE.PointsMaterial({
    size: 0.35, map: ffTex, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const fireflies = track(new THREE.Points(ffGeo, ffMat));
  fireflies.frustumCulled = false;

  // --- zacht licht op de groep zodat gezichtjes goed zichtbaar zijn ---
  const keyLight = track(new THREE.PointLight(0x9fe8ff, 9, 9, 2));
  keyLight.position.copy(at(0.5, 3.2, 2.5));

  // --- de vogelschaduw op de grond ---
  const shadowTex = makeBirdShadowTex();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0, depthWrite: false, color: 0x000000 });
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  const shadow = track(new THREE.Mesh(shadowGeo, shadowMat));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(20, 10, 1);
  shadow.renderOrder = 2;

  // --- maan + vuurportaal aan de hemel (voor de onthulling van de feniks) ---
  const moonTex = makeGlow('255,246,225');
  const moonMat = new THREE.SpriteMaterial({ map: moonTex, color: 0xfff4e0, transparent: true, opacity: 0.95, depthWrite: false, fog: false });
  const moon = track(new THREE.Sprite(moonMat));
  moon.position.copy(at(-10, 34, -78));
  moon.scale.setScalar(26);
  const portalTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); g.translate(128, 128);
    const grd = g.createRadialGradient(0, 0, 10, 0, 0, 128);
    grd.addColorStop(0, 'rgba(255,240,180,0.9)'); grd.addColorStop(0.35, 'rgba(255,140,40,0.55)');
    grd.addColorStop(0.7, 'rgba(200,40,20,0.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(-128, -128, 256, 256);
    g.lineCap = 'round';
    for (let arm = 0; arm < 5; arm++) {           // vurige spiraalarmen
      for (let i = 0; i < 60; i++) {
        const t = i / 60, a = arm * Math.PI * 2 / 5 + t * 4.2, r = 14 + t * 108;
        g.strokeStyle = `rgba(255,${200 - t * 150},${90 - t * 80},${(1 - t) * 0.8})`;
        g.lineWidth = 10 * (1 - t) + 2;
        g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, g.lineWidth * 0.5, 0, Math.PI * 2); g.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const portalMat = new THREE.SpriteMaterial({ map: portalTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const portal = track(new THREE.Sprite(portalMat));
  const portalPos = at(-6, 15, -32);
  portal.position.copy(portalPos);
  portal.scale.setScalar(0.01);
  const portalSt = { open: 0, openT: 0 };

  // --- personages ---
  const defs = [
    { key: 'Snuf', opts: { name: 'Snuf' }, x: 0, z: 1.55 },
    { key: 'Pip', opts: { name: 'Pip', hoodie: 0xf08a1c, scarf: 0x2f7fd6, hair: 0x3f8cff }, x: 0.15, z: -1.5 },
    { key: 'Mo', opts: { name: 'Mo', hoodie: 0x7a4cff, scarf: 0xffcd1e, hair: 0xffb020 }, x: -1.55, z: 0.05 },
    { key: 'Lien', opts: { name: 'Lien', hoodie: 0x2f7fd6, scarf: 0xff6ad5, hair: 0xff6ad5 }, x: 1.5, z: 0.2 },
  ];
  const actors = {};
  const actorList = [];
  for (const d of defs) {
    let ch = null;
    try { ch = ctx.createCharacter({ scale: 0.6, ...d.opts }); } catch (e) { console.warn('cutscene: createCharacter faalde', e); }
    if (!ch) continue;
    scene.add(ch.root);
    const a = {
      name: d.key, ch,
      pos: at(d.x, 0, d.z), yoff: 0, vy: 0, yaw: 0, yawT: 0,
      lookAt: null, moveTo: null, moveSpeed: 0, carried: false,
      s: { speed: 0, grounded: true, vy: 0, flip: -1, talking: false, hurt: 0, wave: false, carried: false, celebrate: false },
    };
    actors[d.key] = a;
    actorList.push(a);
  }
  // iedereen kijkt naar het midden
  const center = at(0, 0, 0);
  for (const a of actorList) {
    a.yaw = a.yawT = Math.atan2(center.x - a.pos.x, center.z - a.pos.z);
    a.ch.root.position.copy(a.pos);
    a.ch.root.rotation.y = a.yaw;
  }
  const snuf = actors.Snuf, pip = actors.Pip, mo = actors.Mo, lien = actors.Lien;

  // --- de vogel ---
  const bird = await createPhoenix(track);
  bird.root.visible = false;
  let timeScale = 1, timeScaleT = 1;      // slow-motion bij de grijp
  const ffOff = new Float32Array(ffCount * 3);   // wind-verplaatsing van de vuurvliegjes
  const birdPos = bird.root.position;
  const birdPrev = new THREE.Vector3();
  const birdVel = new THREE.Vector3(0, 0, 1);      // geveerde wereld-snelheid
  const birdVelPrev = new THREE.Vector3();
  const birdAcc = new THREE.Vector3();             // geveerde versnelling (→ overhellen, stampen)
  let flight = null;        // FlightPath of { step(dt, out) } (stil hangen boven Pip)
  let flightVT = 12;        // doelsnelheid bij vrije vlucht (cirkelen)
  // oriëntatie als veren: koers, stampen (+ = neus omhoog), overhellen (+ = naar rechts)
  const ori = { yaw: S(0), pitch: S(0), bank: S(0), faceYaw: null };
  let birdLookFn = null;    // werkt bird.st.look elke frame bij (bewegend doel)
  let birdTrailT = 0;
  let soaring = false, soarT = 0;   // cirkelend zweven met af en toe een paar slagen
  // Pip slingert onder de klauwen (slinger-fysica)
  const pipSwing = new THREE.Group();
  pipSwing.name = 'pip-slinger';
  const swing = {
    on: false, len: 0.45, o: new THREE.Vector3(0, -1, 0), ov: new THREE.Vector3(),
    gPrev: new THREE.Vector3(), gVel: new THREE.Vector3(), gVelPrev: new THREE.Vector3(), gAcc: new THREE.Vector3(),
    off: new THREE.Vector3(), offV: new THREE.Vector3(), twist: S(0),
  };
  const DOWNV = new THREE.Vector3(0, -1, 0), ZERO = new THREE.Vector3();
  const qTmp = new THREE.Quaternion();
  // voorwaardelijk wachten (op de vlucht): until(() => flight.u >= 1)
  const conds = [];
  const until = (fn) => new Promise((res) => conds.push({ fn, res }));
  // start een nieuwe route vanaf de huidige plek, in de huidige vliegrichting (geen knik, geen sprong)
  function flyFrom(points, speeds, events, lead = 4) {
    const v = birdVel.length();
    const dir = v > 0.3 ? birdVel.clone().divideScalar(v) : null;
    const pts = [birdPos.clone()];
    if (dir && lead > 0) pts.push(birdPos.clone().addScaledVector(dir, Math.min(lead, Math.max(1, v * 0.4))));
    pts.push(...points);
    if (speeds && speeds[0] === 'v') speeds = [Math.max(v, 0.3), ...speeds.slice(1)];
    if (speeds && dir && lead > 0) speeds = [speeds[0], ...speeds];
    flight = new FlightPath(pts, speeds, events || []);
    flight.base = pts.length - points.length;   // index-verschuiving van de eigen punten
    if (!speeds) flight.v = v;
    return flight;
  }
  // gebeurtenis op ds meter na eigen punt i van de huidige route
  function onPath(path, i, ds, fn) {
    path.events.push({ s: path.sAt(path.base + i) + ds, fn });
    path.events.sort((a, b) => a.s - b.s);
  }

  // --- camera ---
  const cam = {
    pos: new THREE.Vector3(), look: new THREE.Vector3(),
    fromPos: new THREE.Vector3(), fromLook: new THREE.Vector3(),
    toPos: null, toLook: null, t: 0, dur: 1, ease: easeInOut, active: false,
    shake: 0, fov: oldFov, fovT: oldFov,
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const evalTarget = (target, out) => (typeof target === 'function' ? target(out) : out.copy(target));
  function camCut(pos, look) {
    cam.active = false;
    evalTarget(pos, cam.pos);
    evalTarget(look, cam.look);
    cam.toPos = pos; cam.toLook = look; cam.follow = true;
  }
  // beweeg de camera vloeiend; pos/look mogen functies zijn (meebewegen met een doel)
  function camMove(pos, look, dur, ease = easeInOut) {
    cam.fromPos.copy(cam.pos);
    cam.fromLook.copy(cam.look);
    cam.toPos = pos; cam.toLook = look; cam.t = 0; cam.dur = dur; cam.ease = ease; cam.active = true;
  }

  // --- filmtijd en wachten ---
  let T = 0;
  let skipped = false;
  let resolveSkip;
  const skipPromise = new Promise((r) => { resolveSkip = r; });
  const waiters = [];
  const wait = (sec) => new Promise((res) => waiters.push({ at: T + sec, res }));
  async function W(p) { // wacht, maar breek af als er geskipt wordt
    const r = await Promise.race([p, skipPromise.then(() => SKIP)]);
    if (skipped || r === SKIP) throw SKIP;
    return r;
  }
  const sleep = (sec) => W(wait(sec));

  // laat iemand praten: zet talking aan, de rest kijkt naar de spreker
  async function say(a, text, ms, { look = true } = {}) {
    if (a) {
      a.s.talking = true;
      if (look) for (const o of actorList) if (o !== a && !o.carried && o.lookAt !== 'bird') o.lookAt = a;
    }
    sfx('talk');
    let p;
    try { p = Promise.resolve(ctx.say?.(a ? a.name : '', text, ms)); } catch (e) { p = Promise.resolve(); }
    try {
      await W(Promise.all([p, wait(ms / 1000)]));
    } finally {
      if (a) a.s.talking = false;
    }
  }
  function hop(a, v = 5.2) {
    if (!a || !a.s.grounded || a.carried) return;
    a.s.grounded = false;
    a.vy = v;
  }

  // --- per-frame lus ---
  let last = performance.now();
  let running = true;
  let rafId = 0;
  const camShakeOff = new THREE.Vector3();

  function frame(now) {
    if (!running) return;
    rafId = requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.05) dt = 0.05;
    timeScale = damp(timeScale, timeScaleT, 10, dt);
    dt *= timeScale;
    if (ctx.isSkipped?.()) {
      if (!skipped) { skipped = true; resolveSkip(); }
      return;
    }
    T += dt;
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (T >= waiters[i].at) { waiters[i].res(); waiters.splice(i, 1); }
    }

    // vuurvliegjes zweven
    const windOn = bird.root.visible;
    for (let i = 0; i < ffCount; i++) {
      const k = i * 3, ph = i * 1.7;
      if (windOn) {   // wind van de vleugels blaast de vuurvliegjes weg
        const dx = ffPos[k] - birdPos.x, dy = ffPos[k + 1] - birdPos.y, dz = ffPos[k + 2] - birdPos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 64) { const f = dt * 9 / (d2 + 2); ffOff[k] += dx * f; ffOff[k + 1] += dy * f * 0.5 - f; ffOff[k + 2] += dz * f; }
      }
      const dec = 1 - dt * 0.4;
      ffOff[k] *= dec; ffOff[k + 1] *= dec; ffOff[k + 2] *= dec;
      ffPos[k] = ffBase[k] + Math.sin(T * 0.6 + ph) * 0.5 + ffOff[k];
      ffPos[k + 1] = ffBase[k + 1] + Math.sin(T * 0.9 + ph * 1.3) * 0.35 + ffOff[k + 1];
      ffPos[k + 2] = ffBase[k + 2] + Math.cos(T * 0.5 + ph) * 0.5 + ffOff[k + 2];
    }
    // vuurportaal
    portalSt.open = damp(portalSt.open, portalSt.openT, 2.2, dt);
    portalMat.opacity = Math.min(1, portalSt.open * 1.2);
    portalMat.rotation -= dt * (1.2 + portalSt.open);
    portal.scale.setScalar(0.01 + portalSt.open * 13 * (1 + Math.sin(T * 9) * 0.03));
    portal.visible = portalSt.open > 0.01;
    ffGeo.attributes.position.needsUpdate = true;
    ffMat.opacity = 0.7 + Math.sin(T * 3) * 0.2;

    // vogel
    if (bird.root.visible) {
      birdPrev.copy(birdPos);
      if (flight) {
        if (flight.curve && !flight.keys) {
          // vrije vlucht: snelheid veert naar het doel; in een duik sneller, klimmend trager
          flight.v = damp(flight.v, flightVT * (1 - 0.35 * flight.tan.y), 1.1, dt);
        }
        flight.step(dt, birdPos);
      }
      if (dt > 1e-5) {
        tmpA.subVectors(birdPos, birdPrev).divideScalar(dt);
        birdVelPrev.copy(birdVel);
        birdVel.lerp(tmpA, 1 - Math.exp(-14 * dt));
        tmpA.subVectors(birdVel, birdVelPrev).divideScalar(dt);
        birdAcc.lerp(tmpA, 1 - Math.exp(-5 * dt));
      }
      const sp = birdVel.length(), hsp = Math.hypot(birdVel.x, birdVel.z);
      // koers: volgt de vliegrichting; bij (bijna) stilhangen houdt hij koers of draait naar faceYaw
      let yawT = ori.yaw.x;
      if (hsp > 0.25) yawT = Math.atan2(birdVel.x, birdVel.z);
      if (ori.faceYaw !== null) yawT = ori.faceYaw + wrapPi(yawT - ori.faceYaw) * clamp01((hsp - 2.5) / 3);
      yawT = ori.yaw.x + wrapPi(yawT - ori.yaw.x);
      spring(ori.yaw, yawT, 2.2 + 3.5 * clamp01(hsp / 5), 1, dt);
      const fx = Math.sin(ori.yaw.x), fz = Math.cos(ori.yaw.x);
      const aF = birdAcc.x * fx + birdAcc.z * fz;          // versnelling vooruit
      const aR = -birdAcc.x * fz + birdAcc.z * fx;         // naar rechts (bocht)
      // stampen: duiken = neus omlaag, klimmen = neus op, afremmen = optrekken (flare)
      let pitchT = clampN(Math.atan2(birdVel.y, Math.max(hsp, 0.01)) * 0.7, -0.75, 0.6) * clamp01(sp / 5);
      pitchT += bird.st.noseUp + clampN(-aF / 9.8 * 0.45, -0.12, 0.3);
      spring(ori.pitch, pitchT, 4, 0.9, dt);
      // overhellen evenredig met de bocht (zijdelingse versnelling)
      const bankT = clampN(Math.atan(aR / 9.8) * 0.85, -0.7, 0.7) * clamp01(sp / 4);
      spring(ori.bank, bankT, 3.2, 0.85, dt);
      bird.root.rotation.set(-ori.pitch.x, ori.yaw.x, ori.bank.x);
      bird.st.bank = ori.bank.x;
      bird.st.yawRate = ori.yaw.v;
      if (birdLookFn && bird.st.look) birdLookFn(bird.st.look);
      if (soaring) {
        soarT -= dt;
        if (soarT <= 0) { bird.beats(2, { freq: 1.0, amp: 0.6 }); soarT = 4.2 + Math.random() * 1.6; }
      }
      bird.st.groundY = gy(birdPos.x, birdPos.z);
      bird.update(dt);
      // Pip aan de slinger onder de klauwen
      if (swing.on) {
        bird.grab.updateWorldMatrix(true, false);
        bird.grab.getWorldPosition(tmpA);
        if (dt > 1e-5) {
          tmpB.subVectors(tmpA, swing.gPrev).divideScalar(dt);
          swing.gVelPrev.copy(swing.gVel);
          swing.gVel.lerp(tmpB, 1 - Math.exp(-20 * dt));
          tmpB.subVectors(swing.gVel, swing.gVelPrev).divideScalar(dt);
          swing.gAcc.lerp(tmpB, 1 - Math.exp(-12 * dt));
          // effectieve zwaartekracht = g − versnelling van het ophangpunt → evenwichtsrichting
          tmpB.set(-swing.gAcc.x, -9.8 - swing.gAcc.y, -swing.gAcc.z);
          if (tmpB.y > -2) tmpB.y = -2;
          tmpB.normalize().multiplyScalar(swing.len);
          springVec(swing.o, swing.ov, tmpB, Math.sqrt(9.8 / swing.len) * 1.15, 0.16, dt);
          swing.o.setLength(swing.len);
          // begrens de uitslag (Pip zit vast in de klauwen)
          const ang = swing.o.angleTo(DOWNV);
          if (ang > 0.75) {
            tmpC.crossVectors(DOWNV, swing.o).normalize();
            swing.o.copy(DOWNV).applyAxisAngle(tmpC, 0.75).multiplyScalar(swing.len);
            swing.ov.multiplyScalar(0.5);
          }
          springVec(swing.off, swing.offV, ZERO, 13, 0.8, dt);
          spring(swing.twist, clampN(-ori.yaw.v * 0.25, -0.6, 0.6), 4, 0.35, dt);
        }
        swing.gPrev.copy(tmpA);
        bird.grab.getWorldQuaternion(qTmp).invert();
        tmpC.copy(swing.o).normalize().applyQuaternion(qTmp);
        pipSwing.quaternion.setFromUnitVectors(DOWNV, tmpC);
        pipSwing.position.copy(swing.off);
        pip.ch.root.rotation.set(0, swing.twist.x, 0);
      }
      // schaduw
      const g = gy(birdPos.x, birdPos.z);
      const hgt = birdPos.y - g;
      shadow.position.set(birdPos.x, g + 0.06, birdPos.z);
      shadow.rotation.z = ori.yaw.x - Math.PI / 2;
      shadowMat.opacity = THREE.MathUtils.clamp(0.8 - hgt / 26, 0, 0.72);
      const sc = 1 + hgt * 0.025;
      shadow.scale.set(20.6 * sc, 10.3 * sc, 1);
      // glitterspoor uit de staart
      birdTrailT -= dt;
      if (birdTrailT <= 0) {
        birdTrailT = 0.12;
        tmpC.set(0, 0, -4.5).applyMatrix4(bird.root.matrixWorld);
        try { ctx.sparkles?.trail?.(tmpC); } catch (e) { /* */ }
      }
    } else {
      shadowMat.opacity = 0;
      bird.update(dt);   // vonken dwarrelen uit, vlammen/licht staan uit zolang de vogel onzichtbaar is
    }

    // personages
    for (const a of actorList) {
      const s = a.s;
      if (a.carried) {
        s.speed = 0; s.grounded = false; s.vy = 0; s.carried = true;
        a.ch.update(dt, s);
        continue;
      }
      let speed = 0;
      if (a.moveTo) {
        tmpA.subVectors(a.moveTo, a.pos); tmpA.y = 0;
        const d = tmpA.length();
        if (d > 0.05) {
          const step = Math.min(d, a.moveSpeed * dt);
          a.pos.addScaledVector(tmpA, step / d);
          a.yawT = Math.atan2(tmpA.x, tmpA.z);
          speed = a.moveSpeed * (d > 0.3 ? 1 : d / 0.3);
        } else {
          a.moveTo = null;
        }
      } else if (a.lookAt) {
        const tgt = a.lookAt === 'bird' ? birdPos : (a.lookAt.pos || a.lookAt);
        a.yawT = Math.atan2(tgt.x - a.pos.x, tgt.z - a.pos.z);
      }
      s.speed = damp(s.speed, speed, 10, dt);
      a.yaw = angleDamp(a.yaw, a.yawT, a.moveTo ? 12 : 6, dt);
      // springen / vallen
      if (!s.grounded) {
        a.vy -= 20 * dt;
        a.yoff += a.vy * dt;
        if (a.yoff <= 0) { a.yoff = 0; a.vy = 0; s.grounded = true; }
      }
      s.vy = a.vy;
      a.pos.y = gy(a.pos.x, a.pos.z);
      a.ch.root.position.set(a.pos.x, a.pos.y + a.yoff, a.pos.z);
      a.ch.root.rotation.y = a.yaw;
      a.ch.update(dt, s);
    }

    // camera
    if (cam.active) {
      cam.t += dt;
      const k = cam.ease(cam.t / cam.dur);
      evalTarget(cam.toPos, tmpA);
      evalTarget(cam.toLook, tmpB);
      cam.pos.lerpVectors(cam.fromPos, tmpA, k);
      cam.look.lerpVectors(cam.fromLook, tmpB, k);
      if (cam.t >= cam.dur) { cam.active = false; cam.follow = true; }
    } else if (cam.follow && cam.toPos) {
      // na een beweging blijft de camera zacht meeschuiven met bewegende doelen
      evalTarget(cam.toPos, tmpA);
      evalTarget(cam.toLook, tmpB);
      const kf = cam.lock ? 14 : 4, kl = cam.lock ? 16 : 5;   // 'lock': strak meevolgen (close-up van de vliegende vogel)
      cam.pos.x = damp(cam.pos.x, tmpA.x, kf, dt); cam.pos.y = damp(cam.pos.y, tmpA.y, kf, dt); cam.pos.z = damp(cam.pos.z, tmpA.z, kf, dt);
      cam.look.x = damp(cam.look.x, tmpB.x, kl, dt); cam.look.y = damp(cam.look.y, tmpB.y, kl, dt); cam.look.z = damp(cam.look.z, tmpB.z, kl, dt);
    }
    cam.shake = damp(cam.shake, 0, 2.5, dt);
    camShakeOff.set(
      Math.sin(T * 1.3) * 0.04 + Math.sin(T * 37) * cam.shake * 0.12,
      Math.sin(T * 1.7 + 1) * 0.03 + Math.sin(T * 41 + 2) * cam.shake * 0.12,
      0,
    );
    camera.position.copy(cam.pos).add(camShakeOff);
    camera.lookAt(cam.look);
    cam.fov = damp(cam.fov, cam.fovT, 3, dt);
    if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
    for (let i = conds.length - 1; i >= 0; i--) {
      let ok = true;
      try { ok = conds[i].fn(); } catch (e) { ok = true; }
      if (ok) { conds[i].res(); conds.splice(i, 1); }
    }
  }

  // shot-helpers: positie/kijkpunt die meebewegen met personages
  const headOf = (a, h = 0.75) => (out) => out.set(a.pos.x, a.pos.y + a.yoff + h, a.pos.z);
  // over-de-schouder: camera achter 'from', kijkend naar 'to'
  const overShoulder = (from, to, side = 1, back = 1.9, up = 1.2) => (out) => {
    tmpC.subVectors(to.pos, from.pos); tmpC.y = 0; tmpC.normalize();
    // rechts-vector = (z, -x)
    return out.set(
      from.pos.x - tmpC.x * back + tmpC.z * 0.95 * side,
      from.pos.y + up,
      from.pos.z - tmpC.z * back - tmpC.x * 0.95 * side,
    );
  };
  const birdAt = (dy = 0) => (out) => out.set(birdPos.x, birdPos.y + dy, birdPos.z);

  // ---------------------------------------------------------------------
  // HET SCRIPT
  // ---------------------------------------------------------------------
  async function script() {
    letterbox(true);
    cam.fovT = cam.fov = 50;
    camera.fov = 50; camera.updateProjectionMatrix();

    // 1. Openingsshot: van hoog door de vuurvliegjes omlaag naar de open plek
    camCut(at(-3, 15, 20), at(0, 6, 0));
    camMove(at(-2.2, 2.4, 6.4), at(0, 0.7, -0.3), 4.6, easeInOutCubic);
    await sleep(2.6);
    sparkle(at(0, 1.2, 0), 18, [0x3ff0d0, 0xff6ad5, 0xfff3a0]);
    await sleep(1.2);

    // 2. Gekeuvel
    camMove(overShoulder(snuf, pip, 1), headOf(pip, 0.55), 1.0);
    pip.s.wave = true;
    await say(pip, 'Vannacht vind ik het legendarische Sterrenmeer. Echt waar!', 2400);
    pip.s.wave = false;

    camMove(overShoulder(lien, mo, -1), headOf(mo, 0.55), 0.9);
    await say(mo, 'Jij? Jij verdwaalt al in je eigen capuchon, Pip.', 2100);

    // close-up op Snuf (van voren, beetje laag — die NEUS!)
    camMove((o) => o.set(snuf.pos.x + 0.5, snuf.pos.y + 0.8, snuf.pos.z - 2.3), headOf(snuf, 0.6), 0.9);
    snuf.s.celebrate = true;
    hop(snuf, 4);
    await say(snuf, 'Geen paniek. Mijn neus ruikt avontuur!', 2200);
    snuf.s.celebrate = false;

    camMove(overShoulder(mo, lien, 1), headOf(lien, 0.55), 0.9);
    await say(lien, 'Die neus ruikt vooral de pannenkoeken van gisteren, Snuf.', 2300);

    // iedereen lacht: groepsshot
    camMove(at(1.8, 1.9, 4.6), at(0, 0.6, -0.2), 1.2);
    hop(mo, 3.5); hop(lien, 3.2);
    await say(pip, 'Hihi! Wacht... horen jullie dat ook?', 1800);

    // 3. Wind — een vuurportaal aan de hemel — de FENIKS
    sfx('whoosh');
    cam.shake = 0.35;
    for (const a of actorList) a.lookAt = portalPos;
    // lage camera achter de groep, omhoog kijkend naar de maan
    camMove(at(1.2, 0.55, 6.2), at(-4.5, 11, -26), 1.3, easeInOutCubic);
    await sleep(0.5);
    portalSt.openT = 1;
    sparkle(at(0, 1.5, -1), 20, [0xff9a3a, 0xffd060]);
    await sleep(1.3);
    // De feniks schiet met krachtige slagen uit het portaal, vouwt de vleugels half in voor de duik,
    // scheert met gespreide vleugels laag over de open plek en trekt in een hellende klimbocht op
    // naar zijn cirkelvlucht (één doorlopende spline, geen knikken).
    const circC = at(0, 9.5, -1);
    const rPts = [portalPos.clone(), at(-5, 12.6, -23), at(-2.6, 8.4, -11.5), at(0.2, 5.6, 0.2),
      at(4.8, 7.0, 6.6), at(10.0, 8.4, 3.0)];
    const a0 = Math.atan2(rPts[5].z - circC.z, rPts[5].x - circC.x);
    for (let k = 1; k <= 48; k++) {
      const a = a0 - (k * Math.PI) / 4;
      const r = 9.6 + 0.7 * Math.sin(a * 2 + 0.5);
      rPts.push(new THREE.Vector3(circC.x + Math.cos(a) * r,
        circC.y + 0.9 * Math.sin(a + 0.8) - (k < 3 ? (3 - k) * 0.5 : 0), circC.z + Math.sin(a) * r));
    }
    const rv = new FlightPath(rPts, null);
    rv.base = 0;
    flight = rv;
    rv.v = 19; flightVT = 14;
    rv.step(0, birdPos);
    birdPrev.copy(birdPos);
    birdVel.copy(rv.tan).multiplyScalar(rv.v);
    birdAcc.set(0, 0, 0);
    ori.yaw.x = Math.atan2(rv.tan.x, rv.tan.z); ori.yaw.v = 0;
    ori.pitch.x = Math.atan2(rv.tan.y, Math.hypot(rv.tan.x, rv.tan.z)) * 0.8; ori.pitch.v = 0;
    ori.bank.x = 0; ori.bank.v = 0; ori.faceYaw = null;
    bird.root.rotation.set(-ori.pitch.x, ori.yaw.x, 0);
    bird.setPose({ flap: 1 }, { freq: 1.25, amp: 0.95, instant: true });
    bird.st.phase = 0.9;   // eerste slag begint bovenaan
    bird.st.look = null; birdLookFn = null;
    onPath(rv, 1, -2, () => bird.setPose({ dive: 0.65, glide: 0.35 }, { blend: 3 }));
    onPath(rv, 3, -8, () => bird.setPose({ glide: 1 }, { blend: 3 }));
    onPath(rv, 3, 3, () => bird.setPose({ flap: 1 }, { freq: 1.1, amp: 0.85, blend: 3 }));
    onPath(rv, 5, 6, () => { bird.setPose({ glide: 1 }, { blend: 2, freq: 1.0, amp: 0.6 }); flightVT = 9; soaring = true; soarT = 3; });
    bird.root.visible = true;
    bird.burst(60, 5);
    for (const a of actorList) a.lookAt = 'bird';
    camMove(at(0.9, 0.5, 6.0), (o) => o.lerpVectors(at(-3, 9, -20, tmpC), birdPos, 0.75), 2.2, easeInOut);
    await sleep(0.4);
    portalSt.openT = 0;
    await sleep(0.35);
    bird.cry(1.1);
    await sleep(0.25);           // anticipatie: kop naar achter … dan gaat de snavel open
    sfx('birdCry');
    await W(Promise.race([until(() => rv.s > rv.sAt(3) - 4), wait(2.5)]));   // vlak voor de scheervlucht
    sfx('whoosh');
    cam.shake = 0.9;
    hop(mo, 5.5); hop(lien, 5.2); hop(pip, 5.4);
    mo.s.celebrate = lien.s.celebrate = pip.s.celebrate = true;
    await sleep(0.4);
    mo.s.celebrate = lien.s.celebrate = pip.s.celebrate = false;
    await sleep(0.7);

    // cirkelen boven de open plek: zweven, af en toe een paar rustige slagen
    // wijd shot van onder de groep, kijkend naar de vogel
    camMove(at(0.6, 1.2, 6.5), (o) => o.lerpVectors(birdAt(0)(tmpC), at(0, 1, 0, o), 0.35), 1.4);
    await say(lien, 'W-wat is DAT?!', 1300, { look: false });
    await say(mo, 'Een vogel! Een VUURVOGEL!', 1400, { look: false });

    // close-up van de kop: de feniks zweeft langzaam, kijkt naar Pip en krijst
    const pipHead = (o) => o.set(pip.pos.x, pip.pos.y + pip.yoff + pip.ch.height * 0.86, pip.pos.z);
    soaring = false;
    flightVT = 5.5;
    bird.setPose({ glide: 1 }, { blend: 2.5 });
    bird.st.look = pipHead(new THREE.Vector3());
    birdLookFn = pipHead;
    const headCam = (side, fwd, up) => (o) => {
      bird.headPos(o);
      tmpC.set(side, up, fwd).applyQuaternion(bird.root.quaternion);
      return o.add(tmpC);
    };
    camMove(headCam(-2.6, 3.6, 0.2), headCam(0, 0.25, -0.2), 0.9, easeInOutCubic);
    cam.lock = true;
    await sleep(0.8);
    bird.cry(1.3);
    await sleep(0.25);
    sfx('birdCry');
    bird.burst(50, 3);
    cam.shake = 0.7;
    cam.fovT = 42;
    await sleep(1.05);
    cam.fovT = 50;
    await sleep(0.3);
    cam.lock = false;

    // 4. Duikvlucht naar Pip: hellende bocht, duik met half gevouwen vleugels, dan remmen
    //    (vleugels naar voren, staart gewaaierd, poten vooruit, klauwen open) en bidden boven Pip.
    // Spiraal-duik: vanuit de cirkelvlucht krimpt de straal rond Pip terwijl hij daalt; de raaklijn draait
    // geleidelijk van 'rondcirkelen' naar 'recht op Pip af' (geen scherpe knik). De draaihoek wordt zo
    // gekozen dat de eindnadering loodrecht op één van de twee veilige camera-standpunten ligt.
    const pipTop = pipHead(new THREE.Vector3());
    const rel = new THREE.Vector3().subVectors(birdPos, pipTop);
    const r0 = Math.max(6, Math.hypot(rel.x, rel.z));
    const th0 = Math.atan2(rel.z, rel.x);
    const sig = Math.sign(rel.x * birdVel.z - rel.z * birdVel.x) || -1;   // draairichting rond Pip
    const cands = [
      { dir: new THREE.Vector3(-0.72, 0, 0.7).normalize(), cam: at(7.8, 1.3, 6.4) },
      { dir: new THREE.Vector3(0.72, 0, 0.7).normalize(), cam: at(-7.8, 1.3, 6.4) },
    ];
    let best = cands[0], bestSc = -1e9;
    for (const c of cands) {
      const thE = Math.atan2(-c.dir.z, -c.dir.x);
      let Th = sig * (thE - th0);
      Th -= Math.floor(Th / (Math.PI * 2)) * Math.PI * 2;
      if (Th < Math.PI * 0.75) Th += Math.PI * 2;
      c.Th = Th;
      const sc = -Math.abs(Th - Math.PI * 1.15);
      if (sc > bestSc) { bestSc = sc; best = c; }
    }
    const y0 = birdPos.y, NS = 10, spts = [], sspd = ['v'];
    const spU = (u) => (u < 0.2 ? 8 : u < 0.5 ? 11 : u < 0.7 ? 14 : u < 0.8 ? 11 : u < 0.9 ? 6 : 1.0);
    // eindpunt: de klauwen (vóór en onder de romp, neus omhoog) moeten bij Pip's kop uitkomen →
    // romp ~1.4 m terug langs de eindkoers en ~0.35 m hoger (gemeten); eindkoers = raaklijn van de spiraal
    const endDir = best.dir.clone();
    const Hp = new THREE.Vector3();
    for (let pass = 0; pass < 2; pass++) {
      Hp.copy(pipTop).addScaledVector(endDir, -1.4); Hp.y += 0.35;
      spts.length = 0; sspd.length = 1;
      for (let k = 1; k <= NS; k++) {
        const u = k / NS;
        const r = 1.4 + (r0 - 1.4) * Math.pow(1 - u, 1.1);
        const th = th0 + sig * best.Th * (1 - (1 - u) * (1 - u));   // hoek loopt uit: rechte eindnadering
        spts.push(new THREE.Vector3(pipTop.x + Math.cos(th) * r, y0 + (Hp.y - y0) * sstep(0.1, 0.92, u), pipTop.z + Math.sin(th) * r));
        sspd.push(spU(u));
      }
      spts[NS - 1].copy(Hp);
      endDir.subVectors(spts[NS - 1], spts[NS - 2]).setY(0).normalize();
    }
    const sw = flyFrom(spts, sspd, null, 0);
    onPath(sw, 1, 0, () => { bird.setPose({ dive: 1 }, { blend: 3 }); sfx('whoosh'); });
    onPath(sw, 7, -1.0, () => {
      bird.setPose({ brake: 1 }, { freq: 1.15, amp: 1.0, blend: 4.5 });
      bird.st.legsT = 1;
      pip.lookAt = 'bird';
      pip.s.hurt = 0.6;
    });
    onPath(sw, 8, -0.3, () => { bird.st.clawsT = 1; cam.shake = 0.5; });
    // zijaanzicht: vogel, klauwen en Pip goed in beeld
    camMove(best.cam, (o) => o.lerpVectors(birdAt(-0.6)(tmpC), pipHead(o), 0.35), 1.0);
    await W(Promise.race([until(() => sw.u >= 1), wait(sw.duration() + 1)]));
    // bidden: de klauwen zoeken Pip's kop (zachte bijsturing, restsnelheid loopt uit), dan GRIJP
    const hov = {
      t: 0, err: 1, base: birdPos.clone(), corr: new THREE.Vector3(), drift: birdVel.clone(),
      step(dt, out) {
        this.t += dt;
        this.base.addScaledVector(this.drift, dt);
        this.drift.multiplyScalar(Math.exp(-4 * dt));
        bird.grab.getWorldPosition(tmpC);
        pipHead(tmpB).sub(tmpC);
        this.err = tmpB.length();
        this.corr.addScaledVector(tmpB, 1 - Math.exp(-5 * dt));
        return out.copy(this.base).add(this.corr);
      },
    };
    flight = hov;
    ori.faceYaw = Math.atan2(endDir.x, endDir.z);
    timeScaleT = 0.45;   // even slow-motion rond de grijp
    await W(until(() => {
      if (window.__cutsceneDebug && hov.t > 0 && window.__cutsceneDebug.err0 === undefined) window.__cutsceneDebug.err0 = hov.err;
      return (hov.t > 0.2 && hov.err < 0.25) || hov.t > 0.6;
    }));
    if (window.__cutsceneDebug) {
      const g = bird.grab.getWorldPosition(new THREE.Vector3()).sub(birdPos);
      const fy = ori.yaw.x;
      window.__cutsceneDebug.grabErr = hov.err;
      window.__cutsceneDebug.grabOff = [g.x * Math.sin(fy) + g.z * Math.cos(fy), g.y, ori.yaw.x - ori.faceYaw];
    }
    // contact: klauwen klemmen dicht, de romp zakt even door onder het gewicht
    sfx('bird');
    bird.st.clawsT = 0;
    bird.st.carrying = true;
    bird.impact(-1.8);
    pip.carried = true;
    pip.s.carried = true;
    pip.s.hurt = 0;
    pip.s.talking = true;
    {
      // Pip aan de slinger hangen zonder sprong: begin op zijn huidige plek, de veer trekt hem in de klauwen
      const pipWorld = pip.ch.root.getWorldPosition(new THREE.Vector3());
      bird.grab.add(pipSwing);
      pipSwing.position.set(0, 0, 0);
      bird.grab.updateWorldMatrix(true, false);
      bird.grab.getWorldQuaternion(qTmp).invert();
      pipSwing.quaternion.setFromUnitVectors(DOWNV, tmpA.copy(DOWNV).applyQuaternion(qTmp));
      swing.len = Math.max(0.25, pip.ch.height * 0.45);
      swing.o.set(0, -swing.len, 0); swing.ov.set(0, 0, 0);
      bird.grab.getWorldPosition(swing.gPrev);
      swing.gVel.set(0, 0, 0); swing.gVelPrev.set(0, 0, 0); swing.gAcc.set(0, 0, 0);
      pip.ch.root.position.set(0, -pip.ch.height * 0.86, 0.02);
      pipSwing.add(pip.ch.root);
      tmpA.copy(pipWorld); bird.grab.worldToLocal(tmpA);
      tmpB.copy(pip.ch.root.position).applyQuaternion(pipSwing.quaternion);
      swing.off.subVectors(tmpA, tmpB); swing.offV.set(0, 0, 0);
      pipSwing.position.copy(swing.off);
      swing.twist.x = wrapPi(pip.yaw - ori.yaw.x); swing.twist.v = 0;
      pip.ch.root.rotation.set(0, swing.twist.x, 0);
      swing.on = true;
    }
    bird.burst(70, 4);
    sparkle(at(pip.pos.x - P0.x, 1.2, pip.pos.z - P0.z), 40, [0xff6a1a, 0xffc040, 0xfff3a0, 0xff3a10]);
    hop(snuf, 4.5); hop(mo, 5); hop(lien, 5);
    try { ctx.say?.('Pip', 'HEEELP! SNUUUF!', 1800); } catch (e) { /* */ }
    cam.shake = 0.8;
    await sleep(0.3);

    // 5. Zware start: diepe, krachtige slagen; langzaam los van de grond, dan versnellen naar de
    //    Reuzenboom (−Z, hoog de lucht in, langs de maan). Pip slingert mee onder de klauwen.
    ori.faceYaw = null;
    const H0 = birdPos.clone();
    const far = at(-8, 34, -85);
    const aw = new THREE.Vector3().subVectors(far, H0).setY(0).normalize();
    const lv = flyFrom([
      H0.clone().add(new THREE.Vector3(0, 1.3, 0)).addScaledVector(aw, 0.25),
      H0.clone().add(new THREE.Vector3(0, 3.4, 0)).addScaledVector(aw, 1.6),
      H0.clone().add(new THREE.Vector3(0, 6.8, 0)).addScaledVector(aw, 6.5),
      at(-2, 16, -30), far,
    ], [0.6, 2.4, 4.0, 8, 17, 26], null, 0);
    onPath(lv, 0, -0.3, () => bird.setPose({ flap: 1 }, { freq: 1.25, amp: 1.12, heave: 1, blend: 2.5 }));
    onPath(lv, 2, 0, () => bird.setPose({ flap: 1 }, { freq: 1.15, amp: 0.95, heave: 0.35, blend: 3 }));
    onPath(lv, 3, 0, () => { bird.setPose({ flap: 1 }, { freq: 1.02, amp: 0.82, heave: 0, blend: 2 }); bird.st.legsT = 0.4; });
    // eerste slagen nog in de 'bid'-slag (vleugels hoog en naar voren, dicht bij de grond), dan volle slagen
    bird.setPose({ brake: 0.55, flap: 0.45 }, { freq: 1.3, amp: 1.15, blend: 4, heave: 1 });
    bird.st.legsT = 0.55;
    bird.st.look = null; birdLookFn = null;
    timeScaleT = 1;
    cam.shake = 1;
    sfx('whoosh');
    // Snuf rent erachteraan
    snuf.moveTo = at(0, 0, -3.8); snuf.moveSpeed = 4.2; snuf.lookAt = 'bird';
    pip.s.talking = false;
    // camera achter Snuf, meekijkend omhoog naar de vogel
    camMove((o) => o.set(snuf.pos.x + 1.4, snuf.pos.y + 1.0, snuf.pos.z + 4.2),
      (o) => o.lerpVectors(headOf(snuf, 0.8)(tmpC), birdPos, 0.45), 1.2);
    await sleep(1.2);
    bird.cry(1.0);
    await sleep(0.25);
    sfx('birdCry');
    await sleep(0.45);
    mo.moveTo = at(-0.9, 0, -1.6); mo.moveSpeed = 2.5;
    lien.moveTo = at(0.9, 0, -1.4); lien.moveSpeed = 2.5;
    await sleep(1.2);
    snuf.lookAt = 'bird';
    await W(Promise.race([until(() => lv.s > lv.sAt(4) + 10), wait(2.0)]));
    // vogel verdwijnt in een vurige glinstering
    bird.burst(80, 6);
    if (ctx.sparkles?.burst) sparkle(birdPos, 30, [0xff6a1a, 0xffc040, 0xfff3a0]);
    await sleep(0.7);
    bird.root.visible = false;
    pip.ch.root.visible = false;
    mo.lookAt = snuf; lien.lookAt = snuf;
    mo.moveTo = null; lien.moveTo = null;

    // 6. Opdracht: Snuf moet Pip redden
    snuf.lookAt = mo;
    camCut(at(2.4, 1.5, -6.8), (o) => o.set((snuf.pos.x + mo.pos.x) / 2, snuf.pos.y + 0.6, (snuf.pos.z + mo.pos.z) / 2));
    await say(mo, 'Snuf! Je moet Pip redden!', 2000);
    snuf.lookAt = lien;
    await say(lien, 'De vogel vloog naar de Reuzenboom, voorbij het Fluisterwoud!', 2800);
    // held-shot: laag voor Snuf, hij draait naar de verte
    snuf.lookAt = at(0, 0, -40);
    camMove((o) => o.set(snuf.pos.x - 0.5, snuf.pos.y + 0.45, snuf.pos.z - 1.9), headOf(snuf, 0.7), 1.0);
    await sleep(0.4);
    snuf.s.celebrate = true; hop(snuf, 5);
    sparkle(headOf(snuf, 0.9)(new THREE.Vector3()), 24, [0xfff3a0, 0x3ff0d0, 0xff6ad5]);
    await say(snuf, 'Ik kom eraan, Pip!', 2000);
    snuf.s.celebrate = false;
    // camera zwaait omhoog naar de verte
    camMove(at(0, 3.5, 2.5), at(0, 6, -40), 1.5, easeInOutCubic);
    await sleep(1.3);
  }

  rafId = requestAnimationFrame(frame);
  try {
    await script();
  } catch (e) {
    if (e !== SKIP) console.error('cutscene fout:', e);
  }

  // ---------------------------------------------------------------------
  // Opruimen
  // ---------------------------------------------------------------------
  running = false;
  cancelAnimationFrame(rafId);
  for (const w of waiters) w.res();
  waiters.length = 0;
  for (const c of conds) c.res();
  conds.length = 0;
  for (const a of actorList) {
    a.ch.root.removeFromParent();
    try { a.ch.dispose?.(); } catch (e) { /* */ }
  }
  bird.dispose();
  for (const o of created) o.removeFromParent();
  ffGeo.dispose(); ffMat.dispose(); ffTex.dispose();
  shadowGeo.dispose(); shadowMat.dispose(); shadowTex.dispose();
  moonMat.dispose(); moonTex.dispose(); portalMat.dispose(); portalTex.dispose();
  keyLight.dispose?.();
  camera.fov = oldFov;
  camera.updateProjectionMatrix();
  letterbox(false);
}
