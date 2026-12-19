// Snuf en de Reuzenvogel — hoofdprogramma: renderer, schermen, speler, camera, HUD.
import * as THREE from 'three';
import { audio } from './audio.js';
import * as env from './env.js';
import { loadCharacterBase, createCharacter } from './character.js';
import { buildLevel1 } from './world.js';
import { createMonster } from './monsters.js';
import { playIntro } from './cutscene.js';
import { createMenuScene, createMapCard, createTitle } from './menu.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ---------- Renderer ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const TESTMODE = new URLSearchParams(location.search).has('test');
// Kwaliteitsniveaus (0 = mooist). adaptQuality() zakt automatisch als het beeld hapert; het laatst gekozen
// niveau wordt onthouden (één stap beter dan vorige keer, zodat één slechte sessie niet alles verpest).
const QUALITY = [
  { pr: 1.5, shadows: true },
  { pr: 1.2, shadows: true },
  { pr: 1.1, shadows: false },
  { pr: 0.9, shadows: false },
];
let qLevel = 0;
try { qLevel = clamp((+localStorage.getItem('snuf_q') || 0) - 1, 0, QUALITY.length - 1); } catch {}
function applyQuality() {
  const q = QUALITY[qLevel];
  renderer.setPixelRatio(TESTMODE ? 0.5 : Math.min(devicePixelRatio, q.pr));
  renderer.shadowMap.enabled = !TESTMODE && q.shadows;
}
applyQuality();
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoft is op telefoons merkbaar duurder
const CAM_FAR = 190;                            // voorbij ~150 m is alles toch in de mist verdwenen
let view = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1, 0.1, 600) };
// Verticale kijkhoek afgeleid van de beeldverhouding: liggend op een brede telefoon (2.2–3:1) blijft de
// horizontale hoek ~95° zodat het beeld niet als een vissenoog uitrekt.
function fovFor(aspect) {
  if (aspect < 1) return 68;
  const v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(95) / 2) / aspect);
  return clamp(THREE.MathUtils.radToDeg(v), 44, 60);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  for (const cam of [view.camera, game?.camera]) if (cam) {
    cam.aspect = w / h;
    if (cam === game?.camera) cam.fov = fovFor(w / h);
    else { cam.userData.fov0 ??= cam.fov; cam.fov = w < h ? Math.max(cam.userData.fov0, 68) : cam.userData.fov0; }
    cam.updateProjectionMatrix();
  }
}
addEventListener('resize', resize);
// telefoon rechtop gedraaid tijdens het spelen → het draai-scherm komt ervoor, dus even pauzeren
addEventListener('resize', () => { if (state === 'play' && innerHeight > innerWidth && innerWidth <= 820 && !document.body.classList.contains('portrait-ok')) togglePause(); });
// Android geeft na het draaien soms pas later de juiste maten door
addEventListener('orientationchange', () => { resize(); setTimeout(resize, 250); setTimeout(resize, 700); });
window.visualViewport?.addEventListener('resize', () => resize());

// ---------- Opslag (voortgang) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('snuf_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('snuf_' + k, JSON.stringify(v)); } catch {} },
};

// ---------- UI helpers ----------
const ui = $('ui');
// Toasts in een wachtrij: een nieuwe melding verdringt een oude pas als die even te zien was
let toastT = 0, toastQ = [], toastBusy = false, toastShownAt = 0;
function toast(text, ms = 1400) {
  if (toastQ.length && toastQ[toastQ.length - 1].text === text) return;
  toastQ.push({ text, ms }); if (toastQ.length > 3) toastQ.shift();
  if (!toastBusy) nextToast();
  else if (performance.now() - toastShownAt > 600) { clearTimeout(toastT); nextToast(); }
}
function nextToast() {
  const t = $('toast'), item = toastQ.shift();
  if (!item) { toastBusy = false; t.classList.remove('on'); return; }
  toastBusy = true; toastShownAt = performance.now();
  t.textContent = item.text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  toastT = setTimeout(() => { t.classList.remove('on'); toastT = setTimeout(nextToast, 250); }, toastQ.length ? Math.min(item.ms, 800) : item.ms);
}
function clearToasts() { toastQ = []; clearTimeout(toastT); toastBusy = false; $('toast').classList.remove('on'); }
let hintT = 0;
function hint(text, ms = 4000) { if (game?.player?.talkingTo || state !== 'play' || game?.sniff?.anim >= 0 || game?.trip > 0) return; const h = $('hint'); h.textContent = text; h.style.opacity = 1; clearTimeout(hintT); hintT = setTimeout(() => (h.style.opacity = 0), ms); }
function clearHint() { clearTimeout(hintT); $('hint').style.opacity = 0; }
// Kort zwart beeld (bij terugzetten na een val)
function fadeFlash(color = '#05031a', ms = 550) { const f = $('fade'); f.style.background = color; f.style.transition = 'none'; f.style.opacity = 1; void f.offsetWidth; f.style.transition = `opacity ${ms}ms ease-out`; f.style.opacity = 0; }
function letterbox(on) { $('lbT').classList.toggle('on', on); $('lbB').classList.toggle('on', on); }

// Spraakballon met typemachine-effect
let sayJob = 0, sayTyping = false, sayText = '';
function showSay(name, text, more) {
  const job = ++sayJob;
  sayText = text; sayTyping = true;
  $('say').hidden = false; $('sayN').textContent = name; $('sayT').textContent = ''; $('sayM').textContent = more ? 'Tik om verder te gaan ▸' : '';
  // hoogte vastzetten op de volledige tekst, zodat de ballon niet groeit tijdens het typen
  $('sayT').style.minHeight = ''; $('sayT').textContent = text; $('sayT').style.minHeight = $('sayT').offsetHeight + 'px'; $('sayT').textContent = '';
  let i = 0;
  const tick = () => {
    if (job !== sayJob) return;
    i += 2; $('sayT').textContent = text.slice(0, i);
    if (i % 6 === 0) audio.sfx('talk', { pitch: name === 'Snuf' ? 0.85 : 1 + (name.length % 4) * 0.12 });
    if (i < text.length) setTimeout(tick, 28); else sayTyping = false;
  };
  tick();
}
function finishSay() { sayJob++; sayTyping = false; $('sayT').textContent = sayText; }
function hideSay() { sayJob++; sayTyping = false; $('say').hidden = true; $('ctl').classList.remove('talking'); }
function say(name, text, ms = 2600) {
  // tijdens een gesprek met een poppetje niet ertussendoor praten
  if (state === 'play' && game?.player?.talkingTo) return Promise.resolve();
  showSay(name, text, false); const job = sayJob;
  return new Promise(r => setTimeout(() => { if (job === sayJob && !(game?.player?.talkingTo)) $('say').hidden = true; r(); }, ms));
}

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

function buildGameScene(villageMod) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1a1450, 0.014);
  scene.background = new THREE.Color(0x0c0a2a);
  const camera = new THREE.PerspectiveCamera(fovFor(innerWidth / innerHeight), innerWidth / innerHeight, 0.1, CAM_FAR);
  scene.add(new THREE.HemisphereLight(0x9a8cff, 0x22104a, 1.0));
  scene.add(new THREE.AmbientLight(0x3a2a7a, 0.35));
  const moon = new THREE.DirectionalLight(0xc8c0ff, 1.6);
  moon.position.set(-12, 30, 8); moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  // strak schaduwkader rond Snuf: 28×28 m, licht staat ~33 m weg
  Object.assign(moon.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 10, far: 60 });
  moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);
  // Zacht licht rond Snuf zodat hij altijd goed te zien is
  const heroLight = new THREE.PointLight(0xffd6ff, 6, 9, 1.6);
  scene.add(heroLight);

  let level;
  try { level = buildLevel1(scene, env); }
  catch (e) { console.error('level', e); level = fallbackLevel(scene); }
  if (!level.killY && level.killY !== 0) level.killY = -15;
  // Zwammendorp (js/village.js) erbij: eigen grond binnen contains(), colliders en praatbare dorpelingen samenvoegen
  let village = null;
  if (typeof villageMod?.buildVillage === 'function') {
    try { village = villageMod.buildVillage(scene, env, { createCharacter }); }
    catch (e) { console.error('village', e); village = null; }
  }
  if (village) {
    const worldGH = level.groundHeight.bind(level);
    level.groundHeight = (x, z) => {
      try { if (village.contains(x, z)) { const h = village.groundHeight(x, z); if (h != null && !Number.isNaN(h)) return h; } } catch {}
      return worldGH(x, z);
    };
    level.colliders = (level.colliders || []).concat(village.colliders || []);
    level.npcs = (level.npcs || []).concat(village.npcs || []);
    level.interiors = village.interiors || [];
    // dorpsgeluiden → bestaande effecten, alleen als Snuf in de buurt is
    const VS = { creak: ['whoosh', { }], thud: ['land', {}], pop: ['orb', {}], grow: ['orb', {}], splash: ['splash', {}], meow: ['talk', { pitch: 2.2 }] };
    village.onSound = (name, pos) => {
      const m = VS[name]; if (!m) return;
      const pp = game?.player?.pos; if (pp && pos && pp.distanceTo(pos) > 22) return;
      audio.sfx(m[0], m[1]);
    };
  }
  // Lucht toevoegen als het level er zelf geen heeft
  let sky = null;
  if (!scene.userData.hasSky && !level.sky) { try { sky = env.createSky(scene); } catch (e) { console.warn(e); } }
  const sparkles = level.sparkles || safe(() => env.createSparkles(scene, { max: 500 }));
  const drops = safe(() => env.createWaterDrops(scene, { max: 400 }));
  return { scene, camera, moon, heroLight, level, village, sky, sparkles, drops };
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
let glowTex = null, orbGlowMat = null;
// klein wit hartje voor op het bolletje: één samengevoegde geometrie (= 1 draw call per bolletje i.p.v. 3)
const heartGeo = mergeGeometries([
  new THREE.SphereGeometry(0.07, 10, 8).translate(-0.05, 0.03, 0.3),
  new THREE.SphereGeometry(0.07, 10, 8).translate(0.05, 0.03, 0.3),
  new THREE.ConeGeometry(0.1, 0.13, 10).rotateZ(Math.PI).translate(0, -0.05, 0.3),
].map(g => g.toNonIndexed()));
const heartMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const SHARED = new Set([orbGeo, orbMat, heartGeo, heartMat]);   // niet weggooien bij disposeGame
function makeOrb(scene, pos) {
  const g = new THREE.Group(); g.position.copy(pos);
  const core = new THREE.Mesh(orbGeo, orbMat); g.add(core);
  if (!glowTex) { glowTex = safe(() => env.makeGlowTexture('rgba(255,200,240,1)', 'rgba(255,80,200,0)')); if (glowTex) SHARED.add(glowTex); }
  if (glowTex && !orbGlowMat) { orbGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xff9ae6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); SHARED.add(orbGlowMat); }
  if (orbGlowMat) { const s = new THREE.Sprite(orbGlowMat); s.scale.setScalar(1.6); g.add(s); }
  g.add(new THREE.Mesh(heartGeo, heartMat));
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

// ----- Afstandscullen van NPC's/monsters -----
// Elk personage is ~40 meshes; ver weg (achter de mist of buiten beeld) tekenen we ze niet en slaan we de
// animatie over. Schaduw werpen alleen dichtbij. Hysterese voorkomt knipperen op de grens.
const CULL_FAR = 44, CULL_NEAR = 38, SHADOW_R = 15;
function makeActor(root, shadows = true) {
  const meshes = [];
  if (shadows) root.traverse(o => { if ((o.isMesh || o.isSkinnedMesh) && o.castShadow) meshes.push(o); });   // alleen wat het model zelf al liet schaduwen
  return { root, meshes, near: true, shadow: null };
}
// geeft true terug als het personage actief (dichtbij) is
function cullActor(a, pos, px, pz) {
  const d = Math.hypot(pos.x - px, pos.z - pz);
  if (a.near ? d > CULL_FAR : d < CULL_NEAR) { a.near = !a.near; a.root.visible = a.near; }
  const sh = a.near && d < SHADOW_R;
  if (sh !== a.shadow) { a.shadow = sh; for (const m of a.meshes) m.castShadow = sh; }
  return a.near;
}

// ----- NPC's -----
function makeNpc(scene, data) {
  const ch = createCharacter({ hoodie: data.hoodie, scarf: data.scarf, hair: data.hair, skin: data.skin, scale: data.scale || 0.6, name: data.name });
  ch.root.position.copy(data.position); ch.root.rotation.y = data.yaw || 0;
  scene.add(ch.root);
  const tag = document.createElement('div'); tag.className = 'tag'; tag.innerHTML = '<i>!</i><span></span>';
  tag.querySelector('span').textContent = data.name; $('tags').appendChild(tag);
  return { ...data, ch, tag, talked: false, talking: false, yaw0: data.yaw || 0, actor: makeActor(ch.root) };
}

// ----- Start van het level -----
let starting = false;
async function startLevel() {
  if (starting) return;          // dubbel tikken op "Speel" start niet twee keer
  starting = true;
  try { await startLevelInner(); } finally { starting = false; }
}
async function startLevelInner() {
  state = 'intro'; $('fsB').hidden = true;
  try { title?.hide(); mapCard?.hide(); } catch {}
  $('load').hidden = false; progress(0.2, 'Fluisterwoud opbouwen…');
  // dorp-module is optioneel: ontbreekt hij of gaat er iets mis, dan speelt het level gewoon zonder dorp
  const villageMod = await import('./village.js').catch(e => { console.warn('village.js niet geladen', e); return null; });
  disposeGame();
  const g = buildGameScene(villageMod);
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
  g.camIndex = safe(() => buildCamIndex(g.scene, L));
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
  $('skip').hidden = true; $('skip').onclick = null; hideSay(); letterbox(false);   // onclick-closure hield anders het hele level vast
  if (game !== g) return;

  // ---- Spelen ----
  g.npcs = (L.npcs || []).map(n => safe(() => makeNpc(g.scene, n))).filter(Boolean);
  safe(() => setupSniff(g));
  safe(() => setupDealer(g));
  // monsters.js laat zelf alleen het hoofdmesh schaduw werpen; wij cullen ze wel strenger (40 m i.p.v. 72 m)
  g.monsters = (L.monsterSpawns || []).map(m => safe(() => {
    const mo = createMonster(g.scene, m.type, m.position.clone(), m.patrol);
    if (mo.root) mo.actor = makeActor(mo.root, false);
    return mo;
  })).filter(Boolean);
  g.player.ch.root.visible = true;
  setupProgress(L, g.checkpoints);
  input.talk = input.jump = false; endAllPointers();
  respawn(true);
  snapCamera();
  state = 'play';
  audio.setScene('level');
  $('hud').hidden = false; $('ctl').hidden = false;
  updateHud();
  toast('Het Fluisterwoud');
  qWarm = 3;
  const h1 = setTimeout(() => game === g && hint(isTouch ? 'Linkerduim: lopen · rechts slepen: camera draaien' : 'WASD/pijltjes: lopen · muis slepen: camera · spatie: springen', 5000), 1500);
  const h2 = setTimeout(() => game === g && hint('Tik in de lucht nóg een keer op SPRING voor een salto! Salto’s verslaan monsters.', 5000), 7500);
  g.timers = [h1, h2];
}

