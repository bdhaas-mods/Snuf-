// Snuf en de Reuzenvogel — hoofdprogramma: renderer, schermen, speler, camera, HUD.
import * as THREE from 'three';
import { audio } from './audio.js';
import * as env from './env.js';
import { loadCharacterBase, createCharacter } from './character.js';
import { buildLevel1 } from './world.js';
import { createMonster } from './monsters.js';
import { playIntro } from './cutscene.js';
import { createMenuScene, createMapCard, createTitle } from './menu.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ---------- Renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const TESTMODE = new URLSearchParams(location.search).has('test');
renderer.setPixelRatio(TESTMODE ? 0.5 : Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !TESTMODE;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let view = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1, 0.1, 600) };
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  for (const cam of [view.camera, game?.camera]) if (cam) { cam.aspect = w / h; cam.fov = w < h ? 68 : 55; cam.updateProjectionMatrix(); }
}
addEventListener('resize', resize);

// ---------- Opslag (voortgang) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('snuf_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('snuf_' + k, JSON.stringify(v)); } catch {} },
};

// ---------- UI helpers ----------
const ui = $('ui');
let toastT = 0;
function toast(text, ms = 1400) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
let hintT = 0;
function hint(text, ms = 4000) { if (game?.player?.talkingTo || state !== 'play') return; const h = $('hint'); h.textContent = text; h.style.opacity = 1; clearTimeout(hintT); hintT = setTimeout(() => (h.style.opacity = 0), ms); }
function letterbox(on) { $('lbT').classList.toggle('on', on); $('lbB').classList.toggle('on', on); }

// Spraakballon met typemachine-effect
let sayJob = 0;
function showSay(name, text, more) {
  const job = ++sayJob;
  $('say').hidden = false; $('sayN').textContent = name; $('sayT').textContent = ''; $('sayM').textContent = more ? 'Tik om verder te gaan ▸' : '';
  let i = 0;
  const tick = () => {
    if (job !== sayJob) return;
    i += 2; $('sayT').textContent = text.slice(0, i);
    if (i % 6 === 0) audio.sfx('talk', { pitch: name === 'Snuf' ? 0.85 : 1 + (name.length % 4) * 0.12 });
    if (i < text.length) setTimeout(tick, 28);
  };
  tick();
}
function hideSay() { sayJob++; $('say').hidden = true; }
function say(name, text, ms = 2600) { showSay(name, text, false); return new Promise(r => setTimeout(() => { r(); }, ms)); }

// ---------- Laden ----------
function progress(p, msg) { $('bar').firstElementChild.style.width = Math.round(p * 100) + '%'; if (msg) $('loadmsg').textContent = msg; }

// ---------- Schermen ----------
let state = 'loading';
let menu = null, title = null, mapCard = null;
const LEVELS = [
  { name: 'Het Fluisterwoud', unlocked: true },
  { name: 'Kristalgrotten', unlocked: false },
  { name: 'Wolkenbrug', unlocked: false },
  { name: 'Vogelnest-top', unlocked: false },
  { name: 'Sterrenmeer', unlocked: false },
];

function enterMenu(showMap) {
  disposeGame();
  if (!menu) {
    try { menu = createMenuScene(renderer, env, { sfx: (n, o) => audio.sfx(n, o) }); }
    catch (e) { console.error('menu', e); menu = fallbackMenu(); }
  }
  view = { scene: menu.scene, camera: menu.camera }; resize();
  $('hud').hidden = true; $('ctl').hidden = true; hideSay();
  audio.setScene('menu');
  if (!title) title = createTitle(ui, { onStart: () => { audio.start(); audio.sfx('click'); title.hide(); mapCard.show(); state = 'map'; } });
  if (!mapCard) mapCard = createMapCard(ui, { levels: LEVELS, onPlay: () => { audio.start(); audio.sfx('click'); mapCard.hide(); startLevel(); } });
  if (showMap) { title.hide(); mapCard.show(); state = 'map'; } else { mapCard.hide(); title.show(); state = 'title'; }
  $('fsB').hidden = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
}
function fallbackMenu() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1a1248);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100); camera.position.set(0, 2, 6);
  return { scene, camera, update() {}, dispose() {} };
}

// ---------- Spel ----------
let game = null;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

function buildGameScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1a1450, 0.014);
  scene.background = new THREE.Color(0x0c0a2a);
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 600);
  scene.add(new THREE.HemisphereLight(0x9a8cff, 0x22104a, 1.0));
  scene.add(new THREE.AmbientLight(0x3a2a7a, 0.35));
  const moon = new THREE.DirectionalLight(0xc8c0ff, 1.6);
  moon.position.set(-12, 30, 8); moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  moon.shadow.bias = -0.0008;
  scene.add(moon, moon.target);
  // Zacht licht rond Snuf zodat hij altijd goed te zien is
  const heroLight = new THREE.PointLight(0xffd6ff, 6, 9, 1.6);
  scene.add(heroLight);

  let level;
  try { level = buildLevel1(scene, env); }
  catch (e) { console.error('level', e); level = fallbackLevel(scene); }
  if (!level.killY && level.killY !== 0) level.killY = -15;
  // Lucht toevoegen als het level er zelf geen heeft
  let sky = null;
  if (!scene.userData.hasSky && !level.sky) { try { sky = env.createSky(scene); } catch (e) { console.warn(e); } }
  const sparkles = level.sparkles || safe(() => env.createSparkles(scene, { max: 500 }));
  const drops = safe(() => env.createWaterDrops(scene, { max: 400 }));
  return { scene, camera, moon, heroLight, level, sky, sparkles, drops };
}
function safe(fn) { try { return fn(); } catch (e) { console.warn(e); return null; } }

