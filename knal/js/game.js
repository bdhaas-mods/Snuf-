// game.js — speelregie: koppelt de pure simulatie (physics.js) aan beeld, geluid, camera en invoer.
// Eén vaste simulatiestap met interpolatie; de echte tijd wordt altijd ingehaald (ook bij weinig beelden/s). Geen slow-motion; alleen een
// K.O. van de portier zet de wereld heel even stil.
import * as THREE from 'three';
import { KO } from './artkit.js';
import { maakMuur } from './sporen.js';
import { createSim, STEEL, MAAN, PLANEET, MAAN_STOF, STEP, VEREN, LAUNCH_Y, PORTIER_X, schotTijd, HELPER_DEF, SPIN_OP, XK, distanceCoins } from './physics.js';
import { WORM, GATES, ZONES, PORTIERS, HELPERS, gebied, kmh } from './balance.js';
import { maakAarde, AARDE_Z } from './world.js';
import { maakMijn, maakEdel, maakSteen } from './mijn.js';
import { ST } from './stijl.js';
import { REGEL } from './regel.js';
import { maakMaan } from './maan.js';
import { LAVA, ROOD, BREEK, luchtRood } from './stand.js';
import { maakRamp } from './ramp.js';
import { maakDemo, DEMOS } from './demo.js';
import { outfit } from './kleding.js';
import { geldSet, geldSoort, geldRang, geldTijd } from './geld.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const KIND = { gewoon: 'drup', dik: 'bolle', snel: 'sliert', vlieger: 'knob', gulle: 'gulle', plak: 'plak', rover: 'rover', helm: 'helm' };

const soort = (e) => e.kind === 'helm' ? 'helm' : e.kind === 'gulle' ? 'goud' : e.kind === 'vlieger' ? 'ballon' + (e.zn || 0) : 'zwam' + (e.zn || 0) + (e.wie | 0);

