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
import { BIRD_GLB_B64, BIRD_JOINTS } from './bird_model.js';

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
// kubische bezier in een vector (geen allocaties)
function bezier(out, p0, p1, p2, p3, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  out.set(
    p0.x * a + p1.x * b + p2.x * c + p3.x * d,
    p0.y * a + p1.y * b + p2.y * c + p3.y * d,
    p0.z * a + p1.z * b + p2.z * c + p3.z * d,
  );
  return out;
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
  _birdGeoPromise = new Promise((resolve, reject) => {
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
  });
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
    wings.push({ s, shoulder, elbow, wrist });
  }
  // staart
  const jTail = v3(J.tail);
  const tailP = pivot(body, O, jTail);
  part('tail_fan', tailP, jTail, mats.tail);
  const plumes = [];
  for (let i = 0; i < 12; i++) {
    if (!geos.get('tail_' + i)) break;
    const p = new THREE.Group();
    tailP.add(p);
    part('tail_' + i, p, jTail, mats.tail);
    plumes.push(p);
  }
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

  const st = {
    phase: 0, flapSpeed: 6, flapAmp: 0.7, flapAmpT: 0.7, flapSpeedT: 6, glide: 0, glideT: 0,
    jawOpen: 0, jawT: 0, clawsOpen: 0, clawsT: 0, t: 0, legsDown: 0, legsDownT: 0,
    cry: 0, cryT: 0, look: null, lookYaw: 0, lookPitch: 0, emberRate: 30, fireGlow: 1, carrying: false,
    tailSpread: 0.3, tailSpreadT: 0.3, bank: 0,
    // voor preview/testen: vaste fase (null = loopt vanzelf)
    freezePhase: null,
  };
  st.groundY = -1e9;
  const prevWorld = new THREE.Vector3();
  let velSm = new THREE.Vector3();

  function update(dt) {
    st.t += dt;
    uni.uTime.value = st.t;
    st.flapAmp = damp(st.flapAmp, st.flapAmpT, 4, dt);
    st.flapSpeed = damp(st.flapSpeed, st.flapSpeedT, 4, dt);
    st.glide = damp(st.glide, st.glideT, 3, dt);
    st.jawOpen = damp(st.jawOpen, Math.max(st.jawT, st.cryT), 14, dt);
    st.cry = damp(st.cry, st.cryT, 8, dt);
    st.clawsOpen = damp(st.clawsOpen, st.clawsT, 10, dt);
    st.legsDown = damp(st.legsDown, st.legsDownT, 4, dt);
    st.tailSpread = damp(st.tailSpread, st.tailSpreadT, 3, dt);
    st.phase += dt * st.flapSpeed;
    if (st.freezePhase !== null) st.phase = st.freezePhase;
    const ph = st.phase;
    const amp = st.flapAmp * (1 - st.glide);
    const c0 = Math.cos(ph), c1 = Math.cos(ph - 0.55), c2 = Math.cos(ph - 1.1);
    const up = Math.max(0, -Math.sin(ph)) * amp;          // opslag: vleugel vouwt iets
    const down = Math.max(0, Math.sin(ph)) * amp;         // neerslag: vleugel gestrekt, pennen buigen op
    const glideD = st.glide * 0.1;
    for (const w of wings) {
      const s = w.s;
      w.shoulder.rotation.set(0.1 * Math.sin(ph) * amp - 0.04, s * (-0.12 * up), s * (0.1 + glideD + amp * 0.95 * c0));
      w.elbow.rotation.set(0.06 * Math.sin(ph - 0.5) * amp, s * (0.32 * up), s * (amp * 0.38 * c1 - 0.02 + st.glide * 0.03));
      w.wrist.rotation.set(-0.08 * up + 0.04 * st.glide, s * (0.55 * up + 0.05), s * (amp * 0.42 * c2 + 0.04 + st.glide * 0.07));
    }
    // handpennen buigen tegen de luchtstroom in (fase-vertraging), bij zweven licht omhoog
    uni.uBend.value = -0.11 * amp * Math.sin(ph - 1.6) + 0.035 * st.glide;
    // romp beweegt mee met de slag
    body.position.y = amp * 0.22 * Math.sin(ph - 0.4);
    body.rotation.x = -amp * 0.05 * Math.cos(ph) - st.legsDown * 0.12 + st.cry * -0.1;
    // kop: stabiliseert tegen de romp in en kijkt naar een doel
    let yawT = Math.sin(st.t * 0.7) * 0.25 + Math.sin(st.t * 1.9) * 0.08, pitchT = Math.sin(st.t * 1.1) * 0.06;
    if (st.look) {
      root.updateMatrixWorld();
      tmpV.copy(st.look);
      neck.parent.worldToLocal(tmpV);
      tmpV.sub(neck.position);
      yawT = THREE.MathUtils.clamp(Math.atan2(tmpV.x, tmpV.z), -0.9, 0.9);
      pitchT = THREE.MathUtils.clamp(-Math.atan2(tmpV.y - 0.6, Math.hypot(tmpV.x, tmpV.z)), -0.5, 0.7);
    }
    st.lookYaw = damp(st.lookYaw, yawT, 5, dt);
    st.lookPitch = damp(st.lookPitch, pitchT, 5, dt);
    neck.rotation.set(st.lookPitch - body.rotation.x * 0.8 - body.position.y * 0.25 - st.cry * 0.42, st.lookYaw, -st.lookYaw * 0.15 + st.bank * 0.3);
    jaw.rotation.x = st.jawOpen * 0.6;
    crest.rotation.set(-0.12 * st.cry + 0.06 * Math.sin(st.t * 3.1) + body.position.y * 0.3, 0, Math.sin(st.t * 2.3) * 0.05);
    crest.scale.setScalar(1 + st.cry * 0.12);
    // staart: waaier + secundaire beweging, pluimen golven via shader
    tailP.rotation.x = -0.05 + amp * 0.07 * Math.sin(ph - 1.2) + st.legsDown * 0.25 - st.glide * 0.05;
    tailP.rotation.y = -st.bank * 0.25;
    for (let i = 0; i < plumes.length; i++) {
      const k = plumes.length > 1 ? (i / (plumes.length - 1)) * 2 - 1 : 0;
      plumes[i].rotation.set(Math.sin(st.t * 2.2 + i * 0.9) * 0.05, k * st.tailSpread * 0.6, k * 0.05);
    }
    uni.uWave.value.set(0.8 + amp * 0.5, 3.5 + st.flapSpeed * 0.3);
    // poten: ingetrokken tijdens vliegen, naar voren/omlaag bij het grijpen
    for (const l of legs) {
      l.hip.rotation.set(1.25 * (1 - st.legsDown) - 0.5 * st.legsDown + Math.sin(st.t * 3 + l.s) * 0.03, 0, l.s * 0.06 * st.legsDown);
      l.ankle.rotation.x = -0.6 * (1 - st.legsDown) + 0.35 * st.legsDown * (1 - st.clawsOpen) ;
      const open = st.clawsOpen, closed = st.carrying ? 1 : 0;
      for (const t of l.toes) {
        const a = open * 0.28 - (1 - open) * (0.7 + 0.5 * closed) + (1 - st.legsDown) * -0.3;
        t.p.quaternion.setFromAxisAngle(t.axis, a);
      }
    }
    // grijppunt: midden tussen de enkels
    tmpV.set(0, -0.32, 0.05); legs[0].ankle.localToWorld(tmpV);
    tmpW.set(0, -0.32, 0.05); legs[1].ankle.localToWorld(tmpW);
    tmpV.add(tmpW).multiplyScalar(0.5);
    body.worldToLocal(tmpV);
    grab.position.copy(tmpV);
    grab.rotation.x = -body.rotation.x;
    // knipperen via kaak-gloed: ogen blijven feller tijdens kreet
    uni.uGlow.value = st.fireGlow * (1 + st.cry * 0.5);
    light.intensity = (34 + Math.sin(st.t * 13) * 5 + Math.sin(st.t * 7.3) * 4 + st.cry * 20) * st.fireGlow * (root.visible ? 1 : 0);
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
    const P = fire.pos, Cc = fire.col, S = fire.size, A = fire.alpha;
    for (let i = 0; i < NA; i++) {
      const a = anchors[i];
      tmpV.copy(a.p).applyMatrix4(a.m.matrixWorld);
      const fl = 0.75 + 0.25 * Math.sin(st.t * 17 + a.ph) + 0.15 * Math.sin(st.t * 31 + a.ph * 2);
      P[i * 3] = tmpV.x; P[i * 3 + 1] = tmpV.y + 0.12 * fl; P[i * 3 + 2] = tmpV.z;
      Cc[i * 3] = a.c.r; Cc[i * 3 + 1] = a.c.g; Cc[i * 3 + 2] = a.c.b;
      S[i] = a.size * fl * st.fireGlow * (root.visible ? 1 : 0) * root.scale.x;
      A[i] = 0.42 * st.fireGlow;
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
      P[j * 3] = e.p.x; P[j * 3 + 1] = e.p.y; P[j * 3 + 2] = e.p.z;
      Cc[j * 3] = e.c.r; Cc[j * 3 + 1] = e.c.g * (0.5 + 0.5 * k); Cc[j * 3 + 2] = e.c.b * k;
      S[j] = e.s * (0.4 + 0.6 * k); A[j] = k > 0 ? Math.min(1, k * 2.5) * (0.7 + 0.3 * Math.sin(st.t * 23 + i)) : 0;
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
  return { root, body, neck, grab, st, update, dispose, burst, headPos, meshes, light };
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
  let circSpeed = 1.45, circAng = 0;      // cirkelvlucht met regelbare snelheid
  let timeScale = 1, timeScaleT = 1;      // slow-motion bij de grijp
  const ffOff = new Float32Array(ffCount * 3);   // wind-verplaatsing van de vuurvliegjes
  const birdPos = bird.root.position;
  const birdPrev = new THREE.Vector3();
  const birdVel = new THREE.Vector3(0, 0, 1);
  const birdLook = new THREE.Vector3();
  let birdRoll = 0;
  let birdPath = null; // { fn(t, out), t, dur, faceFn? }
  let birdTrailT = 0;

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
      if (birdPath) {
        birdPath.t = Math.min(birdPath.t + dt, birdPath.dur);
        birdPath.fn(birdPath.t / birdPath.dur, birdPos, birdPath.t);
      }
      tmpA.subVectors(birdPos, birdPrev);
      if (tmpA.lengthSq() > 1e-6) {
        tmpA.divideScalar(dt);
        // bocht → overhellen
        const turn = birdVel.x * tmpA.z - birdVel.z * tmpA.x;
        const sp = Math.max(0.5, birdVel.length() * tmpA.length());
        birdRoll = damp(birdRoll, THREE.MathUtils.clamp(turn / sp * 1.6, -0.6, 0.6), 3, dt);
        birdVel.lerp(tmpA, 1 - Math.exp(-6 * dt));
      }
      if (birdPath && birdPath.faceFn) {
        birdPath.faceFn(birdLook);
      } else {
        // kijk in de vliegrichting, maar beperk de duik-/klimhoek
        tmpB.copy(birdVel);
        const h = Math.hypot(tmpB.x, tmpB.z);
        tmpB.y = THREE.MathUtils.clamp(tmpB.y, -h * 0.8, h * 0.6);
        if (tmpB.lengthSq() < 1e-4) tmpB.set(0, 0, 1);
        birdLook.copy(birdPos).add(tmpB);
      }
      bird.root.lookAt(birdLook);
      bird.root.rotateZ(-birdRoll);
      bird.st.bank = birdRoll;
      bird.st.groundY = gy(birdPos.x, birdPos.z);
      bird.update(dt);
      // schaduw
      const g = gy(birdPos.x, birdPos.z);
      const hgt = birdPos.y - g;
      shadow.position.set(birdPos.x, g + 0.06, birdPos.z);
      shadow.rotation.z = Math.atan2(birdVel.x, birdVel.z) - Math.PI / 2;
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
    // de feniks schiet uit het portaal, scheert laag over de open plek (schaduw + vuurlicht zwiepen eroverheen)
    bird.root.visible = true;
    bird.st.flapSpeedT = bird.st.flapSpeed = 6.5;
    bird.st.flapAmpT = bird.st.flapAmp = 0.8;
    bird.st.look = null;
    const pA = portalPos.clone(), pB = at(-3.5, 9, -13), pC = at(1.5, 5.2, 2), pD = at(9, 8.5, 6);
    birdPath = { t: 0, dur: 2.6, fn: (k, out) => bezier(out, pA, pB, pC, pD, k) };
    birdPath.fn(0, birdPos);
    birdPrev.copy(birdPos);
    birdVel.subVectors(pB, pA).normalize();
    bird.burst(60, 5);
    for (const a of actorList) a.lookAt = 'bird';
    camMove(at(0.9, 0.5, 6.0), (o) => o.lerpVectors(at(-3, 9, -20, tmpC), birdPos, 0.75), 2.2, easeInOut);
    await sleep(0.4);
    portalSt.openT = 0;
    await sleep(0.6);
    sfx('birdCry');
    bird.st.cryT = 1;
    await sleep(0.5);
    sfx('whoosh');
    cam.shake = 0.9;
    hop(mo, 5.5); hop(lien, 5.2); hop(pip, 5.4);
    mo.s.celebrate = lien.s.celebrate = pip.s.celebrate = true;
    await sleep(0.4);
    bird.st.cryT = 0;
    mo.s.celebrate = lien.s.celebrate = pip.s.celebrate = false;
    await sleep(0.7);

    // cirkelen boven de open plek
    const circC = at(0, 9.5, -1);
    const circR = 9;
    circAng = Math.atan2(birdPos.z - circC.z, birdPos.x - circC.x);
    circSpeed = 1.3;
    const cStart = birdPos.clone();
    birdPath = {
      t: 0, dur: 99,
      fn: (k, out, t) => {
        circAng -= circSpeed * Math.min(0.05, Math.max(0, t - (birdPath._lt || 0)));
        birdPath._lt = t;
        const blend = clamp01(t / 0.8);
        out.set(circC.x + Math.cos(circAng) * circR, circC.y + Math.sin(t * 2) * 0.6, circC.z + Math.sin(circAng) * circR);
        if (blend < 1) out.lerpVectors(cStart, out, easeInOut(blend));
        return out;
      },
    };
    bird.st.flapSpeedT = 4.5; bird.st.flapAmpT = 0.6; bird.st.glideT = 0.55;
    // wijd shot van onder de groep, kijkend naar de vogel
    camMove(at(0.6, 1.2, 6.5), (o) => o.lerpVectors(birdAt(0)(tmpC), at(0, 1, 0, o), 0.35), 1.4);
    await say(lien, 'W-wat is DAT?!', 1300, { look: false });
    await say(mo, 'Een vogel! Een VUURVOGEL!', 1400, { look: false });

    // close-up van de kop: de feniks kijkt naar Pip en krijst
    circSpeed = 0.55;
    bird.st.glideT = 0.85;
    bird.st.look = headOf(pip, 0.5)(new THREE.Vector3());
    const headCam = (side, fwd, up) => (o) => {
      bird.headPos(o);
      tmpC.set(side, up, fwd).applyQuaternion(bird.root.quaternion);
      return o.add(tmpC);
    };
    camMove(headCam(-2.6, 3.6, 0.2), headCam(0, 0.25, -0.2), 0.9, easeInOutCubic);
    cam.lock = true;
    await sleep(1.0);
    sfx('birdCry');
    bird.st.cryT = 1;
    bird.burst(50, 3);
    cam.shake = 0.7;
    cam.fovT = 42;
    await sleep(1.1);
    bird.st.cryT = 0;
    cam.fovT = 50;
    await sleep(0.3);
    cam.lock = false;

    // 4. Duikvlucht naar Pip
    const swStart = birdPos.clone();
    const grabTarget = at(pip.pos.x - P0.x, 2.75, pip.pos.z - P0.z);
    const sw1 = swStart.clone().add(tmpA.set(0, -2, 0));
    const sw2 = grabTarget.clone().add(tmpA.set(0, 2.5, 5));
    birdPath = { t: 0, dur: 1.5, fn: (k, out) => bezier(out, swStart, sw1, sw2, grabTarget, easeInOut(k)) };
    bird.st.glideT = 1; bird.st.flapAmpT = 0.3; bird.st.legsDownT = 1; bird.st.clawsT = 1;
    bird.st.look = headOf(pip, 0.5)(new THREE.Vector3());
    sfx('whoosh');
    // zijaanzicht: vogel, klauwen en Pip goed in beeld
    camMove(at(7.8, 1.3, 6.4), (o) => o.lerpVectors(birdAt(-0.6)(tmpC), headOf(pip, 0.5)(o), 0.35), 1.0);
    await sleep(1.0);
    pip.lookAt = 'bird';
    pip.s.hurt = 0.6;
    await sleep(0.45);
    // fladderend op de plek: GRIJP! (even slow-motion)
    bird.st.glideT = 0; bird.st.flapSpeedT = 9; bird.st.flapAmpT = 0.95;
    const hoverP = grabTarget.clone();
    birdPath = { t: 0, dur: 0.9, fn: (k, out, t) => out.copy(hoverP).add(tmpA.set(0, Math.sin(t * 9) * 0.1 + k * 0.5, 0)),
      faceFn: (out) => out.set(snuf.pos.x, birdPos.y - 1.0, snuf.pos.z) };
    timeScaleT = 0.35;
    cam.shake = 0.6;
    await sleep(0.3);
    sfx('bird');
    bird.st.clawsT = 0;
    bird.st.carrying = true;
    pip.carried = true;
    pip.s.carried = true;
    pip.s.hurt = 0;
    pip.s.talking = true;
    pip.ch.root.position.set(0, -pip.ch.height * 0.86, 0.02);
    pip.ch.root.rotation.set(0, 0, 0);
    bird.grab.add(pip.ch.root);
    bird.burst(70, 4);
    sparkle(at(pip.pos.x - P0.x, 1.2, pip.pos.z - P0.z), 40, [0xff6a1a, 0xffc040, 0xfff3a0, 0xff3a10]);
    hop(snuf, 4.5); hop(mo, 5); hop(lien, 5);
    try { ctx.say?.('Pip', 'HEEELP! SNUUUF!', 1800); } catch (e) { /* */ }
    await sleep(0.35);
    timeScaleT = 1;
    cam.shake = 1;
    await sleep(0.2);

    // 5. Wegvliegen naar de Reuzenboom (−Z, hoog de lucht in, langs de maan)
    const lv0 = birdPos.clone();
    const lv1 = lv0.clone().add(tmpA.set(0, 6.5, -6));
    const lv2 = at(-2, 16, -30);
    const lv3 = at(-8, 34, -85);
    birdPath = { t: 0, dur: 5.2, fn: (k, out) => bezier(out, lv0, lv1, lv2, lv3, easeIn(k) * 0.65 + k * 0.35) };
    bird.st.flapSpeedT = 6.5; bird.st.flapAmpT = 0.9; bird.st.legsDownT = 0.45; bird.st.look = null;
    sfx('whoosh');
    // Snuf rent erachteraan
    snuf.moveTo = at(0, 0, -3.8); snuf.moveSpeed = 4.2; snuf.lookAt = 'bird';
    pip.s.talking = false;
    // camera achter Snuf, meekijkend omhoog naar de vogel
    camMove((o) => o.set(snuf.pos.x + 1.4, snuf.pos.y + 1.0, snuf.pos.z + 4.2),
      (o) => o.lerpVectors(headOf(snuf, 0.8)(tmpC), birdPos, 0.45), 1.2);
    await sleep(0.9);
    sfx('birdCry');
    bird.st.cryT = 1;
    await sleep(0.7);
    bird.st.cryT = 0;
    mo.moveTo = at(-0.9, 0, -1.6); mo.moveSpeed = 2.5;
    lien.moveTo = at(0.9, 0, -1.4); lien.moveSpeed = 2.5;
    await sleep(1.2);
    snuf.lookAt = 'bird';
    await sleep(0.6);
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