function fallbackLevel(scene) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 60), new THREE.MeshStandardMaterial({ color: 0x2a1f5a }));
  g.rotation.x = -Math.PI / 2; g.position.z = -150; g.receiveShadow = true; scene.add(g);
  return { name: 'Het Fluisterwoud', introSpot: { position: new THREE.Vector3(), yaw: 0 }, spawn: new THREE.Vector3(0, 0, 0), spawnYaw: Math.PI,
    groundHeight: (x, z) => (Math.abs(x) < 30 && z < 30 && z > -330 ? 0 : null), colliders: [], npcs: [], monsterSpawns: [], orbs: [],
    checkpoints: [], goal: { position: new THREE.Vector3(0, 0, -300), radius: 4 }, streams: [], frogs: [], update() {}, killY: -15 };
}

// ----- Orbs (levensbolletjes) -----
const orbGeo = new THREE.IcosahedronGeometry(0.28, 2);
const orbMat = new THREE.MeshStandardMaterial({ color: 0xff7ad9, emissive: 0xff3cc8, emissiveIntensity: 1.4, roughness: 0.2 });
let glowTex = null;
function makeOrb(scene, pos) {
  const g = new THREE.Group(); g.position.copy(pos);
  const core = new THREE.Mesh(orbGeo, orbMat); g.add(core);
  if (!glowTex) glowTex = safe(() => env.makeGlowTexture('rgba(255,200,240,1)', 'rgba(255,80,200,0)'));
  if (glowTex) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff9ae6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(1.6); g.add(s); }
  // klein hartje erboven (twee bolletjes + kegel)
  const hm = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const h = new THREE.Group();
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), hm); b1.position.set(-0.05, 0.03, 0);
  const b2 = b1.clone(); b2.position.x = 0.05;
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.13, 10), hm); c.rotation.z = Math.PI; c.position.y = -0.05;
  h.add(b1, b2, c); h.position.z = 0.3; g.add(h);
  scene.add(g);
  return { g, core, base: pos.clone(), taken: false, phase: Math.random() * 6 };
}

// ----- Checkpoints -----
function makeCheckpoint(scene, cp) {
  const g = new THREE.Group(); g.position.copy(cp.position); g.position.x += 2.4;
  const gh = game?.level?.groundHeight?.(g.position.x, g.position.z); if (gh != null && Math.abs(gh - cp.position.y) < 2) g.position.y = gh;
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.3, 7), new THREE.MeshStandardMaterial({ color: 0x3a2f7a, roughness: 0.8, flatShading: true }));
  stone.position.y = 0.65; stone.castShadow = true; g.add(stone);
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x9a8cff, emissive: 0x5a4cff, emissiveIntensity: 0.6 });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), gemMat); gem.position.y = 1.75; g.add(gem);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 14, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x8a7cff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 7.5; g.add(beam);
  scene.add(g);
  return { ...cp, g, gem, gemMat, beam, active: false };
}

// ----- NPC's -----
function makeNpc(scene, data) {
  const ch = createCharacter({ hoodie: data.hoodie, scarf: data.scarf, hair: data.hair, name: data.name });
  ch.root.position.copy(data.position); ch.root.rotation.y = data.yaw || 0;
  scene.add(ch.root);
  const tag = document.createElement('div'); tag.className = 'tag'; tag.innerHTML = '<i>!</i><span></span>';
  tag.querySelector('span').textContent = data.name; $('tags').appendChild(tag);
  return { ...data, ch, tag, talked: false, talking: false, yaw0: data.yaw || 0 };
}