export function createGame({ scene, camera, world, actors, fx, sfx: sfxEcht, ui: uiEcht, meta, onEnd, onLaunch }) {
  // doet het spel iets voor (demo), dan zwijgen de meldingen en geluiden
  const niks = () => {}, stil = (o) => o && new Proxy(o, { get: (x, k) => (G.demo && typeof x[k] === 'function' ? niks : x[k]) }), ui = stil(uiEcht), sfx = stil(sfxEcht);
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
  const maanKlap = maakMaan(scene), ramp = maakRamp(scene); let rood = -1, roodD = -1, metT = 0; let slowT = 0, dakK = 0, valK = 0, spoorT = 0, maanT = 99;
  let nextSeed = 0, acc = 0, t = 0, hitT = 0, clock = 0, shake = 0, shakeX = 0, shakeY = 0, dragOn = false, dragX = 0, dragY = 0, pull = 0, pullV = 0, ang = 0.66, weakT = 9, endT = 0, ended = false, zone = -1, lastTap = 0, punch = 0, heroRot = 0, dreun = 0, hudT = 0, flyFrom = null, portN = 0, camOff = 0, plakActor = null;
  const view = new Map();      // entiteit-id -> beeldobject
  const pools = {};            // hulpje-soort -> vrije acteurs
  const hud = { speed: 0, max: 1, duiken: 0, maxDuiken: 0, meter: 0, afstand: 0, munten: 0, combo: 0, poortAfstand: 0, hop: 0 };
  const field = actors.createBlubField(scene, { cap: 48 });
  const paddo = actors.createKatapult(); scene.add(paddo.root); const tuin = actors.createTuin(); tuin.root.position.y = 0.45; scene.add(tuin.root); const muur = maakMuur(scene); let slaapT = 0, kolK = 0;
  const portiers = []; let portier = null, schild = null, dek = 1;
  const HOPT = { vx: 0, vy: 0, speed: 0 }, POPT = {}, hero2 = { x: 0, y: 0 }, spil = { x: 0, y: 0 }, HAND = 2.55, FH = { x: 0, y: 0, vx: 0, vy: 0 };

  // ---------- geld: bundels biljetten in de lucht, losse wapperende biljetten uit wat je kapot maakt ----------
  // tekeningen en soorten staan in geld.js: hoe verder je komt, hoe meer stapels en goud
  const luchtGeld = geldSet(scene, 130); let rang = 0; const keer = () => G.sim.stats.coinMult * G.sim.stats.sterWaarde;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

  const touw = [[0.42, 0x1d1240], [0.23, 0xffffff]].map(([d, c], i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(d, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: c })); m.visible = false; m.frustumCulled = false; m.position.z = 0.5 + i * 0.05; scene.add(m); return m; });
  function syncTouw(s) {       // draad van de Slingerspin: van zijn poten naar de handen van Snuf
    const aan = s.mode === 'spin' && !!G.ride; for (const m of touw) m.visible = aan; if (!aan) return;
    const z = heroRot, hx = hero2.x - Math.sin(z) * HAND, hy = hero2.y + Math.cos(z) * HAND, dx = spil.x - hx, dy = spil.y - hy; for (const m of touw) { m.position.x = hx; m.position.y = hy; m.scale.y = Math.hypot(dx, dy); m.rotation.z = -Math.atan2(dx, dy); }
  }
  // ---------- buit: biljetten springen uit wat je kapot maakt en vliegen naar je teller ----------
  const BUIT = 130, buitGeld = geldSet(scene, BUIT, 9);
  const buit = Array.from({ length: BUIT }, () => ({ aan: false })); let buitK = 0, doel = { x: 0.83, y: 0.05 }; const som = { n: 0, x: 0, y: 0, t: -9 };
  function geef(x, y, coins, muur, stil) {      // stil: wel biljetten, geen bedrag in beeld
    const n = muur ? 1 + (coins > 4) : Math.min(14, 4 + rang * 2 + (stil && coins > 40 ? 2 : 0)), vx = G.sim.s.vx;
    for (let i = 0; i < n; i++) { const b = buit[buitK++ % BUIT]; b.aan = true; b.t = -i * 0.018; b.soort = geldSoort(rang, Math.random()); b.x = x; b.y = Math.max(0.5, y); b.vx = (muur ? -4 : (i - (n - 1) / 2) * 21 / (n + 1)) + (Math.random() - 0.5) * 5; b.vy = 15 + Math.random() * 11; b.ph = Math.random() * 6; b.kant = (muur ? 0.12 : 0.42) + Math.random() * 0.2; b.x -= hero2.x; }
    if (stil) return; if (t - som.t > 0.45) { som.nieuw = true; som.n = 0; som.x = x; som.y = y; } som.n += coins; som.t = t; som.open = true;
  }
  function syncBuit(dt) {
    buitGeld.begin(); const c = G.cam, w = c.h * camera.aspect;
    for (const b of buit) {
      if (!b.aan) continue; b.t += dt; if (b.t < 0) continue;
      // het geld reist met Snuf mee (b.x is ten opzichte van hem), waaiert boven hem uit en schiet dan naar hem toe
      if (b.t < b.kant) { b.vy -= 38 * dt; b.vx *= 1 - 2.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y < 0.45) { b.y = 0.45; b.vy *= -0.5; } b.sx = b.x; b.sy = b.y - hero2.y; }
      else { const q = (b.t - b.kant) / 0.26; if (q >= 1) { b.aan = false; if (t - muntT > 0.045) { muntT = t; play('munt'); ui.muntHop(); } continue; } const k = q * q; _p.set(0, 0, 0); b.x = lerp(b.sx, 0, k); b.y = hero2.y + lerp(b.sy, 1.2, k); }
      { const L = b.soort > 1 ? 0.45 : 1; _q.setFromEuler(_e.set(0.7 * L * Math.sin(t * 9 + b.ph), 0.8 * L * Math.sin(t * 7 + b.ph * 2), 0.5 * Math.sin(t * 8 + b.ph * 3))); } _p.set(b.x + hero2.x, b.y, 3); _s.setScalar(b.t < b.kant ? Math.min(0.82, 0.35 + b.t * 7) : lerp(0.82, 0.32, (b.t - b.kant) / 0.26)); _m.compose(_p, _q, _s); buitGeld.zet(b.soort, _m);
    }
    buitGeld.klaar();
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
  // een ontploffing of een schot: het beeld springt in een tel naar achteren en komt daarna rustig terug
  let knalD = 0, knalZ = 0; const klapZoom = (k) => { knalD = Math.max(knalD, Math.min(1.25, k)); };
  const bump = (v) => { shake = Math.min(1.4, shake + v); };
  const seen = {}, hint = (k, str) => { if (G.kaart) return; if ((seen[k] = (seen[k] | 0) + 1) <= 2) ui.tip(str); };     // uitleg hooguit twee keer per sessie
  const pop = (str, kind, maat) => ui.pop(str, kind, maat);
  const tril = (p) => { try { if (!G.demo && meta.state.geluid.effect && navigator.vibrate) navigator.vibrate(p); } catch (e) { /* niet elk toestel kan trillen */ } };

  function setHero(kind) {
    const kl = outfit(meta.aan(kind)), sl = kind + '|' + kl.sleutel; if (G.heroKind === sl && G.hero) return;
    if (G.hero) { scene.remove(G.hero.root); G.hero.dispose(); }
    G.hero = kind === 'pip' ? actors.createPip(kl) : actors.createSnuf(kl); G.heroKind = sl; G.spoor = { ijs: [0x8ff2ff, 0xffffff], heelal: [0xff8fe0, 0x7fe9ff], lava: [0xff6a1e, 0xffd23a] }[kl.hoed && kl.hoed.set] || null; G.hero.root.rotation.order = 'ZYX'; scene.add(G.hero.root);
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
  /** wie midden in een rit opnieuw begint, laat niets achter: geen rijdier, spinrag, waterstraal of scheve Snuf */
  function ritSchoon() { endRide(false); legLeeg(); spoor.length = 0; steen.wis(); hogG = 0; straalVan = null; straal.visible = false; if (cocon) cocon.root.visible = false; if (G.hero) prikUit(); KO.t = 0; deukplek.visible = false; platT = platF = -1; deuk = 0; rolt = false; vogelTip = 0; kevertip = ''; HOPT.nood = 0; slaapT = 0; muur.mesh.visible = false; if (sfx.kolder) sfx.kolder(0); if (G.kolder) G.kolder.wis(); }
  function release(v) { if (v.pool) { v.a.root.visible = false; pools[v.pool].push(v.a); } }

  /** nieuwe ronde klaarzetten (Snuf in de Knalpaddo) */
  function start() {
    G.demo = G.demoWil = bewaar = null; maanKlap.zetStand(G.stand = meta.state.totaal.maan); world.maanStand(G.stand); rood = roodD = -1; vrijWeg(); vrijZ = 0; ritSchoon(); clearView(); const seed = nextSeed || (Math.random() * 2 ** 31 | 0); if (nextSeed) nextSeed++;
    const p = meta.portier(); G.seed = seed; G.runs++;
    G.sim = createSim({ stats: meta.stats(), seed, gates: meta.zwammen(), portier: { n: p.n, hp: p.hp }, eggChance: meta.state.rondes === 3 ? 1 : meta.state.rondes < 3 ? 0 : 0.3, ronde: meta.state.rondes, maan: meta.state.totaal.maan, eerst: meta.onbekend() }); G.kaart = false; ui.kennis(null); volg = meta.volgende(); volgOk = false; recOk = meta.state.rondes < 3; krNieuw(); ui.kracht(null);
    G.sim.gates.forEach((g, i) => { world.setHuid(i, null); world.setGang(i, g.gang.slice()); }); hapT = 0; hapN = 0; hapGeld = 0;      // de huid is weer heel, de gang ligt er nog
    setHero(meta.state.figuur); setPortier(p.n); act('klaar'); paddo.setPull(0, ang);
    G.phase = 'start'; G.paused = false; acc = 0; hitT = 0; slowT = 0; koT = 9; dreun = 0; shake = 0; pull = pullV = 0; dragOn = false; weakT = 9; endT = 0; ended = false; zone = 0; heroRot = 0; flyFrom = null;
    for (const n of ['regenboog', 'rek', 'vaart']) fx.screen(n, false); ui.tik(null); ui.wand(null); for (const n of TRAILS) fx.trail(n, false);
    G.cam.x = Math.min(G.cam.x, 4); return G;
  }
  // ---------- Reuzenzwam: happen bundelen tot smakkende beten, anders wordt het een brij ----------
  const VLEES = 0xffe3c2, HUID = 0xff6f61; let hapT = 0, hapN = 0, hapGeld = 0;
  function smak(s, dt) {
    hapT -= dt; if (!hapN || hapT > 0) return; const p = Math.min(1, hapN / 3); hapT = 0.11;
    play('spat', { vol: 0.55 + 0.3 * p }); burst('brok', s.x + 0.4, s.y + 1.0, { n: 4 + Math.round(4 * p), power: 0.7 + 0.5 * p, vx: s.vx * XK }); bump(0.10 + 0.08 * p); dreun = -0.05 - 0.05 * p; if (hapN >= 2) tril(8);
    if (hapGeld > 0) geef(s.x + 1.5, s.y + 1.4, hapGeld, true); hapN = hapGeld = 0;
  }
  const TRAILS = ['snelheid', 'regenboog', 'vuur', 'rook', 'duik', 'glinster'];
  function title() { start(); G.phase = 'titel'; }

  // ---------- invoer ----------
  let swY = 0, swK = 0; const input = {
    down(x, y) {
      if (G.paused) return;
      if (G.phase === 'start') { dragOn = true; document.body.classList.add('sleept'); dragX = x; dragY = y; }
      else if (G.phase === 'vlucht') { lastTap = t; G.sim.druk(true); swY = y; swK = 0; G.sim.tap(); drain(); }
    },
    /** vegen in de mijn: één veeg = één spoor. In dezelfde beweging telt pas weer een tweede als je flink doorveegt of omkeert */
    veeg() {},
    kies(k) { if (G.phase === 'vlucht' && !G.paused) { G.sim.tap(k); drain(); } },
    move(x, y) {
      if (!dragOn || G.phase !== 'start') return;
      const u = Math.min(innerWidth, innerHeight) * 0.42, dx = dragX - x, dy = y - dragY, d = Math.hypot(dx, dy);
      const np = clamp(d / u, 0, 1); if (Math.floor(np * 8) !== Math.floor(pull * 8)) play('rek', { p: np });
      pull = np; if (d > 10) ang = clamp(Math.atan2(dy, Math.max(dx, d * 0.25)), 0.14, 1.15);
      act('gespannen');
    },
    los() { if (G.sim) G.sim.druk(false); },
    up() {
      if (G.sim) G.sim.druk(false);
      if (!dragOn) return; dragOn = false; document.body.classList.remove('sleept');
      if (G.phase !== 'start') return;
      ui.schot(''); if (pull < 0.18) { pull = 0; act('klaar'); return; }
      shoot();
    },
    cancel() { if (G.sim) G.sim.druk(false); if (dragOn) { dragOn = false; document.body.classList.remove('sleept'); pull = 0; if (G.phase === 'start') act('klaar'); } },
  };
  function shoot() {
    // telt op het moment van aankomst: staat zijn schild dan omhoog, dan ketst Snuf af
    const L = les(); if (L) meta.state.gezien[L] = true; ui.schot('');
    const vak = kr.aan ? krVak() : '', P = trekkracht(), st = meta.startRun(), k = st.kaarten || {}, v = G.sim.stats.launchSpeed * (0.45 + 0.55 * P), crit = portier.straks(schotTijd(v));
    flyFrom = { x: G.hero.root.position.x, y: G.hero.root.position.y, t: 0 };
    G.sim.launch(P, ang, crit, { reserve: k.reservevuur, raket: k.neusraket, voltreffer: k.voltreffer });
    G.phase = 'vlucht'; paddo.release(); dots.visible = false; act('vlieg', { launch: true }); acc = 0;
    ui.kracht(null); if (onLaunch) onLaunch(); drain();
    if (vak === 'goud') { play('voltreffer'); pop('Perfect launch!', 'super'); burst('ring', flyFrom.x, flyFrom.y + 1, { power: 1.6 }); burst('munten', flyFrom.x, flyFrom.y + 1, { n: 10, power: 1.2 }); tril([20, 20, 60]); } else if (vak === 'rood') pop('Weak launch…', 'rood');
  }

  // ---------- gebeurtenissen uit de simulatie ----------
  function drain() { const E = G.sim.events; for (let i = 0; i < E.length; i++) on(E[i]); E.length = 0; }
  // na een rit: hoe beter het moment, hoe voller de knal; alleen de allerbeste krijgen een kreet
  const beloon = (e) => { const q = e.q || 0, x = G.sim.s.x, y = G.sim.s.y + 1; if (q > 0.93) { play('voltreffer'); pop('Awesome!', 'super'); burst('voltreffer', x, y, { power: 0.8 }); tril([20, 20, 60]); bump(0.5); } else if (q > 0.6) { play('boem', { vol: 0.7 }); tril(35); bump(0.3); } else play('sprong'); burst('wolkje', x, y - 0.8, { power: 0.6 + q }); if (q > 0.35) burst('vonken', x, y, { n: Math.round(4 + 14 * q), power: 0.7 + q * 0.7 }); };
  const spat = (e, s) => burst('spetter', e.x, e.y, { color: soort(e), power: e.kind === 'dik' ? 1.35 : 1, vx: s.vx * XK, muur: e.how === 'muur' });
  const aarde = maakAarde(scene); let aardeVuil = false; const mijn = maakMijn(scene); mijn.bouw(); const edel = maakEdel(scene), steen = maakSteen(scene, (q) => { play('glim', { r: 2, n: 4 }); burst('vonken', hero2.x, hero2.y + 1, { n: 10, power: 1.1, color: [0x7fe9ff, 0xff9be0, 0xa8ff9a][q.soort] }); if (q.geld) { burst('munten', hero2.x, hero2.y + 1, { n: 10, power: 1.2 }); geef(hero2.x, hero2.y + 1.6, q.geld, false, true); } }); let mijnK = 0, mijnNa = null;
  let cocon = null, kevertip = '', bliksem = null; const hitKever = () => { if (G.ride) { G.ride.action = ''; G.ride.setAction('tik'); } };
  function on(e) {
    const simNu = G.sim;
    const s = G.sim.s, v = e.id ? view.get(e.id) : null;
    if (G.onEvent) G.onEvent(e);
    switch (e.type) {
      case 'knal': setTimeout(() => { if (G.sim === simNu && G.phase === 'vlucht') play('nies', { groot: 1, vol: 0.55 }); }, 900); klapZoom(0.6 + 0.5 * e.pull); play('twang', { p: e.pull }); burst('wolkje', G.hero.root.position.x, G.hero.root.position.y, { power: 0.8 + e.pull * 0.6 }); burst('vonken', 0.9, 3, { n: 8, power: 0.8 }); bump(0.5); break;
      case 'portier': {
        act('stuiter'); hitT = e.blok ? 0.05 : 0.1; ui.schade(clamp((e.x - G.cam.x) / (G.cam.h * camera.aspect) + 0.5, 0.1, 0.9), clamp(0.5 - (4.6 - G.cam.y) / G.cam.h, 0.12, 0.8), e.dmg, e.blok, e.crit); tril(e.blok ? 15 : 45); ui.portierHp(e.frac, PORTIERS[e.n % 3].naam);
        if (e.blok && !e.ko) { schild.action = ''; schild.setAction('tik'); play('tok'); burst('vonken', e.x - 1.6, 1.7, { n: 9 }); bump(0.4); pop('Blocked!', 'rood'); break; }
        portier.setAction(e.ko ? 'ko' : 'geraakt'); burst('ring', e.x - 0.6, 1.8, { power: 1.1 });
        if (e.crit) { play('voltreffer'); pop('Direct hit!', 'super'); burst('voltreffer', e.x, 2, { power: 1.2 }); bump(0.9); }
        else { play('plet', { combo: 1 }); bump(0.45); }
        if (e.ko) {     // het ENIGE moment waarop de wereld stilvalt: effen vlak, groot woord, portier vliegt weg
          hitT = KO_T; koT = 0; play('ko'); tril([30, 30, 120]); ui.ko(PORTIERS[e.n % 3].naam, e.coins, { vlak: false, ms: KO_T * 1000 }); fx.ko(e.x, 2.2);
        }
        break; }
      case 'stuiter': {
        act('inslag'); play('stuiter', { combo: e.combo }); dreun = -0.10; bump(0.16);
        break; }
      case 'plet': {
        if (v) { view.delete(e.id); const how = e.how === 'stuiter' || e.how === 'duik' ? 'plat' : 'weg'; v.a.x = e.x;
          // hooguit een handvol rakkers vliegt weg, de rest ploft: anders zie je niets meer
          if (t - wegT > 0.25) { wegT = t; wegN = 0; } if (how === 'weg' && ++wegN > 4) { field.kill(v.a, 'plof'); spat(e, s); if (e.coins && s.mode !== 'kar') geef(e.x, e.y, e.coins, false, true); break; }
          // geraakt = uit elkaar gespat; een enkeling vliegt eerst weg en spat bij de landing
          const weg = e.how === 'los' || e.how !== 'muur' && e.how !== 'stuiter' && how !== 'plof' && (e.how === 'duik' ? e.id % 4 === 0 && Math.abs(e.x - s.x) > 1.5 : e.id % 2 === 0);
          if (e.how === 'stuiter') { field.kill(v.a, 'plat'); burst('spetter', e.x, Math.max(0.5, e.y * 0.55), { color: soort(e), power: 1.35, vx: s.vx * XK * 0.55 }); } else if (!weg) { field.kill(v.a, 'plof'); spat(e, s); }
          else { const side = e.how === 'stuiter' ? 1 : e.x < s.x ? -0.35 : 1; field.kill(v.a, 'weg', { vx: s.vx * XK * 0.6 + side * (7 + e.id % 5 * 2.4), vy: 12 + e.id % 7 * 2 }); v.a.opPlof = (b) => burst('spetter', b.x, 0.4, { color: soort(e), power: 0.75 }); } }
        if (e.how === 'vuur') burst('vonken', e.x, e.y);
        if (e.kind === 'gulle') { burst('munten', e.x, e.y, { n: 28 }); play('gulle'); }
        if (e.coins && (s.mode !== 'kar' || e.kind === 'gulle')) geef(e.x, e.y, e.coins, e.how === 'muur', e.kind !== 'gulle');
        if (e.how === 'muur') { play('spat', { vol: 0.7 }); bump(0.12); break; }
        play('spat', { groot: e.how === 'duik' });
        break; }
      case 'afzet': act('stuiter'); break;
      case 'kussen': burst('wolkje', s.x, 0.3, { power: 1.3 }); play('sprong'); break;
      case 'boei': act('stuiter'); play('doorstart'); pop('Life Buoy!', 'super'); burst('ring', s.x, s.y + 1, { power: 1.5 }); burst('wolkje', s.x, 0.4, { power: 1.6 }); tril([30, 30, 60]); break;
      case 'redding': act('stuiter'); play('dash'); burst('dash', s.x, 1); burst('stof', s.x, 0.1, { power: 0.8 }); dreun = -0.15; break;
      case 'slag': if (G.ride) { G.ride.action = ''; G.ride.setAction('slag'); } play('vleugel'); burst('wolkje', s.x - 0.6, s.y - 1.1, { power: 0.45 }); break;
      case 'karsprong': act('klaar'); act('juich'); play('sprong'); burst('stof', s.x - 0.8, 0.1, { power: 0.7, n: 5 }); if (e.n > 1) burst('wolkje', s.x - 0.6, s.y - 0.2, { power: 0.6 }); tril(12); break;
      case 'karraak': bump(0.12); break;
      case 'ritbom': if (v) { view.delete(e.id); release(v); } klapZoom(1.0); bump(1.1); dreun = -0.3; play('boem', { vol: 0.8 }); burst('knal', e.x, 1, { power: 1.5 }); burst('vonken', e.x, 1, { n: 14, power: 1.2 }); if (G.ride) G.ride.setAction(G.rideKind === 'geldkar' ? 'tik' : 'spring'); tril([50, 20, 30]); pop('BOOM! Faster!', 'super'); break;
      case 'karland': act('slak'); play('tok', { vol: 0.5 }); burst('stof', s.x, 0.1, { power: 0.9 }); burst('vonken', s.x - 0.6, 0.2, { n: 5, power: 0.6 }); bump(0.22); dreun = -0.10; if (G.ride) G.ride.setAction('tik'); break;
      case 'mijnin': ui.tik('Tap: jump!'); play('plof'); play('graaf', { vol: 0.5 }); bump(0.4); tril(20); break;
      case 'mijnhop': act('klaar'); act('juich'); play('sprong'); burst('vonken', s.x - 0.8, s.y + 0.1, { n: 5, power: 0.7, diep: AARDE_Z + 1.6 }); tril(10); break;
      case 'mijnlus': play('riser'); play('dash', { vol: 0.6 }); act('klaar'); act('juich'); klapZoom(0.5); tril(20); break;
      case 'mijngeld': play('munt'); burst('munten', s.x + 0.8, s.y + 1.8, { n: 1, power: 0.6, diep: AARDE_Z + 1.6 }); break;
      case 'mijnstop': bump(0.12); play('tok', { vol: 0.4 }); break;
      case 'mijnland': act('slak'); play('tok', { vol: 0.6 }); burst('vonken', s.x - 0.8, s.y + 0.1, { n: 8, power: 0.8, diep: AARDE_Z + 1.6 }); bump(0.2); if (G.ride) G.ride.setAction('tik'); break;
      case 'mijnzak': play('gulle'); play('meter'); if (e.i) ui.tik(null); if (G.ride) G.ride.setAction('tik'); burst('munten', s.x + 1.5, s.y + 2, { n: 14, power: 1.3, diep: AARDE_Z + 1.6 }); geef(s.x + 1, s.y + 2.5, e.coins, false, true); pop(e.n >= e.van ? 'JACKPOT!' : e.n + ' / ' + e.van, 'super'); tril([15, 15, 30]); bump(0.3); break;
      case 'mijnpuin': if (e.i) ui.tik(null); play('boem', { vol: 0.7 }); play('poort', { p: 0.6 }); aardKlets(s.x + 2, s.y + 1.5, 14, 1.6, [0x8d8aa8, 0x625d80, 0xa7683d]); act('klaar'); act('slak'); bump(1.0); tril([50, 20, 40]); pop('Crash!', 'rood'); break;
      case 'mijnmis': if (e.i) ui.tik(null); break;
      case 'mijnlos': klapZoom(e.alles ? 1.2 : 0.7); blijf('kiep'); act('stuiter'); play('boem', { vol: 0.8 }); if (e.alles) { play('vuurwerk'); play('voltreffer'); burst('ring', s.x, s.y + 1, { power: 2 }); } burst('brok', s.x, 0.6, { n: 20, power: 1.8, vx: s.vx * XK * 0.6, kleuren: [0x8d8aa8, 0x625d80, 0xa7683d] }); burst('munten', s.x + 0.6, s.y + 0.6, { n: Math.round(8 + 24 * e.q), power: 1.2 + 1.2 * e.q }); bump(0.6 + 0.6 * e.q); dreun = -0.3; tril(e.alles ? [40, 20, 80] : 40); ui.tik(null); pop((e.alles ? 'GIANT BOOST! +' : 'Out of the mine! +') + ui.geld(e.coins), 'super'); break;
      case 'karkiep': { klapZoom(0.6 + 0.4 * e.q); blijf('kiep'); act('stuiter'); play('knal', { vol: 0.8 }); play('gulle'); burst('munten', s.x + 0.6, s.y + 0.6, { n: Math.round(8 + 24 * e.q), power: 1.1 + 0.5 * e.q }); burst('wolkje', s.x, 0.6, { power: 0.8 + e.q }); if (e.vol) { play('vuurwerk'); burst('ring', s.x, s.y + 1, { power: 1.6 }); } bump(0.4 + 0.5 * e.q); tril(e.vol ? [25, 20, 60] : 30); pop((e.vol ? 'Cart full! +' : 'Cart empty! +') + ui.geld(e.coins), 'super'); break; }
      case 'web': { if (v) v.a.webStuk && v.a.webStuk(true); if (!cocon) { cocon = actors.createHelper('cocon'); } G.hero.root.add(cocon.root); cocon.root.visible = true; cocon.action = ''; cocon.setAction('om'); fx.trail('duik', false); act('klaar'); play('plak'); play('spat', { vol: 0.5 }); burst('klets', s.x, s.y + 1, { color: 0xf6f2ff, power: 1, n: 10 }); bump(0.45); tril([20, 20, 40]); break; }
      case 'weblos': klapZoom(0.5); if (cocon) cocon.root.visible = false; act('stuiter'); play('stuiter', { combo: 2 }); play('spat', { vol: 0.6 }); burst('brok', s.x, s.y + 0.9, { n: 12, power: 0.9, vx: s.vx * XK, kleuren: [0xf6f2ff, 0xd9cdf6, 0xffffff] }); burst('klets', s.x, 0.3, { color: 0xf6f2ff, power: 1.2, n: 12 }); burst('stof', s.x, 0.1, { power: 0.9 }); bump(0.4); tril(30); break;
      case 'gehapt': if (G.ride) G.ride.setAction('hap'); play('plak'); play('inslag', { vol: 0.6 }); burst('klets', spil.x, spil.y - 0.8, { color: 0xfff0cc, power: 0.7, n: 6 }); bump(0.6); tril([40, 40, 40, 40, 40]); pop('Chomp!', 'rood'); ui.tik(null); break;
      case 'uitgespuugd': blijf('los'); act('stuiter'); play('plet', { combo: 1 }); play('sprong'); burst('klets', s.x, s.y + 0.6, { color: 0xfff0cc, power: 1.1, n: 10 }); break;
      case 'spinlos': blijf('los'); act('stuiter'); beloon(e); break;
      case 'vuur': { klapZoom(0.6 + 0.4 * e.q); blijf('vuur'); act('vlieg', { launch: true }); play('knal'); burst('knal', s.x + Math.cos(e.a) * 1.4, s.y + Math.sin(e.a) * 1.4, { power: 0.6 + 0.4 * e.q }); bump(0.6); beloon(e); break; }
      case 'grond': {
        act('inslag'); play('inslag', { p: e.imp / 90 }); burst('stof', e.x, 0.1, { power: 0.6 + e.imp / 50 }); bump(0.2 + e.imp * 0.008); dreun = -0.10 - e.imp * 0.004; break; }
      case 'tok': act('inslag'); play('tok'); burst('vonken', e.x, e.y, { n: 9, power: 0.8 }); bump(0.35); if (v) v.a.bump(-5); if (G.tokTip !== G.runs && s.dives > 0) { G.tokTip = G.runs; ui.tip('Helmet! Tap to dash'); } break;
      case 'prik': {      // vast op de stekelhelm: samen tollen
        prikV = v ? v.a : null; prikA = 0.001; prikStof = 0; if (prikV) { prikV.set('prik'); prikV.bump(-7); } fx.trail('duik', false); act('geprikt'); G.hero.bump(-6);
        play('tok'); play('doorn'); play('plak', { vol: 0.5 }); burst('vonken', e.x, e.y - 0.3, { n: 12, power: 0.9 }); bump(0.7); dreun = -0.2; hitT = 0.06; tril([30, 20, 30]); pop('Ouch!', 'rood');
        kennis('helm', { id: 'helm', naam: 'Spike Helmet' }, e); hint('prik', 'Tap to break free!'); break; }
      case 'priktik': play('rek', { p: clamp(s.modeT / s.modeMax, 0, 1) }); G.hero.bump(5); if (prikV) prikV.bump(4); burst('zweet', s.x, s.y + 2.6); tril(8); break;
      case 'priklos': klapZoom(0.6); prikUit(); act('stuiter'); play('knal', { vol: 0.8 }); play('sprong'); burst('knal', e.x, e.y - 0.6, { power: 0.6 }); burst('ring', e.x, e.y - 0.4, { power: 1.3 }); burst('vonken', e.x, e.y - 0.6, { n: 14, power: 1.1 }); bump(0.6); tril(35); break;
      case 'veer': if (v) { v.a.druk = 0.01; } fx.trail('duik', false); act('inslag'); play('rek', { p: 0.4 + e.maat * 0.3 }); burst('stof', e.x, 0.1, { power: 0.6 + e.maat * 0.2 }); bump(0.15 + e.maat * 0.1); kennis('veer', { id: 'veer', naam: 'Bounce Shroom' }); break;
      case 'veerweg': act('stuiter'); play('sprong'); play('stuiter', { combo: 6 + e.maat * 4 + (e.dash ? 4 : 0) }); burst('ring', e.x, e.y, { power: 1 + e.maat * 0.35, color: 0xb8ff6a }); burst('stof', e.x, 0.1, { power: 0.5, n: 4 }); tril(e.maat > 1 || e.dash ? 35 : 18); if (e.hoog > 30) pop('Boing!', 'super'); break;
      case 'comboweg': break;
      case 'duik': act('duik'); play('duik'); fx.trail('duik', true); burst('dash', e.x, e.y + 1); break;
      case 'duikval': break;
      case 'duikraak': {
        fx.trail('duik', false); act('inslag');
        // KLAP: alles schaalt met valhoogte en het aantal geraakte rakkers
        const K = e.kracht; burst('duikklap', e.x, 0.05, { power: clamp(K * 1.35, 0.6, 2.4), n: e.n }); bump(0.2 + K * 0.4); dreun = -0.14 - K * 0.16;
        play('inslag', { p: clamp(K / 1.8, 0, 1) }); if (e.n) play('plet', { combo: s.combo, vol: 0.6 });
        if (e.hoog) { play('sprong'); burst('ring', e.x, 1, { power: 1.2 + e.hoog / 30 }); tril(e.hoog > 25 ? [20, 20, 50] : 25); if (e.hoog > 20) pop(e.hoog > 34 ? 'To the moon!' : 'Boing!', 'super'); }
        if (e.perfect) { burst('voltreffer', e.x + 1, 1.2, { power: 0.5 + Math.min(e.chain, 6) * 0.1 }); play('hulp'); if (e.chain >= 3 && e.chain % 3 === 0) pop('Streak ' + e.chain + '!', 'super'); }
        break; }
      case 'lading': play('meter'); burst('lading', s.x, s.y + 1); break;
      case 'leeg': play('niet'); break;
      case 'hop': act('stuiter'); play('sprong'); burst('stof', s.x, s.y, { power: 0.5 }); break;
      case 'hulp': if (ui.renTik) { ui.renTik = 0; ui.tik(null); } {
        if (v) { view.delete(e.id); release(v); } G.eind = 0;
        { const film = DEMOS.has(e.kind), g = (film ? 'd_' : 'k_') + e.kind; if (KENNIS[e.kind] && !meta.state.gezien[g] && !G.stil && !G.demo) { meta.state.gezien[g] = meta.state.gezien['k_' + e.kind] = true; G.kaart = true; if (film) G.demoWil = { k: e.kind, e: { ...e } }; ui.kennis({ id: e.kind, stappen: KENNIS[e.kind], film }, kaartDicht); } }
        play('hulp'); fx.trail('duik', false); tril(18); if (kevertip === e.kind) { kevertip = ''; ui.toast('New: ' + HELPERS.find((h) => h.id === e.kind).naam + ' unlocked!', e.kind); }
        if (e.kind === 'boembes') { klapZoom(1.15); bump(1.2); dreun = -0.4; play('boem'); burst('knal', e.x, 1, { power: 1.6 }); burst('vonken', e.x, 1, { n: 16, power: 1.3 }); act('stuiter'); }
        else if (e.kind === 'pluis') { ui.tip('Hit a dash: longer turbo!'); play('pluis'); fx.trail('regenboog', true); fx.screen('regenboog', 0.45); burst('confetti', e.x, e.y, { n: 16, power: 1.3 }); act('vlieg'); }
        else { spoor.length = 0; hogG = 0; HOPT.nood = 0; G.ride = grab(e.kind); G.rideKind = e.kind; G.ride.setAction({ walvis: 'pomp', raketslak: 'span', vuurvogel: 'open', onweer: 'rijd', egel: 'rol', worm: 'graaf', kikker: 'spring', hemelpijl: 'vlieg', bij: 'rijd', spin: 'zwaai', kanonkrab: 'mik', geldkar: 'rijd' }[e.kind]); act({ walvis: 'slak', raketslak: 'slak', vuurvogel: 'slak', onweer: 'slak', egel: 'klaar', worm: 'slak', kikker: 'slak', hemelpijl: 'slak', bij: 'slak', spin: 'vuurvogelhang', kanonkrab: 'klaar', geldkar: 'slak' }[e.kind]); play({ walvis: 'bubbel', raketslak: 'slak', vuurvogel: 'vogel', worm: 'graaf', kikker: 'kwaak', hemelpijl: 'slak', bij: 'bij', spin: 'sprong', kanonkrab: 'plak', geldkar: 'gulle' }[e.kind]); rookX = NaN; if (e.kind === 'hemelpijl') fx.trail('rook', true);  if (e.kind === 'worm') { burst('brok', e.x, 0.8, { n: 16, power: 1.5, vx: s.vx * XK * 0.7, kleuren: [0x8a4a28, 0xc89060, 0x5a3458] }); burst('stof', e.x, 0.3, { power: 1.4 }); bump(0.5); play('boem', { vol: 0.45 }); } if (UITLEG[e.kind]) hint(e.kind, UITLEG[e.kind]); }
        break; }
      case 'wolk': { act('stuiter'); play('sprong'); if (v) v.a.setAction('zweef'), v.a.setAction('boing'); burst('wolkje', e.x, e.y + 0.8, { power: e.dash ? 1.4 : 1 }); if (e.dash) { fx.trail('duik', false); bump(0.3); play('stuiter', { combo: 12 }); } break; }
      case 'pijlknal': klapZoom(e.q > 1 ? 0.7 : 0.4); { const g = e.q > 1; play('knal', { vol: g ? 0.9 : 0.6 }); if (g) play('voltreffer'); burst('knal', s.x - 1.2, s.y - 0.6, { power: g ? 1.0 : 0.6 }); burst('vonken', s.x - 1.2, s.y - 0.6, { n: g ? 16 : 7, power: g ? 1.4 : 0.8, color: g ? 0x9bff5a : 0xffb04a }); if (g) burst('ring', s.x, s.y + 1, { power: 1.3 }); bump(g ? 0.6 : 0.3); tril(g ? [20, 15, 45] : 20); break; }
      case 'pijlboem': klapZoom(1); fx.trail('rook', false); endRide(false); act('stuiter'); play('boem'); burst('knal', s.x, s.y + 0.6, { power: 1.4 }); burst('brok', s.x, s.y + 0.6, { n: 9, power: 0.9, vx: s.vx * XK, kleuren: [0xf4f0ff, 0xe8402c, 0xffd873] }); bump(0.8); tril([60, 30, 30]); break;
      case 'pijllos': fx.trail('rook', false); endRide(true); act('stuiter'); play('sprong'); burst('wolkje', s.x - 0.6, s.y, { power: 1 }); if (e.n >= 3) { play('vuurwerk'); burst('vuurwerk', s.x + 1, s.y + 2, { n: 2 }); } break;
      case 'bijtik': { if (G.ride) { G.ride.setAction('rijd'); G.ride.setAction('op'); } act('slak'); act('mep'); play('tok', { vol: 0.7 }); play('zoem', { p: clamp(s.vy / 40, 0, 1), op: true }); burst('munten', s.x + 0.4, s.y + 0.6, { n: 1 }); burst('stof', s.x - 1.6, s.y - 0.9, { power: 0.45, n: 3 }); bump(0.10); tril(8); break; }
      case 'bijlos': klapZoom(0.7); { ui.tik(null); endRide(true); act('stuiter'); play('sprong'); play('gulle'); burst('ring', s.x, s.y + 1, { power: 1.4 }); burst('munten', s.x + 1, s.y + 1, { n: Math.round(8 + 12 * e.q), power: 1.3 }); bump(0.5); tril([25, 20, 50]); pop((e.q >= 0.85 ? 'Bee tamed! +' : 'Nice ride! +') + ui.geld(e.coins), 'super'); break; }
      case 'bijaf': klapZoom(0.6); ui.tik(null); blijf('gooi'); act('geprikt'); play('vleugel'); play('zoem', { p: 1 }); burst('dash', s.x, s.y + 1); bump(0.4); tril(30); pop('Thrown off!', 'rood'); break;
      case 'bijsmak': act('inslag'); G.hero.bump(-7); play('inslag', { p: 1 }); play('grond'); burst('stof', s.x, 0.1, { power: 1.7 }); burst('brok', s.x, 0.4, { n: 7, power: 0.8, vx: s.vx * XK }); bump(1.1); dreun = -0.42; hitT = 0.07; tril([60, 20, 30]); break;
      case 'kwal': act('stuiter'); play('sprong'); play('stuiter', { combo: 6, vol: 0.7 }); if (v) { v.a.setAction('zweef'); v.a.setAction('boing'); } burst('vonken', e.x, e.y + 1.2, { n: 7, power: 0.8, color: 0x2ff0dc }); if (e.dash) { fx.trail('duik', false); bump(0.3); } tril(20); break;
      case 'bolkikker': klapZoom(1.15); { const D = [0, 1]; act('stuiter'); fx.trail('duik', false); play('boem', { vol: 0.8 }); play('kwaak', { n: 4 }); play('spat'); burst('knal', e.x, e.y, { power: 1.5 }); burst('brok', e.x, e.y, { n: 16, power: 1.3, vx: s.vx * XK * 0.5, kleuren: [0x35b85a, 0xd8f05a, 0x35b85a] }); burst('klets', e.x, e.y, { color: 0xd8f05a, n: 10, power: 1.1 }); burst('brok', e.x, e.y - 4.3, { n: 5, power: 1, vx: s.vx * XK * 0.6, kleuren: [0xff8a2a, 0x7a3ad0, 0xffe0b8] }); burst('wolkje', s.x - D[0], s.y - D[1], { power: 1.4 }); pop('Sky high!', 'super'); bump(0.85); hitT = 0.05; tril([50, 20, 30]); break; }
      case 'hoed': act('stuiter'); fx.trail('duik', false); play('sprong'); play('grond'); burst('stof', e.x, e.y, { power: e.dash ? 2 : 1.3 }); burst('ring', e.x, e.y + 0.4, { power: 1.3 }); bump(e.dash ? 0.6 : 0.35); tril(25); break;
      case 'overzwam': pop('OVER THE SHROOM!', 'super', 'groot'); play('gulle'); play('knal', { vol: 0.5 }); burst('vuurwerk', s.x + 4, s.y + 3, { power: 1.2 }); tril([30, 40, 30]); break;
      case 'maanraak': { const P = e.planeet; if (!G.demo && !P) { const n = meta.state.totaal.maan = Math.max(meta.state.totaal.maan + 1, e.n); meta.save(); maanKlap.zetStand(n, s.x); G.stand = n; setTimeout(() => { if (G.stand === n && n < BREEK) world.maanStand(n); }, 900); if (n === LAVA || n === ROOD || n === BREEK) setTimeout(() => { if (G.sim.s === s) pop(n === LAVA ? 'THE MOON IS CRACKING!' : n === ROOD ? 'THE MOON IS BURNING!' : 'THE MOON BREAKS!', 'rood', 'groot'); }, 1300); } pop(P ? 'PLANET CRASH!' : 'MOON CRASH!', 'super', 'groot'); } act('inslag'); play('boem'); play('grond'); maanKlap.raak(G.cam.x, s.y, G.cam.h * camera.aspect); burst('knal', s.x + 2, s.y + 1, { power: 2 }); ui.flits('#fff', 0.35); bump(1.4); tril([60, 40, 90]); break;
      case 'maanval': maanT = 0; maanKlap.door(s.x, s.y); act('sleur'); play('slak', { vol: 0.8 }); play('duik'); klapZoom(0.6); fx.trail('duik', false); break;
      case 'meteoor': { const ver = Math.abs(e.x - G.cam.x) - G.cam.h * camera.aspect * 0.5; if (ver > 6 || G.cam.y > 60) break; burst('knal', e.x, 0.8, { power: 0.45 + 0.3 * e.m }); burst('brok', e.x, 0.6, { n: 5, power: 0.8 + 0.2 * e.m, kleuren: [0xff5a26, 0xffc23a, 0x5a2a4a] }); if (clock - metT > 0.16) { metT = clock; play('boem', { vol: Math.min(0.45, 0.16 + 0.10 * e.m) }); bump(0.15 + 0.12 * e.m); } break; }
      case 'aster': klapZoom(0.55); act(s.mode === 'maan' ? 'sleur' : 'stuiter'); play('plet', { combo: 5 }); play('knal', { vol: 0.5 }); play('gulle', { vol: 0.8 }); burst('brok', e.x, e.y, { n: 16, power: 1.5, vx: s.vx * XK * 0.6, kleuren: [0x8a78b8, 0x5ff0ff, 0xff7ae0] }); burst('vonken', e.x, e.y, { n: 14, power: 1.2, color: 0x9ff6ff }); burst('munten', e.x, e.y, { n: 14, power: 1.3 }); fx.trail('duik', false); bump(0.5); hitT = 0.04; tril(35); break;
      case 'rog': klapZoom(0.8); act('stuiter'); play('vleugel'); play('sprong'); burst('ring', e.x, e.y, { power: 1.4, color: 0x8fa0ff }); burst('dash', s.x, s.y + 1); burst('vonken', e.x, e.y, { n: 10, power: 1, color: 0xffe25a }); fx.trail('duik', false); bump(0.35); tril(25); break;
      case 'sterkwal': klapZoom(0.9); act('stuiter'); play('sprong'); play('stuiter', { combo: 9, vol: 0.8 }); burst('ring', e.x, e.y, { power: 1.8, color: 0xff9af0 }); burst('vonken', e.x, e.y, { n: 12, power: 1.1, color: 0xff9af0 }); pop('Boing!', 'super'); fx.trail('duik', false); bump(0.4); tril([20, 20, 40]); break;
      case 'portaal': klapZoom(0.5); act('stuiter'); play('voltreffer', { vol: 0.8 }); play('vuurwerk', { vol: 0.5 }); ui.flits('#c9a0ff', 0.4); burst('ring', s.x, s.y + 1, { power: 2, color: 0xb070ff }); burst('vonken', s.x, s.y + 1, { n: 16, power: 1.4, color: 0x8ff6ff }); pop('Star gate!', 'super'); fx.trail('duik', false); tril([30, 20, 50]); break;
      case 'maanling': klapZoom(0.6); act('stuiter'); play('kwaak', { n: 2 }); play('knal', { vol: 0.5 }); burst('brok', e.x, e.y - 1, { n: 12, power: 1.2, vx: s.vx * XK * 0.6, kleuren: [0xe2cfcf, 0xa98ad0, 0xff6a2a] }); burst('munten', e.x, e.y, { n: 8, power: 1 }); fx.trail('duik', false); bump(0.4); tril(25); break;
      case 'maanklap': if (e.breek) { world.maanStand(BREEK); pop('RUN!', 'rood', 'groot'); } slowT = 2.5; act('inslag'); maanKlap.slag(e.x); play('boem'); play('grond'); play('ko', { vol: 0.8 }); burst('knal', e.x, 1, { power: 2.4 }); burst('brok', e.x, 1, { n: 22, power: 1.8, kleuren: [0xe2cfcf, 0xa98ad0, 0xff5a26, 0xffc23a] }); ui.flits('#fff2c0', 0.35); klapZoom(1.25); bump(1.4); dreun = -1.2; tril([120, 60, 200]); break;
      case 'maanlos': act('vlieg'); play('knal'); play('gulle'); burst('vuurwerk', s.x, 2, { power: 1.4 }); klapZoom(1); bump(0.8); break;
      case 'ruimte': play('gulle', { vol: 0.7 }); klapZoom(0.5); break;
      case 'astro': klapZoom(0.25); act(s.mode === 'maan' ? 'sleur' : 'stuiter'); play('knal', { vol: 0.35 }); play('gulle', { vol: 0.6 }); burst('munten', e.x, e.y, { n: 9, power: 1 }); burst('brok', e.x, e.y + 0.8, { n: 9, power: 0.9, vx: s.vx * XK * 0.6, kleuren: [0xf4f6ff, 0x8fe6ff, 0xff9226] }); fx.trail('duik', false); bump(0.25); tril(18); break;
      case 'ufo': klapZoom(0.8); act(s.mode === 'maan' ? 'sleur' : 'stuiter'); play('knal', { vol: 0.6 }); play('gulle', { vol: 0.9 }); burst('munten', e.x, e.y, { n: 16, power: 1.3 }); burst('brok', e.x, e.y + 0.6, { n: 14, power: 1.2, vx: s.vx * XK * 0.6, kleuren: [0xa05cff, 0x7be04a, 0xffcf2e] }); fx.trail('duik', false); bump(0.6); tril(40); break;
      case 'ballon': klapZoom(0.35); act('stuiter'); play('knal', { vol: 0.45 }); play('gulle', { vol: 0.8 }); burst('munten', e.x, e.y, { n: 12, power: 1.1 }); burst('brok', e.x, e.y + 0.6, { n: 9, power: 0.9, vx: s.vx * XK * 0.6, kleuren: [0xff3b4a, 0xffffff, 0xff3b4a] }); fx.trail('duik', false); bump(0.3); tril(24); break;
      case 'slakboem': HOPT.nood = 0; klapZoom(1.1); if (G.ride && G.ride.rig) G.ride.rig.flash(0); fx.trail('rook', false); endRide(false); act('stuiter'); play('boem'); burst('knal', s.x, s.y + 0.4, { power: 1.5 }); burst('brok', s.x, s.y + 0.6, { n: 12, power: 1.1, vx: s.vx * XK * 0.7, kleuren: [0xff3b4a, 0xffcf2e, 0xc89060] }); burst('stof', s.x, 0.3, { power: 1.4 }); bump(0.9); tril([70, 30, 40]); pop('Too late!', 'rood'); break;
      case 'naarlevel': setTimeout(() => G.snapCam && G.snapCam(), 0); break;
      case 'raketweg': vrijWeg(); if (G.ride) { vrijR = G.ride; vrijK = G.rideKind; G.ride = null; vrijR.root.scale.setScalar(BIG); if (vrijR.rig) vrijR.rig.flash(0); } rookX = NaN; play('slak', { vol: 0.7 }); break;
      case 'raketlos': klapZoom(0.5 + 0.3 * e.q); act('stuiter'); play('sprong'); play('knal', { vol: 0.5 }); burst('wolkje', s.x, s.y - 0.4, { power: 0.9 }); bump(0.3); tril(25); break;
      case 'raketinslag': vrijWeg(); play('boem', { vol: 0.8 }); burst('knal', e.x, e.y + 0.4, { power: 1.7 }); if (!e.laag) burst('vuurwerk', e.x, e.y, { n: 1 }); burst('brok', e.x, e.y + 0.6, { n: 14, power: 1.4, kleuren: [0xff3b4a, 0xffcf2e, 0xc89060] }); burst('vonken', e.x, e.y + 0.5, { n: 14, power: 1.3 }); if (e.laag) burst('stof', e.x, 0.2, { power: 1.6 }); bump(e.laag ? 0.5 : 0.25); tril([30, 15, 30]); break;
      case 'slaksprong': klapZoom(0.55 + 0.45 * e.q); if (G.ride) { if (G.ride.rig) G.ride.rig.flash(0); G.ride.setAction('raket'); legLeeg(); const o = (pools.raketslak || []).pop() || kindNew('raketslak'); o.root.visible = true; o.root.position.set(G.ride.root.position.x, 0, -0.15); o.root.rotation.set(0, 0, 0); o.root.scale.copy(G.ride.root.scale); if (o.rig) o.rig.flash(0); o.setAction('kaal'); G.leave = { a: o, k: 'raketslak', t: 0, blijf: true }; } ui.tik(null); play('knal'); play('slak'); burst('stof', s.x - 1, 0.2, { power: 1 + e.q }); burst('knal', s.x - 2.6, s.y + 0.6, { power: 0.40 + 0.35 * e.q }); bump(0.3 + 0.5 * e.q); beloon(e); break;
      case 'walvispomp': play('bubbel', { vol: 0.55 }); burst('klets', s.x + 0.2, s.y + 0.3, { color: 0x8fe0ff, n: 3, power: 0.4 }); bump(0.10 + 0.12 * e.p); tril(10); break;
      case 'walvisspuit': klapZoom(1.0 + 0.4 * e.p); ui.tik(null); if (G.ride) { G.ride.setAction('spuit'); straalVan = { x: G.ride.root.position.x + 0.8 * WALVIS_M, y: G.ride.root.position.y + 3.5 * WALVIS_M, t: 0, d: 0.45 + 0.3 * e.p }; blijf('spuit'); } act('stuiter'); play('boem', { vol: 0.7 }); play('spat'); play('vleugel'); burst('klets', s.x, s.y, { color: 0x8fe0ff, n: 16, power: 1.6 }); burst('ring', s.x, s.y, { power: 1.4 }); bump(0.9); tril([40, 20, 60]); pop(e.p > 0.95 ? 'To the stars!' : e.p > 0.4 ? 'Whoosh!' : 'Up you go!', 'super'); break;
      case 'vogelval': vogelZ = Math.max(vogelZ, -0.2); play('vogel'); act('slak'); klapZoom(0.4); if (G.ride) G.ride.setAction('dicht'); if (!G.stil) { ui.tik('Hold: wings out! Let go: dive!'); vogelTip = 3.2; } break;
      case 'vogelopen': if (G.ride) G.ride.setAction('open'); play('vleugel'); burst('wolkje', s.x - 0.8, s.y - 0.8, { power: 0.8 }); if (s.kracht > 34) tril(18); break;
      case 'vogeldicht': if (G.ride) G.ride.setAction('dicht'); play('duik', { vol: 0.6 }); break;
      case 'vogelgrond': play('grond'); burst('stof', s.x, 0.2, { power: 1.3 }); burst('vonken', s.x, 0.4, { n: 8, power: 0.9 }); bump(0.7); tril([30, 20, 30]); pop('Too low!', 'rood'); break;
      case 'vogelweg': klapZoom(0.9); ui.tik(null); endRide(true); act('stuiter'); play('vogel'); beloon(e); break;
      case 'bliksem': { if (G.ride) G.ride.setAction('flits'); if (!bliksem) { bliksem = actors.createBliksem(); scene.add(bliksem.root); } bliksem.toon(s.x + 0.4, s.y + 0.3, e.x, 0.2); play('donder', { n: e.n }); burst('vonken', e.x, 0.6, { n: 12, power: 1.1 }); burst('stof', e.x, 0.1, { power: 1.5 }); bump(0.3 + 0.05 * e.n); dreun = -0.12; tril(15 + 4 * e.n); if (e.n) geef(e.x, 1.5, e.coins, false, true); if (e.n > 3) pop(e.n + ' at once!', 'super'); break; }
      case 'hogsprong': if (G.ride) G.ride.setAction('spring'); play('sprong'); break;
      case 'hogland': if (G.ride) G.ride.setAction('land'); play('inslag', { vol: 0.5 }); burst('stof', s.x, 0.1, { power: 1.6 }); burst('ring', s.x, 0.3, { power: 1 }); bump(0.4); dreun = -0.2; tril(20); break;
      case 'ritlos': klapZoom(0.8); ui.tik(null); hogG = 0; endRide(true); act('stuiter'); play('sprong'); play('gulle'); burst('ring', s.x, s.y, { power: 1.4 }); beloon(e); geef(s.x, s.y + 1, e.coins, false, true); bump(0.5); tril([25, 20, 40]); break;
      case 'diamant': play('meter'); play('gulle', { vol: 0.6 }); klapZoom(0.35); burst('vonken', e.x, e.y, { n: 12, power: 1.4, color: [0x7fe9ff, 0xff9be0, 0xa8ff9a][e.soort], diep: AARDE_Z + 1.6 }); aardKlets(e.x, e.y, 6, 1.0, [[0x7fe9ff, 0xffffff, 0x39a8f0], [0xff9be0, 0xffffff, 0xd048b0], [0xa8ff9a, 0xffffff, 0x3cc060]][e.soort]); steen.plop(e.x, e.y, e.soort, 1.3, 0); if (G.ride) G.ride.hapT = t; pop('Boost!', 'super'); bump(0.3); tril([15, 10, 25]); break;
      case 'wormkeer': if (s.y > -0.6) break; play('graaf', { vol: 0.5 }); aardKlets(s.x + 0.8, s.y + 1, 5, 0.6); break;
      case 'rots': play('rots'); aardKlets(e.x, e.y, 14, 1.2, [0x9aa0c4, 0x6a70a0, 0xd0d4ea]); bump(0.7); tril([30, 20, 40]); break;
      case 'wormuit': case 'wormin': { const uit = e.type === 'wormuit'; play(uit ? 'boem' : 'inslag', { vol: uit ? 0.5 : 0.45 }); play('graaf'); aardKlets(e.x + 0.6, 0.1, uit ? 14 : 10, uit ? 1.5 : 1.1); burst('stof', e.x, 0.2, { power: uit ? 1.5 : 1.1 }); bump(uit ? 0.5 : 0.35); dreun = uit ? -0.2 : -0.12; tril(uit ? 24 : 14); break; }
      case 'wormop': ui.tik(null); play('graaf'); break;
      case 'wormlos': klapZoom(0.9); spoor.length = 0; endRide(false); act('stuiter'); play('boem', { vol: 0.75 }); beloon(e); burst('brok', s.x, 0.6, { n: 18, power: 1.7, vx: s.vx * XK * 0.6, kleuren: [0x7a4a5a, 0x5a3458, 0x9a6a70] }); burst('stof', s.x, 0.2, { power: 1.8 }); geef(s.x, 2, e.coins, false, true); bump(0.8); dreun = -0.3; ui.tik(null); break;
      case 'kikraak': play('meter'); play('voltreffer', { vol: 0.35 + 0.1 * e.n }); burst('vonken', s.x, s.y + 0.5, { n: 6 + 3 * e.n, power: 0.9, color: 0x7ab8ff }); tril(18); break;
      case 'kikmis': play('kwaak', { vol: 0.45, n: -2 }); break;
      case 'kikland': play('plet', { combo: 1 }); play('inslag', { vol: 0.35 + 0.1 * e.k }); burst('stof', s.x, 0.1, { power: 1.1 + 0.25 * e.k }); burst('ring', s.x, 0.3, { power: 0.8 + 0.2 * e.k }); bump(0.35 + 0.1 * e.k); dreun = -0.18; break;
      case 'kiksprong': play('kwaak', { n: e.n, vol: 0.8 }); if (e.ok) { play('sprong'); burst('wolkje', s.x - 0.6, 0.3, { power: 1 + 0.2 * e.n }); } break;
      case 'kiklos': blijf('loop'); act('stuiter'); play('kwaak', { n: 5 }); beloon(e); break;
      case 'turbouit': fx.trail('regenboog', false); fx.screen('regenboog', false); break;
      case 'plak': play('plak'); ui.tip('Sticky! Dash to break free'); break;
      case 'los': burst('klets', s.x, s.y + 0.6, { color: 'plak', power: 1 }); play('plet', { combo: 1 }); break;
      case 'ei': if (v) { view.delete(e.id); release(v); } play('gulle'); burst('munten', e.x, e.y, { n: 8 }); break;
      case 'ster': { const vv = view.get(e.id); if (vv) view.delete(e.id); play('munt'); burst('munten', e.x, e.y, { n: 1, power: 0.6 }); if (s.mode === 'kar' && G.ride) G.ride.setAction('tik'); if (s.mode === 'worm' && G.ride) G.ride.hapT = t; if (e.rit && e.rit % 6 === 0) { play('meter'); burst('vonken', e.x, e.y, { n: 6 }); } break; }
      case 'weg': if (v) { view.delete(e.id); if (v.pool) release(v); else field.kill(v.a, 'direct'); } break;
      // ---------- Reuzenzwam ----------
      case 'poort': { const q = G.sim.gates[e.i]; if ((world.gates?.[e.i]?.bas || 0) !== q.basis || q.vd) world.setGang(e.i, q.gang.slice(), q.basis); } ui.tik(null); endRide(); for (const n of TRAILS) if (n !== 'regenboog') fx.trail(n, false); if (G.hero.action !== 'bal') rol = 0; act('bal'); play('inslag', { p: 0.8 }); world.shakeGate(e.i, 1); bump(0.6); break;
      case 'huid': platT = -1; act('bal'); deuk = 1; hitT = 0.06; bump(1); dreun = -0.3; tril([30, 20, 40]); world.setHuid(e.i, e.y); play('poort', { p: 0.9 }); play('spat', { groot: true }); burst('klets', e.x, e.y, { color: HUID, power: 1.7 }); burst('klets', e.x + 1, e.y + 0.4, { color: VLEES, power: 1.3 }); burst('ring', e.x, e.y, { power: 1.8 }); break;
      case 'flop': platF = 0; act('opbuik'); play('plak'); play('tok', { vol: 0.6 }); burst('stof', s.x - 2, 0.2, { power: 1.1 }); dreun = -0.12; break;
      case 'rolstuit': if (e.op) { play('stuiter', { combo: 3, vol: 0.6 }); deuk = 0.7; bump(0.12); } burst('klets', s.x, s.y + 0.1, { color: VLEES, n: 6, power: 0.7 }); play('spat', { vol: 0.5 }); dreun = -0.08; break;
      case 'hap': world.eet(e.i, e.kolom, e.bits); hapN += e.vers; hapGeld += e.schat ? 0 : e.coins; if (e.schat) { play('gulle'); burst('munten', s.x + 1.5, s.y + 1.2, { n: 9 }); geef(s.x + 1.5, s.y + 1.4, e.coins); } break;
      case 'edelsteen': play('gulle'); play('voltreffer', { vol: 0.7 }); klapZoom(0.35); burst('vonken', e.x, e.y, { n: 10 + 2 * e.R | 0, power: 1 + 0.3 * e.R, color: [0x7fe9ff, 0xff9be0, 0xa8ff9a][e.soort] }); steen.plop(e.x, e.y, e.soort, e.R, e.coins); bump(0.4 + 0.15 * e.R); tril([20, 20, 50]); pop((e.R > 3 ? 'Giant diamond! +' : e.R > 2 ? 'Big diamond! +' : 'Diamond! +') + ui.geld(e.coins), 'super'); break;
      case 'geldzak': play('gulle'); play('voltreffer'); burst('munten', e.x + 1, e.y + 1, { n: 20, power: 1.5 }); geef(e.x + 1, e.y + 1.4, e.coins, false, true); bump(0.6); tril([20, 20, 40]); pop('Big stash! +' + ui.geld(e.coins), 'super'); break;
      case 'bocht': play('sprong', { vol: 0.6 }); burst('klets', s.x + 0.5, e.y + (e.op ? 0 : 2), { color: VLEES, power: 1.3, n: 9 }); bump(0.35); tril(18); break;
      case 'vast': { const q = G.sim.gates[e.i]; meta.zetGang(e.i, q.gang, false, q.vd); } meta.save(); hitT = 0.05; bump(0.8); tril(50); world.shakeGate(e.i, 0.7); play(e.huid ? 'tok' : 'plak'); burst('klets', s.x + 1, s.y + 0.8, { color: e.huid ? HUID : VLEES, power: 0.9 }); if (e.huid) { hitT = 0.09; bump(1.1); dreun = -0.3; platT = 0; act('pannenkoek'); play('plet', { combo: 1 }); play('spat', { vol: 0.8 }); burst('stof', s.x - 1, s.y + 1, { power: 1.2 }); pop(e.achter ? 'Splat! Almost out!' : 'Splat! Too slow!', 'rood'); } ui.tik(null); break;
      case 'doorbraak': klapZoom(1.25); {
        const g = G.sim.gates[e.i]; ui.tik(null); ui.wand(null); meta.zetGang(e.i, g.gang, false, g.vd); world.setHuid(e.i, s.y + 1, true); world.shakeGate(e.i, 1); hitT = e.eerste ? 0.16 : 0.08; bump(1.4); dreun = -0.4; tril(e.eerste ? [40, 40, 120] : [30, 30, 60]);
        play('poortdoor'); play('vuurwerk'); act('stuiter'); burst('knal', e.x + 1, s.y + 1, { power: 1.6 }); burst('klets', e.x + 1, s.y + 1, { color: HUID, power: 2.2, n: 14 }); burst('klets', e.x + 3, s.y + 1.4, { color: VLEES, power: 1.8, n: 12 }); burst('munten', e.x + 7, s.y + 2, { n: e.eerste ? 18 : 9 }); if (e.eerste) burst('confetti', e.x + 4, s.y + 2, { n: 30, power: 1.4 }); burst('brok', e.x + 1, s.y + 1, { n: 18, power: 1.7, vx: s.vx * XK }); burst('brok', e.x + 4, s.y + 1.5, { n: 8, power: 2.2, vx: s.vx * XK * 1.6 }); fx.screen('flits', 'wit');
        pop(e.eerste ? 'Breakthrough!' : 'Through!', 'super', 'groot'); setTimeout(() => G.sim === simNu && ui.toast((e.eerste ? 'Giant Shroom beaten: +' : 'Shroom bonus: +') + ui.geld(e.coins), 'ster'), 700);
        { const h = HELPERS.find((q) => q.gratis && q.na === e.i + 1); if (h && !G.sim.stats.helpers[h.id]) { G.sim.stats.helpers[h.id] = 1; G.sim.addTest('hulp', h.id, e.x + 110, { bij: 5.5, onweer: 5.5 }[h.id] || 0); kevertip = h.id; } }      // elke zwam geeft een nieuw figuur
        break; }
      case 'bordje': play('record'); burst('vuurwerk', s.x + 9, 7, { n: 8 }); ui.toast('To be continued… but feel free to fly on! +250,000 cash'); break;
      case 'reserve': klapZoom(0.9); fx.trail('regenboog', false); fx.screen('regenboog', false); play('doorstart'); bump(0.8); burst('knal', s.x, 1, { power: 1.2 }); act(s.mode === 'boor' ? 'bal' : 'vlieg'); pop('Backup Fire!', 'rood'); break;
      case 'ren': act('ren'); burst('stof', s.x, 0.1, { power: 0.6, n: 4 }); ui.renTik = 1; ui.tik('Tap: jump on someone!'); break;
      case 'renhop': act('stuiter'); play('sprong'); burst('stof', s.x - 0.4, 0.1, { power: 0.7, n: 4 }); tril(12); break;
      case 'gered': ui.tik(null); pop('Back in!', 'super'); play('voltreffer', { vol: 0.7 }); burst('ring', s.x, s.y + 1, { power: 1.1 }); tril([15, 20, 40]); break;
      case 'spoor': if (e.laag > e.van) { if (e.laag === 1 && !G.demo && (meta.state.gezien.sporen | 0) !== 1) { meta.state.gezien.sporen = true; pop('Sleepy spores! Move!', 'rood'); } if (e.laag === 3) { play('gaap'); tril(30); } } break;
      case 'ontsnapt': play('record'); pop('Escaped!', 'super'); burst('vonken', s.x, s.y + 1, { n: 14, power: 1 }); tril([15, 25, 40]); break;
      case 'einde': if (e.reason === 'slaap') { play('snurk'); pop('Zzz…', 'super'); } ui.tik(null); endRide(); for (const n of TRAILS) fx.trail(n, false); fx.screen('regenboog', false); if (e.reason !== 'wal') act('moe'); play('moe'); G.phase = 'einde'; endT = 0; break;
    }
  }

  // ---------- hulpjes-acteurs (hergebruikt) ----------
  const IDLE = { onweer: 'zweef', egel: 'loop', boembes: 'loop', raketslak: 'idle', vuurvogel: 'vlieg', pluis: 'zweef', worm: 'gat', kikker: 'loop', ei: 'zweef', wolk: 'zweef', kwal: 'zweef', ballon: 'zweef', astro: 'zweef', ufo: 'zweef', aster: 'zweef', rog: 'zweef', sterkwal: 'zweef', portaal: 'zweef', maanling: 'zweef', bolkikker: 'zweef', hemelpijl: 'loop', bij: 'zweef', walvis: 'zweef', spin: 'zweef', kanonkrab: 'loop', geldkar: 'loop', veer0: 'rust', veer1: 'rust', veer2: 'rust' };
  function grab(kind) {
    const pool = pools[kind] || (pools[kind] = []), a = pool.pop() || kindNew(kind); a.root.visible = true; a.root.rotation.set(0, 0, 0); a.root.scale.setScalar(1); if (a.rig) a.rig.flash(0); a.kind = kind; if (a.webStuk) a.webStuk(false); if (a.hang) a.hang(0); if (IDLE[kind]) a.setAction(IDLE[kind]); return a;
  }
  const blijf = (n) => { const a = G.ride; if (!a) return; a.setAction(n); G.ride = null; legLeeg(); G.leave = { a, k: G.rideKind, t: 0, blijf: true }; };      // hij blijft staan waar hij was en schiet zo uit beeld
  function legLeeg() { const L = G.leave; if (L) { L.a.root.visible = false; pools[L.k].push(L.a); G.leave = null; } }      // de vorige vertrekker terug in de voorraad, anders raakt hij zoek
  function endRide(fly) { if (!G.ride) return; const a = G.ride; G.ride = null; if (fly) { legLeeg(); G.leave = { a, k: G.rideKind, t: 0 }; } else { a.root.visible = false; pools[G.rideKind].push(a); } }

  // de eerste keer dat je een figuur raakt, staat het spel stil met één kaart: wat doe jij, en wat gebeurt er
  // ---------- voordoen: de echte vlucht gaat even aan de kant, het spel speelt zelf een rit met dit figuur en zet daarna alles terug ----------
  let bewaar = null, demoBezig = false, demoT = 0;
  const kern = (dt) => { demoBezig = true; update(dt); demoBezig = false; };
  const schoon = () => { vrijWeg(); vrijZ = 0; ritSchoon(); clearView(); acc = hitT = slowT = shake = dreun = 0; knalD = knalZ = 0; koT = 9; maanT = 99; fx.trail('duik', false); fx.trail('rook', false); if (fx.clearTrails) fx.clearTrails(); fx.update(3, FH); };
  function demoStart() {
    const w = G.demoWil; if (!w || G.demo) return; const s = G.sim.s; bewaar = { sim: G.sim, e: w.e, cam: { ...G.cam }, zoom, camLead, zone, volg, volgOk, recOk, kevertip, hoogStap, maanT, prik: s.mode === 'prik' }; G.demoWil = null; volg = null; recOk = true; demoT = 0;
    G.demo = maakDemo(w.k, { zet(S) { schoon(); G.sim = S; G.phase = 'vlucht'; heroRot = 0; act('vlieg'); S.events.length = 0; syncCam(0.016, true); kern(1 / 60); }, tik() { G.sim.druk(true); G.sim.tap(); drain(); G.sim.druk(false); }, druk: (aan) => G.sim.druk(aan), verder: () => kern(1 / 60) }); G.demo.begin();
  }
  function demoStop() {
    G.demoWil = null; if (!G.demo) return; const b = bewaar; bewaar = null; schoon(); G.demo = null; G.sim = b.sim; G.phase = 'vlucht'; volg = b.volg; volgOk = b.volgOk; recOk = b.recOk; kevertip = b.kevertip; hoogStap = b.hoogStap; maanT = b.maanT; zone = b.zone; heroRot = 0; G.sim.druk(false);
    syncHero(0, 0.001); syncEnts(0, 0.001); syncCam(0.016, true); Object.assign(G.cam, b.cam); zoom = b.zoom; camLead = b.camLead; G.kaart = false; on(b.e); hudT = 0;      // en hij zit weer precies waar hij zat
  }
  const kaartDicht = () => { demoStop(); G.kaart = false; };
  const KENNIS = {
    helm: [['duik', 'Dash: it breaks'], ['tik', 'Without a dash you get stuck: tap to break free']],
    veer: [['duik', 'Land on the cap'], ['omhoog', 'You fly right through the stem']],
    bolkikker: [['duik', 'Hit him anywhere: BOOM!'], ['omhoog', 'He blasts you sky high']],
    walvis: [['duik', 'You drop into his blowhole'], ['tik', 'Tap fast: pump him up'], ['omhoog', 'He blasts you to the stars!']],
    boembes: [['duik', 'Land on his bomb'], ['omhoog', 'BOOM, high into the air']],
    raketslak: [['duik', 'He loads up. Wait longer: further and faster!'], ['tik', 'Tap: the rocket fires with you on it']],
    kanonkrab: [['omhoog', 'The barrel swings up and down'], ['tik', 'Tap: you fly where it points']],
    geldkar: [['duik', 'The cart races into the mine!'], ['tik', 'Tap to jump the gaps, tap again in the air'], ['ster', 'Grab every bag for a giant launch!']],
    bij: [['tik', 'Tap as fast as you can: slap her!'], ['omhoog', 'Faster taps: higher and faster'], ['duik', 'Too slow? She throws you off']],
    hemelpijl: [['tik', 'Tap when the needle is on green'], ['omhoog', 'Three boosts, but red blows it up']],
    spin: [['omhoog', 'Grab his thread: he reels you in'], ['tik', 'Tap: let go before it eats you']],
    onweer: [['tik', 'Tap: lightning right below you'], ['ster', 'Aim for the crowd, then recharge']],
    egel: [['duik', 'He rolls over everyone and grows'], ['tik', 'Tap: jump, and slam down']],
    worm: [['duik', 'Hold your finger down: he dives'], ['omhoog', 'Let go: he leaps out of the ground!'], ['ster', 'Grab the diamonds: speed boost!']],
    kikker: [['duik', 'He squats when he lands'], ['tik', 'Tap right then: bigger leap!']],
    pluis: [['omhoog', 'You have turbo'], ['duik', 'Hit a dash: longer turbo']],
    vuurvogel: [['omhoog', 'He climbs with you, then he drops'], ['duik', 'Let go: he dives and gains speed'], ['tik', 'Hold: wings out, up you go! Pull up in time']],
  };
  const kennis = (k, d, e) => { const film = DEMOS.has(k), g = (film ? 'd_' : 'k_') + k; if (meta.state.gezien[g] || G.stil || G.kaart || G.demo) return; meta.state.gezien[g] = meta.state.gezien['k_' + k] = true; G.kaart = true; if (film) G.demoWil = { k, e: { ...e } }; ui.kennis({ ...d, film, stappen: KENNIS[k] }, kaartDicht); };
  const UITLEG = { walvis: 'Tap fast: pump him up!', hemelpijl: 'Tap on green!', raketslak: 'Load up… tap to fire!', geldkar: 'Tap: jump!', vuurvogel: '', spin: 'Let go before it eats you!', kanonkrab: 'Tap: shoot where it points!', onweer: 'Tap: lightning!', egel: 'Tap: jump!', worm: 'Hold = dive, let go = leap!', kikker: 'Tap when he lands!' };
  const OPVAL = 1.25;      // hulpjes staan vóór de renners en zijn een slag groter: geen pijltje nodig
  const GROOT = { boembes: 1.2, geldkar: 1.08, pluis: 1.5, spin: 1.2, wolk: 1, kwal: 1.25, ballon: 1.05, astro: 1.7, ufo: 1.65, aster: 1.7, rog: 1.7, sterkwal: 1.6, portaal: 1.9, maanling: 1.6, bolkikker: 1.05, walvis: 0.95, bij: 1.1, onweer: 1.1, egel: 1, vuurvogel: 1, hemelpijl: 1.15 };
  let beeldNr = 0, spinZicht = 0;      // hangt er een spin in de buurt? dan gaat het beeld wat verder open zodat je hem ziet zitten
  function syncEnts(k, dt) {
    ramp.begin(G.phase === 'start' || G.phase === 'titel' ? null : G.sim.s, t, G.demo ? 0 : Math.max(0, rood), G.stand | 0, (G.stand | 0) >= LAVA && !G.sim.s.weg && !G.demo && !(G.sim.s.mode === 'maan' && G.sim.s.fase === 2) ? clamp((G.cam.y - MAAN + 75) / 45, 0, 1) : 0); const E = G.sim.ents, K = keer(), wormD = G.sim.s.mode === 'worm' ? lerp(G.sim.s.px, G.sim.s.x, k) - G.sim.s.x : null; spinZicht = 0; beeldNr++; luchtGeld.begin(); rang = geldRang(gebied(G.sim.s.x), K); fx.geld = rang;
    for (let i = 0; i < E.length; i++) {
      const e = E[i], y = lerp(e.py, e.y, k), x = wormD !== null && e.rit ? e.x + wormD : lerp(e.px, e.x, k);
      if (e.type === 'ster') {
        if (Math.abs(x - G.cam.x) < G.cam.h * camera.aspect * 0.5 + 2 && Math.abs(y - G.cam.y) < G.cam.h * 0.5 + 2) { const so = geldSoort(Math.min(5, geldRang(gebied(e.x), K) + (e.rijk ? 2 : 0)), e.id * 0.618034 % 1); const a = t * 3.2 + e.ph; _q.setFromEuler(_e.set(0.2 * Math.sin(a * 0.7), (so > 1 ? 0.3 : 0.6) * Math.sin(a), 0.16 * Math.sin(a * 1.3))); { const o = y < -0.5 || (e.rit && G.sim.s.mode === 'worm') ? AARDE_Z + 0.8 : 0; _p.set(x, y + Math.sin(t * 3 + e.x) * 0.1 + 0.24 * o, o); } _s.setScalar(so === 4 ? 1.0 : 0.86); _m.compose(_p, _q, _s); luchtGeld.zet(so, _m); }
        continue;
      }
      let v = view.get(e.id);
      if (!v) {
        if (e.type === 'dorp') v = { a: field.spawn('juicher', x, { y: 0, vx: e.vx, scale: 1.15, z: -2.4 - (e.id % 4) * 0.35, state: 'loop' }), pool: null };
        else if (e.type === 'blub') { v = { a: field.spawn(soort(e), x, { y, vx: e.vx || 0.01, scale: e.kind === 'gulle' ? 1.7 : e.kind === 'helm' ? 1.55 : 1.36, z: e.kind === 'gewoon' ? -0.75 + (e.id * 0.618 % 1 - 0.5) * 1.1 : e.kind === 'gulle' || e.kind === 'helm' ? 0.75 : 0, state: e.fly ? 'vrij' : 'loop' }), pool: null, fly: e.fly }; }
        else { v = { a: grab(e.kind), pool: e.kind, fly: e.fly }; }
        view.set(e.id, v);
      }
      v.beeld = beeldNr;
      if (e.type === 'zaad') { if ((v.a.root.visible = Math.abs(x - G.cam.x) < 32)) { v.a.root.position.set(x, y + 0.25 * Math.sin(t * 2.2 + e.ph), 0.05); v.a.update(dt, t, HOPT); } continue; }
      if (e.type === 'veer') { if (!(v.a.root.visible = Math.abs(x - G.cam.x) < 26)) continue; v.a.druk = G.sim.s.veer === e ? Math.max(0.01, e.h - G.sim.s.y) : 0; v.a.root.position.set(x, y - 0.31, -1.3); v.a.root.scale.set(1, 1, 0.25);      // plat en achter de renners en Snuf langs: je vliegt gewoon voor de steel langs
        v.a.update(dt, t, HOPT); continue; }
      if (e.type !== 'hulp' && e.type !== 'wolk') { v.a.hid = e.fly && Math.abs(y - G.cam.y) > G.cam.h * 0.5 + 3; v.a.x = x; v.a.vx = e.vx; if (e.type === 'blub' && !e.fly && (v.a.state === 'loop' || v.a.state === 'paniek')) { const st = G.sim.s.bang || G.sim.s.brand > 0 ? 'paniek' : 'loop'; if (st !== v.a.state) v.a.set(st); } if (e.type !== 'dorp') v.a.y = y; if (e.type === 'blub' && !e.fly && G.sim.s.brand > 0.2 && Math.abs(x - G.cam.x) < 40) ramp.opHoofd(x, y + (e.kind === 'gulle' ? 0.6 : 0), v.a.z || 0, e.id); if (e.fly) v.a.rot = Math.sin(t * 2 + e.ph) * 0.2; }
      else { const SP = e.kind === 'spin'; if (!(v.a.root.visible = SP ? Math.abs(x - G.cam.x) < 95 : Math.abs(y + 1 - G.cam.y) < G.cam.h * 0.5 + 4)) continue; const H = e.type === 'hulp'; if (SP) { if (x > G.sim.s.x - 4 && x - G.sim.s.x < 62) spinZicht = 1; v.a.hang(SPIN_OP / 1.5, dt, t); } v.a.root.position.set(x + (e.kind === 'bij' ? 0.5 * Math.sin(t * 3.1 + e.ph) : 0), y + (SP ? SPIN_OP + 0.2 : H ? 0.2 : 0) + (e.kind === 'bij' ? 0.55 * Math.sin(t * 6.2 + 2 * e.ph) : 0), SP ? -0.2 : H ? 1.1 : 0); v.a.root.scale.setScalar((GROOT[e.kind] || 1.15) * (H ? OPVAL : 1)); HOPT.vx = e.vx; HOPT.vy = 0; if (e.kind === 'bolkikker') v.a.setAction(Math.abs(x - hero2.x) < 15 && Math.abs(y + 2.7 - hero2.y) < 10 ? 'bang' : 'zweef'); v.a.update(dt, t, HOPT); if (e.kind === 'worm' && x > G.cam.x - 16 && x < G.cam.x + 18 && (hoopT -= dt) <= 0) { hoopT = 0.16; burst('brok', x - 1.6, 0.5, { n: 2, power: 0.7, vx: e.vx * XK * 0.6, kleuren: [0x8a4a28, 0xc89060, 0x5a3458] }); burst('stof', x - 2.2, 0.1, { power: 0.4, n: 2 }); } }
    }
    luchtGeld.klaar(); ramp.klaar(G.cam, camera.aspect, maanKlap.onderkant);
    for (const [id, v] of view) if (v.beeld !== beeldNr) { view.delete(id); if (v.pool) release(v); else field.kill(v.a, 'direct'); }      // bestaat niet meer in de simulatie: ook uit beeld
  }

  // ---------- tollen op een stekelhelm: draaihoek van het duo, stofkring en duizel-lijnen ----------
  // waterstraal van de wolkenwalvis: drie lagen, van zijn spuitgat tot onder Snuf
  const WALVIS_M = 1.5; let straalVan = null, hoogStap = 0; const straal = new THREE.Group(); straal.visible = false; scene.add(straal);
  for (const [b, c, z] of [[0.62, 0x1a0b38, 0], [0.50, 0x4fb4ff, 0.02], [0.24, 0xe8fbff, 0.04]]) { const g = new THREE.PlaneGeometry(2, 1, 1, 18).translate(0, 0.5, z), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, depthWrite: false, transparent: true })); m.frustumCulled = false; m.renderOrder = 2.7 + z; m.userData.b = b; straal.add(m); }
  function syncStraal(dt) {
    if (!straalVan) { straal.visible = false; return; } const S = straalVan; S.t += dt; if (S.t > S.d + 0.35) { straalVan = null; straal.visible = false; return; } straal.visible = true; const af = clamp((S.t - S.d) / 0.35, 0, 1), x1 = hero2.x, y1 = hero2.y - 0.2;
    if (S.t < S.d) { S.x1 = x1; S.y1 = y1; } const X = S.x1, Y = S.y1 - 14 * af * af, H = Math.max(1, Y - S.y); straal.position.set(0, 0, -0.3);
    for (const m of straal.children) { const P = m.geometry.attributes.position, n = 19; for (let i = 0; i < n; i++) { const u = i / (n - 1), k = m.userData.b * (1 - 0.35 * u) * (1 - af) * (1 + 0.22 * Math.sin(u * 16 - t * 38 + m.userData.b * 9)) * (u > 0.93 ? 1.5 : 1), q = u * u * (3 - 2 * u), x = S.x + (X - S.x) * (0.35 * u + 0.65 * u * u) + 0.10 * Math.sin(u * 9 - t * 30), y = S.y + H * u; const j = P.count === n * 2 ? (n - 1 - i) * 2 : 0; P.setXYZ(j, x - k, y, 0); P.setXYZ(j + 1, x + k, y, 0); } P.needsUpdate = true; }
  }
  let vogelD = 0, vogelZ = 0, vogelTip = 0;
  let prikV = null, prikA = 0, prikStof = 0;
  const wervel = new THREE.Group(); wervel.visible = false; scene.add(wervel);
  for (const [r, h, a, w] of [[2.0, 2.4, 0, 1.7], [2.4, 3.5, 2.2, 2.0], [1.9, 4.7, 4.3, 1.6]]) for (const [d, c] of [[0.13, 0x1d1240], [0.065, 0xfff6e0]]) {
    const p = []; for (let i = 0; i <= 16; i++) { const q = a + w * i / 16; p.push(new THREE.Vector3(Math.cos(q) * r, h, Math.sin(q) * r)); }      // lijn die naar de punten toe dunner wordt
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 20, d, 6), P = g.attributes.position; for (let i = 0; i <= 20; i++) { const k = Math.pow(Math.sin(Math.PI * clamp(i / 20, 0.02, 0.98)), 0.7), q = a + w * i / 20, cx = Math.cos(q) * r, cz = Math.sin(q) * r; for (let j = 0; j < 7; j++) { const o = i * 7 + j; P.setXYZ(o, cx + (P.getX(o) - cx) * k, h + (P.getY(o) - h) * k, cz + (P.getZ(o) - cz) * k); } }
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, side: d > 0.1 ? THREE.BackSide : THREE.FrontSide })); m.frustumCulled = false; wervel.add(m);
  }
  function prikUit() { if (prikV) { prikV.tol = 0; prikV.rot = 0; } prikV = null; prikA = 0; wervel.visible = false; G.hero.root.rotation.y = 0; }
  function syncPrik(s, r, dt) {
    if (s.mode !== 'prik') { if (prikA) prikUit(); return; }
    prikA += (15 + 9 * clamp(s.modeT / s.modeMax, 0, 1)) * dt; const lean = 0.09 * Math.sin(prikA * 0.37 + 1); r.rotation.y = prikA; r.rotation.z = heroRot = lean; r.position.x = hero2.x - lean * 3.2;
    if (prikV) { prikV.tol = prikA; prikV.rot = lean; }
    wervel.visible = true; wervel.position.set(hero2.x, 0, 0); wervel.rotation.set(0.16, prikA * 0.8, 0, 'XYZ');
    prikStof -= dt; if (prikStof <= 0) { prikStof = 0.11; burst('stof', hero2.x, 0.1, { power: 0.45, n: 3 }); play('vleugel', { vol: 0.35 }); }
  }

  // ---------- held neerzetten ----------
  let platT = -1, platF = -1, deuk = 0, hoopT = 0;      // pannenkoek: tijd sinds de klap en sinds hij achterover viel; deuk = de bal deukt in als hij door de huid breekt
  let rol = 0, rolX = 0, rolY = 0, rolt = false;
  const spoor = [], LEDEN = Array.from({ length: 24 }, () => [0, 0, 0]);
  const aardKlets = (x, y, n, p, k = [0x9a6a70, 0x7a4a5a, 0x5a3458]) => burst('brok', x, y, { n, power: p, vx: G.sim.s.vx * XK * 0.5, kleuren: k, diep: AARDE_Z + 1 });
  // de deuk met barsten die hij in de zwam achterlaat