// Alles van het level opruimen (geometrie, materialen, texturen, DOM-labels), zodat terug naar de kaart
// en opnieuw starten geen geheugen lekt.
function disposeGame() {
  stopTripVisuals();
  $('c').style.filter = ''; $('shop').hidden = true;
  if (!game) return;
  const g = game; game = null;
  for (const t of g.timers || []) clearTimeout(t);
  monsterCtx.sparkles = null; monsterCtx.lastMonster = null;
  $('tags').innerHTML = '';
  clearToasts(); clearHint(); hideSay();
  $('talkB').hidden = true; endAllPointers();
  for (const m of g.monsters || []) try { m.dispose?.(); } catch {}
  for (const n of g.npcs || []) try { n.ch.dispose?.(); } catch {}
  try { g.player?.ch.dispose?.(); } catch {}
  try { g.level?.dispose?.(); } catch {}
  try { g.village?.dispose?.(); } catch {}
  const mats = new Set(), texs = new Set(), geos = new Set();
  g.scene.traverse(o => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
  });
  for (const m of mats) {
    for (const k in m) { const v = m[k]; if (v && v.isTexture) texs.add(v); }
    if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (v && v.isTexture) texs.add(v); }
  }
  if (g.scene.background?.isTexture) texs.add(g.scene.background);
  for (const s of [geos, mats, texs]) for (const x of s) if (!SHARED.has(x)) try { x.dispose(); } catch {}
  g.moon.shadow.map?.dispose(); g.moon.shadow.map = null;
  g.scene.clear();
  renderer.renderLists.dispose();
}

// ---------- Speler ----------
const P = { radius: 0.35, height: 1.1, speed: 6.2, accelG: 42, accelA: 16, gravity: 24, jumpV: 8.8, flipV: 8.0, stepUp: 0.45 };
function createPlayer(scene, L) {
  const ch = createCharacter({ name: 'Snuf' });
  scene.add(ch.root);
  return {
    ch, pos: L.spawn.clone(), prevY: L.spawn.y, vel: new THREE.Vector3(), yaw: L.spawnYaw ?? Math.PI,
    grounded: false, groundRef: null, coyote: 0, jumpBuf: 0, jumps: 0, flip: -1,
    hearts: 3, maxHearts: 5, inv: 0, hurt: 0, checkpoint: L.spawn.clone(), checkpointYaw: L.spawnYaw ?? Math.PI, cpIndex: -1,
    stepT: 0, alive: true, talkingTo: null, knock: 0, fwd: 0, inWater: false,
  };
}
function respawn(full) {
  const p = game.player;
  p.pos.copy(p.checkpoint); p.pos.y += 0.5; p.vel.set(0, 0, 0); p.yaw = p.checkpointYaw; p.flip = -1;
  p.grounded = false; p.groundRef = null; p.inv = 1.5; p.alive = true; p.knock = 0; p.jumps = 0; p.jumpBuf = 0; p.portalCd = 1; p.portalLock = true;
  if (full) p.hearts = Math.max(p.hearts, 3);
  if (p.talkingTo) { p.talkingTo.talking = false; p.talkingTo = null; hideSay(); }
  snapCamera();
}

// ---------- Invoer ----------
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const input = { x: 0, z: 0, jump: false, jumpHeld: false, talk: false, sniff: false };
const keys = {};
addEventListener('keydown', e => {
  if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'Enter') { input.talk = true; input.sniff = true; }
  if (e.code === 'Escape' && (state === 'play' || state === 'pause')) togglePause();
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });

// Zwevende joystick (linkerhelft): dode zone, zachte responscurve, en de voet schuift mee als de duim
// verder gaat dan de rand — zo kun je meteen de andere kant op zonder eerst terug te schuiven.
const stick = $('stick'), knob = $('knob');
const STICK_R = 52, DEAD = 0.14;
let stickId = null, camId = null, sx = 0, sy = 0, lx = 0, ly = 0;
let tapId = null, tapX = 0, tapY = 0, tapT = 0;
canvas.addEventListener('pointerdown', e => {
  if (state !== 'play') return;
  if (game?.player?.talkingTo) { tapId = e.pointerId; tapX = e.clientX; tapY = e.clientY; tapT = performance.now(); }
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && stickId === null) {
    stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
    stick.style.display = 'block'; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; knob.style.transform = '';
  } else if (camId === null) { camId = e.pointerId; lx = e.clientX; ly = e.clientY; cam.dragT = 0; }
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - sx, dy = e.clientY - sy; let l = Math.hypot(dx, dy);
    if (l > STICK_R) { // voet volgt de duim
      const k = (l - STICK_R) / l; sx += dx * k; sy += dy * k; dx = e.clientX - sx; dy = e.clientY - sy; l = STICK_R;
      stick.style.left = sx + 'px'; stick.style.top = sy + 'px';
    }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const n = l / STICK_R, m = n < DEAD ? 0 : Math.pow((n - DEAD) / (1 - DEAD), 1.25);
    input.x = l > 0 ? dx / l * m : 0; input.z = l > 0 ? dy / l * m : 0;
  } else if (e.pointerId === camId) {
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    // gevoeligheid t.o.v. schermgrootte: een halve schermbreedte slepen ≈ 150° draaien
    const s = 5.2 / Math.max(500, innerWidth);
    cam.yaw -= dx * s; cam.pitch = clamp(cam.pitch + dy * s * 0.75, 0.02, 1.15); cam.dragT = 0;
  }
});
function endPtr(e) {
  if (e.pointerId === stickId) { stickId = null; input.x = input.z = 0; stick.style.display = 'none'; knob.style.transform = ''; }
  if (e.pointerId === camId) camId = null;
  // korte tik op het beeld tijdens een gesprek = verder
  if (e.pointerId === tapId) {
    tapId = null;
    if (e.type === 'pointerup' && performance.now() - tapT < 350 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 14 && game?.player?.talkingTo) input.talk = true;
  }
}
function endAllPointers() { stickId = camId = tapId = null; input.x = input.z = 0; stick.style.display = 'none'; knob.style.transform = ''; }
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('lostpointercapture', endPtr);
canvas.addEventListener('wheel', e => { cam.dist = clamp(cam.dist + e.deltaY * 0.004, 3, 10); }, { passive: true });
const jumpB = $('jumpB');
jumpB.addEventListener('pointerdown', e => { e.preventDefault(); input.jump = true; jumpB.classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) jumpB.addEventListener(ev, () => jumpB.classList.remove('on'));
$('talkB').addEventListener('pointerdown', e => { e.preventDefault(); input.talk = true; });
$('sniffB').addEventListener('pointerdown', e => { e.preventDefault(); input.sniff = true; });
$('say').addEventListener('pointerdown', () => { input.talk = true; });

// ---------- Camera ----------
// Opbouw: een "focus"-punt volgt Snuf (gedempt; verticaal rustig tijdens sprongen), de camera staat op
// yaw/pitch/afstand daarvan. Draaien met de vinger werkt direct (geen vertraging), alleen de focus is gedempt.
// Botsing: lijn focus→camera tegen terrein (groundHeight) en grote colliders; de camera schuift dan snel naar
// binnen en daarna rustig weer naar buiten.
const CAM_PITCH0 = 0.34;
const cam = { yaw: 0, pitch: CAM_PITCH0, dist: 5.4, dragT: 9, pos: new THREE.Vector3(), look: new THREE.Vector3(),
  curDist: 5.4, focusY: 0, ahead: new THREE.Vector3(), lastHit: 0 };
function snapCamera() {
  const p = game.player;
  cam.yaw = p.yaw + Math.PI; cam.pitch = CAM_PITCH0; cam.dragT = 9;
  cam.focusY = p.pos.y; cam.ahead.set(0, 0, 0); cam.curDist = cam.dist;
  placeCamera(1, true);
}
// Hoe ver mag de camera van o (richting d, eenheidsvector) staan voordat er iets tussen zit?
const _cc = new THREE.Vector3();
function camClearance(o, d, maxD) {
  const L = game.level; let t = maxD;
  // 1) terrein: bemonster de lijn, verfijn met bisectie
  const N = 12; let prev = 0;
  for (let i = 1; i <= N; i++) {
    const s = maxD * i / N;
    const gh = L.groundHeight(o.x + d.x * s, o.z + d.z * s);
    if (gh != null && o.y + d.y * s < gh + 0.35) {
      let a = prev, b = s;
      for (let k = 0; k < 4; k++) { const m = (a + b) / 2, h = L.groundHeight(o.x + d.x * m, o.z + d.z * m); if (h != null && o.y + d.y * m < h + 0.35) b = m; else a = m; }
      t = a; break;
    }
    prev = s;
  }
  // 2) colliders (dozen en cilinders), iets opgeblazen zodat het near-plane er niet in snijdt
  const pad = 0.25, ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9);
  const ex = o.x + d.x * maxD, ez = o.z + d.z * maxD;
  for (const c of collidersNear(L, Math.min(o.x, ex) - 1, Math.min(o.z, ez) - 1, Math.max(o.x, ex) + 1, Math.max(o.z, ez) + 1)) {
    if (c.type === 'box') {
      if (c.max.y - c.min.y < 0.9 && c.max.y < o.y - 0.6) continue;            // lage dingen onder de lijn
      let t0 = ((d.x >= 0 ? c.min.x - pad : c.max.x + pad) - o.x) * ix, t1 = ((d.x >= 0 ? c.max.x + pad : c.min.x - pad) - o.x) * ix;
      const ty0 = ((d.y >= 0 ? c.min.y - pad : c.max.y + pad) - o.y) * iy, ty1 = ((d.y >= 0 ? c.max.y + pad : c.min.y - pad) - o.y) * iy;
      if (ty0 > t0) t0 = ty0; if (ty1 < t1) t1 = ty1;
      const tz0 = ((d.z >= 0 ? c.min.z - pad : c.max.z + pad) - o.z) * iz, tz1 = ((d.z >= 0 ? c.max.z + pad : c.min.z - pad) - o.z) * iz;
      if (tz0 > t0) t0 = tz0; if (tz1 < t1) t1 = tz1;
      if (t0 <= t1 && t0 > 0 && t0 < t) t = t0;                                 // t0 <= 0: focus zit erin → negeren
    } else if (c.type === 'cyl') {
      const r = c.r + pad, fx = o.x - c.x, fz = o.z - c.z;
      const a = d.x * d.x + d.z * d.z; if (a < 1e-6) continue;
      const b = fx * d.x + fz * d.z, cc = fx * fx + fz * fz - r * r;
      if (cc < 0) continue;                                                     // focus binnen de cilinder
      const disc = b * b - a * cc; if (disc < 0) continue;
      const th = (-b - Math.sqrt(disc)) / a;
      if (th <= 0 || th >= t) continue;
      const y = o.y + d.y * th;
      if (y > c.y0 - pad && y < c.y1 + pad) t = th;
      else if (d.y < 0 && y > c.y1 + pad) { const tt = (c.y1 + pad - o.y) / d.y; _cc.set(o.x + d.x * tt - c.x, 0, o.z + d.z * tt - c.z); if (tt > 0 && tt < t && _cc.x * _cc.x + _cc.z * _cc.z < r * r) t = tt; }
    }
  }
  return t;
}
// ---- Camera-botsing tegen de echte (samengevoegde) wereldmeshes ----
// groundHeight + colliders dekken niet alles (klifwanden, grote rotsen, boomwortels). Bij de start van het
// level stoppen we de driehoeken van grote, vaste meshes in de buurt van het pad in een 2D-raster (cellen van
// 3 m). Per frame testen we alleen de driehoeken in de cellen waar de cameralijn doorheen gaat.
const CELL = 3;
function buildCamIndex(scene, L) {
  const t0 = performance.now();
  const vil = game?.village;
  const near = (x, z) => {
    try { if (vil?.contains(x, z)) return true; } catch {}
    const px = L.debug?.pathX, hw = L.debug?.halfW;
    if (typeof px !== 'function') return true;
    try { return Math.abs(x - px(z)) < (typeof hw === 'function' ? hw(z) : 4) + 9; } catch { return true; }
  };
  const tris = [];                       // platte lijst: 9 floats per driehoek
  const cells = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    const m = o.material; if (!m || Array.isArray(m) || m.transparent || m.depthWrite === false || m.wireframe) return;
    const g = o.geometry, pos = g?.attributes?.position; if (!pos || pos.itemSize !== 3) return;
    const n = (g.index ? g.index.count : pos.count) / 3;
    if (n < 150) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const s = g.boundingBox.getSize(a); if (Math.max(s.x, s.y, s.z) < 6) return;
    meshes.push(o);
  });
  let id = 0;
  for (const o of meshes) {
    const g = o.geometry, pos = g.attributes.position, idx = g.index, mw = o.matrixWorld, n = (idx ? idx.count : pos.count) / 3;
    for (let i = 0; i < n; i++) {
      const i0 = idx ? idx.getX(i * 3) : i * 3, i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1, i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw); b.fromBufferAttribute(pos, i1).applyMatrix4(mw); c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
      if (!near(cx, cz)) continue;
      const x0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL);
      const z0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 64) continue;   // reuzendriehoek (bv. lucht) overslaan
      tris.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const k = gx * 100003 + gz; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(id);
      }
      id++;
    }
  }
  const idx = { tris: new Float32Array(tris), cells, stamp: new Uint32Array(id), frame: 1 };
  if (TESTMODE) console.log('camIndex', meshes.length, 'meshes,', id, 'driehoeken,', cells.size, 'cellen,', Math.round(performance.now() - t0), 'ms');
  return idx;
}
// afstand langs (o + d*t) tot de eerste driehoek, of maxD
function camIndexHit(ci, o, d, maxD) {
  if (!ci) return maxD;
  const T = ci.tris, st = ci.stamp, fr = ++ci.frame; let best = maxD;
  const steps = Math.ceil(maxD / (CELL * 0.5)) + 1;
  for (let s = 0; s <= steps; s++) {
    const t = Math.min(maxD, s * CELL * 0.5);
    const gx = Math.floor((o.x + d.x * t) / CELL), gz = Math.floor((o.z + d.z * t) / CELL);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
      if (ox && oz) continue;      // kruisje i.p.v. 3×3 is genoeg (stapgrootte = halve cel)
      const l = ci.cells.get((gx + ox) * 100003 + gz + oz); if (!l) continue;
      for (let j = 0; j < l.length; j++) {
        const i = l[j]; if (st[i] === fr) continue; st[i] = fr;
        // Möller–Trumbore
        const k = i * 9;
        const e1x = T[k + 3] - T[k], e1y = T[k + 4] - T[k + 1], e1z = T[k + 5] - T[k + 2];
        const e2x = T[k + 6] - T[k], e2y = T[k + 7] - T[k + 1], e2z = T[k + 8] - T[k + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz; if (det > -1e-7 && det < 1e-7) continue;
        const inv = 1 / det, tx = o.x - T[k], ty = o.y - T[k + 1], tz = o.z - T[k + 2];
        const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (d.x * qx + d.y * qy + d.z * qz) * inv; if (v < 0 || u + v > 1) continue;
        const th = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (th > 0.3 && th < best) best = th;
      }
    }
  }
  return best;
}