// ----- Start van het level -----
async function startLevel() {
  state = 'intro'; $('fsB').hidden = true;
  try { title?.hide(); mapCard?.hide(); } catch {}
  $('load').hidden = false; progress(0.2, 'Fluisterwoud opbouwen…');
  await new Promise(r => setTimeout(r, 30));
  disposeGame();
  const g = buildGameScene();
  game = g;
  progress(0.7, 'Wezentjes wakker maken…');
  await new Promise(r => setTimeout(r, 30));
  view = { scene: g.scene, camera: g.camera }; resize();
  // menu opruimen
  if (menu) { try { menu.dispose(); } catch {} menu = null; }

  const L = g.level;
  g.player = createPlayer(g.scene, L);
  g.orbs = (L.orbs || []).map(o => makeOrb(g.scene, o.position.clone().add(new THREE.Vector3(0, 0.9, 0))));
  g.checkpoints = (L.checkpoints || []).map(cp => makeCheckpoint(g.scene, cp));
  g.npcs = []; g.monsters = [];
  g.stats = { t: 0, orbs: 0, ko: 0 };
  g.shake = 0;
  $('load').hidden = true;

  // ---- Intro-filmpje ----
  const introT0 = performance.now(); if (TESTMODE) console.log('intro start');
  audio.setScene('intro');
  g.player.ch.root.visible = false;
  let skipped = false;
  $('skip').hidden = false; $('skip').onclick = () => { skipped = true; audio.sfx('click'); };
  try {
    await playIntro({
      scene: g.scene, camera: g.camera, level: L, createCharacter, sfx: (n, o) => audio.sfx(n, o),
      say: (n, t, ms) => (skipped ? Promise.resolve() : say(n, t, ms)), letterbox, isSkipped: () => skipped, sparkles: g.sparkles,
    });
  } catch (e) { console.error('intro', e); }
  if (TESTMODE) console.log('intro einde na', Math.round(performance.now() - introT0), 'ms');
  $('skip').hidden = true; hideSay(); letterbox(false);
  if (game !== g) return;

  // ---- Spelen ----
  g.npcs = (L.npcs || []).map(n => safe(() => makeNpc(g.scene, n))).filter(Boolean);
  g.monsters = (L.monsterSpawns || []).map(m => safe(() => createMonster(g.scene, m.type, m.position.clone(), m.patrol))).filter(Boolean);
  g.player.ch.root.visible = true;
  respawn(true);
  snapCamera();
  state = 'play';
  audio.setScene('level');
  $('hud').hidden = false; $('ctl').hidden = false;
  updateHud();
  toast('Het Fluisterwoud');
  setTimeout(() => hint(isTouch ? 'Linkerduim: lopen · rechts slepen: camera draaien' : 'WASD/pijltjes: lopen · muis slepen: camera · spatie: springen', 5000), 1500);
  setTimeout(() => hint('Tik twee keer op SPRING voor een salto! Salto’s verslaan monsters.', 5000), 7000);
}

function disposeGame() {
  if (!game) return;
  $('tags').innerHTML = '';
  game.scene.traverse(o => { if (o.geometry && o.geometry !== orbGeo) o.geometry.dispose?.(); });
  game = null;
}

// ---------- Speler ----------
const P = { radius: 0.35, height: 1.1, speed: 6.2, accelG: 42, accelA: 16, gravity: 24, jumpV: 8.8, flipV: 8.0, stepUp: 0.45 };
function createPlayer(scene, L) {
  const ch = createCharacter({ name: 'Snuf' });
  scene.add(ch.root);
  return {
    ch, pos: L.spawn.clone(), prevY: L.spawn.y, vel: new THREE.Vector3(), yaw: L.spawnYaw ?? Math.PI,
    grounded: false, groundRef: null, coyote: 0, jumpBuf: 0, jumps: 0, flip: -1,
    hearts: 3, maxHearts: 5, inv: 0, hurt: 0, checkpoint: L.spawn.clone(), checkpointYaw: L.spawnYaw ?? Math.PI,
    stepT: 0, alive: true, talkingTo: null,
  };
}
function respawn(full) {
  const p = game.player;
  p.pos.copy(p.checkpoint); p.pos.y += 0.5; p.vel.set(0, 0, 0); p.yaw = p.checkpointYaw; p.flip = -1;
  p.grounded = false; p.inv = 1.5; p.alive = true;
  if (full) p.hearts = Math.max(p.hearts, 3);
  cam.yaw = p.yaw + Math.PI;
}

// ---------- Invoer ----------
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const input = { x: 0, z: 0, jump: false, jumpHeld: false, talk: false };
const keys = {};
addEventListener('keydown', e => {
  if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'Enter') input.talk = true;
  if (e.code === 'Escape' && (state === 'play' || state === 'pause')) togglePause();
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });

const stick = $('stick'), knob = $('knob');
let stickId = null, camId = null, sx = 0, sy = 0, lx = 0, ly = 0;
canvas.addEventListener('pointerdown', e => {
  if (state !== 'play') return;
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.5 && stickId === null) {
    stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
    stick.style.display = 'block'; stick.style.left = sx + 'px'; stick.style.top = sy + 'px';
  } else if (camId === null) { camId = e.pointerId; lx = e.clientX; ly = e.clientY; cam.dragT = 0; }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 55;
    if (l > m) { dx *= m / l; dy *= m / l; }
    knob.style.transform = `translate(${dx}px,${dy}px)`; input.x = dx / m; input.z = dy / m;
  } else if (e.pointerId === camId) {
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    cam.yaw -= dx * 0.008; cam.pitch = clamp(cam.pitch + dy * 0.005, 0.05, 1.15); cam.dragT = 0;
  }
});
function endPtr(e) {
  if (e.pointerId === stickId) { stickId = null; input.x = input.z = 0; stick.style.display = 'none'; knob.style.transform = ''; }
  if (e.pointerId === camId) camId = null;
}
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('wheel', e => { cam.dist = clamp(cam.dist + e.deltaY * 0.004, 3, 10); }, { passive: true });
const jumpB = $('jumpB');
jumpB.addEventListener('pointerdown', e => { e.preventDefault(); input.jump = true; jumpB.classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) jumpB.addEventListener(ev, () => jumpB.classList.remove('on'));
$('talkB').addEventListener('pointerdown', e => { e.preventDefault(); input.talk = true; });
$('say').addEventListener('pointerdown', () => { input.talk = true; });

// ---------- Camera ----------
const cam = { yaw: 0, pitch: 0.38, dist: 5.6, dragT: 9, pos: new THREE.Vector3(), look: new THREE.Vector3() };
function snapCamera() {
  const p = game.player;
  cam.yaw = p.yaw + Math.PI; cam.pitch = 0.38;
  placeCamera(1, true);
}
function placeCamera(dt, snap) {
  const p = game.player, c = game.camera;
  const target = tmpV.set(p.pos.x, p.pos.y + 1.05, p.pos.z);
  if (p.talkingTo) {
    // over de schouder: kijk naar het midden tussen Snuf en de spreker, vanaf de zijkant
    const n = p.talkingTo.ch.root.position;
    target.set((p.pos.x + n.x) / 2, p.pos.y + 1.1, (p.pos.z + n.z) / 2);
    const side = Math.atan2(n.x - p.pos.x, n.z - p.pos.z) + Math.PI / 2 + 0.35;
    cam.yaw += angDiff(cam.yaw, side) * Math.min(1, dt * 3); cam.pitch = damp(cam.pitch, 0.22, 3, dt);
  }
  const cp = Math.cos(cam.pitch);
  let d = p.talkingTo ? 4.2 : cam.dist;
  const want = tmpV2.set(target.x + Math.sin(cam.yaw) * cp * d, target.y + Math.sin(cam.pitch) * d, target.z + Math.cos(cam.yaw) * cp * d);
  // Niet onder de grond
  const gh = game.level.groundHeight(want.x, want.z);
  if (gh != null && want.y < gh + 0.6) want.y = gh + 0.6;
  if (snap) { cam.pos.copy(want); cam.look.copy(target); }
  else { cam.pos.lerp(want, 1 - Math.exp(-dt * 10)); cam.look.lerp(target, 1 - Math.exp(-dt * 14)); }
  c.position.copy(cam.pos);
  if (game.shake > 0) { c.position.x += (Math.random() - 0.5) * game.shake; c.position.y += (Math.random() - 0.5) * game.shake; }
  c.lookAt(cam.look);
}

// ---------- Botsingen ----------
function groundAt(L, x, z, feetY, r) {
  let best = null, ref = null;
  const h = L.groundHeight(x, z);
  if (h != null && h <= feetY + P.stepUp) { best = h; }
  for (const c of L.colliders || []) {
    if (c.type === 'box') {
      if (x > c.min.x - r * 0.5 && x < c.max.x + r * 0.5 && z > c.min.z - r * 0.5 && z < c.max.z + r * 0.5) {
        const top = c.max.y;
        if (top <= feetY + P.stepUp && (best === null || top > best)) { best = top; ref = c; }
      }
    } else if (c.type === 'cyl') {
      if (Math.hypot(x - c.x, z - c.z) < c.r + r * 0.3) {
        const top = c.y1;
        if (top <= feetY + P.stepUp && (best === null || top > best)) { best = top; ref = c; }
      }
    }
  }
  return { y: best, ref };
}
function pushOut(L, p) {
  const r = P.radius, feet = p.pos.y, head = p.pos.y + P.height;
  for (const c of L.colliders || []) {
    if (c.type === 'box') {
      if (feet >= c.max.y - P.stepUp * 0.6 || head <= c.min.y) continue;
      const cx = clamp(p.pos.x, c.min.x, c.max.x), cz = clamp(p.pos.z, c.min.z, c.max.z);
      let dx = p.pos.x - cx, dz = p.pos.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; p.pos.x += dx * k; p.pos.z += dz * k; }
      else { // midden in de doos: kortste weg naar buiten
        const opts = [[c.min.x - r - p.pos.x, 0], [c.max.x + r - p.pos.x, 0], [0, c.min.z - r - p.pos.z], [0, c.max.z + r - p.pos.z]];
        opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1])); p.pos.x += opts[0][0]; p.pos.z += opts[0][1];
      }
    } else if (c.type === 'cyl') {
      if (feet >= c.y1 - P.stepUp * 0.6 || head <= c.y0) continue;
      const dx = p.pos.x - c.x, dz = p.pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-6) { p.pos.x = c.x + dx / d * m; p.pos.z = c.z + dz / d * m; }
    }
  }
}
function ceiling(L, p) {
  if (p.vel.y <= 0) return;
  const head = p.pos.y + P.height;
  for (const c of L.colliders || []) {
    if (c.type !== 'box') continue;
    if (p.pos.x > c.min.x && p.pos.x < c.max.x && p.pos.z > c.min.z && p.pos.z < c.max.z && head > c.min.y && p.prevY + P.height <= c.min.y + 0.05) {
      p.pos.y = c.min.y - P.height; p.vel.y = 0;
    }
  }
}