const deukplek = (() => { const S = new THREE.Shape(); S.moveTo(0.05, 2.1); for (let i = 0; i <= 12; i++) { const a = 1.45 - i / 12 * 2.9, q = i % 2 ? 0.55 : 1.9 + 0.7 * Math.sin(i * 2.7); S.lineTo(Math.cos(a) * q, Math.sin(a) * q * 1.15); } S.lineTo(0.05, -2.1); const m = new THREE.Mesh(new THREE.ShapeGeometry(S), new THREE.MeshBasicMaterial({ color: 0x1d1240, transparent: true, opacity: 0.55, depthWrite: false })); m.visible = false; scene.add(m); return m; })();
  let bovenWeg = false, mijnCy = -8, mijnCh = 22, onder = 0, wormHoog = 0, wormLaag = 0, wormX = 0, wormSlip = 0;
  let hogR = 0, hogG = 0, bijT = 0, zit = 1.6;      // zo hoog zit Snuf op de berg geld in de Geldkar
  function syncHero(k, dt) {
    const s = G.sim.s, r = G.hero.root;
    if (G.phase === 'start' || G.phase === 'titel') {
      pullV = damp(pullV, pull, 22, dt); paddo.setPull(pullV, ang);
      paddo.seat(r.position); r.scale.setScalar(1.15); r.rotation.z = (paddo.axis - Math.PI / 2) * 0.8;
      hero2.x = r.position.x; hero2.y = r.position.y; heroRot = r.rotation.z;
    } else {
      let x = lerp(s.px, s.x, k), y = lerp(s.py, s.y, k);
      if (flyFrom && flyFrom.t < 0.06) { flyFrom.t += dt; const q = clamp(flyFrom.t / 0.06, 0, 1); x = lerp(flyFrom.x, x, q); y = lerp(flyFrom.y, y, q); }
      if (s.veer) { const q = (x - s.veer.x) / s.veer.hw; y -= Math.min(0.5, 0.2 * s.veer.h * q * q); }      // op de bolling van de hoed
      hero2.x = x; hero2.y = y;
      heroRot = damp(heroRot, 0, 12, dt);
      const big = BIG;       // iets groter als de camera ver weg is: blijft leesbaar
      r.scale.setScalar(big); r.position.set(x, y, 0); r.rotation.z = heroRot; syncPrik(s, r, dt);      // vóór de hoed (het beeld is scheef: verder naar voren = lager)
      if (s.mode === 'boor' || (rolt && s.mode === 'einde')) {      // opgerold door de zwam; staat hij stil, dan rolt hij uit tot hij rechtop ligt
        rol -= Math.hypot(x - rolX, y - rolY) / 1.5; if (s.vx <= 0 && !s.inHuid && !s.achter) rol = damp(rol, Math.round(rol / 6.2832) * 6.2832 - 0.25, 7, dt); rolt = true;
      } else { if (s.mode === 'vlieg' && !G.ride && s.hold <= 0 && y < STEEL) { let d = 1e9; for (const g of G.sim.gates) if (g.x > s.x) d = Math.min(d, g.x - s.x); if (d < Math.max(7, s.vx * XK * 0.26) && (G.hero.action === 'vlieg' || G.hero.action === 'stuiter')) { act('bal'); rol = 0; } } rolt = G.hero.action === 'bal'; if (rolt) rol -= Math.hypot(x - rolX, y - rolY) / 1.5; }
      if (platT >= 0 && !(s.gate >= 0 && (s.inHuid || s.achter) && s.vx <= 0)) platT = -1;
      if (platT >= 0) {      // plat als een pannenkoek: eerst tegen de huid, onderaan klapt hij achterover op de weg
        // van opzij in elkaar geslagen tegen de rand; onderaan klapt hij voorover op zijn buik
        platT += dt; if (platF >= 0) platF += dt; const u = platT, dr = Math.exp(-u * 9) * Math.cos(u * 40), v = platF < 0 ? 0 : clamp(platF / 0.16, 0, 1), plof = platF > 0.16 ? Math.exp(-(platF - 0.16) * 11) * Math.cos((platF - 0.16) * 30) : 0, val = s.wy < -1 ? clamp(-s.wy / 17, 0, 1) : 0;
        const wand = (h) => s.achter ? 0.2 : -0.6 - 2.2 * Math.exp(-Math.max(0, h) / 2);
        r.scale.set(big * lerp(0.86 - 0.32 * dr - 0.10 * val, 0.90 - 0.26 * plof, v), big * lerp(1.50 + 0.26 * dr + 0.20 * val, 1.30 + 0.16 * plof, v), big * 1.4);
        r.rotation.set(0, 0, heroRot = lerp(0, s.achter ? 1.4 : -1.46, v * v)); r.position.set(x + lerp(wand(y + 2) + 0.42, wand(0) - (s.achter ? -0.2 : 0.9), v), y + 0.95 * v, 1.2 + 0.8 * v);
        if (!deukplek.visible) { deukplek.visible = true; deukplek.position.set(x + wand(y + 1.8), y + 1.9, 0.75); } deukplek.scale.setScalar(Math.min(1, u * 14) * (1 + 0.15 * dr));
      } else { platF = -1; deukplek.visible = false; if (deuk > 0.01) { deuk = damp(deuk, 0, 13, dt); r.scale.set(big * (1 - 0.55 * deuk), big * (1 + 0.35 * deuk), big * (1 + 0.35 * deuk)); } }
      rolX = x; rolY = y; HOPT.rol = rol;
      if (s.mode === 'maan' && s.fase === 2) {      // met één hand aan het brok: hij slingert er achteraan
        const h = Math.atan2(s.vy, s.vx * XK), sw = 0.78 * Math.sin(t * 7.5) + 0.22 * Math.sin(t * 17.0), a = h + sw, L = 2.30 * big; r.rotation.z = heroRot = a - Math.PI / 2; r.position.set(x - Math.cos(h) * 0.75 - Math.cos(a) * L, y + 0.9 - Math.sin(h) * 0.75 - Math.sin(a) * L, 0.2);
      }
      if (cocon) { if (s.mode === 'web') { r.rotation.z = heroRot = damp(heroRot, -0.35 + 0.30 * Math.sin(t * 17), 20, dt); cocon.update(dt, t, HOPT); } else cocon.root.visible = false; }
      if (G.ride) {
        const a = G.ride; a.root.scale.setScalar(big);
        if (G.rideKind === 'walvis') { const m = WALVIS_M, d = 0.10 * Math.sin(t * 34) * s.pomp; a.root.scale.setScalar(m); a.root.position.set(x + s.wdx - 0.8 * m, y + s.wdy - 3.45 * m - 0.1, 0.3); a.root.rotation.z = 0; r.position.set(x, y - 0.55 + 0.45 * s.pomp + d, -0.1); r.rotation.z = heroRot = 0; }
        else if (G.rideKind === 'raketslak') { const los = s.mode === 'raket', z = los ? Math.atan2(s.vy, 26 + s.vx * 0.45) : G.sim.slakHoek(s.modeT), c = Math.cos(z), q = Math.sin(z), ry = los ? y + q * 1.15 * big : y; a.root.position.set(x, ry, -0.1); r.rotation.z = heroRot = z; a.root.rotation.z = los ? z : 0; HOPT.tilt = los ? 0 : z; if (!los) slakLont(a, s, x, ry, z, dt); else { HOPT.nood = 0; rookWeg(x - (1.55 * c + 0.9 * q) * big, ry + (0.9 * c - 1.55 * q) * big, 1.15, 1); } const R = actors.RIDE, L = los ? 0 : 0.10 * G.sim.kans(); if (los) r.position.set(x + ((R.x - L) * c - (R.y + L) * q) * big, ry + ((R.x - L) * q + (R.y + L) * c) * big, 0); else { const X = R.x - L + 0.2, Y = R.y + L - 0.42; r.position.set(x + (-0.2 - 0.10 * q + X * c - Y * q) * big, ry + (0.42 + 0.62 * q + X * q + Y * c) * big, 0); } }
        else if (G.rideKind === 'hemelpijl') {      // Snuf zit er schrijlings op; hoe harder de knal, hoe steiler
          const z = heroRot = damp(heroRot, clamp(0.55 + s.vy * 0.014, 0.5, 1.12), 11, dt), c = Math.cos(z), q = Math.sin(z); r.rotation.z = z; r.position.set(x - q * 0.42, y + c * 0.42, 0); a.root.rotation.z = z - Math.PI / 2; a.root.position.set(x + c * 0.15 + q * 0.02, y + q * 0.15 - c * 0.02, 0.35);
          HOPT.kant = z - Math.PI / 2; HOPT.wijzer = s.wijzer; HOPT.knal = s.knal; HOPT.gas = clamp((s.vy - 4) / 34, 0, 1);
        }
        else if (G.rideKind === 'spin') { HOPT.hap = G.sim.haalK(); spil.x = s.px0 - s.pv * XK * STEP * (1 - k); spil.y = s.py0; HOPT.los = false; a.root.scale.setScalar(1.5); a.root.position.set(spil.x, spil.y + 0.2, -0.2); if (s.mode === 'spin') r.rotation.z = heroRot = Math.atan2(x - spil.x, spil.y - y); }
        else if (G.rideKind === 'kanonkrab') { const z = HOPT.hoek = G.sim.loop(s.modeT), c = Math.cos(z), q = Math.sin(z); a.root.scale.setScalar(1.35); a.root.position.set(x, 0, 0.1); r.position.set(x + c * 1.0 - 0.0, 1.9 + q * 1.0, -0.1); r.rotation.z = heroRot = z - Math.PI / 2; }
        else if (G.rideKind === 'geldkar') { HOPT.vol = G.sim.karVol(); HOPT.y = s.y; a.root.scale.setScalar(1.25); const M = s.mijn && s.mijn.fase ? s.mijn : null, Z = s.mijn && s.mijn.u > -14 ? AARDE_Z + 1.4 : 0, dy = 0.24 * Z; a.root.position.set(x - 0.1, y + dy, Z + 0.1); if (M && M.hoek - heroRot < -4) heroRot -= 6.2832; a.root.rotation.z = heroRot = M ? damp(heroRot, M.hoek, M.rond ? 60 : 22, dt) : clamp(s.vy * 0.009, -0.17, 0.2); zit = damp(zit, 1.62 + 0.95 * HOPT.vol, 12, dt); r.position.set(x - 0.05 - zit * Math.sin(heroRot), y + zit * Math.cos(heroRot) + dy, Z - 0.25); r.rotation.z = heroRot; }
        else if (G.rideKind === 'onweer') { const m = 1.35, z = heroRot = damp(heroRot, clamp(s.vy * 0.012, -0.15, 0.15), 10, dt), h = 1.95 * m + 0.10 * Math.sin(t * 9); HOPT.lading = s.lading; a.root.scale.setScalar(m); a.root.position.set(x, y, 0.3); a.root.rotation.z = z; r.position.set(x - 0.15 * m - h * Math.sin(z), y + h * Math.cos(z), 0); r.rotation.z = z; }
        else if (G.rideKind === 'egel') { hogR -= s.vx * XK * dt / 2.6; HOPT.rol = hogR; hogG = damp(hogG, s.rolG, 6, dt); HOPT.groei = hogG; const m = 1 + 0.35 * hogG; a.root.scale.setScalar(1); a.root.position.set(x, y, 0.3); a.root.rotation.z = 0; r.position.set(x + 0.1 * Math.sin(t * 11), y + 3.3 * m + 0.10 * Math.abs(Math.sin(t * 13)), 0); r.rotation.z = heroRot = 0.10 * Math.sin(t * 7); }
        else if (G.rideKind === 'bij') {      // te paard: hoe minder grip, hoe verder hij van het zadel glijdt
          const g = clamp(s.grip, 0, 1), los = 1 - g, z = heroRot = damp(heroRot, clamp(s.vy * 0.024, -0.35, 0.70), 12, dt), m = 1.45, hz = 1.72 * m + 0.16 * los * Math.abs(Math.sin(t * 19)), hx = -0.42 * m - 0.95 * los * los;
          a.root.scale.setScalar(m); a.root.position.set(x, y - 1.2, 0.3); a.root.rotation.z = z; r.position.set(x + hx * Math.cos(z) - hz * Math.sin(z), y - 1.2 + hx * Math.sin(z) + hz * Math.cos(z), -0.1); r.rotation.z = z + los * (0.55 + 0.30 * Math.sin(t * 23)); HOPT.grip = g;
          bijT -= dt; if (bijT <= 0) { bijT = 0.21; play('zoem', { p: 0.2 + 0.5 * los, vol: 0.35 }); } const h = g < 0.38 ? 'geprikt' : 'slak'; if (G.hero.action !== h) act(h);
        }
        else if (G.rideKind === 'vuurvogel') { if (vogelTip > 0 && (vogelTip -= dt) <= 0) ui.tik(null);      // Snuf zit op zijn rug; bij een duik wijst alles steil naar beneden
          const m = 1.45, eind = s.vf === 2 ? clamp(1 - (s.modeMax - s.modeT) / 0.34, 0, 1) : 0, val = s.vf === 2 && !s.open && eind <= 0, z = heroRot = vogelZ = damp(vogelZ, (val ? -0.62 - clamp(-s.vy, 0, 50) * 0.014 : clamp(s.vy * 0.014, -0.5, 0.38)) + 0.75 * eind, val ? 9 : 13, dt), c = Math.cos(z), q = Math.sin(z), ox = -0.15 * m, oy = (1.72 - 0.26 * (vogelD = damp(vogelD, val ? 1 : 0, 12, dt))) * m;
          a.root.scale.setScalar(m); a.root.rotation.z = z; a.root.position.set(x - ox * c + oy * q, y - ox * q - oy * c, -0.2); r.position.set(x + (ST.n === 5 ? 0.08 : -0.1) * c, y - 0.05 - (ST.n === 5 ? 0.16 : 0.42), ST.n === 5 ? 0.1 : 0.85); r.rotation.z = z; }      // schrijlings op zijn rug: been vóór het lijf, voorste vleugel daar weer vóór
        else if (G.rideKind === 'worm') {      // de leden volgen het gegraven spoor; Snuf zit op het derde lid
          if (!spoor.length) { wormX = x; } else { const d = x - wormX, e = Math.max(0, d - WORM.GROND * dt); wormX = x; wormSlip += e; for (const q of spoor) q[0] += e; }      // de aarde schuift rustig voorbij, hoe hard je ook gaat; daardoor zie je hem ook echt omhoog en omlaag sturen
          if (!spoor.length) for (let i = 0; i < 60; i++) spoor.push([x - i * 0.32, y + 1 + i * 0.30]); const h = spoor[0]; if (Math.hypot(x - h[0], y + 1 - h[1]) > 0.05) { spoor.unshift([x, y + 1]); if (spoor.length > 260) spoor.length = 260; }
          let i = 0, over = 0, px = x, py = y + 1; const stap = 0.375 * big; for (let k = 0; k < 24; k++) { let nood = k ? stap : 0; while (nood > 0 && i < spoor.length) { const q = spoor[i], d = Math.hypot(q[0] - px, q[1] - py); if (d >= nood) { px += (q[0] - px) * nood / d; py += (q[1] - py) * nood / d; nood = 0; } else { nood -= d; px = q[0]; py = q[1]; i++; } } LEDEN[k][0] = (px - x) / big; LEDEN[k][1] = (py - y - 1) / big; }
          for (let k = 1; k < 24; k++) LEDEN[k][1] += (0.07 + 0.20 * clamp((k - 5) / 9, 0, 1)) * Math.min(1, k / 3) * Math.sin(k * 0.52 - t * 11);      // kronkelt ook in zijn eigen lijf
          for (let k = 0; k < 24; k++) { const a = LEDEN[Math.max(0, k - 1)], b = LEDEN[Math.min(23, k + 1)]; LEDEN[k][2] = Math.atan2(a[1] - b[1], a[0] - b[0]); }
          HOPT.leden = LEDEN; const L = LEDEN[4], z = heroRot = L[2] * 0.8, Z = AARDE_Z + 1.4, dy = 0.24 * Z; a.root.position.set(x, y + 1 + dy, Z); a.root.rotation.z = 0; r.position.set(x + L[0] * big - Math.sin(L[2]) * 0.72 * big, y + 1 + L[1] * big + Math.cos(L[2]) * 0.72 * big - 0.42 * big + dy, Z - 0.2); r.rotation.z = z;
        }
        else if (G.rideKind === 'kikker') { const lucht = s.hurk > 0 ? 0 : 1, val = clamp(-s.vy / 26, 0, 1); HOPT.strek = lucht * (s.vy > 0 ? 1 : 1 - 0.85 * val); HOPT.hurk = s.hurk > 0 ? Math.sin(clamp(1 - s.hurk / 0.17, 0, 1) * Math.PI) : 0; const z = heroRot = damp(heroRot, clamp(s.vy * 0.016, -0.42, 0.45), 16, dt), m = 1.5; a.root.scale.setScalar(m); a.root.position.set(x, y + 0.24 * 1.7, 1.7); a.root.rotation.z = z; const h = (1.20 - 0.32 * HOPT.hurk) * m - 0.1; r.position.set(x - 0.12 * m - Math.sin(z) * h, y + Math.cos(z) * h + 0.24 * 1.5, 1.5); r.rotation.z = z; }
        else { a.root.position.set(x, 0, 0); r.position.y = 0.4 + Math.abs(Math.sin(t * 13)) * 0.12; }
        HOPT.vx = s.vx; HOPT.vy = s.vy; HOPT.ride = true; HOPT.k = s.modeT / (s.modeMax || 1); HOPT.q = G.sim.kans(); a.update(dt, t, HOPT);
      }
    }
    HOPT.vx = s.vx; HOPT.vy = s.vy; HOPT.speed = s.vx; HOPT.pull = pullV; HOPT.stick = s.stickT > 0; HOPT.turbo = s.turboT > 0; HOPT.weak = 0;
    syncStraal(dt); if (G.phase === 'vlucht' && s.mode === 'vlieg') { if (hoogStap && G.sim.res.tijd < 1) hoogStap = 0; for (const [i, h] of [[1, 60], [2, 100], [3, 150], [4, 250], [5, 400], [6, 500]]) if (hoogStap < i && hero2.y > h) { hoogStap = i; pop(h === 150 ? 'SPACE!' : h + ' m high!', 'super', h === 150 ? 'groot' : ''); } }
    G.hero.root.visible = s.mode !== 'gegeten'; G.hero.voor?.(!!G.ride && ['bij', 'onweer', 'egel', 'worm', 'kikker', 'raketslak', 'hemelpijl'].includes(G.rideKind) || (G.rideKind === 'vuurvogel' && !!G.ride)); G.hero.update(dt, t, HOPT);
    vrijStap(dt);
    if (G.leave) { const L = G.leave; L.t += dt; if (L.blijf) { if (L.k === 'geldkar') L.a.root.position.x += s.vx * XK * 0.86 * Math.exp(-L.t * 2.2) * dt; if (L.k === 'walvis') { const d = s.vx * XK * Math.exp(-Math.max(0, L.t - 0.35) * 3.2) * dt; L.a.root.position.x += d; if (straalVan) straalVan.x += d; } if (L.k === 'raketslak') L.a.root.position.x += s.vx * XK * 1.06 * Math.exp(-L.t * 1.9) * dt; L.a.update(dt, t, HOPT); if (L.t > 1.1) { L.a.root.visible = false; pools[L.k].push(L.a); G.leave = null; } } else { L.a.root.position.x += (L.k === 'raketslak' ? s.vx * XK * 0.55 : s.vx * XK + 12) * dt; L.a.root.position.y += (9 + L.t * 30) * dt * (L.k === 'hemelpijl' ? 2.6 : 1); HOPT.vx = 14; HOPT.vy = 6; L.a.update(dt, t, HOPT); if (L.t > 1.1) { L.a.root.visible = false; pools[L.k].push(L.a); G.leave = null; } } }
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
    const P = trekkracht(), V = G.sim.stats.launchSpeed * (0.45 + 0.55 * P), nu = portier.straks(schotTijd(V)) === 'schild' || (kr.aan && /geel|rood/.test(krVak())) ? 'schild' : ''; dotMat.color.set(!les() ? 0xfff2b0 : nu === 'schild' ? 0xff6a5a : 0x5dff7a); ui.schot(!les() ? '' : nu === 'schild' ? 'Wait…' : 'Now!');
    const st = G.sim.stats, v = V, vx = v * Math.cos(ang), vy = v * Math.sin(ang) * 0.95 + 3;
    for (let i = 0; i < DOTS; i++) { const q = (i + 1 + (t * 5) % 1) * 0.045; { const u = (i + (t * 5) % 1) / DOTS; _p.set(0.8 + u * (PORTIER_X - 2.6), LAUNCH_Y + 0.6 - u * 1.1 + Math.sin(u * Math.PI) * 0.7, 0.8); } _s.setScalar((1.25 - i / DOTS * 0.85) * (i ? 1 : (t * 5) % 1)); _q.identity(); _m.compose(_p, _q, _s); dots.setMatrixAt(i, _m); }
    dots.instanceMatrix.needsUpdate = true;
  }

  // ---------- camera ----------
  // Vaste zoom. Snuf zit op ~15% van links en ~22% van boven; alleen vlak bij de grond klemt de camera en zakt hij door beeld.
  // raketslak: is hij helemaal opgespannen, dan begint hij te trillen, te roken en rood op te gloeien. Wie dan niet tikt, vliegt mee de lucht in
  const BIG = 1.36; let lontT = 0, lontF = 0, vrijZ = 0, rookX = NaN, rookY = 0, vrijR = null, vrijK = 'raketslak';
  const rookWeg = (x, y, p, heet, mee = G.sim.s.vx * XK) =>      // de rook reist een eind met je mee, anders is hij in één beeldje weg
    { if (Math.abs(x - rookX) < 12) fx.pluim(rookX, rookY, x, y, p, heet, mee - 15); rookX = x; rookY = y; };
  // de lege raket: suist door met een pluim rook, duikt naar de grond en ontploft daar
  const vrijWeg = () => { if (vrijR) { vrijR.root.visible = false; pools[vrijK].push(vrijR); vrijR = null; } };
  function vrijStap(dt) { const v = G.sim.s.vrij; vrijZ = v ? 0.55 : Math.max(0, vrijZ - dt); if (!vrijR) return; if (!v) { vrijWeg(); return; } const z = v.h, c = Math.cos(z), q = Math.sin(z), P = vrijK === 'hemelpijl'; if (P) { vrijR.root.position.set(v.x - c * 2.3 * BIG, v.y - q * 2.3 * BIG, 0.3); vrijR.root.rotation.z = z - Math.PI / 2; HOPT.gas = 1; } else { vrijR.root.position.set(v.x + 0.9 * q * BIG, v.y - 0.9 * c * BIG, -0.1); vrijR.root.rotation.z = z; } if (vrijR.rig && !P) { lontF += dt * 12; vrijR.rig.rood('schelp', lontF % 1 < 0.5); } vrijR.update(dt, t, HOPT); rookWeg(v.x - 1.55 * c * BIG, v.y - 1.55 * q * BIG, 1.3, 1, v.vm * XK); }