// in welk huisje (interieur-AABB van het dorp) staat Snuf?
function interiorAt(pos) {
  const list = game.level.interiors; if (!list || !list.length) return null;
  for (const r of list) if (pos.x > r.min.x && pos.x < r.max.x && pos.z > r.min.z && pos.z < r.max.z && pos.y < r.max.y && pos.y > r.min.y - 0.5) return r;
  return null;
}
const _dir = new THREE.Vector3();
function placeCamera(dt, snap) {
  const p = game.player, c = game.camera;
  const sn = game.sniff;
  if (sn && sn.anim >= 0 && sn.stand) { sniffCamera(dt); return; }
  // focus-hoogte: op de grond volgen, in de lucht pas als Snuf boven/onder een band komt (rustig bij springen)
  const want = p.grounded || p.talkingTo || state !== 'play' ? p.pos.y : clamp(cam.focusY, p.pos.y - 1.5, p.pos.y);
  cam.focusY = snap ? p.pos.y : damp(cam.focusY, want, p.grounded ? 7 : 5, dt);
  if (cam.focusY < p.pos.y - 2) cam.focusY = p.pos.y - 2;            // nooit te ver achterblijven (springbloemen)
  // een stukje vooruit kijken in de looprichting
  const ax = clamp(p.vel.x * 0.22, -1.4, 1.4), az = clamp(p.vel.z * 0.22, -1.4, 1.4);
  if (snap) cam.ahead.set(0, 0, 0); else { cam.ahead.x = damp(cam.ahead.x, p.talkingTo ? 0 : ax, 2.5, dt); cam.ahead.z = damp(cam.ahead.z, p.talkingTo ? 0 : az, 2.5, dt); }
  const target = tmpV.set(p.pos.x + cam.ahead.x, cam.focusY + 1.05, p.pos.z + cam.ahead.z);
  let d = cam.dist;
  if (p.talkingTo) {
    // over de schouder: kijk naar het midden tussen Snuf en de spreker, vanaf de zijkant
    const n = p.talkingTo.ch.root.position;
    target.set((p.pos.x + n.x) / 2, p.pos.y + 1.0, (p.pos.z + n.z) / 2);
    const side = Math.atan2(n.x - p.pos.x, n.z - p.pos.z) + Math.PI / 2 + 0.35;
    cam.yaw += angDiff(cam.yaw, side) * Math.min(1, dt * 3); cam.pitch = damp(cam.pitch, 0.2, 3, dt);
    d = 4.2;
  }
  // binnen in een huisje: camera dichterbij en binnen de muren houden
  const room = interiorAt(p.pos);
  if (room) d = Math.min(d, 3.0);
  if (snap) cam.look.copy(target); else cam.look.lerp(target, 1 - Math.exp(-dt * 12));
  const cp = Math.cos(cam.pitch);
  _dir.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  // botsing: snel naar binnen, rustig naar buiten
  const free = Math.max(1.1, Math.min(camClearance(cam.look, _dir, d), camIndexHit(game.camIndex, cam.look, _dir, d)) - 0.25);
  if (snap || free < cam.curDist) cam.curDist = snap ? free : damp(cam.curDist, free, 22, dt);
  else cam.curDist = damp(cam.curDist, free, 2.2, dt);
  cam.pos.copy(cam.look).addScaledVector(_dir, cam.curDist);
  if (room) {
    cam.pos.x = clamp(cam.pos.x, room.min.x + 0.35, room.max.x - 0.35);
    cam.pos.z = clamp(cam.pos.z, room.min.z + 0.35, room.max.z - 0.35);
    cam.pos.y = Math.min(cam.pos.y, room.max.y - 0.3);
  }
  // laatste vangnet: nooit onder de grond
  const gh = game.level.groundHeight(cam.pos.x, cam.pos.z);
  if (gh != null && cam.pos.y < gh + 0.5) cam.pos.y = gh + 0.5;
  c.position.copy(cam.pos);
  if (game.shake > 0) { c.position.x += (Math.random() - 0.5) * game.shake; c.position.y += (Math.random() - 0.5) * game.shake; }
  c.lookAt(cam.look);
}

// ---------- Botsingen ----------
// Ruimtelijk raster (4 m cellen over XZ) van alle vaste colliders, één keer opgebouwd na het laden.
// Bewegende platforms (collider met .vel) staan in een aparte lijst die altijd meedoet. Resultaten worden in
// de oorspronkelijke volgorde teruggegeven, zodat het gedrag precies gelijk is aan "alles aflopen".
const GCELL = 4;
function buildColliderGrid(list) {
  const cells = new Map(), dyn = [], big = [];
  list.forEach((c, i) => {
    c._i = i; c._q = 0;
    if (c.vel || c.tag === 'villager') { dyn.push(c); return; }   // bewegend: altijd meenemen
    let x0, x1, z0, z1;
    if (c.type === 'box') { x0 = c.min.x; x1 = c.max.x; z0 = c.min.z; z1 = c.max.z; }
    else if (c.type === 'cyl') { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
    else { big.push(c); return; }
    const gx0 = Math.floor((x0 - 1) / GCELL), gx1 = Math.floor((x1 + 1) / GCELL), gz0 = Math.floor((z0 - 1) / GCELL), gz1 = Math.floor((z1 + 1) / GCELL);
    if ((gx1 - gx0 + 1) * (gz1 - gz0 + 1) > 400) { big.push(c); return; }
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const k = gx * 73856 + gz; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(c);
    }
  });
  return { cells, dyn, big, q: 0, out: [], n: list.length };
}
const _byIndex = (a, b) => a._i - b._i;
// alle colliders waarvan de cel (x0..x1, z0..z1) raakt; gedeelde uitvoer-array (niet bewaren!)
function collidersNear(L, x0, z0, x1, z1) {
  let G = L._grid;
  const list = L.colliders || [];
  if (!G || G.n !== list.length) G = L._grid = buildColliderGrid(list);   // lijst veranderd → opnieuw
  const out = G.out; out.length = 0; const q = ++G.q;
  const gx0 = Math.floor(x0 / GCELL), gx1 = Math.floor(x1 / GCELL), gz0 = Math.floor(z0 / GCELL), gz1 = Math.floor(z1 / GCELL);
  for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
    const l = G.cells.get(gx * 73856 + gz); if (!l) continue;
    for (let i = 0; i < l.length; i++) { const c = l[i]; if (c._q !== q) { c._q = q; out.push(c); } }
  }
  for (const c of G.big) out.push(c);
  for (const c of G.dyn) out.push(c);
  if (out.length > 1) out.sort(_byIndex);
  return out;
}

function groundAt(L, x, z, feetY, r) {
  let best = null, ref = null;
  const h = L.groundHeight(x, z);
  if (h != null && h <= feetY + P.stepUp) { best = h; }
  for (const c of collidersNear(L, x - r, z - r, x + r, z + r)) {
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
const _cand = [];
function pushOut(L, p) {
  const r = P.radius, feet = p.pos.y, head = p.pos.y + P.height;
  // kopie van de lijst: pushOut verschuift p.pos tijdens de lus (zelfde kandidaten als de volledige lus binnen 1 m)
  const near = collidersNear(L, p.pos.x - r - 1, p.pos.z - r - 1, p.pos.x + r + 1, p.pos.z + r + 1);
  const cand = _cand; cand.length = 0; for (const c of near) cand.push(c);
  for (const c of cand) {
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
  for (const c of collidersNear(L, p.pos.x, p.pos.z, p.pos.x, p.pos.z)) {
    if (c.type !== 'box') continue;
    if (p.pos.x > c.min.x && p.pos.x < c.max.x && p.pos.z > c.min.z && p.pos.z < c.max.z && head > c.min.y && p.prevY + P.height <= c.min.y + 0.05) {
      p.pos.y = c.min.y - P.height; p.vel.y = 0;
    }
  }
}

// ---------- Speler-update ----------
function updatePlayer(dt) {
  const g = game, p = g.player, L = g.level;
  const talking = (g.sniff && g.sniff.anim >= 0) || !!p.talkingTo;
  // invoer → wereldrichting t.o.v. camera
  let ix = input.x + ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
  let iz = input.z + ((keys.KeyS || keys.ArrowDown) ? 1 : 0) - ((keys.KeyW || keys.ArrowUp) ? 1 : 0);
  if (keys.KeyQ) cam.yaw += dt * 2;
  let il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; il = 1; }
  if (talking || !p.alive || state !== 'play') { ix = iz = 0; il = 0; }
  // hoeveel "vooruit" de stick staat (voor de meedraaiende camera; zijwaarts/achteruit = niet meedraaien)
  p.fwd = il > 0.2 ? clamp(-iz / il, 0, 1) * il : 0;
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  const mx = rx * ix + fx * -iz, mz = rz * ix + fz * -iz;
  const sp = P.speed * (p.inWater ? 0.8 : 1) * (g.trip > 0 ? 2.3 : g.down > 0 ? 0.5 : 1) * (g.pill?.type === 'roze' ? 1.4 : g.kater > 0 ? 0.75 : 1);
  const acc = p.grounded ? P.accelG : P.accelA;
  const k = 1 - Math.exp(-acc * dt / 6);
  if (p.knock > 0) p.knock -= dt;
  else { p.vel.x = lerp(p.vel.x, mx * sp, k); p.vel.z = lerp(p.vel.z, mz * sp, k); }
  if (il > 0.15) p.yaw += angDiff(p.yaw, Math.atan2(mx, mz)) * Math.min(1, dt * 14);

  // springen: coyote-tijd + buffer; tweede sprong = salto
  p.coyote = p.grounded ? 0.12 : p.coyote - dt;
  if (input.jump && !talking && state === 'play') p.jumpBuf = 0.15;
  input.jump = false;
  p.jumpBuf -= dt;
  if (p.jumpBuf > 0) {
    if (p.coyote > 0) { p.vel.y = P.jumpV * (g.trip > 0 ? 1.15 : g.down > 0 ? 0.8 : 1) * (g.pill?.type === 'blauw' ? 1.6 : 1); p.grounded = false; p.coyote = 0; p.jumps = 1; p.jumpBuf = 0; audio.sfx('jump'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.1, p.pos.z), 8, [0xffd84a, 0xffffff]); }
    else if (p.jumps < 2 && p.flip < 0) { p.vel.y = P.flipV; p.jumps = 2; p.flip = 0; p.jumpBuf = 0; audio.sfx('flip'); g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z), 22, [0xc9a8ff, 0xff6ad5, 0x5fd8ff]); }
  }
  if (p.flip >= 0) { p.flip += dt / 0.55; if (p.flip >= 1) p.flip = -1; if (Math.random() < 0.6) g.sparkles?.trail?.(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z)); }

  // meebewegen met bewegend platform
  if (p.grounded && p.groundRef?.vel) { p.pos.x += p.groundRef.vel.x * dt; p.pos.z += p.groundRef.vel.z * dt; p.pos.y += Math.max(0, p.groundRef.vel.y * dt); }

  // zwaartekracht (sneller vallen voelt strakker)
  const grav = P.gravity * (p.vel.y < 0 ? 1.25 : 1) * (g.pill?.type === 'groen' ? 0.33 : 1);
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
        p.inWater = true; const f = s.flowDir(p.pos);
        // stroming duwt zachtjes mee, maar nooit over een rand (bv. waterval in de kloof)
        const nx = p.pos.x + f.x * 1.1 * dt, nz = p.pos.z + f.z * 1.1 * dt;
        const ah = L.groundHeight(nx + f.x * 0.6, nz + f.z * 0.6);
        if (ah != null && ah > p.pos.y - 0.4) { p.pos.x = nx; p.pos.z = nz; }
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
  const scn = g.sniff && g.sniff.anim >= 0 ? g.sniff : null;
  if (scn && scn.rootPos) { p.ch.root.position.copy(scn.rootPos); p.ch.root.rotation.y = scn.curYaw; }   // scène: wortel van vorig frame (wereld-doelen voor de wanten)
  p.ch.update(dt, { speed: scn ? scn.walk : hs, grounded: scn ? true : p.grounded, vy: p.vel.y, flip: p.flip, talking: talking && p.talkingTo?.snufSpeaks, hurt: p.hurt, wave: false, carried: false, celebrate: state === 'win', pose: scn ? scn.pose : null });
}

function loseHeart(dir, fell) {
  const p = game.player;
  if (!fell && p.inv > 0) return;
  p.hearts--; p.hurt = 1; p.inv = 1.6; game.shake = 0.35;
  audio.sfx('hurt'); flashHurt();
  if (dir && !fell) { p.vel.x = dir.x * 8; p.vel.z = dir.z * 8; p.vel.y = 6; p.knock = 0.3; p.grounded = false; }
  updateHud();
  if (p.hearts <= 0) { gameOver(); return; }
  if (fell) { toast('Oeps!'); fadeFlash(); respawn(false); }
}
function flashHurt() { const h = $('hurt'); h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 220); }