// ---------- Speler-update ----------
function updatePlayer(dt) {
  const g = game, p = g.player, L = g.level;
  const talking = !!p.talkingTo;
  // invoer → wereldrichting t.o.v. camera
  let ix = input.x + ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
  let iz = input.z + ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - ((keys.KeyW || keys.ArrowUp) ? 1 : 0);
  if (keys.KeyQ) cam.yaw += dt * 2; if (keys.KeyE && false) cam.yaw -= dt * 2;
  let il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; il = 1; }
  if (talking || !p.alive) { ix = iz = 0; il = 0; }
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  const mx = rx * ix + fx * -iz, mz = rz * ix + fz * -iz;
  const sp = P.speed * (p.inWater ? 0.8 : 1);
  const acc = p.grounded ? P.accelG : P.accelA;
  const k = 1 - Math.exp(-acc * dt / 6);
  if (p.knock > 0) p.knock -= dt;
  else { p.vel.x = lerp(p.vel.x, mx * sp, k); p.vel.z = lerp(p.vel.z, mz * sp, k); }
  if (il > 0.15) p.yaw += angDiff(p.yaw, Math.atan2(mx, mz)) * Math.min(1, dt * 14);

  // springen: coyote-tijd + buffer; tweede sprong = salto
  p.coyote = p.grounded ? 0.12 : p.coyote - dt;
  if (input.jump && !talking) p.jumpBuf = 0.14;
  input.jump = false;
  p.jumpBuf -= dt;
  if (p.jumpBuf > 0) {
    if (p.coyote > 0) { p.vel.y = P.jumpV; p.grounded = false; p.coyote = 0; p.jumps = 1; p.jumpBuf = 0; audio.sfx('jump'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.1, p.pos.z), 8, [0xffd84a, 0xffffff]); }
    else if (p.jumps < 2 && p.flip < 0) { p.vel.y = P.flipV; p.jumps = 2; p.flip = 0; p.jumpBuf = 0; audio.sfx('flip'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z), 22, [0xc9a8ff, 0xff6ad5, 0x5fd8ff]); }
  }
  if (p.flip >= 0) { p.flip += dt / 0.55; if (p.flip >= 1) p.flip = -1; if (Math.random() < 0.6) g.sparkles?.trail?.(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z)); }

  // meebewegen met bewegend platform
  if (p.grounded && p.groundRef?.vel) { p.pos.x += p.groundRef.vel.x * dt; p.pos.z += p.groundRef.vel.z * dt; p.pos.y += Math.max(0, p.groundRef.vel.y * dt); }

  // zwaartekracht (sneller vallen voelt strakker)
  const grav = P.gravity * (p.vel.y < 0 ? 1.25 : 1);
  p.vel.y -= grav * dt; if (p.vel.y < -30) p.vel.y = -30;
  p.prevY = p.pos.y;
  const wasGrounded = p.grounded;

  // horizontaal + botsingen
  p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
  pushOut(L, p);
  // verticaal
  p.pos.y += p.vel.y * dt;
  ceiling(L, p);
  const gr = groundAt(L, p.pos.x, p.pos.z, Math.max(p.prevY, p.pos.y), P.radius);
  p.grounded = false;
  if (gr.y !== null) {
    const snapDown = wasGrounded && p.vel.y <= 0 && p.pos.y - gr.y < 0.55;
    if ((p.vel.y <= 0 && p.pos.y <= gr.y + 0.02) || snapDown) {
      p.pos.y = gr.y;
      if (gr.ref?.bounce) {
        p.vel.y = gr.ref.bounce; p.jumps = 1; audio.sfx('bounce');
        g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.2, p.pos.z), 26, [0xff6ad5, 0xffd84a, 0x5fd8ff]);
      } else {
        if (!wasGrounded && p.prevY - p.pos.y > 0.05) { audio.sfx('land'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.05, p.pos.z), 6, [0xc9a8ff]); }
        p.vel.y = 0; p.grounded = true; p.groundRef = gr.ref; p.jumps = 0; p.flip = -1;
      }
    }
  }
  // water: stroming, spetters, geluid
  p.inWater = false; let wd = 1e9;
  for (const s of L.streams || []) {
    try {
      const d = s.distanceTo(p.pos); if (d < wd) wd = d;
      if (s.isInside(p.pos) && p.pos.y < (L.groundHeight(p.pos.x, p.pos.z) ?? -99) + 0.4) {
        p.inWater = true; const f = s.flowDir(p.pos); p.pos.x += f.x * 1.1 * dt; p.pos.z += f.z * 1.1 * dt;
      }
    } catch {}
  }
  audio.setWater(clamp(1 - wd / 28, 0, 1));
  // waterval: luider hoe dichterbij (3D-afstand tot de val)
  let fd = 1e9;
  for (const s of L.streams || []) for (const f of s.waterfalls || []) {
    const mx = (f.top.x + f.bottom.x) / 2, my = (f.top.y + f.bottom.y) / 2, mz = (f.top.z + f.bottom.z) / 2;
    const d = Math.hypot(p.pos.x - mx, (p.pos.y - my) * 0.5, p.pos.z - mz); if (d < fd) fd = d;
  }
  audio.setWaterfall?.(clamp(1 - fd / 30, 0, 1));
  const hs = Math.hypot(p.vel.x, p.vel.z);
  if (p.grounded && hs > 1) {
    p.stepT -= dt * hs;
    if (p.stepT <= 0) {
      p.stepT = 2.2;
      if (p.inWater) { audio.sfx('splash'); g.drops?.splash?.(tmpV.set(p.pos.x, p.pos.y + 0.05, p.pos.z), 10, 0.8); }
      else audio.sfx('step');
    }
  }
  if (!wasGrounded && p.grounded && p.inWater) g.drops?.splash?.(tmpV.set(p.pos.x, p.pos.y + 0.05, p.pos.z), 30, 1.4);

  // val in het ravijn
  if (p.pos.y < L.killY) { loseHeart(null, true); }

  p.inv -= dt; p.hurt = Math.max(0, p.hurt - dt * 2);
  // animatie
  p.ch.root.position.copy(p.pos);
  p.ch.root.rotation.y = p.yaw;
  p.ch.root.visible = p.inv > 0 ? Math.sin(performance.now() / 50) > -0.4 : true;
  p.ch.update(dt, { speed: hs, grounded: p.grounded, vy: p.vel.y, flip: p.flip, talking: talking && p.talkingTo?.snufSpeaks, hurt: p.hurt, wave: false, carried: false, celebrate: state === 'win' });
}