function slakLont(a, s, x, y, z, dt) {      // alleen de raket gloeit rood en knippert, steeds sneller; uit de pijp komt steeds meer rook
    const u = clamp((s.modeT - 0.45) / Math.max(0.15, s.modeMax - 0.45), 0, 1); HOPT.nood = u; const c = Math.cos(z), q = Math.sin(z), px = x + (-0.2 - 0.10 * q - 1.35 * c - 0.48 * q * -1) * BIG, py = y + (0.42 + 0.62 * q - 1.35 * q + 0.48 * c) * BIG; rookWeg(px, py, 0.45 + 0.75 * u, 0.4 + 0.6 * u);
    if (a.rig) { if (u <= 0) a.rig.flash(0); else { lontF += dt * (3 + 15 * u * u); a.rig.rood('schelp', lontF % 1 < 0.35 + 0.25 * u); } } if (u <= 0) { lontT = 0; return; }
    a.root.position.x += Math.sin(t * 74) * 0.07 * u; if ((lontT -= dt) <= 0) { lontT = lerp(0.26, 0.06, u); play('tel', { p: u, vol: 0.5 }); burst('vonken', px, py, { n: 3, power: 0.6, color: 0xff6a3a }); }
  }
  // hoe hoger hij schiet, hoe verder het beeld opengaat
  const VH = 14, HOOG = 4, HOGER = 17, BODEM = 1.5; let zoom = 0; const T = { x: 0, y: 0, h: 0 }; let camLead = 0.35, rideUp = 0, spilK = 0, offX = 0, offY = 0;
  const hoogZoom = () => { const v = G.sim.s, y = hero2.y + (v.mode === 'vlieg' ? Math.max(0, v.vy) * 0.10 : 0); return clamp((y - 9) / 14, 0, 1) + HOGER / HOOG * Math.pow(clamp((y - 20) / 95, 0, 1), 0.85) * (1 - 0.38 * clamp((y - 135) / 35, 0, 1)); };      // in de ruimte komt het beeld weer wat dichterbij
  function syncCam(dt, snap) {
    const asp = camera.aspect, c = G.cam, fly = G.phase === 'vlucht', w = c.h * asp;
    if (G.phase === 'titel') { c.h = 8.8; c.x = 0.7 + Math.sin(t * 0.25) * 0.25; c.y = c.h * 0.5 - 2.3; }
    else {
      const slinger = fly && G.ride && G.rideKind === 'spin' && (G.sim.s.mode === 'spin' || G.sim.s.mode === 'gegeten'); if (slinger) { spilK = Math.min(1, spilK + dt * 4); offX = (spil.x - hero2.x) * spilK; offY = (spil.y + 0.6 - hero2.y) * spilK; } else if (fly && G.ride && G.rideKind === 'onweer') { spilK = Math.min(1, spilK + dt * 5); offY = (10.6 - hero2.y) * spilK; offX = damp(offX, 0, 5, dt); } else if (fly && G.ride && G.rideKind === 'bij') { spilK = Math.min(1, spilK + dt * 5); offY = (10.0 + Math.max(0, hero2.y - 12.5) + clamp((hero2.y - 11) / 12, 0, 1) * (2.5 + c.h * 0.20) - hero2.y) * spilK; offX = damp(offX, 0, 5, dt); } else if (platT >= 0 && !snap) { offX = damp(offX, -10.5, 4.5, dt); offY = damp(offY, 0, 5, dt); } else { spilK = 0; if (snap || !fly) offX = offY = 0; offX = damp(offX, 0, 5, dt); offY = damp(offY, 0, 5, dt); }      // bij het slingeren hangt het beeld stil aan de spin: je ziet de hele zwaai
      const want = platT >= 0 ? 0.35 : slinger || (fly && G.ride && G.rideKind === 'walvis') ? 0.2 : fly && (vrijZ > 0 || (G.ride && (G.rideKind === 'raketslak' || G.rideKind === 'worm' || G.rideKind === 'vuurvogel'))) ? 0.23 : fly && G.ride && (G.rideKind === 'geldkar' || G.rideKind === 'worm' || G.rideKind === 'kikker' || G.rideKind === 'bij' || G.rideKind === 'onweer' || G.rideKind === 'egel') ? 0.29 : G.phase === 'start' ? 0.24 : fly ? 0.35 : 0.2; zoom = snap || G.phase === 'start' ? 0 : damp(zoom, slinger ? 5.9 : fly && G.ride && G.rideKind === 'onweer' ? 0.9 : Math.max(spinZicht * 5.4, hoogZoom(), vrijZ > 0 ? clamp(((hero2.y + 4) / 0.76 - VH) / HOOG, 0, 6) : 0, G.ride && ['geldkar', 'egel', 'bij', 'onweer', 'worm'].includes(G.rideKind) ? clamp((G.sim.s.vx - 36) / 45, 0, 1.3) + (G.rideKind === 'bij' ? 0.8 : 0) : 0), slinger ? 5 : G.sim.s.vy < 0 ? 4.6 : 3.2, dt); { if (snap || G.phase === 'start') knalD = knalZ = 0; knalD = Math.max(0, knalD - dt * (knalZ < knalD - 0.05 ? 0 : 0.35 + knalD * 1.3)); knalZ = damp(knalZ, knalD, knalZ < knalD ? 22 : 9, dt); } c.h = (VH + HOOG * zoom) * REGEL.zoom * (1 + 0.32 * knalZ * REGEL.knal);
      camLead = snap ? want : damp(camLead, want, fly ? 7 : 5, dt);
      const ax = G.phase === 'start' ? 0 : hero2.x + offX; if (G.phase === 'start') camOff = 0; c.x = ax + camLead * w;
      c.y = Math.max(c.h * 0.5 - BODEM, hero2.y + offY + 1.1 + rideUp - c.h * 0.26); if (G.phase === 'start') c.y = VH * 0.5 - BODEM;
      {      // onder de maan zakt Snuf in beeld, zodat je het plafond op je af ziet komen; tijdens de val komt de camera dichterbij
        const s0 = G.sim.s, TOP = s0.weg ? PLANEET : MAAN, valt = s0.mode === 'maan' && s0.fase === 2, dak = !fly || valt || (s0.mode === 'maan' && s0.fase === 3) ? 0 : clamp((s0.y - TOP + 95) / 70, 0, 1); const los = valt && s0.valT > 1.5; dakK = snap ? 0 : damp(dakK, valt && !los ? 1 : dak, valt ? 3.2 : 4, dt); valK = snap ? 0 : damp(valK, los ? 1 : 0, valt ? 4 : 9, dt); if (s0.mode === 'maan' && s0.fase < 3) { const u = s0.fase === 1 ? 0 : clamp((s0.valT - 0.95) / 0.8, 0, 1), k = 1 - u * u * (3 - 2 * u), D = clamp(s0.modeT / 1.6, 0, 1); c.y += k * ((s0.top || MAAN) - hero2.y - c.h * 0.29 * D); }      // het beeld blijft bij de wolk hangen en zakt langzaam naar de onderkant, tot het brok eruit schiet
        if (valK > 0.002) { const oud = c.h, bo = hero2.y - c.y; c.h = lerp(c.h, 21, valK); c.y = hero2.y - bo * c.h / oud + 0.13 * c.h * valK; c.x = hero2.x + (c.x - hero2.x) * c.h / oud; } if (dakK > 0.002) c.y += c.h * 0.30 * dakK;
      }
      { const w = fly && G.sim.s.mode === 'worm'; onder = snap || !fly ? 0 : damp(onder, w ? 1 : 0, w ? 7 : 5, dt); if (onder > 0.002) { const u = onder; wormHoog = damp(wormHoog, w ? clamp((hero2.y + 2.4) * 0.98, 0, 9) : 0, 9, dt); c.h = lerp(c.h, 21, u); wormLaag = damp(wormLaag, w ? Math.min(0, hero2.y + 8.6) : 0, 12, dt); c.y = lerp(c.y, -4.6 + wormHoog + wormLaag, u); } else wormHoog = wormLaag = 0; aarde.sync(fly && (w || onder > 0.01), c.x, hero2.x + 0.5, hero2.y + 1, w, G.sim.s.rotsen, c.y, wormSlip, hero2.x - G.sim.s.x); edel.sync(fly && w ? G.sim.s.diam : null, c.x, c.h * asp, t, hero2.x - G.sim.s.x, G.sim.s.rotsen); if (!w && onder <= 0.01 && aardeVuil) { aarde.wis(); aardeVuil = false; } if (w) aardeVuil = true; }
    }
    if (G.phase !== 'titel') { const s0 = G.sim.s, m = fly && s0.mijn, diep = m && m.fase && m.u < m.eind + 5 && m.u > 4; if (m && m.fase) mijnNa = { ...m, na: 0 }; else if (mijnNa && ((mijnNa.na += dt) > 1.1 || !fly || snap)) mijnNa = null; else if (mijnNa) mijnNa.ux = mijnNa.u += s0.vx * XK * dt; mijnK = snap || !fly ? 0 : damp(mijnK, diep ? 1 : 0, diep ? 8 : 6, dt); if (mijnK > 0.002) { const M = m && m.fase ? m : null; if (M) { const vooruit = Math.min(M.eind, M.u + 13), y1 = G.sim.mijnY(M, vooruit); mijnCy = mijnK < 0.05 ? hero2.y * 0.62 + y1 * 0.38 + 1.4 : damp(mijnCy, M.rond ? M.rond.y + 5.5 : (M.los ? Math.max(hero2.y - 3, G.sim.mijnY(M, M.u)) + 1.5 : hero2.y) * 0.62 + y1 * 0.38 + 1.4, M.rond ? 5 : 6.5, dt); mijnCh = damp(mijnCh, 21.5 + 5 * clamp((M.v - 40) / 20, 0, 1), 2.2, dt); } c.h = lerp(c.h, mijnCh, mijnK); c.y = lerp(c.y, mijnCy, mijnK); c.x = lerp(c.x, hero2.x + 0.32 * c.h * asp, mijnK); } } mijn.sync(!fly ? null : G.sim.s.mijn ? (G.sim.s.mijn.u > -60 ? G.sim.s.mijn : null) : mijnNa, hero2.x, c.x, c.h * asp, t, c.y);
    rideUp = damp(rideUp, G.ride ? { vuurvogel: 1.5, hemelpijl: 1.5 }[G.rideKind] || 0 : 0, 10, dt); dreun = damp(dreun, 0, 16, dt); shake = Math.max(0, shake - dt * 4.5);
    const a = Math.min(1, shake * shake) * 0.32, q = clock; shakeX = (Math.sin(q * 97) + Math.sin(q * 61.3 + 2)) * a * 0.4; shakeY = (Math.sin(q * 113 + 1.3) + Math.sin(q * 71.7)) * a * 0.6;
    { const weg = (mijnK > 0.98 || onder > 0.98) && c.y + c.h * 0.5 < -2.4; if (weg !== bovenWeg) { bovenWeg = weg; for (const o of scene.children) if (o.name === 'wereld' || o.name === 'blubveld') o.visible = !weg; } }      // diep onder de grond: het dorp boven je hoeft dan niet getekend te worden, dat scheelt meer dan de helft
    let cx = c.x, cy = c.y, ch = c.h; if (G.demo && G.demo.zoom > 1.001) { const z = G.demo.zoom, hy = hero2.y + 1; ch /= z; cx = hero2.x + (cx - hero2.x) / z; cy = hy + (cy - hy) / z; }      // in de uitleg wat dichterbij
    camera.position.set(cx + shakeX, cy + shakeY + dreun, ch * 0.5 / Math.tan(camera.fov * Math.PI / 360)); camera.rotation.set(0, 0, 0);
  }

  function reasonText(r) {
    const g = G.sim.gates[G.sim.s.gate], s = G.sim.res;
    if (r === 'wal') { const m = Math.max(1, Math.ceil(g.hp)); if (G.sim.s.achter) return 'So close! You splatted against the back wall. Your tunnel stays open: go again!'; if (G.sim.s.inHuid) return `Too slow! You were going ${G.sim.s.traag} km/h, this shroom needs ${Math.round(kmh(g.nodig / 5.76))}.`; return g.open ? 'Rolled out! What you ate stays open.' : `Rolled out! ${m} m of Giant Shroom to go. Your tunnel stays open.`; }
    if (r === 'slaap') return 'Too long in the spores! Get out fast: tap and jump on someone!';
    if (r === 'plak') return 'Something sticky held you back. Dash to break free!';
    if (G.sim.s.lastHit === 'grond') return s.grond > s.blubs * 0.4 ? 'Too many hits on the bare ground. Aim for the runners!' : 'You hit the ground and ran out of speed.';
    return 'You ran out of speed.';
  }
  function finish() {
    if (G.demo) return;
    ended = true; const sim = G.sim, r = sim.res;
    const result = { ...r, hulp: { ...r.hulp }, afstand: Math.floor(r.afstand), munten: r.munten + distanceCoins(r, sim.stats), afstandMunten: distanceCoins(r, sim.stats), topsnelheid: Math.round(kmh(r.topsnelheid)), hoogte: Math.round(r.hoogte), tijd: Math.round(r.tijd), reden: sim.s.reason, redenTekst: reasonText(sim.s.reason),
      zwammen: sim.gates.map((g) => { const { 0: gang, ...hoog } = g.gangen; return { open: g.open, gang, hoog }; }), portier: { n: sim.portier.n, hp: sim.portier.hp }, seed: G.seed };
    G.last = result; G.phase = 'uitslag'; fx.screen('vaart', 0); if (onEnd) onEnd(result);
  }

  // ---------- hoofdlus ----------
  function update(real) {
    if (G.demo && !demoBezig) { if (!G.paused) { demoT += Math.min(real, 0.1); while (demoT >= 1 / 60) { demoT -= 1 / 60; G.demo.stap(); } } return; }
    const sim = G.sim; if (!sim || G.paused || (G.kaart && !G.demo)) return; real = Math.min(real, 0.25) * REGEL.tempo; if (slowT > 0) { slowT -= real; real *= slowT > 0.45 ? 0.15 : lerp(1, 0.15, Math.max(0, slowT) / 0.45); } clock += real;      // alleen de inslag van de maan gaat in slow motion
   
    // eerst de verstreken echte tijd opdelen in hitstop en vaste stappen; niets gaat verloren, dus bij 12 beelden/s
    // legt Snuf exact dezelfde weg af als bij 60
    let left = real + acc, ran = 0;
    for (;;) {
      if (hitT > 0) { const c = Math.min(hitT, left); hitT -= c; left -= c; if (hitT > 0) break; }
      if (left < STEP || (G.kaart && !G.demo)) break; left -= STEP; ran++; sim.step(); if (sim.events.length) drain();
    }
    const dt = Math.max(0, ran * STEP + left - acc); acc = left; t += dt;
    if (G.phase === 'start') { weakT = portier.weak ? 0 : weakT + dt; }
    const a = acc / STEP;
    if (koT < KO_T) {       // echte tijd: portier tolt weg, Snuf hangt in zijn trap, daarna knallen we verder
      koT += real; const f = Math.min(koT, KO_T); POPT.hp = 0; portier.update(real, clock, POPT); portier.root.position.set(PORTIER_X + 1 + f * 8.5, 0.6 + f * 13 - f * f * 9, 0.4);
      if (koT >= KO_T) { portier.root.visible = false; }
    }
    if (G.spoor && G.phase === 'vlucht' && sim.s.mode === 'vlieg' && (spoorT -= dt) < 0) { spoorT = 0.12; burst('vonken', hero2.x - 0.4, hero2.y + 1.4, { n: 1, power: 0.35, color: G.spoor[(clock * 9 | 0) % 2] }); }      // de mooiste hoeden laten een fonkelspoor achter
    syncHero(a, dt); maanKlap.sync(G.phase === 'vlucht' ? sim.s : null, hero2.x, hero2.y, dt, t, XK, G.cam); syncEnts(a, dt); syncBuit(koT < KO_T ? real : dt); field.update(dt, t, hero2); krStap(dt); syncDots();
    if ((paddo.root.visible = tuin.root.visible = G.cam.x < 60)) { paddo.update(dt, t); tuin.update(dt, t); }
    if (koT < KO_T) {} else if (koT < 9) portier.root.visible = false; else if (hero2.x < 40) { POPT.hp = G.sim.portier.n === portN ? G.sim.portier.hp / G.sim.portier.max : 0; portier.update(dt, t, POPT); portier.root.visible = true; if (koT >= 9) portier.root.position.x = G.phase === 'titel' ? 6.2 : PORTIER_X; } else portier.root.visible = false;
    dek = damp(dek, portier.dekking, 26, dt); schild.root.visible = portier.root.visible && !portier.los && koT >= 9 && G.phase !== 'titel'; if (schild.root.visible) { schild.root.position.set(PORTIER_X - 1.75, 0.45 + dek * 1.25, 0.75); schild.root.scale.setScalar(1); schild.update(dt, t, HOPT); }
    geldTijd(t); syncTouw(sim.s); syncCam(real, false); sporenStap(real);
    const s = sim.s, fast = clamp((s.vx - 60) / 60, 0, 0.6);
    if (platT >= 0) ui.wand(null); else if (s.mode === 'boor') { ui.wand(sim.voortgang(), sim.gates[s.gate].naam); smak(s, dt); }
    fx.trail('snelheid', G.phase === 'vlucht' && s.mode === 'vlieg' && (s.vx > 55 || s.dive > 0)); fx.screen('vaart', G.phase === 'vlucht' && (s.mode !== 'boor' || s.tel <= 0) ? Math.round(fast * 8) / 10 : 0);
    FH.x = hero2.x; FH.y = hero2.y + 1; FH.vx = s.vx * XK; FH.vy = s.vy; if (bliksem) bliksem.update(dt); fx.update(koT < KO_T ? Math.max(dt, real) : dt, FH);
    maanT = G.phase === 'start' || G.phase === 'titel' ? 99 : maanT + real; { const u = clamp((maanT - 15) / 10, 0, 1); world.maanZicht(u * u * (3 - 2 * u)); }      // na de klap is de maan 15 tellen weg, daarna komt hij in 10 tellen langzaam terug
    { const wil = G.phase === 'titel' || G.demo ? 0 + luchtRood(G.stand | 0) : sim.s.brand > 0 ? 1 : luchtRood(G.stand | 0); rood = rood < 0 ? wil : damp(rood, wil, 0.9, real); if (Math.abs(rood - roodD) > 0.002) { roodD = rood; world.zetRood(rood); } }
    world.update(koT < KO_T ? Math.max(dt, real) : dt, G.cam.x, G.cam.y, G.phase === 'vlucht' ? s.vx : 0, FH);
    if (sfx) sfx.wind && sfx.wind(G.phase === 'vlucht' ? clamp((s.vx - 18) / 80, 0, 1) : 0);
    if (G.phase === 'vlucht') {
      const z = world.zoneAt(s.x); if (z !== zone) { zone = z; if (z > 0 && !kevertip) setTimeout(() => { if (G.phase === 'vlucht' && G.sim === sim && z === zone) ui.toast(ZONES[z].naam, 'knoest'); }, 1100); }
      if (!doelOk && s.t > 0.5) { doelOk = true; doel = ui.muntPlek() || doel; }
      if (volg && !volgOk && s.x >= volg.op) { volgOk = true; play('record'); tril([20, 30, 60]); burst('confetti', s.x + 2, s.y + 2, { n: 16 }); ui.vlag(); ui.toast('New helper: ' + volg.naam + '!', volg.id); }
      if (!recOk && s.x > meta.state.record && s.mode === 'vlieg') { recOk = true; play('record'); pop('New record!', 'super'); tril([20, 30, 60]); burst('confetti', s.x + 2, s.y + 2, { n: 18, power: 1.2 }); }
      hudT -= real; if (hudT <= 0) { hudT = 0.05; pushHud(); }
      if (s.mode === 'bij') ui.tik('Tap tap tap!');
    }
    if (G.phase === 'einde') { endT += real; if (endT > 0.95 && !ended) finish(); }
  }
  /** de sporenmuur tekenen en het kolder-effect (beeld en geluid) bijsturen */
  function sporenStap(dt) {
    const s = G.sim.s, vl = G.phase === 'vlucht' || G.phase === 'einde', slaapt = s.reason === 'slaap' && G.phase !== 'start' && G.phase !== 'titel', l = !vl ? 0 : slaapt ? 4 : s.ended ? 0 : s.laag || 0;
    steen.sync(dt, camera, G.cam.h, G.cam.h * camera.aspect, hero2);
    muur.sync(vl && s.af !== undefined && s.mode !== 'boor' ? hero2.x + s.af : null, camera, hero2, t); if (G.kolder) G.kolder.stap(dt, G.phase === 'uitslag' ? 0 : l, slaapt && G.phase === 'einde', s.wolkT || 0, 0.5 + (hero2.x - camera.position.x) / (G.cam.h * camera.aspect), 0.5 + (hero2.y + 1 - camera.position.y) / G.cam.h); if (sfx.kolder) sfx.kolder(slaapt && vl ? (kolK = 1.3) : !l ? (vl && G.kolder ? Math.round(kolK * G.kolder.na * 20) / 20 : 0) : kolK = Math.round(Math.min(1.4, [0, 0.35, 0.7, 0.95, 1][l] + Math.min(0.65, (s.wolkT || 0) * 0.095)) * 20) / 20);
    if (slaapt && G.phase === 'einde' && (slaapT -= dt) <= 0) { slaapT = 0.42; burst('wolkje', hero2.x + 0.5, hero2.y + 1.8, { power: 0.5 }); }
  }
  function pushHud() {
    const s = G.sim.s, r = G.sim.res; hud.muur = s.muur; hud.a0 = s.x; hud.speed = kmh(Math.max(0, s.vx)) / 3.6; hud.max = kmh(G.sim.stats.maxSpeed) / 3.6; hud.vaart = s.vx * XK; hud.duiken = s.dives; hud.maxDuiken = Math.max(s.maxDives, s.dives); hud.meter = s.meter; hud.afstand = Math.floor(r.afstand); hud.munten = r.munten; hud.combo = s.combo; hud.turbo = s.turboT > 0; hud.plak = s.stickT > 0; hud.gevaar = G.phase === 'vlucht' && (s.mode === 'ren' || (s.mode === 'vlieg' && s.vx < 15)); hud.hop = G.sim.stats.extraHop ? clamp(1 - s.hopCd / 5, 0, 1) : 0;
    hud.poortAfstand = 0; hud.poortHp = 0; for (const g of G.sim.gates) if (s.x < g.x + g.dik) { hud.poortAfstand = Math.max(0, Math.ceil(g.x - s.x)); hud.poortHp = g.hp / g.max; hud.poortX = g.x; hud.nodig = Math.round(kmh(g.nodig / 5.76)); break; }
    ui.hud(hud);
  }
  /** alles één keer tonen en laten tekenen zodat er tijdens de vlucht niets meer gebouwd of gecompileerd wordt */
  function warm(render) {
    const all = []; for (const k of ['boembes', 'raketslak', 'worm', 'kikker', 'vuurvogel', 'pluis', 'ei', 'wolk', 'kwal', 'ballon', 'astro', 'ufo', 'aster', 'rog', 'sterkwal', 'portaal', 'maanling', 'bolkikker', 'walvis', 'hemelpijl', 'bij', 'spin', 'kanonkrab', 'geldkar', 'onweer', 'egel', 'zaad']) for (let i = 0; i < (k === 'wolk' || k === 'kwal' || k === 'ballon' || k === 'bolkikker' ? 5 : k === 'boembes' || k === 'raketslak' ? 3 : 2); i++) { pools[k] = pools[k] || []; const a = kindNew(k); all.push(a); }
    for (let i = 0; i < 3; i++) if (!portiers[i]) { portiers[i] = actors.createPortier(i); scene.add(portiers[i].root); }
    if (!plakActor) { plakActor = actors.createBlub('plak'); plakActor.setAction('kleef'); scene.add(plakActor.root); }
    all.forEach((a, i) => { a.root.position.set(-4 + i, 1, -1); a.root.visible = true; a.update(0.016, 0, HOPT); }); portiers.forEach((q) => { q.root.visible = true; }); plakActor.root.visible = true; plakActor.update(0.016, 0);
    const bl = actors.BLUB_KINDS.map((k, i) => field.spawn(k, i % 14, { vx: 1, state: 'loop' })); field.update(0.016, 0, hero2);
    luchtGeld.warm(true); buitGeld.warm(true); maanKlap.warm(true); ramp.warm(true); muur.warm(true); if (G.kolder) G.kolder.warm(); mijn.root.visible = true; for (const m of touw) m.visible = true; dots.visible = true; dots.setMatrixAt(0, _m);
    FH.x = 0; FH.y = 3; render();
    for (const n of TRAILS) fx.trail(n, false); if (fx.clearTrails) fx.clearTrails(); mijn.root.visible = false; maanKlap.warm(false); ramp.warm(false); muur.warm(false); all.forEach((a) => { a.root.visible = false; pools[a.kind].push(a); }); bl.forEach((b) => field.kill(b, 'direct')); portiers.forEach((q) => { q.root.visible = false; }); plakActor.root.visible = false; dots.visible = false; luchtGeld.warm(false); buitGeld.warm(false); for (const m of touw) m.visible = false; fx.update(3, FH);
  }
  function kindNew(k) { const a = k === 'ei' ? actors.createEi() : actors.createHelper(k === 'boembes' ? 'bommer' : k); a.kind = k; scene.add(a.root); return a; }
  Object.assign(G, { omhoog() { const s = G.sim && G.sim.s; if (G.phase !== 'vlucht' || !s || s.mode !== 'vlieg' || G.demo) return false; s.y = s.py = s.apex = (s.weg ? PLANEET : MAAN) - 130; s.vy = 95; s.hold = s.dive = 0; s.vx = Math.max(s.vx, 60); return true; }, demoStart, demoStop, warm, start, title, update, input, field, paddo, pushHud, setSeed: (n) => { nextSeed = n; }, snapCam: () => syncCam(0.016, true), finishNow: finish, view, hud, heroPos: hero2 });
  Object.defineProperties(G, { portier: { get: () => portier }, pull: { get: () => pull }, angle: { get: () => ang } });   // (Object.assign zou getters bevriezen)
  return G;
}