// ---------- Monsters ----------
const monsterCtx = {
  playerPos: new THREE.Vector3(), playerAlive: true,
  groundHeight: (x, z) => game.level.groundHeight(x, z),
  sparkles: null,
  onHitPlayer: (m, dir) => {
    const p = game?.player; if (!p || p.flip >= 0 || state !== 'play') return;
    // valt Snuf net bovenop het monster? dan is het een stomp, geen treffer
    if (p.vel.y < 0 && m.stompable !== false && p.pos.y > m.pos.y + (m.height || 1) * 0.55) return;
    loseHeart(dir || new THREE.Vector3(0, 0, 1));
  },
  sfx: (n, o) => audio.sfx(n, o),
};
function updateMonsters(dt, t) {
  const g = game, p = g.player;
  monsterCtx.playerPos.copy(p.pos); monsterCtx.playerAlive = p.alive && state === 'play' && !p.talkingTo; monsterCtx.sparkles = g.sparkles;
  for (let i = g.monsters.length - 1; i >= 0; i--) {
    const m = g.monsters[i];
    if (m.actor && m.alive && !cullActor(m.actor, m.pos, p.pos.x, p.pos.z)) continue;   // ver weg: slapen
    // eerst kijken of Snuf het monster raakt (salto / erop springen), pas dán mag het monster Snuf raken
    if (m.alive && p.alive && state === 'play' && resolveMonster(m, p)) continue;
    try { m.update(dt, t, monsterCtx); } catch (e) { console.warn('monster', e); g.monsters.splice(i, 1); continue; }
    if (m.removed) { g.monsters.splice(i, 1); continue; }
  }
}
// true = monster verslagen
function resolveMonster(m, p) {
  const dx = p.pos.x - m.pos.x, dz = p.pos.z - m.pos.z, dxz = Math.hypot(dx, dz);
  const top = m.pos.y + (m.height || 1), r = m.radius || 0.5;
  // salto = superaanval
  if (p.flip >= 0 && dxz < r + 0.75 && p.pos.y < top + 0.5 && p.pos.y + P.height > m.pos.y) { killMonster(m, dx, dz); return true; }
  // erop springen (een beetje vergevingsgezind)
  if (p.vel.y < 0 && dxz < r + 0.4 && p.prevY >= top - 0.4 && p.pos.y <= top + 0.3) {
    if (m.stompable !== false) { killMonster(m, dx, dz); p.vel.y = 9; p.jumps = 1; p.flip = -1; audio.sfx('stomp'); return true; }
    if (p.inv <= 0) { loseHeart(dxz > 0.05 ? tmpV2.set(dx / dxz, 0, dz / dxz) : tmpV2.set(Math.sin(p.yaw + Math.PI), 0, Math.cos(p.yaw + Math.PI))); p.vel.y = 7; }
  }
  return false;
}
function killMonster(m, dx, dz) {
  // kill() zelf geeft al geluid + sterretjes (via de laatst gebruikte ctx)
  if (!m.lastCtx) m.lastCtx = monsterCtx;
  try { m.kill(tmpV.set(-dx, 0, -dz).normalize()); } catch {}
  game.stats.ko++;
  game.shake = Math.max(game.shake, 0.15);
}

// ---------- Bolletjes, checkpoints, NPC's, doel ----------
function updatePickups(dt, t) {
  const g = game, p = g.player;
  for (const o of g.orbs) {
    if (o.taken) continue;
    const od = Math.abs(o.base.z - p.pos.z) + Math.abs(o.base.x - p.pos.x);
    o.g.visible = od < 60;
    if (!o.g.visible) continue;
    o.g.position.y = o.base.y + Math.sin(t * 2.2 + o.phase) * 0.18;
    o.g.rotation.y += dt * 1.5;
    if (o.g.position.distanceTo(tmpV.set(p.pos.x, p.pos.y + 0.6, p.pos.z)) < 1.05) {
      o.taken = true; o.g.visible = false; g.stats.orbs++;
      if (p.hearts < p.maxHearts) { p.hearts++; toast('+1 leven ♥', 900); } else toast('Magie! ✦', 900);
      audio.sfx('orb'); g.sparkles?.burst?.(o.g.position, 40, [0xff7ad9, 0xffffff, 0xffd84a]); updateHud();
    }
  }
  g.checkpoints.forEach((cp, i) => {
    cp.gem.rotation.y += dt * 2; cp.gem.position.y = 1.75 + Math.sin(t * 2) * 0.1;
    if (!cp.active && Math.hypot(p.pos.x - cp.position.x, p.pos.z - cp.position.z) < (cp.radius || 2.5) && Math.abs(p.pos.y - cp.position.y) < 3) {
      cp.active = true; cp.gemMat.color.set(0xffd84a); cp.gemMat.emissive.set(0xffa020); cp.gemMat.emissiveIntensity = 1.4;
      cp.beam.material.color.set(0xffd84a); cp.beam.material.opacity = 0.14;
      // alleen vooruit: een eerder checkpoint (teruggelopen) verplaatst je startplek niet terug
      if (i > p.cpIndex) {
        p.cpIndex = i; p.checkpoint.copy(cp.position);
        // kijkrichting bij terugzetten: richting het volgende stuk route
        const nx = (g.level.debug?.route || []).find(r => r.p.z < cp.position.z - 6)?.p || g.level.goal?.position;
        p.checkpointYaw = nx ? Math.atan2(nx.x - cp.position.x, nx.z - cp.position.z) : p.yaw;
      }
      audio.sfx('checkpoint'); toast('Checkpoint!'); g.sparkles?.burst?.(tmpV.copy(cp.position).setY(cp.position.y + 1.8), 50, [0xffd84a, 0xffffff]);
      updateProgress(true);
    }
  });
  // NPC's
  let near = null, nd = 3.2;
  for (const n of g.npcs) {
    if (!cullActor(n.actor, n.ch.root.position, p.pos.x, p.pos.z)) continue;
    const d = Math.hypot(p.pos.x - n.ch.root.position.x, p.pos.z - n.ch.root.position.z);
    const look = d < 7 ? Math.atan2(p.pos.x - n.ch.root.position.x, p.pos.z - n.ch.root.position.z) : n.yaw0;
    n.ch.root.rotation.y += angDiff(n.ch.root.rotation.y, look) * Math.min(1, dt * 4);
    n.ch.update(dt, { speed: 0, grounded: true, vy: 0, flip: -1, talking: n.talking, hurt: 0, wave: d < 7 && !n.talked && !n.talking, carried: false, celebrate: false });
    if (d < nd) { nd = d; near = n; }
  }
  const tb = $('talkB');
  tb.hidden = !near || !!p.talkingTo || sniffNear(g);
  // veiligheidsnet: gesprek stopt als Snuf (bijv. door een portaal of val) ver weg is
  if (p.talkingTo && p.talkingTo.ch && Math.hypot(p.pos.x - p.talkingTo.ch.root.position.x, p.pos.z - p.talkingTo.ch.root.position.z) > 6) endTalk();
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
  const p = game.player; p.talkingTo = n; clearHint();
  p.yaw = Math.atan2(n.ch.root.position.x - p.pos.x, n.ch.root.position.z - p.pos.z); n.talking = true; n.talked = true; n.line = 0;
  p.vel.x = p.vel.z = 0;
  n.tag.querySelector('i').style.visibility = 'hidden';
  $('ctl').classList.add('talking');
  showSay(n.name, n.lines[0] || 'Hoi Snuf!', true);
}
function advanceTalk() {
  const p = game.player, n = p.talkingTo;
  // eerste tik tijdens het typen: meteen de hele zin tonen
  if (sayTyping) { finishSay(); return; }
  n.line++;
  if (n.line >= n.lines.length) { const shop = n.shop; endTalk(); if (shop) openShop(n); return; }
  showSay(n.name, n.lines[n.line], true);
}
function endTalk() {
  const p = game?.player; if (!p?.talkingTo) return;
  p.talkingTo.talking = false; p.talkingTo = null; hideSay();
  $('ctl').classList.remove('talking');
  cam.dragT = 0;   // camera niet meteen terugzwiepen
}

// ---------- Portaaltjes ----------
// Op het gloeiende stapvlak lopen → flits, sterretjes aan beide kanten, 'whoosh', en je staat bij het doel.
// Daarna 1,5 s afkoelen én eerst van alle stapvlakken af moeten, zodat je niet heen-en-weer stuitert.
function updatePortals(dt) {
  const g = game, p = g.player, list = g.level.portals;
  if (!list || !list.length || p.talkingTo) return;
  p.portalCd = Math.max(0, (p.portalCd || 0) - dt);
  let on = null;
  for (const pt of list) {
    const dx = p.pos.x - pt.position.x, dz = p.pos.z - pt.position.z;
    if (!pt._hinted && pt.hint && dx * dx + dz * dz < 25) { pt._hinted = true; hint(pt.hint, 4000); }
    if (dx * dx + dz * dz < (pt.radius || 1) ** 2 && Math.abs(p.pos.y - pt.position.y) < 1.2) { on = pt; break; }
  }
  if (!on) { p.portalLock = false; return; }
  if (p.portalLock || p.portalCd > 0 || !p.grounded) return;
  const col = '#' + new THREE.Color(on.color ?? 0xc9a8ff).getHexString();
  g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.8, p.pos.z), 40, [0xffffff, 0xc9a8ff, 0x5fd8ff, on.color ?? 0xff6ad5]);
  audio.sfx('whoosh');
  p.pos.copy(on.target); p.pos.y += 0.05; p.vel.set(0, 0, 0); p.prevY = p.pos.y;
  p.yaw = on.targetYaw ?? p.yaw; p.flip = -1; p.jumps = 0; p.groundRef = null; p.knock = 0;
  p.portalCd = 1.5; p.portalLock = true;
  snapCamera();
  fadeFlash(col, 380);
  g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.8, p.pos.z), 50, [0xffffff, 0xc9a8ff, 0x5fd8ff, on.color ?? 0xff6ad5]);
  toast('→ ' + (on.name || 'Portaal'), 1300);
  updateProgress(true);
}