function loseHeart(dir, fell) {
  const p = game.player;
  if (!fell && p.inv > 0) return;
  p.hearts--; p.hurt = 1; p.inv = 1.6; game.shake = 0.35;
  audio.sfx('hurt'); flashHurt();
  if (dir && !fell) { p.vel.x = dir.x * 8; p.vel.z = dir.z * 8; p.vel.y = 6; p.knock = 0.3; p.grounded = false; }
  updateHud();
  if (p.hearts <= 0) { gameOver(); return; }
  if (fell) { toast('Oeps!'); respawn(false); }
}
function flashHurt() { const h = $('hurt'); h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 220); }

// ---------- Monsters ----------
const monsterCtx = {
  playerPos: new THREE.Vector3(), playerAlive: true,
  groundHeight: (x, z) => game.level.groundHeight(x, z),
  sparkles: null,
  onHitPlayer: (m, dir) => { if (game.player.flip >= 0) return; loseHeart(dir || new THREE.Vector3(0, 0, 1)); },
  sfx: (n, o) => audio.sfx(n, o),
};
function updateMonsters(dt, t) {
  const g = game, p = g.player;
  monsterCtx.playerPos.copy(p.pos); monsterCtx.playerAlive = p.alive && state === 'play' && !p.talkingTo; monsterCtx.sparkles = g.sparkles;
  for (let i = g.monsters.length - 1; i >= 0; i--) {
    const m = g.monsters[i];
    try { m.update(dt, t, monsterCtx); } catch (e) { console.warn('monster', e); g.monsters.splice(i, 1); continue; }
    if (m.removed) { g.monsters.splice(i, 1); continue; }
    if (!m.alive) continue;
    const dx = p.pos.x - m.pos.x, dz = p.pos.z - m.pos.z, dxz = Math.hypot(dx, dz);
    const top = m.pos.y + (m.height || 1);
    // salto = superaanval
    if (p.flip >= 0 && dxz < (m.radius || 0.5) + 0.75 && p.pos.y < top + 0.5 && p.pos.y + P.height > m.pos.y) {
      killMonster(m, dx, dz); continue;
    }
    // erop springen
    if (p.vel.y < 0 && dxz < (m.radius || 0.5) + 0.3 && p.prevY >= top - 0.35 && p.pos.y <= top + 0.15) {
      if (m.stompable !== false) { killMonster(m, dx, dz); p.vel.y = 9; p.jumps = 1; audio.sfx('stomp'); }
      else loseHeart(new THREE.Vector3(dx, 0, dz).normalize());
    }
  }
}
function killMonster(m, dx, dz) {
  try { m.kill(new THREE.Vector3(-dx, 0, -dz).normalize()); } catch {}
  game.stats.ko++; audio.sfx('monsterDie');
  game.sparkles?.burst?.(tmpV.set(m.pos.x, m.pos.y + 0.5, m.pos.z), 30, [0xffd84a, 0xff6ad5, 0x5fd8ff]);
  game.shake = Math.max(game.shake, 0.15);
}

