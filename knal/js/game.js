// game.js — speelregie: koppelt de pure simulatie (physics.js) aan beeld, geluid, camera en invoer.
// Eén vaste simulatiestap met interpolatie; de echte tijd wordt altijd ingehaald (ook bij weinig beelden/s). Geen slow-motion; alleen een
// K.O. van de portier zet de wereld heel even stil.
import * as THREE from 'three';
import { createSim, STEP, LAUNCH_Y, PORTIER_X, schotTijd, HELPER_DEF, distanceCoins } from './physics.js';
import { GATES, ZONES, PORTIERS } from './balance.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const KIND = { gewoon: 'drup', dik: 'bolle', snel: 'sliert', vlieger: 'knob', gulle: 'gulle', plak: 'plak', rover: 'rover', helm: 'helm' };

const soort = (e) => e.kind === 'helm' ? 'helm' : e.kind === 'gulle' ? 'goud' : e.kind === 'vlieger' ? 'ballon' + (e.zn || 0) : 'zwam' + (e.zn || 0) + (e.wie | 0);

export function createGame({ scene, camera, world, actors, fx, sfx, ui, meta, onEnd, onLaunch }) {
  const G = {
    phase: 'titel',      // titel | start | vlucht | einde | uitslag
    paused: false, sim: null, seed: 0, timeScale: 1, cam: { x: 6, y: 5, h: 14 }, hero: null, heroKind: '', runs: 0, last: null,
  };
  let wegT = -9, wegN = 0;
  // ---------- krachtmeter: tijdens het trekken schiet de pijl op en neer; loslaten in het goud geeft de hardste knal ----------
  // Hoe verder je bent (meer verslagen portiers), hoe sneller de pijl en hoe smaller het goud. De plek van het goud wisselt elke keer.
  const kr = { aan: false, t: 0, m: 0, c: 0.7, g: 0.05, T: 1, in: false };
  const krNieuw = () => { const n = Math.min(6, meta.state.portier.n); kr.aan = meta.state.rondes >= 1; kr.t = kr.m = 0; kr.g = Math.max(0.04, 0.052 - n * 0.002) * meta.stats().goudBreed; kr.T = Math.max(0.75, 1.05 - n * 0.05) * meta.stats().pijlTraag; kr.c = 0.42 + Math.random() * 0.42; };
  const krVak = () => { const d = Math.abs(kr.m - kr.c); return d <= kr.g ? 'goud' : d <= kr.g * 3.2 ? 'groen' : d <= kr.g * 6 ? 'geel' : 'rood'; };
  const trekkracht = () => pull * (kr.aan ? { goud: 1.2, groen: 1, geel: 0.72, rood: 0.4 }[krVak()] : 1);
  function krStap(dt) {
    const aan = kr.aan && G.phase === 'start' && dragOn && pull > 0.18; if (!aan) { kr.t = kr.m = 0; kr.in = false; if (G.phase === 'start') ui.kracht(null); return; }
    kr.t += dt / kr.T; const q = kr.t % 2; kr.m = q < 1 ? q : 2 - q; const goud = krVak() === 'goud'; if (goud && !kr.in) play('tel', { p: 0.9 }); kr.in = goud; ui.kracht(kr.m, kr.c, kr.g, goud);
  }
  let volg = null, volgOk = false, recOk = false;      // het figuur dat je met afstand vrijspeelt
  let nextSeed = 0, acc = 0, t = 0, hitT = 0, clock = 0, shake = 0, shakeX = 0, shakeY = 0, dragOn = false, dragX = 0, dragY = 0, pull = 0, pullV = 0, ang = 0.66, weakT = 9, endT = 0, ended = false, zone = -1, lastTap = 0, punch = 0, heroRot = 0, dreun = 0, hudT = 0, flyFrom = null, portN = 0, camOff = 0, plakActor = null;
  const view = new Map();      // entiteit-id -> beeldobject
  const pools = {};            // hulpje-soort -> vrije acteurs
  const hud = { speed: 0, max: 1, duiken: 0, maxDuiken: 0, meter: 0, afstand: 0, munten: 0, combo: 0, poortAfstand: 0, hop: 0 };
  const field = actors.createBlubField(scene, { cap: 48 });
  const paddo = actors.createKnalpaddo(); scene.add(paddo.root);
  const portiers = []; let portier = null, schild = null, dek = 1;
  const HOPT = { vx: 0, vy: 0, speed: 0 }, POPT = {}, hero2 = { x: 0, y: 0 }, FH = { x: 0, y: 0, vx: 0, vy: 0 };

  // ---------- sterrenstof in de lucht: één instanced mesh ----------
  const starGeo = (() => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.17 : 0.36; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }); g.translate(0, 0, -0.05); return g; })();
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  starMat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNn = mat3(instanceMatrix) * normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNn;').replace('#include <color_fragment>', 'vec3 nn = normalize(vNn); float l = clamp(dot(nn, normalize(vec3(-0.4,0.7,0.6))) * 0.5 + 0.55, 0.0, 1.0); diffuseColor.rgb = mix(vec3(0.95,0.42,0.12), vec3(1.0,0.90,0.38), l) + pow(l, 14.0) * 0.5;'); };
  const STARS = 80, starMesh = new THREE.InstancedMesh(starGeo, starMat, STARS); starMesh.frustumCulled = false; starMesh.count = 0; starMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(starMesh);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

  // ---------- buit: munten springen uit wat je kapot maakt en vliegen naar je teller ----------
  // ---------- wijzers boven bijzondere figuren (rood = bom) en de sluitende ring bij een uitdaging ----------
  const pijlVorm = (k) => { const h = new THREE.Shape(); h.moveTo(0, -0.62 * k); h.lineTo(0.62 * k, 0.1); h.lineTo(0.26 * k, 0.1); h.lineTo(0.26 * k, 0.62 * k); h.lineTo(-0.26 * k, 0.62 * k); h.lineTo(-0.26 * k, 0.1); h.lineTo(-0.62 * k, 0.1); h.closePath(); return new THREE.ShapeGeometry(h); };
  const WN = 6, wijsR = new THREE.InstancedMesh(pijlVorm(1.42), new THREE.MeshBasicMaterial({ color: 0x1d1240 }), WN), wijs = new THREE.InstancedMesh(pijlVorm(1), new THREE.MeshBasicMaterial({ color: 0xffffff }), WN); let wijsN = 0; const _k = new THREE.Color();
  for (const m of [wijsR, wijs]) { m.frustumCulled = false; m.count = 0; scene.add(m); } for (let i = 0; i < WN; i++) wijs.setColorAt(i, _k.set(0xffffff));
  function wijzer(x, y, rood) { if (wijsN >= WN) return; _q.identity(); _s.setScalar(1.15 + 0.12 * Math.sin(t * 10)); _p.set(x, y + 0.9 + Math.abs(Math.sin(t * 7)) * 0.45, 2); _m.compose(_p, _q, _s); wijs.setMatrixAt(wijsN, _m); wijs.setColorAt(wijsN, _k.set(rood ? 0xff3a3a : 0xffd23a)); _p.z = 1.95; _m.compose(_p, _q, _s); wijsR.setMatrixAt(wijsN++, _m); }
  const ringMat = [0x1d1240, 0xffffff, 0x1d1240, 0xffffff].map((c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true })), ringen = [[0.86, 1.05], [0.90, 1.0], [0.90, 1.05], [0.93, 1.02]].map(([a, b], i) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48), ringMat[i]); m.renderOrder = 21 + i; m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  const touw = [[0.14, 0x1d1240], [0.07, 0xffffff]].map(([d, c], i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(d, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: c })); m.visible = false; m.frustumCulled = false; m.position.z = 0.5 + i * 0.05; scene.add(m); return m; });
  function syncRing(s) {
    const r = G.phase === 'vlucht' ? G.sim.ring() : null, aan = r !== null && r < 0.95, goed = aan && Math.abs(r) < 0.13 * G.sim.stats.oog; for (const m of ringen) m.visible = aan; const spin = s.mode === 'spin' && !!G.ride; for (const m of touw) m.visible = spin;
    if (spin) { const dx = s.px0 - hero2.x, dy = s.py0 - hero2.y - 2; for (const m of touw) { m.position.x = hero2.x; m.position.y = hero2.y + 2; m.scale.y = Math.hypot(dx, dy); m.rotation.z = -Math.atan2(dx, dy); } }
    if (!aan) return; const vast = 2.3, dicht = vast + Math.max(0, r) * 8, hy = hero2.y + 1.1; ringMat[1].color.set(goed ? 0x5dff7a : 0xffd23a); ringMat[3].color.set(goed ? 0x5dff7a : 0xffffff);
    ringen.forEach((m, i) => { m.position.set(hero2.x, hy, 2.5); m.scale.setScalar(i < 2 ? vast * (goed ? 1.08 : 1) : dicht); });
  }
  const coinGeo = (() => {
    const P = [], N = [], C = [], c = new THREE.Color(), plus = (g, hex, z) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position.array, n = g.attributes.normal.array; c.set(hex).convertLinearToSRGB(); c.set(hex); for (let i = 0; i < p.length; i += 3) { P.push(p[i], p[i + 1], p[i + 2] * z); N.push(n[i], n[i + 1], n[i + 2]); C.push(c.r, c.g, c.b); } };
    const cil = (r, d) => new THREE.CylinderGeometry(r, r, d, 18).rotateX(Math.PI / 2);
    plus(cil(0.50, 0.12), 0x1d1240, 1); plus(cil(0.42, 0.18), 0xffc21e, 1); plus(cil(0.33, 0.20), 0xffe262, 1); plus(starGeo.clone().scale(0.72, 0.72, 1), 0xf08a12, 1.25);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
  })();
  const BUIT = 48, coinMesh = new THREE.InstancedMesh(coinGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), BUIT); coinMesh.frustumCulled = false; coinMesh.count = 0; coinMesh.renderOrder = 9; coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(coinMesh);
  const buit = Array.from({ length: BUIT }, () => ({ aan: false })); let buitK = 0, doel = { x: 0.83, y: 0.05 }; const som = { n: 0, x: 0, y: 0, t: -9 };
  function geef(x, y, coins, muur) {       // hooguit 5 munten per rakker, het getal vertelt de rest
    const n = muur ? 1 + (coins > 4) : Math.min(6, Math.max(2, Math.round(coins * 0.8))), vx = G.sim.s.vx;
    for (let i = 0; i < n; i++) { const b = buit[buitK++ % BUIT]; b.aan = true; b.t = -i * 0.018; b.x = x; b.y = Math.max(0.5, y); b.vx = (muur ? -9 - Math.random() * 6 : vx * 0.92 + (i - (n - 1) / 2) * 5.2); b.vy = 17 + Math.random() * 8; b.ph = Math.random() * 6; b.kant = 0.34 + Math.random() * 0.16; }
    if (t - som.t > 0.45) { som.nieuw = true; som.n = 0; som.x = x; som.y = y; } som.n += coins; som.t = t; som.open = true;
  }
  function syncBuit(dt) {
    let n = 0; const c = G.cam, w = c.h * camera.aspect;
    for (const b of buit) {
      if (!b.aan) continue; b.t += dt; if (b.t < 0) continue;
      if (b.t < b.kant) { b.vy -= 52 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y < 0.45) { b.y = 0.45; b.vy *= -0.5; } b.sx = (b.x - c.x) / w; b.sy = (b.y - c.y) / c.h; }
      else { const q = (b.t - b.kant) / 0.34; if (q >= 1) { b.aan = false; if (t - muntT > 0.045) { muntT = t; play('munt'); ui.muntHop(); } continue; } const k = q * q; _p.set(0, 0, 0); b.x = c.x + w * lerp(b.sx, doel.x - 0.5, k); b.y = c.y + c.h * (lerp(b.sy, 0.5 - doel.y, k) + Math.sin(q * Math.PI) * 0.05); }
      _q.setFromAxisAngle(_up, t * 9 + b.ph); _p.set(b.x, b.y, 3); _s.setScalar(b.t < b.kant ? Math.min(1.25, 0.5 + b.t * 9) : lerp(1.25, 0.7, (b.t - b.kant) / 0.34)); _m.compose(_p, _q, _s); coinMesh.setMatrixAt(n++, _m);
    }
    coinMesh.count = n; if (n) coinMesh.instanceMatrix.needsUpdate = true;
    if (som.open) { som.open = false; const nieuw = som.nieuw; som.nieuw = false; ui.plus(clamp((som.x - c.x) / w + 0.5, 0.15, 0.88), clamp(0.5 - (som.y + 2.6 - c.y) / c.h, 0.12, 0.8), som.n, nieuw); }
  }
  let muntT = -9, doelOk = false;

  // ---------- richtlijn ----------
  const DOTS = 14, dotGeo = new THREE.CircleGeometry(0.13, 14), dotMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.95, depthTest: false });
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, DOTS); dots.renderOrder = 20; dots.frustumCulled = false; dots.visible = false; scene.add(dots);

  const KO_T = 1.2; let koT = 9;     // K.O.: kaart van fx.ko, wereld staat zo lang stil

  // ---------- klein gemak ----------
  const play = (n, o) => sfx && sfx.play(n, o);
  const burst = (n, x, y, o) => fx.burst(n, x, y, o);
  const act = (n, o) => G.hero.setAction(n, o);
  const bump = (v) => { shake = Math.min(1.4, shake + v); };
  const seen = {}, hint = (k, str) => { if (G.kaart) return; if ((seen[k] = (seen[k] | 0) + 1) <= 2) ui.tip(str); };     // uitleg hooguit twee keer per sessie
  const pop = (str, kind, maat) => ui.pop(str, kind, maat);
  const tril = (p) => { try { if (meta.state.geluid.effect && navigator.vibrate) navigator.vibrate(p); } catch (e) { /* niet elk toestel kan trillen */ } };

  function setHero(kind) {
    if (G.heroKind === kind && G.hero) return;
    if (G.hero) { scene.remove(G.hero.root); G.hero.dispose(); }
    G.hero = kind === 'pip' ? actors.createPip() : actors.createSnuf(); G.heroKind = kind; scene.add(G.hero.root);
  }
  function setPortier(n) {
    portN = n; const i = n % 3; if (portier) portier.root.visible = false;
    portier = portiers[i] || (portiers[i] = actors.createPortier(i)); if (!portier.root.parent) scene.add(portier.root);
    portier.root.visible = true; portier.root.position.set(PORTIER_X, 0, 0); portier.setAction('idle'); portier.koT = 0; if (!schild) { schild = actors.createHelper('schild'); scene.add(schild.root); }
  }
  function clearView() {
    for (const b of buit) b.aan = false; som.open = false; doelOk = false; for (const [, v] of view) release(v); view.clear(); field.clear();
    if (plakActor) plakActor.root.visible = false;
  }
  function release(v) { if (v.pool) { v.a.root.visible = false; pools[v.pool].push(v.a); } }

  /** nieuwe ronde klaarzetten (Snuf in de Knalpaddo) */
  function start() {
    clearView(); const seed = nextSeed || (Math.random() * 2 ** 31 | 0); if (nextSeed) nextSeed++;
    const p = meta.portier(); G.seed = seed; G.runs++;
    G.sim = createSim({ stats: meta.stats(), seed, gates: GATES.map((g, i) => meta.poortHp(i) / g.hp), portier: { n: p.n, hp: p.hp }, eggChance: meta.state.rondes === 3 ? 1 : meta.state.rondes < 3 ? 0 : 0.3, ronde: meta.state.rondes, eerst: meta.onbekend() }); G.kaart = false; ui.kennis(null); volg = meta.volgende(); volgOk = false; recOk = meta.state.rondes < 3; krNieuw(); ui.kracht(null);
    GATES.forEach((g, i) => setGate(i, meta.poortHp(i) / g.hp));
    setHero(meta.state.figuur); setPortier(p.n); act('klaar'); paddo.setPull(0, ang);
    G.phase = 'start'; G.paused = false; acc = 0; hitT = 0; koT = 9; dreun = 0; shake = 0; pull = pullV = 0; dragOn = false; weakT = 9; endT = 0; ended = false; zone = 0; heroRot = 0; flyFrom = null;
    for (const n of ['regenboog', 'rek', 'vaart']) fx.screen(n, false); ui.tik(null); ui.wand(null); for (const n of TRAILS) fx.trail(n, false);
    G.cam.x = Math.min(G.cam.x, 4); return G;
  }
  // schade aan de Knoestwal tonen; de gang blijft binnen deze sessie op dezelfde hoogte
  const gateY = [2.6, 2.6, 2.6];
  function setGate(i, f) { world.setGate(i, f, gateY[i]); }
  const TRAILS = ['snelheid', 'regenboog', 'vuur', 'rook', 'duik', 'glinster'];
  function title() { start(); G.phase = 'titel'; }

  // ---------- invoer ----------
  const input = {
    down(x, y) {
      if (G.paused) return;
      if (G.phase === 'start') { dragOn = true; document.body.classList.add('sleept'); dragX = x; dragY = y; }
      else if (G.phase === 'vlucht') { lastTap = t; G.sim.tap(); drain(); }
    },
    move(x, y) {
      if (!dragOn || G.phase !== 'start') return;
      const u = Math.min(innerWidth, innerHeight) * 0.42, dx = dragX - x, dy = y - dragY, d = Math.hypot(dx, dy);
      const np = clamp(d / u, 0, 1); if (Math.floor(np * 8) !== Math.floor(pull * 8)) play('rek', { p: np });
      pull = np; if (d > 10) ang = clamp(Math.atan2(dy, Math.max(dx, d * 0.25)), 0.14, 1.15);
      act('gespannen');
    },
    up() {
      if (!dragOn) return; dragOn = false; document.body.classList.remove('sleept');
      if (G.phase !== 'start') return;
      ui.schot(''); if (pull < 0.18) { pull = 0; act('klaar'); return; }
      shoot();
    },
    cancel() { if (dragOn) { dragOn = false; document.body.classList.remove('sleept'); pull = 0; if (G.phase === 'start') act('klaar'); } },
  };
  function shoot() {
    // telt op het moment van aankomst: staat zijn schild dan omhoog, dan ketst Snuf af
    const L = les(); if (L) meta.state.gezien[L] = true; ui.schot('');
    const vak = kr.aan ? krVak() : '', P = trekkracht(), st = meta.startRun(), k = st.kaarten || {}, v = G.sim.stats.launchSpeed * (0.45 + 0.55 * P), crit = portier.straks(schotTijd(v));
    flyFrom = { x: G.hero.root.position.x, y: G.hero.root.position.y, t: 0 };
    G.sim.launch(P, ang, crit, { reserve: k.reservevuur, raket: k.neusraket, voltreffer: k.voltreffer });
    G.phase = 'vlucht'; paddo.release(); dots.visible = false; act('vlieg', { launch: true }); acc = 0;
    ui.kracht(null); if (onLaunch) onLaunch(); drain();
    if (vak === 'goud') { play('voltreffer'); pop('Perfecte knal!', 'super'); burst('ring', flyFrom.x, flyFrom.y + 1, { power: 1.6 }); burst('sterren', flyFrom.x, flyFrom.y + 1, { n: 16, power: 1.3 }); fx.screen('flits', 'goud'); tril([20, 20, 60]); } else if (vak === 'rood') pop('Slappe knal…', 'rood');
  }

  // ---------- gebeurtenissen uit de simulatie ----------
  function drain() { const E = G.sim.events; for (let i = 0; i < E.length; i++) on(E[i]); E.length = 0; }
  // zelfde beloning bij elke uitdaging: goed getimed = PERFECT en een klap extra vaart
  const beloon = (e, geluid) => { if (e.perfect) { play('voltreffer'); pop('Perfect!', 'super'); burst('ring', G.sim.s.x, G.sim.s.y + 1, { power: 1.6 }); tril(40); } else if (geluid) play(geluid); };
  const spat = (e, s) => burst('spetter', e.x, e.y, { color: soort(e), power: e.kind === 'dik' ? 1.35 : 1, vx: s.vx, muur: e.how === 'muur' });
  let kevertip = false; const hitKever = () => { if (G.ride) { G.ride.action = ''; G.ride.setAction('tik'); } };
  function on(e) {
    const simNu = G.sim;
    const s = G.sim.s, v = e.id ? view.get(e.id) : null;
    if (G.onEvent) G.onEvent(e);
    switch (e.type) {
      case 'knal': play('knal'); burst('knal', G.hero.root.position.x, G.hero.root.position.y, { power: 0.6 + e.pull * 0.6 }); bump(0.5); break;
      case 'portier': {
        act('stuiter'); hitT = e.blok ? 0.05 : 0.1; ui.schade(clamp((e.x - G.cam.x) / (G.cam.h * camera.aspect) + 0.5, 0.1, 0.9), clamp(0.5 - (4.6 - G.cam.y) / G.cam.h, 0.12, 0.8), e.dmg, e.blok, e.crit); tril(e.blok ? 15 : 45); ui.portierHp(e.frac, PORTIERS[e.n % 3].naam);
        if (e.blok) { schild.action = ''; schild.setAction('tik'); play('tok'); burst('vonken', e.x - 1.6, 1.7, { n: 9 }); bump(0.4); pop('Geblokt!', 'rood'); break; }
        portier.setAction(e.ko ? 'ko' : 'geraakt'); burst('ring', e.x - 0.6, 1.8, { power: 1.1 });
        if (e.crit) { play('voltreffer'); pop('Voltreffer!', 'super'); burst('voltreffer', e.x, 2, { power: 1.2 }); fx.screen('flits', 'goud'); bump(0.9); }
        else { play('plet', { combo: 1 }); bump(0.45); }
        if (e.ko) {     // het ENIGE moment waarop de wereld stilvalt: effen vlak, groot woord, portier vliegt weg
          hitT = KO_T; koT = 0; play('ko'); tril([30, 30, 120]); ui.ko(PORTIERS[e.n % 3].naam, e.coins, { vlak: false, ms: KO_T * 1000 }); fx.ko(e.x, 2.2);
        }
        break; }
      case 'stuiter': {
        act('inslag'); play('stuiter', { combo: e.combo }); dreun = -0.10; bump(0.16);
        break; }
      case 'plet': {
        if (v) { view.delete(e.id); const how = e.how === 'stuiter' || e.how === 'duik' ? 'plat' : e.how === 'bubbel' ? 'plof' : 'weg'; v.a.x = e.x;
          // hooguit een handvol rakkers vliegt weg, de rest ploft: anders zie je niets meer
          if (t - wegT > 0.25) { wegT = t; wegN = 0; } if (how === 'weg' && ++wegN > 4) { field.kill(v.a, 'plof'); spat(e, s); if (e.coins) geef(e.x, e.y, e.coins); break; }
          // geraakt = uit elkaar gespat; een enkeling vliegt eerst weg en spat bij de landing
          const weg = e.how !== 'muur' && e.how !== 'stuiter' && how !== 'plof' && (e.how === 'duik' ? e.id % 4 === 0 && Math.abs(e.x - s.x) > 1.5 : e.id % 2 === 0);
          if (e.how === 'stuiter') { field.kill(v.a, 'plat'); burst('spetter', e.x, Math.max(0.5, e.y * 0.55), { color: soort(e), power: 1.35, vx: s.vx * 0.55 }); } else if (!weg) { field.kill(v.a, 'plof'); if (e.how !== 'bubbel') spat(e, s); }
          else { const side = e.how === 'stuiter' ? 1 : e.x < s.x ? -0.35 : 1; field.kill(v.a, 'weg', { vx: s.vx * 0.6 + side * (7 + e.id % 5 * 2.4), vy: 12 + e.id % 7 * 2 }); v.a.opPlof = (b) => burst('spetter', b.x, 0.4, { color: soort(e), power: 0.75 }); } }
        if (e.how === 'bubbel') burst('plop', e.x, e.y, { power: 0.8 }); if (e.how === 'vuur') burst('vonken', e.x, e.y);
        if (e.kind === 'gulle') { burst('munten', e.x, e.y, { n: 28 }); play('gulle'); }
        if (e.coins) geef(e.x, e.y, e.coins, e.how === 'muur');
        if (e.how === 'muur') { play('spat', { vol: 0.7 }); bump(0.12); break; }
        play('spat', { groot: e.how === 'duik' });
        break; }
      case 'afzet': act('stuiter'); break;
      case 'kussen': burst('wolkje', s.x, 0.3, { power: 1.3 }); play('sprong'); break;
      case 'boei': act('stuiter'); play('doorstart'); pop('Reddingsboei!', 'super'); burst('ring', s.x, s.y + 1, { power: 1.5 }); burst('wolkje', s.x, 0.4, { power: 1.6 }); tril([30, 30, 60]); break;
      case 'redding': act('stuiter'); play('dash'); burst('dash', s.x, 1); burst('stof', s.x, 0.1, { power: 0.8 }); dreun = -0.15; break;
      case 'maat': if (e.goed) { play('maat', { n: e.raak }); burst('sterren', s.x, s.y + 1.2, { n: 8, power: 1 }); if (e.precies) pop('Precies!', 'super'); tril(12); } else play('niet'); break;
      case 'eenhoornweg': endRide(true); act('stuiter'); fx.trail('regenboog', false); if (e.perfect) { play('voltreffer'); pop('Perfecte rit!', 'super'); burst('voltreffer', s.x, s.y + 1, { power: 0.7 }); } else play('hulp'); break;
      case 'spinlos': endRide(); act('stuiter'); beloon(e, 'sprong'); break;
      case 'vuur': { const a = G.ride; if (a) { a.setAction('vuur'); G.ride = null; G.leave = { a, k: G.rideKind, t: 0, blijf: true }; } act('stuiter'); play('knal'); burst('knal', s.x + 1.5, s.y + 1.5, { power: 0.8 }); bump(0.6); beloon(e); break; }
      case 'grond': {
        act('inslag'); play('inslag', { p: e.imp / 90 }); burst('stof', e.x, 0.1, { power: 0.6 + e.imp / 50 }); bump(0.2 + e.imp * 0.008); dreun = -0.10 - e.imp * 0.004; break; }
      case 'tok': act('inslag'); play('tok'); burst('vonken', e.x, e.y, { n: 9, power: 0.8 }); bump(0.35); if (v) v.a.bump(-5); if (G.tokTip !== G.runs && s.dives > 0) { G.tokTip = G.runs; ui.tip('Helm! Tik om te dashen'); } break;
      case 'comboweg': break;
      case 'duik': act('duik'); play('duik'); fx.trail('duik', true); burst('dash', e.x, e.y + 1); break;
      case 'duikval': break;
      case 'duikraak': {
        fx.trail('duik', false); act('inslag');
        // KLAP: alles schaalt met valhoogte en het aantal geraakte rakkers
        const K = e.kracht; burst('duikklap', e.x, 0.05, { power: clamp(K * 1.35, 0.6, 2.4), n: e.n }); bump(0.2 + K * 0.4); dreun = -0.14 - K * 0.16;
        play('inslag', { p: clamp(K / 1.8, 0, 1) }); if (e.n) play('plet', { combo: s.combo, vol: 0.6 });
        if (e.hoog) { play('sprong'); burst('ring', e.x, 1, { power: 1.2 + e.hoog / 30 }); tril(e.hoog > 25 ? [20, 20, 50] : 25); if (e.hoog > 20) pop(e.hoog > 34 ? 'Naar de maan!' : 'Boing!', 'super'); }
        if (e.perfect) { burst('voltreffer', e.x + 1, 1.2, { power: 0.5 + Math.min(e.chain, 6) * 0.1 }); play('hulp'); if (e.chain >= 3 && e.chain % 3 === 0) pop('Reeks ' + e.chain + '!', 'super'); }
        break; }
      case 'lading': play('meter'); burst('lading', s.x, s.y + 1); break;
      case 'leeg': play('niet'); break;
      case 'hop': act('stuiter'); play('sprong'); burst('stof', s.x, s.y, { power: 0.5 }); break;
      case 'hulp': {
        if (v) { view.delete(e.id); release(v); } G.eind = 0;
        { const g = 'k_' + e.kind; if (KENNIS[e.kind] && !meta.state.gezien[g] && !G.stil) { meta.state.gezien[g] = true; G.kaart = true; ui.kennis({ id: e.kind, stappen: KENNIS[e.kind] }, () => { G.kaart = false; }); } }
        play('hulp'); fx.trail('duik', false); tril(18); if (kevertip && e.kind === 'feestkever') { kevertip = false; ui.toast('Nieuw: Feestkever vrijgespeeld!', 'feestkever'); }
        if (e.kind === 'boembes') { bump(1.2); dreun = -0.4; play('boem'); burst('knal', e.x, 1, { power: 1.6 }); burst('vonken', e.x, 1, { n: 16, power: 1.3 }); fx.screen('flits'); act('stuiter'); }
        else if (e.kind === 'pluis') { ui.tip('Dash raak: langer turbo!'); play('pluis'); fx.trail('regenboog', true); fx.screen('regenboog', 0.45); burst('sterren', e.x, e.y, { n: 16, power: 1.3 }); act('vlieg'); }
        else { G.ride = grab(e.kind); G.rideKind = e.kind; G.ride.setAction({ raketslak: 'vlieg', vuurvogel: 'grijp', bubbel: 'rol', hemelpijl: 'vlieg', feestkever: 'zweef', eenhoorn: 'rijd', spin: 'zwaai', kanonkrab: 'mik' }[e.kind]); act({ raketslak: 'slak', vuurvogel: 'vuurvogelhang', bubbel: 'bubbel', hemelpijl: 'vuurvogelhang', feestkever: 'juich', eenhoorn: 'slak', spin: 'vuurvogelhang', kanonkrab: 'klaar' }[e.kind]); play({ raketslak: 'slak', vuurvogel: 'vogel', bubbel: 'bubbel', hemelpijl: 'slak', feestkever: 'gulle', eenhoorn: 'pluis', spin: 'sprong', kanonkrab: 'plak' }[e.kind]); burst('sterren', e.x, e.y + 1); if (e.kind === 'raketslak') { fx.trail('rook', true); hint('slak', 'Tik op groen!'); } if (e.kind === 'vuurvogel') { fx.trail('vuur', true); hint('vogel', 'Tik: klapper!'); } if (e.kind === 'eenhoorn') fx.trail('regenboog', true); if (UITLEG[e.kind]) hint(e.kind, UITLEG[e.kind]); }
        break; }
      case 'wolk': { act('stuiter'); play('sprong'); if (v) v.a.setAction('zweef'), v.a.setAction('boing'); burst('wolkje', e.x, e.y + 0.8, { power: e.dash ? 1.4 : 1 }); if (e.dash) { fx.trail('duik', false); bump(0.3); play('stuiter', { combo: 12 }); } break; }
      case 'pijllos': { beloon(e); endRide(true); act('stuiter'); play('vuurwerk'); play('boem'); burst('vuurwerk', s.x + 1, s.y + 2, { n: 2 }); bump(0.5); hint('hoog', 'Mik op de wolken!'); break; }
      case 'mep': { G.ride && hitKever(); play('plet', { combo: 4 + e.n }); act('inslag'); burst('munten', s.x + 1.6, s.y + 1.4, { n: 2 }); if (e.n % 3 === 0) burst('confetti', s.x + 1.6, s.y + 1.2, { n: 5 }); bump(0.18); break; }
      case 'feestknal': { ui.tik(null); endRide(); act('juich'); play('boem'); play('vuurwerk'); burst('confetti', e.x + 1.5, e.y + 1.5, { n: e.vol ? 34 : 18, power: 1.4 }); burst('munten', e.x + 1.5, e.y + 1.5, { n: e.vol ? 16 : 8, power: 1.3 }); bump(0.9); pop((e.vol ? 'Helemaal leeg! +' : 'Feest! +') + e.coins, 'super'); setTimeout(() => { if (G.phase === 'vlucht' && G.sim === simNu && G.sim.s.mode === 'vlieg') act('vlieg'); }, 260); break; }
      case 'slaksprong': endRide(true); ui.tik(null); fx.trail('rook', false); act('stuiter'); play('boem'); burst('knal', s.x - 1, s.y, { power: 0.9 }); bump(0.5); if (e.perfect) { play('voltreffer'); } break;
      case 'vogelweg': ui.tik(null); endRide(true); fx.trail('vuur', false); act('vlieg'); play('vogel'); break;
      case 'bubbelpop': endRide(); act('vlieg'); beloon(e); play('bubbel'); burst('plop', s.x, 1.5, { power: 1.8 }); bump(0.4); break;
      case 'klap': play('vleugel'); G.ride && G.ride.setAction('slag'); break;
      case 'turbouit': fx.trail('regenboog', false); fx.screen('regenboog', false); break;
      case 'plak': play('plak'); ui.tip('Plakt! Dash je los'); break;
      case 'los': burst('klets', s.x, s.y + 0.6, { color: 'plak', power: 1 }); play('plet', { combo: 1 }); break;
      case 'ei': if (v) { view.delete(e.id); release(v); } play('gulle'); burst('munten', e.x, e.y, { n: 8 }); break;
      case 'ster': { const vv = view.get(e.id); if (vv) view.delete(e.id); play('munt'); burst('sterren', e.x, e.y, { n: 2, power: 0.45 }); break; }
      case 'weg': if (v) { view.delete(e.id); if (v.pool) release(v); else field.kill(v.a, 'direct'); } break;
      case 'poort': ui.tik(null); endRide(); for (const n of TRAILS) if (n !== 'regenboog') fx.trail(n, false); bump(0.7); play('poort', { p: e.frac }); if (!e.door) act('duik'); burst('poort', e.x, s.y + 0.8, { power: 1.1 }); world.shakeGate(e.i); if (s.dives > 0 && !e.door) ui.tik('Dash! Ram erdoor!'); break;
      case 'boorstoot': bump(0.5); play('poort', { p: 0.7 }); burst('poort', s.x, s.y + 0.8, { power: 0.9 }); world.shakeGate(s.gate); if (!s.dives) ui.tik(null); break;
      case 'doorbraak': {
        ui.tik(null); ui.wand(null); world.setGate(e.i, 0, s.y + 0.8); hitT = 0.13; bump(1.4); tril([40, 40, 90]); play('poortdoor'); burst('brokken', e.x + 2, s.y + 1); play('vuurwerk'); act('vlieg'); burst('poort', e.x + 1, s.y + 1, { power: 1.8 }); burst('munten', e.x + 7, s.y + 2, { n: 14 }); fx.screen('flits', 'goud');
        pop('Doorbraak!', 'super', 'groot'); setTimeout(() => ui.toast('+' + e.coins + ' sterrenstof', 'ster'), 700);
        if (e.i === 0 && !G.sim.stats.helpers.feestkever) { G.sim.stats.helpers.feestkever = 1; G.sim.addTest('hulp', 'feestkever', e.x + 64, 9); kevertip = true; }
        break; }
      case 'plaat2': if (e.vers) { bump(0.6); play('poort', { p: 0.3 }); burst('poort', e.x, s.y + 1, { power: 1.5 }); world.shakeGate(e.i, 1); } break;
      case 'doorgat': play('sprong'); break;
      case 'bordje': play('record'); burst('vuurwerk', s.x + 9, 7, { n: 8 }); ui.toast('Wordt vervolgd… maar vlieg gerust door! +1000 sterrenstof'); break;
      case 'reserve': play('doorstart'); bump(0.8); burst('knal', s.x, 1, { power: 1.2 }); act('vlieg'); pop('Reservevuur!', 'rood'); break;
      case 'einde': ui.tik(null); endRide(); for (const n of TRAILS) fx.trail(n, false); fx.screen('regenboog', false); act('moe'); play('moe'); G.phase = 'einde'; endT = 0; break;
    }
  }

  // ---------- hulpjes-acteurs (hergebruikt) ----------
  const IDLE = { boembes: 'loop', raketslak: 'idle', vuurvogel: 'vlieg', pluis: 'zweef', bubbel: 'rol', ei: 'zweef', wolk: 'zweef', hemelpijl: 'loop', feestkever: 'zweef', eenhoorn: 'zweef', spin: 'zweef', kanonkrab: 'loop' };
  function grab(kind) {
    const pool = pools[kind] || (pools[kind] = []), a = pool.pop() || kindNew(kind); a.root.visible = true; a.root.rotation.set(0, 0, 0); a.root.scale.setScalar(1); a.kind = kind; if (IDLE[kind]) a.setAction(IDLE[kind]); return a;
  }
  function endRide(fly) { if (!G.ride) return; const a = G.ride; G.ride = null; if (fly) { G.leave = { a, k: G.rideKind, t: 0 }; } else { a.root.visible = false; pools[G.rideKind].push(a); } }

  // de eerste keer dat je een figuur raakt, staat het spel stil met één kaart: wat doe jij, en wat gebeurt er
  const KENNIS = {
    boembes: [['duik', 'Land op zijn bom'], ['omhoog', 'BOEM, hoog de lucht in']],
    raketslak: [['ring', 'Wacht tot de ring groen is'], ['tik', 'Tik: lanceren!']],
    kanonkrab: [['ring', 'De loop draait: wacht op groen'], ['tik', 'Tik: vuur!']],
    feestkever: [['tik', 'Tik zo snel je kunt'], ['ster', 'Elke tik geeft geld']],
    eenhoorn: [['ring', 'Elke ring die sluit…'], ['tik', '…is een tik op de maat']],
    hemelpijl: [['ring', 'Je schiet omhoog'], ['tik', 'Tik op het hoogste punt']],
    spin: [['ring', 'Slinger mee'], ['tik', 'Tik op groen: loslaten!']],
    bubbel: [['ring', 'Rol zoveel mogelijk op'], ['tik', 'Tik op groen: knap!']],
    pluis: [['omhoog', 'Je hebt turbo'], ['duik', 'Dash raak: langer turbo']],
    vuurvogel: [['tik', 'Tik om te klapperen'], ['ster', 'Pak de sterren']],
  };
  const UITLEG = { eenhoorn: 'Tik op groen!', spin: 'Tik op groen!', kanonkrab: 'Tik op groen!', hemelpijl: 'Tik op groen!', bubbel: 'Tik op groen!' };
  const GROOT = { boembes: 1.2, wolk: 1, feestkever: 1, vuurvogel: 1 };
  function syncEnts(k, dt) {
    wijsN = 0;
    const E = G.sim.ents; let n = 0;
    for (let i = 0; i < E.length; i++) {
      const e = E[i], x = lerp(e.px, e.x, k), y = lerp(e.py, e.y, k);
      if (e.type === 'ster') {
        if (n < STARS && Math.abs(x - G.cam.x) < 24 && Math.abs(y - G.cam.y) < 12) { const a = t * 2.6 + e.ph; _q.setFromAxisAngle(_up, a); _p.set(x, y + Math.sin(t * 3 + e.x) * 0.08, 0); _s.setScalar(1); _m.compose(_p, _q, _s); starMesh.setMatrixAt(n++, _m); }
        continue;
      }
      let v = view.get(e.id);
      if (!v) {
        if (e.type === 'dorp') v = { a: field.spawn('juicher', x, { y: 0, vx: e.vx, scale: 1.15, z: -2.4 - (e.id % 4) * 0.35, state: 'loop' }), pool: null };
        else if (e.type === 'blub') { v = { a: field.spawn(soort(e), x, { y, vx: e.vx || 0.01, scale: e.kind === 'gulle' ? 1.7 : e.kind === 'helm' ? 1.5 : 1.36, z: e.kind === 'gewoon' ? (e.id * 0.618 % 1 - 0.5) * 1.1 : 0, state: e.fly ? 'vrij' : 'loop' }), pool: null, fly: e.fly }; }
        else { v = { a: grab(e.kind), pool: e.kind, fly: e.fly }; }
        view.set(e.id, v);
      }
      if (e.type !== 'hulp' && e.type !== 'wolk') { v.a.hid = e.fly && Math.abs(y - G.cam.y) > G.cam.h * 0.5 + 3; v.a.x = x; v.a.vx = e.vx; if (e.type !== 'dorp') v.a.y = y; if (e.fly) v.a.rot = Math.sin(t * 2 + e.ph) * 0.2; }
      else { if (!(v.a.root.visible = Math.abs(y + 1 - G.cam.y) < G.cam.h * 0.5 + 4)) continue; v.a.root.position.set(x, y, 0); v.a.root.scale.setScalar(GROOT[e.kind] || 1.15); if (e.type === 'hulp' && e.kind !== 'ei') wijzer(x, y + (HELPER_DEF[e.kind].h + (e.kind === 'boembes' ? 3.2 : e.kind === 'feestkever' ? 2.6 : 0.9)) * 1.1, e.kind === 'boembes'); HOPT.vx = e.vx; HOPT.vy = 0; v.a.update(dt, t, HOPT); }
    }
    wijs.count = wijsR.count = wijsN; if (wijsN) { wijs.instanceMatrix.needsUpdate = wijsR.instanceMatrix.needsUpdate = true; wijs.instanceColor.needsUpdate = true; }
    starMesh.count = n; if (n) starMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- held neerzetten ----------
  function syncHero(k, dt) {
    const s = G.sim.s, r = G.hero.root;
    if (G.phase === 'start' || G.phase === 'titel') {
      pullV = damp(pullV, pull, 22, dt); paddo.setPull(pullV, ang);
      paddo.seat(r.position); r.scale.setScalar(1.15); r.rotation.z = (paddo.axis - Math.PI / 2) * 0.8;
      hero2.x = r.position.x; hero2.y = r.position.y; heroRot = r.rotation.z;
    } else {
      let x = lerp(s.px, s.x, k), y = lerp(s.py, s.y, k);
      if (flyFrom && flyFrom.t < 0.06) { flyFrom.t += dt; const q = clamp(flyFrom.t / 0.06, 0, 1); x = lerp(flyFrom.x, x, q); y = lerp(flyFrom.y, y, q); }
      hero2.x = x; hero2.y = y;
      heroRot = damp(heroRot, 0, 12, dt);
      const big = 1.36;       // iets groter als de camera ver weg is: blijft leesbaar
      r.scale.setScalar(big); r.position.set(x, y, 0); r.rotation.z = heroRot;
      if (G.ride) {
        const a = G.ride; a.root.scale.setScalar(big);
        if (G.rideKind === 'raketslak') { const z = clamp(Math.atan2(s.vy, s.vx), 0, 0.8) * 0.8, c = Math.cos(z), q = Math.sin(z); a.root.position.set(x, y, -0.1); a.root.rotation.z = r.rotation.z = heroRot = z; const R = actors.RIDE; r.position.set(x + (R.x * c - R.y * q) * big, y + (R.x * q + R.y * c) * big, 0); }
        else if (G.rideKind === 'hemelpijl') { a.root.position.set(x + 0.55, y - 0.2, -0.3); a.root.rotation.z = -0.22; r.rotation.z = -0.12; }
        else if (G.rideKind === 'eenhoorn') { a.root.scale.setScalar(1.3); a.root.position.set(x + 0.3, y - 1.2, -0.1); const q = Math.sin(t * 15) * 0.1; r.position.set(x - 0.1, y + 0.75 + q, 0); }
        else if (G.rideKind === 'spin') { a.root.scale.setScalar(1.1); a.root.position.set(s.px0, s.py0 - 1.2, -0.2); r.rotation.z = heroRot = clamp((hero2.x - s.px0) * 0.14, -1, 1); }
        else if (G.rideKind === 'kanonkrab') { const z = HOPT.hoek = G.sim.loop(s.modeT), c = Math.cos(z), q = Math.sin(z); a.root.scale.setScalar(1.35); a.root.position.set(x, 0, 0.1); r.position.set(x + c * 1.0 - 0.0, 1.9 + q * 1.0, -0.1); r.rotation.z = heroRot = z - Math.PI / 2; }
        else if (G.rideKind === 'feestkever') { const m = Math.max(0, a.sh || 0); a.root.position.set(x + 2.5, y - 0.3, -0.2); r.position.x = x + m * 0.7; r.position.y = y + 0.35; }
        else if (G.rideKind === 'vuurvogel') a.root.position.set(r.position.x + actors.HANG.x * big, r.position.y + actors.HANG.y * big, 0);
        else { a.root.position.set(x, 0, 0); r.position.y = 0.55 + Math.abs(Math.sin(t * 13)) * 0.12; }
        HOPT.vx = s.vx; HOPT.vy = s.vy; HOPT.ride = true; HOPT.n = s.bubbleN; HOPT.k = s.modeT / (s.modeMax || 1); a.update(dt, t, HOPT);
      }
    }
    HOPT.vx = s.vx; HOPT.vy = s.vy; HOPT.speed = s.vx; HOPT.pull = pullV; HOPT.stick = s.stickT > 0; HOPT.turbo = s.turboT > 0; HOPT.weak = 0;
    G.hero.update(dt, t, HOPT);
    if (G.leave) { const L = G.leave; L.t += dt; if (L.blijf) { L.a.update(dt, t, HOPT); if (L.t > 1.1) { L.a.root.visible = false; pools[L.k].push(L.a); G.leave = null; } } else { L.a.root.position.x += (L.k === 'raketslak' ? s.vx * 0.55 : s.vx + 12) * dt; L.a.root.position.y += (9 + L.t * 30) * dt * (L.k === 'hemelpijl' ? 2.6 : 1); HOPT.vx = 14; HOPT.vy = 6; L.a.update(dt, t, HOPT); if (L.t > 1.1) { L.a.root.visible = false; pools[L.k].push(L.a); G.leave = null; } } }
    // Plakblub op je rug
    if (s.stickT > 0 && G.phase === 'vlucht') { if (!plakActor) { plakActor = actors.createBlub('plak'); plakActor.setAction('kleef'); scene.add(plakActor.root); } plakActor.root.visible = true; plakActor.root.position.set(hero2.x - 0.55, hero2.y + 0.5, 0.15); plakActor.root.rotation.z = 0.6 + Math.sin(t * 9) * 0.1; plakActor.root.scale.setScalar(0.75); plakActor.update(dt, t); }
    else if (plakActor) plakActor.root.visible = false;
  }

  // de eerste vier schoten met schild krijgen hulp (Wacht… / Nu!)
  const les = () => ['s1', 's2', 's3', 's4'].find((k) => !meta.state.gezien[k]);
  // ---------- richtstippen ----------
  function syncDots() {
    const on = G.phase === 'start' && pull > 0.18; dots.visible = on; if (!on) return;
    // de eerste paar rondes kleuren de stippen groen als loslaten nu raak is
    const P = trekkracht(), V = G.sim.stats.launchSpeed * (0.45 + 0.55 * P), nu = portier.straks(schotTijd(V)) === 'schild' || (kr.aan && /geel|rood/.test(krVak())) ? 'schild' : ''; dotMat.color.set(!les() ? 0xfff2b0 : nu === 'schild' ? 0xff6a5a : 0x5dff7a); ui.schot(!les() ? '' : nu === 'schild' ? 'Wacht…' : 'Nu!');
    const st = G.sim.stats, v = V, vx = v * Math.cos(ang), vy = v * Math.sin(ang) * 0.95 + 3;
    for (let i = 0; i < DOTS; i++) { const q = (i + 1 + (t * 5) % 1) * 0.045; { const u = (i + (t * 5) % 1) / DOTS; _p.set(0.8 + u * (PORTIER_X - 2.6), LAUNCH_Y + 0.6 - u * 1.1 + Math.sin(u * Math.PI) * 0.7, 0.8); } _s.setScalar((1.25 - i / DOTS * 0.85) * (i ? 1 : (t * 5) % 1)); _q.identity(); _m.compose(_p, _q, _s); dots.setMatrixAt(i, _m); }
    dots.instanceMatrix.needsUpdate = true;
  }

  // ---------- camera ----------
  // Vaste zoom. Snuf zit op ~15% van links en ~22% van boven; alleen vlak bij de grond klemt de camera en zakt hij door beeld.
  const VH = 14, HOOG = 4, BODEM = 1.5; let zoom = 0; const T = { x: 0, y: 0, h: 0 }; let camLead = 0.35, rideUp = 0;
  function syncCam(dt, snap) {
    const asp = camera.aspect, c = G.cam, fly = G.phase === 'vlucht', w = c.h * asp;
    if (G.phase === 'titel') { c.h = 8.8; c.x = 0.7 + Math.sin(t * 0.25) * 0.25; c.y = c.h * 0.5 - 2.3; }
    else {
      const want = G.phase === 'start' ? 0.24 : fly ? 0.35 : 0.2; zoom = snap || !fly ? 0 : damp(zoom, clamp((hero2.y - 9) / 14, 0, 1), 3.2, dt); c.h = VH + HOOG * zoom;
      camLead = snap ? want : damp(camLead, want, fly ? 7 : 5, dt);
      const ax = G.phase === 'start' ? 0 : hero2.x; if (G.phase === 'start') camOff = 0; c.x = ax + camLead * w;
      c.y = Math.max(c.h * 0.5 - BODEM, hero2.y + 1.1 + rideUp - c.h * 0.26); if (G.phase === 'start') c.y = VH * 0.5 - BODEM;
    }
    rideUp = damp(rideUp, G.ride ? { vuurvogel: 2.2, spin: 3.4, eenhoorn: 1 }[G.rideKind] || 0 : 0, 10, dt); dreun = damp(dreun, 0, 16, dt); shake = Math.max(0, shake - dt * 4.5);
    const a = Math.min(1, shake * shake) * 0.32, q = clock; shakeX = (Math.sin(q * 97) + Math.sin(q * 61.3 + 2)) * a * 0.4; shakeY = (Math.sin(q * 113 + 1.3) + Math.sin(q * 71.7)) * a * 0.6;
    camera.position.set(c.x + shakeX, c.y + shakeY + dreun, c.h * 0.5 / Math.tan(camera.fov * Math.PI / 360)); camera.rotation.set(0, 0, 0);
  }

  function reasonText(r) {
    const g = G.sim.gates[G.sim.s.gate], s = G.sim.res;
    if (r === 'wal') return `Vast in de Knoestwal! Nog ${Math.max(1, Math.ceil(g.hp / g.max * 100))}% te gaan, het gat blijft.`;
    if (r === 'plak') return 'Een Plakblub hield je tegen. Dash om hem los te slaan!';
    if (G.sim.s.lastHit === 'grond') return s.grond > s.blubs * 0.4 ? 'Te vaak op de kale grond. Mik op de zwammetjes!' : 'Op de grond geklapt: je vaart was op.';
    return 'Je vaart was op.';
  }
  function finish() {
    ended = true; const sim = G.sim, r = sim.res;
    const result = { ...r, hulp: { ...r.hulp }, afstand: Math.floor(r.afstand), munten: r.munten + distanceCoins(r, sim.stats), afstandMunten: distanceCoins(r, sim.stats), topsnelheid: Math.round(r.topsnelheid * 3.6), hoogte: Math.round(r.hoogte), tijd: Math.round(r.tijd), reden: sim.s.reason, redenTekst: reasonText(sim.s.reason),
      poorten: sim.gates.map((g) => Math.max(0, g.hp)), portier: { n: sim.portier.n, hp: sim.portier.hp }, seed: G.seed };
    G.last = result; G.phase = 'uitslag'; fx.screen('vaart', 0); if (onEnd) onEnd(result);
  }

  // ---------- hoofdlus ----------
  function update(real) {
    const sim = G.sim; if (!sim || G.paused || G.kaart) return; real = Math.min(real, 0.25); clock += real;
    // eerst de verstreken echte tijd opdelen in hitstop en vaste stappen; niets gaat verloren, dus bij 12 beelden/s
    // legt Snuf exact dezelfde weg af als bij 60
    let left = real + acc, ran = 0;
    for (;;) {
      if (hitT > 0) { const c = Math.min(hitT, left); hitT -= c; left -= c; if (hitT > 0) break; }
      if (left < STEP || G.kaart) break; left -= STEP; ran++; sim.step(); if (sim.events.length) drain();
    }
    const dt = Math.max(0, ran * STEP + left - acc); acc = left; t += dt;
    if (G.phase === 'start') { weakT = portier.weak ? 0 : weakT + dt; }
    const a = acc / STEP;
    if (koT < KO_T) {       // echte tijd: portier tolt weg, Snuf hangt in zijn trap, daarna knallen we verder
      koT += real; const f = Math.min(koT, KO_T); POPT.hp = 0; portier.update(real, clock, POPT); portier.root.position.set(PORTIER_X + 1 + f * 8.5, 0.6 + f * 13 - f * f * 9, 0.4);
      if (koT >= KO_T) { portier.root.visible = false; }
    }
    syncHero(a, dt); syncEnts(a, dt); syncBuit(koT < KO_T ? real : dt); field.update(dt, t, hero2); krStap(dt); syncDots();
    paddo.update(dt, t);
    if (koT < KO_T) {} else if (koT < 9) portier.root.visible = false; else if (hero2.x < 40) { POPT.hp = G.sim.portier.n === portN ? G.sim.portier.hp / G.sim.portier.max : 0; portier.update(dt, t, POPT); portier.root.visible = true; if (koT >= 9) portier.root.position.x = G.phase === 'titel' ? 6.2 : PORTIER_X; } else portier.root.visible = false;
    dek = damp(dek, portier.dekking, 26, dt); schild.root.visible = portier.root.visible && !portier.los && koT >= 9 && G.phase !== 'titel'; if (schild.root.visible) { schild.root.position.set(PORTIER_X - 1.75, 0.45 + dek * 1.25, 0.75); schild.root.scale.setScalar(1); schild.update(dt, t, HOPT); }
    syncCam(real, false); syncRing(sim.s);
    const s = sim.s, fast = clamp((s.vx - 60) / 60, 0, 0.6);
    if (s.mode === 'boor') { const g = sim.gates[s.gate]; gateY[s.gate] = hero2.y + 0.9; world.setGate(s.gate, g.hp / g.max, hero2.y + 0.9); ui.wand(g.hp / g.max, g.naam); }
    fx.trail('snelheid', G.phase === 'vlucht' && s.mode === 'vlieg' && (s.vx > 55 || s.dive > 0)); fx.screen('vaart', G.phase === 'vlucht' && s.mode !== 'boor' ? Math.round(fast * 8) / 10 : 0);
    FH.x = hero2.x; FH.y = hero2.y + 1; FH.vx = s.vx; FH.vy = s.vy; fx.update(koT < KO_T ? Math.max(dt, real) : dt, FH);
    world.update(koT < KO_T ? Math.max(dt, real) : dt, G.cam.x, G.cam.y, G.phase === 'vlucht' ? s.vx : 0, FH);
    if (sfx) sfx.wind && sfx.wind(G.phase === 'vlucht' ? clamp((s.vx - 18) / 80, 0, 1) : 0);
    if (G.phase === 'vlucht') {
      const z = world.zoneAt(s.x); if (z !== zone) { zone = z; if (z > 0 && !kevertip) setTimeout(() => { if (G.phase === 'vlucht' && G.sim === sim && z === zone) ui.toast(ZONES[z].naam, 'knoest'); }, 1100); }
      if (!doelOk && s.t > 0.5) { doelOk = true; doel = ui.muntPlek() || doel; }
      if (volg && !volgOk && s.x >= volg.op) { volgOk = true; play('record'); tril([20, 30, 60]); burst('confetti', s.x + 2, s.y + 2, { n: 16 }); ui.vlag(); ui.toast('Nieuw figuur: ' + volg.naam + '!', volg.id); }
      if (!recOk && s.x > meta.state.record && s.mode === 'vlieg') { recOk = true; play('record'); pop('Nieuw record!', 'super'); tril([20, 30, 60]); burst('confetti', s.x + 2, s.y + 2, { n: 18, power: 1.2 }); }
      hudT -= real; if (hudT <= 0) { hudT = 0.05; pushHud(); }
      if (s.mode === 'feest') ui.tik('Tik tik tik!');
    }
    if (G.phase === 'einde') { endT += real; if (endT > 0.95 && !ended) finish(); }
  }
  function pushHud() {
    const s = G.sim.s, r = G.sim.res; hud.speed = Math.max(0, s.vx); hud.max = G.sim.stats.maxSpeed; hud.duiken = s.dives; hud.maxDuiken = Math.max(s.maxDives, s.dives); hud.meter = s.meter; hud.afstand = Math.floor(r.afstand); hud.munten = r.munten; hud.combo = s.combo; hud.turbo = s.turboT > 0; hud.plak = s.stickT > 0; hud.gevaar = G.phase === 'vlucht' && s.mode === 'vlieg' && s.vx < 15; hud.hop = G.sim.stats.extraHop ? clamp(1 - s.hopCd / 5, 0, 1) : 0;
    hud.poortAfstand = 0; hud.poortHp = 0; for (const g of G.sim.gates) if (g.hp > 0) { hud.poortAfstand = Math.max(0, Math.ceil(g.x - s.x)); hud.poortHp = g.hp / g.max; hud.poortX = g.x; break; }
    ui.hud(hud);
  }
  /** alles één keer tonen en laten tekenen zodat er tijdens de vlucht niets meer gebouwd of gecompileerd wordt */
  function warm(render) {
    const all = []; for (const k of ['boembes', 'raketslak', 'bubbel', 'vuurvogel', 'pluis', 'ei', 'wolk', 'hemelpijl', 'feestkever', 'eenhoorn', 'spin', 'kanonkrab']) for (let i = 0; i < (k === 'wolk' ? 6 : k === 'boembes' ? 3 : 2); i++) { pools[k] = pools[k] || []; const a = kindNew(k); all.push(a); }
    for (let i = 0; i < 3; i++) if (!portiers[i]) { portiers[i] = actors.createPortier(i); scene.add(portiers[i].root); }
    if (!plakActor) { plakActor = actors.createBlub('plak'); plakActor.setAction('kleef'); scene.add(plakActor.root); }
    all.forEach((a, i) => { a.root.position.set(-4 + i, 1, -1); a.root.visible = true; a.update(0.016, 0, HOPT); }); portiers.forEach((q) => { q.root.visible = true; }); plakActor.root.visible = true; plakActor.update(0.016, 0);
    const bl = actors.BLUB_KINDS.map((k, i) => field.spawn(k, i % 14, { vx: 1, state: 'loop' })); field.update(0.016, 0, hero2);
    starMesh.setMatrixAt(0, _m.makeTranslation(0, 3, 0)); starMesh.count = 1; coinMesh.setMatrixAt(0, _m); coinMesh.count = 1; wijs.setMatrixAt(0, _m); wijsR.setMatrixAt(0, _m); wijs.count = wijsR.count = 1; for (const m of [...ringen, ...touw]) m.visible = true; dots.visible = true; dots.setMatrixAt(0, _m);
    FH.x = 0; FH.y = 3; render();
    for (const n of TRAILS) fx.trail(n, false); if (fx.clearTrails) fx.clearTrails(); all.forEach((a) => { a.root.visible = false; pools[a.kind].push(a); }); bl.forEach((b) => field.kill(b, 'direct')); portiers.forEach((q) => { q.root.visible = false; }); plakActor.root.visible = false; dots.visible = false; starMesh.count = coinMesh.count = wijs.count = wijsR.count = 0; for (const m of [...ringen, ...touw]) m.visible = false; fx.update(3, FH);
  }
  function kindNew(k) { const a = k === 'ei' ? actors.createEi() : actors.createHelper(k === 'boembes' ? 'bommer' : k); a.kind = k; scene.add(a.root); return a; }
  Object.assign(G, { warm, start, title, update, input, field, paddo, pushHud, setSeed: (n) => { nextSeed = n; }, snapCam: () => syncCam(0.016, true), finishNow: finish, view, hud, heroPos: hero2 });
  Object.defineProperties(G, { portier: { get: () => portier }, pull: { get: () => pull }, angle: { get: () => ang } });   // (Object.assign zou getters bevriezen)
  return G;
}