// ---------- Het snuif-tafeltje (18+) ----------
// In huisje H5 staat een laag tafeltje met een lijntje wit poeder. Snuf snuift het op ('SNUIF!')
// en belandt in een magische trip: kleuren draaien, alles glinstert en hij rent en springt veel sneller.
const TRIP_TIME = 40, DOWN_TIME = 20, SNIFF_RESPAWN = 45, SCENE_TIME = 9.5;
const LINE_HALF = 0.17, LINE_Y = 0.424, LINE_Z = 0.19, NOTE_LEN = 0.14, STAND_D = 0.64;
function setupSniff(g) {
  const ints = g.level.interiors || [];
  const box = ints.find(b => b.id === 'H5') || ints[ints.length - 1];
  if (!box) return;
  const c = box.center || new THREE.Vector3((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2);
  const door = box.door ? new THREE.Vector3(box.door.x, 0, box.door.z) : null;
  // vrije plek zoeken: niet in een collider, niet vlak bij de deur
  let spot = null;
  for (const rr of [1.2, 0.6, 1.8, 0])
    for (let k = 0; k < 12 && !spot; k++) {
      const a = k / 12 * Math.PI * 2, x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
      if (door && Math.hypot(x - door.x, z - door.z) < 2.2) continue;
      const blocked = (g.level.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl'
        ? Math.hypot(x - q.x, z - q.z) < q.r + 0.75
        : x > q.min.x - 0.75 && x < q.max.x + 0.75 && z > q.min.z - 0.75 && z < q.max.z + 0.75) && (q.type === 'cyl' ? q.y1 : q.max.y) > 0.05);
      if (!blocked) spot = new THREE.Vector3(x, 0, z);
    }
  if (!spot) spot = c.clone();
  const grp = new THREE.Group(); grp.position.copy(spot);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b3f24, roughness: 0.8 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20), wood); top.position.y = 0.38; grp.add(top);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.36, 10), wood); leg.position.y = 0.18; grp.add(leg);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.2), new THREE.MeshStandardMaterial({ color: 0x1a1a24, roughness: 0.15, metalness: 0.6 }));
  tray.position.set(0, 0.417, LINE_Z); grp.add(tray);
  // lijntje = platgedrukte rups poeder; geometrie loopt van x=0 tot x=1 (zodat hij vanaf de briefjes-punt kan krimpen)
  const lineGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1).rotateZ(Math.PI / 2).translate(0.5, 0, 0);
  const line = new THREE.Mesh(lineGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 1 }));
  line.position.set(-LINE_HALF, LINE_Y, LINE_Z); line.scale.set(LINE_HALF * 2, 0.016, 0.028); grp.add(line);
  // gerold briefje ernaast (rekwisiet op tafel) + een los exemplaar in de wereld voor de scène
  const noteMat = new THREE.MeshStandardMaterial({ map: noteTexture(), roughness: 0.75, side: THREE.DoubleSide });
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 10, 1, true), noteMat);
  roll.rotation.z = Math.PI / 2; roll.position.set(0.12, 0.437, -0.02); grp.add(roll);
  grp.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  g.scene.add(grp);
  const note = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), noteMat);
  note.visible = false; note.castShadow = true; g.scene.add(note);
  g.level.colliders.push({ type: 'cyl', x: spot.x, z: spot.z, r: 0.42, y0: 0, y1: 0.41, tag: 'sniffTable' });
  g.sniff = { grp, line, roll, note, puffs: makePuffs(g.scene), spot, room: box, ready: true, respawn: 0, anim: -1, pose: null, walk: 0 };
  g.trip = 0;
}
// bankbiljet-textuur (groen, randje, ovaal, '50')
function noteTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#5f9a52'); gr.addColorStop(0.5, '#9fd08a'); gr.addColorStop(1, '#5f9a52');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 64);
  x.strokeStyle = '#2f5a2a'; x.lineWidth = 4; x.strokeRect(3, 3, 122, 58);
  x.fillStyle = '#d9f0c0'; x.beginPath(); x.ellipse(40, 32, 16, 20, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#2f5a2a'; x.font = 'bold 26px sans-serif'; x.fillText('50', 70, 42);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// kleine poeder-wolkjes (1 draw call, alleen zichtbaar als er deeltjes leven)
function makePuffs(scene) {
  const N = 90, pos = new Float32Array(N * 3), colA = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const x = cv.getContext('2d');
  const rg = x.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, '#fff'); rg.addColorStop(0.5, 'rgba(255,255,255,0.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = rg; x.fillRect(0, 0, 32, 32);
  const mat = new THREE.PointsMaterial({ size: 0.022, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 7; scene.add(pts);
  let next = 0, alive = 0;
  return {
    emit(p, vx, vy, vz, l) {
      const i = next; next = (next + 1) % N;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      life[i] = max[i] = l; pts.visible = true; alive = 1;
    },
    update(dt) {
      if (!alive) return;
      let any = 0; const dr = Math.exp(-dt * 3);
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { colA[i * 3] = colA[i * 3 + 1] = colA[i * 3 + 2] = 0; continue; }
        life[i] -= dt; any = 1;
        vel[i * 3] *= dr; vel[i * 3 + 1] = vel[i * 3 + 1] * dr + 0.15 * dt; vel[i * 3 + 2] *= dr;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const k = Math.max(0, life[i] / max[i]) * 0.9; colA[i * 3] = colA[i * 3 + 1] = colA[i * 3 + 2] = k;
      }
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
      if (!any) { alive = 0; pts.visible = false; }
    },
  };
}
function sniffNear(g) {
  const s = g.sniff, p = g.player;
  return !!(s && s.ready && s.anim < 0 && !p.talkingTo && p.grounded && Math.hypot(p.pos.x - s.spot.x, p.pos.z - s.spot.z) < 1.6);
}
// is dit camerapunt vrij (binnen het ronde huisje, niet in een meubel)?
function sniffCamFree(s, q) {
  const r = s.room; if (r) {
    const cx = r.center ? r.center.x : (r.min.x + r.max.x) / 2, cz = r.center ? r.center.z : (r.min.z + r.max.z) / 2;
    const rad = r.radius ?? Math.min(r.max.x - r.min.x, r.max.z - r.min.z) / 2;
    if (Math.hypot(q.x - cx, q.z - cz) > rad - 0.32) return false;
    if (q.y > r.max.y - 0.25) return false;
  }
  for (const c of game.level.colliders) {
    if (c.tag === 'villager' || c.tag === 'sniffTable') continue;
    if (c.type === 'cyl') { if (q.y > c.y0 - 0.1 && q.y < c.y1 + 0.12 && Math.hypot(q.x - c.x, q.z - c.z) < c.r + 0.12) return false; }
    else if (c.type === 'box') { if (q.x > c.min.x - 0.12 && q.x < c.max.x + 0.12 && q.z > c.min.z - 0.12 && q.z < c.max.z + 0.12 && q.y > c.min.y - 0.1 && q.y < c.max.y + 0.12) return false; }
  }
  return true;
}
// camera-shots van de scène (wereldposities) voor een gegeven opstelling
function sniffShots(s, out) {
  const C = s.spot, f = s.fwd, d = s.dirS;
  const E = tmpV3.copy(C).addScaledVector(d, LINE_HALF).setY(LINE_Y); E.z += LINE_Z;
  out.side.copy(s.stand).addScaledVector(d, 1.2).addScaledVector(f, 0.5).setY(0.86);
  out.close.copy(C).addScaledVector(f, 0.42).addScaledVector(d, 0.12).setY(0.6);
  out.front.copy(C).addScaledVector(f, 0.45).addScaledVector(d, 0.45).setY(0.86);
  out.wide.copy(C).addScaledVector(f, 0.55).addScaledVector(d, 0.3).setY(0.92);
  return out;
}
const tmpV3 = new THREE.Vector3(), _sA = new THREE.Vector3(), _sB = new THREE.Vector3(), _sN = new THREE.Vector3(), _sT = new THREE.Vector3(),
  _sD = new THREE.Vector3(), _sUp = new THREE.Vector3(0, 1, 0), _sQ = new THREE.Quaternion(), _sQ2 = new THREE.Quaternion();
const _shots = { side: new THREE.Vector3(), close: new THREE.Vector3(), front: new THREE.Vector3(), wide: new THREE.Vector3() };
// opstelling kiezen: Snuf staat aan een lange kant van het lijntje (±z), snuift naar de ruimste kant (±x)
function sniffSetup(s, p) {
  let best = null, bestSc = 1e9;
  for (const zs of [1]) for (const xs of [1, -1]) {      // het spiegeltje ligt aan de +z rand van het tafeltje
    s.stand = new THREE.Vector3(s.spot.x, 0, s.spot.z + zs * STAND_D);
    s.fwd = new THREE.Vector3(0, 0, -zs); s.dirS = new THREE.Vector3(xs, 0, 0);
    sniffShots(s, _shots);
    let sc = (Math.sign(p.pos.z - s.spot.z || 1) === zs ? 0 : 4);
    for (const k of ['side', 'close', 'front', 'wide']) {
      const q = _shots[k];
      if (!sniffCamFree(s, q)) sc += k === 'close' ? 20 : 8;
      // meubels vlak vóór de lens (tussen camera en Snuf) kosten punten
      const vx = s.stand.x - q.x, vz = s.stand.z - q.z, vl = Math.hypot(vx, vz) || 1;
      for (const c of game.level.colliders) {
        if (c.tag === 'villager' || c.tag === 'sniffTable' || /_wall|_door/.test(c.tag || '')) continue;
        const cx = c.type === 'cyl' ? c.x : c.min ? (c.min.x + c.max.x) / 2 : null, cz = c.type === 'cyl' ? c.z : c.min ? (c.min.z + c.max.z) / 2 : null;
        if (cx === null || (c.type === 'cyl' ? c.y1 : c.max.y) < 0.3) continue;
        const ax = cx - q.x, az = cz - q.z, al = Math.hypot(ax, az);
        if (al < 1.8 && (ax * vx + az * vz) / (al * vl) > 0.6) sc += 3;
      }
    }
    if (!sniffCamFree(s, tmpV.copy(s.stand).setY(0.6))) sc += 30;
    if (window.__sniffDir) sc += xs === window.__sniffDir ? 0 : 1000;   // test-hook
    if (sc < bestSc) { bestSc = sc; best = [zs, xs]; }
  }
  const [zs, xs] = best;
  s.stand.set(s.spot.x, p.pos.y, s.spot.z + zs * STAND_D);
  s.fwd.set(0, 0, -zs); s.dirS.set(xs, 0, 0);
  s.yaw = Math.atan2(s.fwd.x, s.fwd.z);
  // rechts van Snuf (+X van het karakter) in de wereld; welke hand houdt het briefje (de kant van de camera)
  const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  s.nh = rx * s.dirS.x + rz * s.dirS.z > 0 ? -1 : 1;   // briefjes-hand aan de kant waar het snuiven begint (weg van de close-up camera)
  s.side = s.dirS.clone();
  s.physStand = s.stand.clone().addScaledVector(s.fwd, -0.16);   // waar de botsingen hem willen hebben
  // staat hij aan de verkeerde kant van het tafeltje: eerst eromheen lopen
  const rel = tmpV.subVectors(p.pos, s.spot);
  s.via = rel.dot(s.fwd) > -0.25 ? new THREE.Vector3(s.spot.x + (rel.x >= 0 ? 0.95 : -0.95), p.pos.y, s.spot.z + 0.25) : null;
}
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
// scène-tijdlijn (s)
const SN = { walk: 0.7, look: 3.0, bend: 3.8, snort: 5.05, snap: 5.3, sniffs: 6.0, wipe: 6.5, shake: 7.05 };
function sniffPose(s, T, t) {
  const P = s.pose || (s.pose = { w: 1, gL: [0, 0, 0, 0, 0, 0], gR: [0, 0, 0, 0, 0, 0], nL: [0, 0, 0], nR: [0, 0, 0] });
  const nh = s.nh, gH = nh > 0 ? P.gR : P.gL, gO = nh > 0 ? P.gL : P.gR;   // gH = briefjes-hand, gO = andere hand
  const nOff = nh > 0 ? P.nR : P.nL, oOff = nh > 0 ? P.nL : P.nR;
  const set6 = (a, x, y, z, rx, ry, rz) => { a[0] = x; a[1] = y; a[2] = z; a[3] = rx; a[4] = ry; a[5] = rz; };
  const mix6 = (a, k, x, y, z, rx, ry, rz) => { a[0] += (x - a[0]) * k; a[1] += (y - a[1]) * k; a[2] += (z - a[2]) * k; a[3] += (rx - a[3]) * k; a[4] += (ry - a[4]) * k; a[5] += (rz - a[5]) * k; };
  P.w = Math.min(1, T / 0.25);
  P.lx = 0; P.lz = 0; P.tw = 0; P.udy = 0; P.hrx = 0; P.hry = 0; P.hrz = 0; P.mo = 0; P.eye = 1; P.eyeS = 1; P.brow = 0; P.sy = 0;
  P.nLw = P.nRw = 0;
  // 1) rollen: briefje tussen de wanten (wanten wrijven tegen elkaar in), hoofd kijkt naar de handen
  const rub = Math.sin(t * 17), w = nh;
  set6(gH, w * 0.2, 0.74 + 0.02 * rub, 0.5 + 0.05 * rub, -0.6, 0, -w * 1.2);
  set6(gO, -w * 0.2, 0.74 - 0.02 * rub, 0.5 - 0.05 * rub, -0.6, 0, w * 1.2);
  P.hrx = 0.28; P.lx = 0.05; P.udy = -0.02;
  // stiekem links/rechts kijken (ogen samengeknepen, wenkbrauwen omlaag)
  const lk = sst(0.75, 0.95, T) * (1 - sst(2.65, 2.95, T));
  const dir = sst(1.6, 1.95, T) * 2 - 1;                        // eerst links (-1) dan rechts (+1)
  P.hry = lk * dir * -0.85; P.tw = lk * dir * -0.18; P.hrx -= lk * 0.3;
  P.eye = 1 - 0.5 * lk; P.brow = -0.035 * lk; P.udy -= 0.04 * lk;
  if (T < SN.walk) { P.hrx = 0.05; P.eye = 1; }
  // 2) voorover buigen: briefjes-hand naar het neusgat, andere hand drukt het andere neusgat dicht
  const kb = sst(SN.look, SN.bend - 0.1, T);
  P.lx += (0.5 - P.lx) * kb; P.hrx += (0.03 - P.hrx) * kb; P.udy += (0 - P.udy) * kb; P.hry *= 1 - kb; P.tw *= 1 - kb;
  P.eye += (0.75 - P.eye) * kb; P.brow += (-0.02 - P.brow) * kb;
  P[nh > 0 ? 'nLw' : 'nRw'] = sst(SN.look + 0.15, SN.bend, T);
  P.udy += kb * (s.ns - 1) * 0.15;                       // hoe dikker de neus, hoe hoger het hoofd (neusgat blijft boven de punt)
  P.wR = P.wL = s.grip; P.wRw = P.wLw = 0; P[nh > 0 ? 'wRw' : 'wLw'] = kb;
  oOff[0] = -nh * 0.15; oOff[1] = -0.06; oOff[2] = 0.03;
  gH[3] += (-1.3 - gH[3]) * kb; gH[5] += (-nh * 1.6 - gH[5]) * kb;
  gO[3] += (-1.0 - gO[3]) * kb; gO[5] += (nh * 1.9 - gO[5]) * kb;
  // 3) SNUIF: hoofd glijdt mee (via de wortel), ogen dicht geknepen, lijf trilt
  const ks = sst(SN.bend, SN.bend + 0.12, T) * (1 - sst(SN.snort - 0.05, SN.snort + 0.08, T));
  P.eye += (0.12 - P.eye) * ks; P.mo += -0.35 * ks; P.brow += 0.03 * ks;
  P.hrz += ks * Math.sin(t * 31) * 0.025; P.hry += ks * (s.u - 0.5) * -0.35 * nh;
  // 4) hoofd naar achteren (boing!), ogen wijd open, armen schieten uit
  const kp = sst(SN.snort - 0.04, SN.snort + 0.1, T);   // (elke volgende fase mengt over de vorige heen)
  P.lx += (-0.3 - P.lx) * kp; P.hrx += (-0.5 - P.hrx) * kp; P.udy += (0.02 - P.udy) * kp; P.hrz *= 1 - kp;
  P.eye += (1.15 - P.eye) * kp; P.eyeS += 0.4 * kp; P.brow += (0.07 - P.brow) * kp; P.mo += (0.7 - P.mo) * kp; P.hry *= 1 - kp;
  P.nLw *= 1 - kp; P.nRw *= 1 - kp; P.wLw *= 1 - kp; P.wRw *= 1 - kp;
  mix6(gH, kp, nh * 0.42, 1.0, 0.3, -1.5, 0, -nh * 1.2); mix6(gO, kp, -nh * 0.42, 1.0, 0.3, -1.5, 0, nh * 1.2);
  // 5) snuf-snuf: korte schokjes omhoog, ogen knijpen mee
  const kf = sst(SN.snap + 0.02, SN.snap + 0.22, T);
  const sn1 = Math.exp(-Math.pow((T - 3.95) / 0.05, 2)), sn2 = Math.exp(-Math.pow((T - 4.22) / 0.05, 2));
  const jerk = sn1 + sn2;
  P.lx += (-0.06 - P.lx) * kf; P.hrx += (-0.12 - 0.22 * jerk - P.hrx) * kf; P.udy += (0 - P.udy) * kf;
  P.eye += (1.0 - 0.8 * jerk - P.eye) * kf; P.eyeS += (1.1 - P.eyeS) * kf; P.mo += (-0.3 - P.mo) * kf; P.brow += (0.02 + 0.04 * jerk - P.brow) * kf;
  mix6(gH, kf, nh * 0.3, 0.5, 0.2, -0.3, 0, -nh * 0.5); mix6(gO, kf, -nh * 0.3, 0.5, 0.2, -0.3, 0, nh * 0.5);
  // 6) neus afvegen met de rug van de want (andere hand), hoofd draait weg
  const kw = sst(SN.sniffs - 0.08, SN.sniffs + 0.08, T) * (1 - sst(SN.wipe - 0.06, SN.wipe + 0.06, T));
  if (kw > 0) {
    const u = sst(SN.sniffs + 0.02, SN.wipe - 0.06, T);
    P[nh > 0 ? 'nLw' : 'nRw'] = kw;
    oOff[0] = nh * (0.3 - 0.62 * u); oOff[1] = -0.16 + 0.03 * Math.sin(u * Math.PI); oOff[2] = 0.07 + 0.05 * Math.sin(u * Math.PI);
    gO[3] += (-1.4 - gO[3]) * kw; gO[4] += (nh * 0.8 - gO[4]) * kw; gO[5] += (nh * 0.4 - gO[5]) * kw;
    P.hry += kw * nh * (0.25 - 0.5 * u) * -1; P.hrz += kw * nh * 0.12; P.eye += (0.4 - P.eye) * kw; P.mo += (-0.4 - P.mo) * kw;
  }
  // 7) hoofd schudden als een natte hond
  const kh = sst(SN.wipe, SN.wipe + 0.06, T) * (1 - sst(SN.shake - 0.05, SN.shake + 0.05, T));
  if (kh > 0) {
    const tau = T - SN.wipe, env = Math.sin(Math.min(1, tau / 0.55) * Math.PI);
    P.hrz += kh * Math.sin(tau * 2 * Math.PI * 7) * 0.5 * env; P.hry += kh * Math.sin(tau * 2 * Math.PI * 7 + 1.2) * 0.32 * env;
    P.lz += kh * Math.sin(tau * 2 * Math.PI * 7 + 0.4) * 0.07 * env; P.eye += (0.15 - P.eye) * kh; P.mo += (0.3 - P.mo) * kh;
  }
  // 8) STRAK: kaarsrecht, armen stijf langs het lijf, ogen enorm, grote grijns
  const kk = sst(SN.shake - 0.02, SN.shake + 0.12, T);
  if (kk > 0) {
    const tr = Math.sin(t * 47) * 0.02;
    P.sy += (0.13 - P.sy) * kk; P.lx += (-0.1 - P.lx) * kk; P.hrx += (-0.16 + tr - P.hrx) * kk; P.hrz += (tr - P.hrz) * kk; P.hry *= 1 - kk; P.lz *= 1 - kk;
    P.eye += (1.25 - P.eye) * kk; P.eyeS += (1.45 - P.eyeS) * kk; P.brow += (0.08 - P.brow) * kk; P.mo += (1.0 - P.mo) * kk;
    mix6(gH, kk, nh * 0.36, 0.4 + tr, 0.04, 0, 0, -nh * 0.2); mix6(gO, kk, -nh * 0.36, 0.4 - tr, 0.04, 0, 0, nh * 0.2);
  }
  return P;
}
// neus-veer: schaal + snelheid (squash & stretch), substappen voor stabiliteit
function noseSpring(s, target, dt) {
  const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
  for (let i = 0; i < n; i++) { s.nv += ((target - s.ns) * 170 - s.nv * 7.5) * h; s.ns += s.nv * h; }
}
function placeNote(s, a, b, r, spin) {
  const n = s.note; _sD.subVectors(b, a); const L = Math.max(1e-4, _sD.length());
  n.position.addVectors(a, b).multiplyScalar(0.5);
  _sQ.setFromUnitVectors(_sUp, _sD.multiplyScalar(1 / L)); _sQ2.setFromAxisAngle(_sUp, spin);
  n.quaternion.multiplyQuaternions(_sQ, _sQ2); n.scale.set(r, L, r);
}
function setLine(s, tip) {   // tip = positie van de briefjes-punt langs de lijn (lokale x), rest ligt aan de eind-kant
  const d = s.dirS ? s.dirS.x : 1;
  const a = d > 0 ? tip : -LINE_HALF, b = d > 0 ? LINE_HALF : tip;
  s.line.visible = b - a > 0.004; s.line.position.x = a; s.line.scale.x = Math.max(0.001, b - a);
}
function startSniffScene(g, s, p) {
  s.anim = 0; s.ready = false; $('sniffB').hidden = true;
  sniffSetup(s, p);
  s.from = p.pos.clone(); s.u = 0; s.tipX = 0; s.ns = 1; s.nv = 0; s.red = 0; s.off = new THREE.Vector3(); s.ev = {};
  s.spin = 0; s.noteR = 0.022; s.toss = null; s.cut = 1; s.curYaw = p.yaw; s.grip = new THREE.Vector3();
  s.roll.visible = false; s.note.visible = true;
  p.vel.set(0, 0, 0); p.ch.root.rotation.order = 'YXZ';
  $('ctl').classList.add('scene'); letterbox(true); clearHint(); hideSay();
}
function endSniffScene(g, s, p) {
  s.anim = -1; s.pose = null; s.walk = 0; s.rootPos = null;
  s.note.visible = false; s.roll.visible = true;
  p.pos.x = s.physStand.x; p.pos.z = s.physStand.z; p.vel.set(0, 0, 0);
  p.ch.root.rotation.x = p.ch.root.rotation.z = 0;
  g.camera.fov = fovFor(innerWidth / innerHeight); g.camera.updateProjectionMatrix();
  // gameplay-camera achter Snuf, kijkend naar de tafel-kant weg
  cam.yaw = s.yaw + Math.PI; cam.look.copy(p.pos).setY(p.pos.y + 1.05);
  $('ctl').classList.remove('scene'); letterbox(false);
  startTrip();
}
function sniffScene(dt, t) {
  const g = game, s = g.sniff, p = g.player, ch = p.ch;
  s.anim += dt; const T = s.anim, ev = s.ev;
  const once = k => (ev[k] ? false : (ev[k] = true));
  // --- wortel: naar de tafel lopen, daarna (visueel) bijsturen zodat het neusgat precies boven de punt hangt ---
  const kw = sst(0, SN.walk, T);
  p.yaw = s.yaw; p.vel.set(0, 0, 0);
  p.pos.x += (s.physStand.x - p.pos.x) * Math.min(1, dt * 6); p.pos.z += (s.physStand.z - p.pos.z) * Math.min(1, dt * 6);
  s.walk = T < SN.walk ? 1.6 * Math.sin(Math.PI * Math.min(1, T / SN.walk)) : 0;
  const root = ch.root;
  if (s.via) { if (kw < 0.5) root.position.copy(s.from).lerp(s.via, kw * 2); else root.position.copy(s.via).lerp(s.stand, kw * 2 - 1); }
  else root.position.copy(s.from).lerp(s.stand, kw);
  root.position.y = p.pos.y;
  // eerst in de looprichting kijken, de laatste stapjes naar het tafeltje draaien
  let yawT = s.yaw;
  if (kw < 0.8) { const tx = (s.via && kw < 0.5 ? s.via : s.stand); const dx = tx.x - root.position.x, dz = tx.z - root.position.z; if (dx * dx + dz * dz > 0.02) yawT = Math.atan2(dx, dz); }
  s.curYaw += angDiff(s.curYaw, yawT) * Math.min(1, dt * 10); p.yaw = s.curYaw;
  root.rotation.set(0, s.curYaw, 0, 'YXZ');
  // snuif-voortgang langs de lijn (0..1), iets traag-snel-traag
  const u0 = clamp((T - SN.bend - 0.05) / (SN.snort - SN.bend - 0.15), 0, 1);
  s.u = u0 < 0.5 ? 2 * u0 * u0 * 0.6 + u0 * 0.4 : 1 - (2 * (1 - u0) * (1 - u0) * 0.6 + (1 - u0) * 0.4);
  const C = s.spot, d = s.dirS.x;
  const tipX = d * (-LINE_HALF + 2 * LINE_HALF * s.u);   // lokale x van de briefjes-punt
  const tip = _sT.set(C.x + tipX, LINE_Y + 0.006, C.z + LINE_Z);
  // neusgat zoeken met de wortel op zijn plek; daarna het verschil (horizontaal) als verschuiving
  const nostril = ch.getAnchor(s.nh > 0 ? 'nostrilR' : 'nostrilL', _sN);
  const kb = sst(SN.look, SN.bend - 0.05, T) * (1 - sst(SN.snort - 0.02, SN.snort + 0.18, T));
  const want = _sA.copy(tip).addScaledVector(s.fwd, -0.03);
  const ox = (want.x - nostril.x) * kb, oz = (want.z - nostril.z) * kb, oy = clamp(tip.y + 0.095 - nostril.y, -0.06, 0.06) * kb;
  root.position.x += ox; root.position.z += oz; root.position.y += oy;
  nostril.x += ox; nostril.z += oz; nostril.y += oy;
  // eindpose: terugschuiven naar de plek waar de botsingen hem hebben willen
  const kr = sst(SN.shake, SCENE_TIME, T);
  if (kr > 0) { root.position.x += (s.physStand.x - s.stand.x) * kr; root.position.z += (s.physStand.z - s.stand.z) * kr; }
  // trillen na het snuiven
  if (T > SN.snort) { const a = T > SN.shake ? 0.018 : 0.008; root.position.x += (Math.random() - 0.5) * a; root.position.z += (Math.random() - 0.5) * a; }
  (s.rootPos ||= new THREE.Vector3()).copy(root.position);
  // --- lijn krimpt precies tot waar de punt is ---
  if (T > SN.bend) { s.tipX = tipX; setLine(s, tipX); }
  // --- briefje ---
  const hA = ch.getAnchor(s.nh > 0 ? 'handR' : 'handL', _sA), oA = ch.getAnchor(s.nh > 0 ? 'handL' : 'handR', _sB);
  hA.x += ox; hA.y += oy; hA.z += oz; oA.x += ox; oA.y += oy; oA.z += oz;
  s.noteR += (0.013 - s.noteR) * (1 - Math.exp(-dt * (T > SN.walk ? 1.6 : 0.3)));   // strakker oprollen
  s.spin += dt * (T < SN.look ? 14 * Math.sign(Math.sin(t * 17 + 1.6)) : 0);
  if (T < SN.snort) {
    // tussen de wanten (rollen) → van neusgat naar de punt op de lijn
    const mid = tmpV3.addVectors(hA, oA).multiplyScalar(0.5), ax = _sD.subVectors(hA, oA);
    const al = ax.length() || 1; ax.multiplyScalar(NOTE_LEN / 2 / al);
    const a1 = tmpV2.copy(mid).sub(ax), b1 = tmpV.copy(mid).add(ax);
    const kn = sst(SN.look + 0.15, SN.bend - 0.05, T);
    // na de buiging: bovenkant in het neusgat, onderkant op de punt (een ietsje in het poeder)
    const nd = _sQv.subVectors(nostril, tip).normalize();
    const top = a1.lerp(nd.multiplyScalar(NOTE_LEN).add(tip), kn), bot = b1.lerp(tip, kn);
    placeNote(s, top, bot, s.noteR, s.spin);
    // de want knijpt het briefje bovenaan vast, van de buitenkant (zodat punt + lijn zichtbaar blijven)
    s.grip.copy(bot).lerp(top, 0.8).addScaledVector(s.fwd, -0.045)
      .add(tmpV3.set(Math.cos(s.curYaw) * s.nh * 0.015, 0, -Math.sin(s.curYaw) * s.nh * 0.015));
  } else {
    // weggeschoten: tolt in een boogje terug op het tafeltje
    if (!s.toss) s.toss = { p0: s.note.position.clone(), t0: T, spin: 0 };
    const k = Math.min(1, (T - s.toss.t0) / 0.45);
    const end = tmpV3.copy(C).add(tmpV2.set(0.12, 0.437, -0.02));
    const pos = tmpV2.copy(s.toss.p0).lerp(end, k); pos.y += Math.sin(Math.PI * k) * 0.25;
    s.toss.spin += dt * 25 * (1 - k);
    const ax = tmpV.set(Math.cos(s.toss.spin), Math.sin(s.toss.spin) * (1 - k), 0).normalize().multiplyScalar(NOTE_LEN / 2);
    placeNote(s, _sA.copy(pos).sub(ax), _sB.copy(pos).add(ax), s.noteR, 0);
  }
  // --- poeder-deeltjes: worden de neus in gezogen ---
  if (T > SN.bend && T < SN.snort - 0.05) {
    s.pAcc = (s.pAcc || 0) + dt * 70;
    while (s.pAcc > 1) {
      s.pAcc -= 1; const r = Math.random();
      if (r < 0.75) { const sp = 2.2 + Math.random(); s.puffs.emit(tmpV.set(tip.x + d * (0.005 + Math.random() * 0.02), tip.y, tip.z + (Math.random() - 0.5) * 0.02), (nostril.x - tip.x) * sp, (nostril.y - tip.y) * sp, (nostril.z - tip.z) * sp, 0.32); }
      else s.puffs.emit(tmpV.set(tip.x, tip.y + 0.004, tip.z), (Math.random() - 0.5) * 0.12, 0.02 + Math.random() * 0.06, (Math.random() - 0.5) * 0.12, 0.5);
    }
  }
  s.puffs.update(dt);
  // --- neus: opblazen tijdens het snuiven, BOING bij de snap, pulseren bij snuf-snuf, leeglopen ---
  let nt = 1;
  if (T > SN.look) nt = 1.25 * sst(SN.look, SN.bend, T) + (1 - sst(SN.look, SN.bend, T));
  if (T > SN.bend) nt = 1.25 + 1.2 * s.u + Math.sin(t * 24) * 0.05 * s.u;
  if (T > SN.snort) nt = 1.85;
  if (T > SN.snap + 0.1) nt = 1.7;
  if (T > SN.sniffs) nt = 1.5;
  if (T > SN.wipe) nt = 1.35;
  if (T > SN.shake) nt = 1.3 - 0.1 * sst(SN.shake, SCENE_TIME, T);
  if (T > SN.snort && once('snap')) { s.nv += 16; audio.sfx('bounce'); g.shake = Math.max(g.shake, 0.18); s.cut = 1; }
  if (T > 5.43 && once('sn1')) { s.nv += 7; audio.sfx('spit'); nostrilPuff(s, ch); }
  if (T > 5.7 && once('sn2')) { s.nv += 8; audio.sfx('spit'); nostrilPuff(s, ch); }
  noseSpring(s, nt, dt);
  const q = clamp(s.nv * 0.035, -0.35, 0.35);
  let sx = s.ns * (1 - q * 0.45), sy = s.ns * (1 - q * 0.35), sz = s.ns * (1 + q);
  const kwp = sst(SN.sniffs, SN.sniffs + 0.1, T) * (1 - sst(SN.wipe - 0.1, SN.wipe, T));     // afvegen: neus plat naar opzij
  sx *= 1 + 0.25 * kwp; sz *= 1 - 0.2 * kwp;
  if (T > SN.wipe && T < SN.shake) { const tau = T - SN.wipe; const wob = Math.sin(tau * 2 * Math.PI * 7 - 0.6) * 0.18 * Math.sin(Math.min(1, tau / 0.55) * Math.PI); sx *= 1 + wob; sy *= 1 - wob * 0.5; }
  s.red += ((T > SN.bend ? 0.2 + 0.6 * s.u : 0) + (T > SN.snort ? 0.75 - 0.35 * sst(SN.snort, SCENE_TIME, T) : 0) - s.red) * (1 - Math.exp(-dt * 5));
  ch.setNose(sx, sy, sz, s.red);
  // --- pose voor de volgende update ---
  s.pose = sniffPose(s, T, t);
  // --- geluiden / tekst / effecten ---
  if (T > 0.8 && once('psst')) showSay('Snuf', 'Psst… niemand kijkt toch?', false);
  if (T > SN.look && once('hide1')) hideSay();
  if (T > SN.bend && once('snort')) { audio.sfx('sniff'); showSay('Snuf', 'SNNNNNNRRRRRFFF!!!', false); }
  if (T > SN.bend + 0.55 && once('snort2')) audio.sfx('sniff');
  if (T > SN.snap && once('snf')) showSay('Snuf', 'snf! snf!', false);
  if (T > SN.wipe && once('shake')) { audio.sfx('whoosh'); hideSay(); }
  if (T > SN.shake && once('strak')) {
    g.shake = 0.5; flashWhite();
    showSay('Snuf', 'WOAAAAH! IK STA HELEMAAL STRAK!', false);
    g.sparkles?.burst?.(tmpV.copy(root.position).setY(root.position.y + 0.9), 70, [0xffffff, 0xff5ad8, 0xffd84a, 0x5fffd0]);
  }
  if (T > SCENE_TIME) endSniffScene(g, s, p);
}
const _sQv = new THREE.Vector3();
function nostrilPuff(s, ch) {
  for (const k of ['nostrilL', 'nostrilR']) {
    const n = ch.getAnchor(k, _sQv);
    for (let i = 0; i < 7; i++) s.puffs.emit(n, (Math.random() - 0.5) * 0.35 + s.fwd.x * 0.25, -0.05 + Math.random() * 0.15, (Math.random() - 0.5) * 0.35 + s.fwd.z * 0.25, 0.45);
  }
}
const _fogBase = new THREE.Color(), _tmpC = new THREE.Color();
function updateSniff(dt, t) {
  const g = game, s = g?.sniff; if (!s) return;
  const p = g.player, near = sniffNear(g);
  const sb = $('sniffB'); if (sb.hidden === near) sb.hidden = !near;
  if (near && input.sniff) { input.sniff = false; startSniffScene(g, s, p); }
  input.sniff = false;
  if (s.anim >= 0) sniffScene(dt, t);
  if (!s.ready && s.anim < 0) { s.respawn += dt; if (s.respawn > SNIFF_RESPAWN && g.trip <= 0 && !(g.down > 0)) { s.respawn = 0; s.ready = true; s.line.visible = true; s.line.position.x = -LINE_HALF; s.line.scale.x = LINE_HALF * 2; } }
  if (g.trip > 0) {
    g.trip -= dt;
    // regenboog-spoor achter Snuf
    if (Math.random() < 0.9) g.sparkles?.burst?.(tmpV.set(p.pos.x, p.pos.y + 0.4, p.pos.z), 2, [0xff5ad8, 0xffd84a, 0x5fffd0, 0x7a8cff]);
    const hue = (t * 0.25) % 1;
    g.scene.fog?.color.setHSL(hue, 0.6, 0.16);
    g.heroLight.color.setHSL((hue + 0.5) % 1, 0.9, 0.7); g.heroLight.intensity = 10;
    $('tripChip').textContent = 'STRAK ✦ ' + Math.ceil(g.trip) + 's';
    // strak staan: Snuf trilt en schokt, de wereld bonkt mee
    p.ch.root.position.x += (Math.random() - 0.5) * 0.05; p.ch.root.position.z += (Math.random() - 0.5) * 0.05;
    p.ch.root.rotation.z = Math.sin(t * 38) * 0.05;
    if (Math.random() < dt * 1.5) g.shake = Math.max(g.shake, 0.12);
    // neus blijft iets dikker en trekt af en toe (snuf!)
    s.twitch = Math.max(0, (s.twitch || 0) - dt * 5); if (Math.random() < dt * 0.5) s.twitch = 1;
    const nk = Math.min(1, (TRIP_TIME - g.trip) / 1.5);
    const tw = s.twitch * Math.sin(s.twitch * 18) * 0.12;
    p.ch.setNose?.((1.2 - 0.1 * nk) * (1 + tw), (1.2 - 0.1 * nk) * (1 - tw * 0.5), (1.2 - 0.1 * nk) * (1 + tw), 0.4 - 0.15 * nk);
    if (g.trip <= 0) endTrip();
  }
  if (g.down > 0) {
    g.down -= dt;
    // downer: hangend, traag, alles grauw
    p.ch.root.rotation.order = 'YXZ'; p.ch.root.rotation.x = 0.22 + Math.sin(t * 0.8) * 0.04; p.ch.root.rotation.z = Math.sin(t * 0.6) * 0.04;
    $('tripChip').textContent = 'DOWNER… ' + Math.ceil(g.down) + 's';
    const k = Math.max(0, g.down / DOWN_TIME);
    p.ch.setNose?.(1 + 0.08 * k, 1 + 0.08 * k, 1 + 0.08 * k, 0.45 * k);   // pijnlijk rode neus die langzaam bijtrekt
    if (Math.random() < dt * 0.12) say('Snuf', ['Ugh… alles is zo grijs.', 'Mijn neus doet pijn…', 'Ik wil gewoon even liggen.', 'Waarom deed ik dat nou…'][Math.random() * 4 | 0], 2600);
    if (g.down <= 0) endDown();
  }
  if (s.anim < 0 && !(g.down > 0) && !(g.trip > 0) && p.ch.root.rotation.x) { p.ch.root.rotation.x = 0; p.ch.root.rotation.z = 0; }
}
// camera tijdens de snuif-scène: zijshot → inzoomen tot extreme close-up laag over het tafelblad → cut naar voren → whip naar wijd
const _cL = new THREE.Vector3(), _cP = new THREE.Vector3();
function sniffCamera(dt) {
  const s = game.sniff, c = game.camera, T = s.anim, ch = game.player.ch;
  sniffShots(s, _shots);
  const head = ch.getAnchor('head', _cL), nose = ch.getAnchor('nose', tmpV3);
  let fov = 46, rate = 5, lookRate = 7;
  const P = _cP;
  if (T < SN.look) {
    // medium zijshot, langzaam inschuiven
    P.copy(_shots.side).addScaledVector(s.dirS, -0.3 * sst(SN.walk * 0.5, SN.look, T)).setY(0.88 - 0.08 * sst(0, SN.look, T));
    _sA.copy(head).lerp(_sB.copy(s.spot).setY(0.5), 0.35).setY(0.62);
    rate = T < SN.walk ? 3.5 : 4;
  } else if (T < SN.snort) {
    // push-in naar een extreme close-up: neus + briefje + lijn, laag over het tafelblad
    const k = sst(SN.look, SN.bend + 0.05, T);
    P.copy(_shots.side).addScaledVector(s.dirS, -0.3).setY(0.8).lerp(_shots.close, k);
    P.addScaledVector(s.fwd, 0.14 * s.u).addScaledVector(s.dirS, 0.22 * s.u);   // meeschuiven met het hoofd, iets terug als de neus groeit
    _sA.copy(s.note.position).lerp(nose, 0.5 + 0.2 * k);
    _sA.y = Math.max(_sA.y, LINE_Y + 0.03) + 0.02 * k;
    fov = 46 - 6 * k; rate = 3 + 5 * k; lookRate = 6 + 6 * k;
  } else if (T < SN.shake) {
    // CUT: medium front-shot over de tafel heen, op het hoofd
    P.copy(_shots.front);
    _sA.copy(head).lerp(nose, 0.4); _sA.y += 0.04;
    fov = 44; rate = 6; lookRate = 10;
  } else {
    // whip naar een wijder shot voor het STRAK-moment
    P.copy(_shots.wide);
    _sA.copy(head).setY(head.y - 0.08);
    fov = 50; rate = 9; lookRate = 12;
  }
  // nooit door muren / meubels: richting het kijkpunt schuiven tot het vrij is
  for (let i = 0; i < 10 && !sniffCamFree(s, P); i++) P.lerp(_sA, 0.15);
  if (s.dbgCam) { P.fromArray(s.dbgCam.p); _sA.fromArray(s.dbgCam.l); fov = s.dbgCam.fov || 50; s.cut = 1; }   // test-hook
  if (s.cut) { s.cut = 0; cam.pos.copy(P); cam.look.copy(_sA); c.fov = fov; }
  else { cam.pos.lerp(P, 1 - Math.exp(-dt * rate)); cam.look.lerp(_sA, 1 - Math.exp(-dt * lookRate)); }
  c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 6)); c.updateProjectionMatrix();
  c.position.copy(cam.pos);
  if (game.shake > 0) { c.position.x += (Math.random() - 0.5) * game.shake * 0.25; c.position.y += (Math.random() - 0.5) * game.shake * 0.25; }
  c.lookAt(cam.look);
}
function startTrip() {
  const g = game; g.trip = TRIP_TIME; g._fogSaved ??= g.scene.fog?.color.clone();
  audio.sfx('trip'); audio.setTrip?.('trip'); hideSay(); clearHint();
  $('c').classList.remove('tripFade'); $('c').classList.add('trip');
  $('tripChip').hidden = false;
  toast('STRAK! Alles is MAGIE!', 1800);
  g.sparkles?.burst?.(tmpV.copy(g.player.pos).setY(g.player.pos.y + 1), 90, [0xff5ad8, 0xffd84a, 0x5fffd0, 0x7a8cff, 0xffffff]);
  setTimeout(() => { if (game === g && g.trip > 0) say('Snuf', 'Mijn neus… ik ruik KLEUREN! Mijn laarzen gaan vanzelf! IK KAN ALLES!', 3400); }, 1200);
}
function endTrip() {
  const g = game; g.trip = 0; audio.sfx('tripEnd');
  stopTripVisuals(true);
  if (g._fogSaved) g.scene.fog?.color.copy(g._fogSaved);
  g.heroLight.color.set(0x8890b0); g.heroLight.intensity = 3;
  // en dan… de downer
  g.down = DOWN_TIME; audio.setTrip?.('down');
  $('c').classList.add('down'); $('tripChip').hidden = false; $('tripChip').classList.add('down');
  toast('Oei… de downer.', 1800);
  setTimeout(() => { if (game === g && g.down > 0) say('Snuf', 'Ugh… mijn laarzen zijn van lood.', 2800); }, 1500);
}
function endDown() {
  const g = game; g.down = 0; audio.setTrip?.('none');
  $('c').classList.remove('down'); $('tripChip').hidden = true; $('tripChip').classList.remove('down');
  g.heroLight.color.set(0xffd6ff); g.heroLight.intensity = 6;
  g.player.ch.root.rotation.x = 0; g.player.ch.root.rotation.z = 0; g.player.ch.setNose?.(1, 1, 1, 0);
  toast('Pfoe… weer de oude Snuf.', 1500);
}
function flashWhite() { const h = $('hurt'); h.style.boxShadow = 'inset 0 0 0 100vmax #ffffffcc'; h.style.opacity = 1; setTimeout(() => { h.style.opacity = 0; setTimeout(() => h.style.boxShadow = '', 300); }, 160); }
function stopTripVisuals(keepChip) {
  const c = $('c');
  if (!keepChip) { c.classList.remove('down'); $('tripChip').classList.remove('down'); if (game) game.down = 0; audio.setTrip?.('none'); }
  if (c.classList.contains('trip')) { c.classList.remove('trip'); c.classList.add('tripFade'); setTimeout(() => c.classList.remove('tripFade'), 2100); }
  if (!keepChip) { $('tripChip').hidden = true; game?.player?.ch?.setNose?.(1, 1, 1, 0); }
  if (game?.camera) resize();
}
function tripCamera(dt, t) {
  const g = game; if (!g || !(g.trip > 0)) return;
  const k = Math.min(1, g.trip / 2, (TRIP_TIME - g.trip) / 1.5);   // zacht in en uit
  g.camera.fov = fovFor(innerWidth / innerHeight) + Math.sin(t * 2.3) * 7 * k;
  g.camera.updateProjectionMatrix();
  g.camera.rotateZ(Math.sin(t * 1.1) * 0.06 * k);
}