// ---------- Bolletjes, checkpoints, NPC's, doel ----------
function updatePickups(dt, t) {
  const g = game, p = g.player;
  for (const o of g.orbs) {
    if (o.taken) continue;
    o.g.position.y = o.base.y + Math.sin(t * 2.2 + o.phase) * 0.18;
    o.g.rotation.y += dt * 1.5;
    if (o.g.position.distanceTo(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z)) < 1.05) {
      o.taken = true; o.g.visible = false; g.stats.orbs++;
      if (p.hearts < p.maxHearts) { p.hearts++; toast('+1 leven ♥', 900); } else toast('Magie! ✦', 900);
      audio.sfx('orb'); g.sparkles?.burst?.(o.g.position, 40, [0xff7ad9, 0xffffff, 0xffd84a]); updateHud();
    }
  }
  for (const cp of g.checkpoints) {
    cp.gem.rotation.y += dt * 2; cp.gem.position.y = 1.75 + Math.sin(t * 2) * 0.1;
    if (!cp.active && Math.hypot(p.pos.x - cp.position.x, p.pos.z - cp.position.z) < (cp.radius || 2.5)) {
      cp.active = true; cp.gemMat.color.set(0xffd84a); cp.gemMat.emissive.set(0xffa020); cp.gemMat.emissiveIntensity = 1.4;
      cp.beam.material.color.set(0xffd84a); cp.beam.material.opacity = 0.14;
      p.checkpoint.copy(cp.position); p.checkpointYaw = p.yaw;
      audio.sfx('checkpoint'); toast('Checkpoint!'); g.sparkles?.burst?.(tmpV.copy(cp.position).setY(cp.position.y + 1.8), 50, [0xffd84a, 0xffffff]);
    }
  }
  // NPC's
  let near = null, nd = 3.2;
  for (const n of g.npcs) {
    const d = Math.hypot(p.pos.x - n.ch.root.position.x, p.pos.z - n.ch.root.position.z);
    const look = d < 7 ? Math.atan2(p.pos.x - n.ch.root.position.x, p.pos.z - n.ch.root.position.z) : n.yaw0;
    n.ch.root.rotation.y += angDiff(n.ch.root.rotation.y, look) * Math.min(1, dt * 4);
    n.ch.update(dt, { speed: 0, grounded: true, vy: 0, flip: -1, talking: n.talking, hurt: 0, wave: d < 7 && !n.talked && !n.talking, carried: false, celebrate: false });
    if (d < nd) { nd = d; near = n; }
  }
  const tb = $('talkB');
  tb.hidden = !near || !!p.talkingTo;
  if (input.talk) {
    input.talk = false;
    if (p.talkingTo) advanceTalk();
    else if (near) startTalk(near);
  }
  // doel
  const goal = g.level.goal;
  if (goal && state === 'play' && Math.hypot(p.pos.x - goal.position.x, p.pos.z - goal.position.z) < (goal.radius || 4) && Math.abs(p.pos.y - goal.position.y) < 6) win();
}
function startTalk(n) {
  const p = game.player; p.talkingTo = n; $('hint').style.opacity = 0;
  p.yaw = Math.atan2(n.ch.root.position.x - p.pos.x, n.ch.root.position.z - p.pos.z); n.talking = true; n.talked = true; n.line = 0;
  n.tag.querySelector('i').style.visibility = 'hidden';
  showSay(n.name, n.lines[0] || 'Hoi Snuf!', true);
}
function advanceTalk() {
  const p = game.player, n = p.talkingTo; n.line++;
  if (n.line >= n.lines.length) { n.talking = false; p.talkingTo = null; hideSay(); return; }
  showSay(n.name, n.lines[n.line], true);
}

// ---------- HUD ----------
function updateHud() {
  if (!game) return;
  const p = game.player;
  $('hearts').innerHTML = '♥'.repeat(Math.max(0, p.hearts)) + '<span class="e">' + '♥'.repeat(Math.max(0, p.maxHearts - p.hearts)) + '</span>';
  $('orbs').textContent = '✦ ' + game.stats.orbs + '/' + game.orbs.length;
}
const projV = new THREE.Vector3();
function updateTags() {
  const g = game;
  for (const n of g.npcs) {
    projV.copy(n.ch.root.position); projV.y += 1.55; projV.project(g.camera);
    const d = n.ch.root.position.distanceTo(g.player.pos);
    const vis = projV.z < 1 && d < 22;
    n.tag.style.display = vis ? 'block' : 'none';
    if (vis) { n.tag.style.left = (projV.x * 0.5 + 0.5) * innerWidth + 'px'; n.tag.style.top = (-projV.y * 0.5 + 0.5) * innerHeight + 'px'; n.tag.style.opacity = clamp(1.4 - d / 16, 0, 1); }
  }
}

// ---------- Einde ----------
function gameOver() {
  state = 'over'; game.player.alive = false; audio.sfx('gameover');
  $('ctl').hidden = true; $('over').hidden = false;
}
$('retryB').onclick = () => { audio.sfx('click'); $('over').hidden = true; game.player.hearts = 3; respawn(true); updateHud(); state = 'play'; $('ctl').hidden = false; };
$('overMapB').onclick = () => { audio.sfx('click'); $('over').hidden = true; enterMenu(true); };
function win() {
  state = 'win'; audio.sfx('win'); hideSay();
  const s = game.stats, m = Math.floor(s.t / 60), sec = Math.floor(s.t % 60);
  $('wsTime').textContent = m + ':' + String(sec).padStart(2, '0'); $('wsOrbs').textContent = s.orbs; $('wsKo').textContent = s.ko;
  $('winT').textContent = 'De reuzenvogel vloog met Pip door de magische poort… Volgende halte: de Kristalgrotten!';
  game.sparkles?.burst?.(tmpV.copy(game.player.pos).setY(game.player.pos.y + 1), 80, [0xffd84a, 0xff6ad5, 0x5fd8ff, 0xffffff]);
  const best = store.get('best1', 0); if (!best || s.t < best) store.set('best1', s.t);
  store.set('done1', true);
  $('ctl').hidden = true;
  setTimeout(() => { $('win').hidden = false; }, 1600);
}
$('winMapB').onclick = () => { audio.sfx('click'); $('win').hidden = true; enterMenu(true); };

// ---------- Pauze ----------
function togglePause() {
  if (state === 'play') { state = 'pause'; $('pause').hidden = false; }
  else if (state === 'pause') { state = 'play'; $('pause').hidden = true; }
}
$('pauseB').onclick = () => { audio.sfx('click'); togglePause(); };
$('resumeB').onclick = () => { audio.sfx('click'); togglePause(); };
$('mapB').onclick = () => { audio.sfx('click'); $('pause').hidden = true; enterMenu(true); };
function soundLabel() { $('soundB').textContent = 'Geluid: ' + (audio.muted ? 'uit' : 'aan'); }
$('soundB').onclick = () => { audio.start(); audio.setMuted(!audio.muted); soundLabel(); };