// ---------- Pillen-Pim: de dealer in het dorp (18+, verzonnen magische pillen) ----------
const PILLS = {
  blauw: { naam: 'Blauwe Springer', uitleg: 'super hoog springen', kleur: '#4aa8ff', css: 'hue-rotate(-25deg) saturate(1.5)' },
  roze:  { naam: 'Roze Giechelpil', uitleg: 'giechelen en sneller rennen', kleur: '#ff6ad5', css: 'saturate(1.8) hue-rotate(35deg) brightness(1.08)' },
  groen: { naam: 'Groene Zweefpil', uitleg: 'zweven als een veertje', kleur: '#5fff8a', css: 'saturate(1.4) hue-rotate(80deg)' },
};
const PILL_TIME = 30, PILL_PRICE = 2;
function setupDealer(g) {
  const v = g.village; if (!v) return;
  // rustig steegje: vrije plek in het dorp, niet te dicht bij het plein of de intro-plek
  const cands = [[-34, 58], [-38, 34], [34, 56], [-26, 70], [38, 40], [-44, 20], [24, 74]];
  let spot = null;
  for (const [x, z] of cands) {
    if (v.contains && !v.contains(x, z)) continue;
    const free = !(g.level.colliders || []).some(q => q.tag !== 'villager' && (q.type === 'cyl'
      ? Math.hypot(x - q.x, z - q.z) < q.r + 1.6
      : x > q.min.x - 1.6 && x < q.max.x + 1.6 && z > q.min.z - 1.6 && z < q.max.z + 1.6));
    if (free) { spot = new THREE.Vector3(x, v.groundHeight ? v.groundHeight(x, z) : 0, z); break; }
  }
  if (!spot) return;
  const n = makeNpc(g.scene, {
    name: 'Pillen-Pim', position: spot, yaw: Math.atan2(-spot.x, -spot.z),
    hoodie: 0x1b1b22, scarf: 0x39ff6a, hair: 0x15151c, shop: true,
    lines: [
      'Ewa mattie! Alles rustig? Kom effe hier, niet zo lauw doen.',
      'Ik heb die pillen hier, kaulo sterk, wollah. Zie je geen scotoe in de buurt? Nee? Oké.',
      'Twee bolletjes per stuk, broer. Geen gezeik, geen tori\'s.',
    ],
  });
  n.ch.update(0, { speed: 0 });
  g.npcs.push(n);
  // klein lampje: groene gloed in het steegje
  const glow = new THREE.PointLight(0x39ff6a, 3, 6, 2); glow.position.set(spot.x, 1.6, spot.z); g.scene.add(glow);
  g.dealer = n; g.spent = 0; g.bonus = 2;   // 2 bolletjes cadeau om het te proberen
}
function wallet(g) { return Math.max(0, g.stats.orbs + (g.bonus || 0) - (g.spent || 0)); }
function openShop(n) {
  const g = game, w = wallet(g);
  $('shopW').textContent = 'Je hebt ' + w + ' bolletje' + (w === 1 ? '' : 's') + '.';
  $('shopList').innerHTML = '';
  for (const [k, p] of Object.entries(PILLS)) {
    const b = document.createElement('button'); b.className = 'big alt pillB';
    b.innerHTML = '<i style="background:' + p.kleur + '"></i><span></span>';
    b.querySelector('span').textContent = p.naam + ' — ' + p.uitleg + ' (' + PILL_PRICE + ')';
    b.disabled = w < PILL_PRICE || !!g.pill;
    b.onclick = () => { audio.sfx('click'); buyPill(k); };
    $('shopList').appendChild(b);
  }
  $('shopMsg').textContent = g.pill ? 'Rustig aan mattie, je zit er nog op.' : w < PILL_PRICE ? 'Ben je skeer? Ga eerst doekoe halen, bro. Bolletjes zoeken in het bos!' : 'Zeg het maar, wat wil je?';
  $('shop').hidden = false; state = 'shop';
}
function closeShop(msg) {
  $('shop').hidden = true; if (state === 'shop') state = 'play';
  input.jump = input.talk = false;
  if (msg) say('Pillen-Pim', msg, 2800);
}
$('shopClose').onclick = () => { audio.sfx('click'); closeShop('Oké, geen stress. Je weet me te vinden, sahbi.'); };
function buyPill(k) {
  const g = game; if (wallet(g) < PILL_PRICE || g.pill) return;
  g.spent += PILL_PRICE; closeShop('Fissa! Rustig aan he mattie, niet alles tegelijk.');
  setTimeout(() => { if (game === g) takePill(k); }, 1200);
}
function takePill(k) {
  const g = game, p = PILLS[k];
  g.pill = { type: k, t: PILL_TIME }; g.kater = 0;
  audio.sfx('orb'); audio.sfx('trip');
  if (k === 'roze') audio.setTrip?.('trip');
  $('c').style.transition = 'filter 1.2s'; $('c').style.filter = p.css;
  $('tripChip').hidden = false; $('tripChip').classList.remove('down');
  g.sparkles?.burst?.(tmpV.copy(g.player.pos).setY(g.player.pos.y + 1), 60, [parseInt(p.kleur.slice(1), 16), 0xffffff]);
  toast(p.naam + '!', 1600);
  setTimeout(() => { if (game === g && g.pill) say('Snuf', k === 'blauw' ? 'Mijn laarzen zijn VEREN! Boing boing!' : k === 'roze' ? 'Hihihi… waarom is alles zo GRAPPIG?! Hahaha!' : 'Ik ben zo licht als een paardenbloempluisje…', 3000); }, 900);
}
function updatePill(dt, t) {
  const g = game; if (!g) return;
  if (g.pill) {
    g.pill.t -= dt; const P_ = PILLS[g.pill.type];
    if (!(g.trip > 0) && !(g.down > 0)) $('tripChip').textContent = P_.naam.toUpperCase() + ' ✦ ' + Math.ceil(g.pill.t) + 's';
    if (Math.random() < 0.5) g.sparkles?.burst?.(tmpV.set(g.player.pos.x, g.player.pos.y + 0.3, g.player.pos.z), 1, [parseInt(P_.kleur.slice(1), 16)]);
    if (g.pill.type === 'roze' && Math.random() < dt * 0.5) audio.sfx('talk', { pitch: 1.8 + Math.random() });
    if (g.pill.t <= 0) {
      const wasRoze = g.pill.type === 'roze'; g.pill = null; g.kater = 10;
      if (wasRoze && !(g.trip > 0)) audio.setTrip?.('none');
      $('c').style.filter = 'grayscale(.4) brightness(.85)';
      if (!(g.trip > 0) && !(g.down > 0)) { $('tripChip').classList.add('down'); }
      toast('Kleine kater…', 1400);
    }
  } else if (g.kater > 0) {
    g.kater -= dt;
    if (!(g.trip > 0) && !(g.down > 0)) $('tripChip').textContent = 'KATER… ' + Math.ceil(g.kater) + 's';
    if (g.kater <= 0) { $('c').style.filter = ''; if (!(g.trip > 0) && !(g.down > 0)) { $('tripChip').hidden = true; $('tripChip').classList.remove('down'); } }
  }
}

// ---------- HUD ----------
function updateHud() {
  if (!game) return;
  const p = game.player;
  $('hearts').innerHTML = '♥'.repeat(Math.max(0, p.hearts)) + '<span class="e">' + '♥'.repeat(Math.max(0, p.maxHearts - p.hearts)) + '</span>';
  $('orbs').textContent = '✦ ' + game.stats.orbs + '/' + game.orbs.length;
}
// Voortgangsbalk: hoe ver langs de route (z van start naar doel), met streepjes voor checkpoints
const prog = { z0: 0, z1: -1, last: -1, best: 0 };
function setupProgress(L, cps) {
  prog.z0 = L.spawn.z; prog.z1 = L.goal?.position.z ?? L.spawn.z - 250; prog.last = -1; prog.best = 0;
  const el = $('prog'); el.querySelectorAll('.cp').forEach(e => e.remove());
  for (const cp of cps) {
    const t = document.createElement('i'); t.className = 'cp';
    t.style.left = (clamp((prog.z0 - cp.position.z) / (prog.z0 - prog.z1), 0, 1) * 100).toFixed(1) + '%';
    el.appendChild(t); cp.tick = t;
  }
}
function updateProgress(force) {
  const g = game; if (!g) return;
  const f = clamp((prog.z0 - g.player.pos.z) / (prog.z0 - prog.z1 || 1), 0, 1);
  prog.best = Math.max(prog.best, f);
  if (!force && Math.abs(f - prog.last) < 0.002) return;
  prog.last = f;
  const el = $('prog');
  el.style.setProperty('--p', (f * 100).toFixed(1) + '%');
  el.style.setProperty('--b', (prog.best * 100).toFixed(1) + '%');
  for (const cp of g.checkpoints) cp.tick?.classList.toggle('on', cp.active);
}
// Checkpoints ver weg niet tekenen
function cullWorld() {
  const p = game.player.pos;
  for (const cp of game.checkpoints) cp.g.visible = Math.abs(cp.position.z - p.z) < 70;
}