// ---------- Hoofdlus ----------
const clock = new THREE.Clock();
let tAll = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20); tAll += dt;
  if (state === 'title' || state === 'map') { try { menu?.update(dt, tAll); } catch (e) { console.warn(e); } }
  if (game && (state === 'play' || state === 'intro' || state === 'win' || state === 'over')) {
    const g = game;
    try { g.level.update?.(dt, tAll, state === 'intro' || !g.player ? g.camera.position : g.player.pos); } catch (e) { console.warn('level.update', e); }
    try { g.sky?.update?.(dt, tAll); } catch {}
    g.sparkles?.update?.(dt); g.drops?.update?.(dt);
    if (state === 'play' || state === 'win' || state === 'over') {
      if (state === 'play') g.stats.t += dt;
      // twee substappen voor stabiele botsingen
      const n = dt > 1 / 45 ? 2 : 1;
      for (let i = 0; i < n; i++) updatePlayer(dt / n);
      updateMonsters(dt, tAll);
      updatePickups(dt, tAll);
      // camera volgt achter Snuf als je niet zelf draait (MMO-stijl)
      cam.dragT += dt;
      const moving = Math.hypot(g.player.vel.x, g.player.vel.z) > 1.5;
      if (cam.dragT > 1.2 && moving && camId === null) cam.yaw += angDiff(cam.yaw, g.player.yaw + Math.PI) * Math.min(1, dt * 1.6);
      g.shake = Math.max(0, g.shake - dt);
      placeCamera(dt);
      updateTags();
      // licht en schaduw volgen Snuf
      const pp = g.player.pos;
      g.moon.position.set(pp.x - 12, pp.y + 30, pp.z + 8); g.moon.target.position.copy(pp);
      g.heroLight.position.set(pp.x, pp.y + 2.2, pp.z + 0.6);
    }
  }
  adaptQuality(dt);
  renderer.render(view.scene, view.camera);
}

// Automatische kwaliteit: haperde het beeld, dan scherpte en schaduwen omlaag
let qAcc = 0, qN = 0, qLevel = 0;
function adaptQuality(dt) {
  if (TESTMODE || state !== 'play') return;
  qAcc += dt; qN++;
  if (qN < 90) return;
  const avg = qAcc / qN; qAcc = 0; qN = 0;
  if (avg > 1 / 38 && qLevel < 3) {
    qLevel++;
    if (qLevel === 1) renderer.setPixelRatio(Math.min(devicePixelRatio, 1.15));
    if (qLevel === 2) { renderer.shadowMap.enabled = false; game?.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
    if (qLevel === 3) renderer.setPixelRatio(0.85);
    resize();
  }
}

// ---------- Opstarten ----------
async function boot() {
  try {
    progress(0.15, 'Snuf wakker maken…');
    await loadCharacterBase();
    progress(0.6, 'Magische jungle laten gloeien…');
    await new Promise(r => setTimeout(r, 20));
    enterMenu(false);
    progress(1, 'Klaar!');
    resize();
    $('load').hidden = true;
    frame();
  } catch (e) {
    console.error(e);
    $('loadmsg').textContent = 'Er ging iets mis bij het laden: ' + e.message;
  }
}
boot();
// Liggend spelen: probeer volledig scherm + liggende stand vast te zetten (lukt niet overal, dan blijft het draai-scherm)
async function goLandscape() {
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen && (isApp || matchMedia('(pointer: coarse)').matches)) await el.requestFullscreen({ navigationUI: 'hide' });
  } catch {}
  try { await screen.orientation?.lock?.('landscape'); } catch {}
}
async function toggleFullscreen() {
  try {
    const el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) throw new Error('geen fullscreen');
    await req.call(el, { navigationUI: 'hide' });
    try { await screen.orientation?.lock?.('landscape'); } catch {}
  } catch (e) { toast('Volledig scherm mag hier niet', 1800); hint('Tip: gebruik de app-versie van Snuf voor volledig scherm.', 4000); }
}
function fsLabel() { const on = !!(document.fullscreenElement || document.webkitFullscreenElement); $('fsB').textContent = on ? '⛶ Klein scherm' : '⛶ Volledig scherm'; $('fsPauseB').textContent = on ? 'Klein scherm' : 'Volledig scherm'; }
document.addEventListener('fullscreenchange', () => { fsLabel(); resize(); });
$('fsB').onclick = () => { audio.start(); toggleFullscreen(); };
$('fsPauseB').onclick = () => { audio.sfx('click'); toggleFullscreen(); };
$('rotOk').onclick = () => { document.body.classList.add('portrait-ok'); };
// Bij elke tik: als we niet volledig scherm zijn, probeer het (vooral voor de geïnstalleerde app, waar het altijd mag)
const isApp = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
addEventListener('pointerdown', () => {
  if (state === 'loading') return;
  if (isApp ? !document.fullscreenElement : !goLandscape.done) { goLandscape.done = true; goLandscape(); }
}, true);
// Eerste aanraking start het geluid (browsers vereisen een gebaar)
addEventListener('pointerdown', () => audio.start(), { once: true });

// Handig voor testen
window.__snuf = { get game() { return game; }, get state() { return state; }, input, cam, startLevel, enterMenu };