const projV = new THREE.Vector3();
function updateTags() {
  const g = game, top = innerHeight < 341 ? 44 : 60;   // niet over de HUD-balk heen
  // binnen in een huisje: alleen naamkaartjes van wie ook binnen staat (niet door de muren heen)
  const inside = (g.level.interiors || []).find(b => b.min && b.max && g.player.pos.x > b.min.x && g.player.pos.x < b.max.x && g.player.pos.z > b.min.z && g.player.pos.z < b.max.z) || null;
  for (const n of g.npcs) {
    const near = n.actor?.near !== false;
    const d = near ? n.ch.root.position.distanceTo(g.player.pos) : 99;
    let vis = near && d < 22 && !(g.player.talkingTo === n);
    if (vis && inside) { const q = n.ch.root.position; vis = q.x > inside.min.x && q.x < inside.max.x && q.z > inside.min.z && q.z < inside.max.z; }
    if (vis) { projV.copy(n.ch.root.position); projV.y += 1.55; projV.project(g.camera); vis = projV.z < 1 && Math.abs(projV.x) < 1.1; }
    const x = (projV.x * 0.5 + 0.5) * innerWidth, y = (-projV.y * 0.5 + 0.5) * innerHeight;
    if (vis && y < top) vis = false;
    // alleen DOM aanraken als er iets verandert (scheelt layout-werk op telefoons)
    if (n.tagVis !== vis) { n.tagVis = vis; n.tag.style.display = vis ? 'block' : 'none'; }
    if (vis) { n.tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; n.tag.style.opacity = clamp(1.4 - d / 16, 0, 1).toFixed(2); }
  }
}

// ---------- Einde ----------
function gameOver() {
  state = 'over'; game.player.alive = false; audio.sfx('gameover');
  endTalk(); endAllPointers(); clearHint(); clearToasts();
  $('ctl').hidden = true; $('over').hidden = false;
}
$('retryB').onclick = () => {
  if (state !== 'over' || !game) return;
  audio.sfx('click'); $('over').hidden = true; game.player.hearts = 3; respawn(true); fadeFlash(); updateHud();
  state = 'play'; $('ctl').hidden = false; input.jump = false;
};
$('overMapB').onclick = () => { audio.sfx('click'); $('over').hidden = true; enterMenu(true); };
function win() {
  state = 'win'; audio.sfx('win'); endTalk(); hideSay(); clearHint(); endAllPointers(); $('talkB').hidden = true;
  const s = game.stats, m = Math.floor(s.t / 60), sec = Math.floor(s.t % 60);
  $('wsTime').textContent = m + ':' + String(sec).padStart(2, '0'); $('wsOrbs').textContent = s.orbs + '/' + game.orbs.length; $('wsKo').textContent = s.ko;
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
  if (state === 'play') { state = 'pause'; $('pause').hidden = false; endAllPointers(); input.jump = false; soundLabel(); fsLabel(); }
  else if (state === 'pause') { state = 'play'; $('pause').hidden = true; input.jump = false; input.talk = false; clock.getDelta(); }
}
// App naar de achtergrond (telefoon op slot, ander app) → automatisch pauze
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') togglePause(); });
$('pauseB').onclick = () => { audio.sfx('click'); togglePause(); };
$('resumeB').onclick = () => { audio.sfx('click'); togglePause(); };
$('mapB').onclick = () => { audio.sfx('click'); $('pause').hidden = true; enterMenu(true); };
function soundLabel() { $('soundB').textContent = 'Geluid: ' + (audio.muted ? 'uit' : 'aan'); }
$('soundB').onclick = () => { audio.start(); audio.setMuted(!audio.muted); soundLabel(); };

// ---------- Hoofdlus ----------
const clock = new THREE.Clock();
let tAll = 0;
let manualTick = false;   // test-hook: __snuf.manual(true) + __snuf.tick(dt) stapt het spel deterministisch
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (!manualTick) tick(dt);
  adaptQuality(dt);
  renderer.render(view.scene, view.camera);
}
function tick(dt) {
  tAll += dt;
  if (state === 'title' || state === 'map') { try { menu?.update(dt, tAll); } catch (e) { console.warn(e); } }
  if (game && (state === 'play' || state === 'intro' || state === 'win' || state === 'over')) {
    const g = game;
    try { g.level.update?.(dt, tAll, state === 'intro' || !g.player ? g.camera.position : g.player.pos); } catch (e) { console.warn('level.update', e); }
    try { g.village?.update?.(dt, tAll, state === 'intro' || !g.player ? g.camera.position : g.player.pos); } catch (e) { console.warn('village.update', e); }
    try { g.sky?.update?.(dt, tAll); } catch {}
    g.sparkles?.update?.(dt); g.drops?.update?.(dt);
    if (state === 'play' || state === 'win' || state === 'over') {
      if (state === 'play') g.stats.t += dt;
      // twee substappen voor stabiele botsingen
      const n = dt > 1 / 45 ? 2 : 1;
      for (let i = 0; i < n; i++) updatePlayer(dt / n);
      updateMonsters(dt, tAll);
      updatePickups(dt, tAll);
      updateSniff(dt, tAll);
      updatePill(dt, tAll);
      if (state === 'play') updatePortals(dt);
      // camera volgt achter Snuf als je niet zelf draait (MMO-stijl)
      // alleen als de stick (ongeveer) vooruit staat; zo vecht de camera niet tegen zijwaarts lopen
      cam.dragT += dt;
      const moving = Math.hypot(g.player.vel.x, g.player.vel.z) > 1.5;
      if (state === 'win') cam.yaw += dt * 0.35;                       // feestelijk rondje
      else if (cam.dragT > 1.0 && moving && camId === null && g.player.fwd > 0) {
        const diff = angDiff(cam.yaw, g.player.yaw + Math.PI);
        cam.yaw += diff * Math.min(1, dt * 2.2 * g.player.fwd);
        // pitch rustig terug naar de standaardhoek
        cam.pitch = damp(cam.pitch, CAM_PITCH0, 0.8 * g.player.fwd, dt);
      }
      g.shake = Math.max(0, g.shake - dt);
      placeCamera(dt);
      tripCamera(dt, tAll);
      updateTags();
      cullWorld();
      updateProgress();
      // licht en schaduw volgen Snuf (op schaduw-texels uitgelijnd tegen flikkeren)
      const pp = g.player.pos, sn = 28 / 1024;
      const qx = Math.round(pp.x / sn) * sn, qy = Math.round(pp.y / sn) * sn, qz = Math.round(pp.z / sn) * sn;
      g.moon.position.set(qx - 12, qy + 30, qz + 8); g.moon.target.position.set(qx, qy, qz);
      g.heroLight.position.set(pp.x, pp.y + 2.2, pp.z + 0.6);
    }
  }
}

// Automatische kwaliteit: haperde het beeld, dan scherpte en schaduwen omlaag
// Meet de echte frametijd (niet de afgekapte dt), sla de eerste seconden na start/pauze over (shaders
// compileren), en zak pas na twee slechte meetvensters achter elkaar.
let qAcc = 0, qN = 0, qBad = 0, qWarm = 3, qLast = 0;
function adaptQuality(dt) {
  const now = performance.now(), raw = qLast ? (now - qLast) / 1000 : dt; qLast = now;
  if (TESTMODE || state !== 'play' || document.hidden) { qAcc = qN = 0; return; }
  if (qWarm > 0) { qWarm -= dt; return; }
  if (raw > 0.5) return;                       // hikje (tab gewisseld e.d.) telt niet mee
  qAcc += raw; qN++;
  if (qN < 120) return;
  const avg = qAcc / qN; qAcc = 0; qN = 0;
  qBad = avg > 1 / 36 ? qBad + 1 : 0;
  if (qBad >= 2 && qLevel < QUALITY.length - 1) {
    qBad = 0; qLevel++;
    const hadShadows = renderer.shadowMap.enabled;
    applyQuality();
    if (hadShadows !== renderer.shadowMap.enabled) game?.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    resize(); qWarm = 2;
    store.set('q', qLevel);
    if (TESTMODE) console.log('kwaliteit omlaag →', qLevel);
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
window.__snuf = { get game() { return game; }, get state() { return state; }, input, cam, startLevel, enterMenu, renderer, get view() { return view; }, loseHeart: (d, f) => loseHeart(d, f),
  manual: on => { manualTick = !!on; }, tick: (dt = 1 / 30, n = 1) => { for (let i = 0; i < n; i++) tick(dt); renderer.render(view.scene, view.camera); },
  snap: () => { const y = cam.yaw, pi = cam.pitch; snapCamera(); cam.yaw = y; cam.pitch = pi; placeCamera(1, true); } };
